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
    const variants = barcodeVariants(digits);
    for (const v of variants) { const hit = byBarcode.get(v); if (hit) return [view(hit)]; }
    // MXIK kodining boshi bilan qidirish
    const byCode = rows.filter((r) => r.code.startsWith(digits)).slice(0, limit);
    if (byCode.length) return byCode.map(view);
    // aniq topilmadi — shu ishlab chiqaruvchining (shtrix-kod boshi bir xil) mahsulotlari
    const base = variants.find((v) => v.length === 13) || variants[0];
    for (const len of [10, 9, 8, 7]) {
      if (base.length < len) continue;
      const pre = base.slice(0, len);
      const sim = rows.filter((r) => r.bc && r.bc.startsWith(pre));
      if (sim.length) {
        const cp = (x) => { let i = 0; while (i < x.length && x[i] === base[i]) i++; return i; };
        sim.sort((a2, b2) => cp(b2.bc) - cp(a2.bc));
        return sim.slice(0, limit).map((r) => ({ ...view(r), similar: true }));
      }
    }
    return [];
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

// EAN-13 nazorat raqami
function eanCheck(d12) {
  let sum = 0;
  for (let i = 0; i < 12; i++) sum += Number(d12[i]) * (i % 2 ? 3 : 1);
  return String((10 - (sum % 10)) % 10);
}
// 14 xonali karobka (GTIN-14) kodidan dona kodi, UPC-A (12) dan EAN-13
function barcodeVariants(d) {
  const out = [d];
  if (d.length === 14) { out.push(d.slice(1, 13) + eanCheck(d.slice(1, 13))); out.push(d.slice(1)); }
  if (d.length === 12) out.push('0' + d);
  return [...new Set(out)];
}

// MXIK kodi va nomidan do'kon bo'limini aniqlash
const CAT_NAMES = {
  fruits: 'Mevalar va sabzavotlar', meat: "Go'sht va parranda", fish: 'Baliq', dairy: 'Sut mahsulotlari',
  bread: 'Non va pishiriqlar', drinks: 'Ichimliklar', sweets: 'Shirinliklar', grocery: 'Bakaleya',
  tea: 'Choy va qahva', frozen: 'Muzlatilgan', home: 'Maishiy kimyo', hygiene: 'Gigiyena', snacks: 'Sneklar va semechka',
};
function categoryKey(code, name = '') {
  const c = String(code || '');
  const n = String(name).toLowerCase();
  const g = c.slice(0, 3); const cl = c.slice(0, 5);
  if (/чучвара|пельмен|манти|вареник|музлатилган|замороженн/.test(n)) return 'frozen';
  if (/музқаймоқ|мороженое|пломбир/.test(n) || cl === '02105') return 'frozen';
  if (!['017', '018', '019'].includes(g) && /писта|семечк|кунгабоқар уруғи|чипс|сухарик|ёнғоқ|арахис|бодом|кешью|попкорн/.test(n)) return 'snacks';
  if (g === '002' || g === '016') return 'meat';
  if (g === '003') return 'fish';
  if (g === '004') return 'dairy';
  if (g === '007' || g === '008') return 'fruits';
  if (cl === '00901' || cl === '00902' || cl === '02101') return 'tea';
  if (g === '009') return 'grocery';
  if (g === '012') return /уруғ|писта/.test(n) ? 'snacks' : 'grocery';
  if (g === '010' || g === '011' || g === '015' || g === '025') return 'grocery';
  if (g === '017') return cl === '01701' ? 'grocery' : 'sweets';
  if (g === '018') return 'sweets';
  if (g === '019') {
    if (/нон|булка|батон|лаваш|патир|сомса|кулча/.test(n)) return 'bread';
    if (/печенье|вафл|торт|пирожн|кекс|крекер|рулет|пряник|галет/.test(n)) return 'sweets';
    if (cl === '01905') return 'bread';
    return 'grocery';
  }
  if (g === '020') return cl === '02008' ? 'snacks' : 'grocery';
  if (g === '021') return 'grocery';
  if (g === '022') return 'drinks';
  if (g === '033') return 'hygiene';
  if (g === '034') return /совун|мыло|шампун/.test(n) ? 'hygiene' : 'home';
  if (g === '038') return 'home';
  return 'grocery';
}

const view = (r) => ({ code: r.code, name: r.name, barcode: r.bc || null, weight: r.w, cat: categoryKey(r.code, r.name) });

module.exports = { search, latToCyr, barcodeVariants, categoryKey, CAT_NAMES };
