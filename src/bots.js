'use strict';
const { config } = require('./config');
const { tg, webhookSecret } = require('./telegram');
const { db } = require('./db');

function appButton(text = config.storeName) {
  return { inline_keyboard: [[{ text: `🛒 ${text}`, web_app: { url: config.publicUrl } }]] };
}

const WELCOME = (lang) => (lang === 'ru' ? [
  `Добро пожаловать в бот <b>${config.storeName}</b>!`,
  '',
  `Через этот бот можно открыть мини-приложение ${config.storeName}.`,
  '',
  'Основные команды:',
  '/start — запустить бота',
  '/menu — открыть мини-приложение',
  '/help — показать эту справку',
] : [
  `<b>${config.storeName}</b> botiga xush kelibsiz!`,
  '',
  `Bu bot orqali ${config.storeName} mini ilovasini ochishingiz mumkin.`,
  '',
  'Asosiy buyruqlar:',
  '/start — botni boshlash',
  '/menu — mini ilovani ochish',
  '/help — ushbu qo\'llanmani qayta ko\'rsatish',
]).join('\n');

async function handleCustomerUpdate(update) {
  const msg = update.message;
  if (!msg || msg.chat?.type !== 'private' || !msg.from) return;
  const text = (msg.text || '').trim();

  // foydalanuvchini ro'yxatga olamiz
  try {
    await db().from('users').upsert({
      telegram_id: msg.from.id,
      first_name: (msg.from.first_name || '').slice(0, 64),
      username: (msg.from.username || '').slice(0, 64) || null,
      updated_at: new Date().toISOString(),
    }, { onConflict: 'telegram_id' });
  } catch (_) { /* ignore */ }

  let lang = 'uz';
  try {
    const { data } = await db().from('users').select('lang,created_at').eq('telegram_id', msg.from.id).maybeSingle();
    if (data && data.lang === 'ru') lang = 'ru';
    else if (data && Date.now() - new Date(data.created_at).getTime() < 10_000 && /^ru/.test(msg.from.language_code || '')) {
      lang = 'ru';
      await db().from('users').update({ lang: 'ru' }).eq('telegram_id', msg.from.id);
    }
  } catch (_) { /* ignore */ }
  const ru = lang === 'ru';

  if (text.startsWith('/start') || text === '/help') {
    return tg(config.botToken, 'sendMessage', { chat_id: msg.chat.id, text: WELCOME(lang), parse_mode: 'HTML', reply_markup: appButton() });
  }
  if (text === '/menu') {
    return tg(config.botToken, 'sendMessage', { chat_id: msg.chat.id, text: ru ? 'Открыть мини-приложение:' : 'Mini ilovani ochish:', reply_markup: appButton(ru ? 'Открыть' : 'Ochish') });
  }
  return tg(config.botToken, 'sendMessage', { chat_id: msg.chat.id, text: ru ? 'Чтобы сделать заказ, откройте мини-приложение 👇' : 'Buyurtma berish uchun mini ilovani oching 👇', reply_markup: appButton() });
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
      drop_pending_updates: false,
    });
    await tg(config.botToken, 'setChatMenuButton', {
      menu_button: { type: 'web_app', text: config.storeName, web_app: { url: config.publicUrl } },
    });
    await tg(config.botToken, 'setMyCommands', {
      commands: [
        { command: 'start', description: 'Botni boshlash' },
        { command: 'menu', description: 'Mini ilovani ochish' },
        { command: 'help', description: 'Qo\'llanma' },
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
    // Admin bot hamma uchun buyruqlarsiz va tavsifsiz — faqat adminlarga buyruqlar ko'rinadi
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
