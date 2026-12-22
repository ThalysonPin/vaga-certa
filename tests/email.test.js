'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const nodemailer = require('nodemailer');
const { criar, montar, textosAtuais, PADRAO, RECUP_PADRAO, MSG_PADRAO, ASSUNTO_PADRAO } = require('../lib/email');
const { preencher } = require('../lib/recuperacao');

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

test('textos antigos do painel viram os novos; texto escrito à mão fica', () => {
  const velho = 'Oi, {nome}!\n\nSeu currículo novo ficou pronto e {nota}.\n\nPara baixar os seus currículos e a carta de apresentação, abra o seu resultado e pague com Pix: {preco}, uma vez só.\n\nFicou alguma dúvida? É só responder este e-mail.';
  const c = textosAtuais({ ativo: true, minutos: 32, msg: { resultado: velho, pix: 'Meu texto' }, assunto: { lembrete: '{nome}, seu currículo continua guardado', pix: 'Meu assunto' } });
  assert.deepEqual([c.ativo, c.minutos, c.msg.resultado, c.msg.pix, c.msg.lembrete], [true, 32, MSG_PADRAO.resultado, 'Meu texto', MSG_PADRAO.lembrete]);
  assert.deepEqual([c.assunto.lembrete, c.assunto.pix, c.assunto.resultado], [ASSUNTO_PADRAO.lembrete, 'Meu assunto', ASSUNTO_PADRAO.resultado]);
  assert.deepEqual(textosAtuais(undefined), RECUP_PADRAO);
});

test('{vagas} usa só os nomes da lista do site', () => {
  const v = respostas => preencher('{vagas}', { respostas }, {});
  assert.equal(v({ vagas: ['atendente'] }), 'Atendente');
  assert.match(v({ vagas: ['atendente', 'vendedor'] }), /^Atendente e Vendedor/);
  assert.equal(v({ vagas: ['qualquer', 'x'], vagaOutra: 'https://golpe.test' }), 'as vagas que você escolheu');
  assert.equal(preencher('{vagas}', {}, {}), 'as vagas que você escolheu');
});

test('{botao} marca o lugar do botão, no HTML e no texto', () => {
  const m = texto => montar({ assunto: 'A', texto, botao: { texto: 'Abrir', url: 'https://site.test/r' }, sair: 's', site: 'https://site.test' });
  for (const x of Object.values(m('Antes\n\n{botao}\n\nDepois'))) assert.ok(x.lastIndexOf('Antes') < x.indexOf('site.test/r') && x.indexOf('site.test/r') < x.lastIndexOf('Depois') && !x.includes('{botao}'));
  for (const x of Object.values(m('Só texto'))) assert.ok(x.lastIndexOf('Só texto') < x.indexOf('site.test/r'));
});

test('{promo} e {prazo} seguem a oferta e somem quando ela não vale para a pessoa', () => {
  const of = { promo: true, nome: 'Promoção de Natal', de: 91, por: 19.89, desconto: 78, fim: '2026-12-26', hoje: '2026-12-22', garantido: true };
  const p = (oferta, preco = 19.89) => preencher('A{prazo}\n\n{promo}\n\nB', {}, { link: 'https://site.test/resultado/x', preco, oferta });
  assert.equal(p(of), 'A: Promoção de Natal até 26/12\n\n🎄 *Promoção de Natal!* De R$ 91,00 por *R$ 19,89* (78% de desconto), preço garantido até 26/12/2026.\n\nB');
  assert.match(p({ ...of, hoje: '2026-12-26' }), /acaba hoje[^]*Último dia: Promoção de Natal[^]*só até hoje, 26\/12\/2026/);
  for (const x of [p({ ...of, nome: '', fim: '' }), p(of, 16.9), p(undefined)]) assert.equal(x, 'A\n\nB');
  assert.equal(preencher('{garantia}', {}, { link: 'https://site.test/resultado/x' }), 'https://site.test/reembolso');
});

test('*negrito* vira <b> no HTML e some do texto simples', () => {
  const m = montar({ assunto: 'A', texto: 'Um *forte* <i>', sair: 's', site: 'https://site.test' });
  assert.ok(m.html.includes('Um <b>forte</b> &lt;i&gt;') && m.text.startsWith('Um forte <i>'));
});
