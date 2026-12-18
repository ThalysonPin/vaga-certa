'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { criar, PADRAO } = require('../lib/recuperacao');

const minutosAtras = n => new Date(Date.now() - n * 60000).toISOString();
const pix = { id: 'pix1', criadaEm: minutosAtras(40), ambiente: 'producao', status: 'PENDING' };

async function preparar(t, consultar = async () => 'PENDING', log = {}) {
  const DATA = await fs.mkdtemp(path.join(os.tmpdir(), 'vc-rec-'));
  t.after(() => fs.rm(DATA, { recursive: true, force: true }));
  await fs.writeFile(path.join(DATA, 'recuperacao.json'), JSON.stringify(log));
  const pedidos = new Map(), envios = [], consultas = [];
  t.mock.method(globalThis, 'fetch', async (url, opts) => {
    envios.push(JSON.parse(opts.body));
    return new Response('{}');
  });
  const config = { recuperacao: { ...PADRAO, ativo: true, desde: minutosAtras(2400),
    horaIni: 0, horaFim: 24, url: 'https://teste.invalid', instancia: 'teste', apiKey: 'teste' } };
  const motor = criar({ DATA, RESULTS: path.join(DATA, 'results'), config, siteUrl: () => 'https://site.invalid',
    oferta: () => ({ por: 10 }), readResult: async id => structuredClone(pedidos.get(id)),
    consultarPix: async (c, id) => { consultas.push(id); return consultar(c, id, pedidos, config); } });
  function adicionar(id, dados = {}) {
    const pedido = { id, criadoEm: minutosAtras(1300), pessoal: { whatsapp: '67999999999' },
      contatoWhats: true, cobranca: { ...pix }, ...dados };
    pedidos.set(id, pedido);
    motor.acompanhar(pedido);
  }
  return { motor, adicionar, envios, consultas, config };
}

test('só Pix é padrão, sem resultado, sem repetição e sem lembrete', async t => {
  const { motor, adicionar, consultas, envios } = await preparar(t, undefined, {
    antigo: [{ ok: true, tipo: 'resultado', em: minutosAtras(100) }]
  });
  adicionar('antigo');
  adicionar('resultado', { cobranca: null });
  adicionar('pago', { pago: true });
  adicionar('recusou', { contatoWhats: false });
  adicionar('semNumero', { pessoal: {} });
  adicionar('antes', { criadoEm: minutosAtras(2500) });
  adicionar('expirou', { cobranca: { ...pix, expira: minutosAtras(1) } });
  adicionar('teste', { cobranca: { ...pix, ambiente: 'sandbox' } });
  adicionar('cancelado', { cobranca: { ...pix, status: 'CANCELED' } });
  adicionar('recente', { cobranca: { ...pix, criadaEm: minutosAtras(2) } });
  assert.equal((await motor.relatorio()).naFila, 1);
  await motor.tick();
  assert.deepEqual(consultas, []);
  adicionar('resultado');
  await motor.tick();
  assert.deepEqual(consultas, ['resultado']);
  assert.equal(envios.length, 1);
  assert.match(envios[0].text, /gerou o Pix/);
  assert.match(envios[0].text, /resultado\/resultado/);
  assert.equal((await motor.relatorio()).naFila, 1);
  adicionar('recente', { pago: true });
  adicionar('resultado');
  assert.equal((await motor.relatorio()).naFila, 0);
});

test('não envia se o gateway não confirma pendência ou se o pedido muda durante a consulta', async t => {
  const { motor, adicionar, consultas, envios } = await preparar(t, async (_, id, pedidos) => {
    if (id === 'pago') return 'PAID';
    if (id === 'falha') throw new Error('indisponível');
    if (id === 'mudou') pedidos.get(id).pago = true;
    if (id === 'parou') pedidos.get(id).contatoWhats = false;
    if (id === 'trocou') pedidos.get(id).cobranca.id = 'pix2';
    return 'PENDING';
  });
  for (const id of ['pago','falha','mudou','parou','trocou']) adicionar(id);
  await motor.tick();
  assert.equal(consultas.length, 5);
  assert.equal(envios.length, 0);
});

test('modo geral é opcional e a troca de público atualiza a fila', async t => {
  const { motor, adicionar, config, envios } = await preparar(t);
  adicionar('resultado', { cobranca: null });
  assert.equal((await motor.relatorio()).naFila, 0);
  config.recuperacao.somentePix = false;
  assert.equal((await motor.relatorio()).naFila, 1);
  await motor.tick();
  assert.equal(envios.length, 1);
  assert.match(envios[0].text, /currículo novo/);
  assert.equal((await motor.relatorio()).naFila, 1);
  config.recuperacao.somentePix = true;
  assert.equal((await motor.relatorio()).naFila, 0);
});

test('desligar durante a consulta interrompe o envio', async t => {
  const { motor, adicionar, envios, config } = await preparar(t, async () => {
    config.recuperacao = { ...config.recuperacao, ativo: false };
    return 'PENDING';
  });
  adicionar('pendente');
  await motor.tick();
  assert.deepEqual(envios, []);
  assert.equal((await motor.relatorio()).naFila, 0);
});
