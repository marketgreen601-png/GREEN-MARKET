'use strict';
// Koordinatadan manzil (shahar, ko'cha, uy).
// 1) Yandex HTTP Geokoder (YANDEX_MAPS_KEY bo'lsa), 2) zaxira: OpenStreetMap Nominatim.
const { config } = require('./config');

let yandexBadUntil = 0;
async function yandex(lat, lng, lang) {
  // alohida "API Геокодера" kaliti bo'lsa — o'sha, bo'lmasa xarita kaliti
  const key = config.yandexGeocoderKey || config.yandexMapsKey;
  if (!key || Date.now() < yandexBadUntil) return null;
  const url = `https://geocode-maps.yandex.ru/1.x/?apikey=${encodeURIComponent(key)}`
    + `&geocode=${lng},${lat}&format=json&results=1&lang=${lang === 'ru' ? 'ru_RU' : 'uz_UZ'}`;
  try {
    const res = await fetch(url, { headers: { Referer: `${config.publicUrl}/` }, signal: AbortSignal.timeout(6000) });
    if (!res.ok) {
      const body = (await res.text().catch(() => '')).replace(/\s+/g, ' ').slice(0, 200);
      console.warn(`[geocode] yandex HTTP ${res.status}: ${body}`);
      if (res.status === 403) yandexBadUntil = Date.now() + 30 * 60_000; // kalit yaroqsiz — 30 daqiqa so'ramaymiz
      return null;
    }
    const j = await res.json();
    const g = j?.response?.GeoObjectCollection?.featureMember?.[0]?.GeoObject;
    if (!g) return null;
    const comps = g.metaDataProperty?.GeocoderMetaData?.Address?.Components || [];
    const locality = comps.find((c) => c.kind === 'locality')?.name || comps.find((c) => c.kind === 'province')?.name;
    // faqat shahar/viloyat qaytsa (ko'chasiz) — zaxiraga o'tamiz
    const hasStreet = comps.some((c) => c.kind === 'street' || c.kind === 'house');
    if (!hasStreet) return null;
    return [...new Set([locality, g.name].filter(Boolean))].join(', ') || null;
  } catch (e) {
    console.warn('[geocode] yandex error:', e.message);
    return null;
  }
}

async function osm(lat, lng, lang) {
  const url = `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${lat}&lon=${lng}&zoom=18&addressdetails=1`;
  try {
    const res = await fetch(url, {
      headers: { 'User-Agent': `GreenMarketBot/1.0 (${config.publicUrl})`, 'Accept-Language': lang === 'ru' ? 'ru,uz' : 'uz,ru' },
      signal: AbortSignal.timeout(7000),
    });
    if (!res.ok) { console.warn('[geocode] osm HTTP', res.status); return null; }
    const j = await res.json();
    const a = j.address || {};
    const city = a.city || a.town || a.village || a.county || a.state;
    const area = a.suburb || a.neighbourhood || a.quarter || a.residential;
    const street = a.road || a.pedestrian || a.street;
    const house = a.house_number;
    const parts = [city, area, street && house ? `${street}, ${house}` : (street || (house ? `uy ${house}` : null))].filter(Boolean);
    return parts.length ? [...new Set(parts)].join(', ') : (j.display_name || null);
  } catch (e) {
    console.warn('[geocode] osm error:', e.message);
    return null;
  }
}

let photonBadUntil = 0;
async function photon(lat, lng) {
  if (Date.now() < photonBadUntil) return null;
  try {
    const res = await fetch(`https://photon.komoot.io/reverse?lat=${lat}&lon=${lng}&limit=1`, {
      headers: { 'User-Agent': `GreenMarketBot/1.0 (${config.publicUrl})` }, signal: AbortSignal.timeout(6000),
    });
    if (!res.ok) { console.warn('[geocode] photon HTTP', res.status); return null; }
    const j = await res.json();
    const pr = j?.features?.[0]?.properties;
    if (!pr) return null;
    const city = pr.city || pr.town || pr.village || pr.county || pr.state;
    const street = pr.street || pr.name;
    const house = pr.housenumber;
    const parts = [city, pr.district || pr.locality, street && house ? `${street}, ${house}` : street].filter(Boolean);
    return parts.length ? [...new Set(parts)].join(', ') : null;
  } catch (e) {
    console.warn('[geocode] photon error:', e.message);
    photonBadUntil = Date.now() + 30 * 60_000;
    return null;
  }
}

let osmBlockedUntil = 0;
async function reverseGeocode(lat, lng, lang = 'uz') {
  let text = (await yandex(lat, lng, lang)) || (await photon(lat, lng));
  if (!text && Date.now() > osmBlockedUntil) {
    text = await osm(lat, lng, lang);
    if (!text) osmBlockedUntil = Date.now() + 30 * 60_000; // bloklangan bo'lsa, 30 daqiqa urinmaymiz
  }
  return text ? text.slice(0, 250) : null;
}

module.exports = { reverseGeocode };
