// Upsell de e-books: upload em pedaços pelo painel, oferta pós-compra, Pix próprio, webhook e download.
// Uso: BASE=http://localhost:3002 DATA_DIR=... node upsell-e2e.mjs fixtures/sample.json   (com fixtures/mock-asaas.mjs rodando)
import { chromium } from 'playwright-core';
import { semAvisoCookies } from './fixtures/sem-aviso.mjs';
import fs from 'node:fs';
import crypto from 'node:crypto';
const BASE = process.env.BASE || 'http://localhost:3002', MOCK = 'http://localhost:4600';
const env = Object.fromEntries(fs.readFileSync('../../../.env', 'utf8').split('\n').filter(l => l.includes('=')).map(l => [l.split('=')[0], l.slice(l.indexOf('=') + 1)]));
const sample = JSON.parse(fs.readFileSync(process.argv[2], 'utf8'));
let falhas = 0; const ok = (c, m) => { if (!c) falhas++; console.log((c ? 'OK   ' : 'FALHA') + ' ' + m); };
const ipf = () => ({ 'X-Forwarded-For': `10.2.${Math.floor(Math.random() * 250)}.${Math.floor(Math.random() * 250)}` });
fs.mkdirSync('lab/upsell', { recursive: true });

// PDFs de teste: um grande (vários pedaços) e um pequeno; e um arquivo que não é PDF
const big = Buffer.concat([Buffer.from('%PDF-1.4\n'), crypto.randomBytes(4 * 1024 * 1024 + 12345)]);
fs.writeFileSync('lab/upsell/ebook-grande.pdf', big);
fs.writeFileSync('lab/upsell/ebook-pequeno.pdf', Buffer.from('%PDF-1.4\npequeno\n%%EOF'));
fs.writeFileSync('lab/upsell/nao-e-pdf.pdf', Buffer.from('isto nao e pdf'));

const browser = semAvisoCookies(await chromium.launch({ executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome' }));
const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
const admin = await ctx.newPage();
const errs = []; admin.on('pageerror', e => errs.push(String(e)));
await admin.goto(`${BASE}/admin-secret`); await admin.fill('#senha', env.ADMIN_PASSWORD); await admin.click('button[type=submit]');
await admin.click('[data-aba-btn=pagamento]'); await admin.waitForSelector('#ebooks .ebook');
ok((await admin.textContent('#upStatus')).includes('Desligado'), 'upsell começa desligado');

await admin.setInputFiles('input[data-up="3"]', 'lab/upsell/nao-e-pdf.pdf'); await admin.waitForTimeout(800);
ok(/PDF/.test(await admin.textContent('#upMsg')), 'arquivo que não é PDF é recusado: ' + await admin.textContent('#upMsg'));
await admin.setInputFiles('input[data-up="1"]', 'lab/upsell/ebook-grande.pdf');
await admin.waitForFunction(() => /E-book 1 enviado/.test(document.getElementById('upMsg').textContent), null, { timeout: 30000 });
ok(true, 'e-book 1 (4 MB, 3 pedaços) enviado pelo painel');
await admin.setInputFiles('input[data-up="2"]', 'lab/upsell/ebook-pequeno.pdf');
await admin.waitForFunction(() => /E-book 2 enviado/.test(document.getElementById('upMsg').textContent), null, { timeout: 15000 });
ok(fs.readFileSync(`${process.env.DATA_DIR}/ebooks/ebook-1.pdf`).equals(big), 'arquivo salvo no servidor é idêntico ao original');
await admin.fill('#ebT1', 'Guia da entrevista de emprego'); await admin.fill('#ebT2', 'Como usar o LinkedIn para achar vagas');
await admin.check('#upAtivo'); await admin.fill('#upPreco', '9.90'); await admin.fill('#upPrecoDe', '47');
await admin.click('#saveUp'); await admin.waitForTimeout(600);
ok((await admin.textContent('#upStatus')).includes('No ar'), 'upsell no ar depois de salvar');

// Arte da oferta: imagem grande (3000 px, ~5 MB em PNG) é reduzida no navegador e enviada
const png = await admin.evaluate(() => { const c = document.createElement('canvas'); c.width = 3000; c.height = 1688; const g = c.getContext('2d'); const d = g.createImageData(3000, 1688); for (let i = 0; i < d.data.length; i++) d.data[i] = (i % 4 === 3) ? 255 : (Math.random() * 255) | 0; g.putImageData(d, 0, 0); g.fillStyle = '#1D3B8B'; g.fillRect(200, 200, 2600, 1288); return c.toDataURL('image/png').split(',')[1]; });
fs.writeFileSync('lab/upsell/arte-grande.png', Buffer.from(png, 'base64'));
ok(fs.statSync('lab/upsell/arte-grande.png').size > 2 * 1024 * 1024, 'imagem de teste maior que o limite do servidor (' + Math.round(fs.statSync('lab/upsell/arte-grande.png').size / 1048576) + ' MB)');
await admin.setInputFiles('#upImg', 'lab/upsell/arte-grande.png');
await admin.waitForFunction(() => /Imagem enviada/.test(document.getElementById('upMsg').textContent) || /Falhou/.test(document.getElementById('upMsg').textContent), null, { timeout: 20000 });
ok(/Imagem enviada/.test(await admin.textContent('#upMsg')), 'arte enviada pelo painel: ' + await admin.textContent('#upMsg'));
ok(await admin.locator('#upImgPrev img').evaluate(i => i.complete && i.naturalWidth === 1600), 'prévia no painel, reduzida a 1600 px');
ok(/1600 × 900/.test(await admin.textContent('#upImgInfo')) && !(await admin.locator('#upImgDel').isHidden()), 'painel mostra o tamanho e o botão Remover');
const naoImg = await admin.evaluate(() => fetch('/admin-secret/api/upsell/imagem', { method: 'POST', headers: { 'X-VC-Admin': '1' }, body: '<svg onload=alert(1)>' }).then(r => r.status));
ok(naoImg === 400, 'servidor recusa arquivo que não é JPG/PNG/WebP (SVG)');
const semLogin = await fetch(`${BASE}/admin-secret/api/upsell/imagem`, { method: 'POST', headers: { 'X-VC-Admin': '1' }, body: 'x' });
ok(semLogin.status === 401 || semLogin.status === 403, 'upload sem login é bloqueado (' + semLogin.status + ')');
await admin.screenshot({ path: 'lab/upsell/admin.png', fullPage: true });

// Pagamento via Asaas simulado
await admin.click('label:has-text("Sandbox")'); await admin.waitForTimeout(200);
await admin.fill('#asaasKey', '$aact_hmlg_000TESTE'); await admin.click('#saveAsaas'); await admin.waitForTimeout(400);
if (!(await admin.inputValue('#whToken'))) { await admin.click('#genToken'); await admin.waitForTimeout(400); }
const tok = await admin.inputValue('#whToken');
await admin.click('label:has-text("Asaas (Pix)")'); await admin.waitForTimeout(400);

const novo = async () => (await (await fetch(`${BASE}/api/analisar`, { method: 'POST', headers: { 'Content-Type': 'application/json', ...ipf() }, body: JSON.stringify(sample) })).json()).id;
const rec = id => JSON.parse(fs.readFileSync(`${process.env.DATA_DIR}/results/${id}.json`, 'utf8'));
const webhook = (pid, ref) => fetch(`${BASE}/api/pagamento/webhook`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'asaas-access-token': tok }, body: JSON.stringify({ event: 'PAYMENT_RECEIVED', payment: { id: pid, externalReference: ref } }) });

const id = await novo();
let v = await (await fetch(`${BASE}/api/resultado/${id}`)).json();
ok(v.upsell === undefined, 'oferta de e-books não aparece antes da compra principal');
ok(Math.abs(v.preco.por - 12.9) < 0.01 && Math.abs(v.preco.de - 64.5) < 0.01, `preço principal R$ ${v.preco.por} (de R$ ${v.preco.de})`);
let r = await fetch(`${BASE}/api/upsell/${id}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' });
ok(r.status === 402, 'comprar e-books antes de pagar o currículo é recusado');

const page = await ctx.newPage(); page.on('pageerror', e => errs.push(String(e)));
await page.setViewportSize({ width: 390, height: 844 });
await page.goto(`${BASE}/resultado/${id}`); await page.click('#pay'); await page.fill('#cpf', '52998224725'); await page.click('#genPix'); await page.waitForSelector('.pix');
ok(Math.abs(rec(id).cobranca.valor - 12.9) < 0.01, 'Pix principal gerado a R$ 12,90');
await fetch(`${MOCK}/__pay/${rec(id).cobranca.id}`); await webhook(rec(id).cobranca.id, id);
await page.waitForSelector('.unlocked', { timeout: 20000 });
await page.waitForSelector('#upBuy');
ok(/Quero os e-books por R\$\s12,90|9,90/.test(await page.textContent('#upBuy')), 'oferta aparece depois da compra: ' + await page.textContent('#upBuy'));
ok((await page.locator('.upsell .ticks li').count()) === 2, 'lista mostra só os e-books com PDF enviado (2)');
await page.waitForFunction(() => { const i = document.querySelector('.upsell__img'); return i && i.complete && i.naturalWidth > 0; }, null, { timeout: 10000 });
const arte = await page.locator('.upsell__img').evaluate(i => ({ src: i.getAttribute('src'), w: i.getBoundingClientRect().width, card: i.closest('.upsell').getBoundingClientRect().width }));
ok(/^\/upsell\/arte\.(webp|jpg|png)\?v=/.test(arte.src) && arte.w > 200 && arte.w <= arte.card, 'arte aparece no topo da oferta, dentro do card (' + Math.round(arte.w) + ' px)');
const ra = await fetch(BASE + arte.src);
ok(ra.status === 200 && /^image\//.test(ra.headers.get('content-type')) && /immutable/.test(ra.headers.get('cache-control')), 'arte servida como ' + ra.headers.get('content-type') + ' com cache longo');
await page.locator('.upsell').screenshot({ path: 'lab/upsell/oferta.png' });
const dlAntes = await fetch(`${BASE}/ebook/${id}/1.pdf`, { redirect: 'manual' });
ok(dlAntes.status === 303, 'download do e-book bloqueado antes de comprar');

await page.click('#upBuy'); await page.waitForSelector('#upArea .pix', { timeout: 10000 });
const up = rec(id).upsell.cobranca;
ok(Math.abs(up.valor - 9.9) < 0.01 && up.customer === rec(id).cobranca.customer, 'Pix do upsell a R$ 9,90, sem pedir CPF de novo (mesmo cliente)');
const log = await (await fetch(`${MOCK}/__log`)).json();
ok(log.filter(x => x.method === 'POST' && x.path === '/v3/customers').length <= 1, 'não criou outro cliente no Asaas');
await page.locator('.upsell').screenshot({ path: 'lab/upsell/pix.png' });

// Webhook falso (Asaas ainda pendente) não libera; o verdadeiro libera
await webhook(up.id, `${id}.up`);
ok(!rec(id).upsell.pago, 'webhook com pagamento ainda pendente não libera os e-books');
await fetch(`${MOCK}/__pay/${up.id}`); const w = await webhook(up.id, `${id}.up`);
ok(w.status === 200 && rec(id).upsell.pago, 'webhook verdadeiro libera os e-books');
ok(rec(id).pago, 'compra principal continua liberada');
await page.waitForSelector('.upsell--ok', { timeout: 20000 });
ok((await page.locator('.upsell--ok a').count()) === 2, 'página mostra os 2 e-books para baixar');
await page.locator('#liberar').screenshot({ path: 'lab/upsell/liberado.png' });
const dl = await fetch(`${BASE}/ebook/${id}/1.pdf`);
const buf = Buffer.from(await dl.arrayBuffer());
ok(dl.status === 200 && buf.equals(big) && /Guia-da-entrevista/.test(dl.headers.get('content-disposition')), 'e-book 1 baixado inteiro, com o nome do título');

// Outra pessoa (só comprou o currículo) não baixa
const id2 = await novo(); const rr = rec(id2); rr.pago = true; fs.writeFileSync(`${process.env.DATA_DIR}/results/${id2}.json`, JSON.stringify(rr));
ok((await fetch(`${BASE}/ebook/${id2}/1.pdf`, { redirect: 'manual' })).status === 303, 'quem não comprou os e-books não baixa');

ok(!errs.length, 'sem erros de JavaScript' + (errs.length ? ': ' + errs.join(' | ') : ''));
await admin.reload(); await admin.click('[data-aba-btn=resultados]'); await admin.waitForSelector('#rows tr td'); await admin.waitForTimeout(300);
ok((await admin.locator('#rows .tag--pago:has-text("E-books")').count()) >= 1, 'lista do painel marca quem comprou os e-books');
admin.on('dialog', d => d.accept());
const arteUrl = await admin.locator('#upImgPrev img').getAttribute('src');
await admin.click('[data-aba-btn=pagamento]'); await admin.click('#upImgDel'); await admin.waitForFunction(() => /Imagem removida/.test(document.getElementById('upMsg').textContent));
ok((await fetch(BASE + arteUrl)).status === 404 && await admin.locator('#upImgPrev img').count() === 0, 'remover a arte tira a imagem do ar');
const id3 = await novo(); const r3 = rec(id3); r3.pago = true; fs.writeFileSync(`${process.env.DATA_DIR}/results/${id3}.json`, JSON.stringify(r3));
const v3 = await (await fetch(`${BASE}/api/resultado/${id3}`)).json();
ok(v3.upsell && v3.upsell.oferta && v3.upsell.oferta.imagem === null, 'oferta continua no ar sem a arte');
await browser.close();
process.exit(falhas ? 1 : 0);
