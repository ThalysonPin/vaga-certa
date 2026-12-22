'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { criar, codigo, email, telefone } = require('../lib/meta');

const env = { META_PIXEL_ID: '1234567890', META_CAPI_ACCESS_TOKEN: 'segredo', META_BASE_URL: 'http://meta.test' };
function preparar(t, { ambiente = env, respostas = [] } = {}) {
  const envios = [];
  t.mock.method(globalThis, 'fetch', async (url, o) => {
    envios.push({ url, ...JSON.parse(o.body) });
    const s = respostas.shift() || 200;
    return { ok: s === 200, status: s, json: async () => ({ error: { message: 'falhou segredo' } }) };
  });
  return { envios, m: criar({ env: ambiente, cookies: r => r.ck, clientIp: () => '1.2.3.4', siteUrl: () => 'https://site.test', robo: () => false, esperas: [5, 5] }) };
}
const req = ck => ({ ck: { vc_mkt: ck }, headers: { 'user-agent': 'UA' } });
const pago = (extra = {}) => ({ id: 'pedido-secreto-1', pessoal: { email: 'a@x.test', idade: '30' }, pago: true, pagoEm: new Date().toISOString(), pagamento: { valor: 12.9 }, met: { v: 1 }, ...extra });
const pausa = ms => new Promise(r => setTimeout(r, ms));

test('normaliza e codifica e-mail e telefone', () => {
  assert.equal(email(' Ana@X.test '), email('ana@x.test'));
  assert.equal(telefone('(67) 99123-4567'), telefone('5567991234567'));
  assert.deepEqual([email('sem arroba'), telefone('123')], ['', '']);
});

test('currículo e e-books são duas compras, cada uma enviada uma vez', async t => {
  const { m, envios } = preparar(t), r = pago();
  m.anotar(r, req()); m.pedido(r); m.anotar(r, req()); m.pedido(r);
  r.upsell = { pago: true, pagoEm: new Date().toISOString(), pagamento: { valor: 9.9 } }; r.met.uv = 1;
  m.pedido(r); m.pedido(r); await pausa(5);
  assert.deepEqual(envios.map(e => [e.data[0].event_id, e.data[0].custom_data.value]), [['compra.' + codigo(r.id), 12.9], ['extra.' + codigo(r.id), 9.9]]);
  assert.equal(r.mkt.ip, undefined);
});

test('venda antiga, venda de teste e token ausente não enviam nada', async t => {
  const { m, envios } = preparar(t);
  for (const r of [pago({ pagoEm: '2026-01-01T00:00:00Z' }), pago({ met: {} })]) { m.anotar(r, req()); m.pedido(r); }
  const semToken = preparar(t, { ambiente: { META_PIXEL_ID: '1234567890' } }), r = pago();
  semToken.m.anotar(r, req()); semToken.m.pedido(r); await pausa(5);
  assert.equal(envios.length + semToken.envios.length, 0);
  assert.equal(r.mkt, undefined);
});

test('tenta de novo quando a Meta cai e desiste quando ela recusa, sem expor o token', async t => {
  const { m, envios } = preparar(t, { respostas: [500, 200, 400] });
  let r = pago(); m.anotar(r, req()); m.pedido(r); await pausa(40);
  assert.deepEqual([envios.length, m.status().enviados, m.status().erro], [2, 1, '']);
  r = pago({ id: 'pedido-secreto-2' }); m.anotar(r, req()); m.pedido(r); await pausa(40);
  assert.deepEqual([envios.length, m.status().falhas, m.status().erro], [3, 1, 'falhou ***']);
});

test('quem desligou os anúncios não gera compra nem evento do navegador', async t => {
  const { m, envios } = preparar(t), r = pago(), ev = { ev: 'PageView', id: 'visita.12345678', pg: '/' }, dep = { readResult: async () => null, preco: () => 12.9 };
  m.anotar(r, req()); assert.equal(r.mkt.ua, 'UA');
  m.anotar(r, req('0')); m.pedido(r);
  assert.equal(await m.doNavegador(req('0'), ev, dep), false);
  assert.equal(await m.doNavegador(req(), ev, dep), true);
  await pausa(5);
  assert.deepEqual([r.mkt, envios.map(e => e.data[0].event_name)], [undefined, ['PageView']]);
});
