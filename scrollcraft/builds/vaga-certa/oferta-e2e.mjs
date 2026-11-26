// Oferta de lançamento (contador real) + carta de apresentação, contra o Asaas simulado.
// Uso: BASE=http://localhost:3002 DATA_DIR=... node oferta-e2e.mjs fixtures/sample.json
import fs from 'node:fs';
const BASE = process.env.BASE || 'http://localhost:3002', MOCK = 'http://localhost:4600';
const env = Object.fromEntries(fs.readFileSync('../../../.env', 'utf8').split('\n').filter(l => l.includes('=')).map(l => [l.split('=')[0], l.slice(l.indexOf('=') + 1)]));
const sample = JSON.parse(fs.readFileSync(process.argv[2], 'utf8'));
let falhas = 0; const ok = (c, m) => { if (!c) falhas++; console.log((c ? 'OK   ' : 'FALHA') + ' ' + m); };

const login = await fetch(`${BASE}/admin-secret/login`, { method: 'POST', redirect: 'manual', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: 'senha=' + encodeURIComponent(env.ADMIN_PASSWORD) });
const cookie = (login.headers.get('set-cookie') || '').split(';')[0];
const adm = (path, body) => fetch(`${BASE}/admin-secret/api/${path}`, { method: body ? 'POST' : 'GET', headers: { Cookie: cookie, 'X-VC-Admin': '1', 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined }).then(r => r.json());
await adm('config', { paymentMode: 'asaas', asaasEnv: 'producao', asaasKey: '$aact_prod_000TESTE', promoLimite: 3 });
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
// Cada chamada como um visitante diferente (o servidor limita Pix e análises por IP).
const ip = () => ({ 'X-Forwarded-For': `10.0.${Math.floor(Math.random() * 250)}.${Math.floor(Math.random() * 250)}` });
const espera = ms => new Promise(r => setTimeout(r, ms));

// Os vendidos ficam em cache por 30 s; o servidor reconta a cada liberação.
let a = await novo(); let v = await view(a);
const base = v.preco.vendidos;
ok(v.preco.promo && v.preco.limite === 3 && v.preco.restam === 3 - base, `começa com ${v.preco.restam} de 3 vagas`);
const lote = [];
for (let i = 0; i < 3 - base; i++) { const id = await novo(); const px = await pix(id); ok(Math.abs(px.pix.valor - 12.9) < 0.01, `Pix ${i + 1} gerado a R$ 12,90`); lote.push(id); }
const segura = await novo(); const pxSeg = await pix(segura); // gerou Pix ainda no lote: preço travado
for (const id of lote) await pagar(id);
v = await view(a);
ok(!v.preco.promo && v.preco.restam === 0 && Math.abs(v.preco.por - 64.5) < 0.01, `lote esgotado: preço volta a R$ ${v.preco.por}`);
const tarde = await novo(); const pxT = await pix(tarde);
ok(Math.abs(pxT.pix.valor - 64.5) < 0.01, 'Pix gerado depois do lote sai a R$ 64,50');
await pagar(segura); const vs = await view(segura);
ok(vs.pago && Math.abs(pxSeg.pix.valor - 12.9) < 0.01, 'quem gerou o Pix dentro do lote paga R$ 12,90 e é liberado');

// Carta: gerada depois do pagamento, PDF baixável, bloqueada para quem não pagou
const bloq = await fetch(`${BASE}/curriculo/${tarde}/carta.pdf`, { redirect: 'manual' });
ok(bloq.status === 303, 'carta bloqueada antes do pagamento');
await espera(2500);
const c = await fetch(`${BASE}/curriculo/${lote[0]}/carta.pdf`);
const buf = Buffer.from(await c.arrayBuffer());
ok(c.status === 200 && c.headers.get('content-type') === 'application/pdf' && buf.slice(0, 5).toString() === '%PDF-', 'carta em PDF liberada (' + buf.length + ' bytes)');
fs.writeFileSync('lab/carta-e2e.pdf', buf);
const rec = JSON.parse(fs.readFileSync(`${process.env.DATA_DIR}/results/${lote[0]}.json`, 'utf8'));
ok(rec.carta && rec.carta.paragrafos.length >= 2, `carta salva no resultado (${rec.carta && rec.carta.fonte}${rec.carta && rec.carta.erro ? ': ' + rec.carta.erro : ''})`);

// Painel
const cfg = await adm('config');
ok(cfg.oferta && cfg.oferta.vendidos === 4 && cfg.oferta.restam === 0, `painel mostra ${cfg.oferta.vendidos} vendidas (3 do lote + 1 com Pix travado) de ${cfg.oferta.limite}`);
await adm('config', { promoLimite: 10 });
v = await view(a);
ok(v.preco.promo && v.preco.restam === 6, 'aumentar o lote para 10 reabre o desconto (restam 6)');
await adm('config', { vendasExternas: 4 });
v = await view(a); const c2 = await adm('config');
ok(v.preco.restam === 2 && c2.oferta.site === 4 && c2.oferta.externas === 4 && c2.oferta.vendidos === 8, 'vendas fora do site somam no contador (4 site + 4 fora = 8; restam 2)');
ok(v.preco.site === undefined && v.preco.externas === undefined, 'página pública não mostra a divisão site/fora do site');
await adm('config', { vendasExternas: 6 }); v = await view(a);
ok(!v.preco.promo && Math.abs(v.preco.por - 64.5) < 0.01, 'com 10 vendidas de 10, o preço volta ao cheio');
await adm('config', { paymentMode: 'desligado', asaasEnv: 'sandbox', promoLimite: 50, vendasExternas: 0 });
process.exit(falhas ? 1 : 0);
