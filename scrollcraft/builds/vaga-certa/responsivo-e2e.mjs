// Celulares pequenos (320 a 375 px): nada passa da largura da tela, e a barra de baixo do quiz
// nunca cobre um link, botão ou campo quando a pessoa rola até o fim do passo.
// Uso: BASE=http://localhost:3002 DATA_DIR=... node responsivo-e2e.mjs fixtures/sample.json
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright-core';
import { semAvisoCookies } from './fixtures/sem-aviso.mjs';
import { passarPlano } from './fixtures/plano.mjs';

const BASE = process.env.BASE || 'http://localhost:3002';
const sample = JSON.parse(fs.readFileSync(process.argv[2], 'utf8'));
const OUT = path.resolve('lab/responsivo'); fs.mkdirSync(OUT, { recursive: true });
let falhas = 0; const ok = (c, m) => { if (!c) falhas++; console.log((c ? 'OK   ' : 'FALHA') + ' ' + m); };

// Elementos que passam da borda da tela (só o mais de fora de cada galho, para a lista ficar curta).
const VAZA = () => {
  const W = document.documentElement.clientWidth, fora = [];
  const nome = el => el.tagName.toLowerCase() + (el.id ? '#' + el.id : '') + (el.className && typeof el.className === 'string' ? '.' + el.className.trim().split(/\s+/).slice(0, 2).join('.') : '');
  const corta = el => { for (let p = el.parentElement; p && p !== document.body; p = p.parentElement) { const s = getComputedStyle(p); if (/(hidden|auto|scroll|clip)/.test(s.overflowX)) { const r = p.getBoundingClientRect(); if (r.right <= W + 1 && r.left >= -1) return true; } } return false; };
  for (const el of document.body.querySelectorAll('*')) {
    const s = getComputedStyle(el); if (s.display === 'none' || s.visibility === 'hidden' || s.position === 'fixed') continue;
    const r = el.getBoundingClientRect(); if (!r.width || !r.height) continue;
    if ((r.right > W + 1 || r.left < -1) && !corta(el) && !fora.some(f => f.contains(el))) fora.push(el);
  }
  return { rola: document.documentElement.scrollWidth > W + 1, W, fora: fora.slice(0, 6).map(el => { const r = el.getBoundingClientRect(); return nome(el) + ' [' + Math.round(r.left) + '→' + Math.round(r.right) + ']'; }) };
};

// No fim do passo, cada link/botão/campo do passo precisa ser clicável (não fica atrás da barra).
const COBERTOS = () => {
  window.scrollTo({ top: document.documentElement.scrollHeight, behavior: 'instant' }); // o site rola suave; aqui precisa ser na hora
  const nav = document.querySelector('.qnav'); if (!nav) return [];
  const out = [];
  for (const el of document.querySelectorAll('#step a, #step button, #step input:not([type=file]):not([type=radio]):not([type=checkbox]), #step select, #step textarea, #step label, #step summary')) {
    const r = el.getBoundingClientRect(); if (!r.width || !r.height || getComputedStyle(el).visibility === 'hidden') continue;
    const fechado = el.closest('details:not([open])'); if (fechado && !el.closest('summary')) continue; // conteúdo de "opcional" fechado não aparece
    const x = r.left + Math.min(r.width / 2, 12), y = r.top + r.height / 2;
    if (y < 0 || y > innerHeight) continue;
    const topo = document.elementFromPoint(x, y);
    if (topo && nav.contains(topo)) out.push((el.textContent || el.name || el.tagName).trim().slice(0, 40));
  }
  return out;
};

const browser = semAvisoCookies(await chromium.launch({ executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome' }));
const id = (await (await fetch(`${BASE}/api/analisar`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Forwarded-For': '10.88.1.1' }, body: JSON.stringify(sample) })).json()).id;

for (const [W, H] of [[320, 568], [360, 640], [375, 667]]) {
  const ctx = await browser.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  const pg = await ctx.newPage(); const errs = []; pg.on('pageerror', e => errs.push(String(e)));
  const checar = async nome => { const v = await pg.evaluate(VAZA); ok(!v.rola && !v.fora.length, `${W}px · ${nome}: nada passa da tela` + (v.fora.length || v.rola ? ' → ' + (v.fora.join(', ') || 'a página rola para o lado') : '')); };
  for (const [rota, nome] of [['/', 'página inicial'], ['/enviar', 'enviar currículo'], ['/privacidade', 'privacidade'], ['/reembolso', 'reembolso'], [`/resultado/${id}`, 'resultado']]) {
    await pg.goto(BASE + rota); await pg.waitForTimeout(rota.startsWith('/resultado') ? 1200 : 400);
    await checar(nome);
    if (W === 320 && (rota === '/' || rota.startsWith('/resultado'))) ok(await pg.locator('a[href="/reembolso"]').count() >= (rota === '/' ? 1 : 2), `${nome}: tem link para as condições de reembolso`);
    if (W === 320) await pg.screenshot({ path: `${OUT}/${W}-${nome.replace(/\s+/g, '-')}.png`, fullPage: true });
  }
  // Quiz, passo a passo
  await pg.goto(`${BASE}/quiz`); await pg.evaluate(() => localStorage.removeItem('vc_quiz_v2')); await pg.reload();
  const passo = async nome => {
    await checar('quiz · ' + nome);
    const c = await pg.evaluate(COBERTOS);
    ok(!c.length, `${W}px · quiz · ${nome}: a barra de baixo não cobre nada` + (c.length ? ' → ' + c.join(' | ') : ''));
    if (W === 320) await pg.screenshot({ path: `${OUT}/${W}-quiz-${nome.replace(/\s+/g, '-')}.png` });
  };
  await passo('cargo');
  await passarPlano(pg, { vagas: ['Atendente', 'Recepcionista'] });
  const next = async () => { await pg.click('#next'); await pg.waitForTimeout(250); };
  await passo('contato'); await pg.fill('[name=nome]', 'Ana Teste'); await pg.fill('[name=idade]', '19'); await pg.fill('[name=whatsapp]', '67998887766'); await next();
  await passo('escolaridade'); await pg.selectOption('[name="escolaridade.nivel"]', 'Ensino médio'); await pg.click('label:has-text("Completo")'); await next();
  await passo('experiência'); await pg.click('label:has-text("Ainda não")'); await next();
  await passo('habilidades'); await pg.click('text=Atendimento ao público'); for (const c of ['Proatividade', 'Aprender rápido', 'Responsabilidade']) await pg.click(`label.chip:has-text("${c}")`); await next();
  await passo('disponibilidade'); await pg.click('text=Tarde'); await pg.click('label:has-text("Posso começar")'); await next();
  await passo('foto'); await next();
  await passo('revisão');
  ok(!errs.length, `${W}px · sem erros de JavaScript` + (errs.length ? ': ' + errs.join(' | ') : ''));
  await ctx.close();
}
await browser.close();

// Primeira visita (aviso de cookies na tela): o aviso cabe em 320 px e, depois da escolha, a barra do quiz fica livre.
{
  const b2 = await chromium.launch({ executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome' });
  const ctx = await b2.newContext({ viewport: { width: 320, height: 568 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  const pg = await ctx.newPage(); await pg.goto(`${BASE}/quiz`); await pg.waitForSelector('.vc-ck');
  const v = await pg.evaluate(() => { const r = document.querySelector('.vc-ck').getBoundingClientRect(); return { l: r.left, r: r.right, t: r.top, W: innerWidth, H: innerHeight }; });
  ok(v.l >= 0 && v.r <= v.W && v.t >= 0, `320px · aviso de cookies cabe na tela [${Math.round(v.l)}→${Math.round(v.r)}, topo ${Math.round(v.t)} de ${v.H}]`);
  await pg.screenshot({ path: `${OUT}/320-quiz-cookies.png` });
  await pg.locator('.vc-ck button').first().click(); await pg.waitForTimeout(300);
  const livre = await pg.evaluate(() => { const n = document.querySelector('#next').getBoundingClientRect(); const t = document.elementFromPoint(n.left + n.width / 2, n.top + n.height / 2); return !!t && !!t.closest('#next'); });
  ok(livre, '320px · depois de escolher os cookies, o botão Continuar do quiz fica livre');
  await b2.close();
}
process.exit(falhas ? 1 : 0);
