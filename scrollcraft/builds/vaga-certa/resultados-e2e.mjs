// Painel: "Últimos resultados" paginado (50 por página), filtro "Só pagos" e coluna de origem (UTM).
// Uso: BASE=http://localhost:3002 DATA_DIR=... node resultados-e2e.mjs fixtures/sample.json
// Requer: mock-asaas (4600); servidor com ASAAS_BASE_URL=http://localhost:4600. Use uma pasta de dados limpa.
import fs from 'node:fs';
import { chromium } from 'playwright-core';
import { semAvisoCookies } from './fixtures/sem-aviso.mjs';
const BASE = process.env.BASE || 'http://localhost:3002', MOCKAS = 'http://localhost:4600', DATA = process.env.DATA_DIR;
const env = Object.fromEntries(fs.readFileSync('../../../.env', 'utf8').split('\n').filter(l => l.includes('=')).map(l => [l.split('=')[0], l.slice(l.indexOf('=') + 1)]));
const sample = JSON.parse(fs.readFileSync(process.argv[2], 'utf8'));
let falhas = 0; const ok = (c, m) => { if (!c) falhas++; console.log((c ? 'OK   ' : 'FALHA') + ' ' + m); };
fs.mkdirSync('lab/resultados', { recursive: true });

const login = await fetch(`${BASE}/admin-secret/login`, { method: 'POST', redirect: 'manual', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: 'senha=' + encodeURIComponent(env.ADMIN_PASSWORD) });
const cookie = (login.headers.get('set-cookie') || '').split(';')[0];
const adm = (path, body) => fetch(`${BASE}/admin-secret/api/${path}`, { method: body ? 'POST' : 'GET', headers: { Cookie: cookie, 'X-VC-Admin': '1', 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined }).then(r => r.json());
await adm('config', { paymentMode: 'asaas', asaasEnv: 'producao', asaasKey: '$aact_prod_000TESTE', preco: { por: 12.9, de: 64.5 } });
const tok = (await adm('config')).asaasWebhookToken || (await adm('config', { gerarWebhookToken: true }), (await adm('config')).asaasWebhookToken);
const ipf = () => ({ 'X-Forwarded-For': `10.11.${Math.floor(Math.random() * 250)}.${Math.floor(Math.random() * 250)}` });
const utm = (s, m, c = '') => ({ Cookie: 'vc_utm=' + encodeURIComponent(JSON.stringify({ s, m, c, d: Date.now() })) });
const novo = async (extra, h = {}) => (await (await fetch(`${BASE}/api/analisar`, { method: 'POST', headers: { 'Content-Type': 'application/json', ...ipf(), ...h }, body: JSON.stringify({ ...sample, ...extra }) })).json()).id;
const pagar = async id => {
  await fetch(`${BASE}/api/checkout/${id}`, { method: 'POST', headers: { 'Content-Type': 'application/json', ...ipf() }, body: '{"cpf":"52998224725"}' });
  const rec = JSON.parse(fs.readFileSync(`${DATA}/results/${id}.json`, 'utf8'));
  await fetch(`${MOCKAS}/__pay/${rec.cobranca.id}`);
  await fetch(`${BASE}/api/pagamento/webhook`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'asaas-access-token': tok }, body: JSON.stringify({ event: 'PAYMENT_RECEIVED', payment: { id: rec.cobranca.id, externalReference: id } }) });
};

// 57 resultados: 3 vendas (2 por link de parceiro, 1 direta)
const vendaA = await novo({ nome: 'Venda Parceiro Story' }, utm('vagascg', 'story', 'dezembro')); await pagar(vendaA);
const vendaB = await novo({ nome: 'Venda Parceiro Grupos' }, utm('dourados', 'grupos')); await pagar(vendaB);
const vendaC = await novo({ nome: 'Venda Direta' }); await pagar(vendaC);
for (let i = 0; i < 54; i++) await novo({ nome: 'Previa Numero ' + (i + 1) }, i % 3 ? {} : utm('vagascg', 'feed'));

let d = await adm('resultados');
ok(d.total === 57 && d.pagina === 1 && d.paginas === 2 && d.itens.length === 50 && d.filtrados === 57, `página 1: 50 de 57 (${d.paginas} páginas)`);
const p2 = await adm('resultados?pagina=2');
ok(p2.pagina === 2 && p2.itens.length === 7 && !p2.itens.some(x => d.itens.some(y => y.id === x.id)), 'página 2: os 7 restantes, sem repetir');
ok((await adm('resultados?pagina=99')).pagina === 2, 'página além do fim volta para a última');
d = await adm('resultados?status=pagos');
ok(d.filtrados === 3 && d.itens.every(x => x.pago) && d.total === 57 && d.pagos === 3, '"Só pagos": as 3 vendas (totais do topo continuam com todos)');
const a = d.itens.find(x => x.id === vendaA), b = d.itens.find(x => x.id === vendaB), c = d.itens.find(x => x.id === vendaC);
ok(a.utm.source === 'vagascg' && a.utm.medium === 'story' && a.utm.campaign === 'dezembro' && b.utm.source === 'dourados' && b.utm.medium === 'grupos' && !c.utm, 'cada venda traz a UTM (ou nada, se foi direta)');

const browser = semAvisoCookies(await chromium.launch({ executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome' }));
const pg = await browser.newPage({ viewport: { width: 1280, height: 900 } });
const errs = []; pg.on('pageerror', e => errs.push(String(e)));
await pg.goto(`${BASE}/admin-secret`); await pg.fill('#senha', env.ADMIN_PASSWORD); await pg.click('button[type=submit]'); await pg.click('[data-aba-btn=resultados]');
await pg.waitForFunction(() => document.querySelectorAll('#rows tr').length === 50);
ok(/Página 1 de 2 · 57 resultados/.test(await pg.textContent('#pgInfo')) && await pg.isDisabled('#pgPrev'), 'painel: 50 linhas e "Página 1 de 2 · 57 resultados"');
ok(/Origem \(UTM\)/.test(await pg.$eval('#rows', el => el.closest('table').querySelector('thead').textContent)), 'painel: coluna "Origem (UTM)"');
await pg.click('#pgNext'); await pg.waitForFunction(() => document.querySelectorAll('#rows tr').length === 7);
ok(/Página 2 de 2/.test(await pg.textContent('#pgInfo')) && await pg.isDisabled('#pgNext'), 'painel: "Próxima" leva à página 2 (7 linhas)');
await pg.click('#pgPrev'); await pg.waitForFunction(() => document.querySelectorAll('#rows tr').length === 50);
await pg.selectOption('#fStatus', 'pagos'); await pg.waitForFunction(() => document.querySelectorAll('#rows tr').length === 3);
const linhas = await pg.$$eval('#rows tr', trs => trs.map(t => t.textContent.replace(/\s+/g, ' ')));
ok(linhas.some(t => /Venda Parceiro Story.*vagascg.*story.*dezembro/.test(t)) && linhas.some(t => /Venda Parceiro Grupos.*dourados.*grupos/.test(t)) && linhas.some(t => /Venda Direta.*Direto/.test(t)), 'painel "Só pagos": 3 vendas com a origem de cada uma');
ok(await pg.isHidden('#pager'), 'uma página só: sem botões de página');
await pg.locator('#h-res').locator('xpath=ancestor::section').screenshot({ path: 'lab/resultados/vendas.png' });
ok(!errs.length, 'sem erros de JavaScript' + (errs.length ? ': ' + errs.join(' | ') : ''));
await browser.close();
await adm('config', { paymentMode: 'desligado', asaasEnv: 'sandbox' });
process.exit(falhas ? 1 : 0);
