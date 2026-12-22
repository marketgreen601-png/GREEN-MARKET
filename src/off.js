'use strict';
/**
 * Open Food Facts — ochiq oziq-ovqat mahsulotlari bazasi (shtrix-kod bo'yicha nom va rasm).
 * Rasmlar CC BY-SA litsenziyasida: mijozga "Rasm: Open Food Facts" deb ko'rsatiladi.
 */
const { config } = require('./config');

const UA = `GreenMarket/1.0 (${config.publicUrl || 'https://green-market-l514.onrender.com'})`;
const cache = new Map();
const TTL = 6 * 3600_000;

async function lookup(code, timeoutMs = 4000) {
  if (!/^\d{8,14}$/.test(code)) return null;
  const hit = cache.get(code);
  if (hit && Date.now() - hit.at < TTL) return hit.v;
  let v = null;
  try {
    const r = await fetch(`https://world.openfoodfacts.org/api/v2/product/${code}.json?fields=product_name,product_name_ru,product_name_uz,brands,quantity,image_front_url`, {
      headers: { 'User-Agent': UA, Accept: 'application/json' }, signal: AbortSignal.timeout(timeoutMs),
    });
    if (r.ok) {
      const j = await r.json();
      const p = j && j.status === 1 ? j.product : null;
      if (p) {
        const img = typeof p.image_front_url === 'string' && /^https:\/\/images\.openfoodfacts\.org\//.test(p.image_front_url) ? p.image_front_url : null;
        v = {
          name: (p.product_name_uz || p.product_name_ru || p.product_name || '').trim().slice(0, 150) || null,
          brand: (p.brands || '').split(',')[0].trim().slice(0, 60) || null,
          quantity: (p.quantity || '').trim().slice(0, 30) || null,
          image: img,
          // to'liq o'lchamli rasm (".400.jpg" -> ".full.jpg")
          image_full: img ? img.replace(/\.\d+\.jpg$/, '.full.jpg') : null,
        };
      }
    } else if (r.status !== 404) console.warn('[off] HTTP', r.status);
  } catch (e) { console.warn('[off]', e.message); return null; }
  cache.set(code, { at: Date.now(), v });
  if (cache.size > 3000) cache.delete(cache.keys().next().value);
  return v;
}

/** Rasmni yuklab oladi (faqat images.openfoodfacts.org dan). */
async function downloadImage(url) {
  const u = new URL(url);
  if (u.protocol !== 'https:' || u.hostname !== 'images.openfoodfacts.org') throw new Error('BAD_HOST');
  const r = await fetch(u, { headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(15000), redirect: 'error' });
  if (!r.ok) throw new Error('HTTP_' + r.status);
  const len = Number(r.headers.get('content-length') || 0);
  if (len > 15 * 1024 * 1024) throw new Error('TOO_LARGE');
  const buf = Buffer.from(await r.arrayBuffer());
  if (buf.length > 15 * 1024 * 1024) throw new Error('TOO_LARGE');
  return buf;
}

module.exports = { lookup, downloadImage };
