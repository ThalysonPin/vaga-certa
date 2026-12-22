// Pixel da Meta e API de Conversões. Nada sai para a Meta: o navegador é interceptado e a API é o mock-meta.
// Uso: BASE=http://localhost:3002 DATA_DIR=... node meta-e2e.mjs fixtures/sample.json
// Requer: mock-meta (4960), mock-asaas (4600) e servidor com META_PIXEL_ID=1234567890 META_CAPI_ACCESS_TOKEN=token-de-teste
//   META_BASE_URL=http://localhost:4960 PARCEIROS_CONTAR_SANDBOX=1 ASAAS_BASE_URL=http://localhost:4600
import fs from 'node:fs';
import crypto from 'node:crypto';
import { chromium } from 'playwright-core';
const BASE = process.env.BASE || 'http://localhost:3002', META = 'http://localhost:4960', MOCKAS = 'http://localhost:4600';
const env = Object.fromEntries(fs.readFileSync('../../../.env', 'utf8').split('\n').filter(l => l.includes('=')).map(l => [l.split('=')[0], l.slice(l.indexOf('=') + 1)]));
const sample = JSON.parse(fs.readFileSync(process.argv[2], 'utf8'));
let falhas = 0; const ok = (c, m) => { if (!c) falhas++; console.log((c ? 'OK   ' : 'FALHA') + ' ' + m); };
const espera = ms => new Promise(r => setTimeout(r, ms));
const ate = async (f, ms = 12000) => { const fim = Date.now() + ms; let v; while (!(v = await f()) && Date.now() < fim) await espera(120); return v; };
const sha = s => crypto.createHash('sha256').update(s).digest('hex');
const log = async () => (await fetch(`${META}/__log`)).json();
const api = async (nome, id) => (await log()).filter(e => e.event_name === nome && (!id || e.event_id === id));
const rec = id => JSON.parse(fs.readFileSync(`${process.env.DATA_DIR}/results/${id}.json`, 'utf8'));
fs.mkdirSync('lab/meta', { recursive: true });
await fetch(`${META}/__zera`);

const login = await fetch(`${BASE}/admin-secret/login`, { method: 'POST', redirect: 'manual', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: 'senha=' + encodeURIComponent(env.ADMIN_PASSWORD) });
const cookie = (login.headers.get('set-cookie') || '').split(';')[0];
const adm = (p, body) => fetch(`${BASE}/admin-secret/api/${p}`, { method: body ? 'POST' : 'GET', headers: { Cookie: cookie, 'X-VC-Admin': '1', 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined }).then(r => r.json());
await adm('config', { paymentMode: 'asaas', asaasEnv: 'sandbox', asaasKey: '$aact_hmlg_000TESTE', preco: { por: 12.9, de: 64.5 }, ofertaFim: '' });
await adm('config', { gerarWebhookToken: true });
const whToken = (await adm('config')).asaasWebhookToken;
let n = 0;
const novo = async extra => (await (await fetch(`${BASE}/api/analisar`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Forwarded-For': `10.9.0.${++n}` }, body: JSON.stringify({ ...sample, nome: 'Marcela Teixeira', email: ' Marcela@Pessoa.test ', whatsapp: '(67) 99123-4567', idade: '29', ...extra }) })).json()).id;

const browser = await chromium.launch({ executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome' });
const UA = 'Mozilla/5.0 (Linux; Android 14; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Mobile Safari/537.36';
const erros = [];
async function pessoa(antes) {
  const cx = await browser.newContext({ viewport: { width: 390, height: 844 }, userAgent: UA });
  if (antes) await cx.addInitScript(a => { for (const k in a) if (!localStorage.getItem(k)) localStorage.setItem(k, a[k]); }, antes);
  const v = { cx, script: 0, fbq: [], img: [], meta: [] };
  await cx.exposeFunction('__fbq', a => { v.fbq.push(a); });
  await cx.route('**/www.clarity.ms/**', r => r.fulfill({ status: 200, contentType: 'text/javascript', body: '' }));
  // fbevents.js de mentira: esvazia a fila, grava o _fbp e anota as chamadas.
  await cx.route('**/connect.facebook.net/**', r => { v.script++; r.fulfill({ status: 200, contentType: 'text/javascript', body: `(function(){var q=fbq.queue;fbq.callMethod=function(){window.__fbq([].slice.call(arguments))};q.forEach(function(a){window.__fbq([].slice.call(a))});document.cookie='_fbp=fb.1.1700000000000.123456789; path=/'})()` }); });
  await cx.route('**/www.facebook.com/**', r => { v.img.push({ url: new URL(r.request().url()), ref: r.request().headers().referer || '' }); r.fulfill({ status: 200, contentType: 'image/gif', body: '' }); });
  cx.on('request', r => { if (/facebook/.test(r.url())) v.meta.push(r.url() + ' ' + (r.headers().referer || '')); });
  v.pg = await cx.newPage(); v.pg.on('pageerror', e => erros.push(e.message));
  v.track = nome => v.fbq.filter(a => a[0] === 'track' && a[1] === nome);
  v.im = nome => v.img.filter(x => x.url.searchParams.get('ev') === nome).map(x => Object.fromEntries(x.url.searchParams));
  return v;
}

// ---------------------------------------------------------------- toda visita conta, sem aviso
let v = await pessoa();
await v.pg.goto(BASE + '/'); await ate(() => v.track('PageView').length); await ate(async () => (await api('PageView')).length);
ok(!await v.pg.locator('#vcCk').count(), 'primeira visita: sem aviso de cookies');
let pv = v.track('PageView')[0], a = (await api('PageView'))[0];
ok(v.script === 1 && v.fbq.some(x => x[0] === 'init' && x[1] === '1234567890'), 'primeira visita: Pixel carrega com o número do servidor');
ok(v.fbq.findIndex(x => x[0] === 'set' && x[1] === 'autoConfig' && x[2] === false) < v.fbq.findIndex(x => x[0] === 'init'), 'leitura automática de botões e formulários desligada antes do início');
ok(pv[3].eventID && a.event_id === pv[3].eventID, 'PageView: mesmo event_id no Pixel e na API');
ok(a.action_source === 'website' && a.user_data.client_user_agent === UA && a.user_data.client_ip_address && a.event_source_url.endsWith('/') && Math.abs(a.event_time - Date.now() / 1000) < 30, 'API recebe os campos exigidos');
for (const p of ['/quiz', '/privacidade', '/reembolso']) { const q = v.track('PageView').length; await v.pg.goto(BASE + p); await ate(() => v.track('PageView').length > q); }
await ate(async () => (await api('PageView')).length === 4);
ok(v.track('PageView').length === 4 && (await api('PageView')).length === 4, 'todas as páginas mandam um PageView pelo Pixel e um pela API');
// Botão da política: desliga e liga de novo
await v.pg.goto(BASE + '/privacidade'); await ate(async () => (await api('PageView')).length === 5);
ok(/Ligados/.test(await v.pg.textContent('[data-cookies-estado]')), 'política mostra que análise e anúncios estão ligados');
await Promise.all([v.pg.waitForEvent('load'), v.pg.click('[data-cookies]')]); await espera(300);
ok(/Desligados/.test(await v.pg.textContent('[data-cookies-estado]')) && (await v.cx.cookies()).find(c => c.name === 'vc_mkt')?.value === '0', 'desligou na política: a página confirma e o servidor fica sabendo');
const antes = (await log()).length, s1 = v.script; await v.pg.goto(BASE + '/'); await espera(500);
ok(v.script === s1 && (await log()).length === antes && !(await v.cx.cookies()).some(c => /^_fb/.test(c.name)), 'desligado: Pixel e API param e os cookies da Meta somem');
await v.pg.goto(BASE + '/privacidade'); await v.pg.click('[data-cookies]'); await ate(() => v.script > s1); await ate(async () => (await log()).length > antes);
ok((await log()).length > antes && !(await v.cx.cookies()).some(c => c.name === 'vc_mkt'), 'ligou de novo: Pixel e API voltam');
await v.cx.close();
v = await pessoa({ vc_cookies: 'nao', vc_ads: 'nao' });
const antes2 = (await log()).length; await v.pg.goto(BASE + '/'); await espera(500);
ok(!v.meta.length && (await log()).length === antes2, 'quem recusou no aviso antigo continua de fora');
await v.cx.close();

// ---------------------------------------------------------------- funil
v = await pessoa({ vc_cookies: 'sim' });
await v.pg.goto(BASE + '/quiz'); await ate(() => v.track('PageView').length);
const id = await novo(), h = sha('vaga-certa:' + id).slice(0, 24);
await v.pg.evaluate(i => sessionStorage.setItem('vc_lead', i), id);
const scripts = v.script;
await v.pg.goto(`${BASE}/resultado/${id}`); await ate(() => v.im('ViewContent').length); await ate(async () => (await api('ViewContent')).length);
ok(v.script === scripts, 'página do resultado não carrega o fbevents.js');
const vr = v.im('PageView')[0]; await ate(async () => (await api('PageView', vr?.eid)).length);
ok(vr?.dl === BASE + '/resultado' && (await api('PageView', vr.eid)).length === 1, 'resultado também manda PageView, com o endereço limpo');
let l = v.im('Lead')[0]; a = (await api('Lead'))[0];
ok(l?.eid === 'lead.' + h && a?.event_id === l.eid, 'Lead: mesmo event_id no Pixel e na API');
ok(a.user_data.em[0] === sha('marcela@pessoa.test') && a.user_data.ph[0] === sha('5567991234567'), 'e-mail e telefone vão normalizados e com SHA-256');
ok(a.user_data.fbp === 'fb.1.1700000000000.123456789' && l.fbp === a.user_data.fbp, '_fbp vai igual nos dois');
let c = v.im('ViewContent')[0]; a = (await api('ViewContent', c.eid))[0];
ok(a?.custom_data.value === 12.9 && a.custom_data.currency === 'BRL' && c['cd[value]'] === '12.9', 'ViewContent: mesmo event_id e o preço da oferta');
await v.pg.reload(); await ate(() => v.im('ViewContent').length > 1); await espera(300);
ok(v.im('Lead').length === 1 && (await api('Lead')).length === 1, 'recarregar a página não conta outro Lead');
await v.pg.click('#pay'); await v.pg.fill('#cpf', '52998224725'); await v.pg.click('#genPix'); await v.pg.waitForSelector('.pix');
await ate(async () => (await api('InitiateCheckout')).length);
ok((await api('InitiateCheckout', v.im('InitiateCheckout')[0]?.eid)).length === 1, 'InitiateCheckout: mesmo event_id no Pixel e na API');
ok(rec(id).mkt?.ua === UA && !(await api('Purchase')).length, 'Pix gerado ainda não é compra');
await fetch(`${MOCKAS}/__pay/${rec(id).cobranca.id}`);
await ate(async () => (await api('Purchase')).length, 25000); await ate(() => v.im('Purchase').length);
let p = v.im('Purchase')[0]; a = (await api('Purchase'))[0];
ok(p?.eid === 'compra.' + h && a?.event_id === p.eid, 'Purchase: mesmo event_id no Pixel e na API');
ok(a.custom_data.value === 12.9 && a.custom_data.currency === 'BRL' && p['cd[value]'] === '12.9' && p['cd[currency]'] === 'BRL', 'Purchase com o valor pago em reais');
ok(!rec(id).mkt.ip && !rec(id).mkt.ua && !rec(id).mkt.fbp, 'depois da compra, IP e navegador saem do pedido');
await v.pg.reload(); await espera(1000);
ok(v.im('Purchase').length === 1 && (await api('Purchase')).length === 1, 'recarregar depois de pagar não conta outra compra');
await v.pg.click('header a.vc-mark'); await v.pg.waitForURL(BASE + '/'); await espera(300);
ok(await v.pg.evaluate(() => document.referrer) === BASE + '/', 'sair do resultado não leva o link do currículo como referência');

// ---------------------------------------------------------------- compra com a página fechada (webhook)
const id2 = await novo({ nome: 'Rosana Prado', email: 'rosana@pessoa.test' });
const ck = '_fbp=fb.1.1700000000000.5; _fbc=fb.1.1700000000000.AbC-1_x', H = extra => ({ 'Content-Type': 'application/json', 'User-Agent': UA, 'X-Forwarded-For': `10.9.1.${++n}`, ...extra });
const checkout = (i, cookie) => fetch(`${BASE}/api/checkout/${i}`, { method: 'POST', headers: H(cookie ? { Cookie: cookie } : {}), body: '{"cpf":"52998224725"}' }).then(r => r.json());
const webhook = async i => { const cid = rec(i).cobranca.id; await fetch(`${MOCKAS}/__pay/${cid}`); return fetch(`${BASE}/api/pagamento/webhook`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'asaas-access-token': whToken }, body: JSON.stringify({ id: 'evt', event: 'PAYMENT_RECEIVED', payment: { id: cid, value: 12.9, status: 'RECEIVED', externalReference: i } }) }); };
await checkout(id2, ck); await webhook(id2); await webhook(id2);
const cod = i => sha('vaga-certa:' + i).slice(0, 24);
await ate(async () => (await api('Purchase', 'compra.' + cod(id2))).length); await espera(400);
a = await api('Purchase', 'compra.' + cod(id2));
ok(a.length === 1 && a[0].user_data.fbc === 'fb.1.1700000000000.AbC-1_x' && a[0].user_data.em[0] === sha('rosana@pessoa.test'), 'webhook manda a compra uma vez, com o clique do anúncio');

const recusou = await novo(), semCookie = await novo(), jovem = await novo({ idade: '16' }), mudou = await novo();
await checkout(recusou, 'vc_mkt=0'); await checkout(semCookie); await checkout(jovem, ck); await checkout(mudou, ck);
ok(rec(mudou).mkt && rec(semCookie).mkt && !rec(recusou).mkt && !rec(jovem).mkt, 'pedido guarda dados de anúncio, menos o de quem desligou e o de menor de 18');
await fetch(`${BASE}/api/checkout/${mudou}/status`, { headers: H({ Cookie: 'vc_mkt=0' }) });
ok(!rec(mudou).mkt, 'desligou antes de pagar: os dados de anúncio são apagados do pedido');
for (const i of [recusou, semCookie, jovem, mudou]) await webhook(i);
await ate(async () => (await api('Purchase', 'compra.' + cod(semCookie))).length); await espera(400);
const compras = await api('Purchase');
ok(compras.some(e => e.event_id === 'compra.' + cod(semCookie)), 'compra sem nenhum cookie da Meta também é enviada');
ok(![recusou, jovem, mudou].some(i => compras.some(e => e.event_id.endsWith(cod(i)))) && rec(jovem).pago, 'compra de quem desligou ou é menor não é enviada');
const manual = await novo(); await checkout(manual, ck); await adm(`resultados/${manual}/pago`, { pago: true }); await espera(400);
ok(!(await api('Purchase', 'compra.' + cod(manual))).length, 'liberar no painel não vira compra na Meta');

const outro = await pessoa(), idJ = await novo({ idade: '17' });
await outro.pg.goto(`${BASE}/resultado/${idJ}`); await outro.pg.waitForSelector('#pay'); await espera(600);
ok(!outro.meta.length, 'resultado de menor de idade não manda nada pelo Pixel');
const direto = await pessoa(); await direto.pg.goto(`${BASE}/resultado/${await novo()}`); await ate(() => direto.im('PageView').length);
ok(/^fb\.1\.\d{13}\.\d{10}$/.test(direto.im('PageView')[0]?.fbp || ''), 'quem chega direto no resultado também ganha o identificador da Meta');

// ---------------------------------------------------------------- abuso, falhas e sigilo
const total = (await log()).length;
const post = (b, cookie = '') => fetch(`${BASE}/api/meta`, { method: 'POST', headers: H({ Cookie: cookie }), body: typeof b === 'string' ? b : JSON.stringify(b) });
await post({ ev: 'Purchase', id: 'forjado.12345', pg: '/' }); await post({ ev: 'PageView', id: 'x.12345678', pg: '/resultado/' + id }); await post('{lixo');
await post({ ev: 'PageView', id: 'x.12345678', pg: '/' }, 'vc_mkt=0'); await post({ ev: 'Lead', pg: '/resultado', ped: '../config' });
await espera(400);
ok((await log()).length === total, 'compra forjada, endereço com código, lixo e visita de quem desligou são ignorados');
await fetch(`${META}/__erro?s=400`); await post({ ev: 'PageView', id: 'erro.12345678', pg: '/' });
const st = await ate(async () => { const m = (await adm('config')).meta; return m.falhas ? m : null; });
ok(st && /Token inválido/.test(st.erro) && !JSON.stringify(await adm('config')).includes('token-de-teste'), 'painel mostra o erro da Meta sem mostrar o token');
await fetch(`${META}/__erro?s=0`); await post({ ev: 'PageView', id: 'volta.12345678', pg: '/' });
ok(await ate(async () => (await api('PageView', 'volta.12345678')).length), 'depois do erro, os envios continuam');
const adminPg = await v.cx.newPage(); await v.cx.addCookies([{ name: cookie.split('=')[0], value: cookie.split('=')[1], url: BASE + '/admin-secret' }]);
await adminPg.goto(`${BASE}/admin-secret#site`); await adminPg.waitForFunction(() => /ligada/.test(document.getElementById('metaInfo').textContent));
ok(/Pixel 1234567890 ligado\. API de Conversões ligada/.test(await adminPg.textContent('#metaInfo')), 'painel mostra Pixel e API ligados');

const tudo = JSON.stringify((await log()).map(e => e._url + e._corpo)) + decodeURIComponent(v.meta.join(' '));
const ids = [id, id2, recusou, semCookie, jovem, mudou, manual, idJ];
ok(!ids.some(i => tudo.includes(i)), 'nenhum código de pedido chega à Meta');
const achou = [...tudo.matchAll(/marcela|teixeira|rosana|prado|pessoa\.test|99123-?4567|52998224725/gi)].map(x => tudo.slice(Math.max(0, x.index - 45), x.index + 45));
ok(!achou.length, 'nenhum nome, e-mail, telefone ou CPF legível chega à Meta ' + achou.join(' || '));
const vagas = [].concat(sample.vagas || []).filter(x => typeof x === 'string' && x.length > 3);
ok(vagas.length && !vagas.some(x => tudo.toLowerCase().includes(x.toLowerCase())), 'nenhuma vaga ou resposta do quiz chega à Meta');
const js = await (await fetch(`${BASE}/js/consent.js`)).text(), pub = await (await fetch(`${BASE}/api/resultado/${id}`)).text();
ok(js.includes("'1234567890'") && !/token-de-teste/.test(js + pub), 'número do Pixel chega ao navegador; o token, não');
ok(!erros.length, 'sem erros de console ' + erros.join(' | '));
await browser.close();
console.log(falhas ? `\n${falhas} falha(s)` : '\nPASS'); process.exit(falhas ? 1 : 0);
