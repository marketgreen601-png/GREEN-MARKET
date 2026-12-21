'use strict';
/** Mijoz mini ilovasi uchun API. Har bir so'rov Telegram initData bilan imzolangan. */
const express = require('express');
const { z } = require('zod');
const multer = require('multer');
const { sniffImage } = require('./util');
const { db, must } = require('./db');
const { config } = require('./config');
const { verifyInitData } = require('./telegram');
const {
  getSettings, deliveryQuote, priceItems, paymeCheckoutUrl, loadOrderFull, notifyOrder, receiptUrl,
} = require('./orders');

const uuid = z.string().uuid();
const phone = z.string().trim().regex(/^\+?[0-9]{9,15}$/, 'phone');

function httpError(status, code) {
  return Object.assign(new Error(code), { http: status });
}

async function auth(req, _res, next) {
  try {
    const h = req.get('authorization') || '';
    const initData = h.startsWith('tma ') ? h.slice(4) : '';
    const v = verifyInitData(initData, config.botToken);
    if (!v) throw httpError(401, 'UNAUTHORIZED');
    const u = v.user;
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
    if (row.is_blocked) throw httpError(403, 'BLOCKED');
    req.user = row;
    next();
  } catch (e) { next(e); }
}

const wrap = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

const PRODUCT_FIELDS = 'id,category_id,name,description,barcode,price,stock,image_url';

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

  // ---- Profil: til, telefon, rasm ----
  r.put('/me', wrap(async (req, res) => {
    const body = z.object({
      lang: z.enum(['uz', 'ru']).optional(),
      phone: phone.optional(),
    }).parse(req.body);
    const row = must(await db().from('users').update({ ...body, updated_at: new Date().toISOString() }).eq('telegram_id', req.user.telegram_id).select().single());
    res.json({ user: userView(row) });
  }));

  const avatarUpload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 2 * 1024 * 1024, files: 1 } });
  r.post('/me/avatar', avatarUpload.single('file'), wrap(async (req, res) => {
    if (!req.file) throw httpError(400, 'NO_FILE');
    const kind = sniffImage(req.file.buffer);
    if (!kind) throw httpError(400, 'ONLY_JPG_PNG_WEBP');
    // har foydalanuvchida faqat bitta fayl — eskisi ustiga yoziladi
    const path = `avatars/${req.user.telegram_id}.${kind.ext}`;
    for (const ext of ['jpg', 'png', 'webp']) {
      if (ext !== kind.ext) await db().storage.from('media').remove([`avatars/${req.user.telegram_id}.${ext}`]);
    }
    const { error } = await db().storage.from('media').upload(path, req.file.buffer, { contentType: kind.mime, upsert: true });
    if (error) throw error;
    const { data } = db().storage.from('media').getPublicUrl(path);
    const url = `${data.publicUrl}?v=${Date.now()}`;
    const row = must(await db().from('users').update({ avatar_url: url }).eq('telegram_id', req.user.telegram_id).select().single());
    res.json({ user: userView(row) });
  }));

  r.delete('/me/avatar', wrap(async (req, res) => {
    await db().storage.from('media').remove(['jpg', 'png', 'webp'].map((e) => `avatars/${req.user.telegram_id}.${e}`));
    const row = must(await db().from('users').update({ avatar_url: null }).eq('telegram_id', req.user.telegram_id).select().single());
    res.json({ user: userView(row) });
  }));

  r.get('/bootstrap', wrap(async (req, res) => {
    const [settings, categories, banners, stories, wish] = await Promise.all([
      getSettings(),
      db().from('categories').select('id,name,subtitle').eq('active', true).order('sort').order('name'),
      db().from('banners').select('id,image_url,title,link_category').eq('active', true).order('sort'),
      db().from('stories').select('id,title,slides,product_id,products(id,name,price,stock,image_url,active)').eq('active', true).order('sort').order('created_at', { ascending: false }),
      db().from('wishlist').select('product_id').eq('user_id', req.user.telegram_id),
    ]);

    let storyList = (must(stories) || [])
      .filter((s) => !s.products || s.products.active)
      .map((s) => ({
        id: s.id,
        title: s.title,
        slides: s.slides.length ? s.slides : (s.products?.image_url ? [s.products.image_url] : []),
        product: s.products ? { id: s.products.id, name: s.products.name, price: s.products.price, stock: s.products.stock } : null,
      }))
      .filter((s) => s.slides.length);

    // Admin istoriya qo'shmagan bo'lsa — yangi mahsulotlardan avtomatik istoriyalar
    if (!storyList.length) {
      const auto = must(await db().from('products').select('id,name,price,stock,image_url')
        .eq('active', true).gt('stock', 0).not('image_url', 'is', null)
        .order('created_at', { ascending: false }).limit(10));
      storyList = auto.map((p) => ({
        id: `auto-${p.id}`, title: p.name.slice(0, 24), slides: [p.image_url],
        product: { id: p.id, name: p.name, price: p.price, stock: p.stock },
      }));
    }

    res.json({
      store: {
        name: settings.store_name,
        support_phone: settings.support_phone,
        min_order: settings.min_order,
        free_delivery_from: settings.free_delivery_from,
        cash_enabled: settings.cash_enabled,
        payme_enabled: settings.payme_enabled && !!config.paymeMerchantId,
        maps_key: config.yandexMapsKey || null,
        store_lat: settings.store_lat,
        store_lng: settings.store_lng,
      },
      user: userView(req.user),
      categories: must(categories),
      banners: must(banners),
      stories: storyList,
      wishlist: must(wish).map((w) => w.product_id),
    });
  }));

  r.get('/products', wrap(async (req, res) => {
    const q = z.object({
      category: uuid.optional(),
      q: z.string().trim().max(80).optional(),
      ids: z.string().max(4000).optional(),
      offset: z.coerce.number().int().min(0).max(10000).default(0),
    }).parse(req.query);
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
    const rows = must(await query.order('sort').order('created_at', { ascending: false }).range(q.offset, q.offset + 59));
    res.json({ products: rows });
  }));

  r.get('/products/:id', wrap(async (req, res) => {
    const id = uuid.parse(req.params.id);
    const p = must(await db().from('products').select(PRODUCT_FIELDS).eq('id', id).eq('active', true).maybeSingle());
    if (!p) throw httpError(404, 'NOT_FOUND');
    res.json({ product: p });
  }));

  // ---- Saralanganlar ----
  r.get('/wishlist', wrap(async (req, res) => {
    const rows = must(await db().from('wishlist').select(`product_id, products(${PRODUCT_FIELDS},active)`).eq('user_id', req.user.telegram_id).order('created_at', { ascending: false }));
    res.json({ products: rows.map((w) => w.products).filter((p) => p && p.active) });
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
    res.json({ addresses: must(await db().from('addresses').select('*').eq('user_id', req.user.telegram_id).order('created_at', { ascending: false })) });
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
  const itemsSchema = z.array(z.object({ product_id: uuid, qty: z.number().int().min(1).max(999) })).min(1).max(100);

  async function resolveAddress(user, addressId) {
    const a = must(await db().from('addresses').select('*').eq('id', addressId).eq('user_id', user).maybeSingle());
    if (!a) throw httpError(400, 'ADDRESS_NOT_FOUND');
    return a;
  }

  function mergeItems(items) {
    const m = new Map();
    for (const it of items) m.set(it.product_id, (m.get(it.product_id) || 0) + it.qty);
    return [...m].map(([product_id, qty]) => ({ product_id, qty }));
  }

  r.post('/quote', wrap(async (req, res) => {
    const body = z.object({ items: itemsSchema, address_id: uuid }).parse(req.body);
    const items = mergeItems(body.items);
    const [settings, address, subtotal] = await Promise.all([
      getSettings(), resolveAddress(req.user.telegram_id, body.address_id), priceItems(items),
    ]);
    const q = deliveryQuote(settings, address, subtotal);
    if (!q.ok) throw httpError(400, 'OUT_OF_ZONE');
    res.json({ subtotal, delivery_fee: q.fee, delivery_km: q.km, total: subtotal + q.fee });
  }));

  r.post('/orders', wrap(async (req, res) => {
    const body = z.object({
      items: itemsSchema,
      address_id: uuid,
      payment: z.enum(['payme', 'cash']),
      comment: z.string().trim().max(500).optional().nullable(),
    }).parse(req.body);
    const items = mergeItems(body.items);

    const settings = await getSettings();
    if (body.payment === 'cash' && !settings.cash_enabled) throw httpError(400, 'PAYMENT_DISABLED');
    if (body.payment === 'payme' && (!settings.payme_enabled || !config.paymeMerchantId)) throw httpError(400, 'PAYMENT_DISABLED');

    // Bir foydalanuvchida bir vaqtda ko'p to'lanmagan buyurtma bo'lishining oldini olish
    const pending = must(await db().from('orders').select('id').eq('user_id', req.user.telegram_id).eq('status', 'awaiting_payment'));
    if (pending.length >= 3) throw httpError(429, 'TOO_MANY_PENDING');

    const address = await resolveAddress(req.user.telegram_id, body.address_id);
    const subtotal = await priceItems(items);
    const q = deliveryQuote(settings, address, subtotal);
    if (!q.ok) throw httpError(400, 'OUT_OF_ZONE');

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
    res.json({ ok: true });
  }));

  return r;
}

module.exports = { router, httpError };
