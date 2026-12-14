// Privacidade (LGPD): página da política, links, aviso de cookies (Clarity só depois do aceite),
// apagar dados a pedido, parar avisos no WhatsApp e prazo de guarda de pedidos sem pagamento.
// Uso: BASE=http://localhost:3002 DATA_DIR=... node privacidade-e2e.mjs fixtures/sample.json
// Requer: mock-asaas (4600); servidor com ASAAS_BASE_URL=http://localhost:4600 e PARCEIROS_CONTAR_SANDBOX=1
import fs from 'node:fs';
import { chromium } from 'playwright-core';
const BASE = process.env.BASE || 'http://localhost:3002', MOCKAS = 'http://localhost:4600', DATA = process.env.DATA_DIR;
const env = Object.fromEntries(fs.readFileSync('../../../.env', 'utf8').split('\n').filter(l => l.includes('=')).map(l => [l.split('=')[0], l.slice(l.indexOf('=') + 1)]));
const sample = JSON.parse(fs.readFileSync(process.argv[2], 'utf8'));
let falhas = 0; const ok = (c, m) => { if (!c) falhas++; console.log((c ? 'OK   ' : 'FALHA') + ' ' + m); };
fs.mkdirSync('lab/privacidade', { recursive: true });

const login = await fetch(`${BASE}/admin-secret/login`, { method: 'POST', redirect: 'manual', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: 'senha=' + encodeURIComponent(env.ADMIN_PASSWORD) });
const cookie = (login.headers.get('set-cookie') || '').split(';')[0];
const admRaw = (path, body) => fetch(`${BASE}/admin-secret/api/${path}`, { method: body ? 'POST' : 'GET', headers: { Cookie: cookie, 'X-VC-Admin': '1', 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });
const adm = (path, body) => admRaw(path, body).then(r => r.json());
await adm('config', { paymentMode: 'asaas', asaasEnv: 'producao', asaasKey: '$aact_prod_000TESTE', preco: { por: 12.9, de: 64.5 }, ofertaFim: '' });
const tok = (await adm('config')).asaasWebhookToken || (await adm('config', { gerarWebhookToken: true }), (await adm('config')).asaasWebhookToken);
const ipf = () => ({ 'X-Forwarded-For': `10.9.${Math.floor(Math.random() * 250)}.${Math.floor(Math.random() * 250)}` });
const utmCk = 'vc_utm=' + encodeURIComponent(JSON.stringify({ s: 'lgpd', m: 'story', c: '', d: Date.now() }));
const novo = async (extra, h = {}) => (await (await fetch(`${BASE}/api/analisar`, { method: 'POST', headers: { 'Content-Type': 'application/json', ...ipf(), ...h }, body: JSON.stringify({ ...sample, ...extra }) })).json()).id;
const pix = async id => (await fetch(`${BASE}/api/checkout/${id}`, { method: 'POST', headers: { 'Content-Type': 'application/json', ...ipf() }, body: '{"cpf":"52998224725"}' })).json();
const pagar = async id => {
  const rec = JSON.parse(fs.readFileSync(`${DATA}/results/${id}.json`, 'utf8'));
  await fetch(`${MOCKAS}/__pay/${rec.cobranca.id}`);
  return fetch(`${BASE}/api/pagamento/webhook`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'asaas-access-token': tok }, body: JSON.stringify({ event: 'PAYMENT_RECEIVED', payment: { id: rec.cobranca.id, externalReference: id } }) });
};
const arq = id => `${DATA}/results/${id}.json`;
const rec = id => JSON.parse(fs.readFileSync(arq(id), 'utf8'));

// ---------------------------------------------------------------- página e links
let r = await fetch(`${BASE}/privacidade`); let html = await r.text();
ok(r.status === 200 && /THALYSON EMANUEL DE SOUZA PINTO LTDA/.test(html) && /69\.313\.127\/0001-67/.test(html) && /thalysonemanuel@protonmail\.com/.test(html), '/privacidade abre com razão social, CNPJ e e-mail de contato');
ok(/OpenRouter/.test(html) && /Anthropic/.test(html) && /AbacatePay/.test(html) && /Clarity/.test(html) && /90 dias/.test(html) && /art\. 18/.test(html) && /ANPD/.test(html), 'política cita os operadores, o prazo de 90 dias, os direitos e a ANPD');
html = await (await fetch(`${BASE}/`)).text();
ok(/href="\/privacidade">Política de privacidade/.test(html) && /data-cookies/.test(html), 'página inicial tem link da política e das preferências de cookies');
ok(!/clarity\.ms\/tag/.test(html) && /\/js\/consent\.js/.test(html), 'Clarity não vem direto no HTML (só pelo aviso de cookies)');
for (const pg of ['quiz', 'enviar']) { const h = await (await fetch(`${BASE}/${pg}`)).text(); ok(!/clarity\.ms\/tag/.test(h) && /consent\.js/.test(h), `/${pg} sem Clarity direto, com aviso de cookies`); }
ok((fs.readFileSync('../../../public/js/quiz.js', 'utf8').match(/minha análise\. <a href="\/privacidade"[^>]*>Política de privacidade/g) || []).length === 2 && !/não são vendidos/.test(fs.readFileSync('../../../public/js/quiz.js', 'utf8')), 'autorização do quiz e do envio tem link para a política');

// ---------------------------------------------------------------- busca, parar avisos e apagar
const semPagar = await novo({ nome: 'Rita Apagar Silva', whatsapp: '67922220001' });
fs.writeFileSync(`${DATA}/fotos-pro/${semPagar}.png`, 'x');
let lista = await adm('resultados?q=rita apagar');
ok(lista.itens.length === 1 && lista.itens[0].id === semPagar && lista.itens[0].contatoWhats, 'busca por nome no painel acha só o pedido');
ok((await adm('resultados?q=922220001')).itens.length === 1, 'busca pelo WhatsApp acha o pedido');
await adm(`resultados/${semPagar}/sem-whats`, {});
ok(rec(semPagar).contatoWhats === false, '"Parar avisos" tira a autorização de WhatsApp');
r = await adm(`resultados/${semPagar}/apagar`, {});
ok(r.feito === 'apagado' && !fs.existsSync(arq(semPagar)) && !fs.existsSync(`${DATA}/fotos-pro/${semPagar}.png`), 'pedido sem pagamento: arquivo e foto apagados');
ok((await fetch(`${BASE}/api/resultado/${semPagar}`)).status === 404, 'página do resultado apagado não abre');
ok((await admRaw(`resultados/${semPagar}/apagar`, {})).status === 404, 'apagar de novo: não encontrado');

const pago = await novo({ nome: 'Paulo Pagou Lima', whatsapp: '67922220002', email: 'paulo@exemplo.com' }, { Cookie: utmCk });
await pix(pago); await pagar(pago);
ok(rec(pago).pago && rec(pago).utm && rec(pago).utm.source === 'lgpd', 'pedido pago com UTM');
const antes = (await adm('parceiros')).relatorio.porSource.find(x => x.source === 'lgpd') || {};
r = await adm(`resultados/${pago}/apagar`, {});
const an = rec(pago), txt = JSON.stringify(an);
ok(r.feito === 'anonimizado' && an.apagado && an.pago && an.pagamento && an.cobranca && an.cobranca.valor && an.utm.source === 'lgpd', 'pedido pago: fica o registro da venda (pagamento, cobrança e UTM)');
ok(!/Paulo|922220002|paulo@exemplo|52998224725/.test(txt) && !an.respostas && !an.analise && !an.pessoal.whatsapp, 'pedido pago: sem nome, contato, CPF, respostas nem análise');
ok((await fetch(`${BASE}/api/resultado/${pago}`)).status === 404 && (await fetch(`${BASE}/curriculo/${pago}/simples.pdf`)).status !== 200, 'resultado e PDF do pedido apagado não abrem mais');
const depois = (await adm('parceiros')).relatorio.porSource.find(x => x.source === 'lgpd') || {};
ok(antes.vendas >= 1 && depois.vendas === antes.vendas, 'venda continua contando para o parceiro depois de apagar os dados');
lista = await adm('resultados');
const linha = lista.itens.find(x => x.id === pago);
ok(linha && linha.apagado && linha.nome === '(dados apagados)' && linha.pago, 'painel mostra o pedido pago como "(dados apagados)"');

// ---------------------------------------------------------------- prazo de guarda
ok((await admRaw('config', { retencaoDias: 3 })).status === 400, 'prazo abaixo de 7 dias é recusado');
await adm('config', { retencaoDias: 90 });
const velho = await novo({ nome: 'Velho Sem Pagar' }), velhoPago = await novo({ nome: 'Velho Pago' }), recente = await novo({ nome: 'Recente Sem Pagar' });
await pix(velhoPago); await pagar(velhoPago);
for (const id of [velho, velhoPago]) { const x = rec(id); x.criadoEm = new Date(Date.now() - 91 * 864e5).toISOString(); fs.writeFileSync(arq(id), JSON.stringify(x)); }
r = await adm('privacidade/limpar', {});
ok(r.apagados === 1 && !fs.existsSync(arq(velho)), 'pedido sem pagamento com mais de 90 dias é apagado');
ok(fs.existsSync(arq(velhoPago)) && rec(velhoPago).pessoal.nome === 'Velho Pago' && fs.existsSync(arq(recente)), 'pedido pago antigo e pedido recente continuam');

// ---------------------------------------------------------------- navegador: aviso de cookies
const browser = await chromium.launch({ executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome' });
const errs = [];
const nova = async (w = 390, h = 844) => {
  const ctx = await browser.newContext({ viewport: { width: w, height: h } });
  const pg = await ctx.newPage(); pg.on('pageerror', e => errs.push(String(e)));
  pg.claritys = 0;
  await pg.route('**/www.clarity.ms/**', route => { pg.claritys++; route.fulfill({ status: 200, contentType: 'text/javascript', body: '' }); });
  return pg;
};
let pg = await nova();
await pg.goto(BASE + '/'); await pg.waitForSelector('#vcCk');
ok(pg.claritys === 0 && await pg.evaluate(() => typeof window.clarity) === 'undefined', 'antes de escolher: aviso aparece e o Clarity não carrega');
await pg.screenshot({ path: 'lab/privacidade/aviso-390.png' });
const box = await pg.locator('#vcCk').boundingBox();
ok(box.width <= 390 && box.y + box.height <= 844, 'aviso cabe na tela do celular');
await pg.click('[data-ck=nao]');
ok(await pg.locator('#vcCk').count() === 0 && pg.claritys === 0, '"Só os necessários": aviso some, Clarity não carrega');
await pg.reload(); await pg.waitForTimeout(600);
ok(await pg.locator('#vcCk').count() === 0 && pg.claritys === 0, 'escolha fica guardada: sem aviso e sem Clarity ao voltar');
await pg.click('footer [data-cookies]'); await pg.waitForSelector('#vcCk');
ok(true, 'link "Cookies" do rodapé reabre o aviso');
await pg.click('[data-ck=sim]'); await pg.waitForTimeout(500);
ok(pg.claritys === 1 && await pg.evaluate(() => typeof window.clarity) === 'function', '"Aceitar": Clarity carrega na hora');
await pg.goto(BASE + '/quiz'); await pg.waitForTimeout(600);
ok(await pg.locator('#vcCk').count() === 0 && pg.claritys === 2, 'com aceite: Clarity carrega nas outras páginas sem aviso');
await pg.goto(BASE + '/privacidade'); await pg.click('[data-cookies]'); await pg.waitForSelector('#vcCk');
await Promise.all([pg.waitForEvent('load'), pg.click('[data-ck=nao]')]);
await pg.waitForTimeout(500); const n = pg.claritys;
await pg.goto(BASE + '/'); await pg.waitForTimeout(600);
ok(pg.claritys === n && await pg.evaluate(() => localStorage.getItem('vc_cookies')) === 'nao', 'retirar o aceite na política: Clarity para de carregar');
await pg.goto(BASE + '/privacidade'); await pg.screenshot({ path: 'lab/privacidade/politica-390.png', fullPage: true });
ok(await pg.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'política sem rolagem lateral em 390 px');

// Resultado: rodapé com a política; o aviso não cobre o botão de pagar depois da escolha
pg = await nova();
await pg.goto(`${BASE}/resultado/${recente}`); await pg.waitForSelector('.rfoot');
ok(/Política de privacidade/.test(await pg.textContent('.rfoot')), 'página do resultado tem link da política no rodapé');
await pg.click('[data-ck=sim]');
// Revisão do quiz: link da política na autorização
pg = await nova(1280, 900);
await pg.goto(`${BASE}/privacidade`); await pg.screenshot({ path: 'lab/privacidade/politica-1280.png' });
ok(await pg.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'política sem rolagem lateral em 1280 px');

// Painel: busca e apagar com confirmação
pg = await nova(1280, 900);
pg.on('dialog', d => d.accept());
await pg.goto(`${BASE}/admin-secret`); await pg.fill('#senha', env.ADMIN_PASSWORD); await pg.click('button[type=submit]'); await pg.click('[data-aba-btn=resultados]');
await pg.waitForFunction(() => document.getElementById('retencaoDias').value === '90');
await pg.fill('#busca', 'Recente Sem Pagar'); await pg.click('#buscaForm button[type=submit]');
await pg.waitForFunction(() => document.querySelectorAll('#rows tr').length === 1 && /Recente/.test(document.getElementById('rows').textContent));
ok(true, 'painel: busca filtra a lista');
await pg.click('button[data-apagar]');
await pg.waitForFunction(() => /Nada encontrado/.test(document.getElementById('rows').textContent));
ok(!fs.existsSync(arq(recente)), 'painel: "Apagar dados" com confirmação apaga o pedido');
await pg.fill('#retencaoDias', '120'); await pg.click('#saveRetencao'); await pg.waitForFunction(() => /salvo/.test(document.getElementById('retencaoMsg').textContent));
ok((await adm('config')).retencaoDias === 120, 'painel salva o prazo de guarda');
ok(!errs.length, 'sem erros de JavaScript' + (errs.length ? ': ' + errs.join(' | ') : ''));
await browser.close();

await adm('config', { paymentMode: 'desligado', asaasEnv: 'sandbox', retencaoDias: 90 });
process.exit(falhas ? 1 : 0);
