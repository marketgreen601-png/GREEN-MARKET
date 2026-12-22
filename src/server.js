'use strict';
const path = require('path');
const express = require('express');
const helmet = require('helmet');
const compression = require('compression');
const rateLimit = require('express-rate-limit');
const { ZodError } = require('zod');

const { config, missing } = require('./config');
const { db } = require('./db');
const { webhookSecret } = require('./telegram');
const api = require('./api');
const admin = require('./admin');
const payme = require('./payme');
const { handleCustomerUpdate, setupBots } = require('./bots');
const { receiptPage } = require('./receipt');
const cache = require('./cache');

const app = express();
app.disable('x-powered-by');
app.set('trust proxy', 1); // Render proksi orqasida — haqiqiy IP uchun

app.use(helmet({
  contentSecurityPolicy: {
    useDefaults: true,
    directives: {
      'default-src': ["'self'"],
      // Yandex Maps 2.1 (csp=true) uchun Yandex hujjatlaridagi domenlar
      'script-src': ["'self'", 'https://telegram.org', 'https://geocode-maps.yandex.ru', 'https://api-maps.yandex.ru', 'https://*.api-maps.yandex.ru', 'https://suggest-maps.yandex.ru', 'https://*.maps.yandex.net', 'https://yandex.ru', 'https://yastatic.net'],
      'style-src': ["'self'", "'unsafe-inline'", 'blob:', 'https://api-maps.yandex.ru', 'https://*.api-maps.yandex.ru', 'https://yastatic.net'],
      'img-src': ["'self'", 'data:', 'blob:', 'https:'],
      'connect-src': ["'self'", 'https://tasnif.soliq.uz', 'https://nominatim.openstreetmap.org', 'https://geocode-maps.yandex.ru', 'https://api-maps.yandex.ru', 'https://*.api-maps.yandex.ru', 'https://suggest-maps.yandex.ru', 'https://*.maps.yandex.net', 'https://yandex.ru', 'https://*.taxi.yandex.net'],
      'worker-src': ["'self'", 'blob:'],
      'child-src': ['blob:'],
      'frame-src': ['https://api-maps.yandex.ru'],
      'frame-ancestors': ['https://web.telegram.org', 'https://*.telegram.org'],
      'form-action': ["'self'"],
    },
  },
  crossOriginEmbedderPolicy: false,
  frameguard: false, // Telegram Web ichida ochilishi uchun (frame-ancestors bilan cheklangan)
  hsts: { maxAge: 31536000, includeSubDomains: true },
}));

// brauzer imkoniyatlari: faqat kamera (skaner) va joylashuv o'z saytimizga
app.use((_req, res, next) => {
  res.set('Permissions-Policy', 'camera=(self), geolocation=(self), microphone=(), payment=(), usb=(), interest-cohort=()');
  next();
});
app.use(compression({ threshold: 1024 }));

app.get('/healthz', (_req, res) => res.json({ ok: true }));

// ---- Telegram webhook'lari (secret_token bilan) ----
function tgWebhook(getToken, handler) {
  return [express.json({ limit: '256kb' }), (req, res) => {
    const token = getToken();
    if (!token) return res.sendStatus(404);
    const s = webhookSecret(token);
    if (req.params.secret !== s || req.get('x-telegram-bot-api-secret-token') !== s) return res.sendStatus(404);
    res.sendStatus(200); // Telegram'ga darhol javob
    Promise.resolve(handler(req.body)).catch((e) => console.error('[webhook]', e.message));
  }];
}
app.post('/tg/customer/:secret', ...tgWebhook(() => config.botToken, handleCustomerUpdate));
app.post('/tg/admin/:secret', ...tgWebhook(() => config.adminBotToken, admin.handleAdminUpdate));

// ---- Payme ----
app.use('/payme', rateLimit({ windowMs: 60_000, limit: 600, standardHeaders: true, legacyHeaders: false }), payme.router());

// ---- API ----
// IP bo'yicha keng chegara: O'zbekiston mobil operatorlarida ko'p mijoz bitta IP'dan chiqadi (CGNAT),
// shuning uchun asosiy cheklov foydalanuvchi bo'yicha — api.js ichida (auth'dan keyin).
const apiLimiter = rateLimit({ windowMs: 60_000, limit: 900, standardHeaders: true, legacyHeaders: false });
app.use('/api/admin', apiLimiter, admin.router());
app.use('/api', apiLimiter, api.router());

app.get('/r/:token', rateLimit({ windowMs: 60_000, limit: 60 }), (req, res, next) => receiptPage(req, res).catch(next));

// ---- Statik fayllar ----
// JS/CSS versiyali (?v=...) — uzoq keshlanadi; HTML har doim yangi
app.use(express.static(path.join(__dirname, '..', 'public'), {
  maxAge: '30d',
  immutable: true,
  setHeaders: (res, p) => { if (p.endsWith('.html')) res.set('Cache-Control', 'no-cache'); },
}));

// ---- Xatolar ----
app.use((err, _req, res, _next) => {
  if (err instanceof ZodError) return res.status(400).json({ error: 'VALIDATION', fields: err.issues.map((i) => i.path.join('.')) });
  if (err && err.http) return res.status(err.http).json({ error: err.message });
  if (err && err.type === 'entity.too.large') return res.status(413).json({ error: 'TOO_LARGE' });
  if (err && err.code === 'LIMIT_FILE_SIZE') return res.status(413).json({ error: 'FILE_TOO_LARGE' });
  console.error('[error]', err && err.message);
  res.status(500).json({ error: 'SERVER_ERROR' });
});

// ---- Muddati o'tgan to'lanmagan buyurtmalarni tozalash (zaxirani qaytarish) ----
async function sweep() {
  try {
    const cutoff = new Date(Date.now() - 30 * 60_000).toISOString();
    const { data: stale } = await db().from('orders').select('id').eq('status', 'awaiting_payment').lt('created_at', cutoff).limit(100);
    for (const o of stale || []) {
      const { data: tx } = await db().from('payme_transactions').select('id').eq('order_id', o.id).in('state', [1, 2]).limit(1);
      if (!tx || !tx.length) { await db().rpc('cancel_order', { p_order: o.id }); cache.clear('cat:'); }
    }
  } catch (e) {
    console.warn('[sweep]', e.message);
  }
}

const miss = missing();
if (miss.length) console.warn('[config] Quyidagi muhit o\'zgaruvchilari kiritilmagan:', miss.join(', '));
if (config.adminPassword && config.adminPassword.length < 12) console.warn('[security] ADMIN_PASSWORD juda qisqa — kamida 12 belgi (harf, raqam, belgi) tavsiya etiladi');

app.listen(config.port, () => {
  console.log(`[server] ${config.storeName} listening on :${config.port}`);
  setupBots().catch((e) => console.warn('[bots]', e.message));
  // MXIK katalogini oldindan xotiraga yuklash — birinchi skaner tez bo'lsin
  setTimeout(() => { try { require('./mxik').search('olma', 1); } catch (e) { console.warn('[mxik]', e.message); } }, 2000);
  // tasnif.soliq.uz jonli katalogiga ulanishni tekshirish (logga)
  setTimeout(() => {
    fetch('https://tasnif.soliq.uz/api/cls-api/elasticsearch/search?search=sut&page=0&size=1&lang=uz', { signal: AbortSignal.timeout(8000) })
      .then(async (r) => console.log('[tasnif] check HTTP', r.status, (await r.text()).slice(0, 120).replace(/\s+/g, ' ')))
      .catch((e) => console.warn('[tasnif] check failed:', e.message, e.cause && e.cause.code));
  }, 5000);
  // eski katta rasmlarni bir marta siqish (fon rejimida)
  setTimeout(() => { require('./images').migrateLargeImages().then((n) => { if (n) { console.log('[images] optimized', n); require('./cache').clear(''); } }).catch((e) => console.warn('[images]', e.message)); }, 20000);
  if (config.supabaseUrl && config.supabaseSecretKey) {
    setInterval(sweep, 5 * 60_000).unref();
  }
});

module.exports = app;
