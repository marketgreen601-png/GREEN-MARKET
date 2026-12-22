'use strict';
/**
 * Admin: parol bilan himoyalangan admin bot + admin panel API.
 * Himoya qatlamlari:
 *  1) Faqat ADMIN_IDS ro'yxatidagi Telegram ID'lar (boshqalarga bot umuman javob bermaydi)
 *  2) Admin bot imzolagan initData (ADMIN_BOT_TOKEN bilan tekshiriladi)
 *  3) Botda parol kiritilgan va sessiya muddati tugamagan bo'lishi shart
 *  4) 5 marta noto'g'ri parol → 30 daqiqaga bloklanadi
 */
const express = require('express');
const multer = require('multer');
const crypto = require('crypto');
const { z } = require('zod');
const { db, must, audit } = require('./db');
const { config } = require('./config');
const { tg, verifyInitData, safeEqualStr } = require('./telegram');
const { loadOrderFull, notifyStatus, adminKeyboard, orderText, STATUS_UZ } = require('./orders');
const { httpError } = require('./api');
const { sniffImage } = require('./util');
const cache = require('./cache');
const yandex = require('./yandex-delivery');
const { getSettings } = require('./orders');

const MAX_FAILS = 5;
const LOCK_MIN = 30;

const isAdmin = (id) => config.adminIds.includes(Number(id));

async function getSession(id) {
  const { data } = await db().from('admin_sessions').select('*').eq('telegram_id', id).maybeSingle();
  return data;
}
const getSessionCached = (id) => cache.memo(`adm:s:${id}`, 60_000, () => getSession(id));
async function saveSession(id, patch) {
  must(await db().from('admin_sessions').upsert({ telegram_id: id, ...patch, updated_at: new Date().toISOString() }));
  cache.clear(`adm:s:${id}`);
}
const sessionValid = (s) => s && s.authed_until && new Date(s.authed_until) > new Date();

// ---------------- Admin bot (webhook) ----------------
async function send(chatId, text, extra = {}) {
  return tg(config.adminBotToken, 'sendMessage', { chat_id: chatId, text, parse_mode: 'HTML', ...extra });
}

// Eslatma: pastki (reply) klaviaturadagi web_app tugmasi mini ilovaga initData bermaydi,
// shuning uchun panel faqat inline tugma va menyu tugmasi orqali ochiladi.
const panelUrl = () => `${config.publicUrl}/admin.html`;

function panelKeyboard() {
  return {
    keyboard: [[{ text: '📦 Yangi buyurtmalar' }, { text: '🚪 Chiqish' }]],
    resize_keyboard: true,
    is_persistent: true,
  };
}

function panelInline() {
  return { inline_keyboard: [[{ text: '🛠 Admin panelni ochish', web_app: { url: panelUrl() } }]] };
}

async function setAdminMenu(chatId, on) {
  await tg(config.adminBotToken, 'setChatMenuButton', {
    chat_id: chatId,
    menu_button: on ? { type: 'web_app', text: 'Admin panel', web_app: { url: panelUrl() } } : { type: 'commands' },
  });
}

async function sendPanel(id, text) {
  await send(id, text, { reply_markup: panelKeyboard() });
  await send(id, '👇 Panelni ochish uchun bosing (yoki chap pastdagi "Admin panel" tugmasi):', { reply_markup: panelInline() });
  await setAdminMenu(id, true);
}

// barcha adminlarga xavfsizlik xabari
async function alertAdmins(text, except) {
  for (const aid of config.adminIds) {
    if (aid === except) continue;
    await tg(config.adminBotToken, 'sendMessage', { chat_id: aid, text });
  }
}

async function handleAdminUpdate(update) {
  const msg = update.message;
  const cb = update.callback_query;
  const from = msg?.from || cb?.from;
  if (!from || !isAdmin(from.id)) return; // begonalarga hech qanday javob yo'q
  if (msg && msg.chat?.type !== 'private') return;

  const id = from.id;
  let s = await getSession(id);

  if (s?.locked_until && new Date(s.locked_until) > new Date()) {
    if (cb) await tg(config.adminBotToken, 'answerCallbackQuery', { callback_query_id: cb.id, text: 'Bloklangan', show_alert: true });
    else await send(id, '⛔ Juda ko\'p noto\'g\'ri urinish. Keyinroq qayta urinib ko\'ring.');
    return;
  }

  if (cb) {
    if (!sessionValid(s)) {
      await tg(config.adminBotToken, 'answerCallbackQuery', { callback_query_id: cb.id, text: 'Avval /start orqali parol kiriting', show_alert: true });
      return;
    }
    return handleCallback(cb);
  }

  const text = (msg.text || '').trim();

  if (s?.awaiting_password && text && !text.startsWith('/')) {
    // parolli xabarni chatdan darhol o'chiramiz
    await tg(config.adminBotToken, 'deleteMessage', { chat_id: id, message_id: msg.message_id });
    if (config.adminPassword && safeEqualStr(text, config.adminPassword)) {
      const until = new Date(Date.now() + config.adminSessionHours * 3600_000);
      await saveSession(id, { authed_until: until.toISOString(), failed_attempts: 0, locked_until: null, awaiting_password: false });
      await audit(id, 'admin.login', {});
      alertAdmins(`🔐 Admin panelga kirildi: ${from.first_name || ''} (ID ${id}), ${new Date().toLocaleString('ru-RU', { timeZone: 'Asia/Tashkent' })}`, id);
      await sendPanel(id, `✅ Xush kelibsiz! Sessiya ${config.adminSessionHours} soat amal qiladi.`);
    } else {
      const fails = (s.failed_attempts || 0) + 1;
      const patch = { failed_attempts: fails };
      if (fails >= MAX_FAILS) {
        patch.locked_until = new Date(Date.now() + LOCK_MIN * 60_000).toISOString();
        patch.failed_attempts = 0;
        patch.awaiting_password = false;
      }
      await saveSession(id, patch);
      await audit(id, 'admin.login_failed', { fails });
      if (fails >= MAX_FAILS) alertAdmins(`⚠️ Admin botda ${MAX_FAILS} marta noto'g'ri parol kiritildi (ID ${id}). Kirish ${LOCK_MIN} daqiqaga bloklandi. Agar bu siz bo'lmasangiz — parolni darhol almashtiring.`);
      await send(id, fails >= MAX_FAILS ? `⛔ ${LOCK_MIN} daqiqaga bloklandi.` : `❌ Parol noto'g'ri. Qolgan urinishlar: ${MAX_FAILS - fails}`);
    }
    return;
  }

  if (text === '/start' || text === '/login') {
    if (sessionValid(s)) {
      await sendPanel(id, 'Siz tizimdasiz.');
    } else {
      await setAdminMenu(id, false);
      await saveSession(id, { awaiting_password: true });
      await send(id, '🔐 Parolni kiriting:', { reply_markup: { remove_keyboard: true } });
    }
    return;
  }

  if (text === '/logout' || text === '🚪 Chiqish') {
    await saveSession(id, { authed_until: null, awaiting_password: false });
    await setAdminMenu(id, false);
    await send(id, 'Chiqdingiz.', { reply_markup: { remove_keyboard: true } });
    return;
  }

  if (!sessionValid(s)) {
    await send(id, 'Kirish uchun /start bosing.');
    return;
  }

  if (text === '📦 Yangi buyurtmalar' || text === '/orders') {
    const rows = must(await db().from('orders').select('id').in('status', ['new', 'in_progress', 'delivering']).order('created_at', { ascending: false }).limit(10));
    if (!rows.length) return send(id, 'Faol buyurtmalar yo\'q.');
    for (const r of rows.reverse()) {
      const o = await loadOrderFull(r.id);
      await send(id, orderText(o, true), { reply_markup: adminKeyboard(o) });
    }
    return;
  }

  await send(id, 'Buyruqlar: /orders, /logout', { reply_markup: panelInline() });
}

async function setOrderStatus(orderId, status, actor) {
  const o = must(await db().from('orders').select('*').eq('id', orderId).single());
  if (o.status === 'cancelled' || o.status === 'done') throw httpError(409, 'ORDER_CLOSED');
  if (o.status === 'awaiting_payment' && status !== 'cancelled') throw httpError(409, 'NOT_PAID');
  if (status === 'cancelled') {
    if (o.payment_method === 'payme' && o.payment_status === 'paid') {
      // to'langan Payme buyurtmasini faqat Payme kabinetidan qaytarish mumkin
      throw httpError(409, 'REFUND_VIA_PAYME');
    }
    if (o.payment_method === 'payme') {
      // mijoz aynan hozir to'layotgan bo'lsa — bekor qilinmaydi
      const active = must(await db().from('payme_transactions').select('id').eq('order_id', orderId).in('state', [1, 2]).limit(1));
      if (active.length) throw httpError(409, 'PAYMENT_IN_PROGRESS');
    }
    must(await db().rpc('cancel_order', { p_order: orderId }));
  } else {
    must(await db().from('orders').update({ status, updated_at: new Date().toISOString() }).eq('id', orderId));
  }
  await audit(actor, 'order.status', { orderId, status });
  const fresh = must(await db().from('orders').select('*').eq('id', orderId).single());
  notifyStatus(fresh);
  return fresh;
}

async function markCashPaid(orderId, actor) {
  const o = must(await db().from('orders').select('*').eq('id', orderId).single());
  if (o.payment_method !== 'cash' || o.status === 'cancelled') throw httpError(409, 'NOT_CASH');
  must(await db().from('orders').update({ payment_status: 'paid', paid_at: new Date().toISOString(), updated_at: new Date().toISOString() }).eq('id', orderId));
  await audit(actor, 'order.cash_paid', { orderId });
}

async function handleCallback(cb) {
  const data = cb.data || '';
  let answer = 'OK';
  try {
    let m;
    if ((m = /^st:([0-9a-f-]{36}):(in_progress|delivering|done|cancelled)$/.exec(data))) {
      await setOrderStatus(m[1], m[2], cb.from.id);
      answer = STATUS_UZ[m[2]];
    } else if ((m = /^paid:([0-9a-f-]{36})$/.exec(data))) {
      await markCashPaid(m[1], cb.from.id);
      answer = "To'landi";
    } else {
      answer = "Noma'lum amal";
    }
    if (m && cb.message) {
      const o = await loadOrderFull(m[1]);
      await tg(config.adminBotToken, 'editMessageText', {
        chat_id: cb.message.chat.id, message_id: cb.message.message_id,
        text: orderText(o, true), parse_mode: 'HTML', reply_markup: adminKeyboard(o),
      });
    }
  } catch (e) {
    answer = e.message === 'REFUND_VIA_PAYME' ? "Payme to'lovini kabinet orqali qaytaring" : `Xato: ${e.message}`;
  }
  await tg(config.adminBotToken, 'answerCallbackQuery', { callback_query_id: cb.id, text: answer.slice(0, 190) });
}

// ---------------- Admin panel API ----------------
async function adminAuth(req, _res, next) {
  try {
    const h = req.get('authorization') || '';
    const initData = h.startsWith('tma ') ? h.slice(4) : '';
    // admin panel ma'lumoti 6 soatdan eski bo'lsa qabul qilinmaydi
    const v = verifyInitData(initData, config.adminBotToken, 6 * 3600);
    if (!v || !isAdmin(v.user.id)) throw httpError(401, 'UNAUTHORIZED');
    const s = await getSessionCached(v.user.id);
    if (!sessionValid(s)) { cache.clear(`adm:s:${v.user.id}`); throw httpError(401, 'SESSION_EXPIRED'); }
    req.admin = v.user.id;
    next();
  } catch (e) { next(e); }
}

const wrap = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
const uuid = z.string().uuid();
const url = z.string().trim().url().max(500).refine((u) => u.startsWith('https://'), 'https');
const now = () => new Date().toISOString();

function router() {
  const r = express.Router();
  r.use(adminAuth);
  r.use((req, res, next) => {
    if (req.method !== 'GET') res.on('finish', () => { if (res.statusCode < 400) cache.clear('cat:'); });
    next();
  });
  const json = express.json({ limit: '64kb' });

  r.get('/me', (req, res) => res.json({ id: req.admin }));

  r.get('/stats', wrap(async (_req, res) => {
    const today = new Date(); today.setHours(0, 0, 0, 0);
    const [orders, products, low] = await Promise.all([
      db().from('orders').select('total,payment_status,status').gte('created_at', today.toISOString()),
      db().from('products').select('id', { count: 'exact', head: true }).eq('active', true),
      db().from('products').select('id,name,stock').eq('active', true).lte('stock', 5).order('stock').limit(20),
    ]);
    const o = must(orders);
    res.json({
      today_orders: o.filter((x) => x.status !== 'cancelled' && x.status !== 'awaiting_payment').length,
      today_revenue: o.filter((x) => x.payment_status === 'paid').reduce((a, b) => a + Number(b.total), 0),
      products: products.count || 0,
      low_stock: must(low),
    });
  }));

  // ---- Rasm yuklash ----
  // rasm telefon ekrani uchun optimallashtiriladi (1600 px, WebP) — tez ochiladi
  const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 15 * 1024 * 1024, files: 1 } });
  const uploadLimiter = require('express-rate-limit')({ windowMs: 10 * 60_000, limit: 60, standardHeaders: true, legacyHeaders: false });
  r.post('/upload', uploadLimiter, upload.single('file'), wrap(async (req, res) => {
    if (!req.file) throw httpError(400, 'NO_FILE');
    const kind = sniffImage(req.file.buffer);
    if (!kind) throw httpError(400, 'ONLY_JPG_PNG_WEBP');
    let img;
    try { img = await require('./images').optimize(req.file.buffer); } catch (_) { throw httpError(400, 'BAD_IMAGE'); }
    const path = `${new Date().toISOString().slice(0, 7)}/${crypto.randomUUID()}.${img.ext}`;
    const { error } = await db().storage.from('media').upload(path, img.buf, { contentType: img.mime, upsert: false, cacheControl: '31536000' });
    if (error) throw error;
    const { data } = db().storage.from('media').getPublicUrl(path);
    res.json({ url: data.publicUrl });
  }));

  // ---- Kategoriyalar ----
  const catSchema = z.object({
    name: z.string().trim().min(1).max(80),
    icon: z.string().trim().regex(/^[a-z]{2,20}$/).optional().nullable(),
    subtitle: z.string().trim().max(120).optional().nullable(),
    sort: z.number().int().min(-9999).max(9999).default(0),
    active: z.boolean().default(true),
  });
  r.get('/categories', wrap(async (_req, res) => res.json({ categories: must(await db().from('categories').select('*').order('sort').order('name')) })));
  r.post('/categories', json, wrap(async (req, res) => {
    const row = must(await db().from('categories').insert(catSchema.parse(req.body)).select().single());
    await audit(req.admin, 'category.create', { id: row.id });
    res.json({ category: row });
  }));
  r.put('/categories/:id', json, wrap(async (req, res) => {
    const row = must(await db().from('categories').update(catSchema.parse(req.body)).eq('id', uuid.parse(req.params.id)).select().single());
    res.json({ category: row });
  }));
  r.delete('/categories/:id', wrap(async (req, res) => {
    must(await db().from('categories').delete().eq('id', uuid.parse(req.params.id)));
    await audit(req.admin, 'category.delete', { id: req.params.id });
    res.json({ ok: true });
  }));

  // ---- Mahsulotlar ----
  const prodSchema = z.object({
    category_id: uuid.nullable().optional(),
    name: z.string().trim().min(1).max(200),
    description: z.string().trim().max(2000).optional().nullable(),
    barcode: z.string().trim().max(32).optional().nullable(),
    price: z.number().int().min(1).max(1_000_000_000),
    stock: z.number().min(0).max(1_000_000),
    unit: z.enum(['pcs', 'kg']).default('pcs'),
    step: z.number().positive().max(100).default(1),
    image_url: url.optional().nullable(),
    image_credit: z.string().trim().max(120).optional().nullable(),
    ikpu_code: z.string().trim().regex(/^\d{17}$/, 'MXIK 17 raqam').optional().nullable().or(z.literal('')),
    package_code: z.string().trim().max(32).optional().nullable(),
    units: z.number().int().min(0).max(99999999).optional().nullable(),
    vat_percent: z.number().int().min(0).max(100).default(0), // YaTT — QQS to'lovchisi emas
    active: z.boolean().default(true),
    sort: z.number().int().min(-9999).max(9999).default(0),
  });
  r.get('/products', wrap(async (req, res) => {
    const q = z.object({ q: z.string().trim().max(80).optional(), category: uuid.optional(), offset: z.coerce.number().int().min(0).default(0) }).parse(req.query);
    let query = db().from('products').select('*', { count: 'exact' });
    if (q.category) query = query.eq('category_id', q.category);
    if (q.q) { const safe = q.q.replace(/[%_,()\\]/g, ' '); query = query.or(`name.ilike.%${safe}%,barcode.ilike.%${safe}%`); }
    const { data, error, count } = await query.order('created_at', { ascending: false }).range(q.offset, q.offset + 49);
    if (error) throw error;
    res.json({ products: data, total: count });
  }));
  // Shtrix-kod skaner qilinganda: avval do'kondagi mahsulot, bo'lmasa MXIK katalogi
  r.get('/barcode/:code', wrap(async (req, res) => {
    const code = z.string().regex(/^[0-9A-Za-z-]{4,32}$/).parse(req.params.code);
    const mx = require('./mxik');
    const variants = mx.barcodeVariants(code);
    const offP = require('./off').lookup(variants.find((v) => v.length === 13) || code).catch(() => null);
    const existing = must(await db().from('products').select('*').in('barcode', variants).order('active', { ascending: false }).limit(1));
    if (existing.length) return res.json({ product: existing[0], off: await offP });
    const res1 = mx.search(code, 25);
    const exact = res1.find((x) => !x.similar) || null;
    // karobka kodi bo'lsa — dona kodini saqlaymiz
    const unitCode = exact && exact.barcode ? exact.barcode : (variants.find((v) => v.length === 13) || code);
    const catKey = exact ? exact.cat : (res1[0] && res1[0].cat) || null;
    const off = await offP;
    res.json({ product: null, off, mxik: exact, barcode: unitCode, similar: exact ? [] : res1.filter((x) => x.similar).slice(0, 10), cat: catKey ? { key: catKey, name: mx.CAT_NAMES[catKey] } : null });
  }));
  // Open Food Facts'dan mahsulot rasmini olib, optimallashtirib saqlash
  r.post('/products/image-from-catalog', json, uploadLimiter, wrap(async (req, res) => {
    const { barcode } = z.object({ barcode: z.string().regex(/^\d{8,14}$/) }).parse(req.body);
    const off = require('./off');
    const mx = require('./mxik');
    let info = null;
    for (const v of mx.barcodeVariants(barcode)) { info = await off.lookup(v); if (info && info.image) break; }
    if (!info || !info.image) throw httpError(404, 'NO_CATALOG_IMAGE');
    let buf;
    try { buf = await off.downloadImage(info.image_full || info.image); } catch (_) { buf = await off.downloadImage(info.image); }
    let img;
    try { img = await require('./images').optimize(buf); } catch (_) { throw httpError(400, 'BAD_IMAGE'); }
    const path = `${new Date().toISOString().slice(0, 7)}/${crypto.randomUUID()}.${img.ext}`;
    const { error } = await db().storage.from('media').upload(path, img.buf, { contentType: img.mime, upsert: false, cacheControl: '31536000' });
    if (error) throw error;
    res.json({ url: db().storage.from('media').getPublicUrl(path).data.publicUrl, credit: 'Open Food Facts (CC BY-SA)' });
  }));

  // MXIK katalogidan qidirish (nom yoki shtrix-kod)
  r.get('/mxik', wrap(async (req, res) => {
    const { q } = z.object({ q: z.string().trim().min(1).max(80) }).parse(req.query);
    res.json({ results: require('./mxik').search(q, 25) });
  }));
  r.get('/products/:id', wrap(async (req, res) => {
    const row = must(await db().from('products').select('*').eq('id', uuid.parse(req.params.id)).maybeSingle());
    if (!row) throw httpError(404, 'NOT_FOUND');
    res.json({ product: row });
  }));
  const normProduct = (p) => {
    if (p.unit === 'pcs') { p.step = 1; p.stock = Math.floor(p.stock); }
    p.stock = Math.round(p.stock * 1000) / 1000;
    return p;
  };
  r.post('/products', json, wrap(async (req, res) => {
    const p = normProduct(prodSchema.parse(req.body));
    if (p.ikpu_code === '') p.ikpu_code = null;
    const row = must(await db().from('products').insert(p).select().single());
    await audit(req.admin, 'product.create', { id: row.id, name: row.name });
    res.json({ product: row });
  }));
  r.put('/products/:id', json, wrap(async (req, res) => {
    const p = normProduct(prodSchema.parse(req.body));
    if (p.ikpu_code === '') p.ikpu_code = null;
    const row = must(await db().from('products').update({ ...p, updated_at: now() }).eq('id', uuid.parse(req.params.id)).select().single());
    await audit(req.admin, 'product.update', { id: row.id });
    res.json({ product: row });
  }));
  // tezkor o'zgartirish: faqat soni, narxi yoki sotuvdaligi
  r.patch('/products/:id', json, wrap(async (req, res) => {
    const p = z.object({
      stock: z.number().min(0).max(1_000_000).optional(),
      price: z.number().int().min(1).max(1_000_000_000).optional(),
      active: z.boolean().optional(),
    }).strict().parse(req.body);
    const row = must(await db().from('products').update({ ...p, updated_at: now() }).eq('id', uuid.parse(req.params.id)).select().single());
    await audit(req.admin, 'product.patch', { id: row.id, ...p });
    res.json({ product: row });
  }));
  r.delete('/products/:id', wrap(async (req, res) => {
    // buyurtmalar tarixini buzmaslik uchun o'chirmaymiz, faqat yashiramiz
    must(await db().from('products').update({ active: false, updated_at: now() }).eq('id', uuid.parse(req.params.id)));
    await audit(req.admin, 'product.hide', { id: req.params.id });
    res.json({ ok: true });
  }));

  // ---- Istoriyalar ----
  const storySchema = z.object({
    title: z.string().trim().min(1).max(60),
    product_id: uuid.nullable().optional(),
    slides: z.array(url).max(10).default([]),
    sort: z.number().int().min(-9999).max(9999).default(0),
    active: z.boolean().default(true),
  });
  r.get('/stories', wrap(async (_req, res) => res.json({ stories: must(await db().from('stories').select('*, products(name)').order('sort').order('created_at', { ascending: false })) })));
  r.post('/stories', json, wrap(async (req, res) => res.json({ story: must(await db().from('stories').insert(storySchema.parse(req.body)).select().single()) })));
  r.put('/stories/:id', json, wrap(async (req, res) => res.json({ story: must(await db().from('stories').update(storySchema.parse(req.body)).eq('id', uuid.parse(req.params.id)).select().single()) })));
  r.post('/stories/reorder', json, wrap(async (req, res) => {
    const { ids } = z.object({ ids: z.array(uuid).max(200) }).parse(req.body);
    await Promise.all(ids.map((id, i) => db().from('stories').update({ sort: i }).eq('id', id)));
    res.json({ ok: true });
  }));
  r.delete('/demo', wrap(async (req, res) => {
    // demo ma'lumotlarni o'chirish (buyurtmalar tarixi saqlanadi)
    must(await db().from('stories').delete().eq('is_demo', true));
    must(await db().from('banners').delete().eq('is_demo', true));
    must(await db().from('products').update({ active: false }).eq('is_demo', true));
    const { data: used } = await db().from('order_items').select('product_id').not('product_id', 'is', null);
    const keep = new Set((used || []).map((x) => x.product_id));
    const { data: demo } = await db().from('products').select('id').eq('is_demo', true);
    const del = (demo || []).map((x) => x.id).filter((id) => !keep.has(id));
    if (del.length) must(await db().from('products').delete().in('id', del));
    const { data: dcats } = await db().from('categories').select('id').eq('is_demo', true);
    for (const c of dcats || []) {
      const { data: left } = await db().from('products').select('id').eq('category_id', c.id).eq('active', true).limit(1);
      if (!left || !left.length) await db().from('categories').delete().eq('id', c.id);
    }
    await audit(req.admin, 'demo.delete', {});
    res.json({ ok: true });
  }));
  r.get('/demo', wrap(async (_req, res) => {
    const { count } = await db().from('products').select('id', { count: 'exact', head: true }).eq('is_demo', true).eq('active', true);
    res.json({ products: count || 0 });
  }));
  r.delete('/stories/:id', wrap(async (req, res) => { must(await db().from('stories').delete().eq('id', uuid.parse(req.params.id))); res.json({ ok: true }); }));

  // ---- Bannerlar ----
  const bannerSchema = z.object({
    image_url: url,
    title: z.string().trim().max(120).optional().nullable(),
    link_category: uuid.nullable().optional(),
    sort: z.number().int().min(-9999).max(9999).default(0),
    active: z.boolean().default(true),
  });
  r.get('/banners', wrap(async (_req, res) => res.json({ banners: must(await db().from('banners').select('*').order('sort')) })));
  r.post('/banners', json, wrap(async (req, res) => res.json({ banner: must(await db().from('banners').insert(bannerSchema.parse(req.body)).select().single()) })));
  r.put('/banners/:id', json, wrap(async (req, res) => res.json({ banner: must(await db().from('banners').update(bannerSchema.parse(req.body)).eq('id', uuid.parse(req.params.id)).select().single()) })));
  r.delete('/banners/:id', wrap(async (req, res) => { must(await db().from('banners').delete().eq('id', uuid.parse(req.params.id))); res.json({ ok: true }); }));

  // ---- Buyurtmalar ----
  r.get('/orders', wrap(async (req, res) => {
    const q = z.object({ status: z.enum(['awaiting_payment', 'new', 'in_progress', 'delivering', 'done', 'cancelled', 'active']).optional(), offset: z.coerce.number().int().min(0).default(0) }).parse(req.query);
    let query = db().from('orders').select('id,number,status,payment_method,payment_status,total,address,created_at,delivery_method,yandex_status');
    if (q.status === 'active') query = query.in('status', ['new', 'in_progress', 'delivering']);
    else if (q.status) query = query.eq('status', q.status);
    res.json({ orders: must(await query.order('created_at', { ascending: false }).range(q.offset, q.offset + 49)) });
  }));
  r.get('/orders/:id', wrap(async (req, res) => {
    const order = await loadOrderFull(uuid.parse(req.params.id));
    let yx = null;
    if (order.delivery_method === 'yandex') {
      const st = await getSettings();
      const a = order.address || {};
      yx = {
        courier_api: yandex.enabled(),
        taxi_link: st.store_lat != null && a.lat != null ? yandex.taxiDeepLink(st, a) : null,
      };
    }
    res.json({ order, yx });
  }));
  r.post('/orders/:id/status', json, wrap(async (req, res) => {
    const { status } = z.object({ status: z.enum(['in_progress', 'delivering', 'done', 'cancelled']) }).parse(req.body);
    res.json({ order: await setOrderStatus(uuid.parse(req.params.id), status, req.admin) });
  }));
  r.post('/orders/:id/cash-paid', wrap(async (req, res) => {
    await markCashPaid(uuid.parse(req.params.id), req.admin);
    res.json({ ok: true });
  }));

  // ---- Yandex kuryer ----
  const yxLimiter = require('express-rate-limit')({ windowMs: 60_000, limit: 20, standardHeaders: true, legacyHeaders: false, keyGenerator: (req) => String(req.admin) });
  r.post('/orders/:id/yandex', yxLimiter, wrap(async (req, res) => {
    const id = uuid.parse(req.params.id);
    const o = await loadOrderFull(id);
    if (o.delivery_method !== 'yandex') throw httpError(409, 'NOT_YANDEX');
    if (['cancelled', 'done'].includes(o.status) || o.status === 'awaiting_payment') throw httpError(409, 'BAD_STATUS');
    const active = o.yandex_claim_id && !/cancel|failed|not_found|returned/.test(o.yandex_status || '');
    if (active) throw httpError(409, 'ALREADY_CALLED');
    // eski bekor bo'lgan zayavka bo'lsa — yangi request_id kerak
    const reqOrder = o.yandex_claim_id ? { ...o, id: `${o.id}-${Date.now().toString(36)}` } : o;
    const r2 = await yandex.createAndAccept(reqOrder, await getSettings());
    must(await db().from('orders').update({ yandex_claim_id: r2.claimId, yandex_status: r2.status, yandex_price: r2.price, updated_at: now() }).eq('id', id));
    await audit(req.admin, 'order.yandex_call', { order: id, claim: r2.claimId, status: r2.status });
    res.json({ status: r2.status, status_text: yandex.STATUS_UZ[r2.status] || r2.status });
  }));
  r.post('/orders/:id/yandex/refresh', yxLimiter, wrap(async (req, res) => {
    const id = uuid.parse(req.params.id);
    const o = must(await db().from('orders').select('id,yandex_claim_id').eq('id', id).single());
    if (!o.yandex_claim_id) throw httpError(409, 'NO_CLAIM');
    const i = await yandex.info(o.yandex_claim_id);
    const price = i.pricing?.final_price || i.pricing?.offer?.price || null;
    must(await db().from('orders').update({ yandex_status: i.status, ...(price ? { yandex_price: price } : {}), updated_at: now() }).eq('id', id));
    const perf = i.performer_info ? { name: i.performer_info.courier_name, car: [i.performer_info.car_model, i.performer_info.car_number].filter(Boolean).join(' ') } : null;
    res.json({ status: i.status, status_text: yandex.STATUS_UZ[i.status] || i.status, performer: perf, price });
  }));
  r.post('/orders/:id/yandex/cancel', yxLimiter, wrap(async (req, res) => {
    const id = uuid.parse(req.params.id);
    const o = must(await db().from('orders').select('id,yandex_claim_id').eq('id', id).single());
    if (!o.yandex_claim_id) throw httpError(409, 'NO_CLAIM');
    const c = await yandex.cancel(o.yandex_claim_id);
    must(await db().from('orders').update({ yandex_status: 'cancelled', updated_at: now() }).eq('id', id));
    await audit(req.admin, 'order.yandex_cancel', { order: id, state: c.cancel_state });
    res.json({ status: 'cancelled', status_text: yandex.STATUS_UZ.cancelled, paid: c.cancel_state === 'paid' });
  }));

  // ---- Sozlamalar ----
  const settingsSchema = z.object({
    store_name: z.string().trim().min(1).max(60),
    support_phone: z.string().trim().regex(/^\+?[0-9]{9,15}$/),
    min_order: z.number().int().min(0),
    delivery_base_fee: z.number().int().min(0),
    delivery_per_km: z.number().int().min(0),
    free_delivery_from: z.number().int().min(0),
    max_delivery_km: z.number().min(0).max(1000),
    store_lat: z.number().min(-90).max(90).nullable(),
    store_lng: z.number().min(-180).max(180).nullable(),
    cash_enabled: z.boolean(),
    payme_enabled: z.boolean(),
    store_address: z.string().trim().max(200).nullable().optional(),
    store_delivery_min: z.number().int().min(0).max(100_000_000).optional(),
    store_delivery_fee: z.number().int().min(0).max(10_000_000).optional(),
    yandex_enabled: z.boolean().optional(),
    yandex_class: z.enum(['courier', 'express']).optional(),
    taxi_class: z.enum(['econom', 'business', 'comfortplus', 'minivan']).optional(),
    open_time: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/).optional(),
    close_time: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/).optional(),
    orders_paused: z.boolean().optional(),
  });
  r.get('/settings', wrap(async (_req, res) => res.json({ settings: must(await db().from('settings').select('*').eq('id', 1).single()) })));
  r.put('/settings', json, wrap(async (req, res) => {
    const s = settingsSchema.parse(req.body);
    const row = must(await db().from('settings').update({ ...s, updated_at: now() }).eq('id', 1).select().single());
    cache.clear('');
    await audit(req.admin, 'settings.update', {});
    res.json({ settings: row });
  }));

  return r;
}

module.exports = { router, handleAdminUpdate };
