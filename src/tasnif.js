'use strict';
/**
 * Soliq qo'mitasi tasnif.soliq.uz katalogidan JONLI qidiruv (ochiq API).
 * Lokal faylda (assets/mxik.tsv.gz) topilmagan shtrix-kodlar uchun ishlatiladi.
 * Katalog doim yangi: yangi ro'yxatga olingan mahsulotlar ham chiqadi.
 */
const BASE = 'https://tasnif.soliq.uz/api/cls-api';
const cache = new Map();
const TTL = 12 * 3600_000;
let downUntil = 0;

async function get(path, q, timeoutMs = 6000) {
  if (Date.now() < downUntil) return null;
  const url = `${BASE}${path}?${new URLSearchParams(q)}`;
  const hit = cache.get(url);
  if (hit && Date.now() - hit.at < TTL) return hit.v;
  try {
    const r = await fetch(url, { headers: { Accept: 'application/json', 'Accept-Language': 'uz' }, signal: AbortSignal.timeout(timeoutMs) });
    if (!r.ok) { console.warn('[tasnif] HTTP', r.status, path); if (r.status >= 500 || r.status === 403) downUntil = Date.now() + 60_000; return null; }
    const v = await r.json();
    cache.set(url, { at: Date.now(), v });
    if (cache.size > 2000) cache.delete(cache.keys().next().value);
    return v;
  } catch (e) {
    console.warn('[tasnif]', e.message);
    downUntil = Date.now() + 60_000;
    return null;
  }
}

const pkgOf = (it) => {
  const p = Array.isArray(it.packages) ? it.packages : [];
  const first = p.find((x) => x && x.code != null);
  return first ? { code: String(first.code), name: first.nameLat || first.nameUz || first.nameRu || '' } : null;
};

/** Shtrix-kod (GTIN) bo'yicha MXIK. */
async function byBarcode(codes) {
  for (const gtin of codes) {
    const j = await get('/mxik/search/by-params', { gtin, page: 0, size: 5, lang: 'uz' });
    const items = j && j.data && Array.isArray(j.data.content) ? j.data.content : [];
    const it = items.find((x) => x && /^\d{17}$/.test(String(x.mxikCode)));
    if (it) {
      return {
        code: String(it.mxikCode),
        name: String(it.mxikName || it.name || '').slice(0, 300),
        barcode: it.internationalCode ? String(it.internationalCode) : gtin,
        package: pkgOf(it),
        source: 'tasnif',
      };
    }
  }
  return null;
}

/** Nom bo'yicha qidiruv (lokal faylda topilmasa). */
async function byName(text, size = 20) {
  const j = await get('/elasticsearch/search', { search: text, page: 0, size, lang: 'uz' });
  const items = j && Array.isArray(j.data) ? j.data : [];
  return items.filter((x) => /^\d{17}$/.test(String(x.mxikCode))).map((x) => ({
    code: String(x.mxikCode),
    name: String(x.name || x.fullName || '').slice(0, 300),
    barcode: x.internationalCode ? String(x.internationalCode) : null,
    package: x.packageName ? { code: null, name: x.packageName } : null,
    source: 'tasnif',
  }));
}

module.exports = { byBarcode, byName };
