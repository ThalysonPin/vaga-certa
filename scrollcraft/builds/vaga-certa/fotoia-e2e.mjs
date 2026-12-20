// Currículo bônus com foto profissional feita por IA: na oferta antes da compra (sem prévia) e para baixar depois.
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

/* ------------------------------- navegador: antes da compra, sem prévia -- */
const browser = semAvisoCookies(await chromium.launch({ executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome' }));
const errs = [];
async function pagina(w, h, extra = {}) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, extraHTTPHeaders: ipf(), ...extra });
  const pg = await ctx.newPage(); pg.on('pageerror', e => errs.push(String(e)));
  return pg;
}
const pc = await pagina(1280, 900);
await pc.goto(`${BASE}/resultado/${id}`); await pc.waitForSelector('#liberar .offer__price');
ok(await pc.locator('.cvcard, .cvframe, .cv').count() === 0, 'antes da compra: nenhuma prévia de currículo, nem do bônus');
ok(/Modelo extra com foto profissional/.test(await pc.textContent('#bonusFoto')), 'oferta lista o modelo extra com foto profissional');
await pc.locator('#liberar').screenshot({ path: `${OUT}/pc-oferta.png` });

v = await esperar(id);
ok(v.fotoPro.status === 'pronta' && v.fotoPro.url === null, 'API: foto pronta, mas o endereço só aparece depois da compra');
ok((await fetch(`${BASE}/api/resultado/${id}/foto-pro`)).status === 404, 'foto da IA não é servida antes da compra');
ok(fs.existsSync(path.join(DATA, 'fotos-pro', `${id}.png`)), 'foto guardada em DATA_DIR/fotos-pro');
ok((await fetch(`${BASE}/api/resultado/naoexiste12345/foto-pro`)).status === 404, 'foto de resultado que não existe: 404');
const bloqueado = await fetch(`${BASE}/curriculo/${id}/foto-ia.pdf`, { redirect: 'manual' });
ok(bloqueado.status === 303 && /#liberar$/.test(bloqueado.headers.get('location')), 'PDF do bônus antes de pagar: volta para a oferta');

const cel = await pagina(390, 844, { isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
await cel.goto(`${BASE}/resultado/${id}`); await cel.waitForSelector('#bonusFoto');
ok(await cel.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'celular: sem rolagem lateral');
await cel.locator('#liberar').screenshot({ path: `${OUT}/celular-oferta.png` });

const pcSem = await pagina(1280, 900);
await pcSem.goto(`${BASE}/resultado/${sem}`); await pcSem.waitForSelector('#liberar .offer__price');
ok(!(await pcSem.locator('#bonusFoto').count()), 'sem foto: a oferta não fala de bônus de foto');

/* ------------------------------------------------------------ pago -- */
await adm('config', { paymentMode: 'teste' });
const pay = await (await fetch(`${BASE}/api/checkout/${id}`, { method: 'POST' })).json();
ok(pay.pago === true, 'pagamento em modo teste');
await pc.goto(`${BASE}/resultado/${id}`); await pc.waitForSelector('.unlocked');
const links = await pc.$$eval('.unlocked .downloads a', as => as.map(a => a.getAttribute('href')));
ok(links.filter(h => /foto-ia\.pdf$/.test(h)).length === 1, 'pago: botão do currículo com foto profissional nos downloads');
v = await view(id);
ok(v.fotoPro.status === 'pronta' && v.fotoPro.url === `/api/resultado/${id}/foto-pro`, 'API depois da compra: bônus "pronta" com o endereço da foto');
const img = await fetch(`${BASE}${v.fotoPro.url}`);
const imgBuf = Buffer.from(await img.arrayBuffer());
ok(img.status === 200 && img.headers.get('content-type') === 'image/png' && imgBuf.slice(1, 4).toString() === 'PNG', 'foto servida como PNG depois da compra (' + Math.round(imgBuf.length / 1024) + ' KB)');
const pdf = await fetch(`${BASE}/curriculo/${id}/foto-ia.pdf`);
const pdfBuf = Buffer.from(await pdf.arrayBuffer());
ok(pdf.status === 200 && pdf.headers.get('content-type') === 'application/pdf' && pdfBuf.slice(0, 5).toString() === '%PDF-', 'PDF do bônus baixa');
ok(/Curriculo-Joana-Ribeiro-Lima-foto-profissional\.pdf/.test(pdf.headers.get('content-disposition')), 'nome do arquivo: ' + pdf.headers.get('content-disposition').match(/filename="([^"]+)"/)[1]);
ok(/\/Subtype \/Image/.test(pdfBuf.toString('latin1')), 'PDF do bônus tem a foto dentro');
fs.writeFileSync(`${OUT}/bonus.pdf`, pdfBuf);
const pagDl = await fetch(`${BASE}/curriculo/${id}/foto-ia`);
ok(pagDl.status === 200 && (await pagDl.text()).includes(`/api/resultado/${id}/foto-pro`), 'página de download do bônus mostra a foto da IA');
await pc.locator('#liberar').screenshot({ path: `${OUT}/pc-pago.png` });

// Pagou enquanto a foto ainda está sendo feita: aviso de "preparando" e o botão aparece sozinho.
await mock('modo=ok&ms=3000');
const cedo = await criar({ foto: FOTO });
await view(cedo);
await fetch(`${BASE}/api/checkout/${cedo}`, { method: 'POST' });
const pc2 = await pagina(1280, 900);
await pc2.goto(`${BASE}/resultado/${cedo}`); await pc2.waitForSelector('.unlocked');
ok(/preparando seu PDF com foto profissional/.test(await pc2.textContent('#fotoPaga')), 'pagou antes da foto ficar pronta: aviso de que o PDF está sendo preparado');
await pc2.waitForSelector('.unlocked .downloads a[href$="foto-ia.pdf"]', { timeout: 15000 });
ok(await pc2.locator('#fotoPaga').count() === 0, 'quando a foto fica pronta, o botão de baixar aparece sozinho (sem recarregar)');
await mock('modo=ok&ms=2500');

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
await pg2.goto(`${BASE}/resultado/${erro}`); await pg2.waitForSelector('#liberar .offer__price');
ok(await pg2.locator('#bonusFoto').count() === 1, 'falha de rede: a oferta começa com o bônus de foto');
await pg2.waitForSelector('#bonusFoto', { state: 'detached', timeout: 15000 });
ok(true, 'falha de rede: o item do bônus some sozinho da oferta');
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
