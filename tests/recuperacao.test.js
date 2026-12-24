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
  let n = 0; // sem "pessoal", cada pedido é de uma pessoa diferente
  function adicionar(id, dados = {}) {
    const pedido = { id, criadoEm: minutosAtras(1300), pessoal: { whatsapp: `679${String(10000000 + n++)}` },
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

/* ------------------------------------- uma pessoa com vários resultados -- */
const ana = { whatsapp: '(67) 99123-0001', email: 'ana@pessoa.test' };
const links = envios => envios.map(e => e.text.match(/resultado\/(\w+)/)[1]);
// Entre um envio e outro o motor espera quase um minuto: o relógio do teste anda sozinho.
async function rodar(t, motor, vezes) {
  let agora = Date.now();
  t.mock.method(Date, 'now', () => agora);
  for (let i = 0; i < vezes; i++) { await motor.tick(); agora += 61e3; }
}

for (const somentePix of [true, false]) {
  const modo = somentePix ? 'só Pix' : 'todos que não pagaram';
  test(`3 resultados e 1 pago: nenhum lembrete dos outros (${modo})`, async t => {
    const { motor, adicionar, envios, consultas, config } = await preparar(t);
    Object.assign(config.recuperacao, { somentePix });
    adicionar('primeiro', { pessoal: ana, criadoEm: minutosAtras(1500) });
    adicionar('segundo', { pessoal: { whatsapp: '+55 67 99123-0001' }, criadoEm: minutosAtras(1450) }); // só o WhatsApp em comum
    adicionar('terceiro', { pessoal: { email: ' ANA@pessoa.test ' }, criadoEm: minutosAtras(1400) }); // só o e-mail em comum
    adicionar('outra');
    assert.equal((await motor.relatorio()).naFila, 2);
    adicionar('terceiro', { pessoal: { email: ' ANA@pessoa.test ' }, criadoEm: minutosAtras(1400), pago: true, pagoEm: minutosAtras(1390) });
    assert.equal((await motor.relatorio()).naFila, 1);
    await rodar(t, motor, 6);
    assert.deepEqual([...new Set(links(envios))], ['outra']);
    assert.deepEqual([...new Set(consultas)], somentePix ? ['outra'] : []);
  });
}

test('2 resultados sem pagar: uma sequência só, a do mais recente', async t => {
  const { motor, adicionar, envios, config } = await preparar(t);
  config.recuperacao.somentePix = false;
  adicionar('velho', { pessoal: ana, criadoEm: minutosAtras(1500) });
  adicionar('novo', { pessoal: ana, criadoEm: minutosAtras(1400), cobranca: null });
  assert.equal((await motor.relatorio()).naFila, 1);
  await rodar(t, motor, 6);
  assert.deepEqual(links(envios), ['novo', 'novo']);
  assert.match(envios[0].text, /currículo novo/);
  assert.match(envios[1].text, /continua guardado/);
  assert.equal((await motor.relatorio()).naFila, 0);
});

test('2 resultados sem pagar, só Pix: um aviso, o do que tem Pix pendente', async t => {
  const { motor, adicionar, envios } = await preparar(t);
  adicionar('comPix', { pessoal: ana, criadoEm: minutosAtras(1500) });
  adicionar('semPix', { pessoal: ana, criadoEm: minutosAtras(1400), cobranca: null });
  adicionar('vencido', { pessoal: ana, criadoEm: minutosAtras(1390), cobranca: { ...pix, expira: minutosAtras(1) } });
  assert.equal((await motor.relatorio()).naFila, 1);
  await rodar(t, motor, 6);
  assert.deepEqual(links(envios), ['comPix']);
});

test('quem já recebeu por um resultado não recomeça a sequência no próximo', async t => {
  const { motor, adicionar, envios, config } = await preparar(t, undefined, { velho: [{ ok: true, tipo: 'resultado', em: minutosAtras(1450) }] });
  config.recuperacao.somentePix = false;
  adicionar('velho', { pessoal: ana, criadoEm: minutosAtras(1500) });
  adicionar('novo', { pessoal: ana, criadoEm: minutosAtras(1400) });
  await rodar(t, motor, 6);
  assert.deepEqual(links(envios), ['novo']);
  assert.match(envios[0].text, /continua guardado/);
});

test('o gateway diz que o mais recente foi pago: o outro Pix não vira lembrete', async t => {
  const { motor, adicionar, envios } = await preparar(t, async (_, id) => (id === 'novo' ? 'RECEIVED' : 'PENDING'));
  adicionar('velho', { pessoal: ana, criadoEm: minutosAtras(1500) });
  adicionar('novo', { pessoal: ana, criadoEm: minutosAtras(1400) });
  await rodar(t, motor, 6);
  assert.deepEqual(envios, []);
  assert.equal((await motor.relatorio()).naFila, 0);
});

test('compra antiga, fora da janela, não impede o aviso de um resultado novo', async t => {
  const { motor, adicionar, envios } = await preparar(t);
  const dias = n => minutosAtras(n * 1440);
  adicionar('compraAntiga', { pessoal: ana, criadoEm: dias(20), pago: true, pagoEm: dias(20) });
  adicionar('novo', { pessoal: ana });
  await rodar(t, motor, 2);
  assert.deepEqual(links(envios), ['novo']);
});

test('comprou há 3 dias e meio, logo antes do outro resultado: continua sem lembrete', async t => {
  const { motor, adicionar, envios } = await preparar(t);
  adicionar('comprado', { pessoal: ana, criadoEm: minutosAtras(84 * 60), pago: true, pagoEm: minutosAtras(84 * 60) });
  adicionar('depois', { pessoal: ana });
  await rodar(t, motor, 3);
  assert.deepEqual(envios, []);
});

test('"Parar avisos", estorno e dados apagados valem para os outros resultados da pessoa', async t => {
  const { motor, adicionar, envios } = await preparar(t);
  const pessoa = n => ({ whatsapp: `6799123000${n}` });
  for (const n of [2, 3, 4]) adicionar(`velho${n}`, { pessoal: pessoa(n), criadoEm: minutosAtras(1500) });
  adicionar('parou', { pessoal: pessoa(2), contatoWhats: false });
  adicionar('estornou', { pessoal: pessoa(3), pago: false, pagoEm: minutosAtras(1200), pagamento: { estorno: { status: 'REFUNDED' } } });
  adicionar('apagou', { pessoal: pessoa(4), pago: true, pagoEm: minutosAtras(1200) });
  motor.acompanhar({ id: 'apagou', pago: true }); // é assim que o servidor avisa que apagou os dados
  assert.equal((await motor.relatorio()).naFila, 0);
  await rodar(t, motor, 4);
  assert.deepEqual(envios, []);
});
