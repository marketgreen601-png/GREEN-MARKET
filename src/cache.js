'use strict';
// Oddiy xotiradagi kesh (bitta server nusxasi uchun yetarli)
const store = new Map();

async function memo(key, ttlMs, fn) {
  const hit = store.get(key);
  const now = Date.now();
  if (hit && hit.exp > now) return hit.promise;
  const promise = Promise.resolve().then(fn);
  store.set(key, { exp: now + ttlMs, promise });
  promise.catch(() => store.delete(key));
  return promise;
}

function clear(prefix = '') {
  for (const k of store.keys()) if (!prefix || k.startsWith(prefix)) store.delete(k);
}

// eski yozuvlarni vaqti-vaqti bilan tozalash
setInterval(() => {
  const now = Date.now();
  for (const [k, v] of store) if (v.exp < now) store.delete(k);
}, 60_000).unref();

module.exports = { memo, clear };
