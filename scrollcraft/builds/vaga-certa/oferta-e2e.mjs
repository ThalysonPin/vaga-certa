// Preço configurável + oferta por tempo limitado (data de fim opcional) + carta de apresentação, contra o Asaas simulado.
// Uso: BASE=http://localhost:3002 DATA_DIR=... node oferta-e2e.mjs fixtures/sample.json
import fs from 'node:fs';
import { chromium } from 'playwright-core';
import { semAvisoCookies } from './fixtures/sem-aviso.mjs';
const BASE = process.env.BASE || 'http://localhost:3002', MOCK = 'http://localhost:4600';
const env = Object.fromEntries(fs.readFileSync('../../../.env', 'utf8').split('\n').filter(l => l.includes('=')).map(l => [l.split('=')[0], l.slice(l.indexOf('=') + 1)]));
const sample = JSON.parse(fs.readFileSync(process.argv[2], 'utf8'));
let falhas = 0; const ok = (c, m) => { if (!c) falhas++; console.log((c ? 'OK   ' : 'FALHA') + ' ' + m); };
const perto = (a, b) => Math.abs(a - b) < 0.01;

const login = await fetch(`${BASE}/admin-secret/login`, { method: 'POST', redirect: 'manual', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: 'senha=' + encodeURIComponent(env.ADMIN_PASSWORD) });
const cookie = (login.headers.get('set-cookie') || '').split(';')[0];
const admRaw = (path, body) => fetch(`${BASE}/admin-secret/api/${path}`, { method: body ? 'POST' : 'GET', headers: { Cookie: cookie, 'X-VC-Admin': '1', 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });
const adm = (path, body) => admRaw(path, body).then(r => r.json());
await adm('config', { paymentMode: 'asaas', asaasEnv: 'producao', asaasKey: '$aact_prod_000TESTE', ofertaFim: '', preco: { por: 12.9, de: 64.5 } });
const tok = (await adm('config')).asaasWebhookToken || (await adm('config', { gerarWebhookToken: true }), (await adm('config')).asaasWebhookToken);

const ipf = () => ({ 'X-Forwarded-For': `10.1.${Math.floor(Math.random() * 250)}.${Math.floor(Math.random() * 250)}` });
const novo = async () => (await (await fetch(`${BASE}/api/analisar`, { method: 'POST', headers: { 'Content-Type': 'application/json', ...ipf() }, body: JSON.stringify(sample) })).json()).id;
const view = async id => (await fetch(`${BASE}/api/resultado/${id}`)).json();
const pix = async id => (await fetch(`${BASE}/api/checkout/${id}`, { method: 'POST', headers: { 'Content-Type': 'application/json', ...ipf() }, body: '{"cpf":"52998224725"}' })).json();
const pagar = async id => {
  const rec = JSON.parse(fs.readFileSync(`${process.env.DATA_DIR}/results/${id}.json`, 'utf8'));
  await fetch(`${MOCK}/__pay/${rec.cobranca.id}`);
  return fetch(`${BASE}/api/pagamento/webhook`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'asaas-access-token': tok }, body: JSON.stringify({ event: 'PAYMENT_RECEIVED', payment: { id: rec.cobranca.id, externalReference: id } }) });
};
const espera = ms => new Promise(r => setTimeout(r, ms));

const diaMS = d => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Campo_Grande' }).format(new Date(Date.now() + d * 864e5));
const hoje = diaMS(0), ontem = diaMS(-1), amanha = diaMS(1);

// Sem data de fim: "acaba em breve", sem contador de vagas
const a = await novo(); let v = await view(a);
ok(v.preco.promo && !v.preco.fim && v.preco.desconto === 80 && v.preco.restam === undefined && v.preco.limite === undefined, 'sem data: desconto de 80% no ar, sem contador de vagas');
const pago1 = await novo(); const px1 = await pix(pago1);
ok(perto(px1.pix.valor, 12.9), 'Pix gerado a R$ 12,90');
await pagar(pago1);
ok((await view(pago1)).pago, 'pagamento confirmado libera o currículo');

// Com data de fim
const segura = await novo(); const pxSeg = await pix(segura); // Pix gerado ainda com desconto: preço travado
await adm('config', { ofertaFim: amanha }); v = await view(a);
ok(v.preco.promo && v.preco.fim === amanha && v.preco.hoje === hoje, 'data de amanhã: desconto vale até ' + amanha);
await adm('config', { ofertaFim: hoje }); v = await view(a);
ok(v.preco.promo && v.preco.fim === hoje, 'data de hoje: ainda vale (último dia)');
await adm('config', { ofertaFim: ontem }); v = await view(a);
ok(!v.preco.promo && perto(v.preco.por, 64.5) && v.preco.desconto === 0, 'data que já passou: o preço volta ao de comparação (R$ 64,50)');
const tarde = await novo(); const pxT = await pix(tarde);
ok(perto(pxT.pix.valor, 64.5), 'Pix gerado depois do fim sai a R$ 64,50');
await pagar(segura); const vs = await view(segura);
ok(vs.pago && perto(pxSeg.pix.valor, 12.9), 'quem gerou o Pix durante a oferta paga R$ 12,90 e é liberado');
ok((await admRaw('config', { ofertaFim: '15/12/2026' })).status === 400, 'data em formato errado é recusada');
ok((await adm('config')).ofertaFim === ontem, 'data recusada não altera a salva');

// Preço configurável
await adm('config', { ofertaFim: '', preco: { por: 19.9, de: 99.5 } }); v = await view(a);
ok(perto(v.preco.por, 19.9) && perto(v.preco.de, 99.5) && v.preco.desconto === 80, `novo preço: R$ ${v.preco.por} (de R$ ${v.preco.de}, -${v.preco.desconto}%)`);
const novoPx = await novo(); ok(perto((await pix(novoPx)).pix.valor, 19.9), 'Pix sai com o novo valor (R$ 19,90)');
await adm('config', { preco: { por: 19.9, de: 39.8 } }); v = await view(a);
ok(v.preco.desconto === 50, 'mudar o preço de comparação muda o desconto mostrado (50%)');
await adm('config', { preco: { por: 29.9, de: 29.9 } }); v = await view(a);
ok(!v.preco.promo && perto(v.preco.por, 29.9) && v.preco.desconto === 0, 'sem diferença entre os preços: sem desconto nem escassez');
ok((await admRaw('config', { preco: { por: 3, de: 10 } })).status === 400, 'valor abaixo de R$ 5,00 é recusado (mínimo do Asaas)');
ok((await admRaw('config', { preco: { por: 20, de: 10 } })).status === 400, 'preço de comparação menor que o valor é recusado');
ok(perto((await adm('config')).preco.por, 29.9), 'preço recusado não altera o salvo');

// Painel: campos ligados (valor, comparação e desconto)
const browser = semAvisoCookies(await chromium.launch({ executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome' }));
const pg = await browser.newPage({ viewport: { width: 1280, height: 900 } });
const errs = []; pg.on('pageerror', e => errs.push(String(e)));
await pg.goto(`${BASE}/admin-secret`); await pg.fill('#senha', env.ADMIN_PASSWORD); await pg.click('button[type=submit]'); await pg.click('[data-aba-btn=pagamento]');
await pg.waitForFunction(() => document.getElementById('precoPor').value !== '');
await pg.fill('#precoDe', '64.50'); await pg.fill('#precoPor', '12.90');
ok(await pg.inputValue('#precoPct') === '80', 'painel: valor 12,90 e comparação 64,50 mostram 80% de desconto');
await pg.fill('#precoPct', '70');
ok(await pg.inputValue('#precoPor') === '19.35', 'painel: mudar o desconto para 70% recalcula o valor (R$ 19,35)');
await pg.fill('#precoPct', '80');
await pg.click('#savePreco'); await pg.waitForFunction(() => /Preço salvo/.test(document.getElementById('precoMsg').textContent));
ok(/R\$ 12,90.*R\$ 64,50.*80%/.test(await pg.textContent('#precoMsg')), 'painel salva: ' + await pg.textContent('#precoMsg'));
await pg.fill('#ofertaFim', amanha); await pg.click('#savePromo'); await pg.waitForTimeout(500);
ok(new RegExp('até ' + amanha.split('-').reverse().join('/')).test(await pg.textContent('#promoInfo')), 'painel: ' + await pg.textContent('#promoInfo'));
await pg.locator('#h-pg').locator('xpath=ancestor::section').screenshot({ path: 'lab/admin-preco.png' }).catch(() => pg.screenshot({ path: 'lab/admin-preco.png', fullPage: true }));
v = await view(a);
ok(perto(v.preco.por, 12.9) && v.preco.fim === amanha, 'página pública reflete o que foi salvo no painel');
const rp = await browser.newPage({ viewport: { width: 390, height: 844 } }); rp.on('pageerror', e => errs.push(String(e)));
await rp.goto(`${BASE}/resultado/${a}`); await rp.waitForSelector('.offer__price');
ok(/R\$\s64,50.*R\$\s12,90.*[-−]80%/.test((await rp.textContent('.offer__price')).replace(/\s+/g, ' ')), 'oferta mostra: ' + (await rp.textContent('.offer__price')).replace(/\s+/g, ' ').trim());
const dm = amanha.slice(8, 10) + '/' + amanha.slice(5, 7);
// Validade do desconto, logo abaixo do preço: com data, "Desconto até dd/mm"; no último dia, "até hoje às 23h59"; sem data, nada.
let sc = (await rp.textContent('.validity')).replace(/\s+/g, ' ').trim();
ok(sc === 'Desconto até ' + dm, 'validade por data: ' + sc);
await rp.locator('#liberar').screenshot({ path: 'lab/oferta-preco.png' });
await adm('config', { ofertaFim: hoje }); await rp.reload(); await rp.waitForSelector('.validity');
sc = (await rp.textContent('.validity')).replace(/\s+/g, ' ').trim();
ok(sc === 'Desconto até hoje às 23h59', 'último dia: ' + sc);
// Promoção com nome: nome e data completa na oferta e na página inicial; no aviso de saída, só o nome.
const home = async () => (await (await fetch(`${BASE}/`)).text()).match(/<p class="promo">.*?<\/p>/)?.[0].replace(/<[^>]+>/g, '') || '';
ok(await home() === '', 'página inicial sem faixa quando a promoção não tem nome');
await adm('config', { ofertaFim: amanha, ofertaNome: ' Promoção  de Natal ' }); await rp.reload(); await rp.waitForSelector('.offer__promo');
const dmy = amanha.split('-').reverse().join('/');
ok(await rp.textContent('.offer__promo') === `Promoção de Natal · até ${dmy}` && await rp.locator('.validity').count() === 0, 'oferta com nome: ' + await rp.textContent('.offer__promo'));
ok(await home() === `Promoção de Natal 80% de desconto até ${dmy}`, 'faixa da página inicial: ' + await home());
await rp.evaluate(() => VCSaida.abrir()); const sd = await rp.textContent('.vcs');
ok(/Promoção de Natal/.test(sd) && !/\d\d\/\d\d|qualquer momento/.test(sd), 'aviso de saída mostra o nome da promoção, sem data');
await adm('config', { ofertaFim: hoje }); ok(/só até hoje, às 23h59/.test(await home()), 'último dia na página inicial: ' + await home());
await adm('config', { ofertaFim: ontem }); v = await view(a);
ok(await home() === '' && !v.preco.nome && perto(v.preco.por, 64.5), 'acabou a promoção: nome e faixa somem e volta o preço de comparação');
await adm('config', { ofertaManter: true }); v = await view(a);
ok(v.preco.promo && perto(v.preco.por, 12.9) && !v.preco.nome && !v.preco.fim && await home() === '', 'com "manter o preço": passou a data, sai o nome e o preço com desconto continua');
await adm('config', { ofertaFim: hoje }); await rp.reload(); await rp.waitForSelector('.offer__promo');
const hj = hoje.split('-').reverse().join('/'), tp = await rp.textContent('.offer__promo');
ok(tp === `Promoção de Natal · preço garantido até ${hj}` && (await home()).endsWith(`80% de desconto, preço garantido até ${hj}`), 'preço que não acaba na data: diz "garantido até", não "só até": ' + tp);
await adm('config', { ofertaNome: '', ofertaManter: false });
await adm('config', { ofertaFim: '' }); await rp.reload(); await rp.waitForSelector('.offer__price');
ok(await rp.locator('.validity').count() === 0 && /[-−]80%/.test(await rp.textContent('.offer__price')), 'sem data: desconto continua, sem prazo inventado');
await rp.locator('#liberar').screenshot({ path: 'lab/oferta-tempo.png' });
ok(!errs.length, 'sem erros de JavaScript' + (errs.length ? ': ' + errs.join(' | ') : ''));
await browser.close();

// Carta: gerada depois do pagamento, PDF baixável, bloqueada para quem não pagou
const bloq = await fetch(`${BASE}/curriculo/${tarde}/carta.pdf`, { redirect: 'manual' });
ok(bloq.status === 303, 'carta bloqueada antes do pagamento');
await espera(1500);
const c = await fetch(`${BASE}/curriculo/${pago1}/carta.pdf`);
const buf = Buffer.from(await c.arrayBuffer());
ok(c.status === 200 && c.headers.get('content-type') === 'application/pdf' && buf.slice(0, 5).toString() === '%PDF-', 'carta em PDF liberada (' + buf.length + ' bytes)');

await adm('config', { paymentMode: 'desligado', asaasEnv: 'sandbox', ofertaFim: '', preco: { por: 12.9, de: 64.5 } });
process.exit(falhas ? 1 : 0);
