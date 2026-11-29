// npm run images
// Turns original site images in images-src/ into WebP in public/assets/images/:
//   images-src/*.{svg,png,jpg,jpeg,webp}            → hero/site images, longest side ≤ 1600 px (+ an 800 px copy)
//   images-src/categories/*.{svg,png,jpg,jpeg,webp} → 160 × 160 category icons (shown in 80 px circles)
// Also builds the PWA icons and the default social preview image in public/icons/.
import sharp from 'sharp';
import { readdir, mkdir, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SRC = path.join(root, 'images-src');
const OUT = path.join(root, 'public', 'assets', 'images');
const ICONS = path.join(root, 'public', 'icons');
const IMG = /\.(svg|png|jpe?g|webp)$/i;

await mkdir(OUT, { recursive: true });
await mkdir(path.join(OUT, 'categories'), { recursive: true });
await mkdir(ICONS, { recursive: true });

const kb = (b) => `${(b / 1024).toFixed(0)} KB`;

async function hero(file) {
  const name = path.basename(file).replace(IMG, '');
  const input = sharp(path.join(SRC, file), { density: 144 });
  for (const [suffix, size] of [['', 1400], ['-800', 800]]) {
    const buf = await input.clone().resize(size, size, { fit: 'inside', withoutEnlargement: false }).webp({ quality: 82, alphaQuality: 90, effort: 6 }).toBuffer();
    await writeFile(path.join(OUT, `${name}${suffix}.webp`), buf);
    console.log(`  ${name}${suffix}.webp  ${kb(buf.length)}`);
  }
}

async function category(file) {
  const name = path.basename(file).replace(IMG, '');
  const buf = await sharp(path.join(SRC, 'categories', file), { density: 144 })
    .resize(160, 160, { fit: 'cover' }).webp({ quality: 82 }).toBuffer();
  await writeFile(path.join(OUT, 'categories', `${name}.webp`), buf);
  console.log(`  categories/${name}.webp  ${kb(buf.length)}`);
}

// Brand mark for icons: placeholder until the merchant supplies a logo.
const mark = (size, maskable) => {
  const pad = maskable ? size * 0.2 : size * 0.12;
  const r = maskable ? 0 : size * 0.22;
  const inner = size - pad * 2;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}">
    <rect width="${size}" height="${size}" rx="${r}" fill="#0A7D3B"/>
    <circle cx="${size / 2}" cy="${size / 2}" r="${inner / 2}" fill="none" stroke="#FFFFFF" stroke-opacity="0.22" stroke-width="${size * 0.03}"/>
    <text x="50%" y="50%" dy="0.36em" text-anchor="middle" font-family="Helvetica, Arial, sans-serif" font-weight="800"
      font-size="${inner * 0.5}" fill="#FFFFFF" letter-spacing="${-size * 0.01}">NE</text>
  </svg>`;
};

async function icons() {
  for (const [file, size, maskable] of [['icon-192.png', 192, true], ['icon-512.png', 512, true], ['apple-touch-icon.png', 180, false]]) {
    const buf = await sharp(Buffer.from(mark(size, maskable))).png().toBuffer();
    await writeFile(path.join(ICONS, file), buf);
    console.log(`  icons/${file}  ${kb(buf.length)}`);
  }
  await writeFile(path.join(ICONS, 'favicon.svg'), mark(64, false));

  const og = `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630" viewBox="0 0 1200 630">
    <rect width="1200" height="630" fill="#0B0B0B"/>
    <circle cx="1040" cy="315" r="330" fill="#0A7D3B" opacity="0.18"/>
    <circle cx="1040" cy="315" r="220" fill="none" stroke="#0A7D3B" stroke-width="18" opacity="0.5"/>
    <text x="80" y="270" font-family="Helvetica, Arial, sans-serif" font-weight="800" font-size="96" fill="#3FCB7A">NEVER ENDS</text>
    <text x="84" y="340" font-family="Helvetica, Arial, sans-serif" font-weight="700" font-size="40" fill="#FFFFFF" letter-spacing="18">ENTERPRISE</text>
    <text x="84" y="440" font-family="Helvetica, Arial, sans-serif" font-weight="500" font-size="34" fill="#B9C4BC">Car engine radiators · Abossey Okai, Accra</text>
  </svg>`;
  const ogBuf = await sharp(Buffer.from(og)).jpeg({ quality: 82, mozjpeg: true }).toBuffer();
  await writeFile(path.join(ICONS, 'og-default.jpg'), ogBuf);
  console.log(`  icons/og-default.jpg  ${kb(ogBuf.length)}`);
}

console.log('Optimising images…');
if (existsSync(SRC)) {
  for (const f of (await readdir(SRC)).filter((f) => IMG.test(f))) await hero(f);
  if (existsSync(path.join(SRC, 'categories'))) {
    for (const f of (await readdir(path.join(SRC, 'categories'))).filter((f) => IMG.test(f))) await category(f);
  }
}
await icons();
console.log('Done.');
