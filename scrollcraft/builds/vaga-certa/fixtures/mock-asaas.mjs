// Asaas simulado para os testes de Pix (porta 4600). Uso: ASAAS_BASE_URL=http://localhost:4600
// /__log lista as chamadas recebidas; /__pay/<id> marca a cobrança como paga.
import http from 'node:http';
import crypto from 'node:crypto';

const PORT = +process.env.MOCK_PORT || 4600;
const pays = new Map(), customers = new Map(), log = [];
const QR = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';

http.createServer(async (req, res) => {
  const u = new URL(req.url, 'http://x');
  const send = (s, o) => { res.writeHead(s, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(o)); };
  let body = '';
  for await (const c of req) body += c;
  const j = body ? JSON.parse(body) : {};
  if (u.pathname === '/__log') return send(200, log);
  let m;
  if ((m = u.pathname.match(/^\/__pay\/(.+)$/))) { const p = pays.get(m[1]); if (p) p.status = 'RECEIVED'; return send(200, { ok: !!p }); }
  log.push({ method: req.method, path: u.pathname + u.search, token: req.headers['access_token'] ? 'ok' : 'missing', ua: req.headers['user-agent'] || '' });
  if (!req.headers['access_token']) return send(401, { errors: [{ code: 'invalid_access_token', description: 'sem token' }] });

  if (req.method === 'GET' && u.pathname === '/v3/customers') {
    const cpf = u.searchParams.get('cpfCnpj');
    return send(200, { data: cpf ? [...customers.values()].filter(c => c.cpfCnpj === cpf) : [] });
  }
  if (req.method === 'POST' && u.pathname === '/v3/customers') {
    const c = { id: 'cus_' + crypto.randomBytes(6).toString('hex'), ...j }; customers.set(c.id, c); return send(200, c);
  }
  if (req.method === 'POST' && u.pathname === '/v3/payments') {
    const p = { id: 'pay_' + crypto.randomBytes(6).toString('hex'), status: 'PENDING', value: j.value, externalReference: j.externalReference, billingType: j.billingType, invoiceUrl: 'https://sandbox.asaas.com/i/x' };
    pays.set(p.id, p); return send(200, p);
  }
  if (req.method === 'GET' && (m = u.pathname.match(/^\/v3\/payments\/([^/]+)\/pixQrCode$/))) {
    return pays.has(m[1]) ? send(200, { encodedImage: QR, payload: '00020126580014br.gov.bcb.pix0136' + m[1], expirationDate: '2099-12-31 23:59:59' }) : send(404, { errors: [] });
  }
  if (req.method === 'GET' && (m = u.pathname.match(/^\/v3\/payments\/([^/]+)$/))) {
    const p = pays.get(m[1]); return p ? send(200, p) : send(404, { errors: [{ code: 'not_found', description: 'não existe' }] });
  }
  send(404, { errors: [{ code: 'not_found', description: req.method + ' ' + u.pathname }] });
}).listen(PORT, () => console.log('mock asaas em', PORT));
