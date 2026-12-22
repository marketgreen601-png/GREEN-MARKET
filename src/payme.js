'use strict';
/**
 * Payme Business Merchant API (JSON-RPC 2.0)
 * Metodlar: CheckPerformTransaction, CreateTransaction, PerformTransaction,
 *           CancelTransaction, CheckTransaction, GetStatement
 * Javob har doim HTTP 200 bilan qaytadi.
 */
const express = require('express');
const { db, must, audit } = require('./db');
const { config } = require('./config');
const { safeEqualStr } = require('./telegram');
const { loadOrderFull, notifyOrder } = require('./orders');
const cache = require('./cache');

const TIMEOUT_MS = 43_200_000; // 12 soat

const E = {
  PARSE: -32700,
  INVALID_REQUEST: -32600,
  METHOD_NOT_FOUND: -32601,
  AUTH: -32504,
  SYSTEM: -32400,
  INVALID_AMOUNT: -31001,
  TX_NOT_FOUND: -31003,
  CANT_CANCEL: -31007,
  CANT_PERFORM: -31008,
  ORDER_NOT_FOUND: -31050,
  ORDER_NOT_AVAILABLE: -31051,
  ORDER_BUSY: -31052,
};

const MSG = {
  [E.AUTH]: { uz: 'Avtorizatsiya xatosi', ru: 'Ошибка авторизации', en: 'Authorization error' },
  [E.INVALID_AMOUNT]: { uz: "Noto'g'ri summa", ru: 'Неверная сумма', en: 'Invalid amount' },
  [E.TX_NOT_FOUND]: { uz: 'Tranzaksiya topilmadi', ru: 'Транзакция не найдена', en: 'Transaction not found' },
  [E.CANT_CANCEL]: { uz: 'Buyurtma yetkazilgan, bekor qilib bo‘lmaydi', ru: 'Заказ выполнен, отмена невозможна', en: 'Order completed, cannot cancel' },
  [E.CANT_PERFORM]: { uz: 'Amalni bajarib bo‘lmaydi', ru: 'Невозможно выполнить операцию', en: 'Unable to perform operation' },
  [E.ORDER_NOT_FOUND]: { uz: 'Buyurtma topilmadi', ru: 'Заказ не найден', en: 'Order not found' },
  [E.ORDER_NOT_AVAILABLE]: { uz: "Buyurtmani to'lab bo'lmaydi", ru: 'Заказ недоступен для оплаты', en: 'Order is not payable' },
  [E.ORDER_BUSY]: { uz: "Buyurtma bo'yicha boshqa to'lov jarayonda", ru: 'По заказу уже идёт другая оплата', en: 'Another payment is in progress' },
  [E.SYSTEM]: { uz: 'Tizim xatosi', ru: 'Системная ошибка', en: 'System error' },
  [E.INVALID_REQUEST]: { uz: "Noto'g'ri so'rov", ru: 'Неверный запрос', en: 'Invalid request' },
  [E.METHOD_NOT_FOUND]: { uz: 'Metod topilmadi', ru: 'Метод не найден', en: 'Method not found' },
  [E.PARSE]: { uz: 'JSON xatosi', ru: 'Ошибка разбора JSON', en: 'Parse error' },
};

class PaymeError extends Error {
  constructor(code, data) { super(String(code)); this.code = code; this.data = data; }
}

const isTimeout = (tx) => Date.now() - Number(tx.payme_time) > TIMEOUT_MS;

function txView(tx) {
  return {
    create_time: Number(tx.create_time),
    perform_time: Number(tx.perform_time),
    cancel_time: Number(tx.cancel_time),
    transaction: tx.id,
    state: tx.state,
    reason: tx.reason ?? null,
  };
}

async function findTx(id) {
  if (typeof id !== 'string' || id.length > 64) throw new PaymeError(E.INVALID_REQUEST);
  const { data, error } = await db().from('payme_transactions').select('*').eq('id', id).maybeSingle();
  if (error) throw new PaymeError(E.SYSTEM);
  return data;
}

async function findOrderByAccount(account) {
  const num = account && typeof account.order_id === 'string' ? account.order_id.trim() : (account?.order_id != null ? String(account.order_id) : '');
  if (!num || num.length > 40) throw new PaymeError(E.ORDER_NOT_FOUND, 'order_id');
  const { data, error } = await db().from('orders').select('*').eq('number', num).maybeSingle();
  if (error) throw new PaymeError(E.SYSTEM);
  if (!data) throw new PaymeError(E.ORDER_NOT_FOUND, 'order_id');
  return data;
}

function checkAmount(order, amount) {
  if (!Number.isSafeInteger(amount) || amount !== Number(order.total) * 100) {
    throw new PaymeError(E.INVALID_AMOUNT);
  }
}

function checkPayable(order) {
  if (order.payment_method !== 'payme' || order.status !== 'awaiting_payment' || order.payment_status !== 'unpaid') {
    throw new PaymeError(E.ORDER_NOT_AVAILABLE, 'order_id');
  }
}

// Fiskal chek uchun detail obyekti
async function buildDetail(order) {
  const full = await loadOrderFull(order.id);
  const detail = {
    receipt_type: 0,
    items: full.items.map((it) => {
      // kilogramli mahsulot: bitta pozitsiya, narx = jami summa, nomida og'irligi
      const kg = it.unit === 'kg' || !Number.isInteger(Number(it.qty));
      const item = {
        title: (kg ? `${it.title} (${Number(it.qty)} kg)` : it.title).slice(0, 128),
        price: kg ? Math.round(Number(it.price) * Number(it.qty)) * 100 : Number(it.price) * 100,
        count: kg ? 1 : Number(it.qty),
        code: it.ikpu_code || '',
        package_code: it.package_code || '',
        vat_percent: it.vat_percent,
      };
      if (it.units) item.units = it.units;
      return item;
    }),
  };
  if (Number(order.delivery_fee) > 0) {
    detail.shipping = { title: 'Yetkazib berish', price: Number(order.delivery_fee) * 100 };
  }
  return detail;
}

// Muddati o'tgan tranzaksiyani bekor qilish
async function expireTx(tx) {
  const now = Date.now();
  must(await db().from('payme_transactions')
    .update({ state: -1, reason: 4, cancel_time: now })
    .eq('id', tx.id).eq('state', 1));
  await db().rpc('cancel_order', { p_order: tx.order_id }); cache.clear('cat:');
}

const methods = {
  async CheckPerformTransaction({ amount, account }) {
    const order = await findOrderByAccount(account);
    checkPayable(order);
    checkAmount(order, amount);
    const { data: active } = await db().from('payme_transactions')
      .select('id').eq('order_id', order.id).in('state', [1, 2]).limit(1);
    if (active && active.length) throw new PaymeError(E.ORDER_BUSY, 'order_id');
    return { allow: true, detail: await buildDetail(order) };
  },

  async CreateTransaction({ id, time, amount, account }) {
    if (!Number.isSafeInteger(time)) throw new PaymeError(E.INVALID_REQUEST);
    const existing = await findTx(id);
    if (existing) {
      if (existing.state !== 1) throw new PaymeError(E.CANT_PERFORM);
      if (isTimeout(existing)) {
        await expireTx(existing);
        throw new PaymeError(E.CANT_PERFORM);
      }
      return { create_time: Number(existing.create_time), transaction: existing.id, state: existing.state };
    }

    const order = await findOrderByAccount(account);
    checkPayable(order);
    checkAmount(order, amount);

    const now = Date.now();
    const { data, error } = await db().from('payme_transactions').insert({
      id, order_id: order.id, amount, state: 1, payme_time: time, create_time: now,
      account: { order_id: order.number },
    }).select().single();
    if (error) {
      // unique index: bu buyurtmada boshqa faol tranzaksiya bor
      if (error.code === '23505') throw new PaymeError(E.ORDER_BUSY, 'order_id');
      throw new PaymeError(E.SYSTEM);
    }
    await audit(null, 'payme.create', { id, order: order.number, amount });
    return { create_time: Number(data.create_time), transaction: data.id, state: data.state };
  },

  async PerformTransaction({ id }) {
    const tx = await findTx(id);
    if (!tx) throw new PaymeError(E.TX_NOT_FOUND);
    if (tx.state === 2) {
      return { transaction: tx.id, perform_time: Number(tx.perform_time), state: 2 };
    }
    if (tx.state !== 1) throw new PaymeError(E.CANT_PERFORM);
    if (isTimeout(tx)) {
      await expireTx(tx);
      throw new PaymeError(E.CANT_PERFORM);
    }
    // buyurtma shu orada bekor qilingan bo'lsa (zaxira qaytarilgan) — to'lovni qabul qilmaymiz
    const ord = must(await db().from('orders').select('status,payment_status').eq('id', tx.order_id).single());
    if (ord.status !== 'awaiting_payment' || ord.payment_status !== 'unpaid') throw new PaymeError(E.CANT_PERFORM);
    const now = Date.now();
    const updated = must(await db().from('payme_transactions')
      .update({ state: 2, perform_time: now })
      .eq('id', tx.id).eq('state', 1).select());
    if (!updated.length) {
      const again = await findTx(id);
      if (again && again.state === 2) return { transaction: again.id, perform_time: Number(again.perform_time), state: 2 };
      throw new PaymeError(E.CANT_PERFORM);
    }
    must(await db().from('orders').update({
      payment_status: 'paid', status: 'new', paid_at: new Date(now).toISOString(), updated_at: new Date().toISOString(),
    }).eq('id', tx.order_id));
    await audit(null, 'payme.perform', { id });
    notifyOrder(tx.order_id); // kutmasdan
    return { transaction: tx.id, perform_time: now, state: 2 };
  },

  async CancelTransaction({ id, reason }) {
    const tx = await findTx(id);
    if (!tx) throw new PaymeError(E.TX_NOT_FOUND);
    const r = Number.isInteger(reason) ? reason : null;

    if (tx.state === 1) {
      const now = Date.now();
      must(await db().from('payme_transactions').update({ state: -1, reason: r, cancel_time: now }).eq('id', tx.id));
      await db().rpc('cancel_order', { p_order: tx.order_id }); cache.clear('cat:');
      await audit(null, 'payme.cancel', { id, reason: r, state: -1 });
      return { transaction: tx.id, cancel_time: now, state: -1 };
    }
    if (tx.state === 2) {
      const order = must(await db().from('orders').select('status').eq('id', tx.order_id).single());
      if (order.status === 'done') throw new PaymeError(E.CANT_CANCEL);
      const now = Date.now();
      must(await db().from('payme_transactions').update({ state: -2, reason: r, cancel_time: now }).eq('id', tx.id));
      must(await db().from('orders').update({ payment_status: 'refunded', updated_at: new Date().toISOString() }).eq('id', tx.order_id));
      await db().rpc('cancel_order', { p_order: tx.order_id }); cache.clear('cat:');
      await audit(null, 'payme.cancel', { id, reason: r, state: -2 });
      return { transaction: tx.id, cancel_time: now, state: -2 };
    }
    // allaqachon bekor qilingan
    return { transaction: tx.id, cancel_time: Number(tx.cancel_time), state: tx.state };
  },

  async CheckTransaction({ id }) {
    const tx = await findTx(id);
    if (!tx) throw new PaymeError(E.TX_NOT_FOUND);
    return txView(tx);
  },

  async GetStatement({ from, to }) {
    if (!Number.isSafeInteger(from) || !Number.isSafeInteger(to) || from > to) throw new PaymeError(E.INVALID_REQUEST);
    const rows = must(await db().from('payme_transactions')
      .select('*').gte('payme_time', from).lte('payme_time', to).order('payme_time', { ascending: true }).limit(5000));
    return {
      transactions: rows.map((tx) => ({
        id: tx.id,
        time: Number(tx.payme_time),
        amount: Number(tx.amount),
        account: tx.account,
        create_time: Number(tx.create_time),
        perform_time: Number(tx.perform_time),
        cancel_time: Number(tx.cancel_time),
        transaction: tx.id,
        state: tx.state,
        reason: tx.reason ?? null,
      })),
    };
  },
};

function clientIp(req) {
  return (req.ip || '').replace(/^::ffff:/, '');
}

function authorized(req) {
  const h = req.get('authorization') || '';
  const m = /^Basic\s+([A-Za-z0-9+/=]+)$/.exec(h);
  if (!m || !config.paymeKey) return false;
  const decoded = Buffer.from(m[1], 'base64').toString('utf8');
  return safeEqualStr(decoded, `Paycom:${config.paymeKey}`);
}

function router() {
  const r = express.Router();
  r.post('/', express.text({ type: '*/*', limit: '64kb' }), async (req, res) => {
    let id = null;
    const reply = (body) => res.status(200).json({ jsonrpc: '2.0', id, ...body });
    const fail = (code, data) => reply({ error: { code, message: MSG[code] || MSG[E.SYSTEM], ...(data ? { data } : {}) } });

    let body;
    try { body = JSON.parse(req.body || ''); } catch { return fail(E.PARSE); }
    id = body && (typeof body.id === 'number' || typeof body.id === 'string') ? body.id : null;

    if (config.paymeAllowedIps.length && !config.paymeAllowedIps.includes(clientIp(req))) {
      return fail(E.AUTH);
    }
    if (!authorized(req)) return fail(E.AUTH);

    if (!body || typeof body.method !== 'string' || typeof body.params !== 'object' || body.params === null) {
      return fail(E.INVALID_REQUEST);
    }
    const fn = Object.prototype.hasOwnProperty.call(methods, body.method) ? methods[body.method] : null;
    if (!fn) return fail(E.METHOD_NOT_FOUND, body.method);

    try {
      const result = await fn(body.params);
      return reply({ result });
    } catch (e) {
      if (e instanceof PaymeError) return fail(e.code, e.data);
      console.error('[payme]', body.method, e.message);
      return fail(E.SYSTEM);
    }
  });
  return r;
}

module.exports = { router, methods, PaymeError, E };
