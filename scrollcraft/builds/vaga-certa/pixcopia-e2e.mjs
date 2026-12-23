// Tela do Pix: o código é copiado sozinho ao gerar, e "Copiar link" não deixa a pessoa ir ao banco com o link no lugar do código.
// Uso: BASE=http://localhost:3002 DATA_DIR=... node pixcopia-e2e.mjs fixtures/sample.json
// Requer: mock-abacatepay (4800) e mock-asaas (4600). Use uma pasta de dados limpa.
import fs from 'node:fs';
import { chromium } from 'playwright-core';
import { semAvisoCookies } from './fixtures/sem-aviso.mjs';
const BASE = process.env.BASE || 'http://localhost:3002', MOCK = 'http://localhost:4800';
const env = Object.fromEntries(fs.readFileSync('../../../.env', 'utf8').split('\n').filter(l => l.includes('=')).map(l => [l.split('=')[0], l.slice(l.indexOf('=') + 1)]));
const sample = JSON.parse(fs.readFileSync(process.argv[2], 'utf8'));
let falhas = 0; const ok = (c, m) => { if (!c) falhas++; console.log((c ? 'OK   ' : 'FALHA') + ' ' + m); };
fs.mkdirSync('lab/pixcopia', { recursive: true });
const ip = () => `10.21.${Math.floor(Math.random() * 250)}.${Math.floor(Math.random() * 250)}`;
const login = await fetch(`${BASE}/admin-secret/login`, { method: 'POST', redirect: 'manual', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: 'senha=' + encodeURIComponent(env.ADMIN_PASSWORD) });
const cookie = (login.headers.get('set-cookie') || '').split(';')[0];
const adm = (p, body) => fetch(`${BASE}/admin-secret/api/${p}`, { method: body ? 'POST' : 'GET', headers: { Cookie: cookie, 'X-VC-Admin': '1', 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined }).then(r => r.json());
const mk = async () => (await (await fetch(`${BASE}/api/analisar`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Forwarded-For': ip() }, body: JSON.stringify(sample) })).json()).id;
const totais = async () => { await new Promise(r => setTimeout(r, 250)); return (await adm('metricas?de=&ate=')).totais; };
await adm('config', { abacateKey: 'abc_dev_teste1234567890', asaasEnv: 'sandbox', asaasKey: '$aact_hmlg_000TESTE' });
await adm('config', { paymentMode: 'abacatepay', preco: { por: 19.89, de: 91 }, ofertaFim: '' });

const browser = semAvisoCookies(await chromium.launch({ executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome' }));
const errs = [];
// O contador ignora robôs, e o Chrome de teste se apresenta como um: aqui ele usa o nome de um celular comum.
const UA = 'Mozilla/5.0 (Linux; Android 14; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Mobile Safari/537.36';
/* Um celular novo: "antes" roda na página antes do site, para imitar aparelhos que bloqueiam a cópia. */
async function celular({ permite = true, antes, largura = 390 } = {}) {
  const ctx = await browser.newContext({ viewport: { width: largura, height: 844 }, isMobile: largura < 700, hasTouch: largura < 700, userAgent: UA, permissions: permite ? ['clipboard-read', 'clipboard-write'] : [] });
  const xf = ip(); await ctx.route(`${BASE}/**`, r => r.continue({ headers: { ...r.request().headers(), 'x-forwarded-for': xf } }));
  if (antes) await ctx.addInitScript(antes);
  const pg = await ctx.newPage(); pg.on('pageerror', e => errs.push(e.message)); return pg;
}
const area = pg => pg.evaluate(() => navigator.clipboard.readText());
const codigo = pg => pg.inputValue('#pixCode');
const abrir = async pg => { const id = await mk(); await pg.goto(`${BASE}/resultado/${id}`); await pg.waitForSelector('#pay'); return id; };

// 1 · Copia sozinho e conta separado do toque no botão
const m0 = await totais(), dif = async k => ((await totais())[k] || 0) - (m0[k] || 0);
let pg = await celular(); let id = await abrir(pg);
await pg.evaluate(() => navigator.clipboard.writeText('antes'));
await pg.click('#pay'); await pg.waitForSelector('#copyStatus.ok');
ok(await area(pg) === await codigo(pg) && /^000201/.test(await area(pg)), 'gerar o Pix já deixa o código copiado, sem outro toque');
ok(/já copiado.*Pix Copia e Cola/.test(await pg.textContent('#copyStatus')) && await pg.isVisible('#copyPix'), 'a tela avisa que copiou e o botão continua lá');
ok(await dif('pix_auto') === 1 && await dif('pix_codigo') === 1 && !(await dif('pix_copiado')) && !(await dif('pix_falha_copia')), 'painel: cópia automática contada separada do toque');
await pg.locator('.pix').screenshot({ path: 'lab/pixcopia/pix-390.png' });
const y = s => pg.evaluate(q => document.querySelector(q).getBoundingClientRect().top, s);
ok(await y('.pix__steps') < await y('.pix .keep') && await y('#copyPix') < await y('.pix__steps'), 'ordem no celular: copiar, passos do banco e só depois guardar o link');
ok(await pg.evaluate(() => document.documentElement.scrollWidth <= innerWidth), '390 px sem rolagem lateral');

// 2 · "Copiar link" avisa que trocou o código e devolve com um toque
const zap = pg.locator('.pix .keep__acoes > *').first();
ok(/WhatsApp/.test(await zap.textContent()), 'na espera do Pix, guardar pelo WhatsApp vem primeiro (não mexe no código copiado)');
await pg.click('.pix [data-copiar-link]'); await pg.waitForSelector('[data-copiar-pix]');
ok(await area(pg) === `${BASE}/resultado/${id}`, '"Copiar link" copia o link');
ok(/Você copiou o link\. Copie o código Pix de novo/.test(await pg.textContent('#copyStatus.bad')) && !/já copiado/.test(await pg.textContent('.pix')), 'a tela para de dizer que o código está copiado e avisa');
await pg.locator('.pix').screenshot({ path: 'lab/pixcopia/link-390.png' });
await pg.click('[data-copiar-pix]'); await pg.waitForSelector('#copyStatus.ok');
ok(await area(pg) === await codigo(pg) && /copiado de novo/.test(await pg.textContent('.keep__msg')), 'um toque devolve o código Pix');
ok(await dif('pix_copiado') === 1 && await dif('pix_codigo') === 1, 'painel: o toque conta como toque e a pessoa não é contada duas vezes');

// 3 · Quem pagou: "Copiar link" sem aviso de Pix
const rec = JSON.parse(fs.readFileSync(`${process.env.DATA_DIR}/results/${id}.json`, 'utf8'));
await fetch(`${MOCK}/__pay?id=${rec.cobranca.id}`); await pg.waitForSelector('.unlocked .keep', { timeout: 20000 });
ok(/Copiar link/.test(await pg.locator('.unlocked .keep__acoes > *').first().textContent()), 'depois de pagar, "Copiar link" volta a ser o primeiro');
await pg.click('.unlocked [data-copiar-link]'); await pg.waitForTimeout(300);
ok(await area(pg) === `${BASE}/resultado/${id}` && !(await pg.locator('[data-copiar-pix]').count()), 'depois de pagar, copiar o link não fala em Pix');
await pg.context().close();

// 4 · iPhone: a cópia só vale se começar no próprio toque, antes de o Pix chegar
pg = await celular({ antes: () => {
  window.__ordem = [];
  navigator.clipboard.writeText = () => { window.__ordem.push('writeText'); return Promise.reject(new DOMException('fora do toque', 'NotAllowedError')); };
  navigator.clipboard.write = itens => { window.__ordem.push('write'); return itens[0].getType('text/plain').then(b => b.text()).then(t => { window.__copiado = t; }); };
} });
await abrir(pg);
await pg.route('**/api/checkout/*', async r => { await new Promise(x => setTimeout(x, 2500)); await pg.evaluate(() => window.__ordem.push('pix')); await r.continue(); });
await pg.click('#pay'); await pg.waitForSelector('#copyStatus.ok', { timeout: 15000 });
ok((await pg.evaluate(() => window.__ordem.join())) === 'write,pix' && await pg.evaluate(() => window.__copiado) === await codigo(pg), 'iPhone: a cópia começa no toque e recebe o código quando ele chega (Pix demorou 2,5 s)');
await pg.context().close();

pg = await celular(); await abrir(pg);
await pg.route('**/api/checkout/*', async r => { await new Promise(x => setTimeout(x, 6000)); await r.continue(); });
await pg.click('#pay'); await pg.waitForSelector('#copyStatus.ok', { timeout: 15000 });
ok(await area(pg) === await codigo(pg), 'Chrome de verdade com internet lenta (Pix em 6 s): também sai copiado');
await pg.context().close();

// 5 · Navegador antigo, sem a cópia com promessa
pg = await celular({ antes: () => { delete window.ClipboardItem; } });
await abrir(pg); await pg.click('#pay'); await pg.waitForSelector('#copyStatus.ok');
ok(await area(pg) === await codigo(pg), 'navegador antigo: copia do jeito simples');
await pg.context().close();

// 6 · Aparelho que bloqueia a cópia: nada de aviso falso, e o botão funciona como antes
const m1 = await totais();
pg = await celular({ permite: false, antes: () => {
  const nao = () => Promise.reject(new DOMException('bloqueado', 'NotAllowedError'));
  navigator.clipboard.write = nao; navigator.clipboard.writeText = nao; document.execCommand = () => false;
} });
await abrir(pg); await pg.click('#pay'); await pg.waitForSelector('.pix'); await pg.waitForTimeout(700);
ok((await pg.textContent('#copyStatus')) === '' && (await pg.textContent('#copyPix')) === 'Copiar código Pix', 'cópia bloqueada: a tela não diz que copiou nem mostra erro');
ok(((await totais()).pix_auto || 0) === (m1.pix_auto || 0) && ((await totais()).pix_falha_copia || 0) === (m1.pix_falha_copia || 0), 'cópia bloqueada: não conta como copiado nem como falha');
await pg.click('#copyPix'); ok(/Toque e segure o código/.test(await pg.textContent('#copyStatus.bad')), 'cópia bloqueada: ao tocar no botão, ensina a copiar à mão');
await pg.context().close();

// 7 · Pix que não saiu não mexe no que a pessoa tinha copiado
pg = await celular(); await abrir(pg);
await pg.evaluate(() => navigator.clipboard.writeText('minha anotação'));
await pg.route('**/api/checkout/*', r => r.fulfill({ status: 502, contentType: 'application/json', body: '{"erro":"Não foi possível gerar o Pix."}' }));
await pg.click('#pay'); await pg.waitForSelector('#payMsg.bad'); await pg.waitForTimeout(300);
ok(await area(pg) === 'minha anotação' && /Gerar Pix/.test(await pg.textContent('#pay')), 'Pix não saiu: mostra o erro e não apaga o que estava copiado');
await pg.context().close();

// 8 · Asaas (com CPF) e computador
await adm('config', { paymentMode: 'asaas' });
pg = await celular({ largura: 1280 }); await abrir(pg);
await pg.click('#pay'); await pg.fill('#cpf', '52998224725'); await pg.press('#cpf', 'Enter'); await pg.waitForSelector('#copyStatus.ok');
ok(await area(pg) === await codigo(pg), 'Pix com CPF, no computador: também sai copiado');
await pg.locator('.pix').screenshot({ path: 'lab/pixcopia/pix-1280.png' });
await pg.reload(); await pg.waitForSelector('.pix');
ok((await pg.textContent('#copyStatus')) === '', 'quem volta à página com o Pix pronto não recebe aviso de cópia que não aconteceu');
await adm('config', { paymentMode: 'abacatepay' });

ok(!errs.length, 'nenhum erro de JavaScript' + (errs.length ? ': ' + errs.join(' | ') : ''));
await browser.close();
console.log(falhas ? `\n${falhas} FALHA(S)` : '\nTudo certo');
process.exit(falhas ? 1 : 0);
