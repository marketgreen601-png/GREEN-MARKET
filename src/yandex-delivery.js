'use strict';
/**
 * Yandex Delivery (Yandex Go biznes uchun) — B2B API.
 * Token faqat serverda: YANDEX_DELIVERY_TOKEN (Render → Environment).
 * Hujjat: https://yandex.com/support/delivery-profile/en/api/express/overview
 */
const { config } = require('./config');

const HOST = 'https://b2b.taxi.yandex.net/b2b/cargo/integration/v2';
const quoteCache = new Map(); // key -> { at, value }
const QUOTE_TTL = 3 * 60 * 1000;

const enabled = () => !!config.yandexDeliveryToken;          // kuryer API (shartnoma bilan)
const taxiEnabled = () => !!(config.yandexTaxiClid && config.yandexTaxiKey); // taksi narxi (bepul kalit)
const priceEnabled = () => taxiEnabled() || enabled();

/** Yandex Go taksi narxi: do'kon → mijoz uyi (Trip information API). */
async function taxiQuote({ settings, address }) {
  const cls = settings.taxi_class || 'econom';
  const key = ['taxi', cls, Number(address.lat).toFixed(4), Number(address.lng).toFixed(4), settings.store_lat, settings.store_lng].join('|');
  const hit = quoteCache.get(key);
  if (hit && Date.now() - hit.at < QUOTE_TTL) return hit.value;
  const rll = `${Number(settings.store_lng)},${Number(settings.store_lat)}~${Number(address.lng)},${Number(address.lat)}`;
  const u = `https://taxi-routeinfo.taxi.yandex.net/taxi_info?clid=${encodeURIComponent(config.yandexTaxiClid)}&rll=${encodeURIComponent(rll)}&class=${encodeURIComponent(cls)}&lang=ru`;
  const ctl = new AbortController();
  const tm = setTimeout(() => ctl.abort(), 8000);
  let data;
  try {
    const r = await fetch(u, { headers: { 'YaTaxi-Api-Key': config.yandexTaxiKey, Accept: 'application/json' }, signal: ctl.signal });
    const text = await r.text();
    try { data = JSON.parse(text); } catch (_) { data = { raw: text.slice(0, 200) }; }
    if (!r.ok) {
      console.warn('[yandex-taxi]', r.status, JSON.stringify(data).slice(0, 300));
      throw Object.assign(new Error(r.status === 401 || r.status === 403 ? 'YANDEX_AUTH' : 'YANDEX_UNAVAILABLE'), { http: 502 });
    }
  } catch (e) {
    if (e.name === 'AbortError') throw Object.assign(new Error('YANDEX_UNAVAILABLE'), { http: 504 });
    throw e;
  } finally { clearTimeout(tm); }
  const opt = (data.options || []).find((o) => o.class_name === cls) || (data.options || [])[0];
  const price = Number(opt && opt.price);
  if (!Number.isFinite(price) || price <= 0) throw Object.assign(new Error('YANDEX_UNAVAILABLE'), { http: 502 });
  const value = {
    price,
    fee: Math.ceil(price / 100) * 100,
    currency: data.currency || 'UZS',
    eta: data.time != null ? Math.max(1, Math.round(Number(data.time) / 60)) : null,
    km: data.distance != null ? Math.round(Number(data.distance) / 100) / 10 : null,
    source: 'taxi',
  };
  quoteCache.set(key, { at: Date.now(), value });
  return value;
}

/** Admin telefonida Yandex Go ilovasini do'kon → mijoz yo'nalishi bilan ochadigan havola. */
function taxiDeepLink(settings, address) {
  const q = new URLSearchParams({
    'start-lat': String(settings.store_lat), 'start-lon': String(settings.store_lng),
    'end-lat': String(address.lat), 'end-lon': String(address.lng),
    tariffClass: settings.taxi_class || 'econom', ref: 'greenmarket', appmetrica_tracking_id: '1178268795219780156',
  });
  return `https://3.redirect.appmetrica.yandex.com/route?${q}`;
}

async function call(path, body, { query = '', timeout = 9000 } = {}) {
  if (!enabled()) throw Object.assign(new Error('YANDEX_NOT_CONFIGURED'), { http: 503 });
  const ctl = new AbortController();
  const tm = setTimeout(() => ctl.abort(), timeout);
  try {
    const r = await fetch(`${HOST}/${path}${query}`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${config.yandexDeliveryToken}`,
        'Accept-Language': 'ru',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(body || {}),
      signal: ctl.signal,
    });
    const text = await r.text();
    let data = null;
    try { data = JSON.parse(text); } catch (_) { data = { raw: text.slice(0, 300) }; }
    if (!r.ok) {
      console.warn('[yandex-delivery]', path, r.status, JSON.stringify(data).slice(0, 400));
      const e = new Error(r.status === 401 || r.status === 403 ? 'YANDEX_AUTH' : 'YANDEX_UNAVAILABLE');
      e.http = 502; e.yandex = data; e.status = r.status;
      throw e;
    }
    return data;
  } catch (e) {
    if (e.name === 'AbortError') throw Object.assign(new Error('YANDEX_UNAVAILABLE'), { http: 504 });
    throw e;
  } finally { clearTimeout(tm); }
}

/** Taxminiy og'irlik: kg mahsulot o'z og'irligi, dona — 0.5 kg. */
function estimateWeight(items) {
  let kg = 0;
  for (const it of items) kg += it.unit === 'kg' ? Number(it.qty) : Number(it.qty) * 0.5;
  return Math.min(Math.max(Math.round(kg * 10) / 10, 0.5), 30);
}

/** Do'kondan mijoz uyigacha narx (so'm, yuqoriga 500 ga yaxlitlangan). */
async function quote({ settings, address, weight }) {
  if (settings.store_lat == null || settings.store_lng == null) {
    throw Object.assign(new Error('STORE_LOCATION_MISSING'), { http: 503 });
  }
  if (address.lat == null || address.lng == null) throw Object.assign(new Error('ADDRESS_NO_COORDS'), { http: 400 });
  if (taxiEnabled()) return taxiQuote({ settings, address });
  const cls = settings.yandex_class || 'express';
  const wb = Math.ceil(weight / 5) * 5; // 5 kg li bosqich — kesh uchun
  const key = [cls, wb, Number(address.lat).toFixed(4), Number(address.lng).toFixed(4), settings.store_lat, settings.store_lng].join('|');
  const hit = quoteCache.get(key);
  if (hit && Date.now() - hit.at < QUOTE_TTL) return hit.value;

  const data = await call('check-price', {
    items: [{ quantity: 1, weight: wb, size: { length: 0.5, width: 0.4, height: 0.4 } }],
    route_points: [
      { coordinates: [Number(settings.store_lng), Number(settings.store_lat)] },
      { coordinates: [Number(address.lng), Number(address.lat)] },
    ],
    requirements: { taxi_class: cls },
    skip_door_to_door: false,
  });
  const price = Number(data.price);
  if (!Number.isFinite(price) || price <= 0) throw Object.assign(new Error('YANDEX_UNAVAILABLE'), { http: 502 });
  const value = {
    price,
    fee: Math.ceil(price / 500) * 500,
    currency: data.currency_rules?.code || 'UZS',
    eta: data.eta != null ? Math.round(Number(data.eta)) : null,
    km: data.distance_meters != null ? Math.round(Number(data.distance_meters) / 100) / 10 : null,
  };
  quoteCache.set(key, { at: Date.now(), value });
  if (quoteCache.size > 2000) quoteCache.delete(quoteCache.keys().next().value);
  return value;
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function info(claimId) {
  return call('claims/info', {}, { query: `?claim_id=${encodeURIComponent(claimId)}` });
}

/** Kuryer chaqirish: zayavka yaratadi, baholanishini kutadi va tasdiqlaydi. */
async function createAndAccept(order, settings) {
  const a = order.address || {};
  if (settings.store_lat == null || settings.store_lng == null) throw Object.assign(new Error('STORE_LOCATION_MISSING'), { http: 400 });
  if (a.lat == null || a.lng == null) throw Object.assign(new Error('ADDRESS_NO_COORDS'), { http: 400 });
  const weight = estimateWeight(order.items || []);
  const body = {
    items: [{
      title: `Buyurtma #${order.number}`.slice(0, 100),
      cost_value: String(Number(order.subtotal)),
      cost_currency: 'UZS',
      quantity: 1,
      weight,
      size: { length: 0.5, width: 0.4, height: 0.4 },
      pickup_point: 1,
      droppof_point: 2,
    }],
    route_points: [
      {
        point_id: 1, visit_order: 1, type: 'source', skip_confirmation: true,
        contact: { name: settings.store_name || config.storeName, phone: settings.support_phone },
        address: { fullname: settings.store_address || settings.store_name || 'Store', coordinates: [Number(settings.store_lng), Number(settings.store_lat)] },
      },
      {
        point_id: 2, visit_order: 2, type: 'destination', skip_confirmation: true, external_order_id: order.number,
        contact: { name: a.name || 'Mijoz', phone: a.phone },
        address: {
          fullname: a.address || '',
          coordinates: [Number(a.lng), Number(a.lat)],
          comment: [a.note, order.comment].filter(Boolean).join(' | ').slice(0, 300) || undefined,
        },
      },
    ],
    client_requirements: { taxi_class: settings.yandex_class || 'express' },
    comment: `GREEN MARKET #${order.number}`,
  };
  const created = await call('claims/create', body, { query: `?request_id=${encodeURIComponent(order.id)}` });
  const claimId = created.id;
  let cur = created;
  // baholash odatda bir necha soniya oladi
  for (let i = 0; i < 12 && !['ready_for_approval', 'failed', 'estimating_failed', 'cancelled'].includes(cur.status); i++) {
    await sleep(1500);
    cur = await info(claimId);
  }
  if (cur.status === 'ready_for_approval') {
    cur = await call('claims/accept', { version: cur.version }, { query: `?claim_id=${encodeURIComponent(claimId)}` });
  }
  return { claimId, status: cur.status, price: cur.pricing?.offer?.price || cur.pricing?.final_price || null };
}

async function cancel(claimId) {
  const ci = await call('claims/cancel-info', {}, { query: `?claim_id=${encodeURIComponent(claimId)}` });
  const cur = await info(claimId);
  const res = await call('claims/cancel', { cancel_state: ci.cancel_state || 'free', version: cur.version },
    { query: `?claim_id=${encodeURIComponent(claimId)}` });
  return { status: res.status || 'cancelled', cancel_state: ci.cancel_state };
}

const STATUS_UZ = {
  new: 'Yaratildi', estimating: 'Baholanmoqda', ready_for_approval: 'Tasdiq kutilmoqda', accepted: 'Tasdiqlandi',
  performer_lookup: 'Kuryer qidirilmoqda', performer_draft: 'Kuryer qidirilmoqda', performer_found: 'Kuryer topildi',
  pickup_arrived: "Kuryer do'konda", ready_for_pickup_confirmation: "Kuryer do'konda", pickuped: 'Kuryer yo\'lda',
  delivery_arrived: 'Kuryer manzilda', ready_for_delivery_confirmation: 'Kuryer manzilda', delivered: 'Yetkazildi',
  delivered_finish: 'Yetkazildi', performer_not_found: 'Kuryer topilmadi', failed: 'Xatolik', estimating_failed: 'Baholab bo\'lmadi',
  cancelled: 'Bekor qilindi', cancelled_with_payment: 'Bekor qilindi (pullik)', cancelled_by_taxi: 'Yandex bekor qildi',
  returning: 'Qaytarilmoqda', returned_finish: 'Qaytarildi',
};

module.exports = { enabled, taxiEnabled, priceEnabled, taxiDeepLink, quote, estimateWeight, createAndAccept, info, cancel, STATUS_UZ };
