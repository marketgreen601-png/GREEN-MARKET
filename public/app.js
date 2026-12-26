'use strict';
(() => {
  const TG = window.Telegram && window.Telegram.WebApp;
  const initData = TG ? TG.initData : '';
  const $ = (s, r = document) => r.querySelector(s);
  const view = $('#view');
  // bo'sh (null/false) bloklar ekranda "null" bo'lib chiqmasligi uchun
  const show = (...kids) => view.replaceChildren(...kids.flat().filter((k) => k != null && k !== false));

  // ---------- til ----------
  let LANG = 'uz';
  try { LANG = localStorage.getItem('gm.lang') || ((TG && TG.initDataUnsafe && TG.initDataUnsafe.user && /^ru/.test(TG.initDataUnsafe.user.language_code || '')) ? 'ru' : 'uz'); } catch (_) {}
  const t = (k, vars) => {
    let s = (window.I18N[LANG] && window.I18N[LANG][k]) ?? window.I18N.uz[k] ?? k;
    if (vars) for (const [a, b] of Object.entries(vars)) s = s.replace(`{${a}}`, b);
    return s;
  };
  function applyStaticTexts() {
    document.documentElement.lang = LANG;
    $('#q').placeholder = t('search');
    document.querySelectorAll('[data-i18n]').forEach((n) => { n.textContent = t(n.dataset.i18n); });
  }

  // ---------- yordamchi funksiyalar ----------
  function el(tag, attrs = {}, ...kids) {
    const n = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs || {})) {
      if (v == null || v === false) continue;
      if (k === 'class') n.className = v;
      else if (k.startsWith('on')) n.addEventListener(k.slice(2), v);
      else if (k === 'html') n.innerHTML = v; // faqat ichki SVG ikonalar uchun
      else n.setAttribute(k, v === true ? '' : v);
    }
    for (const k of kids.flat()) if (k != null && k !== false) n.append(k.nodeType ? k : document.createTextNode(String(k)));
    return n;
  }
  const fmt = (n) => Number(n || 0).toLocaleString('ru-RU').replace(/,/g, ' ') + ' ' + t('sum');
  const svg = (d, w = 20) => `<svg width="${w}" height="${w}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${d}</svg>`;
  const ICON = {
    plus: svg('<path d="M12 5v14M5 12h14"/>'),
    snow: svg('<path d="M12 2v20M4.9 6.5l14.2 11M19.1 6.5 4.9 17.5M9 4l3 2 3-2M9 20l3-2 3 2"/>', 18),
    heart: '<svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor"><path d="M12 21s-8-5.2-8-11a4.5 4.5 0 0 1 8-2.8A4.5 4.5 0 0 1 20 10c0 5.8-8 11-8 11z"/></svg>',
    heartO: svg('<path d="M12 21s-8-5.2-8-11a4.5 4.5 0 0 1 8-2.8A4.5 4.5 0 0 1 20 10c0 5.8-8 11-8 11z"/>', 18),
    trash: svg('<path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/>', 18),
    store: svg('<path d="M4 10v10h16V10M3 10l2-6h14l2 6zM9 20v-6h6v6"/>'),
    taxi: svg('<path d="M5 16V12l2-5h10l2 5v4zM3 16h18M7 19v-3M17 19v-3M9 7l1-3h4l1 3"/><circle cx="8" cy="13" r=".8"/><circle cx="16" cy="13" r=".8"/>'),
    card: svg('<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M3 10h18"/>'),
    truck: svg('<path d="M3 7h11v9H3zM14 10h4l3 3v3h-7"/><circle cx="7" cy="17.5" r="1.5"/><circle cx="17" cy="17.5" r="1.5"/>'),
    pin: svg('<path d="M12 21s7-6.2 7-11a7 7 0 1 0-14 0c0 4.8 7 11 7 11z"/><circle cx="12" cy="10" r="2.5"/>'),
    x: svg('<path d="M6 6l12 12M18 6 6 18"/>', 24),
    cart: svg('<circle cx="9" cy="20" r="1.5"/><circle cx="18" cy="20" r="1.5"/><path d="M2 3h3l2.7 12.2a1 1 0 0 0 1 .8h9.6a1 1 0 0 0 1-.8L21 7H6"/>', 18),
    check: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#0f7a3d" stroke-width="2.5"><circle cx="12" cy="12" r="9"/><path d="m8 12 3 3 5-6"/></svg>',
    user: svg('<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>'),
    box: svg('<path d="M21 8 12 3 3 8v8l9 5 9-5z"/><path d="m3 8 9 5 9-5M12 13v8"/>'),
    globe: svg('<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18"/>'),
    phone: svg('<path d="M22 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3.1 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2.1 4.2 2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7c.1 1 .4 1.9.7 2.8a2 2 0 0 1-.5 2.1L8 9.9a16 16 0 0 0 6 6l1.3-1.3a2 2 0 0 1 2.1-.4c.9.3 1.8.6 2.8.7a2 2 0 0 1 1.7 2z"/>'),
    logout: svg('<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9"/>'),
    chev: svg('<path d="m9 6 6 6-6 6"/>', 18),
    camera: svg('<path d="M4 8h3l2-3h6l2 3h3a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V9a1 1 0 0 1 1-1z"/><circle cx="12" cy="13.5" r="3.5"/>', 18),
  };
  const icon = (name) => el('span', { html: ICON[name], style: 'display:grid;place-items:center' });

  function toast(text, isErr) {
    document.querySelectorAll('.toast').forEach((x) => x.remove());
    const d = el('div', { class: 'toast' + (isErr ? ' err' : '') }, isErr ? null : icon('check'), text);
    document.body.append(d);
    setTimeout(() => d.remove(), 2200);
    try { TG && TG.HapticFeedback && TG.HapticFeedback.notificationOccurred(isErr ? 'error' : 'success'); } catch (_) {}
  }
  const errText = (code) => {
    const [k, extra] = String(code || '').split(':');
    if (k === 'OUT_OF_STOCK' && extra) return `${t('e_OUT_OF_STOCK')}: ${extra}`;
    if (k === 'MIN_ORDER' && extra) return `${t('e_MIN_ORDER')} (${fmt(extra)})`;
    if (k === 'STORE_CLOSED') { const [o, c] = String(code).slice(13).split('-'); return t('closed_s', { open: o, close: c }); }
    if (k === 'STORE_MIN' && extra) return `${t('e_STORE_MIN')} (${fmt(extra)})`;
    const v = window.I18N[LANG]['e_' + k];
    return v || t('e_default');
  };
  const confirmDo = (text, fn) => {
    if (TG && TG.showConfirm) TG.showConfirm(text, (ok) => ok && fn());
    else if (window.confirm(text)) fn();
  };

  async function api(path, opts = {}) {
    const isForm = opts.body instanceof FormData;
    const res = await fetch('/api' + path, {
      method: opts.method || 'GET',
      headers: { Authorization: 'tma ' + initData, ...(opts.body && !isForm ? { 'Content-Type': 'application/json' } : {}) },
      body: opts.body ? (isForm ? opts.body : JSON.stringify(opts.body)) : undefined,
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(json.error || 'HTTP_' + res.status);
    return json;
  }

  // ---------- holat ----------
  const store = {
    get(k, d) { try { const v = localStorage.getItem('gm.' + k); return v ? JSON.parse(v) : d; } catch { return d; } },
    set(k, v) { try { localStorage.setItem('gm.' + k, JSON.stringify(v)); } catch { /* ignore */ } },
  };
  const S = {
    boot: null,
    cart: store.get('cart', {}),
    products: new Map(),
    wish: new Set(),
    category: null,
    query: '',
    seenStories: new Set(store.get('seen', [])),
  };
  const r3 = (x) => Math.round(x * 1000) / 1000;
  const stepOf = (p) => (p.unit === 'kg' ? Number(p.step) || 0.5 : 1);
  const kgText = (q) => (q < 1 ? `${Math.round(q * 1000)} g` : `${String(r3(q)).replace('.', ',')} kg`);
  const qtyLabel = (p, q) => (p.unit === 'kg' ? kgText(Number(q)) : t('pcs', { n: q }));
  const lineSum = (p, q) => Math.round(p.price * q);
  // savat belgisi: nechta xil mahsulot
  const cartCount = () => Object.keys(S.cart).length;
  function saveCart() {
    store.set('cart', S.cart);
    const c = cartCount();
    $('#cartCnt').textContent = c;
    $('#cartCnt').classList.toggle('hidden', !c);
  }
  function setQty(p, qty) {
    const max = Number(p.stock ?? 999);
    qty = r3(Math.max(0, Math.min(qty, max)));
    if (qty > 0 && qty < (p.unit === 'kg' ? 0.05 : 1)) qty = 0;
    if (qty === 0) delete S.cart[p.id]; else S.cart[p.id] = qty;
    saveCart();
    try { TG && TG.HapticFeedback && TG.HapticFeedback.impactOccurred('light'); } catch (_) {}
  }

  // ---------- router ----------
  const routes = [];
  const route = (re, fn) => routes.push([re, fn]);
  function go(hash) { if (location.hash === hash) render(); else location.hash = hash; }
  window.addEventListener('hashchange', render);

  function setTab(name) {
    document.querySelectorAll('#tabs button').forEach((b) => b.classList.toggle('active', b.dataset.tab === name));
  }
  document.querySelectorAll('#tabs button').forEach((b) => b.addEventListener('click', () => go('#/' + (b.dataset.tab === 'home' ? '' : b.dataset.tab))));

  function backButton(show) {
    if (!TG || !TG.BackButton) return;
    if (show) TG.BackButton.show(); else TG.BackButton.hide();
  }
  if (TG && TG.BackButton) TG.BackButton.onClick(() => (history.length > 1 ? history.back() : go('#/')));

  async function render() {
    const h = location.hash.replace(/^#/, '') || '/';
    for (const [re, fn] of routes) {
      const m = h.match(re);
      if (m) {
        window.scrollTo(0, 0);
        try { await fn(...m.slice(1)); } catch (e) { show(el('div', { class: 'empty' }, el('h3', {}, t('error')), el('p', {}, errText(e.message)))); }
        return;
      }
    }
    go('#/');
  }

  // ---------- mahsulot kartasi ----------
  function productCard(p) {
    S.products.set(p.id, p);
    const heart = el('button', { class: 'heart' + (S.wish.has(p.id) ? ' on' : ''), html: S.wish.has(p.id) ? ICON.heart : ICON.heartO, 'aria-label': t('wishlist') });
    heart.addEventListener('click', async (e) => {
      e.stopPropagation();
      const on = !S.wish.has(p.id);
      try {
        await api('/wishlist/' + p.id, { method: on ? 'POST' : 'DELETE' });
        if (on) S.wish.add(p.id); else S.wish.delete(p.id);
        heart.className = 'heart' + (on ? ' on' : '');
        heart.innerHTML = on ? ICON.heart : ICON.heartO;
        toast(on ? t('wish_added') : t('wish_removed'));
      } catch (err) { toast(errText(err.message), true); }
    });

    const action = el('div');
    let bottomEl = null;
    const paint = () => {
      const q = S.cart[p.id] || 0;
      // savatda bo'lsa — "− 1 +" narx ostida butun kenglikda (tor kartada sig'ishi uchun)
      if (bottomEl) bottomEl.classList.toggle('stack', q > 0 && p.unit !== 'kg');
      if (p.stock <= 0) {
        action.replaceChildren(el('button', { class: 'add', disabled: true, html: ICON.plus }));
      } else if (p.unit === 'kg') {
        action.replaceChildren(q
          ? el('button', { class: 'wpill', onclick: (e) => { e.stopPropagation(); openWeightSheet(p, paint); } }, kgText(q))
          : el('button', { class: 'add', html: ICON.plus, 'aria-label': t('add_to_cart'), onclick: (e) => { e.stopPropagation(); openWeightSheet(p, paint); } }));
      } else if (!q) {
        action.replaceChildren(el('button', { class: 'add', html: ICON.plus, 'aria-label': t('add_to_cart'), onclick: (e) => { e.stopPropagation(); setQty(p, stepOf(p)); toast(t('added')); paint(); } }));
      } else {
        const st = stepOf(p);
        action.replaceChildren(el('div', { class: 'qtymini' + (p.unit === 'kg' ? ' kg' : ''), onclick: (e) => e.stopPropagation() },
          el('button', { onclick: () => { setQty(p, q - st); paint(); } }, '−'),
          el('span', {}, p.unit === 'kg' ? String(r3(q)).replace('.', ',') : q),
          el('button', { onclick: () => { if (q + st > p.stock) toast(t('no_more'), true); setQty(p, q + st); paint(); } }, '+')));
      }
    };
    paint();

    return el('div', { class: 'card', onclick: () => openProduct(p) },
      el('div', { class: 'img' }, p.image_url ? el('img', { src: p.image_url, alt: '', loading: 'lazy', decoding: 'async' }) : null),
      el('div', { class: 'body' },
        el('div', { class: 'meta' }, el('span', {}, p.unit === 'kg' ? t('by_weight') : (p.barcode || '')), el('span', { class: 'left' }, p.stock > 0 ? (p.stock <= (p.unit === 'kg' ? 5 : 20) ? t(p.unit === 'kg' ? 'left_kg' : 'left', { n: r3(p.stock) }) : '') : t('sold_out'))),
        el('div', { class: 'name' }, p.name),
        (bottomEl = el('div', { class: 'bottom' + ((S.cart[p.id] || 0) > 0 && p.unit !== 'kg' ? ' stack' : '') }, el('div', { class: 'price' }, el('small', {}, p.unit === 'kg' ? t('price_kg') : t('price')), el('b', {}, fmt(p.price))), action))));
  }

  // Kilogramli mahsulot: mijoz yo so'mda, yo kilogrammda yozadi — ikkinchisi o'zi hisoblanadi
  function openWeightSheet(p, onDone) {
    const price = Number(p.price);
    const max = Number(p.stock);
    let qty = S.cart[p.id] || 0;
    let mode = 'sum'; // 'sum' | 'kg'
    const bg = el('div', { class: 'sheet-bg', onclick: (e) => { if (e.target === bg) bg.remove(); } });
    const input = el('input', { class: 'wsum', inputmode: 'decimal', placeholder: '0' });
    const unitLbl = el('span', {});
    const chips = el('div', { class: 'wchips' });
    const seg = el('div', { class: 'wseg' });
    const resW = el('b', {}); const resS = el('b', {});
    const result = el('div', { class: 'wres' },
      el('div', {}, el('small', {}, t('w_you_get')), resW),
      el('div', {}, el('small', {}, t('w_you_pay')), resS));
    const btn = el('button', { class: 'btn', style: 'height:56px;font-size:17px' });
    const floorG = (x) => Math.floor(x * 1000) / 1000;
    const money = (n) => Number(n).toLocaleString('ru-RU').replace(/,/g, ' ');

    const paint = () => {
      if (qty > max) qty = r3(max);
      const ok = qty >= 0.05;
      resW.textContent = ok ? kgText(qty) : '—';
      resS.textContent = ok ? fmt(lineSum(p, qty)) : '—';
      btn.disabled = !ok;
      btn.textContent = ok ? `${S.cart[p.id] ? t('save') : t('add_to_cart')} · ${fmt(lineSum(p, qty))}` : t('w_min');
    };
    const fillInput = () => {
      if (!qty) { input.value = ''; return; }
      input.value = mode === 'sum' ? money(lineSum(p, qty)) : String(r3(qty)).replace('.', ',');
    };
    const setMode = (m) => {
      mode = m;
      seg.replaceChildren(
        el('button', { class: mode === 'sum' ? 'on' : '', onclick: () => setMode('sum') }, t('w_by_sum')),
        el('button', { class: mode === 'kg' ? 'on' : '', onclick: () => setMode('kg') }, t('w_by_kg')));
      unitLbl.textContent = mode === 'sum' ? t('sum') : 'kg';
      input.inputMode = mode === 'sum' ? 'numeric' : 'decimal';
      const opts = mode === 'sum'
        ? [10000, 20000, 30000, 50000, 100000].filter((x) => x / price >= 0.05 && x / price <= max)
        : [0.5, 1, 1.5, 2, 3, 5].filter((k) => k <= max);
      chips.replaceChildren(...opts.map((v) => el('button', {
        onclick: () => { qty = mode === 'sum' ? floorG(v / price) : r3(v); fillInput(); paint(); },
      }, mode === 'sum' ? money(v) : kgText(v))));
      fillInput();
      setTimeout(() => input.focus(), 50);
    };
    input.addEventListener('input', () => {
      if (mode === 'sum') {
        const d = input.value.replace(/[^\d]/g, '');
        input.value = d ? money(d) : '';
        qty = floorG((Number(d) || 0) / price); // summadan oshmasligi uchun grammgacha pastga
      } else {
        const v = input.value.replace(',', '.').replace(/[^\d.]/g, '');
        qty = r3(Number(v) || 0);
      }
      if (qty > max) { qty = r3(max); toast(t('no_more'), true); fillInput(); }
      paint();
    });
    btn.addEventListener('click', () => { setQty(p, qty); toast(t('added')); bg.remove(); onDone && onDone(); });

    bg.append(el('div', { class: 'sheet', style: 'padding:18px 16px calc(18px + var(--safe-b))' },
      el('div', { style: 'display:flex;gap:12px;align-items:center;margin-bottom:14px' },
        p.image_url ? el('img', { src: p.image_url, alt: '', style: 'width:56px;height:56px;border-radius:12px;object-fit:cover' }) : null,
        el('div', {}, el('b', { style: 'font-size:17px' }, p.name), el('div', { class: 'note', style: 'margin:2px 0 0' }, `1 kg — ${fmt(price)}`))),
      seg,
      el('div', { class: 'wsum-wrap' }, input, unitLbl),
      chips,
      result,
      btn,
      S.cart[p.id] ? el('button', { class: 'btn ghost', style: 'color:var(--danger)', onclick: () => { setQty(p, 0); toast(t('removed')); bg.remove(); onDone && onDone(); } }, t('remove')) : null));
    document.body.append(bg);
    setMode('sum');
    paint();
  }

  function openProduct(p) {
    const bg = el('div', { class: 'sheet-bg', onclick: (e) => { if (e.target === bg) bg.remove(); } });
    const btn = el('button', { class: 'btn', disabled: p.stock <= 0 }, p.stock > 0 ? t('add_to_cart') : t('sold_out'));
    btn.addEventListener('click', () => {
      bg.remove();
      if (p.unit === 'kg') return openWeightSheet(p, () => render());
      setQty(p, (S.cart[p.id] || 0) + 1); toast(t('added'));
    });
    bg.append(el('div', { class: 'sheet' },
      el('div', { class: 'pimg' }, p.image_url ? el('img', { src: p.image_url, alt: '' }) : null),
      el('div', { class: 'pbody' },
        el('h2', {}, p.name),
        p.description ? el('p', { style: 'color:var(--muted);line-height:1.5;margin:0 0 12px' }, p.description) : null,
        el('div', { class: 'row' }, el('span', {}, p.unit === 'kg' ? t('price_kg') : t('price')), el('b', { style: 'font-size:20px' }, fmt(p.price))),
        el('div', { class: 'row', style: 'margin-bottom:16px' }, el('span', {}, t('in_stock')), el('span', { class: 'v' }, p.stock > 0 ? qtyLabel(p, p.stock) : t('none'))),
        btn
      )));
    document.body.append(bg);
  }

  // ---------- Istoriyalar ----------
  function openStories(startIndex) {
    const list = S.boot.stories;
    let si = startIndex, slide = 0, timer = null, started = 0, elapsed = 0, paused = false;
    const DURATION = 5000;
    const root = el('div', { class: 'sv' });
    const bars = el('div', { class: 'bars' });
    const head = el('div', { class: 'head' });
    const stage = el('div', { class: 'stage' });
    const pcard = el('div', { class: 'pcard' });
    const tapL = el('div', { class: 'tapl' });
    const tapR = el('div', { class: 'tapr' });
    stage.append(tapL, tapR);
    root.append(bars, head, stage, pcard);
    document.body.append(root);
    document.body.style.overflow = 'hidden';

    function close() {
      cancelAnimationFrame(timer);
      root.remove();
      document.body.style.overflow = '';
      renderStoriesRow();
    }
    function show() {
      const s = list[si];
      S.seenStories.add(s.id);
      store.set('seen', [...S.seenStories].slice(-200));
      bars.replaceChildren(...s.slides.map((_, i) => el('div', { class: 'bar' }, el('i', { style: `width:${i < slide ? 100 : 0}%` }))));
      head.replaceChildren(
        el('img', { src: s.slides[0], alt: '' }),
        el('div', {}, el('b', {}, s.title), el('small', {}, `${slide + 1} / ${s.slides.length}`)),
        el('button', { class: 'x', html: ICON.x, onclick: close, 'aria-label': t('close') }));
      stage.querySelectorAll('img').forEach((i) => i.remove());
      // rasm kesilmaydi va siqilmaydi: asl o'lchamda to'liq ko'rinadi, orqa fonda xira nusxasi
      stage.prepend(el('img', { class: 'sv-bg', src: s.slides[slide], alt: '' }), el('img', { class: 'sv-img', src: s.slides[slide], alt: '', decoding: 'async' }));
      const nxt = s.slides[slide + 1] || (list[si + 1] && list[si + 1].slides[0]);
      if (nxt) { const im = new Image(); im.src = nxt; }
      if (s.product) {
        const p = s.product;
        pcard.classList.remove('hidden');
        pcard.replaceChildren(
          el('div', { class: 'pi' }, el('div', {}, p.name), el('b', {}, fmt(p.price))),
          el('button', {
            class: 'btn', disabled: p.stock <= 0,
            onclick: (e) => { e.stopPropagation(); if (p.unit === 'kg') { paused = true; openWeightSheet(p, () => { paused = false; started = performance.now(); }); return; } setQty(p, (S.cart[p.id] || 0) + 1); toast(t('added')); },
          }, icon('cart'), p.stock > 0 ? t('buy') : t('sold_out')));
      } else pcard.classList.add('hidden');
      started = performance.now(); elapsed = 0;
      cancelAnimationFrame(timer);
      tick();
    }
    function tick() {
      timer = requestAnimationFrame(() => {
        if (!paused) {
          const tt = elapsed + (performance.now() - started);
          const bar = bars.children[slide] && bars.children[slide].firstChild;
          if (bar) bar.style.width = Math.min(100, (tt / DURATION) * 100) + '%';
          if (tt >= DURATION) return next();
        }
        tick();
      });
    }
    function next() {
      const s = list[si];
      if (slide < s.slides.length - 1) { slide++; return show(); }
      if (si < list.length - 1) { si++; slide = 0; return show(); }
      close();
    }
    function prev() {
      if (slide > 0) { slide--; return show(); }
      if (si > 0) { si--; slide = 0; return show(); }
      show();
    }
    let downAt = 0;
    const down = () => { downAt = Date.now(); paused = true; elapsed += performance.now() - started; };
    const up = (fn) => () => { paused = false; started = performance.now(); if (Date.now() - downAt < 250) fn(); };
    tapL.addEventListener('pointerdown', down); tapL.addEventListener('pointerup', up(prev));
    tapR.addEventListener('pointerdown', down); tapR.addEventListener('pointerup', up(next));
    let y0 = null;
    root.addEventListener('touchstart', (e) => { y0 = e.touches[0].clientY; }, { passive: true });
    root.addEventListener('touchend', (e) => { if (y0 != null && e.changedTouches[0].clientY - y0 > 120) close(); y0 = null; });
    show();
  }

  function renderStoriesRow() {
    const wrap = $('#storiesRow');
    if (!wrap) return;
    wrap.replaceChildren(...S.boot.stories.map((s, i) => el('button', { class: 'story' + (S.seenStories.has(s.id) ? ' seen' : ''), onclick: () => openStories(i) },
      el('div', { class: 'ring' }, el('img', { src: s.slides[0], alt: '', loading: 'lazy', decoding: 'async' })),
      el('span', {}, s.title))));
  }

  // ---------- Bosh sahifa ----------
  function renderChips() {
    const cats = S.boot.categories;
    $('#chips').replaceChildren(
      el('button', { class: 'chip' + (!S.category ? ' active' : ''), onclick: () => { S.category = null; S.query = ''; $('#q').value = ''; go('#/'); } }, t('all')),
      ...cats.map((c) => el('button', { class: 'chip' + (S.category === c.id ? ' active' : ''), onclick: () => { S.category = c.id; S.query = ''; $('#q').value = ''; go('#/'); } }, c.name)));
  }

  // Bannerlar o'zi almashib turadi (4,5 soniyada), barmoq bilan surish ham ishlaydi
  let bannerTimer = null;
  function bannerCarousel(list) {
    clearInterval(bannerTimer);
    const track = el('div', { class: 'banners' }, ...list.map((b, i) => el('div', {
      class: 'banner',
      onclick: () => { if (b.link_category) { S.category = b.link_category; go('#/'); } },
    }, el('img', { src: b.image_url, alt: b.title || '', loading: i ? 'lazy' : 'eager', decoding: 'async' }))));
    if (list.length < 2) return track;
    const dots = el('div', { class: 'bdots' }, ...list.map(() => el('i')));
    let idx = 0, pausedUntil = 0;
    const paint = () => [...dots.children].forEach((d, i) => d.classList.toggle('on', i === idx));
    track.addEventListener('scroll', () => {
      const w = track.clientWidth || 1;
      const i = Math.round(track.scrollLeft / (w + 10));
      if (i !== idx) { idx = Math.max(0, Math.min(list.length - 1, i)); paint(); }
    }, { passive: true });
    const pause = () => { pausedUntil = Date.now() + 6000; };
    track.addEventListener('touchstart', pause, { passive: true });
    track.addEventListener('pointerdown', pause);
    paint();
    bannerTimer = setInterval(() => {
      if (!track.isConnected) return clearInterval(bannerTimer);
      if (Date.now() < pausedUntil || document.hidden) return;
      idx = (idx + 1) % list.length;
      track.scrollTo({ left: idx * (track.clientWidth + 10), behavior: 'smooth' });
      paint();
    }, 4500);
    return el('div', { class: 'bwrap' }, track, dots);
  }

  route(/^\/$/, async () => {
    if (!S.query && !S.category && !S.firstProducts && (!S.homeAt || Date.now() - S.homeAt > 60_000)) {
      try { S.homeProducts = (await api('/products?limit=300')).products; } catch (_) { /* eski ro'yxat qoladi */ }
      S.homeAt = Date.now();
    }
    setTab('home'); backButton(false); $('#top').classList.remove('hidden'); renderChips();
    const cat = S.boot.categories.find((c) => c.id === S.category);
    const grid = el('div', { class: 'grid' });
    const parts = [];
    const stH = S.boot.store;
    if (stH.is_open === false) {
      parts.push(el('div', { class: 'closed-bar' }, el('b', {}, stH.orders_paused ? t('paused_t') : t('closed_t')),
        el('span', {}, stH.orders_paused ? t('paused_s') : t('closed_s', { open: stH.open_time, close: stH.close_time }))));
    }
    if (!S.query && S.boot.banners.length) parts.push(bannerCarousel(S.boot.banners));
    // Bosh sahifa: har bir turkum alohida bo'lim (supermarket uslubida)
    if (!S.query && !S.category && (S.firstProducts || S.homeProducts)) {
      const all = S.firstProducts || S.homeProducts; S.homeProducts = all; S.firstProducts = null;
      const byCat = new Map();
      for (const p of all) { const k = p.category_id || '_'; if (!byCat.has(k)) byCat.set(k, []); byCat.get(k).push(p); }
      const sections = [...S.boot.categories.map((c) => [c, byCat.get(c.id)]), [{ id: null, name: t('all_products') }, byCat.get('_')]]
        .filter(([, list]) => list && list.length)
        .map(([c, list]) => el('section', { class: 'sec' },
          el('div', { class: 'sec-h' },
            el('div', {}, el('h2', {}, c.name), c.subtitle ? el('p', {}, c.subtitle) : null),
            c.id ? el('button', { class: 'sec-all', onclick: () => { S.category = c.id; go('#/'); } }, t('see_all'), el('span', { html: ICON.chev })) : null),
          el('div', { class: 'hrow' }, ...list.slice(0, 12).map(productCard))));
      parts.push(...(sections.length ? sections : [el('div', { class: 'empty' }, el('h3', {}, t('nothing_found')))]));
      show(...parts);
      renderStoriesRow();
      return;
    }
    parts.push(el('div', { class: 'cat-head' },
      el('small', {}, S.query ? t('search_k') : t('category')),
      el('h2', {}, S.query ? `“${S.query}”` : (cat ? cat.name : t('all_products'))),
      cat && cat.subtitle ? el('p', {}, cat.subtitle) : null));
    parts.push(grid);
    show(...parts);
    renderStoriesRow();

    grid.append(el('div', { class: 'spinner', style: 'grid-column:1/-1' }));
    const qs = new URLSearchParams();
    if (S.category) qs.set('category', S.category);
    if (S.query) qs.set('q', S.query);
    const { products } = await api('/products?' + qs);
    grid.replaceChildren(...(products.length ? products.map(productCard)
      : [el('div', { class: 'empty', style: 'grid-column:1/-1' }, el('h3', {}, t('nothing_found')), el('p', {}, t('try_other')))]));
  });

  // Shtrix-kod bilan mahsulot qidirish
  async function scanFind() {
    const code = await window.GMScanner.scan({
      hint: t('sc_hint'), photo_btn: t('sc_photo'), manual_btn: t('sc_manual'), manual_prompt: t('sc_prompt'), close: t('close'),
      checking: t('sc_checking'), photo_none: t('sc_photo_none'), photo_err: t('sc_photo_none'), no_live: t('sc_no_live'), slow: t('sc_slow'), load_err: t('sc_photo_none'),
    });
    if (!code) return;
    try {
      const { product } = await api('/barcode/' + encodeURIComponent(code));
      S.products.set(product.id, product);
      if (product.unit === 'kg') openWeightSheet(product, () => render()); else openProduct(product);
    } catch (e) {
      toast(e.message === 'NOT_FOUND' ? t('sc_nf') : errText(e.message), true);
    }
  }
  $('#scanBtn').addEventListener('click', scanFind);

  let qTimer = null;
  $('#q').addEventListener('input', (e) => {
    clearTimeout(qTimer);
    qTimer = setTimeout(() => { S.query = e.target.value.trim().slice(0, 80); S.category = null; go('#/'); }, 350);
  });

  // ---------- Savat ----------
  async function cartProducts() {
    const ids = Object.keys(S.cart);
    if (!ids.length) return [];
    const { products } = await api('/products?ids=' + ids.join(','));
    const alive = new Set(products.map((p) => p.id));
    for (const id of ids) if (!alive.has(id)) delete S.cart[id];
    for (const p of products) { S.products.set(p.id, p); if (S.cart[p.id] > p.stock) S.cart[p.id] = r3(p.stock); if (p.unit !== 'kg') S.cart[p.id] = Math.floor(S.cart[p.id] || 0); if (!S.cart[p.id]) delete S.cart[p.id]; }
    saveCart();
    return products.filter((p) => S.cart[p.id]);
  }

  route(/^\/cart$/, async () => {
    setTab('cart'); backButton(false); $('#top').classList.add('hidden');
    show(el('div', { class: 'spinner' }));
    const items = await cartProducts();
    if (!items.length) {
      show(el('div', { class: 'page-title' }, t('cart')),
        el('div', { class: 'empty' }, el('div', { class: 'ico', html: ICON.cart }), el('h3', {}, t('cart_empty')), el('p', {}, t('cart_empty_sub')),
          el('button', { class: 'btn small', style: 'margin:auto', onclick: () => go('#/') }, t('see_products'))));
      return;
    }
    const draw = () => {
      const list = items.filter((p) => S.cart[p.id]);
      if (!list.length) return render();
      const sub = list.reduce((a, p) => a + lineSum(p, S.cart[p.id]), 0);
      const n = list.length;
      show(
        el('div', { class: 'page-title' }, t('cart_n', { n })),
        ...list.map((p) => el('div', { class: 'citem' },
          p.image_url ? el('img', { src: p.image_url, alt: '' }) : el('img', { alt: '' }),
          el('div', { class: 'info' },
            el('div', { class: 't' }, p.name),
            el('div', { class: 'u' }, t(p.unit === 'kg' ? 'per_kg' : 'per_unit', { p: fmt(p.price) })),
            el('div', { class: 'ctrl' },
              el('div', { class: 'stepper' },
                el('button', { onclick: () => { setQty(p, S.cart[p.id] - stepOf(p)); draw(); } }, '−'),
                p.unit === 'kg' ? el('button', { class: 'wlink', onclick: () => openWeightSheet(p, draw) }, qtyLabel(p, S.cart[p.id])) : el('span', {}, S.cart[p.id]),
                el('button', { onclick: () => { if (S.cart[p.id] + stepOf(p) > p.stock) toast(t('no_more'), true); setQty(p, S.cart[p.id] + stepOf(p)); draw(); } }, '+')),
              el('b', {}, fmt(lineSum(p, S.cart[p.id]))),
              el('button', { class: 'trash', html: ICON.trash, 'aria-label': t('removed'), onclick: () => { setQty(p, 0); toast(t('removed')); draw(); } }))))),
        el('div', { class: 'box' },
          el('h3', {}, t('summary')),
          el('div', { class: 'row' }, el('span', {}, t('items_n', { n })), el('span', { class: 'v' }, fmt(sub))),
          el('div', { class: 'row' }, el('span', {}, t('delivery')), el('span', { class: 'v' }, t('next_step'))),
          el('div', { class: 'row total' }, el('span', {}, t('total')), el('span', { class: 'v' }, fmt(sub))),
          el('button', { class: 'btn', style: 'margin-top:14px', onclick: () => go('#/checkout') }, t('checkout')),
          el('button', { class: 'btn ghost', onclick: () => go('#/') }, t('continue'))));
    };
    draw();
  });

  // Botdan kelgan (faqat koordinatali) manzillarni Yandex xaritasi orqali ko'cha/uyga aylantirish
  async function fixAddresses(addresses) {
    const st = S.boot.store;
    const todo = addresses.filter((a) => a.lat != null && /^📍/.test(a.address));
    if (!todo.length || !st.maps_key) return addresses;
    try {
      const ym = await loadYmaps(st.maps_key);
      for (const a of todo) {
        const res = await ym.geocode([a.lat, a.lng], { results: 1 });
        const g = res.geoObjects.get(0);
        if (!g) continue;
        const loc = (g.getLocalities && g.getLocalities()[0]) || '';
        const text = [...new Set([loc, g.properties.get('name')].filter(Boolean))].join(', ').slice(0, 250);
        if (!text) continue;
        a.address = text;
        try { await api('/addresses/' + a.id, { method: 'PUT', body: { name: a.name, phone: a.phone, address: text, note: a.note || null, lat: a.lat, lng: a.lng } }); } catch (_) { /* ignore */ }
      }
    } catch (_) { /* xarita yuklanmasa — koordinata qoladi */ }
    return addresses;
  }

  // ---------- Rasmiylashtirish ----------
  route(/^\/checkout$/, async () => {
    setTab('cart'); backButton(true); $('#top').classList.add('hidden');
    show(el('div', { class: 'spinner' }));
    const [items, { addresses }] = await Promise.all([cartProducts(), api('/addresses')]);
    await fixAddresses(addresses);
    if (!items.length) return go('#/cart');
    if (!addresses.length) { toast(t('need_address')); return go('#/address/new?next=checkout'); }

    const st = S.boot.store;
    let payment = st.payme_enabled ? 'payme' : 'cash';
    let address = addresses.find((a) => a.is_default) || addresses[0];
    let quote = null;
    let delivery = 'store';
    const comment = el('textarea', { rows: 2, maxlength: 500, placeholder: t('comment_ph') });
    const body = () => ({ items: items.map((p) => ({ product_id: p.id, qty: S.cart[p.id] })), address_id: address.id });

    async function refreshQuote() {
      quote = null; draw();
      try { quote = await api('/quote', { method: 'POST', body: body() }); } catch (e) { quote = { error: e.message }; }
      if (quote && quote.options) {
        const o = quote.options;
        if (!o[delivery] || !o[delivery].available) delivery = o.store.available ? 'store' : (o.yandex.available ? 'yandex' : delivery);
      }
      draw();
    }
    function opt(key, title, sub, ico, badge) {
      return el('button', { class: 'opt' + (payment === key ? ' active' : ''), onclick: () => { payment = key; draw(); } },
        el('div', { class: 'oi', html: ICON[ico] }),
        el('div', {}, el('b', {}, title, badge ? el('span', { class: 'badge' }, badge) : null), el('small', {}, sub)));
    }

    const submit = el('button', { class: 'btn' });
    submit.addEventListener('click', async () => {
      submit.disabled = true;
      try {
        const r = await api('/orders', { method: 'POST', body: { ...body(), payment, delivery, comment: comment.value.trim() || null } });
        S.cart = {}; saveCart();
        if (r.pay_url) {
          if (TG && TG.openLink) TG.openLink(r.pay_url); else location.href = r.pay_url;
        }
        toast(t('order_placed'));
        go('#/orders/' + r.order.id);
      } catch (e) { toast(errText(e.message), true); submit.disabled = false; }
    });

    function dopt(key) {
      const o = quote && quote.options ? quote.options[key] : null;
      const loading = !quote;
      const title = key === 'store' ? t('dl_store') : t('dl_yandex');
      let sub, right = null;
      if (loading) sub = t('dl_calc');
      else if (!o) sub = '—';
      else if (key === 'store') {
        if (o.available) { sub = t('dl_store_ok'); right = o.fee ? fmt(o.fee) : t('free'); }
        else if (o.need > 0) sub = t('dl_store_need', { min: fmt(o.min), need: fmt(o.need) });
        else sub = errText(o.error || 'DELIVERY_UNAVAILABLE');
      } else {
        if (o.available) { sub = [o.eta ? t('dl_eta', { m: o.eta }) : null, o.km ? `~${o.km} km` : null].filter(Boolean).join(' · ') || t('dl_yandex_sub'); right = fmt(o.fee); }
        else sub = t('dl_yandex_off');
      }
      const dis = !loading && (!o || !o.available);
      return el('button', { class: 'opt' + (delivery === key && !dis ? ' active' : '') + (dis ? ' dis' : ''), disabled: dis || loading,
        onclick: () => { delivery = key; store.set('delivery', key); draw(); } },
        el('div', { class: 'oi', html: key === 'store' ? ICON.store : ICON.taxi }),
        el('div', { style: 'flex:1;min-width:0' }, el('b', {}, title), el('small', {}, sub)),
        right ? el('div', { class: 'oprice' }, right) : null);
    }

    function draw() {
      const n = items.length;
      const opts = quote && quote.options;
      const cur = opts ? opts[delivery] : null;
      const hrs = quote && quote.hours;
      const closed = hrs && !hrs.is_open;
      const ok = !!(cur && cur.available) && !closed;
      const fee = cur && cur.available ? Number(cur.fee || 0) : 0;
      submit.textContent = payment === 'payme' ? t('pay_payme') : t('place_order');
      submit.disabled = !ok;
      show(
        closed ? el('div', { class: 'closed-bar' }, el('b', {}, hrs.paused ? t('paused_t') : t('closed_t')),
          el('span', {}, hrs.paused ? t('paused_s') : t('closed_s', { open: hrs.open, close: hrs.close }))) : null,
        el('div', { class: 'page-title' }, t('dl_title')),
        el('div', {}, dopt('store')),  // Yandex Go: kalitlar kelguncha yashirilgan
        delivery === 'yandex' && ok ? el('div', { class: 'note', style: 'margin:-2px 2px 10px' }, t('dl_taxi_note')) : null,
        el('div', { class: 'page-title', style: 'margin-top:6px' }, t('pay_type')),
        el('div', {},
          st.payme_enabled ? opt('payme', t('payme'), t('payme_sub'), 'card', t('recommended')) : null,
          st.cash_enabled ? opt('cash', t('cash'), t('cash_sub'), 'truck') : null),
        el('div', { class: 'box' },
          el('div', { style: 'display:flex;justify-content:space-between;align-items:flex-start;gap:10px;margin-bottom:12px' },
            el('h3', { style: 'margin:0' }, t('address')),
            el('button', { class: 'btn outline small', onclick: () => go('#/addresses?pick=1') }, t('change'))),
          el('div', { class: 'addr' }, el('div', { class: 'pin', html: ICON.pin }),
            el('div', {}, el('b', {}, address.name), address.phone, el('br'), address.address))),
        el('div', { class: 'box' }, el('h3', {}, t('comment')), el('label', { class: 'f' }, comment)),
        el('div', { class: 'box' },
          el('h3', { style: 'font-size:22px' }, t('your_order')),
          el('div', { class: 'row' }, el('span', {}, t('n_items', { n })), el('span', { class: 'v' }, quote && !quote.error ? fmt(quote.subtotal) : '…')),
          el('div', { class: 'row' }, el('span', {}, delivery === 'yandex' ? t('dl_yandex') : t('dl_store')),
            el('span', { class: 'v' }, cur && cur.available ? (fee ? fmt(fee) : t('free')) : '…')),
          quote && quote.error ? el('div', { class: 'note', style: 'color:var(--danger)' }, errText(quote.error)) : null,
          el('div', { class: 'row total' }, el('span', {}, t('total')), el('span', { class: 'v' }, cur && cur.available ? fmt(quote.subtotal + fee) : '…')),
          el('div', { style: 'margin-top:14px' }, submit),
          el('div', { class: 'note' }, t('consent'))));
    }

    const picked = store.get('pickedAddress', null);
    if (picked) { address = addresses.find((a) => a.id === picked) || address; store.set('pickedAddress', null); }
    draw();
    refreshQuote();
  });

  // ---------- Buyurtmalar ----------
  const statusText = (s) => t('st_' + s);

  route(/^\/orders$/, async () => {
    setTab('orders'); backButton(false); $('#top').classList.add('hidden');
    show(el('div', { class: 'spinner' }));
    const { orders } = await api('/orders');
    show(el('div', { class: 'page-title' }, t('my_orders')),
      orders.length ? el('div', { class: 'olist' }, ...orders.map((o) => el('a', { href: '#/orders/' + o.id },
        el('div', {}, el('b', {}, '#' + o.number), el('div', { style: 'font-size:12px;color:var(--muted);margin-top:4px' }, new Date(o.created_at).toLocaleString('ru-RU'))),
        el('div', { style: 'text-align:right' }, el('div', {}, el('b', {}, fmt(o.total))), el('span', { class: 'pill' + (o.status === 'cancelled' ? ' red' : '') }, statusText(o.status))))))
        : el('div', { class: 'empty' }, el('div', { class: 'ico', html: ICON.box }), el('h3', {}, t('no_orders')), el('button', { class: 'btn small', style: 'margin:auto', onclick: () => go('#/') }, t('shop'))));
  });

  route(/^\/orders\/([0-9a-f-]{36})$/, async (id) => {
    setTab('orders'); backButton(true); $('#top').classList.add('hidden');
    show(el('div', { class: 'spinner' }));
    const { order: o, pay_url } = await api('/orders/' + id);
    const stepIdx = { awaiting_payment: 0, new: 1, in_progress: 2, delivering: 2, done: 3 }[o.status] || 0;
    const actions = el('div');
    if (pay_url) {
      actions.append(el('button', { class: 'btn', style: 'margin-bottom:8px', onclick: () => (TG && TG.openLink ? TG.openLink(pay_url) : (location.href = pay_url)) }, t('pay_payme')));
    }
    if (o.payment_status === 'unpaid' && ['awaiting_payment', 'new'].includes(o.status)) {
      actions.append(el('button', {
        class: 'btn ghost', style: 'color:var(--danger)',
        onclick: () => confirmDo(t('cancel_q'), async () => {
          try { await api(`/orders/${id}/cancel`, { method: 'POST' }); toast(t('cancelled_ok')); render(); } catch (e) { toast(errText(e.message), true); }
        }),
      }, t('cancel_order')));
    }
    show(
      el('button', { class: 'btn ghost', style: 'justify-content:flex-start;padding:0', onclick: () => go('#/orders') }, t('back_orders')),
      el('div', { class: 'box' },
        el('div', { style: 'display:flex;justify-content:space-between;align-items:flex-start' },
          el('div', {}, el('div', { class: 'kicker', style: 'margin:0 0 6px' }, t('order')), el('div', { style: 'font-size:24px;font-weight:800' }, '#' + o.number),
            el('div', { style: 'color:var(--muted);margin-top:4px' }, new Date(o.created_at).toLocaleString('ru-RU'))),
          el('span', { class: 'pill' + (o.status === 'cancelled' ? ' red' : '') }, statusText(o.status))),
        o.status !== 'cancelled' ? el('div', { class: 'steps' },
          ...[[t('step_pay'), 0], [t('step_new'), 1], [t('step_work'), 2], [t('step_done'), 3]].map(([tx, i]) => el('div', { class: 'step' + (i <= stepIdx ? ' on' : '') }, el('i', {}, i + 1), tx))) : null),
      actions,
      el('div', { class: 'box' }, el('h3', {}, t('products')),
        ...o.items.map((it) => el('div', { class: 'row' }, el('span', {}, `${it.title} — ${qtyLabel(it, Number(it.qty))}`), el('span', { class: 'v' }, fmt(lineSum(it, Number(it.qty)))))),
        el('div', { class: 'row' }, el('span', {}, o.delivery_method === 'yandex' ? t('dl_yandex') : t('dl_store')), el('span', { class: 'v' }, o.delivery_fee ? fmt(o.delivery_fee) : t('free'))),
        el('div', { class: 'row total' }, el('span', {}, t('total')), el('span', { class: 'v' }, fmt(o.total))),
        el('div', { class: 'row' }, el('span', {}, t('payment')), el('span', { class: 'v' }, (o.payment_method === 'payme' ? 'Payme' : t('cash_short')) + ' · ' + t('ps_' + o.payment_status)))),
      el('div', { class: 'box' }, el('h3', {}, t('address')),
        el('div', { class: 'addr' }, el('div', { class: 'pin', html: ICON.pin }), el('div', {}, el('b', {}, o.address.name), o.address.phone, el('br'), o.address.address))),
      el('button', { class: 'btn outline', onclick: () => (TG && TG.openLink ? TG.openLink(o.receipt_url) : window.open(o.receipt_url)) }, icon('box'), t('open_receipt')));
  });

  // ---------- Saralanganlar ----------
  route(/^\/wishlist$/, async () => {
    setTab('wishlist'); backButton(false); $('#top').classList.add('hidden');
    show(el('div', { class: 'spinner' }));
    const { products } = await api('/wishlist');
    S.wish = new Set(products.map((p) => p.id));
    show(
      el('div', { class: 'kicker' }, t('wishlist_k')),
      el('div', { class: 'page-title' }, t('wishlist')),
      products.length ? el('div', { class: 'grid' }, ...products.map(productCard))
        : el('div', { class: 'empty' }, el('div', { class: 'ico', html: ICON.heartO }), el('h3', {}, t('wish_empty')),
          el('p', {}, t('wish_empty_sub')),
          el('button', { class: 'btn small', style: 'margin:auto', onclick: () => go('#/') }, t('see_products'))));
  });

  // ---------- Profil ----------
  function avatarNode(u, size = 84) {
    const box = el('div', { class: 'avatar', style: `width:${size}px;height:${size}px` });
    if (u.avatar_url) {
      const img = el('img', { src: u.avatar_url, alt: '', style: 'width:100%;height:100%;object-fit:cover;border-radius:50%' });
      img.addEventListener('error', () => { box.replaceChildren((u.first_name || '?').slice(0, 1).toUpperCase()); });
      box.append(img);
    } else box.append((u.first_name || '?').slice(0, 1).toUpperCase());
    return box;
  }

  function pickAvatar() {
    const file = el('input', { type: 'file', accept: 'image/jpeg,image/png,image/webp', style: 'display:none' });
    file.addEventListener('change', async () => {
      const f = file.files[0];
      file.remove();
      if (!f) return;
      if (f.size > 8 * 1024 * 1024) return toast(t('e_FILE_TOO_LARGE'), true);
      toast(t('uploading'));
      try {
        const fd = new FormData(); fd.append('file', f);
        const { user } = await api('/me/avatar', { method: 'POST', body: fd });
        S.boot.user = user; toast(t('photo_uploaded')); render();
      } catch (e) { toast(errText(e.message), true); }
    });
    document.body.append(file);
    file.click();
  }

  function langSheet() {
    const bg = el('div', { class: 'sheet-bg', onclick: (e) => { if (e.target === bg) bg.remove(); } });
    const choose = async (l) => {
      bg.remove();
      if (l === LANG) return;
      LANG = l;
      try { localStorage.setItem('gm.lang', l); } catch (_) {}
      applyStaticTexts();
      render();
      try { const { user } = await api('/me', { method: 'PUT', body: { lang: l } }); S.boot.user = user; } catch (_) { /* ignore */ }
    };
    const item = (l, label) => el('button', { class: 'opt' + (LANG === l ? ' active' : ''), onclick: () => choose(l) },
      el('div', { class: 'oi', html: ICON.globe }), el('div', {}, el('b', {}, label)));
    bg.append(el('div', { class: 'sheet', style: 'padding:20px 16px calc(20px + var(--safe-b))' },
      el('h2', { style: 'margin:0 0 14px' }, t('language')), item('uz', "🇺🇿  O'zbekcha"), item('ru', '🇷🇺  Русский')));
    document.body.append(bg);
  }

  function menuItem(ico, label, onclick, extra, danger) {
    return el('button', { class: 'mi' + (danger ? ' danger' : ''), onclick },
      el('span', { class: 'mi-ico', html: ICON[ico] }),
      el('span', { class: 'mi-t' }, label),
      extra ? el('span', { class: 'mi-x' }, extra) : null,
      danger ? null : el('span', { class: 'mi-c', html: ICON.chev }));
  }

  route(/^\/profile$/, async () => {
    setTab('profile'); backButton(false); $('#top').classList.add('hidden');
    const u = S.boot.user;
    const st = S.boot.store;
    const support = el('div', { class: 'hidden support' },
      el('div', { style: 'font-weight:700;margin-bottom:10px' }, st.support_phone),
      el('a', { class: 'btn', href: 'tel:' + st.support_phone, style: 'text-decoration:none' }, icon('phone'), t('call')));
    show(
      el('div', { class: 'kicker' }, st.name),
      el('div', { class: 'page-title' }, t('my_profile')),
      el('div', { class: 'box', style: 'text-align:center;padding-top:22px' },
        el('div', { class: 'av-wrap' }, avatarNode(u), el('button', { class: 'av-cam', html: ICON.camera, 'aria-label': t('change_photo'), onclick: pickAvatar })),
        el('div', { style: 'font-size:19px;font-weight:800' }, [u.first_name, u.last_name].filter(Boolean).join(' ')),
        el('div', { style: 'color:var(--muted);margin-top:4px' }, u.username ? '@' + u.username : (u.phone || ''))),
      el('div', { class: 'box menu2' },
        menuItem('user', t('profile_info'), () => go('#/profile/info')),
        menuItem('box', t('my_orders'), () => go('#/orders')),
        menuItem('pin', t('addresses'), () => go('#/addresses')),
        menuItem('globe', t('language'), langSheet, LANG === 'ru' ? 'Русский' : "O'zbekcha"),
        window.GMSnow && window.GMSnow.season ? menuItem('snow', t('snow_fx'), () => { window.GMSnow.set(!window.GMSnow.enabled()); render(); }, window.GMSnow.enabled() ? t('on') : t('off')) : null,
        menuItem('phone', t('support'), () => support.classList.toggle('hidden')),
        support),
      el('div', { class: 'box menu2' },
        menuItem('logout', t('logout'), () => confirmDo(t('logout_q'), () => { if (TG && TG.close) TG.close(); else window.close(); }), null, true)));
  });

  route(/^\/profile\/info$/, async () => {
    setTab('profile'); backButton(true); $('#top').classList.add('hidden');
    const u = S.boot.user;
    const phone = el('input', { type: 'tel', maxlength: 16, value: u.phone || '+998', placeholder: '+998901234567' });
    const save = el('button', { class: 'btn' }, t('save'));
    save.addEventListener('click', async () => {
      const ph = phone.value.replace(/[\s()-]/g, '');
      if (!/^\+?\d{9,15}$/.test(ph)) return toast(t('bad_phone'), true);
      save.disabled = true;
      try { const { user } = await api('/me', { method: 'PUT', body: { phone: ph } }); S.boot.user = user; toast(t('saved')); } catch (e) { toast(errText(e.message), true); }
      save.disabled = false;
    });
    const row = (k, v) => el('div', { class: 'row' }, el('span', {}, k), el('span', { class: 'v' }, v || '—'));
    show(
      el('div', { class: 'page-title' }, t('profile_info')),
      el('div', { class: 'box', style: 'text-align:center' },
        el('div', { class: 'av-wrap' }, avatarNode(u, 96), el('button', { class: 'av-cam', html: ICON.camera, onclick: pickAvatar })),
        el('div', { style: 'display:flex;gap:8px;justify-content:center;margin-top:6px' },
          el('button', { class: 'btn outline small', onclick: pickAvatar }, t('change_photo')),
          u.has_custom_avatar ? el('button', {
            class: 'btn outline small', style: 'color:var(--danger)',
            onclick: async () => { try { const { user } = await api('/me/avatar', { method: 'DELETE' }); S.boot.user = user; toast(t('photo_deleted')); render(); } catch (e) { toast(errText(e.message), true); } },
          }, t('delete_photo')) : null),
        el('div', { class: 'note' }, t('photo_hint'))),
      el('div', { class: 'box' },
        row(t('name'), [u.first_name, u.last_name].filter(Boolean).join(' ')),
        row(t('username'), u.username ? '@' + u.username : ''),
        row(t('tg_id'), String(u.id)),
        el('div', { class: 'note', style: 'margin:4px 0 14px' }, t('name_hint')),
        el('label', { class: 'f' }, el('span', {}, t('phone')), phone),
        save));
  });

  // ---------- Manzillar ----------
  route(/^\/addresses(\?pick=1)?$/, async (pick) => {
    setTab('profile'); backButton(true); $('#top').classList.add('hidden');
    show(el('div', { class: 'spinner' }));
    const { addresses } = await api('/addresses');
    await fixAddresses(addresses);
    const pickIt = async (a) => { await api(`/addresses/${a.id}/default`, { method: 'POST' }); store.set('pickedAddress', a.id); go('#/checkout'); };
    show(
      el('div', { style: 'display:flex;justify-content:space-between;align-items:center' },
        el('div', { class: 'page-title' }, t('my_addresses')),
        el('button', { class: 'btn small', onclick: () => go('#/address/new' + (pick ? '?next=checkout' : '')) }, t('add'))),
      ...(addresses.length ? addresses.map((a) => el('div', { class: 'box', style: a.is_default ? 'border-color:var(--brand)' : '' },
        el('div', { style: 'display:flex;justify-content:space-between;gap:10px' },
          el('div', { onclick: () => { if (pick) pickIt(a); } },
            el('b', {}, a.name, ' ', a.is_default ? el('span', { class: 'badge' }, t('default')) : null),
            el('div', { style: 'color:var(--muted);font-size:14px;line-height:1.6;margin-top:4px' }, a.phone, el('br'), a.address)),
          el('div', { style: 'display:flex;gap:6px;align-items:flex-start' },
            pick ? el('button', { class: 'btn small', onclick: () => pickIt(a) }, t('choose')) : null,
            el('button', { class: 'trash', html: ICON.trash, onclick: async () => { await api('/addresses/' + a.id, { method: 'DELETE' }); render(); } })))))
        : [el('div', { class: 'empty' }, el('div', { class: 'ico', html: ICON.pin }), el('h3', {}, t('no_address')), el('p', {}, t('no_address_sub')))]));
  });

  route(/^\/address\/new(\?next=checkout)?$/, async (next) => {
    setTab('profile'); backButton(true); $('#top').classList.add('hidden');
    const u = S.boot.user;
    let lat = null, lng = null;
    const f = {
      name: el('input', { maxlength: 80, value: [u.first_name, u.last_name].filter(Boolean).join(' ') }),
      phone: el('input', { type: 'tel', maxlength: 16, placeholder: '+998901234567', value: u.phone || '+998' }),
      address: el('textarea', { rows: 3, maxlength: 300, placeholder: t('addr_ph') }),
      note: el('input', { maxlength: 300, placeholder: t('landmark_ph') }),
    };
    const apt = el('input', { maxlength: 10, inputmode: 'numeric' });
    const houseIn = el('input', { maxlength: 12, placeholder: '76' });
    houseIn.addEventListener('input', () => houseIn.classList.remove('need'));
    const entrance = el('input', { maxlength: 5, inputmode: 'numeric' });
    const floor = el('input', { maxlength: 5, inputmode: 'numeric' });
    const geoInfo = el('div', { class: 'note' });
    const geoBtn = el('button', { class: 'btn outline', type: 'button' }, icon('pin'), t('locate'));

    // ---- Yandex xarita: belgini uy ustiga qo'yish va manzilni avtomatik aniqlash ----
    const st = S.boot.store;
    let ymap = null;
    const mapBox = el('div', { class: 'mapbox' }, el('div', { class: 'map', id: 'ymap' }), el('div', { class: 'map-pin', html: ICON.pin }));
    const mapSearch = el('input', { type: 'search', placeholder: t('map_search'), enterkeyhint: 'search' });
    const mapNote = el('div', { class: 'note' }, t('map_hint'));
    let geoSeq = 0;
    // zaxira: OpenStreetMap (Nominatim) — so'rov mijoz telefonidan ketadi, kalit kerak emas
    async function osmReverse(la, lo) {
      try {
        const r = await fetch(`https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${la.toFixed(6)}&lon=${lo.toFixed(6)}&zoom=18&addressdetails=1&accept-language=${LANG === 'ru' ? 'ru,uz' : 'uz,ru'}`, { signal: AbortSignal.timeout(7000) });
        if (!r.ok) return null;
        const j = await r.json();
        const a = j.address || {};
        const city = a.city || a.town || a.village || a.county || a.state;
        const area = a.suburb || a.neighbourhood || a.quarter || a.residential;
        const street = a.road || a.pedestrian || a.street;
        const house = a.house_number;
        const parts = [city, area, street && house ? `${street}, ${house}` : (street || (house ? `${house}-uy` : null))].filter(Boolean);
        // do'kon, kafe, dorixona va h.k. bo'lsa — uning nomi ham
        const place = j.name && ['shop', 'amenity', 'office', 'tourism', 'leisure', 'craft', 'healthcare'].includes(j.category) ? j.name : null;
        const text = [place, ...new Set(parts)].filter(Boolean).join(', ');
        return text ? { text, place, city, street: street || null, house: house || null } : null;
      } catch (_) { return null; }
    }
    async function serverReverse(la, lo) {
      try {
        return await api(`/geocode?lat=${la.toFixed(6)}&lng=${lo.toFixed(6)}`);
      } catch (_) { return null; }
    }
    // Yandex javobidan shahar, ko'cha va uy raqamini ajratib olish
    function yParts(g) {
      const md = (g.properties.get('metaDataProperty') || {}).GeocoderMetaData || {};
      const comps = (md.Address && md.Address.Components) || [];
      const pick = (k) => { const c = comps.filter((x) => x.kind === k); return c.length ? c[c.length - 1].name : null; };
      return {
        kind: md.kind || null,
        city: pick('locality') || pick('area') || pick('province'),
        street: pick('street') || pick('district'),
        house: pick('house'),
        name: g.properties.get('name') || '',
      };
    }
    // Yandex: atrofdagi obyektlardan uy raqami borini, eng yaqinini tanlaydi
    async function yandexAddr(coords, radius) {
      if (!window.ymaps || !window.ymaps.geocode) return null;
      const dist = (c) => window.ymaps.coordSystem.geo.getDistance(coords, c);
      const all = [];
      const add = (res) => { if (!res) return; res.geoObjects.each((g) => all.push({ g, p: yParts(g), c: g.geometry.getCoordinates() })); };
      let err = null;
      const [h, any] = await Promise.all([
        window.ymaps.geocode(coords, { kind: 'house', results: 5 }).catch((e) => { err = e; return null; }),
        window.ymaps.geocode(coords, { results: 5 }).catch((e) => { err = e; return null; }),
      ]);
      if (err && !h && !any) return { none: true, err: String((err && (err.message || err.statusText || err.status)) || err).slice(0, 80) };
      add(h); add(any);
      if (!all.length) return { none: true };
      all.forEach((x) => { x.d = dist(x.c); });
      const houses = all.filter((x) => x.p.house).sort((a, b) => a.d - b.d);
      const best = houses.find((x) => radius == null || x.d <= radius);
      const top = best || all.sort((a, b) => a.d - b.d)[0];
      return { ...top.p, coords: top.c, d: top.d, hasHouse: !!best, n: all.length, nh: houses.length };
    }
    async function reverse(coords, opts = {}) {
      lat = coords[0]; lng = coords[1];
      const my = ++geoSeq;
      mapNote.textContent = t('finding');
      const osmP = osmReverse(coords[0], coords[1]); // parallel
      let y = null;
      try { y = await yandexAddr(coords, opts.snap || 60); } catch (_) { y = null; }
      let osm = await osmP;
      // Yandex brauzerda uy bermasa — serverdagi Yandex HTTP Geokoder (YANDEX_GEOCODER_KEY)
      let srv = null;
      if (!(y && y.hasHouse)) {
        const r = await serverReverse(coords[0], coords[1]);
        srv = r && r.parts;
        if (srv) y = { city: srv.city, street: srv.street, house: srv.house, hasHouse: !!srv.house, name: '' };
      }
      if (my !== geoSeq && !opts.snap) return;
      // belgini uy ustiga yopishtirish (faqat "aniqlash" tugmasida)
      if (opts.snap && y && y.hasHouse && y.d <= opts.snap) {
        lat = y.coords[0]; lng = y.coords[1];
        if (ymap) { ymap.setCenter(y.coords, 18, { duration: 250 }); geoSeq++; }
      }
      const city = (y && y.city) || (osm && osm.city) || '';
      let street = (y && y.street) || (osm && osm.street) || '';
      let house = (y && y.hasHouse && y.house) || (osm && osm.house) || '';
      if (!street && y && !y.none && y.name && y.name !== city) street = y.name.replace(/,\s*[\w\/-]+$/, '');
      const place = osm && osm.place;
      const text = [place, city, street].filter(Boolean).filter((v, i, a) => a.indexOf(v) === i).join(', ');
      if (text) f.address.value = text.slice(0, 240);
      houseIn.value = house || '';
      houseIn.classList.toggle('need', !house);
      mapNote.textContent = house ? t('map_hint') : t('house_missing');
      // tashxis uchun (koordinatasiz): Yandex nima qaytardi
      if (opts.snap) {
        try { fetch('/api/client-log', { method: 'POST', headers: { Authorization: 'tma ' + initData, 'Content-Type': 'application/json' }, body: JSON.stringify({ kind: 'geo', msg: `y:${y ? (y.none ? 'none ' + (y.err || '') : `${y.n || 0}obj/${y.nh || 0}house kind=${y.kind} street=${!!y.street}`) : 'err'} srv:${srv ? 'ok' : 'no'} osm:${osm ? `street=${!!osm.street} house=${!!osm.house}` : 'none'} house=${!!house}` }) }); } catch (_) {}
      }
      return [text, house].filter(Boolean).join(', ');
    }
    function panTo(la, lo, opts) {
      if (ymap) ymap.setCenter([la, lo], 18, { duration: 300 });
      return reverse([la, lo], opts);
    }
    if (st.maps_key) {
      loadYmaps(st.maps_key).then((ym) => {
        const center = st.store_lat != null ? [st.store_lat, st.store_lng] : [41.311081, 69.240562];
        ymap = new ym.Map(mapBox.firstChild, { center, zoom: 15, controls: ['zoomControl'] }, { suppressMapOpenBlock: true, yandexMapDisablePoiInteractivity: true });
        let mvT = null;
        ymap.events.add('actionend', () => { clearTimeout(mvT); mvT = setTimeout(() => reverse(ymap.getCenter()), 700); });
        reverse(center);
      }).catch((err) => {
        mapSearch.parentNode && mapSearch.parentNode.remove(); mapNote.remove();
        mapBox.replaceWith(el('div', { class: 'note', style: 'color:var(--danger)' }, t('map_fail'), el('br'), el('small', {}, 'Yandex: ' + String(err && err.message || err).slice(0, 160))));
        try { fetch('/api/client-log', { method: 'POST', headers: { Authorization: 'tma ' + initData, 'Content-Type': 'application/json' }, body: JSON.stringify({ kind: 'map', msg: String(err && err.message || err).slice(0, 300) }) }); } catch (_) {}
      });
      mapSearch.addEventListener('keydown', async (e) => {
        if (e.key !== 'Enter' || !window.ymaps || !mapSearch.value.trim()) return;
        e.preventDefault();
        try {
          // qidiruv O'zbekiston hududi bilan cheklangan
          const res = await window.ymaps.geocode(mapSearch.value.trim().slice(0, 120), { results: 1, boundedBy: [[37.1, 55.9], [45.6, 73.2]], strictBounds: true });
          const g = res.geoObjects.get(0);
          if (g) { const c = g.geometry.getCoordinates(); panTo(c[0], c[1]); mapSearch.blur(); } else toast(t('nothing_found'), true);
        } catch (_) { toast(t('map_fail'), true); }
      });
    }

    // Aniq joylashuv: GPS bir necha soniya tinglanadi, eng aniq o'lchov olinadi
    function bestFix(maxMs = 9000, goodM = 15) {
      return new Promise((resolve) => {
        let best = null, done = false, id = null;
        const finish = () => { if (done) return; done = true; if (id != null) navigator.geolocation.clearWatch(id); resolve(best); };
        const on = (p) => {
          const c = { lat: p.coords.latitude, lng: p.coords.longitude, acc: p.coords.accuracy || 9999 };
          if (!best || c.acc < best.acc) { best = c; geoInfo.textContent = `${t('finding')} ±${Math.round(c.acc)} m`; }
          if (c.acc <= goodM) finish();
        };
        try {
          id = navigator.geolocation.watchPosition(on, () => finish(), { enableHighAccuracy: true, maximumAge: 0, timeout: maxMs });
        } catch (_) { finish(); }
        setTimeout(finish, maxMs);
      });
    }
    function tgFix() {
      return new Promise((resolve) => {
        const lm = TG && TG.LocationManager;
        if (!lm || typeof lm.init !== 'function') return resolve(null);
        lm.init(() => {
          if (!lm.isLocationAvailable) return resolve(null);
          lm.getLocation((loc) => resolve(loc ? { lat: loc.latitude, lng: loc.longitude, acc: loc.horizontal_accuracy || 50 } : null));
        });
      });
    }
    geoBtn.addEventListener('click', async () => {
      geoBtn.disabled = true;
      geoInfo.textContent = t('finding');
      let fix = navigator.geolocation ? await bestFix() : null;
      if (!fix || fix.acc > 80) { const tf = await tgFix(); if (tf && (!fix || tf.acc < fix.acc)) fix = tf; }
      geoBtn.disabled = false;
      if (!fix) { geoInfo.textContent = t('locate_fail'); return; }
      // aniqlik doirasidagi eng yaqin uyga yopishtiriladi (eng ko'pi 60 m)
      const snap = Math.min(60, Math.max(25, fix.acc));
      const text = await panTo(fix.lat, fix.lng, { snap });
      const accTxt = `±${Math.round(fix.acc)} m`;
      geoInfo.textContent = text ? `${t('located')} (${accTxt}): ${text}` : `${t('located')} (${accTxt}). ${t('addr_manual')}`;
      if (fix.acc > 60) geoInfo.textContent += ' ' + t('move_pin');
    });
    const save = el('button', { class: 'btn' }, t('save'));
    save.addEventListener('click', async () => {
      const phone = f.phone.value.replace(/[\s()-]/g, '');
      if (!/^\+?\d{9,15}$/.test(phone)) return toast(t('bad_phone'), true);
      if (f.address.value.trim().length < 3) return toast(t('enter_address'), true);
      save.disabled = true;
      try {
        const extra = [
          apt.value.trim() && `${t('apt_s')} ${apt.value.trim()}`,
          entrance.value.trim() && `${entrance.value.trim()}-${t('entrance_s')}`,
          floor.value.trim() && `${floor.value.trim()}-${t('floor_s')}`,
        ].filter(Boolean).join(', ');
        const hv = houseIn.value.trim();
        const fullAddress = [f.address.value.trim(), hv || null, extra].filter(Boolean).join(', ').slice(0, 300);
        const { address } = await api('/addresses', { method: 'POST', body: { name: f.name.value.trim() || t('me'), phone, address: fullAddress, note: f.note.value.trim() || null, lat, lng } });
        S.boot.user.phone = phone;
        toast(t('address_saved'));
        if (next) { store.set('pickedAddress', address.id); go('#/checkout'); } else go('#/addresses');
      } catch (e) { toast(errText(e.message), true); save.disabled = false; }
    });
    show(el('div', { class: 'page-title' }, t('new_address')),
      st.maps_key ? el('div', { class: 'box' },
        el('h3', {}, t('pick_on_map')),
        el('label', { class: 'f', style: 'margin-bottom:10px' }, mapSearch),
        mapBox, mapNote, el('div', { style: 'margin-top:10px' }, geoBtn), geoInfo) : null,
      el('div', { class: 'box' },
        el('label', { class: 'f' }, el('span', {}, t('address')), f.address),
        el('div', { class: 'four' },
          el('label', { class: 'f' }, el('span', {}, t('house')), houseIn),
          el('label', { class: 'f' }, el('span', {}, t('apt')), apt),
          el('label', { class: 'f' }, el('span', {}, t('entrance')), entrance),
          el('label', { class: 'f' }, el('span', {}, t('floor')), floor)),
        el('label', { class: 'f' }, el('span', {}, t('landmark')), f.note),
        st.maps_key ? null : geoBtn, st.maps_key ? null : geoInfo),
      el('div', { class: 'box' },
        el('label', { class: 'f' }, el('span', {}, t('receiver')), f.name),
        el('label', { class: 'f' }, el('span', {}, t('phone')), f.phone),
        el('div', { class: 'note' }, t('new_default'))),
      save);
  });

  // brauzer xavfsizlik qoidasi biror narsani to'ssa — sababini logga yuboramiz (xaritani sozlash uchun)
  const cspSeen = new Set();
  document.addEventListener('securitypolicyviolation', (e) => {
    const key = `${e.violatedDirective} ${String(e.blockedURI).slice(0, 80)}`;
    if (cspSeen.has(key) || cspSeen.size > 10) return;
    cspSeen.add(key);
    try { fetch('/api/client-log', { method: 'POST', headers: { Authorization: 'tma ' + initData, 'Content-Type': 'application/json' }, body: JSON.stringify({ kind: 'csp', msg: key }) }); } catch (_) {}
  });

  // Yandex Maps 2.1 ni faqat kerak bo'lganda yuklaymiz
  let ymapsPromise = null;
  function loadYmaps(key) {
    if (window.ymaps && window.ymaps.Map) return Promise.resolve(window.ymaps);
    if (ymapsPromise) return ymapsPromise;
    ymapsPromise = new Promise((resolve, reject) => {
      const s = document.createElement('script');
      s.src = `https://api-maps.yandex.ru/2.1/?apikey=${encodeURIComponent(key)}&lang=${LANG === 'ru' ? 'ru_RU' : 'uz_UZ'}&csp=true`;
      s.onload = () => {
        if (!window.ymaps) { ymapsPromise = null; return reject(new Error('ymaps yuklanmadi')); }
        window.ymaps.ready(() => resolve(window.ymaps), (err) => { ymapsPromise = null; reject(new Error((err && (err.message || err)) + '')); });
      };
      s.onerror = () => { ymapsPromise = null; reject(new Error("api-maps.yandex.ru ga ulanib bo'lmadi")); };
      document.head.append(s);
      setTimeout(() => reject(new Error('Xarita 15 soniyada yuklanmadi (ymaps=' + (window.ymaps ? 'bor' : "yo'q") + ')')), 15000);
    });
    return ymapsPromise;
  }

  // ---------- Ishga tushirish ----------
  async function boot() {
    applyStaticTexts();
    if (TG) {
      TG.ready(); TG.expand();
      try { TG.setHeaderColor('#f6f7f6'); TG.setBackgroundColor('#f6f7f6'); } catch (_) {}
      try { if (TG.disableVerticalSwipes) TG.disableVerticalSwipes(); } catch (_) {}
    }
    if (!initData) {
      $('#top').classList.add('hidden'); $('#tabs').classList.add('hidden');
      show(el('div', { class: 'gate' }, el('div', {}, el('h2', {}, 'GREEN MARKET'), el('p', {}, t('open_in_tg')))));
      return;
    }
    try {
      S.boot = await api('/bootstrap');
    } catch (e) {
      show(el('div', { class: 'gate' }, el('div', {}, el('h3', {}, t('conn_fail')), el('p', {}, errText(e.message)),
        el('button', { class: 'btn small', style: 'margin:auto', onclick: () => location.reload() }, t('retry')))));
      return;
    }
    // server saqlagan til ustun (boshqa qurilmada tanlangan bo'lsa ham)
    let saved = null;
    try { saved = localStorage.getItem('gm.lang'); } catch (_) {}
    if (S.boot.user.lang && (!saved || saved !== S.boot.user.lang)) {
      LANG = S.boot.user.lang;
      try { localStorage.setItem('gm.lang', LANG); } catch (_) {}
      applyStaticTexts();
    }
    document.title = S.boot.store.name;
    S.wish = new Set(S.boot.wishlist);
    S.firstProducts = S.boot.products || null; S.homeAt = Date.now();
    saveCart();
    render();
  }
  boot();
})();
