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
    for (const m of men) if (m.state !== 'dead' && Math.abs(e.clientX - m.x) < 16 && e.clientY > groundY(b, m.x) - 48) knock(m);
    const dir = dx === 0 ? (Math.random() < 0.5 ? -1 : 1) : Math.sign(dx);
    sweep(e.clientX, dir, dx === 0 ? 0.8 : Math.min(1.6, 0.8 + Math.abs(dx) / 20));
  }


  // ---------- Qorbolalar: yig'iladi, keyin bir-biriga qor otishadi ----------
  const men = [];       // qorbolalar
  const balls = [];     // uchayotgan qor to'plari
  let phase = 'gather', want = 3, spawnT = 200, phaseT = 0;
  const SCARF = ['#e53946', '#2f80ed', '#f2b705', '#8e44ad', '#16a085'];
  const G = 0.12;
  const SC = 1.4; // qorbola kattaligi

  function groundY(b, x) { const i = Math.round(x / STEP); return b.top + 1 - (pile[i] || 0) * 0.9; }
  function poof(x, y, n) {
    for (let k = 0; k < n; k++) {
      const a = Math.random() * 6.283, v = 1 + Math.random() * 2.4;
      bits.push({ x, y, r: 1.2 + Math.random() * 2.2, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 1.6, life: 1 });
    }
  }
  function spawnMan(b) {
    const left = b.left + 30, right = b.right - 30;
    for (let tries = 0; tries < 20; tries++) {
      const x = left + Math.random() * (right - left);
      if (men.every((m) => Math.abs(m.x - x) > 56)) {
        men.push({ x, k: 0, state: 'build', face: Math.random() < 0.5 ? -1 : 1, cool: 60 + Math.random() * 120, arm: 0, scarf: SCARF[(Math.random() * SCARF.length) | 0], hop: 0, a: 1 });
        return;
      }
    }
  }
  function knock(m) {
    if (m.state === 'dead') return;
    m.state = 'dead';
    const b = bar(); if (!b) return;
    const gy = groundY(b, m.x);
    poof(m.x, gy - 16, 26);
    const i = Math.round(m.x / STEP);
    for (let j = i - 4; j <= i + 4; j++) if (pile[j] !== undefined) pile[j] = Math.min(MAXH, pile[j] + 2.5);
  }
  function throwAt(m, target, b) {
    const sx = m.x + m.face * 8 * SC, sy = groundY(b, m.x) - 19 * SC;
    const tx = target.x, ty = groundY(b, target.x) - 13 * SC;
    const T = Math.max(26, Math.abs(tx - sx) / 3.2);
    const miss = Math.random() < 0.3 ? (Math.random() < 0.5 ? -1 : 1) * (14 + Math.random() * 16) : 0;
    balls.push({ x: sx, y: sy, vx: (tx + miss - sx) / T, vy: (ty - sy - 0.5 * G * T * T) / T, target, life: 260 });
    m.arm = 1;
  }
  function updateMen(b, dt) {
    if (!b) return;
    phaseT += dt;
    const alive = men.filter((m) => m.state !== 'dead');
    if (phase === 'gather') {
      spawnT -= dt;
      if (spawnT <= 0 && alive.length < want) { spawnMan(b); spawnT = 220 + Math.random() * 200; }
      if (alive.length >= want && alive.every((m) => m.state === 'idle')) { phase = 'fight'; phaseT = 0; }
    } else if (phase === 'fight') {
      if (alive.length <= 1) { phase = 'win'; phaseT = 0; }
    } else if (phase === 'win') {
      if (phaseT > 200) for (const m of alive) m.state = 'melt';
      if (!alive.length || phaseT > 320) { men.length = 0; phase = 'gather'; want = Math.random() < 0.5 ? 3 : 4; spawnT = 180; }
    }
    for (const m of men) {
      if (m.state === 'build') { m.k = Math.min(1, m.k + 0.012 * dt); if (m.k >= 1) m.state = 'idle'; }
      else if (m.state === 'melt') { m.k -= 0.012 * dt; if (m.k <= 0) m.state = 'dead'; }
      m.arm = Math.max(0, m.arm - 0.05 * dt);
      if (phase === 'fight' && m.state === 'idle') {
        const others = alive.filter((o) => o !== m && o.state === 'idle');
        if (others.length) {
          const tgt = others.reduce((a, o) => (Math.abs(o.x - m.x) < Math.abs(a.x - m.x) ? o : a));
          m.face = tgt.x > m.x ? 1 : -1;
          m.cool -= dt;
          if (m.cool <= 0) { throwAt(m, tgt, b); m.cool = 140 + Math.random() * 160; }
        }
      }
      if (phase === 'win' && m.state === 'idle') { m.hop += 0.15 * dt; }
    }
    for (let i = men.length - 1; i >= 0; i--) if (men[i].state === 'dead') men.splice(i, 1);
    for (let i = balls.length - 1; i >= 0; i--) {
      const q = balls[i];
      q.x += q.vx * dt; q.y += q.vy * dt; q.vy += G * dt; q.life -= dt;
      const t = q.target;
      if (t.state !== 'dead' && Math.abs(q.x - t.x) < 8 * SC && q.y > groundY(b, t.x) - 26 * SC && q.y < groundY(b, t.x)) { knock(t); poof(q.x, q.y, 6); balls.splice(i, 1); continue; }
      if (q.y > groundY(b, q.x) || q.life <= 0) { poof(q.x, q.y, 5); balls.splice(i, 1); }
    }
  }
  function drawMan(m, b) {
    const k = Math.max(0, m.k);
    const gy = groundY(b, m.x) - Math.abs(Math.sin(m.hop)) * 6;
    const r1 = 7.5, r2 = 5.6, r3 = 4.3;
    const s1 = Math.min(1, k / 0.4), s2 = Math.max(0, Math.min(1, (k - 0.4) / 0.3)), s3 = Math.max(0, Math.min(1, (k - 0.7) / 0.3));
    const y1 = gy - r1 * s1, y2 = y1 - r1 * s1 * 0.75 - r2 * s2 * 0.8, y3 = y2 - r2 * 0.8 - r3 * 0.85;
    ctx.save();
    ctx.translate(m.x, gy); ctx.scale(SC, SC); ctx.translate(-m.x, -gy);
    ctx.globalAlpha = m.state === 'melt' ? Math.max(0, k) : 1;
    // qo'llar (shoxchalar)
    if (s2 >= 1) {
      ctx.strokeStyle = '#6b4226'; ctx.lineWidth = 1.4; ctx.lineCap = 'round';
      const throwA = m.arm * 1.8;
      for (const side of [-1, 1]) {
        const up = side === m.face ? -0.4 - throwA : 0.25;
        ctx.beginPath(); ctx.moveTo(m.x + side * r2 * 0.8, y2);
        ctx.lineTo(m.x + side * (r2 + 7) * Math.cos(up), y2 + 7 * Math.sin(up) * (side === m.face ? 1 : 0.6));
        ctx.stroke();
      }
    }
    ctx.fillStyle = '#ffffff'; ctx.strokeStyle = 'rgba(90,125,160,.55)'; ctx.lineWidth = 0.8;
    const ball = (y, r, sc) => { if (sc <= 0) return; ctx.beginPath(); ctx.arc(m.x, y, r * sc, 0, 6.283); ctx.fill(); ctx.stroke(); };
    ball(y1, r1, s1); ball(y2, r2, s2);
    if (s2 >= 1) { ctx.fillStyle = '#2b2b2b'; for (const dy of [-2, 1]) { ctx.beginPath(); ctx.arc(m.x + m.face * 1.2, y2 + dy, 0.8, 0, 6.283); ctx.fill(); } }
    if (s3 > 0) {
      ctx.fillStyle = m.scarf; ctx.fillRect(m.x - r2 * 0.9, y2 - r2 * 0.75, r2 * 1.8, 2.2);
      ctx.fillStyle = '#ffffff'; ball(y3, r3, s3);
      if (s3 >= 1) {
        ctx.fillStyle = '#222'; ctx.beginPath(); ctx.arc(m.x + m.face * 0.6 - 1.6, y3 - 0.8, 0.75, 0, 6.283); ctx.arc(m.x + m.face * 0.6 + 1.6, y3 - 0.8, 0.75, 0, 6.283); ctx.fill();
        ctx.fillStyle = '#ff8a1c'; ctx.beginPath(); ctx.moveTo(m.x + m.face * 1, y3 + 0.4); ctx.lineTo(m.x + m.face * 6.5, y3 + 1.2); ctx.lineTo(m.x + m.face * 1, y3 + 1.8); ctx.closePath(); ctx.fill();
        ctx.fillStyle = '#1f1f1f'; ctx.fillRect(m.x - 4.2, y3 - r3 - 1.2, 8.4, 1.6); ctx.fillRect(m.x - 2.8, y3 - r3 - 6, 5.6, 5);
      }
    }
    ctx.restore();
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

    // qorbolalar va qor to'plari
    updateMen(b, dt);
    if (b) for (const m of men) drawMan(m, b);
    ctx.fillStyle = '#ffffff'; ctx.strokeStyle = 'rgba(90,125,160,.5)'; ctx.lineWidth = 0.7;
    for (const q of balls) { ctx.beginPath(); ctx.arc(q.x, q.y, 2.3, 0, 6.283); ctx.fill(); ctx.stroke(); }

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
    pile = pile.map(() => 0); bits.length = 0; men.length = 0; balls.length = 0; phase = 'gather';
  }
  const go = () => { start(); };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', go); else go();
})();
