// scripts/icon.svg'deki logodan iOS uygulamasının ikonunu ve açılış ekranını üretir.
// Capacitor'ın varsayılan (mavi X) görsellerinin yerine Çizbil logosu kullanılır.
// Kullanım: npm run ios:assets -w client
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const assets = fileURLToPath(new URL('../ios/App/App/Assets.xcassets/', import.meta.url));
const svg = await readFile(new URL('./icon.svg', import.meta.url), 'utf8');

const art = svg.replace(/<rect width="512" height="512"[^>]*\/>/, '');
const bgDefs = svg.match(/<defs>[\s\S]*?<\/defs>/)[0];
const inner = (s) => s.replace(/^[\s\S]*?<svg[^>]*>/, '').replace(/<\/svg>\s*$/, '');

// Uygulama ikonu: 1024x1024, köşesiz ve saydamlıksız (köşeleri iOS kendisi yuvarlar; saydam ikon reddedilir).
await sharp(Buffer.from(svg), { density: 300 })
  .resize(1024, 1024)
  .flatten({ background: '#ffffff' })
  .png()
  .toFile(`${assets}AppIcon.appiconset/AppIcon-512@2x.png`);
console.log('✓ AppIcon-512@2x.png');

// Açılış ekranı: mor degrade üstünde ortada logo (2732x2732, ekrana göre kırpılarak gösterilir).
const s = 2732;
const logo = Math.round(s * 0.3);
const splash = Buffer.from(
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${s} ${s}" width="${s}" height="${s}">` +
    `${bgDefs}<rect width="${s}" height="${s}" fill="url(#bg)"/>` +
    `<svg x="${(s - logo) / 2}" y="${(s - logo) / 2}" width="${logo}" height="${logo}" viewBox="0 0 512 512">${inner(art)}</svg></svg>`,
);
const png = await sharp(splash).flatten({ background: '#ffffff' }).png().toBuffer();
for (const name of ['splash-2732x2732.png', 'splash-2732x2732-1.png', 'splash-2732x2732-2.png']) {
  await sharp(png).toFile(`${assets}Splash.imageset/${name}`);
  console.log('✓', name);
}
