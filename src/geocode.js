'use strict';
// Yandex HTTP Geokoder: koordinatadan manzil (ko'cha, uy)
const { config } = require('./config');

async function reverseGeocode(lat, lng, lang = 'uz') {
  if (!config.yandexMapsKey) return null;
  const url = `https://geocode-maps.yandex.ru/1.x/?apikey=${encodeURIComponent(config.yandexMapsKey)}`
    + `&geocode=${lng},${lat}&format=json&results=1&lang=${lang === 'ru' ? 'ru_RU' : 'uz_UZ'}`;
  try {
    const res = await fetch(url, {
      // kalit domen bo'yicha cheklangan bo'lsa ham ishlashi uchun o'z domenimizni yuboramiz
      headers: { Referer: `${config.publicUrl}/` },
      signal: AbortSignal.timeout(6000),
    });
    if (!res.ok) return null;
    const j = await res.json();
    const g = j?.response?.GeoObjectCollection?.featureMember?.[0]?.GeoObject;
    if (!g) return null;
    const comps = g.metaDataProperty?.GeocoderMetaData?.Address?.Components || [];
    const locality = comps.find((c) => c.kind === 'locality')?.name || comps.find((c) => c.kind === 'province')?.name;
    const parts = [locality, g.name].filter(Boolean);
    const text = [...new Set(parts)].join(', ');
    return text ? text.slice(0, 250) : null;
  } catch {
    return null;
  }
}

module.exports = { reverseGeocode };
