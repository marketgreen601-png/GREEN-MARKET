'use strict';
const test = require('node:test');
const assert = require('node:assert');
const crypto = require('crypto');

process.env.PAYME_KEY = 'test-key';
process.env.BOT_TOKEN = '123:FAKE';
const { verifyInitData } = require('../src/telegram');
const { deliveryQuote } = require('../src/orders');

function sign(token, fields) {
  const p = new URLSearchParams(fields);
  const dcs = [...p.entries()].sort(([a], [b]) => (a < b ? -1 : 1)).map(([k, v]) => `${k}=${v}`).join('\n');
  const secret = crypto.createHmac('sha256', 'WebAppData').update(token).digest();
  p.set('hash', crypto.createHmac('sha256', secret).update(dcs).digest('hex'));
  return p.toString();
}

test('initData: valid', () => {
  const s = sign('123:FAKE', { auth_date: String(Math.floor(Date.now() / 1000)), user: JSON.stringify({ id: 42, first_name: 'A' }) });
  assert.equal(verifyInitData(s, '123:FAKE').user.id, 42);
});
test('initData: wrong token / tampered / expired', () => {
  const now = String(Math.floor(Date.now() / 1000));
  const s = sign('123:FAKE', { auth_date: now, user: JSON.stringify({ id: 42 }) });
  assert.equal(verifyInitData(s, '999:OTHER'), null);
  assert.equal(verifyInitData(s.replace('42', '43'), '123:FAKE'), null);
  const old = sign('123:FAKE', { auth_date: '1000', user: JSON.stringify({ id: 1 }) });
  assert.equal(verifyInitData(old, '123:FAKE'), null);
  assert.equal(verifyInitData('', '123:FAKE'), null);
});
test('delivery quote', () => {
  const st = { delivery_base_fee: 10000, delivery_per_km: 2000, free_delivery_from: 0, max_delivery_km: 30, store_lat: 41.3, store_lng: 69.24 };
  assert.deepEqual(deliveryQuote(st, {}, 5000), { ok: true, km: null, fee: 10000 });
  const q = deliveryQuote(st, { lat: 41.31, lng: 69.25 }, 5000);
  assert.ok(q.ok && q.fee > 10000);
  assert.equal(deliveryQuote(st, { lat: 42.5, lng: 69.25 }, 5000).ok, false);
  assert.equal(deliveryQuote({ ...st, free_delivery_from: 100 }, {}, 500).fee, 0);
});

test('payme: auth & protocol errors (HTTP 200 always)', async () => {
  const express = require('express');
  const payme = require('../src/payme');
  const app = express(); app.use('/payme', payme.router());
  const srv = app.listen(0); const port = srv.address().port;
  const call = (body, auth) => fetch(`http://127.0.0.1:${port}/payme`, { method: 'POST', headers: { 'content-type': 'application/json', ...(auth ? { authorization: auth } : {}) }, body });
  const good = 'Basic ' + Buffer.from('Paycom:test-key').toString('base64');
  const bad = 'Basic ' + Buffer.from('Paycom:wrong').toString('base64');

  let r = await call(JSON.stringify({ id: 1, method: 'CheckTransaction', params: { id: 'x' } }), bad);
  assert.equal(r.status, 200); assert.equal((await r.json()).error.code, -32504);
  r = await call(JSON.stringify({ id: 2, method: 'CheckTransaction', params: {} }));
  assert.equal((await r.json()).error.code, -32504);
  r = await call('{not json', good);
  assert.equal((await r.json()).error.code, -32700);
  r = await call(JSON.stringify({ id: 3, method: 'Hack', params: {} }), good);
  const j = await r.json(); assert.equal(j.error.code, -32601); assert.equal(j.id, 3);
  r = await call(JSON.stringify({ id: 4, method: '__proto__', params: {} }), good);
  assert.equal((await r.json()).error.code, -32601);
  srv.close();
});

test('ish vaqti: 08:00–23:00 (UTC+5), to\'xtatish', () => {
  const { storeHours } = require('../src/orders');
  const at = (h, m = 0) => new Date(Date.UTC(2026, 11, 22, h - 5, m));
  const s = { open_time: '08:00:00', close_time: '23:00:00' };
  assert.equal(storeHours(s, at(7, 59)).is_open, false);
  assert.equal(storeHours(s, at(8, 0)).is_open, true);
  assert.equal(storeHours(s, at(22, 59)).is_open, true);
  assert.equal(storeHours(s, at(23, 0)).is_open, false);
  assert.equal(storeHours({ ...s, orders_paused: true }, at(12)).is_open, false);
  assert.equal(storeHours({ open_time: '20:00', close_time: '02:00' }, at(25 - 24 + 24, 0)).is_open, true);
});
