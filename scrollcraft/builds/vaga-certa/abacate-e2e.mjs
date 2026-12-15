// Gateway de pagamento escolhido no painel: AbacatePay (principal) e Asaas.
// Uso: BASE=http://localhost:3002 DATA_DIR=... node abacate-e2e.mjs fixtures/sample.json
// Requer: mock-abacatepay (4800) e mock-asaas (4600); servidor com ABACATEPAY_BASE_URL=http://localhost:4800/v2
import fs from 'node:fs';
import { chromium } from 'playwright-core';
import { semAvisoCookies } from './fixtures/sem-aviso.mjs';
const BASE = process.env.BASE || 'http://localhost:3002', MOCK = 'http://localhost:4800', MOCKAS = 'http://localhost:4600';
const env = Object.fromEntries(fs.readFileSync('../../../.env', 'utf8').split('\n').filter(l => l.includes('=')).map(l => [l.split('=')[0], l.slice(l.indexOf('=') + 1)]));
const sample = JSON.parse(fs.readFileSync(process.argv[2], 'utf8'));
let falhas = 0; const ok = (c, m) => { if (!c) falhas++; console.log((c ? 'OK   ' : 'FALHA') + ' ' + m); };
fs.mkdirSync('lab/abacate', { recursive: true });
const ipf = () => ({ 'X-Forwarded-For': `10.4.${Math.floor(Math.random() * 250)}.${Math.floor(Math.random() * 250)}` });

const login = await fetch(`${BASE}/admin-secret/login`, { method: 'POST', redirect: 'manual', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: 'senha=' + encodeURIComponent(env.ADMIN_PASSWORD) });
const cookie = (login.headers.get('set-cookie') || '').split(';')[0];
const admRaw = (p, body) => fetch(`${BASE}/admin-secret/api/${p}`, { method: body ? 'POST' : 'GET', headers: { Cookie: cookie, 'X-VC-Admin': '1', 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });
const adm = (p, body) => admRaw(p, body).then(r => r.json());
const mk = async () => (await (await fetch(`${BASE}/api/analisar`, { method: 'POST', headers: { 'Content-Type': 'application/json', ...ipf() }, body: JSON.stringify(sample) })).json()).id;
const post = (p, body = {}) => fetch(`${BASE}${p}`, { method: 'POST', headers: { 'Content-Type': 'application/json', ...ipf() }, body: JSON.stringify(body) });
const view = async id => (await fetch(`${BASE}/api/resultado/${id}`)).json();
const lastCreate = async () => (await (await fetch(`${MOCK}/__log`)).json()).filter(l => l.path === '/v2/transparents/create').pop();
const wh = (secret, payload, via = 'header') => fetch(`${BASE}/api/pagamento/webhook/abacatepay${via === 'query' ? '?webhookSecret=' + encodeURIComponent(secret) : ''}`, {
  method: 'POST', headers: { 'Content-Type': 'application/json', 'User-Agent': 'AbacatePay/1.0', ...(via === 'header' && secret ? { 'X-Webhook-Secret': secret } : {}) }, body: JSON.stringify(payload)
});
const evento = (pixId, ref, status = 'PAID', event = 'transparent.completed') => ({
  id: 'log_' + Math.random().toString(36).slice(2), event, apiVersion: 2, devMode: true,
  data: { transparent: { id: pixId, externalId: null, amount: 1290, status, metadata: { pedido: ref.split('.')[0], tipo: ref.endsWith('.up') ? 'upsell' : 'curriculo' } } }
});

// 1 · Painel: AbacatePay é a principal e só entra com chave
await adm('config', { clearAbacateKey: true, clearAsaasKey: true, paymentMode: 'desligado', preco: { por: 12.9, de: 64.5 }, promoLimite: 50, vendidas: 0 });
let r = await admRaw('config', { paymentMode: 'abacatepay' });
ok(r.status === 400 && /chave da AbacatePay/.test((await r.json()).erro), 'sem chave, o painel não deixa cobrar pela AbacatePay');
ok((await adm('config')).paymentMode === 'desligado', 'modo continua desligado depois da recusa');
r = await admRaw('config', { abacateKey: 'sk_live_qualquer' });
ok(r.status === 400, 'chave que não é da AbacatePay é recusada');
await adm('config', { abacateKey: 'abc_dev_teste1234567890' });
let cfg = await adm('config');
ok(/^abc_dev/.test(cfg.abacateKeyMasked) && !cfg.abacateKeyMasked.includes('1234567890') && cfg.abacateAmbiente === 'sandbox', 'chave salva, mascarada e reconhecida como modo teste');
ok(cfg.gateways[0].id === 'abacatepay' && cfg.gateways[0].pronto && !cfg.gateways[1].pronto, 'AbacatePay vem primeiro na lista e está pronta; Asaas sem chave');
const t = await adm('abacatepay/testar', {});
ok(t.ok && t.ambiente === 'sandbox' && t.loja === 'Loja Vaga Certa Teste', 'testar conexão: modo teste, loja ' + t.loja);
await adm('config', { abacateKey: 'abc_prod_invalida123456' });
ok(/Invalid or inactive API key/.test((await adm('abacatepay/testar', {})).erro || ''), 'testar conexão mostra o erro da AbacatePay para chave inválida');
await adm('config', { abacateKey: 'abc_dev_teste1234567890', gerarAbacateSecret: true });
cfg = await adm('config');
const secret = cfg.abacateWebhookSecret;
ok(secret.length >= 32 && /\/api\/pagamento\/webhook\/abacatepay$/.test(cfg.abacateWebhookUrl), 'secret do webhook gerado (' + secret.length + ' caracteres) e URL do webhook pronta');
ok((await adm('config', { paymentMode: 'abacatepay' })).ok !== false && (await adm('config')).paymentMode === 'abacatepay', 'com chave, o painel passa a cobrar pela AbacatePay');

// 2 · Checkout sem CPF
const id1 = await mk();
ok((await view(id1)).pagamento === 'abacatepay', 'resultado informa o gateway em uso');
r = await post(`/api/checkout/${id1}`);
let j = await r.json();
ok(r.status === 200 && j.pix && j.pix.qr.startsWith('data:image/png;base64,iVBOR') && !j.pix.qr.includes('base64,data:'), 'Pix gerado sem pedir CPF; QR pronto para <img> (sem prefixo duplicado)');
ok(/^0002010102/.test(j.pix.copiaECola) && j.pix.valor === 12.9 && /T.*Z$/.test(j.pix.expira), 'código copia e cola, valor R$ 12,90 e validade');
let lc = await lastCreate();
ok(lc.body.method === 'PIX' && lc.body.data.amount === 1290 && lc.body.data.externalId === id1 && lc.body.data.metadata.pedido === id1 && !lc.body.data.customer, 'AbacatePay recebeu 1290 centavos, o código do pedido e nenhum dado pessoal');
ok(lc.body.data.description.length <= 140 && lc.body.data.expiresIn >= 300, 'descrição dentro de 140 caracteres e validade aceita');
const pix1 = (await (await fetch(`${MOCK}/__log`)).json()).length;
const j2 = await (await post(`/api/checkout/${id1}`)).json();
ok(j2.pix.copiaECola === j.pix.copiaECola && (await (await fetch(`${MOCK}/__log`)).json()).length === pix1, 'clicar de novo reaproveita o mesmo Pix');
ok(!(await (await fetch(`${BASE}/api/checkout/${id1}/status`)).json()).pago, 'status: ainda não pago');
const pixId1 = JSON.parse(fs.readFileSync(`${process.env.DATA_DIR}/results/${id1}.json`, 'utf8')).cobranca.id;

// 3 · Webhook: segredo e confirmação na API
ok((await wh('', evento(pixId1, id1))).status === 401, 'webhook sem secret: 401');
ok((await wh('errado'.repeat(8), evento(pixId1, id1))).status === 401, 'webhook com secret errado: 401');
r = await wh(secret, evento(pixId1, id1));
ok(r.status === 200 && !(await view(id1)).pago, 'webhook "pago" com o Pix ainda pendente na AbacatePay não libera (confere na API)');
await fetch(`${MOCK}/__pay?id=${pixId1}`);
r = await wh(secret, evento(pixId1, id1), 'query');
let v = await view(id1);
ok(r.status === 200 && v.pago, 'webhook com secret na URL + Pix pago na AbacatePay: liberado');
let rec = JSON.parse(fs.readFileSync(`${process.env.DATA_DIR}/results/${id1}.json`, 'utf8'));
ok(rec.pagamento.modo === 'abacatepay' && rec.pagamento.via === 'webhook' && rec.pagamento.valor === 12.9 && rec.cobranca.gateway === 'abacatepay' && rec.cobranca.ambiente === 'sandbox', 'pedido registra AbacatePay, webhook, R$ 12,90 e modo teste');
ok((await wh(secret, evento('pix_char_outro', id1))).status === 200 && (await view(id1)).pago, 'evento de outro Pix é ignorado');
await fetch(`${MOCK}/__status?id=${pixId1}&s=REFUNDED`);
await wh(secret, evento(pixId1, id1, 'REFUNDED', 'transparent.refunded'));
ok(!(await view(id1)).pago, 'estorno na AbacatePay bloqueia os downloads de novo');

// 4 · Sem webhook: a página confere sozinha
const id2 = await mk();
await post(`/api/checkout/${id2}`);
const pixId2 = JSON.parse(fs.readFileSync(`${process.env.DATA_DIR}/results/${id2}.json`, 'utf8')).cobranca.id;
await fetch(`${MOCK}/__pay?id=${pixId2}`);
ok((await (await fetch(`${BASE}/api/checkout/${id2}/status`)).json()).pago, 'consulta de status libera quando a AbacatePay diz PAID');
rec = JSON.parse(fs.readFileSync(`${process.env.DATA_DIR}/results/${id2}.json`, 'utf8'));
ok(rec.pagamento.via === 'consulta' && rec.pagamento.modo === 'abacatepay', 'liberação registrada como consulta');

// 5 · Trocar de gateway no meio: quem já gerou Pix continua sendo liberado
const id3 = await mk();
await post(`/api/checkout/${id3}`);
const pixId3 = JSON.parse(fs.readFileSync(`${process.env.DATA_DIR}/results/${id3}.json`, 'utf8')).cobranca.id;
r = await admRaw('config', { paymentMode: 'asaas' });
ok(r.status === 400, 'Asaas sem chave também não pode ser escolhido');
await adm('config', { asaasEnv: 'sandbox', asaasKey: '$aact_hmlg_000TESTE', paymentMode: 'asaas' });
ok((await adm('config')).paymentMode === 'asaas', 'painel troca o gateway para o Asaas');
ok((await view(id3)).pix && (await view(id3)).pix.qr.startsWith('data:image/png;base64,iVBOR'), 'o Pix da AbacatePay já gerado continua aparecendo');
await fetch(`${MOCK}/__pay?id=${pixId3}`);
await new Promise(res => setTimeout(res, 4100));
ok((await (await fetch(`${BASE}/api/checkout/${id3}/status`)).json()).pago, 'Pix da AbacatePay pago depois da troca é liberado mesmo com o Asaas ativo');
const id4 = await mk();
r = await post(`/api/checkout/${id4}`);
ok(r.status === 400 && (await r.json()).precisaCpf, 'com o Asaas ativo, um Pix novo volta a pedir CPF');
const pv = await (await post(`/api/checkout/${id4}`, { cpf: '52998224725' })).json();
ok(pv.pix && pv.pix.qr.startsWith('data:image/png;base64,iVBOR') && !pv.pix.qr.includes('base64,data:'), 'Pix do Asaas continua com QR correto');
ok(JSON.parse(fs.readFileSync(`${process.env.DATA_DIR}/results/${id4}.json`, 'utf8')).cobranca.gateway === 'asaas', 'cobrança nova registrada como Asaas');
await adm('config', { paymentMode: 'abacatepay' });

// 6 · Navegador: pagar sem CPF, liberar sozinho e oferta extra pela AbacatePay
const browser = semAvisoCookies(await chromium.launch({ executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome' }));
// IP próprio: o limite de Pix por IP não interfere nas outras suítes.
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, extraHTTPHeaders: ipf() });
const errs = [];
const admin = await ctx.newPage(); admin.on('pageerror', e => errs.push(String(e)));
await admin.goto(`${BASE}/admin-secret`); await admin.fill('#senha', env.ADMIN_PASSWORD); await admin.click('button[type=submit]');
await admin.click('[data-aba-btn=pagamento]'); await admin.waitForSelector('#abacateKey');
ok(await admin.isChecked('input[name=pm][value=abacatepay]') && /principal/.test(await admin.textContent('label:has(input[value=abacatepay])')), 'painel mostra AbacatePay marcada como principal');
ok((await admin.inputValue('#abWhSecret')) === secret && /modo teste/.test(await admin.textContent('#abacateKeyInfo')), 'painel mostra o secret e avisa que a chave é de teste');
await adm('config', { clearAsaasKey: true });
await admin.reload(); await admin.waitForSelector('#abacateKey');
await admin.click('label:has(input[value=asaas])'); await admin.waitForTimeout(600);
ok(/chave do Asaas/.test(await admin.textContent('#pmMsg')) && await admin.isChecked('input[name=pm][value=abacatepay]'), 'escolher o Asaas sem chave mostra o aviso e volta para a AbacatePay');
await admin.locator('#h-ab').locator('xpath=ancestor::section').screenshot({ path: 'lab/abacate/painel-abacatepay.png' });
// e-book para a oferta extra
fs.writeFileSync('lab/abacate/ebook.pdf', Buffer.from('%PDF-1.4\nebook\n%%EOF'));
await admin.setInputFiles('input[data-up="1"]', 'lab/abacate/ebook.pdf');
await admin.waitForFunction(() => /E-book 1 enviado/.test(document.getElementById('upMsg').textContent), null, { timeout: 15000 });
await admin.fill('#ebT1', 'Guia da entrevista'); await admin.check('#upAtivo'); await admin.fill('#upPreco', '9.90'); await admin.fill('#upPrecoDe', '47');
await admin.click('#saveUp'); await admin.waitForTimeout(600);

const id5 = await mk();
const pg = await ctx.newPage(); pg.on('pageerror', e => errs.push(String(e)));
await pg.goto(`${BASE}/resultado/${id5}`); await pg.waitForSelector('#pay');
await pg.click('#pay'); await pg.waitForSelector('.pix');
ok(/No app do banco, o Pix aparece no nome de Maria Teste da Silva \(Campo Grande\), responsável pela Vaga Certa/.test(await pg.textContent('.pix__quem')), 'aviso de quem recebe o Pix (nome e cidade tirados do código Pix)');
await pg.locator('.pix').screenshot({ path: 'lab/pix-recebedor.png' });
ok(await pg.locator('#cpf').count() === 0, 'clicar em pagar mostra o Pix direto, sem campo de CPF');
ok(await pg.evaluate(() => document.querySelector('.pix__qr').naturalWidth > 0) && /^0002010102/.test(await pg.inputValue('#pixCode')), 'QR Code carregado e código copia e cola na tela');
ok(/Válido até \d{2}\/\d{2}\/\d{4} às \d{2}:\d{2}/.test(await pg.textContent('.pix')), 'validade no horário de Brasília: ' + (await pg.textContent('.pix .vc-note')).trim());
await pg.locator('.offer').screenshot({ path: 'lab/abacate/pix-sem-cpf.png' });
const pixId5 = JSON.parse(fs.readFileSync(`${process.env.DATA_DIR}/results/${id5}.json`, 'utf8')).cobranca.id;
await fetch(`${MOCK}/__pay?id=${pixId5}`);
await pg.waitForSelector('.unlocked', { timeout: 15000 });
ok(/Tudo liberado/.test(await pg.textContent('.unlocked')), 'pagou: a página libera sozinha');
await pg.waitForSelector('#upBuy'); await pg.click('#upBuy'); await pg.waitForSelector('#upArea .pix');
ok(await pg.locator('#upCpf').count() === 0, 'oferta extra também gera o Pix sem CPF');
lc = await lastCreate();
ok(lc.body.data.amount === 990 && lc.body.data.externalId === `${id5}.up` && lc.body.data.metadata.tipo === 'upsell', 'Pix da oferta extra: 990 centavos, referência .up');
const upId = JSON.parse(fs.readFileSync(`${process.env.DATA_DIR}/results/${id5}.json`, 'utf8')).upsell.cobranca.id;
await fetch(`${MOCK}/__pay?id=${upId}`);
r = await wh(secret, evento(upId, `${id5}.up`));
ok(r.status === 200 && (await view(id5)).upsell.pago, 'webhook libera a oferta extra');
await pg.waitForSelector('a[href*="/ebook/"]', { timeout: 15000 });
ok(true, 'página mostra o download do e-book');
ok(!errs.length, 'sem erros de JavaScript: ' + (errs.join(' | ') || 'nenhum'));

// Deixa como encontrou: oferta extra desligada e sem e-book, pagamento desligado.
await admin.reload(); await admin.waitForSelector('#upAtivo');
await admin.uncheck('#upAtivo'); await admin.click('#saveUp'); await admin.waitForTimeout(400);
admin.once('dialog', d => d.accept());
if (await admin.locator('[data-del="1"]').count()) { await admin.click('[data-del="1"]'); await admin.waitForTimeout(600); }
await adm('config', { paymentMode: 'desligado' });
ok((await admin.textContent('#upStatus')).includes('Desligado'), 'oferta extra desligada no fim do teste');
await browser.close();
console.log(falhas ? `\n${falhas} FALHA(S)` : '\nTudo certo.');
process.exit(falhas ? 1 : 0);
