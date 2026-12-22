'use strict';
const { db, must } = require('./db');
const { config } = require('./config');
const { tg } = require('./telegram');
const cache = require('./cache');

const STATUS_UZ = {
  awaiting_payment: "To'lov kutilmoqda",
  new: 'Qabul qilindi',
  in_progress: 'Tayyorlanmoqda',
  delivering: "Yo'lda",
  done: 'Yetkazildi',
  cancelled: 'Bekor qilindi',
};
const PAY_UZ = { unpaid: "To'lanmagan", paid: "To'langan", refunded: 'Qaytarilgan' };
const STATUS_RU = {
  awaiting_payment: 'Ожидает оплаты', new: 'Принят', in_progress: 'Готовится',
  delivering: 'В пути', done: 'Доставлен', cancelled: 'Отменён',
};
const PAY_RU = { unpaid: 'Не оплачен', paid: 'Оплачен', refunded: 'Возвращён' };
const TXT = {
  uz: { accepted: 'Buyurtmangiz qabul qilindi.', order: 'Buyurtma', status: 'Holat', pay: "To'lov", cash: 'Naqd', total: 'Jami', sum: "so'm", addr: 'Yetkazib berish', receipt: 'Chekni ochish', S: STATUS_UZ, P: PAY_UZ },
  ru: { accepted: 'Ваш заказ принят.', order: 'Заказ', status: 'Статус', pay: 'Оплата', cash: 'Наличные', total: 'Итого', sum: 'сум', addr: 'Доставка', receipt: 'Открыть чек', S: STATUS_RU, P: PAY_RU },
};
async function userLang(id) {
  try {
    const { data } = await db().from('users').select('lang').eq('telegram_id', id).maybeSingle();
    return data && data.lang === 'ru' ? 'ru' : 'uz';
  } catch { return 'uz'; }
}

const fmt = (n) => Number(n).toLocaleString('ru-RU').replace(/,/g, ' ');

async function getSettings() {
  return cache.memo('cat:settings', 30_000, async () => must(await db().from('settings').select('*').eq('id', 1).single()));
}

// miqdorni ko'rsatish: 1.5 kg yoki 3 ta
const qtyText = (qty, unit, lang = 'uz') => {
  const q = Number(qty);
  const n = Number.isInteger(q) ? String(q) : String(Math.round(q * 1000) / 1000);
  if (unit === 'kg') return q < 1 ? `${Math.round(q * 1000)} g` : `${n} kg`;
  return lang === 'ru' ? `${n} шт` : `${n} ta`;
};
const lineTotal = (price, qty) => Math.round(Number(price) * Number(qty));

function haversineKm(lat1, lng1, lat2, lng2) {
  const R = 6371;
  const toRad = (d) => (d * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(a));
}

/** Yetkazib berish narxi. Masofa ma'lum bo'lmasa — bazaviy narx. */
function deliveryQuote(settings, address, subtotal) {
  let km = null;
  let fee = Number(settings.delivery_base_fee);
  if (address && address.lat != null && address.lng != null && settings.store_lat != null && settings.store_lng != null) {
    // to'g'ri chiziq masofasi * 1.3 — yo'l uchun taxminiy koeffitsiyent
    km = Math.round(haversineKm(settings.store_lat, settings.store_lng, address.lat, address.lng) * 1.3 * 10) / 10;
    if (km > Number(settings.max_delivery_km)) {
      return { ok: false, km, reason: 'OUT_OF_ZONE' };
    }
    fee += Math.ceil(km) * Number(settings.delivery_per_km);
  }
  if (Number(settings.free_delivery_from) > 0 && subtotal >= Number(settings.free_delivery_from)) fee = 0;
  return { ok: true, km, fee };
}

/** Do'kon ish vaqti (O'zbekiston vaqti, UTC+5). Yarim tundan o'tadigan jadval ham ishlaydi (masalan 20:00–02:00). */
function storeHours(settings, now = new Date()) {
  const toMin = (t) => { const [h, m] = String(t || '00:00').split(':').map(Number); return h * 60 + (m || 0); };
  const open = toMin(settings.open_time || '08:00');
  const close = toMin(settings.close_time || '23:00');
  const local = new Date(now.getTime() + 5 * 3600_000);
  const cur = local.getUTCHours() * 60 + local.getUTCMinutes();
  let isOpen = open === close ? true : open < close ? cur >= open && cur < close : cur >= open || cur < close;
  if (settings.orders_paused) isOpen = false;
  const hhmm = (m) => `${String(Math.floor(m / 60) % 24).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
  return { is_open: isOpen, paused: !!settings.orders_paused, open: hhmm(open), close: hhmm(close) };
}

/** Savatdagi mahsulotlarni bazadan narxlaydi (mijoz yuborgan narxga ishonilmaydi). */
async function priceItems(items) {
  const ids = [...new Set(items.map((i) => i.product_id))];
  const rows = must(await db().from('products').select('id,price,stock,active,name,unit,step').in('id', ids));
  const map = new Map(rows.map((r) => [r.id, r]));
  let subtotal = 0;
  for (const it of items) {
    const p = map.get(it.product_id);
    if (!p || !p.active) throw Object.assign(new Error('PRODUCT_NOT_FOUND'), { http: 400 });
    if (p.unit === 'pcs' && !Number.isInteger(it.qty)) throw Object.assign(new Error('BAD_QTY'), { http: 400 });
    if (Number(p.stock) < it.qty) throw Object.assign(new Error(`OUT_OF_STOCK:${p.name}`), { http: 409 });
    subtotal += lineTotal(p.price, it.qty);
  }
  return subtotal;
}

function paymeCheckoutUrl(order, lang = 'uz') {
  const params = [
    `m=${config.paymeMerchantId}`,
    `ac.order_id=${order.number}`,
    `a=${Number(order.total) * 100}`,
    `l=${lang === 'ru' ? 'ru' : 'uz'}`,
    `c=${config.publicUrl}/#/orders/${order.id}`,
    'ct=3000',
  ].join(';');
  return `${config.paymeCheckoutUrl}/${Buffer.from(params, 'utf8').toString('base64')}`;
}

function receiptUrl(order) {
  return `${config.publicUrl}/r/${order.receipt_token}`;
}

async function loadOrderFull(orderId) {
  const order = must(await db().from('orders').select('*').eq('id', orderId).single());
  const items = must(await db().from('order_items').select('*').eq('order_id', orderId).order('id'));
  return { ...order, items };
}

function orderText(o, forAdmin = false, lang = 'uz') {
  const T = TXT[forAdmin ? 'uz' : lang] || TXT.uz;
  const lines = [
    `<b>${escapeHtml(config.storeName)}</b>`,
    '',
    forAdmin ? '🆕 <b>Yangi buyurtma</b>' : T.accepted,
    `${T.order}: <b>#${o.number}</b>`,
    `${T.status}: ${T.S[o.status] || o.status}`,
    `${T.pay}: ${o.payment_method === 'payme' ? 'Payme' : T.cash} / ${T.P[o.payment_status]}`,
    `${T.total}: <b>${fmt(o.total)} ${T.sum}</b>`,
    '',
    `${T.addr}: ${escapeHtml(o.address?.address || '')}`,
    `🚚 ${o.delivery_method === 'yandex' ? 'Yandex Go' : (lang === 'ru' && !forAdmin ? 'Доставка магазина' : "Do'kon yetkazadi")}${Number(o.delivery_fee) > 0 ? ' — ' + fmt(o.delivery_fee) + ' ' + T.sum : ''}`,
  ];
  if (forAdmin) {
    lines.push(`Mijoz: ${escapeHtml(o.address?.name || '')} ${escapeHtml(o.address?.phone || '')}`);
    if (o.items) {
      lines.push('');
      for (const it of o.items) lines.push(`• ${escapeHtml(it.title)} — ${qtyText(it.qty, it.unit)} = ${fmt(lineTotal(it.price, it.qty))}`);
      if (Number(o.delivery_fee) > 0) lines.push(`• Yetkazib berish = ${fmt(o.delivery_fee)}`);
    }
    if (o.comment) lines.push('', `Izoh: ${escapeHtml(o.comment)}`);
  }
  return lines.join('\n');
}

function escapeHtml(s) {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

function adminKeyboard(o) {
  const rows = [];
  if (o.status !== 'cancelled' && o.status !== 'done') {
    rows.push([
      { text: '👨‍🍳 Tayyorlanmoqda', callback_data: `st:${o.id}:in_progress` },
      { text: "🚚 Yo'lda", callback_data: `st:${o.id}:delivering` },
    ]);
    rows.push([
      { text: '✅ Yetkazildi', callback_data: `st:${o.id}:done` },
      { text: '❌ Bekor', callback_data: `st:${o.id}:cancelled` },
    ]);
    if (o.payment_method === 'cash' && o.payment_status === 'unpaid') {
      rows.push([{ text: "💵 Naqd to'landi", callback_data: `paid:${o.id}` }]);
    }
  }
  if (o.delivery_method === 'yandex' && o.status !== 'cancelled' && o.status !== 'done' && o.status !== 'awaiting_payment') {
    rows.push([{ text: '🚕 Yandex kuryer chaqirish', web_app: { url: `${config.publicUrl}/admin.html` } }]);
  }
  rows.push([{ text: '🧾 Chek', url: receiptUrl(o) }]);
  return { inline_keyboard: rows };
}

/** Mijozga va adminlarga xabar yuboradi */
async function notifyOrder(orderId, { toUser = true, toAdmins = true } = {}) {
  try {
    const o = await loadOrderFull(orderId);
    if (toUser) {
      const lang = await userLang(o.user_id);
      const kb = { inline_keyboard: [[{ text: TXT[lang].receipt, url: receiptUrl(o) }]] };
      let sent = null;
      try {
        // chek PDF hujjat bo'lib boradi
        const { buildReceiptPdf, sendPdf } = require('./pdf');
        const pdf = await buildReceiptPdf(o, lang);
        sent = await sendPdf(config.botToken, o.user_id, pdf, `chek-${o.number}.pdf`, orderText(o, false, lang), kb);
      } catch (e) { console.warn('[pdf]', e.message); }
      if (!sent) {
        await tg(config.botToken, 'sendMessage', { chat_id: o.user_id, text: orderText(o, false, lang), parse_mode: 'HTML', reply_markup: kb });
      }
    }
    if (toAdmins) {
      const a = o.address || {};
      const hasGeo = Number.isFinite(Number(a.lat)) && Number.isFinite(Number(a.lng)) && a.lat != null && a.lng != null;
      for (const id of config.adminIds) {
        const m = await tg(config.adminBotToken, 'sendMessage', {
          chat_id: id,
          text: orderText(o, true),
          parse_mode: 'HTML',
          reply_markup: adminKeyboard(o),
        });
        // xarita: Telegram'da bosilsa Yandex/Google xaritada ochiladi
        if (hasGeo) {
          await tg(config.adminBotToken, 'sendVenue', {
            chat_id: id,
            latitude: Number(a.lat),
            longitude: Number(a.lng),
            title: `#${o.number} — ${String(a.name || 'Mijoz').slice(0, 60)}`,
            address: String(a.address || '').slice(0, 250) || `${a.lat}, ${a.lng}`,
            ...(m && m.message_id ? { reply_parameters: { message_id: m.message_id, allow_sending_without_reply: true } } : {}),
          });
        }
      }
    }
  } catch (e) {
    console.warn('[notify]', e.message);
  }
}

async function notifyStatus(o) {
  const T = TXT[await userLang(o.user_id)];
  await tg(config.botToken, 'sendMessage', {
    chat_id: o.user_id,
    text: `${T.order} <b>#${o.number}</b>: ${T.S[o.status] || o.status}`,
    parse_mode: 'HTML',
  });
}

module.exports = {
  STATUS_UZ, PAY_UZ, storeHours, fmt, qtyText, lineTotal, escapeHtml, getSettings, deliveryQuote, priceItems,
  paymeCheckoutUrl, receiptUrl, loadOrderFull, notifyOrder, notifyStatus, adminKeyboard, orderText, userLang,
};
