'use strict';
const QRCode = require('qrcode');
const { z } = require('zod');
const { db } = require('./db');
const { config } = require('./config');
const { escapeHtml: h, fmt, STATUS_UZ, PAY_UZ, receiptUrl, qtyText, lineTotal } = require('./orders');

async function receiptPage(req, res) {
  const token = z.string().uuid().safeParse(req.params.token);
  if (!token.success) return res.status(404).send('Topilmadi');
  const { data: o } = await db().from('orders').select('*').eq('receipt_token', token.data).maybeSingle();
  if (!o) return res.status(404).send('Topilmadi');
  const { data: items } = await db().from('order_items').select('*').eq('order_id', o.id).order('id');

  const url = receiptUrl(o);
  const qr = await QRCode.toDataURL(url, { margin: 1, width: 240 });
  const dt = new Date(o.created_at).toLocaleString('ru-RU', { timeZone: 'Asia/Tashkent' });
  const pay = `${o.payment_method === 'payme' ? 'Payme' : 'Naqd'} / ${PAY_UZ[o.payment_status]}`;

  const rows = (items || []).map((it) => `
    <div class="row item"><div><b>${h(it.title)}</b><small>${h(it.barcode || '')} · ${h(qtyText(it.qty, it.unit))} × ${fmt(it.price)}</small></div><b>${fmt(lineTotal(it.price, it.qty))}</b></div>`).join('');

  res.set('Cache-Control', 'no-store');
  res.type('html').send(`<!doctype html><html lang="uz"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex">
<title>Chek #${h(o.number)}</title>
<style>
body{margin:0;background:#f2f4f3;font-family:-apple-system,system-ui,Segoe UI,Roboto,sans-serif;color:#111}
.card{max-width:420px;margin:16px auto;background:#fff;border-radius:20px;padding:22px;box-shadow:0 4px 24px rgba(0,0,0,.06)}
.top{display:flex;justify-content:space-between;gap:12px}
.brand{color:#0f7a3d;font-size:26px;font-weight:800;line-height:1.1}
.muted{color:#6b7280;font-size:13px}
.qr{width:120px;height:120px;border:1px solid #eee;border-radius:12px;padding:6px}
hr{border:0;border-top:1px solid #eee;margin:16px 0}
.row{display:flex;justify-content:space-between;gap:12px;margin:6px 0;font-size:15px}
.item small{display:block;color:#6b7280;font-weight:400;font-size:12px}
.total{color:#0f7a3d;font-size:20px;font-weight:800}
.foot{font-size:12px;color:#6b7280;word-break:break-all;margin-top:14px}
</style></head><body><div class="card">
<div class="top"><div><div class="brand">${h(config.storeName)}</div><div class="muted" style="margin:8px 0">E-commerce chek</div><b>CHK-${h(o.number)}</b></div>
<img class="qr" src="${qr}" alt="QR"></div><hr>
<div class="row"><span class="muted">Buyurtma</span><b>#${h(o.number)}</b></div>
<div class="row"><span class="muted">Berilgan vaqt</span><span>${h(dt)}</span></div>
<div class="row"><span class="muted">Holat</span><span>${h(STATUS_UZ[o.status] || o.status)}</span></div>
<div class="row"><span class="muted">To'lov</span><span>${h(pay)}</span></div><hr>
${rows}<hr>
<div class="row"><span class="muted">Mahsulotlar</span><span>${fmt(o.subtotal)} so'm</span></div>
<div class="row"><span class="muted">Yetkazib berish</span><span>${fmt(o.delivery_fee)} so'm</span></div>
<div class="row total"><span>Jami</span><span>${fmt(o.total)} so'm</span></div>
<div class="foot">QR orqali chekni qayta ochish mumkin:<br>${h(url)}</div>
</div></body></html>`);
}

module.exports = { receiptPage };
