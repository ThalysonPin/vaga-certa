// Página de resultado: primeiro o valor, depois a promoção e só então o preço; botão fixo só depois que a pessoa
// viu o botão do Pix ou gerou o Pix; tocar no código Pix também copia.
// Uso: BASE=http://localhost:3002 DATA_DIR=... node valor-e2e.mjs fixtures/sample.json
// Requer: mock-abacatepay (4800) e mock-asaas (4600). Use uma pasta de dados limpa.
import fs from 'node:fs';
import { chromium } from 'playwright-core';
import { semAvisoCookies } from './fixtures/sem-aviso.mjs';
const BASE = process.env.BASE || 'http://localhost:3002';
const env = Object.fromEntries(fs.readFileSync('../../../.env', 'utf8').split('\n').filter(l => l.includes('=')).map(l => [l.split('=')[0], l.slice(l.indexOf('=') + 1)]));
const sample = JSON.parse(fs.readFileSync(process.argv[2], 'utf8'));
let falhas = 0; const ok = (c, m) => { if (!c) falhas++; console.log((c ? 'OK   ' : 'FALHA') + ' ' + m); };
fs.mkdirSync('lab/valor', { recursive: true });
const ip = () => `10.33.${Math.floor(Math.random() * 250)}.${Math.floor(Math.random() * 250)}`;
const login = await fetch(`${BASE}/admin-secret/login`, { method: 'POST', redirect: 'manual', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: 'senha=' + encodeURIComponent(env.ADMIN_PASSWORD) });
const cookie = (login.headers.get('set-cookie') || '').split(';')[0];
const adm = (p, body, tipo = 'application/json') => fetch(`${BASE}/admin-secret/api/${p}`, { method: 'POST', headers: { Cookie: cookie, 'X-VC-Admin': '1', 'Content-Type': tipo }, body: tipo === 'application/json' ? JSON.stringify(body) : body });
const mk = async () => (await (await fetch(`${BASE}/api/analisar`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Forwarded-For': ip() }, body: JSON.stringify(sample) })).json()).id;
const amanha = new Date(Date.now() - 3 * 3600e3 + 86400e3).toISOString().slice(0, 10);
await adm('config', { abacateKey: 'abc_dev_teste1234567890', asaasEnv: 'sandbox', asaasKey: '$aact_hmlg_000TESTE', suporteWhatsapp: '(67) 99123-4567' });
await adm('config', { paymentMode: 'abacatepay', preco: { por: 19.89, de: 91 }, ofertaFim: amanha, ofertaNome: 'Promoção de Natal', ofertaManter: true });

const browser = semAvisoCookies(await chromium.launch({ executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome' }));
const errs = [];
const tela = async (w, h, permite = true) => {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, isMobile: w < 700, hasTouch: w < 700, permissions: permite ? ['clipboard-read', 'clipboard-write'] : [] });
  const pg = await ctx.newPage(); pg.setDefaultTimeout(8000); pg.on('pageerror', e => errs.push(e.message)); return pg;
};
// Print de teste deitado, na mesma proporção do que está no ar.
{ const pg = await tela(400, 400);
  const b64 = await pg.evaluate(() => { const c = document.createElement('canvas'); c.width = 1600; c.height = 833; const g = c.getContext('2d'); g.fillStyle = '#111b21'; g.fillRect(0, 0, 1600, 833); g.fillStyle = '#202c33'; g.fillRect(60, 60, 1200, 700); g.fillStyle = '#fff'; g.font = '80px sans-serif'; g.fillText('IMAGEM DE TESTE', 120, 420); return c.toDataURL('image/png').split(',')[1]; });
  ok((await adm('depoimento/imagem', Buffer.from(b64, 'base64'), 'image/png')).ok, 'print de teste enviado'); await pg.context().close(); }

const id = await mk();
const abrir = async (pg, i = id) => { await pg.goto(`${BASE}/resultado/${i}`); await pg.waitForSelector('#payArea'); await pg.waitForTimeout(250); };
const fixo = w => w < 721 ? '#mobileBuy' : '#barCta';
for (const [w, h] of [[390, 844], [320, 640], [768, 1024], [1280, 800]]) {
  const pg = await tela(w, h); await abrir(pg);
  await pg.evaluate(async () => { const i = document.querySelector('.depo img'); i.loading = 'eager'; await i.decode(); });
  const m = await pg.evaluate(() => {
    const y = q => Math.round(document.querySelector(q).getBoundingClientRect().top), ps = ['.score', '.compat', '.rproof', '.depo', '.entrega', '.guarantee', '.promo', '#h-o', '.offer__price', '#pay'];
    const oferta = document.getElementById('liberar'), antes = [...document.querySelectorAll('#app > *')].filter(e => e.compareDocumentPosition(oferta) & 4).map(e => e.innerText).join(' ');
    return { ys: ps.map(y), preco: /R\$/.test(antes), lado: document.documentElement.scrollWidth - innerWidth, img: document.querySelector('.depo img').getBoundingClientRect().width, tela: scrollY };
  });
  const cresce = m.ys.every((v, i) => !i || v >= m.ys[i - 1] || (w > 940 && i < 6)), base = m.ys[6] > Math.max(...m.ys.slice(0, 6));
  ok(cresce && base, `${w} px: nota, vagas, +100, depoimento, o que recebe e garantia; depois Natal, pergunta, preço e Pix (${m.ys.join(' ')})`);
  ok(!m.preco && m.lado <= 0 && m.img >= Math.min(w - 90, 380), `${w} px: nenhum preço antes da oferta, sem rolagem lateral, depoimento em tamanho legível (${Math.round(m.img)} px)`);
  ok(!(await pg.isVisible(fixo(w))) && !(await pg.isVisible('#mobileBuy')) && !(await pg.isVisible('#barCta')), `${w} px: ao abrir, nenhum botão fixo`);
  await pg.evaluate(() => document.querySelector('.entrega').scrollIntoView({ behavior: 'instant' })); await pg.waitForTimeout(200);
  ok(!(await pg.isVisible(fixo(w))), `${w} px: lendo antes da oferta, continua sem botão fixo`);
  await pg.screenshot({ path: `lab/valor/topo-${w}.png` });
  await pg.evaluate(() => document.getElementById('pay').scrollIntoView({ block: 'center', behavior: 'instant' })); await pg.waitForTimeout(200);
  ok(await pg.evaluate(() => { const r = document.getElementById('pay').getBoundingClientRect(); return r.top > 0 && r.bottom < innerHeight; }) && !(await pg.isVisible(fixo(w))), `${w} px: com o botão do Pix na tela, o fixo não repete`);
  await pg.evaluate(() => scrollTo({ top: 0, behavior: 'instant' })); await pg.waitForSelector(fixo(w), { state: 'visible' });
  ok(/Ver oferta por R\$\s19,89/.test(await pg.textContent(fixo(w))), `${w} px: depois de ver o botão, o fixo aparece ao sair da oferta`);
  await pg.screenshot({ path: `lab/valor/fixo-${w}.png` });
  await pg.click(fixo(w)); await pg.waitForFunction(() => { const r = document.getElementById('pay').getBoundingClientRect(); return r.top > 0 && r.bottom <= innerHeight; }, null, { timeout: 3000 }).catch(() => {});
  ok(await pg.evaluate(() => { const r = document.getElementById('pay').getBoundingClientRect(), p = document.querySelector('.promo').getBoundingClientRect(); return p.top >= -2 && r.bottom <= innerHeight; }), `${w} px: o fixo leva à oferta com Natal, pergunta, preço e botão na mesma tela`);
  await pg.waitForTimeout(300); await pg.screenshot({ path: `lab/valor/oferta-${w}.png` });
  await pg.evaluate(() => scrollTo({ top: 0, behavior: 'instant' })); await pg.waitForTimeout(700); await pg.screenshot({ path: `lab/valor/pagina-${w}.png`, fullPage: true });
  await pg.context().close();
}

// Pix: tocar no código copia; depois de gerar, o fixo aparece logo ao abrir
for (const [w, h] of [[390, 844], [1280, 800]]) {
  const i = await mk(), pg = await tela(w, h); await abrir(pg, i);
  await pg.click('#pay'); await pg.waitForSelector('#copyStatus.ok');
  const cod = await pg.inputValue('#pixCode'); await pg.evaluate(() => navigator.clipboard.writeText('outra coisa'));
  if (w < 700) await pg.tap('#pixCode'); else await pg.click('#pixCode');
  await pg.waitForFunction(() => document.getElementById('copyPix').textContent === 'Código copiado');
  ok(await pg.evaluate(() => navigator.clipboard.readText()) === cod && /Cole no app do banco/.test(await pg.textContent('#copyStatus.ok')), `${w} px: tocar no código Pix copia o código inteiro e avisa`);
  ok(/Toque no código para copiar/.test(await pg.textContent('.pix__steps')), `${w} px: a tela ensina que o código é tocável`);
  await abrir(pg, i); ok(await pg.isVisible(fixo(w)) && /Ver Pix de R\$\s19,89/.test(await pg.textContent(fixo(w))), `${w} px: com Pix gerado, o fixo já aparece ao voltar: "Ver Pix"`);
  await pg.click(fixo(w)); await pg.waitForFunction(() => { const r = document.getElementById('copyPix').getBoundingClientRect(); return r.top >= 0 && r.bottom <= innerHeight; }, null, { timeout: 3000 }).catch(() => {});
  ok(await pg.evaluate(() => { const r = document.getElementById('copyPix').getBoundingClientRect(); return r.top >= 0 && r.bottom <= innerHeight; }), `${w} px: "Ver Pix" leva ao código`);
  await pg.context().close();
}
{ const i = await mk(), pg = await tela(390, 844, false);
  await pg.addInitScript(() => { Object.defineProperty(navigator, 'clipboard', { value: undefined }); document.execCommand = () => false; });
  await abrir(pg, i); await pg.click('#pay'); await pg.waitForSelector('#pixCode'); await pg.waitForTimeout(300); await pg.tap('#pixCode'); await pg.waitForSelector('#copyStatus.bad');
  ok(/Toque e segure/.test(await pg.textContent('#copyStatus')), 'aparelho que bloqueia a cópia: tocar no código explica como copiar à mão'); await pg.context().close(); }

// Pergunta conforme a data; sem promoção com nome, sem faixa
for (const [hoje, txt] of [['2026-12-23', 'Vamos começar 2027 de um jeito diferente?'], ['2027-01-10', 'Vamos começar 2027 de um jeito diferente?'], ['2027-05-02', 'Vamos dar o próximo passo na sua carreira?']]) {
  const pg = await tela(390, 844);
  await pg.route('**/api/resultado/*', async r => { const x = await r.fetch(), j = await x.json(); j.preco.hoje = hoje; if (hoje > '2027') { j.preco.nome = ''; j.preco.fim = ''; } await r.fulfill({ response: x, json: j }); });
  await abrir(pg); const p = await pg.locator('.promo').count();
  ok(await pg.textContent('#h-o') === txt && p === (hoje > '2027' ? 0 : 1), `${hoje}: "${txt}"${p ? '' : ', sem a faixa da promoção'}`);
  if (hoje > '2027-02') await pg.locator('.offer').screenshot({ path: 'lab/valor/sem-promo-390.png' });
  await pg.context().close();
}
// Computador: as colunas da nota e do perfil ficam equilibradas com 1, 2 ou 3 vagas, com e sem nota anterior
for (const n of [1, 2, 3]) for (const antes of [true, false]) {
  const pg = await tela(1280, 800);
  await pg.route('**/api/resultado/*', async r => { const x = await r.fetch(), j = await x.json(), a = j.analise, d = a.pontuacao.depois;
    a.compatibilidade = a.compatibilidade.slice(0, n); if (antes) { a.pontuacao.antes = { total: 31, criterios: Object.fromEntries(Object.keys(d.criterios).map(k => [k, 30])) }; a.problemas = ['Objetivo vago', 'Sem resumo']; }
    await r.fulfill({ response: x, json: j }); });
  await abrir(pg);
  const m = await pg.evaluate(() => { const h = q => document.querySelector(q).getBoundingClientRect(), f = h('.fortes'); return { sobra: Math.round(Math.abs(h('.score').height - h('.lado').height)), dentro: !!document.querySelector('.lado .fortes'), ordem: f.top >= h('.perfil').bottom && f.bottom <= h('.rproof').top, x: document.documentElement.scrollWidth - innerWidth }; });
  ok(m.sobra <= 200 && m.ordem && m.x <= 0, `1280 px, ${n} vaga(s), ${antes ? 'com' : 'sem'} nota anterior: diferença entre as colunas de ${m.sobra} px${m.dentro ? ', pontos fortes ao lado da nota' : ''}`);
  if (antes) await pg.screenshot({ path: `lab/valor/colunas-${n}.png` });
  await pg.context().close();
}
ok(!errs.length, 'nenhum erro de JavaScript' + (errs.length ? ': ' + errs.join(' | ') : ''));
await browser.close();
console.log(falhas ? falhas + ' falha(s)' : 'Tudo certo'); process.exit(falhas ? 1 : 0);
