'use strict';
(() => {
  const TG = window.Telegram && window.Telegram.WebApp;
  const initData = TG ? TG.initData : '';
  const view = document.getElementById('view');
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
  function toast(t, err) {
    document.querySelectorAll('.toast').forEach((x) => x.remove());
    const d = el('div', { class: 'toast' + (err ? ' err' : '') }, t);
    document.body.append(d); setTimeout(() => d.remove(), 2500);
  }

  async function api(path, opts = {}) {
    const isForm = opts.body instanceof FormData;
    const res = await fetch('/api/admin' + path, {
      method: opts.method || 'GET',
      headers: { Authorization: 'tma ' + initData, ...(opts.body && !isForm ? { 'Content-Type': 'application/json' } : {}) },
      body: opts.body ? (isForm ? opts.body : JSON.stringify(opts.body)) : undefined,
    });
    const j = await res.json().catch(() => ({}));
    if (res.status === 401) { gate(); throw new Error(j.error || 'UNAUTHORIZED'); }
    if (!res.ok) throw new Error(j.error + (j.fields ? ': ' + j.fields.join(', ') : ''));
    return j;
  }

  function gate() {
    tabsEl.replaceChildren();
    view.replaceChildren(el('div', { class: 'gate' }, el('div', {},
      el('h2', {}, '🔐 Kirish talab qilinadi'),
      el('p', {}, initData
        ? 'Sessiya tugagan. Admin botda /start bosing, parolni kiriting va panelni qayta oching.'
        : 'Panelni admin botdagi "🛠 Admin panelni ochish" tugmasi yoki chap pastdagi "Admin panel" menyu tugmasi orqali oching.'))));
  }

  // ---- forma yordamchilari ----
  const input = (label, value, attrs = {}) => {
    const i = el('input', { value: value ?? '', ...attrs });
    return { node: el('label', { class: 'f' }, el('span', {}, label), i), get: () => i.value.trim(), el: i };
  };
  const num = (label, value, attrs = {}) => {
    const f = input(label, value, { type: 'number', inputmode: 'numeric', ...attrs });
    return { ...f, get: () => (f.get() === '' ? null : Number(f.get())) };
  };
  const check = (label, value) => {
    const i = el('input', { type: 'checkbox' }); i.checked = !!value;
    return { node: el('label', { class: 'chk' }, i, label), get: () => i.checked };
  };
  const select = (label, options, value) => {
    const s = el('select', {}, el('option', { value: '' }, '— tanlanmagan —'), ...options.map(([v, t]) => el('option', { value: v, selected: v === value }, t)));
    return { node: el('label', { class: 'f' }, el('span', {}, label), s), get: () => s.value || null };
  };
  async function uploadFile(file) {
    const fd = new FormData(); fd.append('file', file);
    const { url } = await api('/upload', { method: 'POST', body: fd });
    return url;
  }
  function imagePicker(label, value) {
    let url = value || null;
    const prev = el('div', { class: 'thumbs' });
    const paint = () => prev.replaceChildren(...(url ? [el('div', {}, el('img', { src: url, alt: '' }), el('button', { type: 'button', onclick: () => { url = null; paint(); } }, '×'))] : []));
    const file = el('input', { type: 'file', accept: 'image/jpeg,image/png,image/webp' });
    file.addEventListener('change', async () => {
      if (!file.files[0]) return;
      try { toast('Yuklanmoqda…'); url = await uploadFile(file.files[0]); paint(); toast('Rasm yuklandi'); } catch (e) { toast('Xato: ' + e.message, true); }
      file.value = '';
    });
    paint();
    return { node: el('label', { class: 'f' }, el('span', {}, label), prev, file), get: () => url };
  }
  function multiImagePicker(label, values) {
    let urls = [...(values || [])];
    const prev = el('div', { class: 'thumbs' });
    const paint = () => prev.replaceChildren(...urls.map((u, i) => el('div', {}, el('img', { src: u, alt: '' }), el('button', { type: 'button', onclick: () => { urls.splice(i, 1); paint(); } }, '×'))));
    const file = el('input', { type: 'file', accept: 'image/jpeg,image/png,image/webp', multiple: true });
    file.addEventListener('change', async () => {
      for (const f of [...file.files].slice(0, 10 - urls.length)) {
        try { toast('Yuklanmoqda…'); urls.push(await uploadFile(f)); paint(); } catch (e) { toast('Xato: ' + e.message, true); }
      }
      file.value = '';
    });
    paint();
    return { node: el('label', { class: 'f' }, el('span', {}, label), prev, file), get: () => urls };
  }

  // ---- bo'limlar ----
  const TABS = [
    ['stats', '📊 Statistika'], ['orders', '📦 Buyurtmalar'], ['products', '🛒 Mahsulotlar'],
    ['categories', '🗂 Turkumlar'], ['stories', '⭕ Istoriyalar'], ['banners', '🖼 Bannerlar'], ['settings', '⚙️ Sozlamalar'],
  ];
  let current = 'orders';
  function tabs() {
    tabsEl.replaceChildren(...TABS.map(([k, t]) => el('button', { class: k === current ? 'active' : '', onclick: () => open(k) }, t)));
  }
  async function open(k, ...args) {
    current = k; tabs();
    view.replaceChildren(el('div', { class: 'spinner' }));
    try { await SECTIONS[k](...args); } catch (e) { if (e.message !== 'UNAUTHORIZED' && e.message !== 'SESSION_EXPIRED') view.replaceChildren(el('div', { class: 'empty' }, 'Xato: ' + e.message)); }
  }
  let cats = [];
  async function loadCats() { cats = (await api('/categories')).categories; return cats; }

  const STATUS = { awaiting_payment: "To'lov kutilmoqda", new: 'Yangi', in_progress: 'Tayyorlanmoqda', delivering: "Yo'lda", done: 'Yetkazildi', cancelled: 'Bekor' };
  const ERRS = { REFUND_VIA_PAYME: "Payme to'lovini Payme Business kabinetidan qaytaring", ORDER_CLOSED: 'Buyurtma yopilgan', NOT_PAID: "Hali to'lanmagan" };

  const SECTIONS = {
    async stats() {
      const s = await api('/stats');
      view.replaceChildren(
        el('div', { class: 'stat' },
          el('div', { class: 'box' }, 'Bugungi buyurtmalar', el('b', {}, s.today_orders)),
          el('div', { class: 'box' }, 'Bugungi tushum', el('b', {}, fmt(s.today_revenue))),
          el('div', { class: 'box' }, 'Faol mahsulotlar', el('b', {}, s.products))),
        el('div', { class: 'box' }, el('h3', {}, '⚠️ Kam qolgan mahsulotlar'),
          ...(s.low_stock.length ? s.low_stock.map((p) => el('div', { class: 'row' }, el('span', {}, p.name), el('b', {}, p.stock + ' ta'))) : [el('div', { class: 'note' }, "Yo'q")])));
    },

    async orders(filter = 'active') {
      const { orders } = await api('/orders?status=' + filter);
      const filters = [['active', 'Faol'], ['awaiting_payment', "To'lov kutilmoqda"], ['done', 'Yetkazilgan'], ['cancelled', 'Bekor']];
      view.replaceChildren(
        el('div', { class: 'chips', style: 'padding-top:0' }, ...filters.map(([k, t]) => el('button', { class: 'chip' + (k === filter ? ' active' : ''), onclick: () => open('orders', k) }, t))),
        ...(orders.length ? orders.map((o) => el('div', { class: 'li', onclick: () => open('order', o.id) },
          el('div', { class: 'grow' }, el('b', {}, `#${o.number} · ${fmt(o.total)}`),
            el('small', {}, `${new Date(o.created_at).toLocaleString('ru-RU')} · ${o.payment_method === 'payme' ? 'Payme' : 'Naqd'} · ${o.payment_status === 'paid' ? "to'langan" : "to'lanmagan"}`),
            el('br'), el('small', {}, `${o.address.name} ${o.address.phone}`)),
          el('span', { class: 'pill' + (o.status === 'cancelled' ? ' red' : '') }, STATUS[o.status])))
          : [el('div', { class: 'empty' }, "Buyurtmalar yo'q")]));
    },

    async order(id) {
      current = 'orders'; tabs();
      const { order: o } = await api('/orders/' + id);
      const act = async (path, body) => {
        try { await api(`/orders/${id}/${path}`, { method: 'POST', body }); toast('Saqlandi'); open('order', id); } catch (e) { toast(ERRS[e.message] || e.message, true); }
      };
      const open_ = !['done', 'cancelled'].includes(o.status);
      view.replaceChildren(
        el('button', { class: 'btn ghost', style: 'justify-content:flex-start;padding:0', onclick: () => open('orders') }, '← Orqaga'),
        el('div', { class: 'box' },
          el('h3', {}, `#${o.number}`), el('span', { class: 'pill' }, STATUS[o.status]),
          el('div', { class: 'row' }, el('span', {}, 'Vaqt'), el('span', { class: 'v' }, new Date(o.created_at).toLocaleString('ru-RU'))),
          el('div', { class: 'row' }, el('span', {}, "To'lov"), el('span', { class: 'v' }, `${o.payment_method === 'payme' ? 'Payme' : 'Naqd'} / ${o.payment_status}`)),
          el('div', { class: 'row' }, el('span', {}, 'Mijoz'), el('span', { class: 'v' }, `${o.address.name}`)),
          el('div', { class: 'row' }, el('span', {}, 'Telefon'), el('a', { href: 'tel:' + o.address.phone }, o.address.phone)),
          el('div', { class: 'row' }, el('span', {}, 'Manzil'), el('span', { class: 'v', style: 'text-align:right' }, o.address.address)),
          o.address.note ? el('div', { class: 'row' }, el('span', {}, "Mo'ljal"), el('span', { class: 'v' }, o.address.note)) : null,
          o.address.lat ? el('a', { href: `https://maps.google.com/?q=${Number(o.address.lat)},${Number(o.address.lng)}`, target: '_blank' }, "📍 Xaritada ko'rish") : null,
          o.comment ? el('div', { class: 'note' }, 'Izoh: ' + o.comment) : null),
        el('div', { class: 'box' }, el('h3', {}, 'Mahsulotlar'),
          ...o.items.map((it) => el('div', { class: 'row' }, el('span', {}, `${it.title} × ${it.qty}`), el('span', { class: 'v' }, fmt(it.price * it.qty)))),
          el('div', { class: 'row' }, el('span', {}, 'Yetkazib berish'), el('span', { class: 'v' }, fmt(o.delivery_fee))),
          el('div', { class: 'row total' }, el('span', {}, 'Jami'), el('span', { class: 'v' }, fmt(o.total)))),
        open_ && o.status !== 'awaiting_payment' ? el('div', { class: 'two' },
          el('button', { class: 'btn outline', onclick: () => act('status', { status: 'in_progress' }) }, '👨‍🍳 Tayyorlanmoqda'),
          el('button', { class: 'btn outline', onclick: () => act('status', { status: 'delivering' }) }, "🚚 Yo'lda"),
          el('button', { class: 'btn', onclick: () => act('status', { status: 'done' }) }, '✅ Yetkazildi'),
          el('button', { class: 'btn outline', style: 'color:var(--danger)', onclick: () => { if (confirm('Bekor qilinsinmi? Mahsulotlar omborga qaytadi.')) act('status', { status: 'cancelled' }); } }, '❌ Bekor')) : null,
        o.payment_method === 'cash' && o.payment_status === 'unpaid' && o.status !== 'cancelled'
          ? el('button', { class: 'btn', style: 'margin-top:10px', onclick: () => act('cash-paid') }, "💵 Naqd to'landi") : null);
    },

    async products(q = '') {
      await loadCats();
      const { products, total } = await api('/products?q=' + encodeURIComponent(q));
      const search = el('input', { value: q, placeholder: 'Nomi yoki shtrix-kod' });
      search.addEventListener('keydown', (e) => { if (e.key === 'Enter') open('products', search.value.trim()); });
      view.replaceChildren(
        el('label', { class: 'search', style: 'margin-bottom:10px' }, search),
        el('button', { class: 'btn', style: 'margin-bottom:12px', onclick: () => open('product', null) }, "+ Yangi mahsulot"),
        el('div', { class: 'note', style: 'margin:0 0 8px' }, `Jami: ${total}`),
        ...products.map((p) => el('div', { class: 'li' + (p.active ? '' : ' off'), onclick: () => open('product', p) },
          p.image_url ? el('img', { src: p.image_url, alt: '' }) : el('img', { alt: '' }),
          el('div', { class: 'grow' }, el('b', {}, p.name), el('small', {}, `${fmt(p.price)} · ${p.stock} ta${p.ikpu_code ? '' : ' · ⚠️ MXIK yo\'q'}`)))));
    },

    async product(p) {
      current = 'products'; tabs();
      if (!cats.length) await loadCats();
      p = p || { active: true, vat_percent: 12, stock: 0, sort: 0 };
      const f = {
        name: input('Nomi *', p.name, { maxlength: 200 }),
        category_id: select('Turkum', cats.map((c) => [c.id, c.name]), p.category_id),
        price: num("Narx (so'm) *", p.price),
        stock: num('Omborda (dona) *', p.stock),
        image_url: imagePicker('Rasm', p.image_url),
        description: input('Tavsif', p.description, { maxlength: 2000 }),
        barcode: input('Shtrix-kod', p.barcode, { maxlength: 32 }),
        ikpu_code: input('MXIK (ИКПУ) kodi — 17 raqam', p.ikpu_code, { maxlength: 17, inputmode: 'numeric' }),
        package_code: input('Qadoq kodi (package_code)', p.package_code, { maxlength: 32 }),
        units: num("O'lchov birligi kodi (units)", p.units),
        vat_percent: num('QQS %', p.vat_percent),
        sort: num('Tartib raqami', p.sort),
        active: check("Do'konda ko'rinadi", p.active),
      };
      const save = el('button', { class: 'btn' }, 'Saqlash');
      save.addEventListener('click', async () => {
        const body = Object.fromEntries(Object.entries(f).map(([k, v]) => [k, v.get()]));
        for (const k of ['description', 'barcode', 'package_code']) if (!body[k]) body[k] = null;
        if (!body.ikpu_code) body.ikpu_code = null;
        if (!body.name || !body.price || body.stock == null) return toast("Nomi, narx va ombordagi sonini kiriting", true);
        save.disabled = true;
        try {
          await api('/products' + (p.id ? '/' + p.id : ''), { method: p.id ? 'PUT' : 'POST', body });
          toast('Saqlandi'); open('products');
        } catch (e) { toast('Xato: ' + e.message, true); save.disabled = false; }
      });
      view.replaceChildren(
        el('button', { class: 'btn ghost', style: 'justify-content:flex-start;padding:0', onclick: () => open('products') }, '← Orqaga'),
        el('div', { class: 'box' }, el('h3', {}, p.id ? 'Mahsulotni tahrirlash' : 'Yangi mahsulot'),
          f.name.node, f.category_id.node, el('div', { class: 'two' }, f.price.node, f.stock.node), f.image_url.node, f.description.node, f.barcode.node,
          el('h3', { style: 'margin-top:8px' }, "Fiskal chek (Payme uchun majburiy)"),
          f.ikpu_code.node, f.package_code.node, el('div', { class: 'two' }, f.units.node, f.vat_percent.node),
          el('div', { class: 'note', style: 'margin-bottom:12px' }, 'MXIK va qadoq kodini tasnif.soliq.uz saytidan oling.'),
          f.sort.node, f.active.node, save),
        p.id ? el('button', { class: 'btn ghost', style: 'color:var(--danger)', onclick: async () => { if (confirm('Mahsulot yashirilsinmi?')) { await api('/products/' + p.id, { method: 'DELETE' }); toast('Yashirildi'); open('products'); } } }, 'Mahsulotni yashirish') : null);
    },

    async categories() {
      await loadCats();
      const edit = (c) => {
        c = c || { active: true, sort: 0 };
        const f = { name: input('Nomi *', c.name, { maxlength: 80 }), subtitle: input('Qisqa izoh', c.subtitle, { maxlength: 120 }), sort: num('Tartib', c.sort), active: check("Ko'rinadi", c.active) };
        const save = el('button', { class: 'btn' }, 'Saqlash');
        save.addEventListener('click', async () => {
          const body = { name: f.name.get(), subtitle: f.subtitle.get() || null, sort: f.sort.get() || 0, active: f.active.get() };
          if (!body.name) return toast('Nomini kiriting', true);
          try { await api('/categories' + (c.id ? '/' + c.id : ''), { method: c.id ? 'PUT' : 'POST', body }); toast('Saqlandi'); open('categories'); } catch (e) { toast(e.message, true); }
        });
        view.replaceChildren(el('button', { class: 'btn ghost', style: 'justify-content:flex-start;padding:0', onclick: () => open('categories') }, '← Orqaga'),
          el('div', { class: 'box' }, f.name.node, f.subtitle.node, f.sort.node, f.active.node, save),
          c.id ? el('button', { class: 'btn ghost', style: 'color:var(--danger)', onclick: async () => { if (confirm("Turkum o'chirilsinmi? Mahsulotlar turkumsiz qoladi.")) { await api('/categories/' + c.id, { method: 'DELETE' }); open('categories'); } } }, "O'chirish") : null);
      };
      view.replaceChildren(el('button', { class: 'btn', style: 'margin-bottom:12px', onclick: () => edit(null) }, '+ Yangi turkum'),
        ...cats.map((c) => el('div', { class: 'li' + (c.active ? '' : ' off'), onclick: () => edit(c) }, el('div', { class: 'grow' }, el('b', {}, c.name), el('small', {}, c.subtitle || '')))));
    },

    async stories() {
      const { stories } = await api('/stories');
      const { products } = await api('/products');
      const edit = (s) => {
        s = s || { active: true, sort: 0, slides: [] };
        const f = {
          title: input('Sarlavha *', s.title, { maxlength: 60 }),
          product_id: select('Mahsulot ("Sotib olish" tugmasi uchun)', products.map((p) => [p.id, p.name]), s.product_id),
          slides: multiImagePicker('Slaydlar (tik rasmlar, 9:16, 10 tagacha)', s.slides),
          sort: num('Tartib', s.sort), active: check("Ko'rinadi", s.active),
        };
        const save = el('button', { class: 'btn' }, 'Saqlash');
        save.addEventListener('click', async () => {
          const body = { title: f.title.get(), product_id: f.product_id.get(), slides: f.slides.get(), sort: f.sort.get() || 0, active: f.active.get() };
          if (!body.title) return toast('Sarlavhani kiriting', true);
          if (!body.slides.length && !body.product_id) return toast('Kamida bitta rasm yuklang yoki mahsulot tanlang', true);
          try { await api('/stories' + (s.id ? '/' + s.id : ''), { method: s.id ? 'PUT' : 'POST', body }); toast('Saqlandi'); open('stories'); } catch (e) { toast(e.message, true); }
        });
        view.replaceChildren(el('button', { class: 'btn ghost', style: 'justify-content:flex-start;padding:0', onclick: () => open('stories') }, '← Orqaga'),
          el('div', { class: 'box' }, f.title.node, f.product_id.node, f.slides.node, f.sort.node, f.active.node, save),
          s.id ? el('button', { class: 'btn ghost', style: 'color:var(--danger)', onclick: async () => { if (confirm("O'chirilsinmi?")) { await api('/stories/' + s.id, { method: 'DELETE' }); open('stories'); } } }, "O'chirish") : null);
      };
      view.replaceChildren(
        el('div', { class: 'note', style: 'margin:0 0 10px' }, "Istoriya qo'shilmasa, mini ilovada eng yangi mahsulotlar avtomatik istoriya bo'lib chiqadi."),
        el('button', { class: 'btn', style: 'margin-bottom:12px', onclick: () => edit(null) }, '+ Yangi istoriya'),
        ...stories.map((s) => el('div', { class: 'li' + (s.active ? '' : ' off'), onclick: () => edit(s) },
          s.slides[0] ? el('img', { src: s.slides[0], alt: '' }) : el('img', { alt: '' }),
          el('div', { class: 'grow' }, el('b', {}, s.title), el('small', {}, `${s.slides.length} slayd${s.products ? ' · ' + s.products.name : ''}`)))));
    },

    async banners() {
      await loadCats();
      const { banners } = await api('/banners');
      const edit = (b) => {
        b = b || { active: true, sort: 0 };
        const f = { image_url: imagePicker('Rasm * (2.4:1 nisbat)', b.image_url), title: input('Sarlavha', b.title, { maxlength: 120 }), link_category: select('Bosilganda ochiladigan turkum', cats.map((c) => [c.id, c.name]), b.link_category), sort: num('Tartib', b.sort), active: check("Ko'rinadi", b.active) };
        const save = el('button', { class: 'btn' }, 'Saqlash');
        save.addEventListener('click', async () => {
          const body = { image_url: f.image_url.get(), title: f.title.get() || null, link_category: f.link_category.get(), sort: f.sort.get() || 0, active: f.active.get() };
          if (!body.image_url) return toast('Rasm yuklang', true);
          try { await api('/banners' + (b.id ? '/' + b.id : ''), { method: b.id ? 'PUT' : 'POST', body }); toast('Saqlandi'); open('banners'); } catch (e) { toast(e.message, true); }
        });
        view.replaceChildren(el('button', { class: 'btn ghost', style: 'justify-content:flex-start;padding:0', onclick: () => open('banners') }, '← Orqaga'),
          el('div', { class: 'box' }, f.image_url.node, f.title.node, f.link_category.node, f.sort.node, f.active.node, save),
          b.id ? el('button', { class: 'btn ghost', style: 'color:var(--danger)', onclick: async () => { if (confirm("O'chirilsinmi?")) { await api('/banners/' + b.id, { method: 'DELETE' }); open('banners'); } } }, "O'chirish") : null);
      };
      view.replaceChildren(el('button', { class: 'btn', style: 'margin-bottom:12px', onclick: () => edit(null) }, '+ Yangi banner'),
        ...banners.map((b) => el('div', { class: 'li' + (b.active ? '' : ' off'), onclick: () => edit(b) }, el('img', { src: b.image_url, alt: '' }), el('div', { class: 'grow' }, el('b', {}, b.title || 'Banner')))));
    },

    async settings() {
      const { settings: s } = await api('/settings');
      const f = {
        store_name: input("Do'kon nomi", s.store_name), support_phone: input('Yordam telefoni', s.support_phone, { type: 'tel' }),
        min_order: num("Minimal buyurtma (so'm)", s.min_order),
        delivery_base_fee: num("Yetkazish: bazaviy narx (so'm)", s.delivery_base_fee),
        delivery_per_km: num("Yetkazish: har km uchun (so'm)", s.delivery_per_km),
        free_delivery_from: num("Bepul yetkazish — shu summadan (0 = yo'q)", s.free_delivery_from),
        max_delivery_km: num('Maksimal masofa (km)', s.max_delivery_km),
        store_lat: num("Do'kon kengligi (lat)", s.store_lat, { step: 'any' }),
        store_lng: num("Do'kon uzunligi (lng)", s.store_lng, { step: 'any' }),
        cash_enabled: check("Naqd to'lov yoqilgan", s.cash_enabled),
        payme_enabled: check('Payme yoqilgan', s.payme_enabled),
      };
      const save = el('button', { class: 'btn' }, 'Saqlash');
      save.addEventListener('click', async () => {
        const body = Object.fromEntries(Object.entries(f).map(([k, v]) => [k, v.get()]));
        for (const k of ['min_order', 'delivery_base_fee', 'delivery_per_km', 'free_delivery_from', 'max_delivery_km']) body[k] = body[k] || 0;
        try { await api('/settings', { method: 'PUT', body }); toast('Saqlandi'); } catch (e) { toast('Xato: ' + e.message, true); }
      });
      view.replaceChildren(el('div', { class: 'box' }, ...Object.values(f).map((x) => x.node),
        el('div', { class: 'note', style: 'margin-bottom:12px' }, "Do'kon koordinatalari kiritilsa, yetkazish narxi masofaga qarab hisoblanadi. Koordinatani Google Maps'da do'koningiz ustiga bosib olishingiz mumkin."),
        save));
    },
  };

  async function boot() {
    if (TG) { TG.ready(); TG.expand(); }
    if (!initData) return gate();
    try { await api('/me'); } catch { return; }
    open('orders');
  }
  boot();
})();
