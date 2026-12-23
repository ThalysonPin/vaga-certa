'use strict';
/* Leitura do currículo enviado: PDF com texto, escaneado, com senha ou longo demais, e a nova tentativa da IA. */
const { test, after } = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const importador = require('../lib/importar');

const pdfs = import('../scrollcraft/builds/vaga-certa/fixtures/pdfs.mjs');

test('PDF com texto continua virando texto', async () => {
  const { comTexto, dataUrl } = await pdfs;
  const r = await importador.extrair(dataUrl(await comTexto()));
  assert.equal(r.tipo, 'pdf'); assert.match(r.texto, /Joana Pereira Lima/); assert.equal(r.pdf, undefined);
});

test('PDF escaneado vai inteiro para a IA, mesmo com a marca do aplicativo', async () => {
  const { escaneado, dataUrl } = await pdfs, limpo = dataUrl(await escaneado());
  assert.deepEqual(await importador.extrair(limpo), { pdf: limpo, tipo: 'pdf_escaneado' });
  assert.equal((await importador.extrair(dataUrl(await escaneado(4, 'Digitalizado com CamScanner')))).tipo, 'pdf_escaneado');
});

test('PDF escaneado longo, com senha ou estragado: frase para a pessoa', async () => {
  const { escaneado, comSenha, dataUrl } = await pdfs;
  assert.match((await importador.extrair(dataUrl(await escaneado(11)))).erro, /11 páginas escaneadas/);
  assert.match((await importador.extrair(dataUrl(await comSenha()))).erro, /tem senha/);
  assert.match((await importador.extrair('data:application/pdf;base64,' + Buffer.from('isto não é um PDF').toString('base64'))).erro, /Não conseguimos abrir/);
  assert.match((await importador.extrair('data:text/plain;base64,' + Buffer.from('oi').toString('base64'))).erro, /quase vazio/);
});

/* Provedor de IA simulado: responde na ordem da fila. */
const OK = JSON.stringify({ curriculo: { titulo: 'Caixa', resumo: 'Operadora de caixa com dois anos de experiência.' }, original: {}, problemas: ['Sem resumo'], respostas: {} });
let fila = [], pedidos = [];
const srv = http.createServer((req, res) => {
  let b = ''; req.on('data', c => b += c); req.on('end', () => {
    pedidos.push({ url: req.url, corpo: JSON.parse(b) });
    const [status, texto] = fila.shift() || [200, OK], ant = req.url.startsWith('/v1/messages');
    res.writeHead(status, { 'Content-Type': 'application/json' });
    if (status !== 200) return res.end(JSON.stringify(ant ? { type: 'error', error: { type: 'x', message: 'falhou' } } : { error: { message: 'falhou' } }));
    res.end(JSON.stringify(ant ? { id: 'm', type: 'message', role: 'assistant', model: 'claude', stop_reason: 'end_turn', content: [{ type: 'text', text: texto }], usage: {} } : { model: 'm', choices: [{ message: { content: texto } }], usage: {} }));
  });
});
after(() => srv.close());
const pronto = new Promise(ok => srv.listen(0, '127.0.0.1', () => {
  process.env.OPENROUTER_BASE_URL = process.env.ANTHROPIC_BASE_URL = `http://127.0.0.1:${srv.address().port}`; ok();
}));
const ai = require('../lib/ai');
const TEXTO = 'Joana Pereira Lima, operadora de caixa no Mercado do Zé por dois anos.';
const ler = async (entrada, cfg, respostas) => { await pronto; fila = respostas; pedidos = []; return ai.importar({ vagas: [], vagaOutra: 'Caixa', cidade: 'Dourados' }, entrada, cfg, r => ({ vagas: [], experiencias: [], cursos: [], habilidades: [], competencias: [], idiomas: [], turnos: [], escolaridade: {}, ...r })); };
const OR = { apiKey: 'k', apiKeys: ['k'], maxTokens: 3000 }, ANT = { provedorIA: 'anthropic', anthropicKey: 'k' };

test('falha passageira da IA: tenta mais uma vez e entrega o resultado', async () => {
  for (const f of [[500, ''], [429, ''], [200, 'Desculpe, segue o currículo:']]) {
    const r = await ler({ texto: TEXTO, tipo: 'pdf' }, OR, [f]);
    assert.equal(pedidos.length, 2, String(f)); assert.equal(r.result.curriculo.titulo, 'Caixa');
  }
});

test('não insiste sem necessidade: segunda falha, pedido recusado ou arquivo que não é currículo', async () => {
  await assert.rejects(ler({ texto: TEXTO, tipo: 'pdf' }, OR, [[500, ''], [500, '']]), e => e.status === 500); assert.equal(pedidos.length, 2);
  await assert.rejects(ler({ texto: TEXTO, tipo: 'pdf' }, OR, [[400, '']]), e => e.status === 400); assert.equal(pedidos.length, 1);
  await assert.rejects(ler({ texto: TEXTO, tipo: 'pdf' }, OR, [[200, '{"erro":"nao_e_curriculo"}']]), e => e.code === 'nao_e_curriculo'); assert.equal(pedidos.length, 1);
});

test('PDF escaneado sai no formato de cada provedor', async () => {
  const entrada = { pdf: 'data:application/pdf;base64,JVBERi0xLjQ=', tipo: 'pdf_escaneado' };
  let r = await ler(entrada, OR, []);
  assert.deepEqual(pedidos[0].corpo.messages[1].content[0], { type: 'file', file: { filename: 'curriculo.pdf', file_data: entrada.pdf } });
  assert.equal(r.meta.entrada, 'pdf_escaneado');
  r = await ler(entrada, ANT, []);
  assert.deepEqual(pedidos[0].corpo.messages[0].content[0], { type: 'document', source: { type: 'base64', media_type: 'application/pdf', data: 'JVBERi0xLjQ=' } });
  assert.match(pedidos[0].corpo.messages[0].content[1].text, /PDF escaneado/);
});
