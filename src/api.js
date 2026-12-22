'use strict';
/** Mijoz mini ilovasi uchun API. Har bir so'rov Telegram initData bilan imzolangan. */
const express = require('express');
const { z } = require('zod');
const multer = require('multer');
const { sniffImage } = require('./util');
const cache = require('./cache');
const { reverseGeocode, reverseParts } = require('./geocode');
const { db, must } = require('./db');
const { config } = require('./config');
const yandex = require('./yandex-delivery');
const { verifyInitData } = require('./telegram');
const {
  getSettings, storeHours, deliveryQuote, priceItems, paymeCheckoutUrl, loadOrderFull, notifyOrder, receiptUrl,
} = require('./orders');

const uuid = z.string().uuid();
const phone = z.string().trim().regex(/^\+?[0-9]{9,15}$/, 'phone');

function httpError(status, code) {
  return Object.assign(new Error(code), { http: status });
}

const userCache = new Map(); // telegram_id -> { row, sig, at }
const USER_TTL = 10 * 60_000;
function rememberUser(row) {
  const prev = userCache.get(row.telegram_id);
  userCache.set(row.telegram_id, { row, sig: prev ? prev.sig : '', at: Date.now() });
}

async function auth(req, _res, next) {
  try {
    const h = req.get('authorization') || '';
    const initData = h.startsWith('tma ') ? h.slice(4) : '';
    const v = verifyInitData(initData, config.botToken);
    if (!v) throw httpError(401, 'UNAUTHORIZED');
    const u = v.user;
    const sig = [u.first_name, u.last_name, u.username, u.photo_url].join('|');
    const hit = userCache.get(u.id);
    if (hit && hit.sig === sig && Date.now() - hit.at < USER_TTL) {
      if (hit.row.is_blocked) throw httpError(403, 'BLOCKED');
      req.user = hit.row;
      return next();
    }
    const photo = typeof u.photo_url === 'string' && /^https:\/\/[a-z0-9.-]*t\.me\//i.test(u.photo_url) ? u.photo_url.slice(0, 500) : null;
    let row = must(await db().from('users').upsert({
      telegram_id: u.id,
      first_name: (u.first_name || '').slice(0, 64),
      last_name: (u.last_name || '').slice(0, 64) || null,
      username: (u.username || '').slice(0, 64) || null,
      language_code: (u.language_code || '').slice(0, 8) || null,
      tg_photo_url: photo,
      updated_at: new Date().toISOString(),
    }, { onConflict: 'telegram_id' }).select().single());
    // yangi foydalanuvchi: Telegram tili rus bo'lsa — interfeys rus tilida
    if (Date.now() - new Date(row.created_at).getTime() < 10_000 && /^ru/.test(u.language_code || '') && row.lang !== 'ru') {
      row = must(await db().from('users').update({ lang: 'ru' }).eq('telegram_id', u.id).select().single());
    }
    userCache.set(u.id, { row, sig, at: Date.now() });
    if (row.is_blocked) throw httpError(403, 'BLOCKED');
    req.user = row;
    next();
  } catch (e) { next(e); }
}

const wrap = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

const PRODUCT_FIELDS = 'id,category_id,name,description,barcode,price,stock,image_url,unit,step';
const nfix = (p) => (p ? { ...p, stock: Number(p.stock), step: Number(p.step) } : p);

function userView(u) {
  return {
    id: u.telegram_id, first_name: u.first_name, last_name: u.last_name, username: u.username, phone: u.phone,
    avatar_url: u.avatar_url || u.tg_photo_url || null, has_custom_avatar: !!u.avatar_url, lang: u.lang || 'uz',
  };
}

function router() {
  const r = express.Router();
  r.use(express.json({ limit: '32kb' }));
  r.use(auth);
  // har bir mijoz uchun alohida chegara (IP emas — operatorlar IP'ni bo'lishadi)
  const RL = require('express-rate-limit');
  const byUser = (req) => String(req.user.telegram_id);
  r.use(RL({ windowMs: 60_000, limit: 150, standardHeaders: true, legacyHeaders: false, keyGenerator: byUser }));
  const orderLimiter = RL({ windowMs: 10 * 60_000, limit: 10, standardHeaders: true, legacyHeaders: false, keyGenerator: byUser });
  const quoteLimiter = RL({ windowMs: 60_000, limit: 30, standardHeaders: true, legacyHeaders: false, keyGenerator: byUser });

  // mijoz qurilmasidagi xatolarni logga yozish (masalan, xarita yuklanmasa)
  r.post('/client-log', wrap(async (req, res) => {
    const b = z.object({ kind: z.string().max(20), msg: z.string().max(300) }).parse(req.body);
    console.warn(`[client:${b.kind}] user=${req.user.telegram_id} ${b.msg.replace(/[\r\n]/g, ' ')}`);
    res.json({ ok: true });
  }));

  // ---- Profil: til, telefon, rasm ----
  r.put('/me', wrap(async (req, res) => {
    const body = z.object({
      lang: z.enum(['uz', 'ru']).optional(),
      phone: phone.optional(),
    }).parse(req.body);
    const row = must(await db().from('users').update({ ...body, updated_at: new Date().toISOString() }).eq('telegram_id', req.user.telegram_id).select().single());
    rememberUser(row);
    res.json({ user: userView(row) });
  }));

  const avatarUpload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 8 * 1024 * 1024, files: 1 } });
  r.post('/me/avatar', avatarUpload.single('file'), wrap(async (req, res) => {
    if (!req.file) throw httpError(400, 'NO_FILE');
    const kind = sniffImage(req.file.buffer);
    if (!kind) throw httpError(400, 'ONLY_JPG_PNG_WEBP');
    // har foydalanuvchida faqat bitta fayl — eskisi ustiga yoziladi
    let img;
    try {
      const sharp = require('sharp');
      img = await sharp(req.file.buffer, { limitInputPixels: 50_000_000 }).rotate().resize({ width: 512, height: 512, fit: 'cover' }).webp({ quality: 82 }).toBuffer();
    } catch (_) { throw httpError(400, 'BAD_IMAGE'); }
    const path = `avatars/${req.user.telegram_id}.webp`;
    await db().storage.from('media').remove(['jpg', 'png'].map((e) => `avatars/${req.user.telegram_id}.${e}`));
    const { error } = await db().storage.from('media').upload(path, img, { contentType: 'image/webp', upsert: true });
    if (error) throw error;
    const { data } = db().storage.from('media').getPublicUrl(path);
    const url = `${data.publicUrl}?v=${Date.now()}`;
    const row = must(await db().from('users').update({ avatar_url: url }).eq('telegram_id', req.user.telegram_id).select().single());
    rememberUser(row);
    res.json({ user: userView(row) });
  }));

  r.delete('/me/avatar', wrap(async (req, res) => {
    await db().storage.from('media').remove(['jpg', 'png', 'webp'].map((e) => `avatars/${req.user.telegram_id}.${e}`));
    const row = must(await db().from('users').update({ avatar_url: null }).eq('telegram_id', req.user.telegram_id).select().single());
    rememberUser(row);
    res.json({ user: userView(row) });
  }));

  // Katalogning umumiy qismi (hamma uchun bir xil) — 30 soniya keshlanadi
  const publicCatalog = () => cache.memo('cat:public', 30_000, async () => {
    const [settings, categories, banners, stories] = await Promise.all([
      getSettings(),
      db().from('categories').select('id,name,subtitle,icon').eq('active', true).order('sort').order('name'),
      db().from('banners').select('id,image_url,title,link_category').eq('active', true).order('sort'),
      // istoriyalar o'chirilgan — bazaga so'rov yuborilmaydi
      Promise.resolve({ data: [], error: null }),
    ]);
    const pv = (p) => ({ id: p.id, name: p.name, price: p.price, stock: Number(p.stock), unit: p.unit, step: Number(p.step) });
    let storyList = (must(stories) || [])
      .filter((st) => !st.products || st.products.active)
      .map((st) => ({
        id: st.id,
        title: st.title,
        slides: st.slides.length ? st.slides : (st.products?.image_url ? [st.products.image_url] : []),
        product: st.products ? pv(st.products) : null,
      }))
      .filter((st) => st.slides.length);
    if (false) {
      const auto = must(await db().from('products').select('id,name,price,stock,image_url,unit,step')
        .eq('active', true).gt('stock', 0).not('image_url', 'is', null)
        .order('created_at', { ascending: false }).limit(10));
      storyList = auto.map((p) => ({ id: `auto-${p.id}`, title: p.name.slice(0, 24), slides: [p.image_url], product: pv(p) }));
    }
    return {
      store: {
        name: settings.store_name,
        support_phone: settings.support_phone,
        min_order: settings.min_order,
        free_delivery_from: settings.free_delivery_from,
        store_delivery_min: settings.store_delivery_min,
        open_time: storeHours(settings).open,
        close_time: storeHours(settings).close,
        orders_paused: !!settings.orders_paused,
        cash_enabled: settings.cash_enabled,
        payme_enabled: settings.payme_enabled && !!config.paymeMerchantId,
        maps_key: config.yandexMapsKey || null,
        store_lat: settings.store_lat,
        store_lng: settings.store_lng,
      },
      categories: must(categories),
      banners: must(banners),
      stories: storyList,
    };
  });

  r.get('/bootstrap', wrap(async (req, res) => {
    const [pub, wish, first] = await Promise.all([
      publicCatalog(),
      db().from('wishlist').select('product_id').eq('user_id', req.user.telegram_id),
      // birinchi ekran mahsulotlari ham shu so'rovda keladi — bitta so'rov kam
      listProducts({ limit: 300 }),
    ]);
    const hrs = storeHours(await getSettings());
    res.json({ ...pub, store: { ...pub.store, is_open: hrs.is_open }, user: userView(req.user), wishlist: must(wish).map((w) => w.product_id), products: first });
  }));

  function listProducts(q) {
    const key = `cat:p:${q.category || ''}:${q.q || ''}:${q.ids || ''}:${q.offset || 0}:${q.limit || 60}`;
    return cache.memo(key, 15_000, async () => {
      let query = db().from('products').select(PRODUCT_FIELDS).eq('active', true);
      if (q.category) query = query.eq('category_id', q.category);
      if (q.ids) {
        const ids = q.ids.split(',').filter((x) => uuid.safeParse(x).success).slice(0, 200);
        query = query.in('id', ids.length ? ids : ['00000000-0000-0000-0000-000000000000']);
      }
      if (q.q) {
        const safe = q.q.replace(/[%_,()\\]/g, ' ');
        query = query.or(`name.ilike.%${safe}%,barcode.ilike.%${safe}%`);
      }
      const off = q.offset || 0;
      return must(await query.order('sort').order('created_at', { ascending: false }).range(off, off + (q.limit || 60) - 1)).map(nfix);
    });
  }

  r.get('/products', wrap(async (req, res) => {
    const q = z.object({
      category: uuid.optional(),
      q: z.string().trim().max(80).optional(),
      ids: z.string().max(4000).optional(),
      offset: z.coerce.number().int().min(0).max(10000).default(0),
      limit: z.coerce.number().int().min(1).max(300).default(60),
    }).parse(req.query);
    // savat uchun (ids) — har doim yangi qoldiq
    const products = q.ids ? await (async () => { cache.clear(`cat:p:::${q.ids}`); return listProducts(q); })() : await listProducts(q);
    res.json({ products });
  }));

  // mijoz shtrix-kodni skaner qiladi — do'kondagi mahsulot qaytadi
  r.get('/barcode/:code', wrap(async (req, res) => {
    const code = z.string().regex(/^\d{6,14}$/).parse(req.params.code);
    const variants = require('./mxik').barcodeVariants(code);
    const rows = must(await db().from('products').select(PRODUCT_FIELDS).in('barcode', variants).eq('active', true).limit(1));
    if (!rows.length) throw httpError(404, 'NOT_FOUND');
    res.json({ product: nfix(rows[0]) });
  }));

  // koordinatadan manzil (Yandex xaritasi brauzerda ishlamasa — zaxira)
  const geoLimiter = require('express-rate-limit')({ windowMs: 60_000, limit: 10, standardHeaders: true, legacyHeaders: false, keyGenerator: (req) => String(req.user.telegram_id) });
  r.get('/geocode', geoLimiter, wrap(async (req, res) => {
    const q = z.object({ lat: z.coerce.number().min(37).max(46), lng: z.coerce.number().min(55).max(74) }).parse(req.query); // faqat O'zbekiston hududi
    const parts = await reverseParts(q.lat, q.lng, req.user.lang);
    const text = parts ? parts.text : await reverseGeocode(q.lat, q.lng, req.user.lang);
    res.json({ address: text, parts: parts || null });
  }));

  r.get('/products/:id', wrap(async (req, res) => {
    const id = uuid.parse(req.params.id);
    const p = must(await db().from('products').select(PRODUCT_FIELDS).eq('id', id).eq('active', true).maybeSingle());
    if (!p) throw httpError(404, 'NOT_FOUND');
    res.json({ product: nfix(p) });
  }));

  // ---- Saralanganlar ----
  r.get('/wishlist', wrap(async (req, res) => {
    const rows = must(await db().from('wishlist').select(`product_id, products(${PRODUCT_FIELDS},active)`).eq('user_id', req.user.telegram_id).order('created_at', { ascending: false }));
    res.json({ products: rows.map((w) => w.products).filter((p) => p && p.active).map(nfix) });
  }));
  r.post('/wishlist/:id', wrap(async (req, res) => {
    const id = uuid.parse(req.params.id);
    must(await db().from('wishlist').upsert({ user_id: req.user.telegram_id, product_id: id }));
    res.json({ ok: true });
  }));
  r.delete('/wishlist/:id', wrap(async (req, res) => {
    const id = uuid.parse(req.params.id);
    must(await db().from('wishlist').delete().eq('user_id', req.user.telegram_id).eq('product_id', id));
    res.json({ ok: true });
  }));

  // ---- Manzillar ----
  const addrSchema = z.object({
    name: z.string().trim().min(1).max(80),
    phone,
    address: z.string().trim().min(3).max(300),
    note: z.string().trim().max(300).optional().nullable(),
    lat: z.number().min(-90).max(90).optional().nullable(),
    lng: z.number().min(-180).max(180).optional().nullable(),
  });
  r.get('/addresses', wrap(async (req, res) => {
    // koordinatali manzillar: mini ilovada Yandex orqali, zaxira sifatida serverda ham (fonda) aniqlanadi
    const list = must(await db().from('addresses').select('*').eq('user_id', req.user.telegram_id).order('created_at', { ascending: false }));
    for (const a of list) {
      if (a.lat != null && /^📍/.test(a.address)) {
        reverseGeocode(a.lat, a.lng, req.user.lang).then((text) => {
          if (text) db().from('addresses').update({ address: text }).eq('id', a.id).then(() => {}, () => {});
        }).catch(() => {});
      }
    }
    res.json({ addresses: list });
  }));
  r.post('/addresses', wrap(async (req, res) => {
    const a = addrSchema.parse(req.body);
    const count = must(await db().from('addresses').select('id').eq('user_id', req.user.telegram_id));
    if (count.length >= 10) throw httpError(400, 'TOO_MANY_ADDRESSES');
    // yangi manzil avtomatik asosiy bo'ladi
    must(await db().from('addresses').update({ is_default: false }).eq('user_id', req.user.telegram_id));
    const row = must(await db().from('addresses').insert({ ...a, user_id: req.user.telegram_id, is_default: true }).select().single());
    must(await db().from('users').update({ phone: a.phone }).eq('telegram_id', req.user.telegram_id));
    res.json({ address: row });
  }));
  r.put('/addresses/:id', wrap(async (req, res) => {
    const id = uuid.parse(req.params.id);
    const a = addrSchema.parse(req.body);
    const row = must(await db().from('addresses').update(a).eq('id', id).eq('user_id', req.user.telegram_id).select().maybeSingle());
    if (!row) throw httpError(404, 'NOT_FOUND');
    res.json({ address: row });
  }));
  r.post('/addresses/:id/default', wrap(async (req, res) => {
    const id = uuid.parse(req.params.id);
    must(await db().from('addresses').update({ is_default: false }).eq('user_id', req.user.telegram_id));
    must(await db().from('addresses').update({ is_default: true }).eq('id', id).eq('user_id', req.user.telegram_id));
    res.json({ ok: true });
  }));
  r.delete('/addresses/:id', wrap(async (req, res) => {
    const id = uuid.parse(req.params.id);
    must(await db().from('addresses').delete().eq('id', id).eq('user_id', req.user.telegram_id));
    res.json({ ok: true });
  }));

  // ---- Buyurtma ----
  const itemsSchema = z.array(z.object({ product_id: uuid, qty: z.number().positive().max(999).transform((x) => Math.round(x * 1000) / 1000) })).min(1).max(100);

  async function resolveAddress(user, addressId) {
    const a = must(await db().from('addresses').select('*').eq('id', addressId).eq('user_id', user).maybeSingle());
    if (!a) throw httpError(400, 'ADDRESS_NOT_FOUND');
    return a;
  }

  function mergeItems(items) {
    const m = new Map();
    for (const it of items) m.set(it.product_id, Math.round(((m.get(it.product_id) || 0) + it.qty) * 1000) / 1000);
    return [...m].map(([product_id, qty]) => ({ product_id, qty }));
  }

  async function itemsWeight(items) {
    const rows = must(await db().from('products').select('id,unit').in('id', items.map((i) => i.product_id)));
    const u = new Map(rows.map((r) => [r.id, r.unit]));
    return yandex.estimateWeight(items.map((i) => ({ qty: i.qty, unit: u.get(i.product_id) })));
  }

  /** Ikki yo'l: do'kon yetkazadi (min. summadan) yoki Yandex Go (narxi Yandex'dan). */
  async function deliveryOptions(settings, address, subtotal, items) {
    const min = Number(settings.store_delivery_min || 0);
    const storeQ = deliveryQuote({ ...settings, delivery_base_fee: settings.store_delivery_fee, delivery_per_km: 0, free_delivery_from: 0 }, address, subtotal);
    const store = {
      available: subtotal >= min && storeQ.ok,
      fee: Number(settings.store_delivery_fee || 0),
      min, need: Math.max(0, min - subtotal), km: storeQ.km,
      error: !storeQ.ok ? storeQ.reason : null,
    };
    let yx = { available: false, fee: null, error: 'YANDEX_DISABLED' };
    if (settings.yandex_enabled && yandex.priceEnabled()) {
      try {
        const q = await yandex.quote({ settings, address, weight: await itemsWeight(items) });
        yx = { available: true, fee: q.fee, eta: q.eta, km: q.km };
      } catch (e) { yx = { available: false, fee: null, error: e.message }; }
    }
    return { store, yandex: yx };
  }

  r.post('/quote', quoteLimiter, wrap(async (req, res) => {
    const body = z.object({ items: itemsSchema, address_id: uuid }).parse(req.body);
    const items = mergeItems(body.items);
    const [settings, address, subtotal] = await Promise.all([
      getSettings(), resolveAddress(req.user.telegram_id, body.address_id), priceItems(items),
    ]);
    const options = await deliveryOptions(settings, address, subtotal, items);
    res.json({ subtotal, options, hours: storeHours(settings) });
  }));

  r.post('/orders', orderLimiter, wrap(async (req, res) => {
    const body = z.object({
      items: itemsSchema,
      address_id: uuid,
      payment: z.enum(['payme', 'cash']),
      delivery: z.enum(['store', 'yandex']).default('store'),
      comment: z.string().trim().max(500).optional().nullable(),
    }).parse(req.body);
    const items = mergeItems(body.items);

    const settings = await getSettings();
    const hrs = storeHours(settings);
    if (!hrs.is_open) throw httpError(409, hrs.paused ? 'STORE_PAUSED' : `STORE_CLOSED:${hrs.open}-${hrs.close}`);
    if (body.payment === 'cash' && !settings.cash_enabled) throw httpError(400, 'PAYMENT_DISABLED');
    if (body.payment === 'payme' && (!settings.payme_enabled || !config.paymeMerchantId)) throw httpError(400, 'PAYMENT_DISABLED');

    // Bir foydalanuvchida bir vaqtda ko'p to'lanmagan buyurtma bo'lishining oldini olish
    const pending = must(await db().from('orders').select('id').eq('user_id', req.user.telegram_id).eq('status', 'awaiting_payment'));
    if (pending.length >= 3) throw httpError(429, 'TOO_MANY_PENDING');

    const address = await resolveAddress(req.user.telegram_id, body.address_id);
    const subtotal = await priceItems(items);
    const opts = await deliveryOptions(settings, address, subtotal, items);
    const chosen = opts[body.delivery];
    if (!chosen.available) {
      if (body.delivery === 'store' && chosen.need > 0) throw httpError(409, 'STORE_MIN:' + chosen.min);
      throw httpError(409, chosen.error || 'DELIVERY_UNAVAILABLE');
    }
    const q = { fee: chosen.fee, km: chosen.km ?? null };

    const { data: order, error } = await db().rpc('place_order', {
      p_user: req.user.telegram_id,
      p_items: items,
      p_payment: body.payment,
      p_address: { name: address.name, phone: address.phone, address: address.address, note: address.note, lat: address.lat, lng: address.lng },
      p_delivery_fee: q.fee,
      p_delivery_km: q.km,
      p_comment: body.comment || null,
    });
    if (error) {
      const m = /(OUT_OF_STOCK|PRODUCT_NOT_FOUND|MIN_ORDER|EMPTY_CART|BAD_QTY)(:.*)?/.exec(error.message || '');
      if (m) throw httpError(409, m[0]);
      throw error;
    }

    must(await db().from('orders').update({ delivery_method: body.delivery }).eq('id', order.id));
    cache.clear('cat:');
    if (body.payment === 'cash') notifyOrder(order.id);
    res.json({
      order: { id: order.id, number: order.number, total: order.total, status: order.status },
      pay_url: body.payment === 'payme' ? paymeCheckoutUrl(order, req.user.lang) : null,
    });
  }));

  r.get('/orders', wrap(async (req, res) => {
    const rows = must(await db().from('orders')
      .select('id,number,status,payment_method,payment_status,total,created_at')
      .eq('user_id', req.user.telegram_id).order('created_at', { ascending: false }).limit(50));
    res.json({ orders: rows });
  }));

  r.get('/orders/:id', wrap(async (req, res) => {
    const id = uuid.parse(req.params.id);
    const o = must(await db().from('orders').select('id,user_id').eq('id', id).maybeSingle());
    if (!o || o.user_id !== req.user.telegram_id) throw httpError(404, 'NOT_FOUND');
    const full = await loadOrderFull(id);
    delete full.stock_returned;
    res.json({
      order: { ...full, receipt_url: receiptUrl(full) },
      pay_url: full.status === 'awaiting_payment' ? paymeCheckoutUrl(full, req.user.lang) : null,
    });
  }));

  r.post('/orders/:id/cancel', wrap(async (req, res) => {
    const id = uuid.parse(req.params.id);
    const o = must(await db().from('orders').select('*').eq('id', id).maybeSingle());
    if (!o || o.user_id !== req.user.telegram_id) throw httpError(404, 'NOT_FOUND');
    // mijoz faqat to'lanmagan va hali ishga olinmagan buyurtmani bekor qila oladi
    if (o.payment_status !== 'unpaid' || !['awaiting_payment', 'new'].includes(o.status)) throw httpError(409, 'CANNOT_CANCEL');
    if (o.status === 'awaiting_payment') {
      const active = must(await db().from('payme_transactions').select('id').eq('order_id', id).in('state', [1, 2]));
      if (active.length) throw httpError(409, 'PAYMENT_IN_PROGRESS');
    }
    must(await db().rpc('cancel_order', { p_order: id }));
    cache.clear('cat:');
    res.json({ ok: true });
  }));

  return r;
}

module.exports = { router, httpError };
