'use strict';
// Sodda admin panel: 4 ta bo'lim — Bosh sahifa, Buyurtmalar, Mahsulotlar, Yana
(() => {
  const TG = window.Telegram && window.Telegram.WebApp;
  const initData = TG ? TG.initData : '';
  const view = document.getElementById('view');
  // bo'sh (null/false) bloklar ekranda "null" bo'lib chiqmasligi uchun
  const show = (...kids) => view.replaceChildren(...kids.flat().filter((k) => k != null && k !== false));
  const titleEl = document.getElementById('title');
  const tabsEl = document.getElementById('tabs');

  function el(tag, attrs = {}, ...kids) {
    const n = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs || {})) {
      if (v == null || v === false) continue;
      if (k === 'class') n.className = v;
      else if (k.startsWith('on')) n.addEventListener(k.slice(2), v);
      else n.setAttribute(k, v === true ? '' : v);
    }
    for (const k of kids.flat()) if (k != null && k !== false) n.append(k.nodeType ? k : document.createTextNode(String(k)));
    return n;
  }
  // ---------- ikonkalar (mijoz ilovasi bilan bir xil chiziqli uslub) ----------
  const svg = (d, w = 22) => `<svg width="${w}" height="${w}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${d}</svg>`;
  const IC = {
    home: svg('<path d="M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z"/>'),
    orders: svg('<path d="M21 8 12 3 3 8v8l9 5 9-5z"/><path d="m3 8 9 5 9-5M12 13v8"/>'),
    products: svg('<path d="M6 2 3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4z"/><path d="M3 6h18M16 10a4 4 0 0 1-8 0"/>'),
    menu: svg('<path d="M4 6h16M4 12h16M4 18h16"/>'),
    plus: svg('<path d="M12 5v14M5 12h14"/>'),
    story: svg('<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/>'),
    alert: svg('<path d="M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z"/><path d="M12 9v4M12 17h.01"/>'),
    folder: svg('<path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>'),
    image: svg('<rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="8.5" cy="8.5" r="1.5"/><path d="m21 15-5-5L5 21"/>'),
    settings: svg('<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/>'),
    camera: svg('<path d="M4 8h3l2-3h6l2 3h3a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V9a1 1 0 0 1 1-1z"/><circle cx="12" cy="13.5" r="3.5"/>', 40),
    cameraS: svg('<path d="M4 8h3l2-3h6l2 3h3a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V9a1 1 0 0 1 1-1z"/><circle cx="12" cy="13.5" r="3.5"/>', 20),
    save: svg('<path d="M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2z"/><path d="M17 21v-8H7v8M7 3v5h8"/>', 20),
    trash: svg('<path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/>', 18),
    edit: svg('<path d="M12 20h9M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"/>', 18),
    search: svg('<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>', 20),
    chev: svg('<path d="m9 6 6 6-6 6"/>', 18),
    user: svg('<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>', 16),
    pin: svg('<path d="M12 21s7-6.2 7-11a7 7 0 1 0-14 0c0 4.8 7 11 7 11z"/><circle cx="12" cy="10" r="2.5"/>', 16),
    pinL: svg('<path d="M12 21s7-6.2 7-11a7 7 0 1 0-14 0c0 4.8 7 11 7 11z"/><circle cx="12" cy="10" r="2.5"/>', 20),
    chef: svg('<path d="M6 13.9A4 4 0 1 1 8.5 6a4 4 0 0 1 7 0A4 4 0 1 1 18 13.9V20H6z"/><path d="M6 17h12"/>', 20),
    truck: svg('<path d="M3 7h11v9H3zM14 10h4l3 3v3h-7"/><circle cx="7" cy="17.5" r="1.5"/><circle cx="17" cy="17.5" r="1.5"/>', 20),
    check: svg('<path d="M20 6 9 17l-5-5"/>', 20),
    cash: svg('<rect x="2" y="6" width="20" height="12" rx="2"/><circle cx="12" cy="12" r="2.5"/><path d="M6 12h.01M18 12h.01"/>', 20),
    store: svg('<path d="M3 9 4.5 4h15L21 9M3 9v11h18V9M3 9h18M9 20v-6h6v6"/>', 20),
    card: svg('<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M3 10h18"/>', 20),
    scan: svg('<path d="M3 7V5a2 2 0 0 1 2-2h2M17 3h2a2 2 0 0 1 2 2v2M21 17v2a2 2 0 0 1-2 2h-2M7 21H5a2 2 0 0 1-2-2v-2"/><path d="M7 8v8M10 8v8M13 8v8M17 8v8"/>'),
    scanL: svg('<path d="M3 7V5a2 2 0 0 1 2-2h2M17 3h2a2 2 0 0 1 2 2v2M21 17v2a2 2 0 0 1-2 2h-2M7 21H5a2 2 0 0 1-2-2v-2"/><path d="M7 8v8M10 8v8M13 8v8M17 8v8"/>', 28),
    x: svg('<path d="M6 6l12 12M18 6 6 18"/>', 26),
    lock: svg('<rect x="4" y="11" width="16" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/>', 48),
  };
  const ico = (name, extra = '') => { const n = document.createElement('span'); n.className = 'ii ' + extra; n.innerHTML = IC[name]; return n; };
  const fmt = (n) => Number(n || 0).toLocaleString('ru-RU').replace(/,/g, ' ') + " so'm";
  const num = (v) => { const x = String(v ?? '').replace(/[^\d]/g, ''); return x === '' ? null : Number(x); };
  const dnum = (v) => { const x = String(v ?? '').replace(',', '.').replace(/[^\d.]/g, ''); return x === '' || isNaN(Number(x)) ? null : Math.round(Number(x) * 1000) / 1000; };
  const qtyText = (q, unit) => (unit === 'kg' ? `${String(Number(q)).replace('.', ',')} kg` : `${Number(q)} ta`);
  function toast(text, err) {
    document.querySelectorAll('.toast').forEach((x) => x.remove());
    const d = el('div', { class: 'toast' + (err ? ' err' : '') }, err ? null : ico('check', 'okc'), text);
    document.body.append(d); setTimeout(() => d.remove(), 2300);
    try { TG.HapticFeedback.notificationOccurred(err ? 'error' : 'success'); } catch (_) {}
  }
  const ask = (text, fn) => { if (TG && TG.showConfirm) TG.showConfirm(text, (ok) => ok && fn()); else if (confirm(text)) fn(); };
  const ERR = {
    REFUND_VIA_PAYME: "Payme to'lovini Payme kabinetidan qaytaring", ORDER_CLOSED: 'Buyurtma yopilgan', NOT_PAID: "Hali to'lanmagan",
    ONLY_JPG_PNG_WEBP: 'Faqat JPG, PNG yoki WEBP rasm', FILE_TOO_LARGE: 'Rasm 15 MB dan katta', VALIDATION: "Ma'lumot noto'g'ri",
  };
  const errText = (m) => ERR[String(m).split(':')[0]] || 'Xatolik: ' + m;

  async function api(path, opts = {}) {
    const isForm = opts.body instanceof FormData;
    const res = await fetch('/api/admin' + path, {
      method: opts.method || 'GET',
      headers: { Authorization: 'tma ' + initData, ...(opts.body && !isForm ? { 'Content-Type': 'application/json' } : {}) },
      body: opts.body ? (isForm ? opts.body : JSON.stringify(opts.body)) : undefined,
    });
    const j = await res.json().catch(() => ({}));
    if (res.status === 401) { gate(); throw new Error('UNAUTHORIZED'); }
    if (!res.ok) throw new Error(j.error || 'HTTP_' + res.status);
    return j;
  }

  function gate() {
    tabsEl.replaceChildren(); titleEl.textContent = 'Admin';
    show(el('div', { class: 'gate' }, el('div', {},
      el('div', { style: 'color:var(--brand);display:grid;place-items:center' }, ico('lock')),
      el('h2', {}, 'Kirish kerak'),
      el('p', {}, initData
        ? 'Sessiya tugagan. Admin botda /start bosing va parolni kiriting.'
        : 'Panelni admin botdagi "🛠 Admin panelni ochish" tugmasi orqali oching.'))));
  }

  function pickImage(maxMb = 15) {
    return new Promise((resolve) => {
      const f = el('input', { type: 'file', accept: 'image/jpeg,image/png,image/webp', style: 'display:none' });
      f.addEventListener('change', async () => {
        const file = f.files[0]; f.remove();
        if (!file) return resolve(null);
        if (file.size > maxMb * 1024 * 1024) { toast(`Rasm ${maxMb} MB dan katta`, true); return resolve(null); }
        toast('Rasm yuklanmoqda…');
        try {
          const fd = new FormData(); fd.append('file', file);
          const { url } = await api('/upload', { method: 'POST', body: fd });
          toast('Rasm yuklandi'); resolve(url);
        } catch (e) { toast(errText(e.message), true); resolve(null); }
      });
      document.body.append(f); f.click();
    });
  }

  // ---------- Shtrix-kod skaneri (kamera) ----------
  let zxingP = null;
  function loadZxing() {
    if (window.ZXing) return Promise.resolve(window.ZXing);
    if (zxingP) return zxingP;
    zxingP = new Promise((resolve, reject) => {
      const sc = document.createElement('script');
      sc.src = '/vendor/zxing.min.js?v=0213';
      sc.onload = () => resolve(window.ZXing);
      sc.onerror = () => { zxingP = null; reject(new Error('ZXING')); };
      document.head.append(sc);
    });
    return zxingP;
  }

  // Suratdan shtrix-kod o'qish (iPhone'da eng ishonchli yo'l)
  async function decodePhoto(file) {
    const ZX = await loadZxing();
    const hints = new Map();
    hints.set(ZX.DecodeHintType.POSSIBLE_FORMATS, [ZX.BarcodeFormat.EAN_13, ZX.BarcodeFormat.EAN_8, ZX.BarcodeFormat.UPC_A, ZX.BarcodeFormat.UPC_E, ZX.BarcodeFormat.CODE_128, ZX.BarcodeFormat.CODE_39]);
    hints.set(ZX.DecodeHintType.TRY_HARDER, true);
    const url = URL.createObjectURL(file);
    try {
      const img = await new Promise((res, rej) => { const im = new Image(); im.onload = () => res(im); im.onerror = rej; im.src = url; });
      // katta suratni kichraytiramiz va 0°/90° burchakda sinab ko'ramiz
      for (const maxSide of [1600, 1000, 2400]) {
        for (const rot of [0, 90]) {
          const k = Math.min(1, maxSide / Math.max(img.naturalWidth, img.naturalHeight));
          const w = Math.round(img.naturalWidth * k); const h = Math.round(img.naturalHeight * k);
          const c = document.createElement('canvas');
          c.width = rot ? h : w; c.height = rot ? w : h;
          const ctx = c.getContext('2d');
          if (rot) { ctx.translate(c.width / 2, c.height / 2); ctx.rotate(Math.PI / 2); ctx.drawImage(img, -w / 2, -h / 2, w, h); } else ctx.drawImage(img, 0, 0, w, h);
          try {
            const lum = new ZX.HTMLCanvasElementLuminanceSource(c);
            const bmp = new ZX.BinaryBitmap(new ZX.HybridBinarizer(lum));
            const reader = new ZX.MultiFormatReader(); reader.setHints(hints);
            const r = reader.decode(bmp);
            if (r && r.getText()) return r.getText();
          } catch (_) { /* keyingi variant */ }
        }
      }
      return null;
    } finally { URL.revokeObjectURL(url); }
  }

  function scanBarcode() {
    loadZxing().catch(() => {});
    return new Promise((resolve) => {
      const video = el('video', { playsinline: true, muted: true, autoplay: true });
      video.muted = true; video.setAttribute('playsinline', '');
      const hint = el('div', { class: 'scan-hint' }, 'Shtrix-kodni ramka ichiga tuting');
      let stream = null; let reader = null; let stopped = false; let raf = 0;
      const finish = (val) => {
        if (stopped) return; stopped = true;
        cancelAnimationFrame(raf);
        try { reader && reader.reset(); } catch (_) {}
        try { stream && stream.getTracks().forEach((tr) => tr.stop()); } catch (_) {}
        wrap.remove();
        if (val) { try { TG.HapticFeedback.notificationOccurred('success'); } catch (_) {} }
        resolve(val || null);
      };
      const manual = () => {
        const v = (window.prompt('Shtrix-kodni kiriting:') || '').replace(/\s/g, '');
        if (v) finish(v);
      };
      const photoInput = el('input', { type: 'file', accept: 'image/*', capture: 'environment', style: 'display:none' });
      photoInput.addEventListener('change', async () => {
        const f = photoInput.files[0]; photoInput.value = '';
        if (!f) return;
        hint.textContent = "Surat tekshirilmoqda…";
        try {
          const code = await decodePhoto(f);
          if (code) return finish(code);
          hint.textContent = "Suratda shtrix-kod topilmadi. Yaqinroqdan, yorug' joyda, kodni to'g'ri qilib suratga oling.";
        } catch (_) { hint.textContent = "Suratni o'qib bo'lmadi. Qayta urinib ko'ring."; }
      });
      const wrap = el('div', { class: 'scan' },
        video,
        el('div', { class: 'scan-frame' }, el('i')),
        el('button', { class: 'scan-x', onclick: () => finish(null), 'aria-label': 'Yopish' }, ico('x')),
        photoInput,
        el('div', { class: 'scan-bottom' }, hint,
          el('button', { class: 'btn', style: 'margin-bottom:8px', onclick: () => photoInput.click() }, ico('cameraS'), 'Suratga olib o\'qish'),
          el('button', { class: 'btn outline', style: 'background:#fff', onclick: manual }, "Qo'lda kiritish")));
      document.body.append(wrap);

      (async () => {
        try {
          stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' }, width: { ideal: 1920 }, height: { ideal: 1080 } }, audio: false });
        } catch (e) {
          hint.textContent = "Jonli kamera ochilmadi. \"Suratga olib o'qish\" tugmasini bosing — telefon kamerasi ochiladi.";
          return;
        }
        if (stopped) { stream.getTracks().forEach((tr) => tr.stop()); return; }
        setTimeout(() => { if (!stopped) hint.textContent = "O'qilmayaptimi? \"Suratga olib o'qish\" ni bosing yoki kodni yaqinroq tuting."; }, 8000);
        const formats = ['ean_13', 'ean_8', 'upc_a', 'upc_e', 'code_128', 'code_39'];
        let native = null;
        try { if ('BarcodeDetector' in window) native = new window.BarcodeDetector({ formats }); } catch (_) { native = null; }
        if (native) {
          video.srcObject = stream;
          try { await video.play(); } catch (_) {}
          const tick = async () => {
            if (stopped) return;
            try { const codes = await native.detect(video); if (codes && codes[0] && codes[0].rawValue) return finish(codes[0].rawValue); } catch (_) {}
            raf = requestAnimationFrame(tick);
          };
          tick();
          return;
        }
        try {
          const ZX = await loadZxing();
          const formats = [ZX.BarcodeFormat.EAN_13, ZX.BarcodeFormat.EAN_8, ZX.BarcodeFormat.UPC_A, ZX.BarcodeFormat.UPC_E, ZX.BarcodeFormat.CODE_128];
          const mkReader = (hard) => {
            const h = new Map();
            h.set(ZX.DecodeHintType.POSSIBLE_FORMATS, formats);
            if (hard) h.set(ZX.DecodeHintType.TRY_HARDER, true);
            const rd = new ZX.MultiFormatReader(); rd.setHints(h); return rd;
          };
          const fast = mkReader(false); const hard = mkReader(true);
          video.srcObject = stream;
          try { await video.play(); } catch (_) {}
          // avtofokus (qo'llab-quvvatlansa)
          try {
            const track = stream.getVideoTracks()[0];
            const caps = track.getCapabilities ? track.getCapabilities() : {};
            if (caps.focusMode && caps.focusMode.includes('continuous')) await track.applyConstraints({ advanced: [{ focusMode: 'continuous' }] });
          } catch (_) {}
          const canvas = document.createElement('canvas');
          const ctx = canvas.getContext('2d', { willReadFrequently: true });
          let n = 0; let last = 0;
          const tick = (ts) => {
            if (stopped) return;
            raf = requestAnimationFrame(tick);
            if (ts - last < 110 || !video.videoWidth) return;
            last = ts;
            const vw = video.videoWidth; const vh = video.videoHeight;
            // faqat ekrandagi ramkaga mos markaziy tasma (kadrning ~40% balandligi)
            const bandH = Math.round(vh * (n % 2 ? 0.28 : 0.42));
            const sy = Math.round((vh - bandH) / 2);
            const sx = Math.round(vw * 0.04); const sw = vw - sx * 2;
            const scale = Math.min(1, 960 / sw);
            canvas.width = Math.round(sw * scale); canvas.height = Math.round(bandH * scale);
            ctx.drawImage(video, sx, sy, sw, bandH, 0, 0, canvas.width, canvas.height);
            n++;
            try {
              const lum = new ZX.HTMLCanvasElementLuminanceSource(canvas);
              const bin = n % 3 === 0 ? new ZX.GlobalHistogramBinarizer(lum) : new ZX.HybridBinarizer(lum);
              const r = (n % 4 === 0 ? hard : fast).decode(new ZX.BinaryBitmap(bin));
              const txt = r && r.getText();
              if (txt && /^\d{8,14}$/.test(txt) || (txt && txt.length >= 4 && r.getBarcodeFormat() === ZX.BarcodeFormat.CODE_128)) finish(txt);
            } catch (_) { /* bu kadrda topilmadi */ }
          };
          raf = requestAnimationFrame(tick);
        } catch (e) {
          hint.textContent = "Skanerni yuklab bo'lmadi. Kodni qo'lda kiriting.";
        }
      })();
    });
  }

  // MXIK nomidan mijozga ko'rinadigan qisqa nom: "Ichimliklar: COCA-COLA, 1,5 л" → "COCA-COLA, 1,5 л"
  function prettyName(full) {
    const i = full.indexOf(':');
    let n = i > 0 && full.length - i > 5 ? full.slice(i + 1).trim() : full;
    n = n.charAt(0).toUpperCase() + n.slice(1);
    return n.slice(0, 200);
  }

  async function scanAdd() {
    const code = await scanBarcode();
    if (!code) return;
    // forma darhol ochiladi, katalog ma'lumoti kelgach to'ldiriladi
    const base = { active: true, vat_percent: 12, stock: null, price: null, category_id: null, barcode: code, unit: 'pcs', step: 1, ikpu_code: null, name: '', _scan: { code, pending: true, mxik: null, similar: [] } };
    const lookup = api('/barcode/' + encodeURIComponent(code));
    sub('product', base);
    try {
      const r = await lookup;
      if (!document.querySelector('.scaninfo .spinner')) return; // foydalanuvchi formadan chiqib ketgan
      if (r.product) { toast("Bu mahsulot do'koningizda bor — ochildi"); return PAGES.product(r.product); }
      const m = r.mxik;
      // foydalanuvchi bu orada nom yozib qo'ygan bo'lsa — uni saqlab qolamiz
      const typed = document.querySelector('.fld input[maxlength="200"]');
      PAGES.product({
        ...base, barcode: r.barcode || code, ikpu_code: m ? m.code : null,
        name: (typed && typed.value.trim()) || (m ? prettyName(m.name) : ''),
        _autoCat: r.cat || null,
        _scan: { code: r.barcode || code, mxik: m, similar: r.similar || [] },
      });
    } catch (e) { toast(errText(e.message), true); }
  }

  // ---------- MXIK qidiruvi ----------
  function mxikSheet(initial, onPick) {
    const bg = el('div', { class: 'sheet-bg', onclick: (e) => { if (e.target === bg) bg.remove(); } });
    const q = el('input', { value: initial || '', placeholder: 'Nomi yoki shtrix-kod (masalan: olma, sut, 4780...)', type: 'search', enterkeyhint: 'search' });
    const list = el('div', { style: 'max-height:55vh;overflow:auto;margin-top:10px' });
    let tmr, seq = 0;
    const run = async () => {
      const text = q.value.trim();
      if (text.length < 2) { list.replaceChildren(el('div', { class: 'note' }, 'Kamida 2 ta harf yozing')); return; }
      const my = ++seq;
      list.replaceChildren(el('div', { class: 'spinner', style: 'margin:20px auto' }));
      try {
        const { results } = await api('/mxik?q=' + encodeURIComponent(text));
        if (my !== seq) return;
        const head = results.length && results[0].similar ? [el('div', { class: 'scaninfo warn', style: 'margin:0 0 6px' }, el('div', {}, el('b', {}, 'Aniq shtrix-kod topilmadi'), "Quyida shu ishlab chiqaruvchining mahsulotlari. Eng mosini tanlang — odatda turi bir xil bo'lsa, MXIK ham bir xil."))] : [];
        list.replaceChildren(...head, ...(results.length ? results.map((r) => el('button', { class: 'mxr', onclick: () => { bg.remove(); onPick(r); } },
          el('b', {}, r.name), el('span', {}, r.code + (r.barcode ? ' · ' + r.barcode : '') + (r.weight ? ' · kg' : '')))) : [el('div', { class: 'note' }, "Topilmadi. Boshqa so'z bilan yozib ko'ring.")]));
      } catch (e) { list.replaceChildren(el('div', { class: 'note' }, errText(e.message))); }
    };
    q.addEventListener('input', () => { clearTimeout(tmr); tmr = setTimeout(run, 350); });
    bg.append(el('div', { class: 'sheet', style: 'padding:18px 16px calc(18px + var(--safe-b))' },
      el('h3', { style: 'margin:0 0 10px' }, 'MXIK kodini topish'),
      el('label', { class: 'srch', style: 'margin:0' }, ico('search', 'mut'), q),
      el('div', { class: 'note', style: 'margin:6px 0 0' }, "Brendsiz umumiy kodlar (…000 bilan tugaydi) tepada. Qadoqlangan mahsulot uchun shtrix-kodini yozing."),
      list));
    document.body.append(bg);
    run();
    setTimeout(() => q.focus(), 250);
  }

  // ---------- navigatsiya ----------
  const TABS = [['home', 'home', 'Asosiy'], ['orders', 'orders', 'Buyurtmalar'], ['products', 'products', 'Mahsulotlar'], ['more', 'menu', 'Yana']];
  let current = 'home';
  const stack = [];
  function tabs() {
    tabsEl.replaceChildren(...TABS.map(([k, i, tx]) => el('button', { class: k === current ? 'active' : '', onclick: () => { stack.length = 0; open(k); } },
      ico(i), tx)));
  }
  async function open(page, arg, push = false) {
    if (push) stack.push([current, null]);
    if (TABS.some(([k]) => k === page)) current = page;
    tabs();
    try { TG && TG.BackButton && (stack.length ? TG.BackButton.show() : TG.BackButton.hide()); } catch (_) {}
    show(el('div', { class: 'spinner' }));
    window.scrollTo(0, 0);
    try { await PAGES[page](arg); } catch (e) { if (e.message !== 'UNAUTHORIZED') show(el('div', { class: 'empty' }, errText(e.message))); }
  }
  const sub = (page, arg) => open(page, arg, true);
  function back() { const prev = stack.pop(); open(prev ? prev[0] : 'home'); }
  if (TG && TG.BackButton) TG.BackButton.onClick(back);
  const setTitle = (t) => { titleEl.textContent = t; };

  let cats = [];
  const loadCats = async () => { cats = (await api('/categories')).categories; return cats; };

  const ST = { awaiting_payment: ["To'lov kutilmoqda", 'y'], new: ['Yangi', 'r'], in_progress: ['Tayyorlanmoqda', 'y'], delivering: ["Yo'lda", 'y'], done: ['Yetkazildi', 'g'], cancelled: ['Bekor', ''] };
  const NEXT = { new: ['in_progress', 'Tayyorlash', 'chef'], in_progress: ['delivering', "Yo'lga chiqdi", 'truck'], delivering: ['done', 'Yetkazildi', 'check'] };

  const PAGES = {
    // ---------- Bosh sahifa ----------
    async home() {
      setTitle('Bosh sahifa');
      const [s, act] = await Promise.all([api('/stats'), api('/orders?status=active')]);
      const fresh = act.orders.filter((o) => o.status === 'new').length;
      show(
        el('div', { class: 'kpis' },
          el('div', { class: 'kpi green' }, el('small', {}, 'Bugungi savdo'), el('b', {}, fmt(s.today_revenue))),
          el('div', { class: 'kpi' }, el('small', {}, 'Bugungi buyurtmalar'), el('b', {}, s.today_orders))),
        el('button', { class: 'scanbig', onclick: scanAdd }, ico('scanL'), el('div', {}, el('b', {}, 'Shtrix-kod bilan qo\'shish'), el('small', {}, 'Kamerani mahsulotga tuting — nomi va MXIK o\'zi to\'ladi'))),
        el('div', { class: 'tiles' },
          el('button', { class: 'tile', onclick: () => sub('product', null) }, el('div', { class: 'ti' }, ico('plus')), el('b', {}, "Mahsulot qo'shish"), el('small', {}, 'Rasm, nom, narx')),
          el('button', { class: 'tile', onclick: () => open('orders') }, el('div', { class: 'ti' }, ico('orders')), el('b', {}, 'Buyurtmalar', fresh ? el('span', { class: 'cnt' }, fresh) : null), el('small', {}, `${act.orders.length} ta faol`)),
          el('button', { class: 'tile', onclick: () => sub('banners') }, el('div', { class: 'ti' }, ico('image')), el('b', {}, 'Bannerlar'), el('small', {}, 'Bosh sahifa reklamasi')),
          el('button', { class: 'tile', onclick: () => sub('low') }, el('div', { class: 'ti warn' }, ico('alert')), el('b', {}, 'Kam qolganlar', s.low_stock.length ? el('span', { class: 'cnt' }, s.low_stock.length) : null), el('small', {}, '5 tadan kam'))));
    },

    async low() {
      setTitle('Kam qolganlar');
      const s = await api('/stats');
      show(...(s.low_stock.length
        ? s.low_stock.map((p) => el('div', { class: 'prow', onclick: () => sub('productById', p.id) }, el('div', { class: 'pi' }, el('b', {}, p.name)), el('span', { class: 'tag r' }, p.stock + ' ta')))
        : [el('div', { class: 'empty' }, 'Hammasi yetarli')]));
    },

    // ---------- Buyurtmalar ----------
    async orders(filter = 'active') {
      setTitle('Buyurtmalar');
      const { orders } = await api('/orders?status=' + filter);
      const F = [['active', 'Faol'], ['done', 'Yetkazilgan'], ['awaiting_payment', "To'lov kutilmoqda"], ['cancelled', 'Bekor']];
      show(
        el('div', { class: 'chips2', style: 'margin-bottom:12px' }, ...F.map(([k, tx]) => el('button', { class: k === filter ? 'on' : '', onclick: () => PAGES.orders(k) }, tx))),
        ...(orders.length ? orders.map(orderCard) : [el('div', { class: 'empty' }, "Buyurtma yo'q")]));
    },

    async order(id) {
      setTitle('Buyurtma');
      const { order: o } = await api('/orders/' + id);
      show(orderCard(o, true),
        el('div', { class: 'box' }, el('h3', {}, 'Mahsulotlar'),
          ...o.items.map((it) => el('div', { class: 'row' }, el('span', {}, `${it.title} — ${qtyText(it.qty, it.unit)}`), el('span', { class: 'v' }, fmt(Math.round(it.price * it.qty))))),
          el('div', { class: 'row' }, el('span', {}, 'Yetkazib berish'), el('span', { class: 'v' }, fmt(o.delivery_fee))),
          el('div', { class: 'row total' }, el('span', {}, 'Jami'), el('span', { class: 'v' }, fmt(o.total)))),
        el('div', { class: 'box' }, el('h3', {}, 'Manzil'),
          el('div', { style: 'line-height:1.6' }, o.address.address, o.address.note ? el('div', { style: 'color:var(--muted)' }, "Mo'ljal: " + o.address.note) : null),
          o.address.lat != null ? el('a', { class: 'btn outline', style: 'margin-top:10px;text-decoration:none', href: `https://yandex.uz/maps/?pt=${Number(o.address.lng)},${Number(o.address.lat)}&z=17&l=map`, target: '_blank' }, ico('pinL'), "Xaritada ko'rish") : null,
          o.comment ? el('div', { class: 'note' }, 'Izoh: ' + o.comment) : null));
    },

    // ---------- Mahsulotlar ----------
    async products(state = { q: '', cat: null }) {
      setTitle('Mahsulotlar');
      if (!cats.length) await loadCats();
      const qs = new URLSearchParams(); if (state.q) qs.set('q', state.q); if (state.cat) qs.set('category', state.cat);
      const { products, total } = await api('/products?' + qs);
      const search = el('input', { value: state.q, placeholder: 'Nomi yoki shtrix-kod…', type: 'search', enterkeyhint: 'search' });
      let tmr; search.addEventListener('input', () => { clearTimeout(tmr); tmr = setTimeout(() => PAGES.products({ ...state, q: search.value.trim() }), 400); });
      show(
        el('div', { style: 'display:flex;gap:8px' }, el('label', { class: 'srch', style: 'flex:1' }, ico('search', 'mut'), search),
          el('button', { class: 'scanbtn', onclick: scanAdd, 'aria-label': 'Skanerlash' }, ico('scan'))),
        cats.length ? el('div', { class: 'chips2', style: 'margin-bottom:12px' },
          el('button', { class: !state.cat ? 'on' : '', onclick: () => PAGES.products({ ...state, cat: null }) }, 'Hammasi'),
          ...cats.map((c) => el('button', { class: state.cat === c.id ? 'on' : '', onclick: () => PAGES.products({ ...state, cat: c.id }) }, c.name))) : null,
        el('div', { class: 'note', style: 'margin:0 0 8px' }, `Jami: ${total} ta`),
        ...(products.length ? products.map(productRow) : [el('div', { class: 'empty' }, "Mahsulot yo'q. Pastdagi tugma bilan qo'shing.")]),
        el('button', { class: 'fab', onclick: () => sub('product', null) }, ico('plus'), 'Mahsulot'));
      if (state.q) { search.focus(); search.setSelectionRange(search.value.length, search.value.length); }
    },

    async productById(id) {
      const { product } = await api('/products/' + id);
      return PAGES.product(product);
    },

    async product(p) {
      setTitle(p && p.id ? 'Tahrirlash' : 'Yangi mahsulot');
      if (!cats.length) { try { await loadCats(); } catch (_) { /* turkumsiz ham ochiladi */ } }
      p = p ? { ...p } : { active: true, vat_percent: 12, stock: null, price: null, category_id: null };
      const photo = el('button', { class: 'photo', type: 'button' });
      const paintPhoto = () => photo.replaceChildren(p.image_url ? el('img', { src: p.image_url, alt: '' }) : el('div', { style: 'text-align:center;display:grid;justify-items:center;gap:6px' }, ico('camera'), 'Rasm qo\'shish'));
      paintPhoto();
      photo.addEventListener('click', async () => { const u = await pickImage(); if (u) { p.image_url = u; paintPhoto(); } });

      const inp = (val, attrs = {}) => el('input', { value: val ?? '', ...attrs });
      const name = inp(p.name, { maxlength: 200, placeholder: 'Masalan: Olma Golden 1 kg' });
      const price = inp(p.price, { inputmode: 'numeric', placeholder: '0' });
      const stock = inp(p.stock != null ? String(Number(p.stock)).replace('.', ',') : '', { inputmode: 'decimal', placeholder: '0' });
      p.unit = p.unit || 'pcs'; p.step = Number(p.step) || 1;
      const priceLbl = el('span', {}); const stockLbl = el('span', {});
      const unitBox = el('div', { class: 'chips2' }); const stepBox = el('div', { class: 'chips2' });
      const stepWrap = el('div', { class: 'fld' }, el('span', {}, "Mijoz qancha qadam bilan tanlaydi"), stepBox);
      const paintUnit = () => {
        unitBox.replaceChildren(
          el('button', { type: 'button', class: p.unit === 'pcs' ? 'on' : '', onclick: () => { p.unit = 'pcs'; p.step = 1; paintUnit(); } }, 'Dona'),
          el('button', { type: 'button', class: p.unit === 'kg' ? 'on' : '', onclick: () => { p.unit = 'kg'; if (p.step === 1) p.step = 0.5; paintUnit(); } }, 'Kilogramm (tarozida)'));
        stepBox.replaceChildren(...[0.1, 0.25, 0.5, 1].map((st) => el('button', { type: 'button', class: p.step === st ? 'on' : '', onclick: () => { p.step = st; paintUnit(); } }, String(st).replace('.', ',') + ' kg')));
        stepWrap.style.display = p.unit === 'kg' ? '' : 'none';
        priceLbl.textContent = p.unit === 'kg' ? "1 kg narxi (so'm)" : "Narxi (so'm)";
        stockLbl.textContent = p.unit === 'kg' ? 'Omborda (kg)' : 'Soni (dona)';
      };
      paintUnit();
      const active = el('input', { type: 'checkbox' }); active.checked = p.active !== false;
      const catBox = el('div', { class: 'chips2' });
      // MXIK bo'yicha avtomatik turkum: mavjud bo'lsa tanlanadi, yo'q bo'lsa saqlashda yaratiladi
      const applyAuto = (ac) => {
        if (!ac || p.category_id) return;
        p._autoCat = ac;
        const hit = cats.find((c) => c.icon === ac.key && c.active !== false) || cats.find((c) => c.name.toLowerCase() === String(ac.name).toLowerCase());
        if (hit) p.category_id = hit.id;
      };
      applyAuto(p._autoCat);
      const paintCats = () => catBox.replaceChildren(
        ...(p._autoCat && !p.category_id ? [el('button', { type: 'button', class: 'on auto', onclick: () => { p._autoCat = null; paintCats(); } }, '✓ ' + p._autoCat.name + ' (yangi)')] : []),
        ...cats.map((c) => el('button', { type: 'button', class: p.category_id === c.id ? 'on' : '', onclick: () => { p.category_id = p.category_id === c.id ? null : c.id; paintCats(); } }, c.name)),
        el('button', { type: 'button', onclick: async () => {
          const n = (window.prompt('Yangi turkum nomi:') || '').trim();
          if (!n) return;
          try { const { category } = await api('/categories', { method: 'POST', body: { name: n.slice(0, 80) } }); cats.push(category); p.category_id = category.id; paintCats(); } catch (e) { toast(errText(e.message), true); }
        } }, ico('plus'), 'Yangi'));
      paintCats();
      const desc = el('textarea', { rows: 3, maxlength: 2000 }); desc.value = p.description || '';
      const barcode = inp(p.barcode, { maxlength: 32, inputmode: 'numeric' });
      const ikpu = inp(p.ikpu_code, { maxlength: 17, inputmode: 'numeric', placeholder: '17 ta raqam' });
      const ikpuName = el('div', { class: 'note', style: 'margin:-6px 0 10px' }, p._scan && p._scan.mxik ? p._scan.mxik.name : '');
      const findBtn = el('button', { type: 'button', class: 'btn outline', style: 'margin-bottom:12px' }, ico('search'), 'MXIK kodini katalogdan topish');
      const CATN = { fruits: 'Mevalar va sabzavotlar', meat: "Go'sht va parranda", fish: 'Baliq', dairy: 'Sut mahsulotlari', bread: 'Non va pishiriqlar', drinks: 'Ichimliklar', sweets: 'Shirinliklar', grocery: 'Bakaleya', tea: 'Choy va qahva', frozen: 'Muzlatilgan', home: 'Maishiy kimyo', hygiene: 'Gigiyena', snacks: 'Sneklar va semechka' };
      findBtn.addEventListener('click', () => mxikSheet(barcode.value.trim() || name.value.trim(), (r) => {
        ikpu.value = r.code; ikpuName.textContent = r.name; toast('MXIK qo\'yildi');
        if (r.cat && !p.category_id) { applyAuto({ key: r.cat, name: CATN[r.cat] }); paintCats(); }
      }));
      barcode.addEventListener('change', async () => {
        const bc = barcode.value.trim();
        if (ikpu.value.trim() || !/^\d{8,14}$/.test(bc)) return;
        try {
          const { results } = await api('/mxik?q=' + bc);
          if (results[0] && results[0].barcode === bc) { ikpu.value = results[0].code; ikpuName.textContent = results[0].name; toast("Shtrix-kod bo'yicha MXIK topildi"); }
        } catch (_) { /* ignore */ }
      });
      const pack = inp(p.package_code, { maxlength: 32 });
      const vat = inp(p.vat_percent ?? 12, { inputmode: 'numeric' });
      const units = inp(p.units, { inputmode: 'numeric' });

      const save = el('button', { class: 'btn', style: 'height:56px;font-size:17px' }, ico('save'), 'Saqlash');
      save.addEventListener('click', async () => {
        const body = {
          name: name.value.trim(), price: num(price.value), stock: dnum(stock.value) ?? 0, unit: p.unit, step: p.step, category_id: p.category_id || null,
          image_url: p.image_url || null, active: active.checked, description: desc.value.trim() || null, barcode: barcode.value.trim() || null,
          ikpu_code: ikpu.value.trim() || null, package_code: pack.value.trim() || null, vat_percent: num(vat.value) ?? 12, units: num(units.value), sort: p.sort || 0,
        };
        if (!body.name) return toast('Nomini yozing', true);
        if (!body.price) return toast('Narxini yozing', true);
        if (body.ikpu_code && !/^\d{17}$/.test(body.ikpu_code)) return toast("MXIK kodi 17 ta raqam bo'lishi kerak", true);
        save.disabled = true;
        try {
          if (!body.category_id && p._autoCat) {
            const { category } = await api('/categories', { method: 'POST', body: { name: p._autoCat.name, icon: p._autoCat.key, sort: cats.length } });
            cats.push(category); body.category_id = category.id;
          }
          await api('/products' + (p.id ? '/' + p.id : ''), { method: p.id ? 'PUT' : 'POST', body });
          toast('Saqlandi'); back();
        } catch (e) { toast(errText(e.message), true); save.disabled = false; }
      });
      const fld = (label, input) => el('label', { class: 'fld' }, el('span', {}, label), input);
      const scanInfo = p._scan && p._scan.pending ? el('div', { class: 'scaninfo' }, el('div', { class: 'spinner', style: 'width:18px;height:18px;margin:2px 0;border-width:2px' }),
        el('div', {}, el('b', {}, `Shtrix-kod ${p._scan.code}`), 'Katalogdan qidirilmoqda…')) : p._scan ? el('div', { class: 'scaninfo' + (p._scan.mxik ? '' : ' warn') },
        ico(p._scan.mxik ? 'check' : 'alert'),
        el('div', {}, el('b', {}, p._scan.mxik ? 'Katalogdan topildi' : 'Katalogda topilmadi'),
          el('div', {}, p._scan.mxik ? `Shtrix-kod ${p._scan.code} · MXIK ${p._scan.mxik.code}. Narxi, soni va rasmini kiriting.` : `Shtrix-kod ${p._scan.code}. Aniq kod katalogda yo'q.`),
          !p._scan.mxik && p._scan.similar.length ? el('button', { class: 'btn small', style: 'margin-top:8px', onclick: () => mxikSheet(p._scan.code, (r) => {
            ikpu.value = r.code; ikpuName.textContent = r.name; if (!name.value.trim()) name.value = prettyName(r.name); toast("MXIK qo'yildi");
            if (r.cat && !p.category_id) { applyAuto({ key: r.cat, name: CATN[r.cat] }); paintCats(); }
          }) }, `Shu ishlab chiqaruvchining ${p._scan.similar.length} ta mahsuloti`) : null)) : null;
      const scanField = el('button', { type: 'button', class: 'scanbtn', 'aria-label': 'Skanerlash', onclick: async () => {
        const c = await scanBarcode(); if (!c) return;
        barcode.value = c; barcode.dispatchEvent(new Event('change'));
      } }, ico('scan'));
      show(
        scanInfo,
        photo,
        fld('Nomi', name),
        el('div', { class: 'fld' }, el('span', {}, "Qanday sotiladi"), unitBox),
        stepWrap,
        el('div', { class: 'two' }, el('label', { class: 'fld' }, priceLbl, price), el('label', { class: 'fld' }, stockLbl, stock)),
        el('div', { class: 'fld' }, el('span', {}, 'Turkum'), catBox),
        el('label', { class: 'switch' }, 'Sotuvda', active),
        el('details', { class: 'more' }, el('summary', {}, "Qo'shimcha (soliq cheki uchun)"),
          el('div', { style: 'margin-top:12px' },
            findBtn, fld('MXIK (ИКПУ) kodi', ikpu), ikpuName, fld('Qadoq kodi', pack),
            el('div', { class: 'two' }, fld('QQS %', vat), fld("O'lchov birligi", units)),
            el('div', { class: 'fld' }, el('span', {}, 'Shtrix-kod'), el('div', { style: 'display:flex;gap:8px' }, barcode, scanField)), fld('Tavsif', desc),
            el('div', { class: 'note' }, 'MXIK va qadoq kodini tasnif.soliq.uz saytidan oling. Payme orqali sotish uchun kerak.'))),
        p.id ? el('button', { class: 'danger-link', onclick: () => ask("Mahsulot sotuvdan olinsinmi?", async () => { await api('/products/' + p.id, { method: 'DELETE' }); toast('Sotuvdan olindi'); back(); }) }, ico('trash'), 'Sotuvdan olish') : null,
        el('div', { class: 'savebar' }, save));
    },

    // ---------- Yana ----------
    async more() {
      setTitle('Yana');
      const item = (ic, tx, fn) => el('button', { class: 'li2', onclick: fn }, el('span', { class: 'ic' }, ico(ic)), el('span', { class: 'grow' }, tx), ico('chev', 'mut'));
      show(el('div', { class: 'list' },
        item('folder', 'Turkumlar', () => sub('categories')),
        item('image', 'Bannerlar', () => sub('banners')),
        item('settings', 'Sozlamalar', () => sub('settings'))));
      try {
        const d = await api('/demo');
        if (d.products > 0) {
          view.append(el('div', { class: 'box', style: 'margin-top:14px' },
            el('b', {}, `Demo mahsulotlar: ${d.products} ta`),
            el('div', { class: 'note', style: 'margin:6px 0 12px' }, "Bu namunaviy mahsulot, rasm va istoriyalar. O'z mahsulotlaringizni qo'shgach, ularni bitta tugma bilan o'chiring."),
            el('button', { class: 'btn outline', style: 'color:var(--danger)', onclick: () => ask("Barcha demo mahsulot, istoriya va bannerlar o'chirilsinmi?", async () => {
              try { await api('/demo', { method: 'DELETE' }); toast("Demo o'chirildi"); PAGES.more(); } catch (e) { toast(errText(e.message), true); }
            }) }, ico('trash'), "Demo ma'lumotlarni o'chirish")));
        }
      } catch (_) { /* ignore */ }
    },

    async stories() {
      setTitle('Istoriyalar');
      const { stories } = await api('/stories');
      const list = [...stories];
      const move = async (i, d) => {
        const j = i + d; if (j < 0 || j >= list.length) return;
        [list[i], list[j]] = [list[j], list[i]];
        paint();
        try { await api('/stories/reorder', { method: 'POST', body: { ids: list.map((x) => x.id) } }); } catch (e) { toast(errText(e.message), true); }
      };
      const box = el('div');
      const paint = () => box.replaceChildren(...list.map((s, i) => el('div', { class: 'prow' + (s.active ? '' : ' off') },
        el('div', { class: 'story', style: 'width:58px;flex:none', onclick: () => sub('story', s) }, el('div', { class: 'ring', style: 'width:58px;height:58px' }, s.slides[0] ? el('img', { src: s.slides[0], alt: '' }) : el('div', {}))),
        el('div', { class: 'pi', onclick: () => sub('story', s) }, el('b', {}, s.title), el('div', { class: 'note', style: 'margin:2px 0 0' }, `${s.slides.length} ta rasm${s.products ? ' · ' + s.products.name : ''}`)),
        el('div', { class: 'qs' },
          el('button', { onclick: () => move(i, -1), disabled: i === 0 }, '↑'),
          el('button', { onclick: () => move(i, 1), disabled: i === list.length - 1 }, '↓')))));
      paint();
      show(
        el('div', { class: 'note', style: 'margin:0 0 14px' }, "Tartibni ↑ ↓ bilan o'zgartiring — mijozlarda shu tartibda chiqadi. Istoriya bo'lmasa, yangi mahsulotlar avtomatik chiqadi."),
        list.length ? box : el('div', { class: 'empty' }, "Istoriya yo'q"),
        el('button', { class: 'fab', onclick: () => sub('story', null) }, ico('plus'), 'Istoriya'));
    },

    async story(s) {
      setTitle(s && s.id ? 'Istoriya' : 'Yangi istoriya');
      s = s ? { ...s, slides: [...s.slides] } : { title: '', slides: [], product_id: null, active: true };
      const { products } = await api('/products');
      const title = el('input', { value: s.title, maxlength: 60, placeholder: 'Masalan: Yangi mevalar' });
      const thumbs = el('div', { class: 'thumbs2' });
      const paint = () => thumbs.replaceChildren(
        ...s.slides.map((u, i) => el('div', {}, el('img', { src: u, alt: '' }), el('button', { class: 'rm', onclick: () => { s.slides.splice(i, 1); paint(); } }, '×'))),
        s.slides.length < 10 ? el('button', { class: 'addslide', onclick: async () => { const u = await pickImage(); if (u) { s.slides.push(u); paint(); } } }, ico('plus')) : null);
      paint();
      const prod = el('select', {}, el('option', { value: '' }, '— mahsulotsiz —'), ...products.map((p) => el('option', { value: p.id, selected: p.id === s.product_id }, p.name)));
      const save = el('button', { class: 'btn', style: 'height:56px;font-size:17px' }, ico('save'), 'Saqlash');
      save.addEventListener('click', async () => {
        const body = { title: title.value.trim(), slides: s.slides, product_id: prod.value || null, active: true, sort: s.sort || 0 };
        if (!body.title) return toast('Sarlavha yozing', true);
        if (!body.slides.length && !body.product_id) return toast("Kamida bitta rasm qo'shing", true);
        save.disabled = true;
        try { await api('/stories' + (s.id ? '/' + s.id : ''), { method: s.id ? 'PUT' : 'POST', body }); toast('Saqlandi'); back(); } catch (e) { toast(errText(e.message), true); save.disabled = false; }
      });
      show(
        el('label', { class: 'fld' }, el('span', {}, 'Sarlavha (doiracha ostida chiqadi)'), title),
        el('div', { class: 'fld' }, el('span', {}, 'Rasmlar (tik, 9:16, asl sifatda)'), thumbs),
        el('label', { class: 'fld' }, el('span', {}, '"Sotib olish" tugmasi uchun mahsulot'), prod),
        s.id ? el('button', { class: 'danger-link', onclick: () => ask("Istoriya o'chirilsinmi?", async () => { await api('/stories/' + s.id, { method: 'DELETE' }); toast("O'chirildi"); back(); }) }, ico('trash'), "O'chirish") : null,
        el('div', { class: 'savebar' }, save));
    },

    async categories() {
      setTitle('Turkumlar');
      await loadCats();
      const input = el('input', { placeholder: 'Yangi turkum nomi', maxlength: 80 });
      const add = el('button', { class: 'btn', style: 'width:auto;padding:0 18px;height:52px' }, "Qo'shish");
      add.addEventListener('click', async () => {
        if (!input.value.trim()) return;
        try { await api('/categories', { method: 'POST', body: { name: input.value.trim() } }); toast("Qo'shildi"); PAGES.categories(); } catch (e) { toast(errText(e.message), true); }
      });
      show(
        el('div', { style: 'display:flex;gap:8px;margin-bottom:14px' }, el('label', { class: 'fld', style: 'flex:1;margin:0' }, input), add),
        ...cats.map((c) => el('div', { class: 'prow' },
          el('div', { class: 'pi' }, el('b', {}, c.name)),
          el('button', { class: 'btn outline small', onclick: async () => {
            const n = (window.prompt('Yangi nom:', c.name) || '').trim();
            if (!n) return;
            await api('/categories/' + c.id, { method: 'PUT', body: { name: n, subtitle: c.subtitle, sort: c.sort, active: c.active } }); PAGES.categories();
          } }, ico('edit')),
          el('button', { class: 'btn outline small', style: 'color:var(--danger)', onclick: () => ask(`"${c.name}" o'chirilsinmi? Mahsulotlar o'chmaydi.`, async () => { await api('/categories/' + c.id, { method: 'DELETE' }); PAGES.categories(); }) }, ico('trash')))));
    },

    async banners() {
      setTitle('Bannerlar');
      const { banners } = await api('/banners');
      show(
        el('div', { class: 'note', style: 'margin:0 0 12px' }, 'Bosh sahifadagi katta reklama rasmlari. Eni bo\'yiga nisbatan 2.4:1 bo\'lgani yaxshi.'),
        ...banners.map((b) => el('div', { class: 'box', style: 'padding:8px' },
          el('img', { src: b.image_url, alt: '', style: 'width:100%;border-radius:12px;aspect-ratio:2.4/1;object-fit:cover' }),
          el('button', { class: 'danger-link', onclick: () => ask("Banner o'chirilsinmi?", async () => { await api('/banners/' + b.id, { method: 'DELETE' }); PAGES.banners(); }) }, ico('trash'), "O'chirish"))),
        el('button', { class: 'fab', onclick: async () => { const u = await pickImage(); if (u) { await api('/banners', { method: 'POST', body: { image_url: u } }); toast("Qo'shildi"); PAGES.banners(); } } }, ico('plus'), 'Banner'));
    },

    async settings() {
      setTitle('Sozlamalar');
      const { settings: s } = await api('/settings');
      const inp = (v, a = {}) => el('input', { value: v ?? '', ...a });
      const f = {
        store_name: inp(s.store_name), support_phone: inp(s.support_phone, { type: 'tel' }),
        delivery_base_fee: inp(s.delivery_base_fee, { inputmode: 'numeric' }), delivery_per_km: inp(s.delivery_per_km, { inputmode: 'numeric' }),
        free_delivery_from: inp(s.free_delivery_from, { inputmode: 'numeric' }), min_order: inp(s.min_order, { inputmode: 'numeric' }),
        max_delivery_km: inp(s.max_delivery_km, { inputmode: 'decimal' }),
        store_lat: inp(s.store_lat, { inputmode: 'decimal', placeholder: '41.311081' }), store_lng: inp(s.store_lng, { inputmode: 'decimal', placeholder: '69.240562' }),
      };
      const cash = el('input', { type: 'checkbox' }); cash.checked = s.cash_enabled;
      const payme = el('input', { type: 'checkbox' }); payme.checked = s.payme_enabled;
      const fld = (label, input) => el('label', { class: 'fld' }, el('span', {}, label), input);
      const dec = (v) => (String(v).trim() === '' ? null : Number(String(v).replace(',', '.')));
      const save = el('button', { class: 'btn', style: 'height:56px;font-size:17px' }, ico('save'), 'Saqlash');
      save.addEventListener('click', async () => {
        const body = {
          store_name: f.store_name.value.trim(), support_phone: f.support_phone.value.replace(/[\s()-]/g, ''),
          delivery_base_fee: num(f.delivery_base_fee.value) ?? 0, delivery_per_km: num(f.delivery_per_km.value) ?? 0,
          free_delivery_from: num(f.free_delivery_from.value) ?? 0, min_order: num(f.min_order.value) ?? 0,
          max_delivery_km: dec(f.max_delivery_km.value) ?? 30, store_lat: dec(f.store_lat.value), store_lng: dec(f.store_lng.value),
          cash_enabled: cash.checked, payme_enabled: payme.checked,
        };
        try { await api('/settings', { method: 'PUT', body }); toast('Saqlandi'); } catch (e) { toast(errText(e.message), true); }
      });
      show(
        el('h3', { class: 'sh' }, ico('store'), "Do'kon"), fld("Do'kon nomi", f.store_name), fld('Yordam telefoni', f.support_phone),
        el('h3', { class: 'sh' }, ico('truck'), 'Yetkazib berish'),
        el('div', { class: 'two' }, fld("Boshlang'ich narx", f.delivery_base_fee), fld('Har 1 km uchun', f.delivery_per_km)),
        el('div', { class: 'two' }, fld('Bepul — shu summadan', f.free_delivery_from), fld('Eng uzoq masofa, km', f.max_delivery_km)),
        fld('Eng kam buyurtma summasi', f.min_order),
        el('div', { class: 'two' }, fld("Do'kon lat", f.store_lat), fld("Do'kon lng", f.store_lng)),
        el('div', { class: 'note', style: 'margin:-4px 0 14px' }, "Koordinatani Yandex yoki Google xaritada do'koningizni bosib olasiz."),
        el('h3', { class: 'sh' }, ico('card'), "To'lov"),
        el('label', { class: 'switch' }, "Naqd to'lov", cash),
        el('label', { class: 'switch' }, 'Payme', payme),
        el('div', { class: 'savebar' }, save));
    },
  };

  // ---------- kartochkalar ----------
  function productRow(p) {
    let stock = Number(p.stock);
    const st = p.unit === 'kg' ? (Number(p.step) >= 0.5 ? Number(p.step) : 1) : 1;
    const show = () => (p.unit === 'kg' ? String(stock).replace('.', ',') + ' kg' : stock);
    const val = el('span', { class: stock <= 5 ? 'low' : '' }, show());
    let tmr;
    const change = (d) => {
      stock = Math.max(0, Math.round((stock + d * st) * 1000) / 1000); val.textContent = show(); val.className = stock <= 5 ? 'low' : '';
      try { TG.HapticFeedback.impactOccurred('light'); } catch (_) {}
      clearTimeout(tmr);
      tmr = setTimeout(async () => { try { await api('/products/' + p.id, { method: 'PATCH', body: { stock } }); p.stock = stock; } catch (e) { toast(errText(e.message), true); } }, 600);
    };
    return el('div', { class: 'prow' + (p.active ? '' : ' off') },
      p.image_url ? el('img', { src: p.image_url, alt: '', loading: 'lazy', onclick: () => sub('product', p) }) : el('div', { class: 'noimg', onclick: () => sub('product', p) }, ico('cameraS')),
      el('div', { class: 'pi', onclick: () => sub('product', p) }, el('b', {}, p.name), el('div', { class: 'pr' }, fmt(p.price), p.unit === 'kg' ? el('span', { style: 'color:var(--muted);font-weight:600' }, ' / kg') : null, p.ikpu_code ? null : el('span', { class: 'tag r', style: 'margin-left:6px' }, "MXIK yo'q"))),
      el('div', { class: 'qs' }, el('button', { onclick: () => change(-1) }, '−'), val, el('button', { onclick: () => change(1) }, '+')));
  }

  function orderCard(o, detail = false) {
    const [stText, stCls] = ST[o.status] || [o.status, ''];
    const act = async (path, body) => {
      try { await api(`/orders/${o.id}/${path}`, { method: 'POST', body }); toast('Saqlandi'); if (detail) PAGES.order(o.id); else PAGES.orders(); } catch (e) { toast(errText(e.message), true); }
    };
    const nx = NEXT[o.status];
    const acts = el('div', { class: 'acts' });
    if (nx) acts.append(el('button', { class: 'btn', onclick: () => act('status', { status: nx[0] }) }, ico(nx[2]), nx[1]));
    if (o.payment_method === 'cash' && o.payment_status === 'unpaid' && o.status !== 'cancelled') acts.append(el('button', { class: 'btn outline', onclick: () => act('cash-paid') }, ico('cash'), "To'landi"));
    const cancelBtn = (o.status !== 'done' && o.status !== 'cancelled')
      ? el('button', { class: 'danger-link', style: 'margin:4px 0 0', onclick: () => ask('Buyurtma bekor qilinsinmi?', () => act('status', { status: 'cancelled' })) }, 'Bekor qilish') : null;
    return el('div', { class: 'ocard' },
      el('div', { class: 'otop', onclick: () => { if (!detail) sub('order', o.id); } },
        el('div', {}, el('div', { class: 'num' }, '#' + o.number), el('div', { class: 'note', style: 'margin:2px 0 0' }, new Date(o.created_at).toLocaleString('ru-RU'))),
        el('div', { style: 'text-align:right' }, el('div', { class: 'sum' }, fmt(o.total)), el('span', { class: 'tag ' + stCls }, stText))),
      el('div', { class: 'who' }, el('div', { class: 'wl' }, ico('user', 'mut'), o.address.name, ' · ', el('a', { href: 'tel:' + o.address.phone }, o.address.phone)), el('div', { class: 'wl' }, ico('pin', 'mut'), o.address.address)),
      el('div', {}, el('span', { class: 'tag ' + (o.payment_status === 'paid' ? 'g' : '') }, (o.payment_method === 'payme' ? 'Payme' : 'Naqd') + ' · ' + (o.payment_status === 'paid' ? "to'langan" : o.payment_status === 'refunded' ? 'qaytarilgan' : "to'lanmagan"))),
      acts, cancelBtn);
  }

  async function boot() {
    if (TG) { TG.ready(); TG.expand(); try { TG.setHeaderColor('#f3f5f4'); TG.setBackgroundColor('#f3f5f4'); } catch (_) {} }
    if (!initData) return gate();
    try { await api('/me'); } catch { return; }
    open('home');
    loadCats().catch(() => {});
    setTimeout(() => loadZxing().catch(() => {}), 1500);
  }
  boot();
})();
