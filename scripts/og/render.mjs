// Gera public/img/og.jpg (1200 × 630), a imagem da prévia do link.
// Uso: node scripts/og/render.mjs   (precisa do Google Chrome e do playwright-core dos testes)
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import fs from 'node:fs';
const dir = path.dirname(fileURLToPath(import.meta.url));
const { chromium } = createRequire(import.meta.url)('../../scrollcraft/builds/vaga-certa/node_modules/playwright-core');
const out = path.join(dir, '..', '..', 'public', 'img', 'og.jpg');
const browser = await chromium.launch({ executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome' });
const page = await browser.newPage({ viewport: { width: 1200, height: 630 }, deviceScaleFactor: 1 });
await page.goto('file://' + path.join(dir, 'og.html'), { waitUntil: 'networkidle' });
await page.evaluate(() => document.fonts.ready);
await page.locator('#og').screenshot({ path: out, type: 'jpeg', quality: 88 });
await browser.close();
console.log(out, Math.round(fs.statSync(out).size / 1024) + ' KB');
