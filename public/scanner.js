'use strict';
// Umumiy shtrix-kod skaneri: admin panel va mijoz ilovasi uchun.
// window.GMScanner.scan(labels) -> Promise<string|null>
(() => {
  const TG = window.Telegram && window.Telegram.WebApp;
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
  const svgEl = (d, w) => { const s = document.createElement('span'); s.className = 'ii'; s.innerHTML = `<svg width="${w}" height="${w}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${d}</svg>`; return s; };
  const ICONS = {
    x: ['<path d="M6 6l12 12M18 6 6 18"/>', 26],
    cameraS: ['<path d="M4 8h3l2-3h6l2 3h3a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V9a1 1 0 0 1 1-1z"/><circle cx="12" cy="13.5" r="3.5"/>', 20],
  };
  const ico = (n) => svgEl(ICONS[n][0], ICONS[n][1]);
  let L = {};
  const T = (k, d) => L[k] || d;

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

  function scanBarcode(labels = {}) {
    L = labels;
    loadZxing().catch(() => {});
    return new Promise((resolve) => {
      const video = el('video', { playsinline: true, muted: true, autoplay: true });
      video.muted = true; video.setAttribute('playsinline', ''); video.setAttribute('webkit-playsinline', '');
      video.className = 'scan-video';
      // iPhone'da <video> birinchi lahzada asl (kichik) o'lchamda chiqadi — shuning uchun
      // tasvirni o'zimiz to'liq ekranli kanvasga "cover" qilib chizamiz, video ko'rinmaydi.
      const preview = el('canvas', { class: 'scan-canvas' });
      const pctx = preview.getContext('2d');
      let prevRaf = 0;
      const sizePreview = () => {
        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        const r = preview.getBoundingClientRect();
        const w = Math.max(1, Math.round(r.width * dpr)); const h = Math.max(1, Math.round(r.height * dpr));
        if (preview.width !== w || preview.height !== h) { preview.width = w; preview.height = h; }
      };
      const drawPreview = () => {
        if (stopped) return;
        prevRaf = requestAnimationFrame(drawPreview);
        const vw = video.videoWidth; const vh = video.videoHeight;
        if (!vw || !vh || video.readyState < 2) return;
        sizePreview();
        const cw = preview.width; const ch = preview.height;
        const k = Math.max(cw / vw, ch / vh); // cover
        const dw = vw * k; const dh = vh * k;
        pctx.drawImage(video, (cw - dw) / 2, (ch - dh) / 2, dw, dh);
        if (!preview.classList.contains('ready')) preview.classList.add('ready');
      };
      prevRaf = requestAnimationFrame(drawPreview);
      const hint = el('div', { class: 'scan-hint' }, T('hint', 'Shtrix-kodni ramka ichiga tuting'));
      let stream = null; let reader = null; let stopped = false; let raf = 0;
      const finish = (val) => {
        if (stopped) return; stopped = true;
        cancelAnimationFrame(raf); cancelAnimationFrame(prevRaf);
        try { reader && reader.reset(); } catch (_) {}
        try { stream && stream.getTracks().forEach((tr) => tr.stop()); } catch (_) {}
        wrap.remove();
        if (val) { try { TG.HapticFeedback.notificationOccurred('success'); } catch (_) {} }
        resolve(val || null);
      };
      const manual = () => {
        const v = (window.prompt(T('manual_prompt', 'Shtrix-kodni kiriting:')) || '').replace(/\s/g, '');
        if (v) finish(v);
      };
      const photoInput = el('input', { type: 'file', accept: 'image/*', capture: 'environment', style: 'display:none' });
      photoInput.addEventListener('change', async () => {
        const f = photoInput.files[0]; photoInput.value = '';
        if (!f) return;
        hint.textContent = T('checking', 'Surat tekshirilmoqda…');
        try {
          const code = await decodePhoto(f);
          if (code) return finish(code);
          hint.textContent = T('photo_none', "Suratda shtrix-kod topilmadi. Yaqinroqdan, yorug' joyda, kodni to'g'ri qilib suratga oling.");
        } catch (_) { hint.textContent = T('photo_err', "Suratni o'qib bo'lmadi. Qayta urinib ko'ring."); }
      });
      const wrap = el('div', { class: 'scan' },
        video,
        preview,
        el('div', { class: 'scan-frame' }, el('i')),
        el('button', { class: 'scan-x', onclick: () => finish(null), 'aria-label': T('close', 'Yopish') }, ico('x')),
        photoInput,
        el('div', { class: 'scan-bottom' }, hint,
          el('button', { class: 'btn outline', style: 'background:#fff', onclick: manual }, T('manual_btn', "Qo'lda kiritish"))));
      document.body.append(wrap);

      (async () => {
        try {
          stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' }, width: { ideal: 1920 }, height: { ideal: 1080 } }, audio: false });
        } catch (e) {
          hint.textContent = T('no_live', "Kamera ochilmadi. Telegram'ga kamera ruxsatini bering yoki kodni qo'lda kiriting.");
          return;
        }
        if (stopped) { stream.getTracks().forEach((tr) => tr.stop()); return; }
        setTimeout(() => { if (!stopped) hint.textContent = T('slow', "O'qilmayaptimi? Kodni 10–15 sm masofada, yorug' joyda ramka ichiga tuting."); }, 8000);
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
          hint.textContent = T('load_err', "Skanerni yuklab bo'lmadi. Kodni qo'lda kiriting.");
        }
      })();
    });
  }


  window.GMScanner = { scan: scanBarcode, preload: () => loadZxing().catch(() => {}), decodePhoto };
})();
