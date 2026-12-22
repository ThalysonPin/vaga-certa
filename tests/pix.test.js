'use strict';
// Integração HTTP sem credenciais ou cobranças externas. Executar com node --test tests/pix.test.js.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const http = require('node:http');
const { spawn } = require('node:child_process');
const { once } = require('node:events');
const { randomUUID } = require('node:crypto');

test('Pix, confirmação concorrente, métricas e conciliação', { timeout: 30000 }, async t => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'vc-test-'));
  const secret = randomUUID();
  const results = path.join(dir, 'results');
  await fs.mkdir(results);
  const charges = new Map();
  const gateway = http.createServer(async (req, res) => {
    const url = new URL(req.url, 'http://localhost');
    const send = value => res.end(JSON.stringify(value));
    if (url.pathname === '/transparents/create') {
      let raw = '';
      for await (const chunk of req) raw += chunk;
      const order = JSON.parse(raw).data;
      const id = 'pix_' + order.externalId;
      const data = { id, amount: order.amount, status: 'PENDING', devMode: false, brCode: '0002015908LOJA ABC6005TESTE' };
      charges.set(id, data);
      return send({ data });
    }
    if (url.pathname === '/transparents/check') return send({ data: charges.get(url.searchParams.get('id')) });
    if (url.pathname.startsWith('/v3/payments/')) return send(charges.get(url.pathname.split('/').pop()));
    res.writeHead(404).end();
  });
  gateway.listen(0, '127.0.0.1');
  await once(gateway, 'listening');
  const mock = 'http://127.0.0.1:' + gateway.address().port;
  const portCheck = http.createServer().listen(0,'127.0.0.1');
  await once(portCheck, 'listening');
  const port = portCheck.address().port;
  portCheck.close();
  await once(portCheck, 'close');
  await fs.writeFile(path.join(dir, 'config.json'), JSON.stringify({
    paymentMode: 'abacatepay', aiEnabled: false, preco: { por: 16.9, de: 91 }, precoAntigo: { ate: '2000-01-01', por: 16.9, de: 91 }, // com precoAntigo, a virada de Natal não roda
    abacateKey: secret, asaasKey: secret, abacateWebhookSecret: secret, asaasWebhookToken: secret
  }));
  const server = spawn(process.execPath, [path.resolve(__dirname, '../server.js')], {
    env: { PATH: process.env.PATH, PORT: String(port), DATA_DIR: dir, ADMIN_PASSWORD: secret,
      ABACATEPAY_BASE_URL: mock, ASAAS_BASE_URL: mock, NODE_ENV: 'test' }
  });
  t.after(async () => {
    if (server.exitCode === null) { server.kill(); await once(server, 'exit'); }
    gateway.close();
    await fs.rm(dir, { recursive: true, force: true });
  });
  server.stderr.on('data', data => t.diagnostic(String(data)));
  await once(server.stdout, 'data');
  const base = 'http://127.0.0.1:' + port;
  const request = async (endpoint, body, headers = {}) => {
    const r = await fetch(base + endpoint, { method: body ? 'POST' : 'GET', headers: { 'content-type': 'application/json', ...headers }, body: body && JSON.stringify(body) });
    assert.equal(r.status, 200, endpoint);
    return r.json();
  };
  const login = await fetch(base + '/admin-secret/login', { method: 'POST', redirect: 'manual', body: new URLSearchParams({ senha: secret }) });
  const admin = { 'X-VC-Admin': '1', Cookie: login.headers.get('set-cookie').split(';')[0] };
  const adminGet = ep => request('/admin-secret/api/' + ep, null, admin);
  const event = name => fetch(base + '/api/m', { method: 'POST', body: name });
  await event('lp');
  await event('pix_falha_copia');
  await event('pix_copiado');
  const create = async () => (await request('/api/analisar', {
    nome: 'Perfil Teste', cidade: 'Dourados', email: 'teste@example.invalid', vagaOutra: 'Atendente', consentimento: true
  })).id;
  const id = await create();
  const checkout = '/api/checkout/' + id;
  const { pix } = await request(checkout, {});
  assert.equal(pix.recebedor.nome, 'LOJA ABC');
  assert.equal(pix.valor, 16.9);
  const antes = await request('/api/resultado/' + id);
  assert.equal(antes.pago, false);
  assert.ok(antes.analise.pontuacao.depois);
  for (const campo of ['original', 'curriculo']) assert.equal(campo in antes.analise, false);
  assert.deepEqual(Object.keys(antes.pessoal).sort(), ['foto', 'nome']);
  const pdf = () => fetch(base + '/curriculo/' + id + '/simples.pdf', { redirect: 'manual' });
  assert.equal((await pdf()).status, 303);
  const charge = charges.get('pix_' + id);
  charge.status = 'PAID';
  const notify = () => request('/api/pagamento/webhook/abacatepay',
    { event: 'transparent.completed', data: { transparent: { ...charge, externalId: id } } }, { 'X-Webhook-Secret': secret });
  await Promise.all([notify(), notify(), request(checkout + '/status')]);
  assert.equal((await request('/api/resultado/' + id)).pago, true);
  const arquivo = await pdf();
  assert.equal(arquivo.status, 200);
  assert.ok(arquivo.headers.get('content-type').startsWith('application/pdf'));
  const second = await create();
  await request('/api/checkout/' + second, {});
  charges.get('pix_' + second).status = 'PAID';
  assert.deepEqual((await adminGet('conferir-pix')).divergentes, ['pix_' + second]);
  assert.equal((await request('/api/resultado/' + second)).pago, false);
  assert.equal((await request('/api/checkout/' + second + '/status')).pago, true);
  const third = await create();
  const file = path.join(results, third + '.json');
  const record = JSON.parse(await fs.readFile(file, 'utf8'));
  record.cobranca = { id: 'pay_123', valor: 16.9, status: 'PENDING', ambiente: 'producao', gateway: 'asaas' };
  await fs.writeFile(file, JSON.stringify(record));
  const payment = { id: 'pay_123', externalReference: third, value: 1, status: 'RECEIVED' };
  charges.set(payment.id, payment);
  const asaas = () => request('/api/pagamento/webhook', { event: 'PAYMENT_RECEIVED', payment }, { 'asaas-access-token': secret });
  await asaas();
  assert.equal((await request('/api/resultado/' + third)).pago, false);
  payment.value = 16.9;
  await Promise.all([asaas(), asaas()]);
  const summary = await adminGet('conferir-pix');
  assert.deepEqual(summary, { total: 3, pagos: 3, pendentes: 0, divergentes: [], erros: [], ilegiveis: 0 });
  const { totais, funil } = await adminGet('metricas');
  assert.equal(totais.venda, 3);
  assert.equal(funil.venda, 3);
  assert.equal(totais.receita, 50.7);
  assert.equal(totais.pix_falha_copia, 1);
  assert.equal(totais.pix_copiado, 1);
});
