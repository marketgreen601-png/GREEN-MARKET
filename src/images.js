'use strict';
/**
 * Rasmlarni telefon ekrani uchun optimallashtirish: EXIF bo'yicha buriladi,
 * uzun tomoni 1600 px gacha kichraytiriladi va WebP (sifat 84) ga o'tkaziladi.
 * Telefonda ko'zga farqi sezilmaydi, hajmi esa 3–4 MB dan ~100–250 KB ga tushadi.
 */
const sharp = require('sharp');
const { db } = require('./db');

sharp.cache(false);
sharp.concurrency(1);

const MAX_SIDE = 1600;

async function optimize(buf) {
  const out = await sharp(buf, { limitInputPixels: 50_000_000, failOn: 'error' })
    .rotate()
    .resize({ width: MAX_SIDE, height: MAX_SIDE, fit: 'inside', withoutEnlargement: true })
    .webp({ quality: 84, effort: 3 })
    .toBuffer();
  return { buf: out, mime: 'image/webp', ext: 'webp' };
}

/** Avval yuklangan katta rasmlarni bir marta siqib, havolalarni yangilaydi. */
async function migrateLargeImages() {
  const st = db().storage.from('media');
  const { data: top, error } = await st.list('', { limit: 1000 });
  if (error) throw error;
  let done = 0;
  for (const dir of top || []) {
    if (dir.id) continue; // fayl emas, papka kerak
    const { data: files } = await st.list(dir.name, { limit: 1000 });
    for (const f of files || []) {
      const size = Number(f.metadata?.size || 0);
      if (!f.id || size < 350_000 || /\.webp$/i.test(f.name)) continue;
      const oldPath = `${dir.name}/${f.name}`;
      try {
        const { data: blob, error: e1 } = await st.download(oldPath);
        if (e1) throw e1;
        const opt = await optimize(Buffer.from(await blob.arrayBuffer()));
        const newPath = oldPath.replace(/\.[a-z0-9]+$/i, '') + '.webp';
        const { error: e2 } = await st.upload(newPath, opt.buf, { contentType: opt.mime, upsert: true });
        if (e2) throw e2;
        const oldUrl = st.getPublicUrl(oldPath).data.publicUrl;
        const newUrl = st.getPublicUrl(newPath).data.publicUrl;
        for (const t of ['products', 'banners']) {
          await db().from(t).update({ image_url: newUrl }).eq('image_url', oldUrl);
        }
        await st.remove([oldPath]);
        done++;
        console.log(`[images] ${oldPath} ${Math.round(size / 1024)}KB -> ${Math.round(opt.buf.length / 1024)}KB`);
      } catch (e) { console.warn('[images] skip', oldPath, e.message); }
    }
  }
  return done;
}

module.exports = { optimize, migrateLargeImages };
