// Fluxo Pix contra um Asaas simulado (servidor isolado em DATA_DIR próprio).
import { chromium } from 'playwright-core';
import { semAvisoCookies } from './fixtures/sem-aviso.mjs';
import fs from 'node:fs';
import path from 'node:path';

const BASE = process.env.BASE || 'http://localhost:3002';
const MOCK = 'http://localhost:4600';
const OUT = path.resolve('lab/pix'); fs.mkdirSync(OUT, { recursive: true });
const env = Object.fromEntries(fs.readFileSync('../../../.env', 'utf8').split('\n').filter(l => l.includes('=')).map(l => [l.split('=')[0], l.slice(l.indexOf('=') + 1)]));
const sample = JSON.parse(fs.readFileSync(process.argv[2], 'utf8'));
const ok = (c, m) => console.log((c ? 'OK   ' : 'FALHA') + ' ' + m);

const browser = semAvisoCookies(await chromium.launch({ executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome' }));
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
const errors = [];

// Admin: modo Asaas, chave de sandbox fictícia, token do webhook.
const admin = await ctx.newPage();
await admin.goto(`${BASE}/admin-secret`); await admin.fill('#senha', env.ADMIN_PASSWORD); await admin.click('button[type=submit]');
await admin.click('[data-aba-btn=pagamento]'); await admin.waitForSelector('#asaasKey');
await admin.click('label:has-text("Sandbox")'); await admin.waitForTimeout(300);
await admin.fill('#asaasKey', '$aact_hmlg_000TESTE'); await admin.click('#saveAsaas'); await admin.waitForTimeout(400);
await admin.click('#genToken'); await admin.waitForTimeout(500);
const token = await admin.inputValue('#whToken'); ok(token.length > 20, 'token do webhook gerado');
await admin.click('label:has-text("Asaas (Pix)")'); await admin.waitForTimeout(400);
await admin.click('#testAsaas'); await admin.waitForTimeout(800); ok(/Conectado/.test(await admin.textContent('#asaasMsg')), 'testar conexão: ' + await admin.textContent('#asaasMsg'));
await admin.screenshot({ path: `${OUT}/admin.png`, fullPage: true });

// Resultado novo
const mk = async () => (await (await fetch(`${BASE}/api/analisar`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(sample) })).json()).id;
const id = await mk();
const page = await ctx.newPage();
page.on('pageerror', e => errors.push(String(e))); page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
await page.goto(`${BASE}/resultado/${id}`); await page.waitForSelector('#pay');
await page.click('#pay'); await page.waitForSelector('#cpf');
await page.fill('#cpf', '11111111111'); await page.click('#genPix'); await page.waitForTimeout(200);
ok(/Confira o CPF/.test(await page.textContent('#payMsg')), 'CPF inválido barrado no navegador');
const bad = await fetch(`${BASE}/api/checkout/${id}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{"cpf":"12345678900"}' });
ok(bad.status === 400, 'CPF inválido barrado no servidor (' + bad.status + ')');
await page.fill('#cpf', ''); await page.type('#cpf', '52998224725');
ok((await page.inputValue('#cpf')) === '529.982.247-25', 'máscara do CPF');
await page.click('#genPix'); await page.waitForSelector('.pix', { timeout: 10000 });
await page.locator('#liberar').screenshot({ path: `${OUT}/pix-mobile.png` });
ok((await page.inputValue('#pixCode')).startsWith('000201'), 'código copia e cola exibido');
ok(await page.locator('.pix__qr').count() === 1, 'QR Code exibido');

// Recarregar mostra o mesmo Pix (não cria outra cobrança)
const log1 = await (await fetch(`${MOCK}/__log`)).json();
await page.reload(); await page.waitForSelector('.pix');
const log2 = await (await fetch(`${MOCK}/__log`)).json();
ok(log2.filter(x => x.method === 'POST' && x.path === '/v3/payments').length === log1.filter(x => x.method === 'POST' && x.path === '/v3/payments').length, 'recarregar reaproveita a mesma cobrança');
ok(log2.every(x => x.token === 'ok' && /VagaCerta/.test(x.ua || '')), 'chamadas ao Asaas com access_token e User-Agent');
ok(log2.some(x => x.path.startsWith('/v3/customers?cpfCnpj=52998224725')), 'cliente procurado pelo CPF antes de criar');

// Download continua bloqueado
const dl = await fetch(`${BASE}/curriculo/${id}/simples.pdf`, { redirect: 'manual' }); ok(dl.status === 303, 'PDF bloqueado antes do pagamento');

// Paga no Asaas simulado: a página precisa liberar sozinha pela consulta de status
const rec = JSON.parse(fs.readFileSync(`${process.env.DATA_DIR}/results/${id}.json`, 'utf8'));
await fetch(`${MOCK}/__pay/${rec.cobranca.id}`);
await page.waitForSelector('.unlocked', { timeout: 20000 }); ok(true, 'página liberou sozinha após o pagamento');
await page.locator('#liberar').screenshot({ path: `${OUT}/liberado.png` });
const dl2 = await fetch(`${BASE}/curriculo/${id}/simples.pdf`); ok(dl2.status === 200 && dl2.headers.get('content-type') === 'application/pdf', 'PDF liberado');

// Webhook
const id2 = await mk();
const pixRes = await (await fetch(`${BASE}/api/checkout/${id2}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{"cpf":"52998224725"}' })).json();
ok(!!pixRes.pix, 'segundo Pix gerado pela API');
const rec2 = JSON.parse(fs.readFileSync(`${process.env.DATA_DIR}/results/${id2}.json`, 'utf8'));
const evBody = (status) => JSON.stringify({ id: 'evt_teste', event: 'PAYMENT_RECEIVED', dateCreated: '2026-11-25 10:00:00', payment: { id: rec2.cobranca.id, status, value: 12.9, externalReference: id2, billingType: 'PIX', novoCampo: 'ignorar' } });
let w = await fetch(`${BASE}/api/pagamento/webhook`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'asaas-access-token': 'errado' }, body: evBody('RECEIVED') });
ok(w.status === 401, 'webhook com token errado recusado');
// Payload diz RECEIVED, mas o Asaas ainda diz PENDING: o servidor confere na API e não libera
w = await fetch(`${BASE}/api/pagamento/webhook`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'asaas-access-token': token }, body: evBody('RECEIVED') });
let st = await (await fetch(`${BASE}/api/resultado/${id2}`)).json();
ok(w.status === 200 && !st.pago, 'webhook falso não libera (status conferido na API do Asaas)');
await fetch(`${MOCK}/__pay/${rec2.cobranca.id}`);
w = await fetch(`${BASE}/api/pagamento/webhook`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'asaas-access-token': token }, body: evBody('RECEIVED') });
st = await (await fetch(`${BASE}/api/resultado/${id2}`)).json();
ok(w.status === 200 && st.pago, 'webhook verdadeiro libera');
w = await fetch(`${BASE}/api/pagamento/webhook`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'asaas-access-token': token }, body: evBody('RECEIVED') });
ok(w.status === 200, 'webhook repetido responde 200 (idempotente)');

// Desktop
const d = await browser.newPage({ viewport: { width: 1280, height: 900 } });
const id3 = await mk();
await d.goto(`${BASE}/resultado/${id3}`); await d.click('#pay'); await d.fill('#cpf', '52998224725'); await d.click('#genPix'); await d.waitForSelector('.pix');
await d.locator('#liberar').screenshot({ path: `${OUT}/pix-desktop.png` });

await admin.reload(); await admin.click('[data-aba-btn=resultados]'); await admin.waitForSelector('#rows tr td'); await admin.waitForTimeout(400);
await admin.locator('#h-res').scrollIntoViewIfNeeded(); await admin.screenshot({ path: `${OUT}/admin-lista.png`, fullPage: true });
ok(!errors.length, 'sem erros de console' + (errors.length ? ': ' + errors.join(' | ') : ''));
await browser.close();
