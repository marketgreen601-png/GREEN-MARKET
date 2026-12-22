'use strict';
// MXIK (ИКПУ) katalogi: nom, lotin yoki kirill yozuvi va shtrix-kod bo'yicha qidiruv.
// Manba: soliq qo'mitasining tasnif katalogi (assets/mxik.tsv.gz), xotiraga bir marta yuklanadi.
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

let rows = null; // [{ code, name, low, bc, w }]
let byBarcode = null;

function load() {
  if (rows) return;
  const buf = zlib.gunzipSync(fs.readFileSync(path.join(__dirname, '..', 'assets', 'mxik.tsv.gz')));
  rows = [];
  byBarcode = new Map();
  for (const line of buf.toString('utf8').split('\n')) {
    if (!line) continue;
    const [code, name, bc, w] = line.split('\t');
    const r = { code, name, nlow: norm(name.toLowerCase()), bc, w: w === '1' };
    rows.push(r);
    if (bc) byBarcode.set(bc, r);
  }
  console.log(`[mxik] ${rows.length} ta kod yuklandi`);
}

// O'zbek lotin yozuvini kirillga o'girish ("olma" → "олма", "go'sht" → "гўшт")
function latToCyr(s) {
  let t = s.toLowerCase().replace(/[ʻʼ`’‘]/g, "'");
  const pairs = [
    ["o'", 'ў'], ["g'", 'ғ'], ['sh', 'ш'], ['ch', 'ч'], ['yo', 'ё'], ['yu', 'ю'], ['ya', 'я'], ['ye', 'е'], ['ts', 'ц'],
  ];
  for (const [a, b] of pairs) t = t.split(a).join(b);
  const map = { a: 'а', b: 'б', d: 'д', e: 'е', f: 'ф', g: 'г', h: 'ҳ', i: 'и', j: 'ж', k: 'к', l: 'л', m: 'м', n: 'н', o: 'о', p: 'п', q: 'қ', r: 'р', s: 'с', t: 'т', u: 'у', v: 'в', x: 'х', y: 'й', z: 'з', "'": 'ъ', c: 'с', w: 'в' };
  return t.replace(/[a-z']/g, (ch) => map[ch] || ch);
}

// "ҳ" va "х" ko'pincha almashib yoziladi — ikkalasini bir xil deb solishtiramiz
// (o'/u, g'/g, q/k xatolari ham kechiriladi)
const norm = (s) => s.replace(/ҳ/g, 'х').replace(/ғ/g, 'г').replace(/қ/g, 'к').replace(/ў/g, 'у').replace(/ъ/g, '');

function search(q, limit = 25) {
  load();
  q = String(q || '').trim();
  if (!q) return [];
  const digits = q.replace(/\s/g, '');
  if (/^\d{8,14}$/.test(digits)) {
    const hit = byBarcode.get(digits);
    if (hit) return [view(hit)];
    if (digits.length >= 8) return rows.filter((r) => r.code.startsWith(digits)).slice(0, limit).map(view);
  }
  if (/^\d{17}$/.test(digits)) return rows.filter((r) => r.code === digits).slice(0, 1).map(view);

  const split = (t) => t.split(/[\s,;]+/).filter((w) => w.length >= 2).map(norm);
  // lotin so'rov ikki xil tekshiriladi: kirillga o'girilgan va asl holida (brend nomlari lotincha)
  const variants = /[a-z]/i.test(q) ? [split(latToCyr(q)), split(q.toLowerCase())] : [split(q.toLowerCase())];
  if (!variants.some((v) => v.length)) return [];
  const out = [];
  for (const r of rows) {
    const low = r.nlow;
    const words = variants.find((v) => v.length && v.every((w) => low.includes(w)));
    if (words) {
      // brendsiz umumiy kodlar (…000), so'z boshidan mos kelganlar va qisqa nomlar yuqorida
      const generic = r.code.endsWith('000');
      const w0 = words[0];
      const starts = low.startsWith(w0) ? 0 : (low.includes(' ' + w0) ? 1 : 2);
      out.push({ r, score: (generic ? 0 : 1000) + starts * 400 + r.name.length });
      if (out.length > 5000) break;
    }
  }
  out.sort((a, b) => a.score - b.score);
  return out.slice(0, limit).map((x) => view(x.r));
}

const view = (r) => ({ code: r.code, name: r.name, barcode: r.bc || null, weight: r.w });

module.exports = { search, latToCyr };
