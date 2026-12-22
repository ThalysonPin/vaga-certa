'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const nodemailer = require('nodemailer');
const { criar, PADRAO, RECUP_PADRAO } = require('../lib/email');

async function preparar(t, { estado, enviar = async () => {} } = {}) {
  const DATA = await fs.mkdtemp(path.join(os.tmpdir(), 'vc-email-'));
  t.after(() => fs.rm(DATA, { recursive: true, force: true }));
  if (estado != null) await fs.writeFile(path.join(DATA, 'email.json'), estado);
  const enviados = [];
  t.mock.method(nodemailer, 'createTransport', () => ({ close() {}, sendMail: async m => { await enviar(m); enviados.push(m.to.address); } }));
  const pedidos = new Map();
  const config = { email: { ...PADRAO, host: 'smtp.test', usuario: 'u', senha: 's', deEmail: 'a@vaga.test', porMinuto: 1e6, porDia: 0 }, recuperacaoEmail: RECUP_PADRAO };
  const correio = criar({ DATA, RESULTS: path.join(DATA, 'results'), config, siteUrl: () => 'https://site.test', readResult: async id => pedidos.get(id) || null });
  const adicionar = (id, email) => { const r = { id, criadoEm: new Date().toISOString(), pessoal: { nome: 'Ana', email } }; pedidos.set(id, r); correio.acompanhar(r); };
  const tick = async n => { for (let i = 0; i < n; i++) { await correio.tick(); await new Promise(r => setTimeout(r, 2)); } };
  return { DATA, correio, adicionar, enviados, tick };
}
const campanha = { assunto: 'Oi', texto: 'Oi', botao: null, publico: 'todos' };

test('reinício no meio de um envio não repete aquele e-mail e segue com os outros', async t => {
  const c = { id: 'a'.repeat(16), criadaEm: '2026-01-01', ...campanha, status: 'enviando', erro: '', dest: [{ id: 'p1', s: 'ok' }, { id: 'p2', s: 'indo' }, { id: 'p3', s: 'fila' }] };
  const { correio, adicionar, enviados, tick } = await preparar(t, { estado: JSON.stringify({ segredo: 'x', campanhas: [c] }) });
  for (const n of [1, 2, 3]) adicionar('p' + n, `p${n}@x.test`);
  await tick(3);
  assert.deepEqual(enviados, ['p3@x.test']);
  const [r] = correio.relatorio().campanhas;
  assert.deepEqual([r.status, r.enviados, r.falhas], ['concluida', 2, 1]);
});

test('cinco endereços recusados em seguida pausam a campanha', async t => {
  const { correio, adicionar, tick } = await preparar(t, { enviar: async m => {
    throw Object.assign(new Error('recusado'), { code: 'EENVELOPE', responseCode: 550, response: '550 bloqueado', rejected: [m.to.address] });
  } });
  for (let n = 0; n < 8; n++) adicionar('p' + n, `p${n}@x.test`);
  await correio.criarCampanha(campanha);
  await tick(8);
  const [r] = correio.relatorio().campanhas;
  assert.deepEqual([r.status, r.falhas, r.naFila], ['pausada', 5, 3]);
  assert.match(r.erro, /550 bloqueado/);
});

test('descadastro continua valendo depois de reiniciar e de apagar o pedido', async t => {
  const a = await preparar(t);
  assert.equal(await a.correio.sair(new URL(a.correio.linkSair('Ana@x.test')).searchParams.get('t')), true);
  assert.equal(await a.correio.sair('0'.repeat(64)), false);
  const b = await preparar(t, { estado: await fs.readFile(path.join(a.DATA, 'email.json'), 'utf8') });
  b.adicionar('novo', 'ana@x.test');
  assert.equal(b.correio.contagem().todos, 0);
});

test('email.json ilegível é guardado, não sobrescrito', async t => {
  const { DATA } = await preparar(t, { estado: '{quebrado' });
  assert.equal(await fs.readFile(path.join(DATA, 'email.json.corrompido'), 'utf8'), '{quebrado');
});
