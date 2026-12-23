// Copies the manual's screenshots to the website's guide (/guide) as WebP, with their pin positions.
// Run after capture.mjs:  node docs/manual/publish.mjs [lang]   (lang: en, the default, or ne)
//   reads   docs/manual/img/*.jpg (or img-ne/ for ne) and pins.json (or pins-ne.json)
//   writes  public/guide/img/<lang>/<name>.webp and web/site/guide/pins-<lang>.json
// WebP is made by Chromium's own encoder (Playwright is already installed), so no image library is needed.
import { chromium } from '@playwright/test';
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const lang = process.argv[2] === 'ne' ? 'ne' : 'en';
const here = p => fileURLToPath(new URL(p, import.meta.url));
const source = here(lang === 'ne' ? './img-ne/' : './img/');
const target = here(`../../public/guide/img/${lang}/`);
mkdirSync(target, { recursive: true });

const browser = await chromium.launch();
const page = await browser.newPage();
let total = 0;
for (const file of readdirSync(source).filter(f => f.endsWith('.jpg'))) {
  const data = readFileSync(source + file).toString('base64');
  const webp = await page.evaluate(async src => {
    const img = new Image();
    img.src = src;
    await img.decode();
    const canvas = Object.assign(document.createElement('canvas'), { width: img.naturalWidth, height: img.naturalHeight });
    canvas.getContext('2d').drawImage(img, 0, 0);
    return canvas.toDataURL('image/webp', 0.8).split(',')[1];
  }, `data:image/jpeg;base64,${data}`);
  const bytes = Buffer.from(webp, 'base64');
  writeFileSync(target + file.replace(/\.jpg$/, '.webp'), bytes);
  total += bytes.length;
}
await browser.close();

const pins = JSON.parse(readFileSync(here(lang === 'ne' ? './pins-ne.json' : './pins.json'), 'utf8'));
writeFileSync(here(`../../web/site/guide/pins-${lang}.json`), JSON.stringify(pins) + '\n');
console.log(`guide images (${lang}): ${(total / 1024).toFixed(0)} KB`);
