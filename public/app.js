'use strict';
(() => {
  const TG = window.Telegram && window.Telegram.WebApp;
  const initData = TG ? TG.initData : '';
  const $ = (s, r = document) => r.querySelector(s);
  const view = $('#view');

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
  const fmt = (n) => Number(n || 0).toLocaleString('ru-RU').replace(/,/g, ' ') + " so'm";
  const ICON = {
    plus: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><path d="M12 5v14M5 12h14"/></svg>',
    heart: '<svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor"><path d="M12 21s-8-5.2-8-11a4.5 4.5 0 0 1 8-2.8A4.5 4.5 0 0 1 20 10c0 5.8-8 11-8 11z"/></svg>',
    heartO: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 21s-8-5.2-8-11a4.5 4.5 0 0 1 8-2.8A4.5 4.5 0 0 1 20 10c0 5.8-8 11-8 11z"/></svg>',
    trash: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/></svg>',
    card: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="5" width="18" height="14" rx="2"/><path d="M3 10h18"/></svg>',
    truck: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M3 7h11v9H3zM14 10h4l3 3v3h-7"/><circle cx="7" cy="17.5" r="1.5"/><circle cx="17" cy="17.5" r="1.5"/></svg>',
    pin: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 21s7-6.2 7-11a7 7 0 1 0-14 0c0 4.8 7 11 7 11z"/><circle cx="12" cy="10" r="2.5"/></svg>',
    x: '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M6 6l12 12M18 6 6 18"/></svg>',
    cart: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="9" cy="20" r="1.5"/><circle cx="18" cy="20" r="1.5"/><path d="M2 3h3l2.7 12.2a1 1 0 0 0 1 .8h9.6a1 1 0 0 0 1-.8L21 7H6"/></svg>',
    check: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#0f7a3d" stroke-width="2.5"><circle cx="12" cy="12" r="9"/><path d="m8 12 3 3 5-6"/></svg>',
  };
  const icon = (name) => el('span', { html: ICON[name], style: 'display:grid;place-items:center' });

  function toast(text, isErr) {
    document.querySelectorAll('.toast').forEach((t) => t.remove());
    const t = el('div', { class: 'toast' + (isErr ? ' err' : '') }, isErr ? null : icon('check'), text);
    document.body.append(t);
    setTimeout(() => t.remove(), 2200);
    try { TG && TG.HapticFeedback && TG.HapticFeedback.notificationOccurred(isErr ? 'error' : 'success'); } catch (_) {}
  }

  const ERR = {
    OUT_OF_STOCK: 'Omborda yetarli emas', PRODUCT_NOT_FOUND: 'Mahsulot topilmadi', MIN_ORDER: 'Minimal buyurtma summasiga yetmadi',
    OUT_OF_ZONE: 'Manzil yetkazib berish hududidan tashqarida', ADDRESS_NOT_FOUND: 'Manzilni tanlang', TOO_MANY_PENDING: "Avval to'lanmagan buyurtmalarni yakunlang",
    VALIDATION: "Ma'lumotlar noto'g'ri kiritilgan", UNAUTHORIZED: 'Sessiya tugadi, ilovani qayta oching', CANNOT_CANCEL: "Bu buyurtmani bekor qilib bo'lmaydi",
    PAYMENT_IN_PROGRESS: "To'lov jarayonda", TOO_MANY_ADDRESSES: "Ko'pi bilan 10 ta manzil", PAYMENT_DISABLED: "Bu to'lov usuli vaqtincha o'chirilgan",
  };
  const errText = (code) => {
    const [k, extra] = String(code || '').split(':');
    if (k === 'OUT_OF_STOCK' && extra) return `${ERR.OUT_OF_STOCK}: ${extra}`;
    if (k === 'MIN_ORDER' && extra) return `${ERR.MIN_ORDER} (${fmt(extra)})`;
    return ERR[k] || "Xatolik yuz berdi, qayta urinib ko'ring";
  };

  async function api(path, opts = {}) {
    const res = await fetch('/api' + path, {
      method: opts.method || 'GET',
      headers: { Authorization: 'tma ' + initData, ...(opts.body ? { 'Content-Type': 'application/json' } : {}) },
      body: opts.body ? JSON.stringify(opts.body) : undefined,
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
    cart: store.get('cart', {}), // {productId: qty}
    products: new Map(),         // kesh
    wish: new Set(),
    category: null,
    query: '',
    seenStories: new Set(store.get('seen', [])),
  };
  const cartCount = () => Object.values(S.cart).reduce((a, b) => a + b, 0);
  function saveCart() {
    store.set('cart', S.cart);
    const c = cartCount();
    $('#cartCnt').textContent = c;
    $('#cartCnt').classList.toggle('hidden', !c);
  }
  function setQty(p, qty) {
    const max = p.stock ?? 999;
    qty = Math.max(0, Math.min(qty, max));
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
  if (TG && TG.BackButton) TG.BackButton.onClick(() => history.length > 1 ? history.back() : go('#/'));

  async function render() {
    const h = location.hash.replace(/^#/, '') || '/';
    for (const [re, fn] of routes) {
      const m = h.match(re);
      if (m) {
        window.scrollTo(0, 0);
        try { await fn(...m.slice(1)); } catch (e) { view.replaceChildren(el('div', { class: 'empty' }, el('h3', {}, 'Xatolik'), el('p', {}, errText(e.message)))); }
        return;
      }
    }
    go('#/');
  }

  // ---------- mahsulot kartasi ----------
  function productCard(p) {
    S.products.set(p.id, p);
    const qty = S.cart[p.id] || 0;
    const heart = el('button', { class: 'heart' + (S.wish.has(p.id) ? ' on' : ''), html: S.wish.has(p.id) ? ICON.heart : ICON.heartO, 'aria-label': 'Saralash' });
    heart.addEventListener('click', async (e) => {
      e.stopPropagation();
      const on = !S.wish.has(p.id);
      try {
        await api('/wishlist/' + p.id, { method: on ? 'POST' : 'DELETE' });
        on ? S.wish.add(p.id) : S.wish.delete(p.id);
        heart.className = 'heart' + (on ? ' on' : '');
        heart.innerHTML = on ? ICON.heart : ICON.heartO;
        toast(on ? "Saralanganlarga qo'shildi" : "Saralanganlardan olib tashlandi");
      } catch (err) { toast(errText(err.message), true); }
    });

    const action = el('div');
    const paint = () => {
      const q = S.cart[p.id] || 0;
      if (p.stock <= 0) {
        action.replaceChildren(el('button', { class: 'add', disabled: true, html: ICON.plus }));
      } else if (!q) {
        action.replaceChildren(el('button', { class: 'add', html: ICON.plus, 'aria-label': "Savatga qo'shish", onclick: (e) => { e.stopPropagation(); setQty(p, 1); toast("Savatga qo'shildi"); paint(); } }));
      } else {
        action.replaceChildren(el('div', { class: 'qtymini', onclick: (e) => e.stopPropagation() },
          el('button', { onclick: () => { setQty(p, q - 1); paint(); } }, '−'),
          el('span', {}, q),
          el('button', { onclick: () => { if (q >= p.stock) toast('Omborda boshqa qolmagan', true); setQty(p, q + 1); paint(); } }, '+')));
      }
    };
    paint();
    void qty;

    return el('div', { class: 'card', onclick: () => openProduct(p) },
      el('div', { class: 'img' }, p.image_url ? el('img', { src: p.image_url, alt: '', loading: 'lazy' }) : null, heart),
      el('div', { class: 'body' },
        el('div', { class: 'meta' }, el('span', {}, p.barcode || ''), el('span', { class: 'left' }, p.stock > 0 ? (p.stock <= 50 ? `${p.stock} ta qoldi` : '') : 'Tugagan')),
        el('div', { class: 'name' }, p.name),
        el('div', { class: 'bottom' }, el('div', { class: 'price' }, el('small', {}, 'NARX'), el('b', {}, fmt(p.price))), action)));
  }

  function openProduct(p) {
    const bg = el('div', { class: 'sheet-bg', onclick: (e) => { if (e.target === bg) bg.remove(); } });
    const btn = el('button', { class: 'btn', disabled: p.stock <= 0 }, p.stock > 0 ? "Savatga qo'shish" : 'Tugagan');
    btn.addEventListener('click', () => { setQty(p, (S.cart[p.id] || 0) + 1); toast("Savatga qo'shildi"); bg.remove(); });
    bg.append(el('div', { class: 'sheet' },
      el('div', { class: 'pimg' }, p.image_url ? el('img', { src: p.image_url, alt: '' }) : null),
      el('div', { class: 'pbody' },
        el('h2', {}, p.name),
        p.description ? el('p', { style: 'color:var(--muted);line-height:1.5;margin:0 0 12px' }, p.description) : null,
        el('div', { class: 'row' }, el('span', {}, 'Narx'), el('b', { style: 'font-size:20px' }, fmt(p.price))),
        el('div', { class: 'row', style: 'margin-bottom:16px' }, el('span', {}, 'Omborda'), el('span', { class: 'v' }, p.stock > 0 ? `${p.stock} ta` : 'Yo\'q')),
        btn)));
    document.body.append(bg);
  }

  // ---------- Istoriyalar (2-video kabi) ----------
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
        el('button', { class: 'x', html: ICON.x, onclick: close, 'aria-label': 'Yopish' }));
      stage.querySelectorAll('img').forEach((i) => i.remove());
      stage.prepend(el('img', { src: s.slides[slide], alt: '' }));
      // keyingi rasmni oldindan yuklash
      const nxt = s.slides[slide + 1] || (list[si + 1] && list[si + 1].slides[0]);
      if (nxt) { const im = new Image(); im.src = nxt; }

      if (s.product) {
        const p = s.product;
        pcard.classList.remove('hidden');
        pcard.replaceChildren(
          el('div', { class: 'pi' }, el('div', {}, p.name), el('b', {}, fmt(p.price))),
          el('button', {
            class: 'btn', disabled: p.stock <= 0,
            onclick: (e) => { e.stopPropagation(); setQty(p, (S.cart[p.id] || 0) + 1); toast("Savatga qo'shildi"); },
          }, icon('cart'), p.stock > 0 ? 'Sotib olish' : 'Tugagan'));
      } else pcard.classList.add('hidden');

      started = performance.now(); elapsed = 0;
      cancelAnimationFrame(timer);
      tick();
    }
    function tick() {
      timer = requestAnimationFrame(() => {
        if (!paused) {
          const t = elapsed + (performance.now() - started);
          const bar = bars.children[slide] && bars.children[slide].firstChild;
          if (bar) bar.style.width = Math.min(100, (t / DURATION) * 100) + '%';
          if (t >= DURATION) return next();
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
    // bosib turish — pauza, qisqa bosish — oldinga/orqaga
    let downAt = 0;
    const down = () => { downAt = Date.now(); paused = true; elapsed += performance.now() - started; };
    const up = (fn) => () => { paused = false; started = performance.now(); if (Date.now() - downAt < 250) fn(); };
    tapL.addEventListener('pointerdown', down); tapL.addEventListener('pointerup', up(prev));
    tapR.addEventListener('pointerdown', down); tapR.addEventListener('pointerup', up(next));
    // pastga surish — yopish
    let y0 = null;
    root.addEventListener('touchstart', (e) => { y0 = e.touches[0].clientY; }, { passive: true });
    root.addEventListener('touchend', (e) => { if (y0 != null && e.changedTouches[0].clientY - y0 > 120) close(); y0 = null; });
    show();
  }

  function renderStoriesRow() {
    const wrap = $('#storiesRow');
    if (!wrap) return;
    const list = S.boot.stories;
    wrap.replaceChildren(...list.map((s, i) => el('button', { class: 'story' + (S.seenStories.has(s.id) ? ' seen' : ''), onclick: () => openStories(i) },
      el('div', { class: 'ring' }, el('img', { src: s.slides[0], alt: '', loading: 'lazy' })),
      el('span', {}, s.title))));
  }

  // ---------- Bosh sahifa ----------
  function renderChips() {
    const chips = $('#chips');
    const cats = S.boot.categories;
    chips.replaceChildren(
      el('button', { class: 'chip' + (!S.category ? ' active' : ''), onclick: () => { S.category = null; S.query = ''; $('#q').value = ''; go('#/'); } }, 'Hammasi'),
      ...cats.map((c) => el('button', { class: 'chip' + (S.category === c.id ? ' active' : ''), onclick: () => { S.category = c.id; S.query = ''; $('#q').value = ''; go('#/'); } }, c.name)));
  }

  route(/^\/$/, async () => {
    setTab('home'); backButton(false); $('#top').classList.remove('hidden'); renderChips();
    const cat = S.boot.categories.find((c) => c.id === S.category);
    const grid = el('div', { class: 'grid' });
    const parts = [];

    if (!S.query && !S.category && S.boot.stories.length) {
      parts.push(el('div', { class: 'stories-title' }, 'Istoriyalar'), el('div', { class: 'stories', id: 'storiesRow' }));
    }
    if (!S.query && S.boot.banners.length) {
      parts.push(el('div', { class: 'banners' }, ...S.boot.banners.map((b) => el('div', {
        class: 'banner',
        onclick: () => { if (b.link_category) { S.category = b.link_category; go('#/'); } },
      }, el('img', { src: b.image_url, alt: b.title || '' })))));
    }
    parts.push(el('div', { class: 'cat-head' },
      el('small', {}, S.query ? 'Qidiruv' : 'Turkum'),
      el('h2', {}, S.query ? `“${S.query}”` : (cat ? cat.name : 'Barcha mahsulotlar')),
      cat && cat.subtitle ? el('p', {}, cat.subtitle) : null));
    parts.push(grid);
    view.replaceChildren(...parts);
    renderStoriesRow();

    grid.append(el('div', { class: 'spinner', style: 'grid-column:1/-1' }));
    const qs = new URLSearchParams();
    if (S.category) qs.set('category', S.category);
    if (S.query) qs.set('q', S.query);
    const { products } = await api('/products?' + qs);
    grid.replaceChildren(...(products.length ? products.map(productCard)
      : [el('div', { class: 'empty', style: 'grid-column:1/-1' }, el('h3', {}, 'Hech narsa topilmadi'), el('p', {}, "Boshqa so'z bilan qidirib ko'ring"))]));
  });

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
    // o'chirilgan mahsulotlarni savatdan chiqarib tashlaymiz
    const alive = new Set(products.map((p) => p.id));
    for (const id of ids) if (!alive.has(id)) delete S.cart[id];
    for (const p of products) { S.products.set(p.id, p); if (S.cart[p.id] > p.stock) S.cart[p.id] = p.stock; if (!S.cart[p.id]) delete S.cart[p.id]; }
    saveCart();
    return products.filter((p) => S.cart[p.id]);
  }

  route(/^\/cart$/, async () => {
    setTab('cart'); backButton(false); $('#top').classList.add('hidden');
    view.replaceChildren(el('div', { class: 'spinner' }));
    const items = await cartProducts();
    if (!items.length) {
      view.replaceChildren(el('div', { class: 'page-title' }, 'Savat'),
        el('div', { class: 'empty' }, el('div', { class: 'ico', html: ICON.cart }), el('h3', {}, "Savat bo'sh"), el('p', {}, "Mahsulotlarni + tugmasi bilan qo'shing"),
          el('button', { class: 'btn small', style: 'margin:auto', onclick: () => go('#/') }, "Mahsulotlarni ko'rish")));
      return;
    }
    const draw = () => {
      const list = items.filter((p) => S.cart[p.id]);
      if (!list.length) return render();
      const sub = list.reduce((a, p) => a + p.price * S.cart[p.id], 0);
      const n = list.reduce((a, p) => a + S.cart[p.id], 0);
      view.replaceChildren(
        el('div', { class: 'page-title' }, `Savat (${n} ta)`),
        ...list.map((p) => el('div', { class: 'citem' },
          p.image_url ? el('img', { src: p.image_url, alt: '' }) : el('img', { alt: '' }),
          el('div', { class: 'info' },
            el('div', { class: 't' }, p.name),
            el('div', { class: 'u' }, `${fmt(p.price)} / dona`),
            el('div', { class: 'ctrl' },
              el('div', { class: 'stepper' },
                el('button', { onclick: () => { setQty(p, S.cart[p.id] - 1); draw(); } }, '−'),
                el('span', {}, S.cart[p.id]),
                el('button', { onclick: () => { if (S.cart[p.id] >= p.stock) toast('Omborda boshqa qolmagan', true); setQty(p, S.cart[p.id] + 1); draw(); } }, '+')),
              el('b', {}, fmt(p.price * S.cart[p.id])),
              el('button', { class: 'trash', html: ICON.trash, 'aria-label': "O'chirish", onclick: () => { setQty(p, 0); toast("Olib tashlandi"); draw(); } }))))),
        el('div', { class: 'box' },
          el('h3', {}, 'Buyurtma xulosasi'),
          el('div', { class: 'row' }, el('span', {}, `Mahsulotlar (${n} ta)`), el('span', { class: 'v' }, fmt(sub))),
          el('div', { class: 'row' }, el('span', {}, 'Yetkazib berish'), el('span', { class: 'v' }, 'Keyingi qadamda')),
          el('div', { class: 'row total' }, el('span', {}, 'Jami'), el('span', { class: 'v' }, fmt(sub))),
          el('button', { class: 'btn', style: 'margin-top:14px', onclick: () => go('#/checkout') }, 'Rasmiylashtirish →'),
          el('button', { class: 'btn ghost', onclick: () => go('#/') }, 'Xaridni davom ettirish')));
    };
    draw();
  });

  // ---------- Rasmiylashtirish ----------
  route(/^\/checkout$/, async () => {
    setTab('cart'); backButton(true); $('#top').classList.add('hidden');
    view.replaceChildren(el('div', { class: 'spinner' }));
    const [items, { addresses }] = await Promise.all([cartProducts(), api('/addresses')]);
    if (!items.length) return go('#/cart');
    if (!addresses.length) { toast('Avval yetkazib berish manzilini kiriting'); return go('#/address/new?next=checkout'); }

    const st = S.boot.store;
    let payment = st.payme_enabled ? 'payme' : 'cash';
    let address = addresses.find((a) => a.is_default) || addresses[0];
    let quote = null;
    const comment = el('textarea', { rows: 2, maxlength: 500, placeholder: 'Masalan: domofon kodi, mo\'ljal' });

    const body = () => ({ items: items.map((p) => ({ product_id: p.id, qty: S.cart[p.id] })), address_id: address.id });

    async function refreshQuote() {
      quote = null; draw();
      try { quote = await api('/quote', { method: 'POST', body: body() }); } catch (e) { quote = { error: e.message }; }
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
        const r = await api('/orders', { method: 'POST', body: { ...body(), payment, comment: comment.value.trim() || null } });
        S.cart = {}; saveCart();
        if (r.pay_url) {
          if (TG && TG.openLink) TG.openLink(r.pay_url); else location.href = r.pay_url;
        }
        toast('Buyurtma qabul qilindi!');
        go('#/orders/' + r.order.id);
      } catch (e) { toast(errText(e.message), true); submit.disabled = false; }
    });

    function draw() {
      const n = items.reduce((a, p) => a + S.cart[p.id], 0);
      submit.textContent = payment === 'payme' ? "Payme orqali to'lash" : 'Buyurtma berish';
      submit.disabled = !quote || !!quote.error;
      view.replaceChildren(
        el('div', { class: 'page-title' }, "To'lov turi"),
        el('div', {},
          st.payme_enabled ? opt('payme', 'Payme orqali', 'Uzcard, Humo, Visa, Mastercard', 'card', 'TAVSIYA') : null,
          st.cash_enabled ? opt('cash', 'Buyurtmani olganda', 'Kuryerga naqd pul bilan', 'truck') : null),
        el('div', { class: 'box' },
          el('div', { style: 'display:flex;justify-content:space-between;align-items:flex-start;gap:10px;margin-bottom:12px' },
            el('h3', { style: 'margin:0' }, 'Yetkazib berish manzili'),
            el('button', { class: 'btn outline small', onclick: () => go('#/addresses?pick=1') }, "O'zgartirish")),
          el('div', { class: 'addr' }, el('div', { class: 'pin', html: ICON.pin }),
            el('div', {}, el('b', {}, address.name), address.phone, el('br'), address.address))),
        el('div', { class: 'box' },
          el('h3', {}, 'Izoh (ixtiyoriy)'), el('label', { class: 'f' }, comment)),
        el('div', { class: 'box' },
          el('h3', { style: 'font-size:22px' }, 'Sizning buyurtmangiz'),
          el('div', { class: 'row' }, el('span', {}, `${n} ta mahsulot`), el('span', { class: 'v' }, quote && !quote.error ? fmt(quote.subtotal) : '…')),
          el('div', { class: 'row' }, el('span', {}, 'Yetkazib berish', quote && quote.delivery_km ? el('div', { style: 'font-size:11px' }, `~${quote.delivery_km} km`) : null),
            el('span', { class: 'v' }, quote && !quote.error ? (quote.delivery_fee ? fmt(quote.delivery_fee) : 'Bepul') : '…')),
          quote && quote.error ? el('div', { class: 'note', style: 'color:var(--danger)' }, errText(quote.error)) : null,
          el('div', { class: 'row total' }, el('span', {}, 'Jami'), el('span', { class: 'v' }, quote && !quote.error ? fmt(quote.total) : '…')),
          el('div', { style: 'margin-top:14px' }, submit),
          el('div', { class: 'note' }, "Buyurtmani joylashtirish bilan siz shaxsiy ma'lumotlaringizni qayta ishlashga va xizmat shartlariga rozilik bildirasiz.")));
    }

    const picked = store.get('pickedAddress', null);
    if (picked) { address = addresses.find((a) => a.id === picked) || address; store.set('pickedAddress', null); }
    draw();
    refreshQuote();
  });

  // ---------- Buyurtmalar ----------
  const STATUS = { awaiting_payment: "To'lov kutilmoqda", new: 'Yangi', in_progress: 'Tayyorlanmoqda', delivering: "Yo'lda", done: 'Yetkazildi', cancelled: 'Bekor qilindi' };

  route(/^\/orders$/, async () => {
    setTab('profile'); backButton(true); $('#top').classList.add('hidden');
    view.replaceChildren(el('div', { class: 'spinner' }));
    const { orders } = await api('/orders');
    view.replaceChildren(el('div', { class: 'page-title' }, 'Buyurtmalarim'),
      orders.length ? el('div', { class: 'olist' }, ...orders.map((o) => el('a', { href: '#/orders/' + o.id },
        el('div', {}, el('b', {}, '#' + o.number), el('div', { style: 'font-size:12px;color:var(--muted);margin-top:4px' }, new Date(o.created_at).toLocaleString('ru-RU'))),
        el('div', { style: 'text-align:right' }, el('div', {}, el('b', {}, fmt(o.total))), el('span', { class: 'pill' + (o.status === 'cancelled' ? ' red' : '') }, STATUS[o.status])))))
        : el('div', { class: 'empty' }, el('h3', {}, "Hali buyurtma yo'q"), el('button', { class: 'btn small', style: 'margin:auto', onclick: () => go('#/') }, 'Xarid qilish')));
  });

  route(/^\/orders\/([0-9a-f-]{36})$/, async (id) => {
    setTab('profile'); backButton(true); $('#top').classList.add('hidden');
    view.replaceChildren(el('div', { class: 'spinner' }));
    const { order: o, pay_url } = await api('/orders/' + id);
    const stepIdx = { awaiting_payment: 0, new: 1, in_progress: 2, delivering: 2, done: 3 }[o.status] || 0;
    const actions = el('div');
    if (pay_url) {
      actions.append(el('button', { class: 'btn', style: 'margin-bottom:8px', onclick: () => (TG && TG.openLink ? TG.openLink(pay_url) : (location.href = pay_url)) }, "Payme orqali to'lash"));
    }
    if (o.payment_status === 'unpaid' && ['awaiting_payment', 'new'].includes(o.status)) {
      actions.append(el('button', {
        class: 'btn ghost', style: 'color:var(--danger)',
        onclick: () => {
          const doCancel = async () => { try { await api(`/orders/${id}/cancel`, { method: 'POST' }); toast('Bekor qilindi'); render(); } catch (e) { toast(errText(e.message), true); } };
          if (TG && TG.showConfirm) TG.showConfirm('Buyurtmani bekor qilasizmi?', (ok) => ok && doCancel()); else if (confirm('Buyurtmani bekor qilasizmi?')) doCancel();
        },
      }, 'Buyurtmani bekor qilish'));
    }
    view.replaceChildren(
      el('button', { class: 'btn ghost', style: 'justify-content:flex-start;padding:0', onclick: () => go('#/orders') }, '← Buyurtmalarga qaytish'),
      el('div', { class: 'box' },
        el('div', { style: 'display:flex;justify-content:space-between;align-items:flex-start' },
          el('div', {}, el('div', { class: 'kicker', style: 'margin:0 0 6px' }, 'Buyurtma'), el('div', { style: 'font-size:24px;font-weight:800' }, '#' + o.number),
            el('div', { style: 'color:var(--muted);margin-top:4px' }, new Date(o.created_at).toLocaleString('ru-RU'))),
          el('span', { class: 'pill' + (o.status === 'cancelled' ? ' red' : '') }, STATUS[o.status])),
        o.status !== 'cancelled' ? el('div', { class: 'steps' },
          ...[["To'lov", 0], ['Yangi', 1], ['Jarayonda', 2], ['Yetkazildi', 3]].map(([t, i]) => el('div', { class: 'step' + (i <= stepIdx ? ' on' : '') }, el('i', {}, i + 1), t))) : null),
      actions,
      el('div', { class: 'box' }, el('h3', {}, 'Mahsulotlar'),
        ...o.items.map((it) => el('div', { class: 'row' }, el('span', {}, `${it.title} × ${it.qty}`), el('span', { class: 'v' }, fmt(it.price * it.qty)))),
        el('div', { class: 'row' }, el('span', {}, 'Yetkazib berish'), el('span', { class: 'v' }, o.delivery_fee ? fmt(o.delivery_fee) : 'Bepul')),
        el('div', { class: 'row total' }, el('span', {}, 'Jami'), el('span', { class: 'v' }, fmt(o.total))),
        el('div', { class: 'row' }, el('span', {}, "To'lov"), el('span', { class: 'v' }, (o.payment_method === 'payme' ? 'Payme' : 'Naqd') + ' · ' + ({ unpaid: "to'lanmagan", paid: "to'langan", refunded: 'qaytarilgan' }[o.payment_status])))),
      el('div', { class: 'box' }, el('h3', {}, 'Yetkazib berish manzili'),
        el('div', { class: 'addr' }, el('div', { class: 'pin', html: ICON.pin }), el('div', {}, el('b', {}, o.address.name), o.address.phone, el('br'), o.address.address))),
      el('button', { class: 'btn outline', onclick: () => (TG && TG.openLink ? TG.openLink(o.receipt_url) : window.open(o.receipt_url)) }, '🧾 Chekni ochish'));
  });

  // ---------- Saralanganlar ----------
  route(/^\/wishlist$/, async () => {
    setTab('wishlist'); backButton(false); $('#top').classList.add('hidden');
    view.replaceChildren(el('div', { class: 'spinner' }));
    const { products } = await api('/wishlist');
    S.wish = new Set(products.map((p) => p.id));
    view.replaceChildren(
      el('div', { class: 'kicker' }, 'Saralangan'),
      el('div', { class: 'page-title' }, 'Saralanganlar'),
      products.length ? el('div', { class: 'grid' }, ...products.map(productCard))
        : el('div', { class: 'empty' }, el('div', { class: 'ico', html: ICON.heartO }), el('h3', {}, "Saralanganlar bo'sh"),
          el('p', {}, "Mahsulot yonidagi yurakchani bosing, keyin u shu yerda ko'rinadi."),
          el('button', { class: 'btn small', style: 'margin:auto', onclick: () => go('#/') }, "Mahsulotlarni ko'rish")));
  });

  // ---------- Profil ----------
  route(/^\/profile$/, async () => {
    setTab('profile'); backButton(false); $('#top').classList.add('hidden');
    const u = S.boot.user;
    const st = S.boot.store;
    const support = el('div', { class: 'hidden', style: 'padding:6px 12px 12px' },
      el('div', { style: 'font-weight:700;margin-bottom:10px' }, st.support_phone),
      el('a', { class: 'btn', href: 'tel:' + st.support_phone, style: 'text-decoration:none' }, "📞 Qo'ng'iroq"));
    view.replaceChildren(
      el('div', { class: 'kicker' }, S.boot.store.name),
      el('div', { class: 'page-title' }, 'Profilim'),
      el('div', { class: 'box', style: 'text-align:center' },
        el('div', { class: 'avatar' }, (u.first_name || '?').slice(0, 1).toUpperCase()),
        el('div', { style: 'font-size:19px;font-weight:800' }, [u.first_name, u.last_name].filter(Boolean).join(' ')),
        el('div', { style: 'color:var(--muted);margin-top:4px' }, u.username ? '@' + u.username : (u.phone || '')),
        el('div', { class: 'menu', style: 'text-align:left;margin-top:16px;border-top:1px solid var(--line);padding-top:8px' },
          el('button', { onclick: () => go('#/orders') }, '📦  Buyurtmalarim'),
          el('button', { onclick: () => go('#/addresses') }, '📍  Manzillar'),
          el('button', { onclick: () => go('#/wishlist') }, '❤️  Saralanganlar'),
          el('button', { onclick: () => support.classList.toggle('hidden') }, '☎️  Yordam'),
          support)));
  });

  // ---------- Manzillar ----------
  route(/^\/addresses(\?pick=1)?$/, async (pick) => {
    setTab('profile'); backButton(true); $('#top').classList.add('hidden');
    view.replaceChildren(el('div', { class: 'spinner' }));
    const { addresses } = await api('/addresses');
    view.replaceChildren(
      el('div', { style: 'display:flex;justify-content:space-between;align-items:center' },
        el('div', { class: 'page-title' }, 'Manzillarim'),
        el('button', { class: 'btn small', onclick: () => go('#/address/new' + (pick ? '?next=checkout' : '')) }, "+ Qo'shish")),
      ...(addresses.length ? addresses.map((a) => el('div', { class: 'box', style: a.is_default ? 'border-color:var(--brand)' : '' },
        el('div', { style: 'display:flex;justify-content:space-between;gap:10px' },
          el('div', { onclick: async () => { if (pick) { await api(`/addresses/${a.id}/default`, { method: 'POST' }); store.set('pickedAddress', a.id); go('#/checkout'); } } },
            el('b', {}, a.name, ' ', a.is_default ? el('span', { class: 'badge' }, 'Asosiy') : null),
            el('div', { style: 'color:var(--muted);font-size:14px;line-height:1.6;margin-top:4px' }, a.phone, el('br'), a.address)),
          el('div', { style: 'display:flex;gap:6px;align-items:flex-start' },
            pick ? el('button', { class: 'btn small', onclick: async () => { await api(`/addresses/${a.id}/default`, { method: 'POST' }); store.set('pickedAddress', a.id); go('#/checkout'); } }, 'Tanlash') : null,
            el('button', { class: 'trash', html: ICON.trash, onclick: async () => { await api('/addresses/' + a.id, { method: 'DELETE' }); render(); } })))))
        : [el('div', { class: 'empty' }, el('h3', {}, "Manzil yo'q"), el('p', {}, "Yetkazib berish uchun manzil qo'shing"))]));
  });

  route(/^\/address\/new(\?next=checkout)?$/, async (next) => {
    setTab('profile'); backButton(true); $('#top').classList.add('hidden');
    const u = S.boot.user;
    let lat = null, lng = null;
    const f = {
      name: el('input', { maxlength: 80, value: [u.first_name, u.last_name].filter(Boolean).join(' ') }),
      phone: el('input', { type: 'tel', maxlength: 16, placeholder: '+998901234567', value: u.phone || '+998' }),
      address: el('textarea', { rows: 3, maxlength: 300, placeholder: "Shahar, ko'cha, uy, xonadon" }),
      note: el('input', { maxlength: 300, placeholder: "Mo'ljal (ixtiyoriy)" }),
    };
    const geoInfo = el('div', { class: 'note' });
    const geoBtn = el('button', { class: 'btn outline', type: 'button' }, '📍 Joylashuvimni aniqlash');
    geoBtn.addEventListener('click', () => {
      const ok = (la, lo) => { lat = la; lng = lo; geoInfo.textContent = `✅ Joylashuv olindi (${la.toFixed(5)}, ${lo.toFixed(5)})`; };
      const fail = () => { geoInfo.textContent = "Joylashuvni olib bo'lmadi. Manzilni qo'lda yozing."; };
      const lm = TG && TG.LocationManager;
      if (lm && typeof lm.init === 'function') {
        lm.init(() => {
          if (!lm.isLocationAvailable) return fail();
          lm.getLocation((loc) => (loc ? ok(loc.latitude, loc.longitude) : fail()));
        });
      } else if (navigator.geolocation) {
        navigator.geolocation.getCurrentPosition((p) => ok(p.coords.latitude, p.coords.longitude), fail, { timeout: 10000 });
      } else fail();
    });
    const save = el('button', { class: 'btn' }, 'Saqlash');
    save.addEventListener('click', async () => {
      const phone = f.phone.value.replace(/[\s()-]/g, '');
      if (!/^\+?\d{9,15}$/.test(phone)) return toast("Telefon raqam noto'g'ri", true);
      if (f.address.value.trim().length < 3) return toast('Manzilni kiriting', true);
      save.disabled = true;
      try {
        const { address } = await api('/addresses', { method: 'POST', body: { name: f.name.value.trim() || 'Men', phone, address: f.address.value.trim(), note: f.note.value.trim() || null, lat, lng } });
        S.boot.user.phone = phone;
        toast('Manzil saqlandi');
        if (next) { store.set('pickedAddress', address.id); go('#/checkout'); } else go('#/addresses');
      } catch (e) { toast(errText(e.message), true); save.disabled = false; }
    });
    view.replaceChildren(el('div', { class: 'page-title' }, 'Yangi manzil'),
      el('div', { class: 'box' },
        el('label', { class: 'f' }, el('span', {}, 'Qabul qiluvchi ismi'), f.name),
        el('label', { class: 'f' }, el('span', {}, 'Telefon'), f.phone),
        el('label', { class: 'f' }, el('span', {}, 'Manzil'), f.address),
        el('label', { class: 'f' }, el('span', {}, "Mo'ljal"), f.note),
        geoBtn, geoInfo,
        el('div', { class: 'note' }, "Yangi manzil saqlansa, u asosiy manzil bo'ladi.")),
      save);
  });

  // ---------- Ishga tushirish ----------
  async function boot() {
    if (TG) {
      TG.ready(); TG.expand();
      try { TG.setHeaderColor('#f6f7f6'); TG.setBackgroundColor('#f6f7f6'); } catch (_) {}
      try { if (TG.disableVerticalSwipes) TG.disableVerticalSwipes(); } catch (_) {}
    }
    if (!initData) {
      $('#top').classList.add('hidden'); $('#tabs').classList.add('hidden');
      view.replaceChildren(el('div', { class: 'gate' }, el('div', {}, el('h2', {}, 'GREEN MARKET'), el('p', {}, "Ilovani Telegram bot orqali oching."))));
      return;
    }
    try {
      S.boot = await api('/bootstrap');
    } catch (e) {
      view.replaceChildren(el('div', { class: 'gate' }, el('div', {}, el('h3', {}, "Ulanib bo'lmadi"), el('p', {}, errText(e.message)),
        el('button', { class: 'btn small', style: 'margin:auto', onclick: () => location.reload() }, 'Qayta urinish'))));
      return;
    }
    document.title = S.boot.store.name;
    S.wish = new Set(S.boot.wishlist);
    saveCart();
    render();
  }
  boot();
})();
