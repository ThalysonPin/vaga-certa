// Ajustes de celular: quiz sem <form> (popup do Instagram), pílula centrada no topo,
// PDF que abre na tela no iPhone e suporte no WhatsApp depois da compra.
// Uso: BASE=http://localhost:3002 DATA_DIR=... node ajustes-e2e.mjs fixtures/sample.json
import fs from 'node:fs';
import { chromium } from 'playwright-core';
const BASE = process.env.BASE || 'http://localhost:3002', MOCK = 'http://localhost:4600';
const env = Object.fromEntries(fs.readFileSync('../../../.env', 'utf8').split('\n').filter(l => l.includes('=')).map(l => [l.split('=')[0], l.slice(l.indexOf('=') + 1)]));
const sample = JSON.parse(fs.readFileSync(process.argv[2], 'utf8'));
let falhas = 0; const ok = (c, m) => { if (!c) falhas++; console.log((c ? 'OK   ' : 'FALHA') + ' ' + m); };
fs.mkdirSync('lab/ajustes', { recursive: true });

const IG_IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 12_5_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Instagram 300.0.0.0 (iPhone8,1; iOS 12_5_7; pt_BR; pt-BR; scale=2.00; 750x1334; 0)';
const SAFARI_OLD = 'Mozilla/5.0 (iPhone; CPU iPhone OS 12_5_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/12.1.2 Mobile/15E148 Safari/604.1';
const ANDROID = 'Mozilla/5.0 (Linux; Android 13; SM-A135M) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Mobile Safari/537.36';

const login = await fetch(`${BASE}/admin-secret/login`, { method: 'POST', redirect: 'manual', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: 'senha=' + encodeURIComponent(env.ADMIN_PASSWORD) });
const cookie = (login.headers.get('set-cookie') || '').split(';')[0];
const adm = (p, body) => fetch(`${BASE}/admin-secret/api/${p}`, { method: body ? 'POST' : 'GET', headers: { Cookie: cookie, 'X-VC-Admin': '1', 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined }).then(r => r.json());
await adm('config', { paymentMode: 'asaas', asaasEnv: 'producao', asaasKey: '$aact_prod_000TESTE', promoLimite: 50, vendidas: 0, preco: { por: 12.9, de: 64.5 } });
const tok = (await adm('config')).asaasWebhookToken || (await adm('config', { gerarWebhookToken: true }), (await adm('config')).asaasWebhookToken);
const ipf = () => ({ 'X-Forwarded-For': `10.2.${Math.floor(Math.random() * 250)}.${Math.floor(Math.random() * 250)}` });
const novo = async () => (await (await fetch(`${BASE}/api/analisar`, { method: 'POST', headers: { 'Content-Type': 'application/json', ...ipf() }, body: JSON.stringify(sample) })).json()).id;
const pix = async id => (await fetch(`${BASE}/api/checkout/${id}`, { method: 'POST', headers: { 'Content-Type': 'application/json', ...ipf() }, body: '{"cpf":"52998224725"}' })).json();
const pagar = async id => {
  const rec = JSON.parse(fs.readFileSync(`${process.env.DATA_DIR}/results/${id}.json`, 'utf8'));
  await fetch(`${MOCK}/__pay/${rec.cobranca.id}`);
  await fetch(`${BASE}/api/pagamento/webhook`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'asaas-access-token': tok }, body: JSON.stringify({ event: 'PAYMENT_RECEIVED', payment: { id: rec.cobranca.id, externalReference: id } }) });
};

const browser = await chromium.launch({ executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome' });
const errs = [];
const phone = async ua => {
  const ctx = await browser.newContext({ viewport: { width: 375, height: 667 }, userAgent: ua, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
  const pg = await ctx.newPage(); pg.on('pageerror', e => errs.push(String(e))); return pg;
};

// 1 · Quiz no navegador do Instagram: nada de <form>/submit e preenchimento automático desligado
{
  const pg = await phone(IG_IPHONE);
  await pg.goto(`${BASE}/quiz`); await pg.evaluate(() => localStorage.clear()); await pg.reload();
  await pg.evaluate(() => { window.__submits = 0; document.addEventListener('submit', () => window.__submits++, true); });
  ok(await pg.locator('form').count() === 0, 'quiz sem nenhum <form> na página');
  await pg.click('text=Auxiliar administrativo'); await pg.click('#next'); await pg.waitForTimeout(250);
  await pg.click('label:has-text("Primeiro emprego")');
  await pg.waitForSelector('[name=nome]', { timeout: 3000 });
  ok(true, 'escolha única ainda avança sozinha');
  ok(await pg.getAttribute('[name=nome]', 'autocomplete') === 'off' && await pg.getAttribute('[name=cidade]', 'autocomplete') === 'off', 'no Instagram: nome e cidade com autocomplete="off"');
  await pg.fill('[name=nome]', 'Lucas Pereira'); await pg.fill('[name=idade]', '19');
  await pg.focus('[name=idade]'); await pg.keyboard.press('Enter'); await pg.waitForSelector('[name=whatsapp]', { timeout: 3000 });
  ok(true, 'Enter (Continuar do teclado) no último campo vai para a próxima pergunta');
  ok(await pg.getAttribute('[name=whatsapp]', 'autocomplete') === 'off' && await pg.getAttribute('[name=email]', 'autocomplete') === 'off', 'no Instagram: WhatsApp e e-mail com autocomplete="off"');
  await pg.fill('[name=whatsapp]', '67998887766'); await pg.fill('[name=email]', 'lucas@gmail.com'); await pg.click('#next'); await pg.waitForSelector('[name="escolaridade.nivel"]', { timeout: 3000 });
  await pg.click('#back'); await pg.waitForSelector('[name=whatsapp]');
  ok(await pg.inputValue('[name=email]') === 'lucas@gmail.com', 'Voltar mantém as respostas');
  ok(await pg.evaluate(() => window.__submits) === 0, 'nenhum evento de envio de formulário em 4 telas (é o que dispara o popup do Instagram)');
  await pg.close();
}
{
  const pg = await phone(ANDROID);
  await pg.goto(`${BASE}/quiz`); await pg.evaluate(() => localStorage.clear()); await pg.reload();
  await pg.click('text=Auxiliar administrativo'); await pg.click('#next'); await pg.waitForTimeout(250);
  await pg.click('label:has-text("Primeiro emprego")'); await pg.waitForSelector('[name=nome]');
  ok(await pg.getAttribute('[name=nome]', 'autocomplete') === 'name', 'fora do Instagram o preenchimento automático continua (autocomplete="name")');
  await pg.close();
}

// 2 · Pílula Antes / Vaga Certa centrada no celular
for (const w of [375, 390, 430]) {
  const ctx = await browser.newContext({ viewport: { width: w, height: 800 } });
  const pg = await ctx.newPage(); pg.on('pageerror', e => errs.push(String(e)));
  await pg.goto(`${BASE}/`); await pg.waitForTimeout(400);
  const b = await pg.evaluate(() => { const a = document.querySelector('.divider__half--antes').getBoundingClientRect(), d = document.querySelector('.divider__half--depois').getBoundingClientRect(); return { l: a.left, r: d.right, gap: d.left - a.right }; });
  const centro = (b.l + b.r) / 2;
  ok(Math.abs(centro - w / 2) < 1 && Math.abs(b.gap) < 1, `celular ${w}px: pílula centrada (centro ${centro.toFixed(1)} de ${w / 2}, metades encostadas)`);
  if (w === 390) await pg.screenshot({ path: 'lab/ajustes/topo-390.png', clip: { x: 0, y: 0, width: 390, height: 120 } });
  await ctx.close();
}
{
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const pg = await ctx.newPage(); await pg.goto(`${BASE}/`); await pg.waitForTimeout(400);
  const seam = await pg.evaluate(() => document.querySelector('.divider__half--depois').getBoundingClientRect().left);
  ok(Math.abs(seam - 640) < 2, `computador: a emenda da pílula continua na linha divisória (${seam.toFixed(1)} de 640)`);
  await ctx.close();
}

// 3 · Downloads: no iPhone o PDF abre na tela; no resto continua baixando
const pendente = await novo(); await pix(pendente);
const pago = await novo(); await pix(pago); await pagar(pago);
const disp = async (path, ua) => (await fetch(`${BASE}${path}`, { headers: ua ? { 'User-Agent': ua } : {} })).headers.get('content-disposition') || '';
for (const f of ['simples.pdf', 'foto.pdf', 'carta.pdf']) {
  ok(/^inline;/.test(await disp(`/curriculo/${pago}/${f}`, IG_IPHONE)), `${f} no Instagram do iPhone: abre na tela (inline)`);
}
ok(/^inline;/.test(await disp(`/curriculo/${pago}/simples.pdf`, SAFARI_OLD)), 'Safari do iOS 12: inline');
ok(/^attachment;/.test(await disp(`/curriculo/${pago}/simples.pdf`, ANDROID)), 'Android: continua baixando (attachment)');
ok(/^inline;.*filename=/.test(await disp(`/curriculo/${pago}/carta.pdf?abrir=1`, ANDROID)), '?abrir=1 força abrir na tela e mantém o nome do arquivo');
const pdfIos = await fetch(`${BASE}/curriculo/${pago}/carta.pdf`, { headers: { 'User-Agent': IG_IPHONE } });
ok((await pdfIos.arrayBuffer()).byteLength > 1000 && pdfIos.headers.get('content-type') === 'application/pdf', 'carta chega como PDF no iPhone');
ok((await fetch(`${BASE}/curriculo/${pendente}/carta.pdf?abrir=1`, { redirect: 'manual', headers: { 'User-Agent': IG_IPHONE } })).status === 303, 'sem pagamento continua bloqueado, mesmo com ?abrir=1');

{
  const pg = await phone(IG_IPHONE);
  await pg.goto(`${BASE}/resultado/${pago}`); await pg.waitForSelector('.downloads a');
  const links = await pg.$$eval('.unlocked .downloads a, .cvside a.vc-btn', as => as.map(a => ({ h: a.getAttribute('href'), d: a.hasAttribute('download'), t: a.textContent })));
  ok(links.length >= 3 && links.every(l => /\.pdf\?abrir=1$/.test(l.h) && !l.d), 'iPhone: botões abrem o PDF na tela, sem atributo download (' + links.length + ' botões)');
  ok(/Compartilhar.*Salvar em Arquivos/.test(await pg.textContent('.unlocked .vc-note')) && /Abrir no navegador/.test(await pg.textContent('.unlocked .vc-note')), 'iPhone no Instagram: explica como salvar e como abrir no navegador');
  const sup = await pg.getAttribute('.support a', 'href');
  ok(/^https:\/\/wa\.me\/5567981728232\?text=/.test(sup) && decodeURIComponent(sup).includes(pago), 'suporte depois da compra: wa.me/5567981728232 com o código do pedido');
  ok(/\(67\) 98172-8232/.test(await pg.textContent('.support')), 'número do suporte visível: ' + (await pg.textContent('.support a')).trim());
  await pg.locator('.unlocked').screenshot({ path: 'lab/ajustes/liberado-iphone.png' });
  // Toque no botão: abre o PDF na própria aba
  const [resp] = await Promise.all([pg.waitForResponse(r => r.url().includes('/simples.pdf')), pg.click('.unlocked .downloads a >> nth=0')]);
  ok(resp.status() === 200 && /^inline/.test(resp.headers()['content-disposition']), 'tocar em Currículo simples abre o PDF (200, inline)');
  await pg.close();
}
{
  const pg = await phone(ANDROID);
  await pg.goto(`${BASE}/resultado/${pago}`); await pg.waitForSelector('.downloads a');
  const links = await pg.$$eval('.unlocked .downloads a', as => as.map(a => ({ h: a.getAttribute('href'), d: a.hasAttribute('download') })));
  ok(links.every(l => /\.pdf$/.test(l.h) && l.d), 'Android: botões continuam com download direto');
  ok(/Downloads/.test(await pg.textContent('.unlocked .vc-note')), 'Android: aviso da pasta Downloads');
  await pg.close();
}
{
  const pg = await phone(SAFARI_OLD);
  await pg.goto(`${BASE}/curriculo/${pago}/simples`); await pg.waitForSelector('.bar a.pdf');
  ok(await pg.getAttribute('.bar a.pdf', 'href') === `/curriculo/${pago}/simples.pdf?abrir=1` && !(await pg.$eval('.bar a.pdf', a => a.hasAttribute('download'))), 'página do currículo no iPhone: botão Abrir PDF sem download');
  await pg.close();
}
{
  const pg = await phone(IG_IPHONE);
  await pg.goto(`${BASE}/resultado/${pendente}`); await pg.waitForSelector('.pix');
  ok(/suporte.*\(67\) 98172-8232/.test(await pg.textContent('.pix')), 'Pix aguardando: mostra o suporte para quem pagou e não liberou');
  await pg.close();
}

ok(!errs.length, 'sem erros de JavaScript' + (errs.length ? ': ' + errs.join(' | ') : ''));
await browser.close();
await adm('config', { paymentMode: 'desligado', asaasEnv: 'sandbox', promoLimite: 50, vendidas: 0, preco: { por: 12.9, de: 64.5 } });
process.exit(falhas ? 1 : 0);
