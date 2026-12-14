// Currículos juntos na tela e currículo bônus com foto profissional feita por IA.
// Uso: BASE=http://localhost:3002 DATA_DIR=... node fotoia-e2e.mjs fixtures/sample.json
// Requer: mock-openrouter (4700) e servidor com OPENROUTER_BASE_URL=http://localhost:4700 e uma chave (OPENROUTER_API_KEY=mock).
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright-core';
import { semAvisoCookies } from './fixtures/sem-aviso.mjs';
const BASE = process.env.BASE || 'http://localhost:3002', MOCK = 'http://localhost:4700', DATA = process.env.DATA_DIR;
const env = Object.fromEntries(fs.readFileSync('../../../.env', 'utf8').split('\n').filter(l => l.includes('=')).map(l => [l.split('=')[0], l.slice(l.indexOf('=') + 1)]));
const sample = JSON.parse(fs.readFileSync(process.argv[2], 'utf8'));
let falhas = 0; const ok = (c, m) => { if (!c) falhas++; console.log((c ? 'OK   ' : 'FALHA') + ' ' + m); };
const OUT = 'lab/fotoia'; fs.mkdirSync(OUT, { recursive: true });
const ipf = () => ({ 'X-Forwarded-For': `10.6.${Math.floor(Math.random() * 250)}.${Math.floor(Math.random() * 250)}` });
const sleep = ms => new Promise(r => setTimeout(r, ms));
const FOTO = 'data:image/jpeg;base64,' + fs.readFileSync('lab/foto-teste.jpg').toString('base64');

const login = await fetch(`${BASE}/admin-secret/login`, { method: 'POST', redirect: 'manual', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: 'senha=' + encodeURIComponent(env.ADMIN_PASSWORD) });
const cookie = (login.headers.get('set-cookie') || '').split(';')[0];
const adm = (p, body) => fetch(`${BASE}/admin-secret/api/${p}`, { method: body ? 'POST' : 'GET', headers: { Cookie: cookie, 'X-VC-Admin': '1', 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined }).then(r => r.json());
const mock = q => fetch(`${MOCK}/__foto?${q}`);
const pedidos = () => fetch(`${MOCK}/__fotos`).then(r => r.json()).then(j => j.pedidos);
const criar = async extra => (await (await fetch(`${BASE}/api/analisar`, { method: 'POST', headers: { 'Content-Type': 'application/json', ...ipf() }, body: JSON.stringify({ ...sample, ...extra }) })).json()).id;
const view = id => fetch(`${BASE}/api/resultado/${id}`).then(r => r.json());
async function esperar(id, ms = 15000) {
  const t = Date.now(); let v;
  while (Date.now() - t < ms) { v = await view(id); if (!v.fotoPro || v.fotoPro.status !== 'gerando') return v; await sleep(250); }
  return v;
}

await adm('config', { paymentMode: 'desligado', fotoIA: true, fotoIAModelo: '' });
await mock('modo=ok&ms=2500');
const cfg = await adm('config');
ok(cfg.fotoIA === true && cfg.fotoIAModelo === 'google/gemini-3.1-flash-image' && cfg.fotoIANoAr === true, 'painel: foto profissional ligada, modelo padrão google/gemini-3.1-flash-image, no ar');

/* ---------------------------------------------------------------- API -- */
const antes = await pedidos();
const id = await criar({ foto: FOTO });
let v = await view(id);
ok(v.fotoPro && v.fotoPro.status === 'gerando' && v.fotoPro.url === null, 'resultado com foto: bônus começa "gerando"');
await view(id); await view(id);
await sleep(300);
ok(await pedidos() === antes + 1, 'abrir o resultado várias vezes gera a foto uma vez só');
const sem = await criar({});
ok((await view(sem)).fotoPro === null, 'sem foto: não tem currículo bônus');
ok((await pedidos()) === antes + 1, 'sem foto: nenhum pedido de imagem');

/* --------------------------------------- navegador: tudo junto na tela -- */
const browser = semAvisoCookies(await chromium.launch({ executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome' }));
const errs = [];
async function pagina(w, h, extra = {}) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, extraHTTPHeaders: ipf(), ...extra });
  const pg = await ctx.newPage(); pg.on('pageerror', e => errs.push(String(e)));
  return pg;
}
const pc = await pagina(1280, 900);
await pc.goto(`${BASE}/resultado/${id}`); await pc.waitForSelector('.cvcard');
ok(await pc.locator('.tab').count() === 0, 'não tem mais abas: nada para clicar entre as versões');
ok(await pc.locator('.cvcard').count() === 3 && await pc.locator('.cvcard--bonus').count() === 1, 'com foto: 3 currículos na tela (simples, com foto e bônus)');
ok(await pc.locator('.cvcard--bonus .cvgen').count() === 1, 'bônus mostra "Criando sua foto profissional" enquanto a IA trabalha');
await pc.locator('#cvsec').screenshot({ path: `${OUT}/pc-gerando.png` });
const boxes = await pc.$$eval('.cvframe', fs_ => fs_.map(f => { const r = f.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; }));
ok(boxes.length === 3 && boxes.every(b => Math.abs(b.y - boxes[0].y) < 2 && b.w > 250 && b.h > b.w * 1.3), 'computador: os 3 lado a lado, na mesma altura (' + boxes.map(b => Math.round(b.w)).join(', ') + ' px de largura)');
ok(await pc.locator('.cvframe .wm').count() === 3 && await pc.locator('.cvframe.protect').count() === 3, 'marca d’água e proteção nos 3');
ok(/Currículo bônus com foto profissional/.test(await pc.textContent('.offer__box')), 'oferta lista o currículo bônus');
await pc.waitForSelector('.cvcard--bonus .cvgen', { state: 'detached', timeout: 15000 });
ok(true, 'quando a foto fica pronta, o aviso some sozinho (sem recarregar)');
const src = await pc.getAttribute('.cvframe[data-v="foto-ia"] .cv__photo', 'src');
const srcOrig = await pc.getAttribute('.cvframe[data-v="foto"] .cv__photo', 'src');
ok(src === `/api/resultado/${id}/foto-pro` && /^data:image\/jpeg/.test(srcOrig), 'bônus usa a foto da IA; "com foto" continua com a foto enviada');
ok(await pc.locator('.cvframe[data-v="foto-ia"] .cv__photo').evaluate(i => i.complete && i.naturalWidth > 0), 'foto da IA carregada no currículo');
await pc.evaluate(() => window.dispatchEvent(new Event('blur'))); await sleep(150);
ok(await pc.locator('.cvframe.is-veiled').count() === 3, 'janela sem foco: os 3 currículos embaçam');
await pc.evaluate(() => window.dispatchEvent(new Event('focus'))); await sleep(150);
await pc.locator('#cvsec').screenshot({ path: `${OUT}/pc-pronta.png` });

v = await view(id);
ok(v.fotoPro.status === 'pronta' && v.fotoPro.url === `/api/resultado/${id}/foto-pro`, 'API: bônus "pronta" com o endereço da foto');
const img = await fetch(`${BASE}${v.fotoPro.url}`);
const imgBuf = Buffer.from(await img.arrayBuffer());
ok(img.status === 200 && img.headers.get('content-type') === 'image/png' && imgBuf.slice(1, 4).toString() === 'PNG', 'foto servida como PNG (' + Math.round(imgBuf.length / 1024) + ' KB)');
ok(fs.existsSync(path.join(DATA, 'fotos-pro', `${id}.png`)), 'foto guardada em DATA_DIR/fotos-pro');
ok((await fetch(`${BASE}/api/resultado/naoexiste12345/foto-pro`)).status === 404, 'foto de resultado que não existe: 404');
const bloqueado = await fetch(`${BASE}/curriculo/${id}/foto-ia.pdf`, { redirect: 'manual' });
ok(bloqueado.status === 303 && /#liberar$/.test(bloqueado.headers.get('location')), 'PDF do bônus antes de pagar: volta para a oferta');

/* --------------------------------------------------- celular: um embaixo do outro -- */
const cel = await pagina(390, 844, { isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
await cel.goto(`${BASE}/resultado/${id}`); await cel.waitForSelector('.cvcard');
const cb = await cel.$$eval('.cvframe', fs_ => fs_.map(f => { const r = f.getBoundingClientRect(); return { y: r.y + scrollY, w: r.width }; }));
ok(cb.length === 3 && cb[0].y < cb[1].y && cb[1].y < cb[2].y && cb.every(b => b.w > 320), 'celular: os 3 um embaixo do outro, largura cheia');
ok(await cel.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'celular: sem rolagem lateral');
await cel.locator('#cvsec').screenshot({ path: `${OUT}/celular.png` });

const pcSem = await pagina(1280, 900);
await pcSem.goto(`${BASE}/resultado/${sem}`); await pcSem.waitForSelector('.cvcard');
ok(await pcSem.locator('.cvcard').count() === 2 && !(await pcSem.locator('#bonusFoto').count()), 'sem foto: 2 currículos juntos e a oferta não fala de bônus de foto');

/* ------------------------------------------------------------ pago -- */
await adm('config', { paymentMode: 'teste' });
const pay = await (await fetch(`${BASE}/api/checkout/${id}`, { method: 'POST' })).json();
ok(pay.pago === true, 'pagamento em modo teste');
await pc.goto(`${BASE}/resultado/${id}`); await pc.waitForSelector('.unlocked');
const links = await pc.$$eval('.cvcard a.vc-btn, .unlocked .downloads a', as => as.map(a => a.getAttribute('href')));
ok(links.filter(h => /foto-ia\.pdf$/.test(h)).length === 2, 'pago: botão do bônus no card e na lista de downloads');
ok(await pc.locator('.cvframe .wm').count() === 0, 'pago: sem marca d’água');
const pdf = await fetch(`${BASE}/curriculo/${id}/foto-ia.pdf`);
const pdfBuf = Buffer.from(await pdf.arrayBuffer());
ok(pdf.status === 200 && pdf.headers.get('content-type') === 'application/pdf' && pdfBuf.slice(0, 5).toString() === '%PDF-', 'PDF do bônus baixa');
ok(/Curriculo-Joana-Ribeiro-Lima-foto-profissional\.pdf/.test(pdf.headers.get('content-disposition')), 'nome do arquivo: ' + pdf.headers.get('content-disposition').match(/filename="([^"]+)"/)[1]);
ok(/\/Subtype \/Image/.test(pdfBuf.toString('latin1')), 'PDF do bônus tem a foto dentro');
fs.writeFileSync(`${OUT}/bonus.pdf`, pdfBuf);
const pagDl = await fetch(`${BASE}/curriculo/${id}/foto-ia`);
ok(pagDl.status === 200 && (await pagDl.text()).includes(`/api/resultado/${id}/foto-pro`), 'página de download do bônus mostra a foto da IA');
await pc.locator('#cvsec').screenshot({ path: `${OUT}/pc-pago.png` });

/* ------------------------------------------------------- falhas -- */
await adm('config', { paymentMode: 'desligado' });
await mock('modo=vazio&ms=200');
const vazio = await criar({ foto: FOTO });
await view(vazio); v = await esperar(vazio);
ok(v.fotoPro === null && fs.existsSync(path.join(DATA, 'fotos-pro', `${vazio}.erro`)), 'modelo sem imagem: bônus some e fica marcado para não cobrar de novo');
const n1 = await pedidos(); await view(vazio); await sleep(400);
ok(await pedidos() === n1, 'depois da falha do modelo, abrir de novo não gera outro pedido');

await mock('modo=erro&ms=200');
const erro = await criar({ foto: FOTO });
const pg2 = await pagina(1280, 900);
await pg2.goto(`${BASE}/resultado/${erro}`); await pg2.waitForSelector('.cvcard');
ok(await pg2.locator('.cvcard').count() === 3, 'falha de rede: começa com o card do bônus gerando');
await pg2.waitForFunction(() => document.querySelectorAll('.cvcard').length === 2, null, { timeout: 15000 });
ok(!(await pg2.locator('#bonusFoto').count()), 'falha de rede: o card e o item da oferta somem sozinhos');
ok(!fs.existsSync(path.join(DATA, 'fotos-pro', `${erro}.erro`)), 'falha de rede não é marcada como definitiva (tenta de novo depois de 30 min)');

await mock('modo=ok&ms=200');
await adm('config', { fotoIA: false });
const deslig = await criar({ foto: FOTO });
const n2 = await pedidos();
ok((await view(deslig)).fotoPro === null, 'painel com a foto profissional desligada: sem bônus');
await sleep(400);
ok(await pedidos() === n2, 'desligado: nenhum pedido de imagem');
ok((await adm('config')).fotoIANoAr === false, 'painel mostra que está fora do ar');
await adm('config', { fotoIA: true, fotoIAModelo: 'google/gemini-3-pro-image' });
const outro = await criar({ foto: FOTO });
await view(outro);
await sleep(600);
const ult = await (await fetch(`${MOCK}/__fotos`)).json();
ok(ult.pedidos === n2 + 1, 'religado: volta a gerar');
await esperar(outro);
await adm('config', { fotoIAModelo: '' });

/* -------------------------------------------------- painel -- */
const admPg = await pagina(1280, 900);
await admPg.goto(`${BASE}/admin-secret`); await admPg.fill('#senha', env.ADMIN_PASSWORD); await admPg.click('button[type=submit]');
await admPg.click('[data-aba-btn=site]'); await admPg.waitForSelector('#fotoIA');
ok(await admPg.isChecked('#fotoIA') && (await admPg.inputValue('#fotoIAModelo')) === 'google/gemini-3.1-flash-image' && /Está no ar/.test(await admPg.textContent('#fotoIAInfo')), 'painel mostra a chave ligada, o modelo e "Está no ar"');
await admPg.uncheck('#fotoIA'); await admPg.click('#saveSite'); await sleep(500);
ok((await adm('config')).fotoIA === false && /Desligado/.test(await admPg.textContent('#fotoIAInfo')), 'desligar pelo painel funciona');
await admPg.check('#fotoIA'); await admPg.click('#saveSite'); await sleep(500);
ok((await adm('config')).fotoIA === true, 'religar pelo painel funciona');
await admPg.locator('#fotoIA').locator('xpath=ancestor::section').screenshot({ path: `${OUT}/painel.png` });

ok(errs.length === 0, 'sem erros de JavaScript nas páginas' + (errs.length ? ': ' + errs.join(' | ') : ''));
await mock('modo=ok&ms=1500');
await browser.close();
console.log(falhas ? `\n${falhas} FALHA(S)` : '\nTUDO OK');
process.exit(falhas ? 1 : 0);
