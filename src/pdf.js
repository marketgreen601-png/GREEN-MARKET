'use strict';
// Buyurtma cheki PDF ko'rinishida (bot mijozga hujjat qilib yuboradi)
const path = require('path');
const PDFDocument = require('pdfkit');
const QRCode = require('qrcode');
const { config } = require('./config');

const FONT = path.join(__dirname, '..', 'assets', 'fonts', 'DejaVuSans.ttf');
const FONT_B = path.join(__dirname, '..', 'assets', 'fonts', 'DejaVuSans-Bold.ttf');
const GREEN = '#0f7a3d';
const MUTED = '#6b7280';

const L = {
  uz: {
    title: 'Elektron chek', order: 'Buyurtma', date: 'Sana', status: 'Holat', payment: "To'lov", cash: 'Naqd', paid: "to'langan", unpaid: "to'lanmagan", refunded: 'qaytarilgan',
    items: 'Mahsulotlar', subtotal: 'Mahsulotlar', delivery: 'Yetkazib berish', free: 'Bepul', total: 'JAMI', sum: "so'm", address: 'Manzil', customer: 'Qabul qiluvchi',
    pcs: 'ta', thanks: 'Xaridingiz uchun rahmat!', qr: 'QR orqali chekni onlayn oching',
    st: { awaiting_payment: "To'lov kutilmoqda", new: 'Qabul qilindi', in_progress: 'Tayyorlanmoqda', delivering: "Yo'lda", done: 'Yetkazildi', cancelled: 'Bekor qilindi' },
  },
  ru: {
    title: 'Электронный чек', order: 'Заказ', date: 'Дата', status: 'Статус', payment: 'Оплата', cash: 'Наличные', paid: 'оплачен', unpaid: 'не оплачен', refunded: 'возвращён',
    items: 'Товары', subtotal: 'Товары', delivery: 'Доставка', free: 'Бесплатно', total: 'ИТОГО', sum: 'сум', address: 'Адрес', customer: 'Получатель',
    pcs: 'шт', thanks: 'Спасибо за покупку!', qr: 'Откройте чек онлайн по QR',
    st: { awaiting_payment: 'Ожидает оплаты', new: 'Принят', in_progress: 'Готовится', delivering: 'В пути', done: 'Доставлен', cancelled: 'Отменён' },
  },
};

const money = (n, T) => `${Math.round(Number(n) || 0).toLocaleString('ru-RU').replace(/,/g, ' ')} ${T.sum}`;
const qtyStr = (q, unit, T) => {
  const n = Number(q);
  if (unit === 'kg') return n < 1 ? `${Math.round(n * 1000)} g` : `${String(Math.round(n * 1000) / 1000).replace('.', ',')} kg`;
  return `${n} ${T.pcs}`;
};

/** @returns {Promise<Buffer>} */
async function buildReceiptPdf(o, lang = 'uz') {
  const T = L[lang === 'ru' ? 'ru' : 'uz'];
  const url = `${config.publicUrl}/r/${o.receipt_token}`;
  const qr = await QRCode.toBuffer(url, { margin: 1, width: 300, color: { dark: '#111111', light: '#ffffff' } });

  const W = 300; // ~106 mm
  const M = 22;
  const items = o.items || [];
  const H = 400 + items.length * 34 + (o.comment ? 24 : 0) + (o.address && (o.address.address || "").length > 34 ? 14 : 0);
  const doc = new PDFDocument({ size: [W, H], margin: M, info: { Title: `${T.title} #${o.number}`, Author: config.storeName } });
  doc.registerFont('r', FONT);
  doc.registerFont('b', FONT_B);
  const chunks = [];
  doc.on('data', (c) => chunks.push(c));
  const done = new Promise((resolve) => doc.on('end', () => resolve(Buffer.concat(chunks))));

  const inner = W - M * 2;
  const row = (left, right, opts = {}) => {
    const y = doc.y;
    doc.font(opts.bold ? 'b' : 'r').fontSize(opts.size || 9).fillColor(opts.leftColor || MUTED).text(left, M, y, { width: inner * 0.55 });
    const h1 = doc.y - y;
    doc.font(opts.bold ? 'b' : 'r').fontSize(opts.size || 9).fillColor(opts.color || '#111').text(right, M + inner * 0.45, y, { width: inner * 0.55, align: 'right' });
    doc.y = y + Math.max(h1, doc.y - y) + (opts.gap ?? 3);
  };
  const line = () => { doc.moveTo(M, doc.y + 4).lineTo(W - M, doc.y + 4).dash(2, { space: 2 }).strokeColor('#d6dbd8').stroke().undash(); doc.y += 12; };

  // sarlavha
  doc.font('b').fontSize(18).fillColor(GREEN).text(config.storeName, M, M, { width: inner - 80 });
  doc.font('r').fontSize(9).fillColor(MUTED).text(T.title, M, doc.y + 2);
  doc.font('b').fontSize(11).fillColor('#111').text(`#${o.number}`, M, doc.y + 4);
  doc.image(qr, W - M - 70, M, { width: 70 });
  doc.y = Math.max(doc.y, M + 76);
  line();

  const dt = new Date(o.created_at).toLocaleString('ru-RU', { timeZone: 'Asia/Tashkent' });
  const pay = `${o.payment_method === 'payme' ? 'Payme' : T.cash} · ${T[o.payment_status] || o.payment_status}`;
  row(T.date, dt);
  row(T.status, T.st[o.status] || o.status);
  row(T.payment, pay);
  if (o.address) {
    row(T.customer, `${o.address.name || ''} ${o.address.phone || ''}`.trim());
    row(T.address, o.address.address || '');
  }
  line();

  doc.font('b').fontSize(10).fillColor('#111').text(T.items, M, doc.y);
  doc.y += 4;
  for (const it of items) {
    const sum = Math.round(Number(it.price) * Number(it.qty));
    const y = doc.y;
    doc.font('b').fontSize(9).fillColor('#111').text(it.title, M, y, { width: inner * 0.65 });
    const yAfter = doc.y;
    doc.font('b').fontSize(9).text(money(sum, T), M + inner * 0.6, y, { width: inner * 0.4, align: 'right' });
    doc.font('r').fontSize(8).fillColor(MUTED).text(`${qtyStr(it.qty, it.unit, T)} × ${money(it.price, T)}${it.unit === 'kg' ? '/kg' : ''}`, M, yAfter + 1, { width: inner });
    doc.y += 5;
  }
  line();
  row(T.subtotal, money(o.subtotal, T));
  row(T.delivery, Number(o.delivery_fee) ? money(o.delivery_fee, T) : T.free);
  doc.y += 4;
  row(T.total, money(o.total, T), { bold: true, size: 13, color: GREEN, leftColor: '#111' });
  if (o.comment) { doc.font('r').fontSize(8).fillColor(MUTED).text(o.comment, M, doc.y + 2, { width: inner }); }
  line();
  doc.font('b').fontSize(10).fillColor(GREEN).text(T.thanks, M, doc.y, { width: inner, align: 'center' });
  doc.font('r').fontSize(7).fillColor(MUTED).text(`${T.qr}: ${url}`, M, doc.y + 4, { width: inner, align: 'center' });
  doc.end();
  return done;
}

/** Telegram'ga PDF hujjat yuborish (multipart) */
async function sendPdf(token, chatId, buffer, filename, caption, replyMarkup) {
  if (!token) return null;
  const fd = new FormData();
  fd.append('chat_id', String(chatId));
  fd.append('document', new Blob([buffer], { type: 'application/pdf' }), filename);
  if (caption) { fd.append('caption', caption.slice(0, 1024)); fd.append('parse_mode', 'HTML'); }
  if (replyMarkup) fd.append('reply_markup', JSON.stringify(replyMarkup));
  try {
    const res = await fetch(`https://api.telegram.org/bot${token}/sendDocument`, { method: 'POST', body: fd, signal: AbortSignal.timeout(20000) });
    const j = await res.json().catch(() => ({}));
    if (!j.ok) console.warn('[tg] sendDocument failed:', j.description || res.status);
    return j.ok ? j.result : null;
  } catch (e) {
    console.warn('[tg] sendDocument error:', e.message);
    return null;
  }
}

module.exports = { buildReceiptPdf, sendPdf };
