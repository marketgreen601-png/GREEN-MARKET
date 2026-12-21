'use strict';
const { config } = require('./config');
const { tg, webhookSecret } = require('./telegram');
const { db } = require('./db');

function appButton(text = config.storeName) {
  return { inline_keyboard: [[{ text: `🛒 ${text}`, web_app: { url: config.publicUrl } }]] };
}

const WELCOME = () => [
  `<b>${config.storeName}</b> botiga xush kelibsiz!`,
  '',
  `Bu bot orqali ${config.storeName} mini ilovasini ochishingiz mumkin.`,
  '',
  'Asosiy buyruqlar:',
  '/start — botni boshlash',
  '/menu — mini ilovani ochish',
  '/help — ushbu qo\'llanmani qayta ko\'rsatish',
].join('\n');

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

  if (text.startsWith('/start') || text === '/help') {
    return tg(config.botToken, 'sendMessage', { chat_id: msg.chat.id, text: WELCOME(), parse_mode: 'HTML', reply_markup: appButton() });
  }
  if (text === '/menu') {
    return tg(config.botToken, 'sendMessage', { chat_id: msg.chat.id, text: 'Mini ilovani ochish:', reply_markup: appButton('Ochish') });
  }
  return tg(config.botToken, 'sendMessage', { chat_id: msg.chat.id, text: 'Buyurtma berish uchun mini ilovani oching 👇', reply_markup: appButton() });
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
