'use strict';
const { config } = require('./config');
const { tg, webhookSecret } = require('./telegram');
const { db } = require('./db');
const { reverseGeocode } = require('./geocode');

const T = {
  uz: {
    welcome: (n) => [
      `<b>${n}</b> botiga xush kelibsiz! 🛒`,
      '',
      `Bu bot orqali ${n} mini ilovasidan buyurtma berishingiz mumkin.`,
      '',
      '/menu — mini ilovani ochish',
      '/location — yetkazib berish manzilini yangilash',
      '/help — qo\'llanma',
    ].join('\n'),
    ask_phone: "Buyurtmalar bo'yicha siz bilan bog'lanishimiz uchun telefon raqamingizni yuboring 👇",
    btn_phone: '📱 Telefon raqamni yuborish',
    not_yours: "Iltimos, aynan o'zingizning raqamingizni pastdagi tugma orqali yuboring.",
    phone_ok: '✅ Raqamingiz saqlandi.',
    ask_loc: "Endi yetkazib berish manzilingizni yuboring — uyda turib pastdagi tugmani bosing. Shunda buyurtma berganda manzil yozish shart bo'lmaydi 👇",
    btn_loc: '📍 Joylashuvni yuborish',
    btn_skip: "⏭ Keyinroq",
    loc_ok: (a) => `✅ Manzil saqlandi:\n<b>${a}</b>\n\nKerak bo'lsa, ilovada xonadon va podyezdni qo'shishingiz mumkin.`,
    loc_fail: "✅ Joylashuv saqlandi. Ilovani ochganingizda ko'cha va uy raqami xaritadan avtomatik aniqlanadi.",
    open: 'Xarid qilish uchun ilovani oching 👇',
    open_btn: 'Ochish',
    need_phone_first: 'Avval telefon raqamingizni yuboring 👇',
  },
  ru: {
    welcome: (n) => [
      `Добро пожаловать в <b>${n}</b>! 🛒`,
      '',
      `Через этот бот можно заказывать в мини-приложении ${n}.`,
      '',
      '/menu — открыть мини-приложение',
      '/location — обновить адрес доставки',
      '/help — справка',
    ].join('\n'),
    ask_phone: 'Отправьте номер телефона, чтобы мы могли связаться с вами по заказам 👇',
    btn_phone: '📱 Отправить номер',
    not_yours: 'Пожалуйста, отправьте именно свой номер кнопкой ниже.',
    phone_ok: '✅ Номер сохранён.',
    ask_loc: 'Теперь отправьте адрес доставки — нажмите кнопку ниже, находясь дома. Тогда при заказе адрес вводить не нужно 👇',
    btn_loc: '📍 Отправить местоположение',
    btn_skip: '⏭ Позже',
    loc_ok: (a) => `✅ Адрес сохранён:\n<b>${a}</b>\n\nПри необходимости добавьте квартиру и подъезд в приложении.`,
    loc_fail: '✅ Местоположение сохранено. Улица и дом определятся по карте автоматически, когда вы откроете приложение.',
    open: 'Откройте приложение для покупок 👇',
    open_btn: 'Открыть',
    need_phone_first: 'Сначала отправьте номер телефона 👇',
  },
};

const appButton = (text = config.storeName) => ({ inline_keyboard: [[{ text: `🛒 ${text}`, web_app: { url: config.publicUrl } }]] });
const send = (chat_id, text, extra = {}) => tg(config.botToken, 'sendMessage', { chat_id, text, parse_mode: 'HTML', ...extra });

const phoneKb = (L) => ({ keyboard: [[{ text: L.btn_phone, request_contact: true }]], resize_keyboard: true, one_time_keyboard: true });
const locKb = (L) => ({ keyboard: [[{ text: L.btn_loc, request_location: true }], [{ text: L.btn_skip }]], resize_keyboard: true, one_time_keyboard: true });

async function finish(chatId, L) {
  await send(chatId, L.welcome(config.storeName), { reply_markup: { remove_keyboard: true } });
  await send(chatId, L.open, { reply_markup: appButton() });
}

function normPhone(p) {
  const d = String(p || '').replace(/[^\d]/g, '');
  return d.length >= 9 && d.length <= 15 ? '+' + d : null;
}

// har bir foydalanuvchiga daqiqasiga ko'pi bilan 20 ta xabar (spam/DoS himoyasi)
const hits = new Map();
setInterval(() => hits.clear(), 60_000).unref();
function tooMany(id) {
  const n = (hits.get(id) || 0) + 1;
  hits.set(id, n);
  return n > 20;
}

async function handleCustomerUpdate(update) {
  const msg = update.message;
  if (!msg || msg.chat?.type !== 'private' || !msg.from || msg.from.is_bot) return;
  if (tooMany(msg.from.id)) return;
  const from = msg.from;
  const text = (msg.text || '').trim();

  const { data: user } = await db().from('users').upsert({
    telegram_id: from.id,
    first_name: (from.first_name || '').slice(0, 64),
    last_name: (from.last_name || '').slice(0, 64) || null,
    username: (from.username || '').slice(0, 64) || null,
    language_code: (from.language_code || '').slice(0, 8) || null,
    updated_at: new Date().toISOString(),
  }, { onConflict: 'telegram_id' }).select().single();
  if (!user || user.is_blocked) return;

  let lang = user.lang;
  if (Date.now() - new Date(user.created_at).getTime() < 10_000 && /^ru/.test(from.language_code || '')) {
    lang = 'ru';
    await db().from('users').update({ lang }).eq('telegram_id', from.id);
  }
  const L = T[lang === 'ru' ? 'ru' : 'uz'];

  // ---- Telefon raqam ----
  if (msg.contact) {
    if (msg.contact.user_id !== from.id) return send(msg.chat.id, L.not_yours, { reply_markup: phoneKb(L) });
    const phone = normPhone(msg.contact.phone_number);
    if (!phone) return send(msg.chat.id, L.not_yours, { reply_markup: phoneKb(L) });
    await db().from('users').update({ phone, phone_verified: true }).eq('telegram_id', from.id);
    await send(msg.chat.id, L.phone_ok);
    return send(msg.chat.id, L.ask_loc, { reply_markup: locKb(L) });
  }

  // ---- Geolokatsiya ----
  if (msg.location) {
    if (!user.phone) return send(msg.chat.id, L.need_phone_first, { reply_markup: phoneKb(L) });
    const { latitude: lat, longitude: lng } = msg.location;
    if (typeof lat !== 'number' || typeof lng !== 'number') return;
    const text2 = await reverseGeocode(lat, lng, lang);
    const name = [user.first_name, user.last_name].filter(Boolean).join(' ').slice(0, 80) || 'Mijoz';
    const addressText = text2 || `📍 ${lat.toFixed(5)}, ${lng.toFixed(5)}`;
    await db().from('addresses').update({ is_default: false }).eq('user_id', from.id);
    // botdan kelgan avvalgi manzil bo'lsa — yangilaymiz, aks holda yangisini qo'shamiz
    const { data: old } = await db().from('addresses').select('id').eq('user_id', from.id).eq('source', 'telegram').limit(1);
    const row = { user_id: from.id, name, phone: user.phone, address: addressText, lat, lng, is_default: true, note: null, source: 'telegram' };
    if (old && old.length) await db().from('addresses').update(row).eq('id', old[0].id);
    else {
      const { data: cnt } = await db().from('addresses').select('id').eq('user_id', from.id);
      if (cnt && cnt.length >= 10) await db().from('addresses').delete().eq('id', cnt[cnt.length - 1].id);
      await db().from('addresses').insert(row);
    }
    await send(msg.chat.id, text2 ? L.loc_ok(text2.replace(/[<>&]/g, '')) : L.loc_fail, { reply_markup: { remove_keyboard: true } });
    return send(msg.chat.id, L.open, { reply_markup: appButton() });
  }

  if (text === T.uz.btn_skip || text === T.ru.btn_skip) return finish(msg.chat.id, L);

  if (text.startsWith('/start') || text === '/help') {
    if (!user.phone_verified) {
      await send(msg.chat.id, L.welcome(config.storeName));
      return send(msg.chat.id, L.ask_phone, { reply_markup: phoneKb(L) });
    }
    return finish(msg.chat.id, L);
  }
  if (text === '/location') {
    if (!user.phone_verified) return send(msg.chat.id, L.need_phone_first, { reply_markup: phoneKb(L) });
    return send(msg.chat.id, L.ask_loc, { reply_markup: locKb(L) });
  }
  if (text === '/menu') return send(msg.chat.id, L.open, { reply_markup: appButton(L.open_btn) });
  if (!user.phone_verified) return send(msg.chat.id, L.ask_phone, { reply_markup: phoneKb(L) });
  return send(msg.chat.id, L.open, { reply_markup: appButton() });
}

/** Ishga tushganda webhook'lar va menyu tugmalarini sozlaydi */
async function setupBots() {
  if (!config.publicUrl) return console.warn('[bots] PUBLIC_URL yo\'q — webhook o\'rnatilmadi');

  if (config.botToken) {
    const s = webhookSecret(config.botToken);
    await tg(config.botToken, 'setWebhook', {
      url: `${config.publicUrl}/tg/customer/${s}`,
      secret_token: s,
      allowed_updates: ['message'],
      max_connections: 40,
    });
    await tg(config.botToken, 'setChatMenuButton', {
      menu_button: { type: 'web_app', text: config.storeName, web_app: { url: config.publicUrl } },
    });
    await tg(config.botToken, 'setMyCommands', {
      commands: [
        { command: 'start', description: 'Botni boshlash' },
        { command: 'menu', description: 'Mini ilovani ochish' },
        { command: 'location', description: 'Manzilni yangilash' },
        { command: 'help', description: "Qo'llanma" },
      ],
    });
    await tg(config.botToken, 'setMyCommands', {
      language_code: 'ru',
      commands: [
        { command: 'start', description: 'Запустить бота' },
        { command: 'menu', description: 'Открыть мини-приложение' },
        { command: 'location', description: 'Обновить адрес' },
        { command: 'help', description: 'Справка' },
      ],
    });
  }

  if (config.adminBotToken) {
    const s = webhookSecret(config.adminBotToken);
    await tg(config.adminBotToken, 'setWebhook', {
      url: `${config.publicUrl}/tg/admin/${s}`,
      secret_token: s,
      allowed_updates: ['message', 'callback_query'],
    });
    await tg(config.adminBotToken, 'deleteMyCommands', {});
    await tg(config.adminBotToken, 'setMyDescription', { description: '' });
    await tg(config.adminBotToken, 'setMyShortDescription', { short_description: '' });
    for (const id of config.adminIds) {
      await tg(config.adminBotToken, 'setMyCommands', {
        scope: { type: 'chat', chat_id: id },
        commands: [
          { command: 'start', description: 'Kirish' },
          { command: 'orders', description: 'Faol buyurtmalar' },
          { command: 'logout', description: 'Chiqish' },
        ],
      });
    }
  }
  console.log('[bots] webhooks configured');
}

module.exports = { handleCustomerUpdate, setupBots };
