# GREEN MARKET — Telegram mini ilova

Oziq-ovqat do'koni uchun Telegram mini ilova, parol bilan himoyalangan admin bot va Payme integratsiyasi.

**Texnologiyalar:** Node.js 20 + Express (Render), Supabase (Postgres + Storage), Telegram Bot API, Payme Merchant API.

## Tuzilishi

```
src/server.js     — HTTP server, xavfsizlik sarlavhalari, rate-limit, webhooklar
src/api.js        — mini ilova API (har so'rov Telegram initData imzosi bilan tekshiriladi)
src/admin.js      — admin bot (parol, bloklash) va admin panel API
src/payme.js      — Payme JSON-RPC: CheckPerformTransaction, CreateTransaction, PerformTransaction,
                    CancelTransaction, CheckTransaction, GetStatement
src/orders.js     — narxlash, yetkazish narxi, bildirishnomalar
src/receipt.js    — QR kodli chek sahifasi (/r/<token>)
public/           — mini ilova (index.html) va admin panel (admin.html)
supabase/schema.sql — ma'lumotlar bazasi sxemasi
```

## Render → Environment

| Kalit | Qiymat | Maxfiymi |
|---|---|---|
| `PUBLIC_URL` | `https://<servis-nomi>.onrender.com` | yo'q |
| `ADMIN_IDS` | admin Telegram ID'lari, vergul bilan | yo'q |
| `SUPABASE_URL` | `https://<ref>.supabase.co` | yo'q |
| `PAYME_MERCHANT_ID` | Payme kassa ID | yo'q |
| `PAYME_TEST_MODE` | `true` (sinov) / `false` (asosiy) | yo'q |
| `BOT_TOKEN` | mijoz boti tokeni (BotFather) | **HA** |
| `ADMIN_BOT_TOKEN` | admin boti tokeni | **HA** |
| `ADMIN_PASSWORD` | admin bot paroli (kamida 12 belgi) | **HA** |
| `SUPABASE_SECRET_KEY` | Supabase → Settings → API Keys → secret | **HA** |
| `PAYME_KEY` | Payme kassa kaliti (test yoki asosiy) | **HA** |
| `YANDEX_MAPS_KEY` | Yandex Maps JS API kaliti (brauzerda ko'rinadi, kabinetda domen bilan cheklang) | qisman |

Maxfiy qiymatlar faqat Render'da turadi — kodga, GitHub'ga yoki chatga yozilmaydi.

## Payme Business kabinetida

1. Kassa → Sozlamalar → **Endpoint URL:** `https://<servis-nomi>.onrender.com/payme`
2. **Account** maydoni: `order_id`
3. Avval test kassada (`PAYME_TEST_MODE=true`, test kalit) test.paycom.uz orqali barcha metodlarni sinang, so'ng asosiy kalitga o'ting.

## Admin bot

- Faqat `ADMIN_IDS` dagi foydalanuvchilarga javob beradi — begonalarga bot umuman javob qaytarmaydi.
- `/start` → parol so'raydi, parolli xabar chatdan darhol o'chiriladi.
- 5 marta noto'g'ri parol → 30 daqiqaga blok. Sessiya 12 soat.
- BotFather'da: `/setjoingroups` → Disable, `/setprivacy` → Enable. Bot username'ini hech kimga bermang.

## Xavfsizlik

- Supabase'dagi barcha jadvallarda RLS yoqilgan va ochiq siyosat yo'q; bazaga faqat server kiradi.
- Narxlar va zaxira faqat serverda hisoblanadi; buyurtma atomik `place_order` funksiyasi bilan yaratiladi.
- Telegram webhook'lari `secret_token` bilan, Payme `Basic` avtorizatsiya bilan (timing-safe) tekshiriladi.
- Helmet (CSP, HSTS), rate-limit, so'rov hajmi cheklovlari, zod validatsiya, rasm fayllarini magic-bytes bo'yicha tekshirish.
- To'lanmagan Payme buyurtmalari 30 daqiqadan keyin avtomatik bekor bo'ladi va zaxira qaytariladi.
- Admin: faqat ruxsat etilgan ID + parol, 5 xato → 30 daqiqa blok, kirish va bloklanish haqida barcha adminlarga xabar, admin panel ma'lumoti 6 soatdan eski bo'lsa rad etiladi.
- Mijoz boti: bitta foydalanuvchidan daqiqasiga 20 tadan ortiq xabar e'tiborsiz qoldiriladi.
- Permissions-Policy: faqat kamera va joylashuv (o'z saytimiz uchun).
- Bog'liqliklar `npm audit` bilan tekshirilgan (0 zaiflik).

## Lokal ishga tushirish

```
npm install
npm test
npm start
```
