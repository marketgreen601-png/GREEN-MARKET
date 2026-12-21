'use strict';
// Sodda admin panel: 4 ta bo'lim — Bosh sahifa, Buyurtmalar, Mahsulotlar, Yana
(() => {
  const TG = window.Telegram && window.Telegram.WebApp;
  const initData = TG ? TG.initData : '';
  const view = document.getElementById('view');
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
  const fmt = (n) => Number(n || 0).toLocaleString('ru-RU').replace(/,/g, ' ') + " so'm";
  const num = (v) => { const x = String(v ?? '').replace(/[^\d]/g, ''); return x === '' ? null : Number(x); };
  function toast(text, err) {
    document.querySelectorAll('.toast').forEach((x) => x.remove());
    const d = el('div', { class: 'toast' + (err ? ' err' : '') }, text);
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
    view.replaceChildren(el('div', { class: 'gate' }, el('div', {},
      el('div', { style: 'font-size:48px' }, '🔐'),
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

  // ---------- navigatsiya ----------
  const TABS = [['home', '🏠', 'Asosiy'], ['orders', '📦', 'Buyurtmalar'], ['products', '🛒', 'Mahsulotlar'], ['more', '☰', 'Yana']];
  let current = 'home';
  const stack = [];
  function tabs() {
    tabsEl.replaceChildren(...TABS.map(([k, i, tx]) => el('button', { class: k === current ? 'active' : '', onclick: () => { stack.length = 0; open(k); } },
      el('span', { style: 'font-size:20px' }, i), tx)));
  }
  async function open(page, arg, push = false) {
    if (push) stack.push([current, null]);
    if (TABS.some(([k]) => k === page)) current = page;
    tabs();
    try { TG && TG.BackButton && (stack.length ? TG.BackButton.show() : TG.BackButton.hide()); } catch (_) {}
    view.replaceChildren(el('div', { class: 'spinner' }));
    window.scrollTo(0, 0);
    try { await PAGES[page](arg); } catch (e) { if (e.message !== 'UNAUTHORIZED') view.replaceChildren(el('div', { class: 'empty' }, errText(e.message))); }
  }
  const sub = (page, arg) => open(page, arg, true);
  function back() { const prev = stack.pop(); open(prev ? prev[0] : 'home'); }
  if (TG && TG.BackButton) TG.BackButton.onClick(back);
  const setTitle = (t) => { titleEl.textContent = t; };

  let cats = [];
  const loadCats = async () => { cats = (await api('/categories')).categories; return cats; };

  const ST = { awaiting_payment: ["To'lov kutilmoqda", 'y'], new: ['Yangi', 'r'], in_progress: ['Tayyorlanmoqda', 'y'], delivering: ["Yo'lda", 'y'], done: ['Yetkazildi', 'g'], cancelled: ['Bekor', ''] };
  const NEXT = { new: ['in_progress', '👨‍🍳 Tayyorlash'], in_progress: ['delivering', "🚚 Yo'lga chiqdi"], delivering: ['done', '✅ Yetkazildi'] };

  const PAGES = {
    // ---------- Bosh sahifa ----------
    async home() {
      setTitle('Bosh sahifa');
      const [s, act] = await Promise.all([api('/stats'), api('/orders?status=active')]);
      const fresh = act.orders.filter((o) => o.status === 'new').length;
      view.replaceChildren(
        el('div', { class: 'kpis' },
          el('div', { class: 'kpi green' }, el('small', {}, 'Bugungi savdo'), el('b', {}, fmt(s.today_revenue))),
          el('div', { class: 'kpi' }, el('small', {}, 'Bugungi buyurtmalar'), el('b', {}, s.today_orders))),
        el('div', { class: 'tiles' },
          el('button', { class: 'tile', onclick: () => sub('product', null) }, el('div', { class: 'ti' }, '＋'), el('b', {}, "Mahsulot qo'shish"), el('small', {}, 'Rasm, nom, narx')),
          el('button', { class: 'tile', onclick: () => open('orders') }, el('div', { class: 'ti' }, '📦'), el('b', {}, 'Buyurtmalar', fresh ? el('span', { class: 'cnt' }, fresh) : null), el('small', {}, `${act.orders.length} ta faol`)),
          el('button', { class: 'tile', onclick: () => sub('story', null) }, el('div', { class: 'ti' }, '⭕'), el('b', {}, "Istoriya qo'shish"), el('small', {}, 'Doirachali rasmlar')),
          el('button', { class: 'tile', onclick: () => sub('low') }, el('div', { class: 'ti' }, '⚠️'), el('b', {}, 'Kam qolganlar', s.low_stock.length ? el('span', { class: 'cnt' }, s.low_stock.length) : null), el('small', {}, '5 tadan kam'))));
    },

    async low() {
      setTitle('Kam qolganlar');
      const s = await api('/stats');
      view.replaceChildren(...(s.low_stock.length
        ? s.low_stock.map((p) => el('div', { class: 'prow', onclick: () => sub('productById', p.id) }, el('div', { class: 'pi' }, el('b', {}, p.name)), el('span', { class: 'tag r' }, p.stock + ' ta')))
        : [el('div', { class: 'empty' }, 'Hammasi yetarli 👍')]));
    },

    // ---------- Buyurtmalar ----------
    async orders(filter = 'active') {
      setTitle('Buyurtmalar');
      const { orders } = await api('/orders?status=' + filter);
      const F = [['active', 'Faol'], ['done', 'Yetkazilgan'], ['awaiting_payment', "To'lov kutilmoqda"], ['cancelled', 'Bekor']];
      view.replaceChildren(
        el('div', { class: 'chips2', style: 'margin-bottom:12px' }, ...F.map(([k, tx]) => el('button', { class: k === filter ? 'on' : '', onclick: () => PAGES.orders(k) }, tx))),
        ...(orders.length ? orders.map(orderCard) : [el('div', { class: 'empty' }, "Buyurtma yo'q")]));
    },

    async order(id) {
      setTitle('Buyurtma');
      const { order: o } = await api('/orders/' + id);
      view.replaceChildren(orderCard(o, true),
        el('div', { class: 'box' }, el('h3', {}, 'Mahsulotlar'),
          ...o.items.map((it) => el('div', { class: 'row' }, el('span', {}, `${it.title} × ${it.qty}`), el('span', { class: 'v' }, fmt(it.price * it.qty)))),
          el('div', { class: 'row' }, el('span', {}, 'Yetkazib berish'), el('span', { class: 'v' }, fmt(o.delivery_fee))),
          el('div', { class: 'row total' }, el('span', {}, 'Jami'), el('span', { class: 'v' }, fmt(o.total)))),
        el('div', { class: 'box' }, el('h3', {}, 'Manzil'),
          el('div', { style: 'line-height:1.6' }, o.address.address, o.address.note ? el('div', { style: 'color:var(--muted)' }, "Mo'ljal: " + o.address.note) : null),
          o.address.lat != null ? el('a', { class: 'btn outline', style: 'margin-top:10px;text-decoration:none', href: `https://yandex.uz/maps/?pt=${Number(o.address.lng)},${Number(o.address.lat)}&z=17&l=map`, target: '_blank' }, "📍 Xaritada ko'rish") : null,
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
      view.replaceChildren(
        el('label', { class: 'srch' }, '🔍', search),
        cats.length ? el('div', { class: 'chips2', style: 'margin-bottom:12px' },
          el('button', { class: !state.cat ? 'on' : '', onclick: () => PAGES.products({ ...state, cat: null }) }, 'Hammasi'),
          ...cats.map((c) => el('button', { class: state.cat === c.id ? 'on' : '', onclick: () => PAGES.products({ ...state, cat: c.id }) }, c.name))) : null,
        el('div', { class: 'note', style: 'margin:0 0 8px' }, `Jami: ${total} ta`),
        ...(products.length ? products.map(productRow) : [el('div', { class: 'empty' }, "Mahsulot yo'q. Pastdagi tugma bilan qo'shing.")]),
        el('button', { class: 'fab', onclick: () => sub('product', null) }, '＋ Mahsulot'));
      if (state.q) { search.focus(); search.setSelectionRange(search.value.length, search.value.length); }
    },

    async productById(id) {
      const { product } = await api('/products/' + id);
      return PAGES.product(product);
    },

    async product(p) {
      setTitle(p && p.id ? 'Tahrirlash' : 'Yangi mahsulot');
      if (!cats.length) await loadCats();
      p = p ? { ...p } : { active: true, vat_percent: 12, stock: null, price: null, category_id: null };
      const photo = el('button', { class: 'photo', type: 'button' });
      const paintPhoto = () => photo.replaceChildren(p.image_url ? el('img', { src: p.image_url, alt: '' }) : el('div', { style: 'text-align:center' }, el('div', { style: 'font-size:40px' }, '📷'), 'Rasm qo\'shish'));
      paintPhoto();
      photo.addEventListener('click', async () => { const u = await pickImage(); if (u) { p.image_url = u; paintPhoto(); } });

      const inp = (val, attrs = {}) => el('input', { value: val ?? '', ...attrs });
      const name = inp(p.name, { maxlength: 200, placeholder: 'Masalan: Olma Golden 1 kg' });
      const price = inp(p.price, { inputmode: 'numeric', placeholder: '0' });
      const stock = inp(p.stock, { inputmode: 'numeric', placeholder: '0' });
      const active = el('input', { type: 'checkbox' }); active.checked = p.active !== false;
      const catBox = el('div', { class: 'chips2' });
      const paintCats = () => catBox.replaceChildren(
        ...cats.map((c) => el('button', { type: 'button', class: p.category_id === c.id ? 'on' : '', onclick: () => { p.category_id = p.category_id === c.id ? null : c.id; paintCats(); } }, c.name)),
        el('button', { type: 'button', onclick: async () => {
          const n = (window.prompt('Yangi turkum nomi:') || '').trim();
          if (!n) return;
          try { const { category } = await api('/categories', { method: 'POST', body: { name: n.slice(0, 80) } }); cats.push(category); p.category_id = category.id; paintCats(); } catch (e) { toast(errText(e.message), true); }
        } }, '＋ Yangi'));
      paintCats();
      const desc = el('textarea', { rows: 3, maxlength: 2000 }); desc.value = p.description || '';
      const barcode = inp(p.barcode, { maxlength: 32, inputmode: 'numeric' });
      const ikpu = inp(p.ikpu_code, { maxlength: 17, inputmode: 'numeric', placeholder: '17 ta raqam' });
      const pack = inp(p.package_code, { maxlength: 32 });
      const vat = inp(p.vat_percent ?? 12, { inputmode: 'numeric' });
      const units = inp(p.units, { inputmode: 'numeric' });

      const save = el('button', { class: 'btn', style: 'height:56px;font-size:17px' }, '💾 Saqlash');
      save.addEventListener('click', async () => {
        const body = {
          name: name.value.trim(), price: num(price.value), stock: num(stock.value) ?? 0, category_id: p.category_id || null,
          image_url: p.image_url || null, active: active.checked, description: desc.value.trim() || null, barcode: barcode.value.trim() || null,
          ikpu_code: ikpu.value.trim() || null, package_code: pack.value.trim() || null, vat_percent: num(vat.value) ?? 12, units: num(units.value), sort: p.sort || 0,
        };
        if (!body.name) return toast('Nomini yozing', true);
        if (!body.price) return toast('Narxini yozing', true);
        if (body.ikpu_code && !/^\d{17}$/.test(body.ikpu_code)) return toast("MXIK kodi 17 ta raqam bo'lishi kerak", true);
        save.disabled = true;
        try {
          await api('/products' + (p.id ? '/' + p.id : ''), { method: p.id ? 'PUT' : 'POST', body });
          toast('Saqlandi ✅'); back();
        } catch (e) { toast(errText(e.message), true); save.disabled = false; }
      });
      const fld = (label, input) => el('label', { class: 'fld' }, el('span', {}, label), input);
      view.replaceChildren(
        photo,
        fld('Nomi', name),
        el('div', { class: 'two' }, fld("Narxi (so'm)", price), fld('Soni (dona)', stock)),
        el('div', { class: 'fld' }, el('span', {}, 'Turkum'), catBox),
        el('label', { class: 'switch' }, 'Sotuvda', active),
        el('details', { class: 'more' }, el('summary', {}, "Qo'shimcha (soliq cheki uchun)"),
          el('div', { style: 'margin-top:12px' },
            fld('MXIK (ИКПУ) kodi', ikpu), fld('Qadoq kodi', pack),
            el('div', { class: 'two' }, fld('QQS %', vat), fld("O'lchov birligi", units)),
            fld('Shtrix-kod', barcode), fld('Tavsif', desc),
            el('div', { class: 'note' }, 'MXIK va qadoq kodini tasnif.soliq.uz saytidan oling. Payme orqali sotish uchun kerak.'))),
        p.id ? el('button', { class: 'danger-link', onclick: () => ask("Mahsulot sotuvdan olinsinmi?", async () => { await api('/products/' + p.id, { method: 'DELETE' }); toast('Sotuvdan olindi'); back(); }) }, '🗑 Sotuvdan olish') : null,
        el('div', { class: 'savebar' }, save));
    },

    // ---------- Yana ----------
    async more() {
      setTitle('Yana');
      const item = (ic, tx, fn) => el('button', { class: 'li2', onclick: fn }, el('span', { class: 'ic' }, ic), el('span', { class: 'grow' }, tx), '›');
      view.replaceChildren(el('div', { class: 'list' },
        item('⭕', 'Istoriyalar', () => sub('stories')),
        item('🗂', 'Turkumlar', () => sub('categories')),
        item('🖼', 'Bannerlar', () => sub('banners')),
        item('⚙️', 'Sozlamalar', () => sub('settings'))));
    },

    async stories() {
      setTitle('Istoriyalar');
      const { stories } = await api('/stories');
      view.replaceChildren(
        el('div', { class: 'note', style: 'margin:0 0 14px' }, "Istoriya qo'shilmasa, yangi mahsulotlar avtomatik istoriya bo'lib chiqadi."),
        el('div', { class: 'sgrid' },
          ...stories.map((s) => el('button', { class: 'story' + (s.active ? '' : ' seen'), onclick: () => sub('story', s) },
            el('div', { class: 'ring' }, s.slides[0] ? el('img', { src: s.slides[0], alt: '' }) : el('div', {})), el('span', {}, s.title)))),
        el('button', { class: 'fab', onclick: () => sub('story', null) }, '＋ Istoriya'));
    },

    async story(s) {
      setTitle(s && s.id ? 'Istoriya' : 'Yangi istoriya');
      s = s ? { ...s, slides: [...s.slides] } : { title: '', slides: [], product_id: null, active: true };
      const { products } = await api('/products');
      const title = el('input', { value: s.title, maxlength: 60, placeholder: 'Masalan: Yangi mevalar' });
      const thumbs = el('div', { class: 'thumbs2' });
      const paint = () => thumbs.replaceChildren(
        ...s.slides.map((u, i) => el('div', {}, el('img', { src: u, alt: '' }), el('button', { class: 'rm', onclick: () => { s.slides.splice(i, 1); paint(); } }, '×'))),
        s.slides.length < 10 ? el('button', { class: 'addslide', onclick: async () => { const u = await pickImage(); if (u) { s.slides.push(u); paint(); } } }, '＋') : null);
      paint();
      const prod = el('select', {}, el('option', { value: '' }, '— mahsulotsiz —'), ...products.map((p) => el('option', { value: p.id, selected: p.id === s.product_id }, p.name)));
      const save = el('button', { class: 'btn', style: 'height:56px;font-size:17px' }, '💾 Saqlash');
      save.addEventListener('click', async () => {
        const body = { title: title.value.trim(), slides: s.slides, product_id: prod.value || null, active: true, sort: s.sort || 0 };
        if (!body.title) return toast('Sarlavha yozing', true);
        if (!body.slides.length && !body.product_id) return toast("Kamida bitta rasm qo'shing", true);
        save.disabled = true;
        try { await api('/stories' + (s.id ? '/' + s.id : ''), { method: s.id ? 'PUT' : 'POST', body }); toast('Saqlandi ✅'); back(); } catch (e) { toast(errText(e.message), true); save.disabled = false; }
      });
      view.replaceChildren(
        el('label', { class: 'fld' }, el('span', {}, 'Sarlavha (doiracha ostida chiqadi)'), title),
        el('div', { class: 'fld' }, el('span', {}, 'Rasmlar (tik, 9:16, asl sifatda)'), thumbs),
        el('label', { class: 'fld' }, el('span', {}, '"Sotib olish" tugmasi uchun mahsulot'), prod),
        s.id ? el('button', { class: 'danger-link', onclick: () => ask("Istoriya o'chirilsinmi?", async () => { await api('/stories/' + s.id, { method: 'DELETE' }); toast("O'chirildi"); back(); }) }, "🗑 O'chirish") : null,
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
      view.replaceChildren(
        el('div', { style: 'display:flex;gap:8px;margin-bottom:14px' }, el('label', { class: 'fld', style: 'flex:1;margin:0' }, input), add),
        ...cats.map((c) => el('div', { class: 'prow' },
          el('div', { class: 'pi' }, el('b', {}, c.name)),
          el('button', { class: 'btn outline small', onclick: async () => {
            const n = (window.prompt('Yangi nom:', c.name) || '').trim();
            if (!n) return;
            await api('/categories/' + c.id, { method: 'PUT', body: { name: n, subtitle: c.subtitle, sort: c.sort, active: c.active } }); PAGES.categories();
          } }, '✏️'),
          el('button', { class: 'btn outline small', style: 'color:var(--danger)', onclick: () => ask(`"${c.name}" o'chirilsinmi? Mahsulotlar o'chmaydi.`, async () => { await api('/categories/' + c.id, { method: 'DELETE' }); PAGES.categories(); }) }, '🗑'))));
    },

    async banners() {
      setTitle('Bannerlar');
      const { banners } = await api('/banners');
      view.replaceChildren(
        el('div', { class: 'note', style: 'margin:0 0 12px' }, 'Bosh sahifadagi katta reklama rasmlari. Eni bo\'yiga nisbatan 2.4:1 bo\'lgani yaxshi.'),
        ...banners.map((b) => el('div', { class: 'box', style: 'padding:8px' },
          el('img', { src: b.image_url, alt: '', style: 'width:100%;border-radius:12px;aspect-ratio:2.4/1;object-fit:cover' }),
          el('button', { class: 'danger-link', onclick: () => ask("Banner o'chirilsinmi?", async () => { await api('/banners/' + b.id, { method: 'DELETE' }); PAGES.banners(); }) }, "🗑 O'chirish"))),
        el('button', { class: 'fab', onclick: async () => { const u = await pickImage(); if (u) { await api('/banners', { method: 'POST', body: { image_url: u } }); toast("Qo'shildi"); PAGES.banners(); } } }, '＋ Banner'));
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
      const save = el('button', { class: 'btn', style: 'height:56px;font-size:17px' }, '💾 Saqlash');
      save.addEventListener('click', async () => {
        const body = {
          store_name: f.store_name.value.trim(), support_phone: f.support_phone.value.replace(/[\s()-]/g, ''),
          delivery_base_fee: num(f.delivery_base_fee.value) ?? 0, delivery_per_km: num(f.delivery_per_km.value) ?? 0,
          free_delivery_from: num(f.free_delivery_from.value) ?? 0, min_order: num(f.min_order.value) ?? 0,
          max_delivery_km: dec(f.max_delivery_km.value) ?? 30, store_lat: dec(f.store_lat.value), store_lng: dec(f.store_lng.value),
          cash_enabled: cash.checked, payme_enabled: payme.checked,
        };
        try { await api('/settings', { method: 'PUT', body }); toast('Saqlandi ✅'); } catch (e) { toast(errText(e.message), true); }
      });
      view.replaceChildren(
        el('h3', {}, "🏪 Do'kon"), fld("Do'kon nomi", f.store_name), fld('Yordam telefoni', f.support_phone),
        el('h3', {}, '🚚 Yetkazib berish'),
        el('div', { class: 'two' }, fld("Boshlang'ich narx", f.delivery_base_fee), fld('Har 1 km uchun', f.delivery_per_km)),
        el('div', { class: 'two' }, fld('Bepul — shu summadan', f.free_delivery_from), fld('Eng uzoq masofa, km', f.max_delivery_km)),
        fld('Eng kam buyurtma summasi', f.min_order),
        el('div', { class: 'two' }, fld("Do'kon lat", f.store_lat), fld("Do'kon lng", f.store_lng)),
        el('div', { class: 'note', style: 'margin:-4px 0 14px' }, "Koordinatani Yandex yoki Google xaritada do'koningizni bosib olasiz."),
        el('h3', {}, "💳 To'lov"),
        el('label', { class: 'switch' }, "Naqd to'lov", cash),
        el('label', { class: 'switch' }, 'Payme', payme),
        el('div', { class: 'savebar' }, save));
    },
  };

  // ---------- kartochkalar ----------
  function productRow(p) {
    let stock = p.stock;
    const val = el('span', { class: stock <= 5 ? 'low' : '' }, stock);
    let tmr;
    const change = (d) => {
      stock = Math.max(0, stock + d); val.textContent = stock; val.className = stock <= 5 ? 'low' : '';
      try { TG.HapticFeedback.impactOccurred('light'); } catch (_) {}
      clearTimeout(tmr);
      tmr = setTimeout(async () => { try { await api('/products/' + p.id, { method: 'PATCH', body: { stock } }); p.stock = stock; } catch (e) { toast(errText(e.message), true); } }, 600);
    };
    return el('div', { class: 'prow' + (p.active ? '' : ' off') },
      p.image_url ? el('img', { src: p.image_url, alt: '', loading: 'lazy', onclick: () => sub('product', p) }) : el('div', { class: 'noimg', onclick: () => sub('product', p) }, '📷'),
      el('div', { class: 'pi', onclick: () => sub('product', p) }, el('b', {}, p.name), el('div', { class: 'pr' }, fmt(p.price))),
      el('div', { class: 'qs' }, el('button', { onclick: () => change(-1) }, '−'), val, el('button', { onclick: () => change(1) }, '+')));
  }

  function orderCard(o, detail = false) {
    const [stText, stCls] = ST[o.status] || [o.status, ''];
    const act = async (path, body) => {
      try { await api(`/orders/${o.id}/${path}`, { method: 'POST', body }); toast('Saqlandi ✅'); if (detail) PAGES.order(o.id); else PAGES.orders(); } catch (e) { toast(errText(e.message), true); }
    };
    const nx = NEXT[o.status];
    const acts = el('div', { class: 'acts' });
    if (nx) acts.append(el('button', { class: 'btn', onclick: () => act('status', { status: nx[0] }) }, nx[1]));
    if (o.payment_method === 'cash' && o.payment_status === 'unpaid' && o.status !== 'cancelled') acts.append(el('button', { class: 'btn outline', onclick: () => act('cash-paid') }, "💵 To'landi"));
    const cancelBtn = (o.status !== 'done' && o.status !== 'cancelled')
      ? el('button', { class: 'danger-link', style: 'margin:4px 0 0', onclick: () => ask('Buyurtma bekor qilinsinmi?', () => act('status', { status: 'cancelled' })) }, 'Bekor qilish') : null;
    return el('div', { class: 'ocard' },
      el('div', { class: 'otop', onclick: () => { if (!detail) sub('order', o.id); } },
        el('div', {}, el('div', { class: 'num' }, '#' + o.number), el('div', { class: 'note', style: 'margin:2px 0 0' }, new Date(o.created_at).toLocaleString('ru-RU'))),
        el('div', { style: 'text-align:right' }, el('div', { class: 'sum' }, fmt(o.total)), el('span', { class: 'tag ' + stCls }, stText))),
      el('div', { class: 'who' }, '👤 ', o.address.name, ' · ', el('a', { href: 'tel:' + o.address.phone }, o.address.phone), el('br'), '📍 ', o.address.address),
      el('div', {}, el('span', { class: 'tag ' + (o.payment_status === 'paid' ? 'g' : '') }, (o.payment_method === 'payme' ? 'Payme' : 'Naqd') + ' · ' + (o.payment_status === 'paid' ? "to'langan" : o.payment_status === 'refunded' ? 'qaytarilgan' : "to'lanmagan"))),
      acts, cancelBtn);
  }

  async function boot() {
    if (TG) { TG.ready(); TG.expand(); try { TG.setHeaderColor('#f3f5f4'); TG.setBackgroundColor('#f3f5f4'); } catch (_) {} }
    if (!initData) return gate();
    try { await api('/me'); } catch { return; }
    open('home');
  }
  boot();
})();
