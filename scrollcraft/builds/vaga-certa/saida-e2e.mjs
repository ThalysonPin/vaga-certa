// Aviso de saída (página inicial, quiz e resultado sem pagamento): voltar no celular, mouse saindo no
// computador, prazo real da oferta, uma vez por sessão, nunca para quem pagou e nem com pagamento desligado.
// Uso: BASE=http://localhost:3002 DATA_DIR=... node saida-e2e.mjs fixtures/sample.json
import fs from 'node:fs';
import { chromium, devices } from 'playwright-core';
import { semAvisoCookies } from './fixtures/sem-aviso.mjs';
const BASE = process.env.BASE || 'http://localhost:3002';
const env = Object.fromEntries(fs.readFileSync('../../../.env', 'utf8').split('\n').filter(l => l.includes('=')).map(l => [l.split('=')[0], l.slice(l.indexOf('=') + 1)]));
const sample = JSON.parse(fs.readFileSync(process.argv[2], 'utf8'));
let falhas = 0; const ok = (c, m) => { if (!c) falhas++; console.log((c ? 'OK   ' : 'FALHA') + ' ' + m); };
const OUT = 'lab/saida'; fs.mkdirSync(OUT, { recursive: true });

const login = await fetch(`${BASE}/admin-secret/login`, { method: 'POST', redirect: 'manual', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: 'senha=' + encodeURIComponent(env.ADMIN_PASSWORD) });
const cookie = (login.headers.get('set-cookie') || '').split(';')[0];
const adm = body => fetch(`${BASE}/admin-secret/api/config`, { method: 'POST', headers: { Cookie: cookie, 'X-VC-Admin': '1', 'Content-Type': 'application/json' }, body: JSON.stringify(body) }).then(r => r.json());
const hoje = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Campo_Grande' }).format(new Date());
const daqui3 = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Campo_Grande' }).format(new Date(Date.now() + 3 * 864e5));
await adm({ paymentMode: 'teste', ofertaFim: '', preco: { por: 12.9, de: 64.5 } });

const of = await (await fetch(`${BASE}/api/oferta`)).json();
ok(of.por === 12.9 && of.de === 64.5 && of.desconto === 80 && of.promo && of.pagamento === 'teste', '/api/oferta traz preço, desconto e modo de pagamento');

const browser = semAvisoCookies(await chromium.launch({ executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome' }));
const errs = [];
const celular = () => browser.newContext({ ...devices['Pixel 7'] });
const aberto = pg => pg.locator('.vcs:not([hidden])').count().then(n => n === 1);
async function entrar(ctx, url) {
  const pg = await ctx.newPage(); pg.on('pageerror', e => errs.push(String(e)));
  await pg.goto(`${BASE}/privacidade`); // página anterior (para "voltar" ter para onde ir)
  await pg.goto(url); await pg.waitForLoadState('networkidle');
  return pg;
}
const voltar = async pg => { await pg.evaluate(() => history.back()); await pg.waitForTimeout(700); };

// 1. Página inicial no celular: tocar, voltar → aviso; voltar de novo → sai
let ctx = await celular();
let pg = await entrar(ctx, `${BASE}/`);
await voltar(pg);
ok(pg.url().endsWith('/privacidade'), 'sem tocar na página, voltar sai direto (nada de prender quem nem interagiu)');
await pg.goto(`${BASE}/`); await pg.waitForLoadState('networkidle');
await pg.tap('h1'); await pg.waitForTimeout(200);
await voltar(pg);
ok(await aberto(pg) && new URL(pg.url()).pathname === '/', 'home: tocar e voltar mostra o aviso, sem sair da página');
const txt = (await pg.textContent('.vcs__box')).replace(/\s+/g, ' ');
ok(/Oferta por tempo limitado/.test(txt) && /Não perca os 80% de desconto/.test(txt) && /pode sair do ar a qualquer momento/.test(txt), 'FOMO: "Não perca os 80% de desconto", oferta por tempo limitado');
ok(/\+100 pessoas já passaram para a próxima etapa/.test(txt) && /Risco zero, garantia de 100%/.test(txt), 'prova social (+100 pessoas) e garantia');
ok(/R\$ 64,50/.test(txt) && /R\$ 12,90/.test(txt) && /-80%/.test(txt), 'mostra o preço cheio riscado, o preço com desconto e -80%');
ok(/2 modelos de PDF/.test(txt) && /Carta de apresentação/.test(txt) && /foto profissional/i.test(txt) === of.fotoIA, 'mostra os entregáveis (foto por IA só se estiver no ar)');
ok(/Análise do seu LinkedIn/.test(txt) && !/Close Friends/.test(txt) && /Grupo secreto/.test(txt) && /garantia de 100%/i.test(txt), 'mostra os 2 bônus (sem Close Friends) e a garantia');
ok(await pg.getAttribute('.vcs__cta', 'href') === '/quiz' && /Fazer meu currículo agora/.test(txt), 'botão leva ao quiz');
ok(await pg.evaluate(() => document.activeElement && document.activeElement.classList.contains('vcs__cta')), 'foco vai para o botão do aviso');
await pg.screenshot({ path: `${OUT}/home-390.png` });
await voltar(pg);
ok(pg.url().endsWith('/privacidade'), 'com o aviso aberto, voltar de novo sai do site');
await pg.goto(`${BASE}/`); await pg.waitForLoadState('networkidle');
await pg.tap('h1'); await voltar(pg);
ok(!(await aberto(pg)) && pg.url().endsWith('/privacidade'), 'uma vez por sessão: na segunda visita, voltar sai direto');
await ctx.close();

// 2. "Sair mesmo assim" e o botão principal
ctx = await celular(); pg = await entrar(ctx, `${BASE}/`);
await pg.tap('h1'); await voltar(pg);
await pg.click('.vcs__sair'); await pg.waitForTimeout(700);
ok(pg.url().endsWith('/privacidade'), '"Sair mesmo assim" sai do site');
await ctx.close();
ctx = await celular(); pg = await entrar(ctx, `${BASE}/`);
await pg.tap('h1'); await voltar(pg);
await Promise.all([pg.waitForURL(/\/quiz/), pg.click('.vcs__cta')]);
ok(new URL(pg.url()).pathname === '/quiz', '"Fazer meu currículo agora" abre o quiz');
await ctx.close();

// 3. Último dia de verdade e data futura
await adm({ ofertaFim: hoje });
ctx = await celular(); pg = await entrar(ctx, `${BASE}/quiz`);
await pg.tap('h1, h2'); await voltar(pg);
let t = (await pg.textContent('.vcs__box')).replace(/\s+/g, ' ');
ok(await aberto(pg) && /Oferta por tempo limitado/.test(t) && !/último dia|23h59|\d\d\/\d\d/i.test(t), 'com data de fim hoje: o aviso não mostra data nem "último dia"');
ok(/Continuar meu currículo/.test(t), 'no quiz o botão é "Continuar meu currículo"');
await pg.screenshot({ path: `${OUT}/quiz-ultimo-dia-390.png` });
await pg.click('.vcs__cta'); await pg.waitForTimeout(300);
ok(!(await aberto(pg)) && new URL(pg.url()).pathname === '/quiz', 'no quiz o botão fecha o aviso e a pessoa continua');
await ctx.close();
await adm({ ofertaFim: daqui3 });
ctx = await celular(); pg = await entrar(ctx, `${BASE}/`);
await pg.tap('h1'); await voltar(pg);
t = (await pg.textContent('.vcs__box')).replace(/\s+/g, ' ');
ok(/Oferta por tempo limitado/.test(t) && !/vale só até|\d\d\/\d\d/.test(t), 'com data futura: o aviso não mostra a data');
await ctx.close();
await adm({ ofertaFim: '' });

// 4. Computador: mouse saindo pelo topo, depois de 6 s
ctx = await browser.newContext({ viewport: { width: 1280, height: 860 } });
pg = await entrar(ctx, `${BASE}/`);
await pg.evaluate(() => document.dispatchEvent(new MouseEvent('mouseout', { clientY: -2, bubbles: true })));
await pg.waitForTimeout(300);
ok(!(await aberto(pg)), 'computador: nos primeiros segundos, o mouse saindo não abre nada');
await pg.waitForTimeout(6200);
await pg.mouse.move(600, 300); await pg.mouse.move(600, -5);
await pg.evaluate(() => document.dispatchEvent(new MouseEvent('mouseout', { clientY: -2, bubbles: true })));
await pg.waitForTimeout(400);
ok(await aberto(pg), 'computador: mouse saindo pelo topo abre o aviso');
await pg.screenshot({ path: `${OUT}/home-1280.png` });
await pg.keyboard.press('Escape'); await pg.waitForTimeout(200);
ok(!(await aberto(pg)), 'Esc fecha o aviso');
await ctx.close();

// 5. Resultado sem pagamento → aviso com "Liberar"; depois de pagar → nunca mais
ctx = await celular();
const id = (await (await fetch(`${BASE}/api/analisar`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Forwarded-For': '10.40.1.' + Math.floor(Math.random() * 200) }, body: JSON.stringify(sample) })).json()).id;
pg = await entrar(ctx, `${BASE}/resultado/${id}`); await pg.waitForSelector('#pay');
await pg.tap('h1'); await voltar(pg);
t = (await pg.textContent('.vcs__box')).replace(/\s+/g, ' ');
ok(await aberto(pg) && /Liberar meu currículo por R\$ 12,90/.test(t) && /Seu currículo novo já está pronto/.test(t) && /pode perder o desconto de 80%/.test(t), 'resultado sem pagamento: "Seu currículo novo já está pronto" e "Liberar meu currículo por R$ 12,90"');
await pg.screenshot({ path: `${OUT}/resultado-390.png` });
await pg.click('.vcs__cta'); await pg.waitForTimeout(900);
ok(!(await aberto(pg)) && await pg.evaluate(() => { const r = document.getElementById('liberar').getBoundingClientRect(); return r.top < innerHeight && r.bottom > 0; }), 'botão leva até a área de pagamento');
await pg.click('#pay'); await pg.waitForSelector('.unlocked', { timeout: 15000 });
ok(await pg.evaluate(() => localStorage.getItem('vc_comprou')) === '1', 'pagou: o navegador fica marcado como cliente');
const p2 = await ctx.newPage(); await p2.goto(`${BASE}/privacidade`); await p2.goto(`${BASE}/`); await p2.waitForLoadState('networkidle');
await p2.tap('h1'); await voltar(p2);
ok(!(await aberto(p2)) && p2.url().endsWith('/privacidade'), 'quem já pagou não vê o aviso na página inicial');
const p3 = await ctx.newPage(); await p3.goto(`${BASE}/privacidade`); await p3.goto(`${BASE}/resultado/${id}`); await p3.waitForSelector('.unlocked');
await p3.tap('h1'); await voltar(p3);
ok(!(await aberto(p3)), 'resultado pago: sem aviso');
await ctx.close();

// 6. Pagamento desligado: sem aviso
await adm({ paymentMode: 'desligado' });
ctx = await celular(); pg = await entrar(ctx, `${BASE}/`);
await pg.tap('h1'); await voltar(pg);
ok(!(await aberto(pg)) && pg.url().endsWith('/privacidade'), 'pagamento desligado: sem aviso');
await ctx.close();

// 7. Link interno (#âncora) depois do toque: voltar da âncora não abre o aviso; voltar de novo, sim
ctx = await celular(); pg = await entrar(ctx, `${BASE}/`);
await adm({ paymentMode: 'teste' });
await pg.reload(); await pg.waitForLoadState('networkidle');
await pg.tap('h1'); await pg.evaluate(() => { location.hash = 'teste-ancora'; }); await pg.waitForTimeout(200);
await voltar(pg);
ok(!(await aberto(pg)), 'voltar de uma âncora da própria página não abre o aviso');
await voltar(pg);
ok(await aberto(pg), 'voltar mais uma vez (saindo da página) abre o aviso');
await ctx.close();

ok(!errs.length, 'sem erros de JavaScript' + (errs.length ? ': ' + errs.join(' | ') : ''));
await browser.close();
process.exit(falhas ? 1 : 0);
