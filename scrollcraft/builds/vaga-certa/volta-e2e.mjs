// Aviso "Você já tem um resultado" na página inicial, em /quiz e em /enviar: aparece para quem já gerou uma análise
// neste navegador, leva ao resultado (ou ao Pix pendente) e não impede fazer outra.
// Uso: BASE=http://localhost:3002 DATA_DIR=... node volta-e2e.mjs fixtures/sample.json
// Requer: mock-asaas (4600) e mock-openrouter (4700), para o /enviar ficar no ar. Use uma pasta de dados limpa.
import fs from 'node:fs';
import { chromium } from 'playwright-core';
import { semAvisoCookies } from './fixtures/sem-aviso.mjs';
const BASE = process.env.BASE || 'http://localhost:3002';
const env = Object.fromEntries(fs.readFileSync('../../../.env', 'utf8').split('\n').filter(l => l.includes('=')).map(l => [l.split('=')[0], l.slice(l.indexOf('=') + 1)]));
const sample = JSON.parse(fs.readFileSync(process.argv[2], 'utf8'));
let falhas = 0; const ok = (c, m) => { if (!c) falhas++; console.log((c ? 'OK   ' : 'FALHA') + ' ' + m); };
const OUT = 'lab/volta'; fs.mkdirSync(OUT, { recursive: true });

const login = await fetch(`${BASE}/admin-secret/login`, { method: 'POST', redirect: 'manual', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: 'senha=' + encodeURIComponent(env.ADMIN_PASSWORD) });
const cookie = (login.headers.get('set-cookie') || '').split(';')[0];
const adm = (p, body) => fetch(`${BASE}/admin-secret/api/${p}`, { method: 'POST', headers: { Cookie: cookie, 'X-VC-Admin': '1', 'Content-Type': 'application/json' }, body: JSON.stringify(body || {}) }).then(r => r.json());
await adm('config', { paymentMode: 'asaas', asaasEnv: 'producao', asaasKey: '$aact_prod_000TESTE', preco: { por: 12.9, de: 64.5 }, ofertaFim: '' });
const ip = () => ({ 'Content-Type': 'application/json', 'X-Forwarded-For': `10.9.${Math.floor(Math.random() * 250)}.${Math.floor(Math.random() * 250)}` });
const novo = async () => (await (await fetch(`${BASE}/api/analisar`, { method: 'POST', headers: ip(), body: JSON.stringify(sample) })).json()).id;
const pix = id => fetch(`${BASE}/api/checkout/${id}`, { method: 'POST', headers: ip(), body: '{"cpf":"52998224725"}' }).then(r => r.json());
const situacao = id => fetch(`${BASE}/api/resultado/${id}/situacao`);

const semPix = await novo(), comPix = await novo(), pago = await novo(), apagado = await novo();
await pix(comPix); await adm(`resultados/${pago}/pago`, { pago: true });
ok(JSON.stringify([await (await situacao(semPix)).json(), await (await situacao(comPix)).json(), await (await situacao(pago)).json()]) === '[{"pago":false,"pix":false},{"pago":false,"pix":true},{"pago":true,"pix":false}]', 'a consulta do aviso responde só se foi pago e se tem Pix valendo');
ok((await situacao('naoexiste12345')).status === 404, 'resultado que não existe: 404');

const browser = semAvisoCookies(await chromium.launch({ executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome' }));
const errs = [];
async function aba(w, h) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, ...(w < 500 ? { isMobile: true, hasTouch: true } : {}) });
  const pg = await ctx.newPage(); pg.on('pageerror', e => errs.push(String(e)));
  return { ctx, pg };
}
const guardar = (pg, id) => pg.evaluate(i => (i ? localStorage.setItem('vc_last_result', i) : localStorage.removeItem('vc_last_result')), id);
// Com um código válido guardado, a página pergunta a situação dele: espera a resposta (ou a falha) antes de conferir.
const abrir = async (pg, rota, consulta = true) => {
  const fim = consulta && Promise.race(['response', 'requestfailed'].map(e => pg.waitForEvent(e, x => x.url().endsWith('/situacao'))));
  await pg.goto(BASE + rota, { waitUntil: 'load' }); await fim; await pg.waitForTimeout(150);
};
const texto = async pg => (await pg.textContent('.volta')).replace(/\s+/g, ' ');
const NOMES = { '/': 'inicio', '/quiz': 'quiz', '/enviar': 'enviar' };

await Promise.all([[390, 844], [1280, 900]].flatMap(t => ['/', '/quiz', '/enviar'].map(rota => [...t, rota])).map(async ([w, h, rota]) => {
  const { ctx, pg } = await aba(w, h), q = `${rota} em ${w}x${h}`;
  const principal = pg.locator(rota === '/' ? '.hero__cta .vc-btn >> nth=0' : '#next'), fundo = async () => { const b = await principal.boundingBox(); return b.y + b.height; };
  await abrir(pg, rota, false);
  const antes = await fundo(); // no computador, a primeira pergunta do quiz já é mais alta que a tela
  ok(await pg.locator('.volta').count() === 0, `${q}: quem nunca fez a análise não vê o aviso`);
  await guardar(pg, semPix); await abrir(pg, rota);
  const caixa = await pg.locator('.volta').boundingBox();
  ok(/Você já tem um resultado/.test(await texto(pg)) && await pg.locator('.volta button').count() === 1 && caixa.y + caixa.height < h, `${q}: aviso na primeira tela, só com "Ver meu resultado"`);
  ok(await pg.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${q}: sem rolagem lateral`);
  ok(!(await pg.content()).includes(semPix), `${q}: o endereço do resultado não fica escrito na página`);
  const depois = await fundo();
  ok((depois <= h || antes > h) && depois - antes < 170, `${q}: o botão de fazer outra análise continua à mão (${Math.round(antes)} → ${Math.round(depois)} px de ${h})`);
  ok(rota === '/' || Math.abs(caixa.width - await pg.evaluate(() => document.getElementById('quiz').clientWidth)) < 40, `${q}: aviso alinhado com o quiz`);
  await pg.screenshot({ path: `${OUT}/${NOMES[rota]}-${w}.png` });
  await Promise.all([pg.waitForURL(`${BASE}/resultado/${semPix}`), pg.click('.volta__ver')]);
  await pg.waitForSelector('#liberar');
  ok(true, `${q}: "Ver meu resultado" abre o resultado`);
  await guardar(pg, comPix); await abrir(pg, rota);
  const t = await texto(pg);
  ok(/Pagar o Pix/.test(t) && /Ver meu resultado/.test(t) && !/\bIA\b|R\$|%|promo|oferta|desconto/i.test(t), `${q}: com Pix valendo, também "Pagar o Pix", sem "IA", preço ou promoção`);
  ok(await pg.evaluate(() => document.documentElement.scrollWidth <= innerWidth && [...document.querySelectorAll('.volta button')].every(x => x.offsetHeight >= 44 && x.scrollWidth <= x.clientWidth)), `${q}: os dois botões cabem e têm altura de toque`);
  await pg.screenshot({ path: `${OUT}/${NOMES[rota]}-pix-${w}.png` });
  await Promise.all([pg.waitForURL(`${BASE}/resultado/${comPix}#payArea`), pg.click('.volta__pix')]);
  await pg.waitForSelector('#copyPix'); await pg.waitForTimeout(400);
  ok(await pg.evaluate(() => { const r = document.getElementById('copyPix').getBoundingClientRect(); return r.top < innerHeight && r.bottom > 0; }), `${q}: "Pagar o Pix" abre no código Pix`);
  await ctx.close();
}));

// Fazer outra análise continua possível, e o resultado novo passa a ser o lembrado.
{
  const { ctx, pg } = await aba(390, 844);
  await abrir(pg, '/quiz', false); await guardar(pg, semPix); await abrir(pg, '/quiz');
  await pg.click('label.chip:has-text("Recepcionista")');
  ok(await pg.locator('.volta').count() === 1, 'marcar uma vaga não tira o aviso');
  await pg.fill('[name=cidade]', 'Dourados, MS').catch(() => {});
  await pg.click('#next'); await pg.waitForTimeout(300);
  ok(await pg.locator('.volta').count() === 0 && !/· 1 de/.test(await pg.textContent('#count')), 'ao continuar o quiz, o aviso some e a pessoa segue');
  await pg.evaluate(s => localStorage.setItem('vc_quiz_v2', JSON.stringify({ version: 3, at: 7, s: { ...s, consentimento: true, foto: '' } })), sample);
  await pg.reload(); await pg.waitForSelector('.consent input'); await pg.check('.consent input');
  await Promise.all([pg.waitForURL(/\/resultado\//, { timeout: 60000 }), pg.click('#next')]);
  const id = pg.url().split('/').pop(); await pg.waitForSelector('#liberar');
  await pg.goBack(); await pg.goto(`${BASE}/`); await pg.waitForSelector('.volta');
  await Promise.all([pg.waitForURL(/\/resultado\//), pg.click('.volta__ver')]);
  ok(id !== semPix && pg.url() === `${BASE}/resultado/${id}`, 'depois de outra análise, o aviso leva ao resultado novo');
  await ctx.close();
}
// Pago, apagado, código estranho e sem rede
{
  const { ctx, pg } = await aba(390, 844);
  await abrir(pg, '/', false); await guardar(pg, pago); await abrir(pg, '/');
  ok(/Seus arquivos estão liberados/.test(await texto(pg)) && await pg.locator('.volta button').count() === 1, 'quem pagou vê que os arquivos estão liberados');
  await guardar(pg, apagado); await adm(`resultados/${apagado}/apagar`); await abrir(pg, '/');
  ok(await pg.locator('.volta').count() === 0 && await pg.evaluate(() => localStorage.getItem('vc_last_result')) === null, 'resultado apagado: sem aviso, e o navegador esquece o código');
  await guardar(pg, '"><img src=x>/../'); await abrir(pg, '/', false);
  ok(await pg.locator('.volta').count() === 0, 'código estranho no navegador é ignorado');
  await guardar(pg, semPix); await pg.route('**/situacao', r => r.abort()); await abrir(pg, '/');
  ok(await pg.locator('.volta').count() === 0 && await pg.evaluate(() => localStorage.getItem('vc_last_result')) === semPix, 'sem conexão: sem aviso, mas o código continua guardado');
  await ctx.close();
}

ok(!errs.length, 'sem erros de JavaScript' + (errs.length ? ': ' + errs.join(' | ') : ''));
await browser.close();
process.exit(falhas ? 1 : 0);
