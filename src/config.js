'use strict';
// Barcha sozlamalar faqat muhit o'zgaruvchilaridan (Render → Environment) o'qiladi.
// Hech qanday token yoki kalit kodga yozilmaydi.

const env = (k, d = '') => (process.env[k] ?? d).toString().trim();

const config = {
  port: parseInt(env('PORT', '3000'), 10),
  publicUrl: env('PUBLIC_URL').replace(/\/+$/, ''),

  botToken: env('BOT_TOKEN'),
  adminBotToken: env('ADMIN_BOT_TOKEN'),
  adminIds: env('ADMIN_IDS')
    .split(',')
    .map((s) => s.trim())
    .filter((s) => /^\d+$/.test(s))
    .map(Number),
  adminPassword: env('ADMIN_PASSWORD'),
  adminSessionHours: parseInt(env('ADMIN_SESSION_HOURS', '12'), 10),

  supabaseUrl: env('SUPABASE_URL'),
  supabaseSecretKey: env('SUPABASE_SECRET_KEY'),

  paymeMerchantId: env('PAYME_MERCHANT_ID'),
  paymeKey: env('PAYME_KEY'),
  paymeTestMode: env('PAYME_TEST_MODE', 'true') === 'true',
  paymeAllowedIps: env('PAYME_ALLOWED_IPS')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean),

  storeName: env('STORE_NAME', 'GREEN MARKET'),
  // Yandex Maps JS API kaliti brauzerda ochiq bo'ladi — kabinetda domen bo'yicha cheklang
  yandexMapsKey: env('YANDEX_MAPS_KEY'),
  yandexGeocoderKey: env('YANDEX_GEOCODER_KEY'),
  yandexDeliveryToken: env('YANDEX_DELIVERY_TOKEN'),
  yandexTaxiClid: env('YANDEX_TAXI_CLID'),
  yandexTaxiKey: env('YANDEX_TAXI_APIKEY'),
};

config.paymeCheckoutUrl = config.paymeTestMode
  ? 'https://checkout.test.paycom.uz'
  : 'https://checkout.paycom.uz';

function missing() {
  const req = ['PUBLIC_URL', 'BOT_TOKEN', 'ADMIN_BOT_TOKEN', 'ADMIN_IDS', 'ADMIN_PASSWORD',
    'SUPABASE_URL', 'SUPABASE_SECRET_KEY', 'PAYME_MERCHANT_ID', 'PAYME_KEY'];
  return req.filter((k) => !env(k));
}

module.exports = { config, missing };
