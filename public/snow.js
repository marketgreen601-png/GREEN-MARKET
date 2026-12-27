/* Qishki effekt: qor yog'adi va pastki menyu ustida to'planadi.
 * Barmoq bilan menyu ustidan surilsa yoki bosilsa, qor uchib ketadi, keyin asta yana yig'iladi.
 * Faqat 15-dekabr — 15-yanvar oralig'ida ishlaydi. Mijoz profildan o'chira oladi.
 */
(function () {
  'use strict';
  const KEY = 'gm_snow';
  const now = new Date(Date.now() + 5 * 3600e3); // O'zbekiston vaqti
  const m = now.getUTCMonth() + 1, d = now.getUTCDate();
  const season = (m === 12 && d >= 15) || (m === 1 && d <= 15);
  const reduce = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;

  const api = {
    season,
    enabled() { try { return localStorage.getItem(KEY) !== '0'; } catch (_) { return true; } },
    set(on) { try { localStorage.setItem(KEY, on ? '1' : '0'); } catch (_) {} on ? start() : stop(); },
  };
  window.GMSnow = api;
  if (!season || reduce) return;

  let cv, ctx, W = 0, H = 0, dpr = 1, raf = 0, running = false, last = 0;
  const STEP = 3;            // qor qatlami nuqtalari orasidagi masofa (px)
  const MAXH = 11;           // qatlamning eng baland joyi (px)
  let pile = [];
  let winterOn = false;             // har bir nuqtadagi qor qalinligi
  let flakes = [];
  const bits = [];           // uchib ketayotgan qor bo'laklari

  function bar() {
    const t = document.getElementById('tabs');
    if (!t || t.classList.contains('hidden') || getComputedStyle(t).display === 'none') return null;
    const r = t.getBoundingClientRect();
    return r.height ? r : null;
  }
  function size() {
    dpr = Math.min(2, window.devicePixelRatio || 1);
    W = innerWidth; H = innerHeight;
    cv.width = W * dpr; cv.height = H * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const n = Math.ceil(W / STEP) + 2;
    if (pile.length !== n) {
      const old = pile; pile = new Array(n).fill(0);
      // ochilganda qor allaqachon yog'ib qolgan bo'ladi: tabiiy to'lqinli qatlam
      const ph = Math.random() * 6;
      for (let i = 0; i < n; i++) pile[i] = i < old.length && old[i] ? old[i] : 5 + 2 * Math.sin(i / 11 + ph) + 0.8 * Math.sin(i / 5 + ph * 2);
    }
  }
  function newFlake(top) {
    return { x: Math.random() * W, y: top ? -10 : Math.random() * H, r: 1 + Math.random() * 2.2, s: 0.35 + Math.random() * 0.7, w: Math.random() * 6.28, a: 0.55 + Math.random() * 0.45 };
  }

  // qor qatlamini silliqlash (yonma-yon nuqtalar o'rtachasi) — tabiiy do'nglik
  function smooth() {
    for (let i = 1; i < pile.length - 1; i++) {
      const avg = (pile[i - 1] + pile[i + 1]) / 2;
      if (pile[i] > avg + 1.2) { const t = (pile[i] - avg - 1.2) * 0.25; pile[i] -= t; pile[i - 1] += t / 2; pile[i + 1] += t / 2; }
    }
  }

  // supurish: barmoq atrofidagi qorni bo'laklarga aylantirib otib yuborish
  function sweep(x, dir, power) {
    const b = bar(); if (!b) return;
    const R = 34;
    for (let i = 0; i < pile.length; i++) {
      const px = i * STEP;
      if (px < x - R || px > x + R || pile[i] < 0.6) continue;
      const take = pile[i] * (0.85 - Math.abs(px - x) / R * 0.5);
      pile[i] -= take;
      if (i % 2) continue;
      const n = take > 4 ? 2 : 1;
      for (let k = 0; k < n; k++) {
        bits.push({
          x: px, y: b.top - Math.random() * take, r: 1.3 + Math.random() * 2.2,
          vx: dir * (1.2 + Math.random() * 2.6) * power + (Math.random() - 0.5), vy: -(1.6 + Math.random() * 2.6) * power, life: 1,
        });
      }
    }
  }
  let lastX = null, lastT = 0;
  function onDown(e) { lastX = e.clientX; lastT = performance.now(); hit(e, 0); }
  function onMove(e) { if (lastX === null) return; hit(e, e.clientX - lastX); lastX = e.clientX; }
  function onUp() { lastX = null; }
  function hit(e, dx) {
    const b = bar(); if (!b) return;
    if (e.clientY < b.top - 40 || e.clientY > b.bottom) return;
    const dir = dx === 0 ? (Math.random() < 0.5 ? -1 : 1) : Math.sign(dx);
    sweep(e.clientX, dir, dx === 0 ? 0.8 : Math.min(1.6, 0.8 + Math.abs(dx) / 20));
  }

  function draw(t) {
    raf = requestAnimationFrame(draw);
    if (document.hidden) return;
    const dt = Math.min(2, (t - last) / 16.7 || 1); last = t;
    ctx.clearRect(0, 0, W, H);
    ctx.fillStyle = '#ffffff'; ctx.strokeStyle = 'rgba(90,125,160,.45)'; ctx.lineWidth = 0.7;
    const b = bar();
    if (!!b !== winterOn) { winterOn = !!b; document.body.classList.toggle('winter', winterOn); }
    const left = b ? b.left + 14 : 0, right = b ? b.right - 14 : 0;

    // yog'ayotgan qor
    for (const f of flakes) {
      f.y += f.s * dt; f.w += 0.02 * dt; f.x += Math.sin(f.w) * 0.35 * dt;
      if (b && f.y >= b.top - 1 && f.y <= b.top + 6 && f.x > left && f.x < right) {
        const i = Math.round(f.x / STEP);
        if (pile[i] < MAXH) { pile[i] += f.r * 0.9; if (i > 0) pile[i - 1] += f.r * 0.3; if (i < pile.length - 1) pile[i + 1] += f.r * 0.3; }
        Object.assign(f, newFlake(true));
        continue;
      }
      if (f.y > H + 6) { Object.assign(f, newFlake(true)); continue; }
      ctx.globalAlpha = f.a;
      ctx.beginPath(); ctx.arc(f.x, f.y, f.r, 0, 6.283); ctx.fill(); ctx.stroke();
    }
    ctx.globalAlpha = 1;
    // supurilgan joyga qor asta qayta yig'iladi
    for (let k = 0; k < 2; k++) { const i = (Math.random() * pile.length) | 0; if (pile[i] < 6.5) pile[i] += 0.12 * dt; }
    smooth(); smooth();

    // menyu ustidagi qor qatlami
    if (b) {
      for (let i = 0; i < pile.length; i++) { const px = i * STEP; if (px < left || px > right) pile[i] = 0; else if (pile[i] > MAXH) pile[i] = MAXH; }
      ctx.beginPath();
      ctx.moveTo(left, b.top + 1);
      for (let i = Math.floor(left / STEP); i <= Math.ceil(right / STEP); i++) {
        const px = Math.max(left, Math.min(right, i * STEP));
        const edge = Math.min(1, (px - left) / 22, (right - px) / 22);
        ctx.lineTo(px, b.top + 1 - (pile[i] || 0) * Math.sqrt(Math.max(0, edge)));
      }
      ctx.lineTo(right, b.top + 1); ctx.closePath();
      ctx.save();
      ctx.shadowColor = 'rgba(40,70,100,.22)'; ctx.shadowBlur = 4; ctx.shadowOffsetY = 1;
      ctx.fillStyle = '#ffffff'; ctx.fill();
      ctx.restore();
    }

    // uchib ketayotgan bo'laklar
    for (let i = bits.length - 1; i >= 0; i--) {
      const p = bits[i];
      p.x += p.vx * dt; p.y += p.vy * dt; p.vy += 0.16 * dt; p.vx *= 0.99; p.life -= 0.012 * dt;
      if (p.life <= 0 || p.y > H) { bits.splice(i, 1); continue; }
      ctx.globalAlpha = Math.min(1, p.life * 1.5);
      ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, 6.283); ctx.fill(); ctx.stroke();
    }
    ctx.globalAlpha = 1;
  }

  function start() {
    if (running || !api.enabled()) return;
    running = true;
    if (!cv) {
      cv = document.createElement('canvas');
      cv.setAttribute('aria-hidden', 'true');
      cv.style.cssText = 'position:fixed;left:0;top:0;width:100%;height:100%;pointer-events:none;z-index:31';
      ctx = cv.getContext('2d');
    }
    document.body.appendChild(cv);
    size();
    flakes = Array.from({ length: Math.round(Math.min(70, W / 6)) }, () => newFlake(false));
    addEventListener('resize', size);
    addEventListener('pointerdown', onDown, { passive: true });
    addEventListener('pointermove', onMove, { passive: true });
    addEventListener('pointerup', onUp, { passive: true });
    addEventListener('pointercancel', onUp, { passive: true });
    raf = requestAnimationFrame(draw);
  }
  function stop() {
    running = false;
    cancelAnimationFrame(raf);
    removeEventListener('resize', size);
    removeEventListener('pointerdown', onDown); removeEventListener('pointermove', onMove);
    removeEventListener('pointerup', onUp); removeEventListener('pointercancel', onUp);
    if (cv && cv.parentNode) cv.remove();
    document.body.classList.remove('winter'); winterOn = false;
    pile = pile.map(() => 0); bits.length = 0;
  }
  const go = () => { start(); };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', go); else go();
})();
