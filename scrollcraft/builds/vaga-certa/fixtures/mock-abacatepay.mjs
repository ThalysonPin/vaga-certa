// AbacatePay simulada para os testes de Pix (porta 4800). Uso: ABACATEPAY_BASE_URL=http://localhost:4800/v2
// /__log lista as chamadas; /__pay?id= marca como paga; /__status?id=&s= troca o status (REFUNDED etc.).
import http from 'node:http';
import crypto from 'node:crypto';
// Código Pix no padrão EMV (como o de verdade): recebedor no campo 59, cidade no 60.
const tlv = (id, v) => id + String(v.length).padStart(2, '0') + v;
const brCode = valor => '000201' + '010212' + tlv('26', '0014br.gov.bcb.pix' + tlv('25', 'qr.exemplo.com/v2/cob/' + crypto.randomBytes(8).toString('hex'))) +
  '52040000' + '5303986' + tlv('54', valor.toFixed(2)) + '5802BR' + tlv('59', 'MARIA TESTE DA SILVA') + tlv('60', 'CAMPO GRANDE') + tlv('62', tlv('05', '***')) + '6304ABCD';

const PORT = +process.env.MOCK_PORT || 4800;
const pix = new Map(), log = [];
const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';

http.createServer(async (req, res) => {
  const u = new URL(req.url, 'http://x');
  const send = (s, o) => { res.writeHead(s, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(o)); };
  const ok = data => send(200, { data, success: true, error: null });
  const erro = (s, msg) => send(s, { data: null, success: false, error: msg });
  let body = '';
  for await (const c of req) body += c;
  let j = {};
  try { j = body ? JSON.parse(body) : {}; } catch (_) { return erro(422, 'JSON inválido'); }
  if (u.pathname === '/__log') return send(200, log);
  if (u.pathname === '/__pay' || u.pathname === '/__status') {
    const p = pix.get(u.searchParams.get('id'));
    if (p) { p.status = u.searchParams.get('s') || 'PAID'; p.updatedAt = new Date().toISOString(); }
    return send(200, { ok: !!p });
  }
  const auth = req.headers.authorization || '';
  const key = auth.replace(/^Bearer /, '');
  log.push({ method: req.method, path: u.pathname + u.search, auth: /^Bearer abc_(dev|prod)_/.test(auth) ? 'ok' : 'ruim', body: j });
  if (!/^abc_(dev|prod)_/.test(key) || /invalida/.test(key)) return erro(401, 'Invalid or inactive API key');
  const devMode = key.startsWith('abc_dev_');

  if (req.method === 'POST' && u.pathname === '/v2/transparents/create') {
    const d = j.data || {};
    if (j.method !== 'PIX') return erro(422, "Property 'method' is missing");
    if (!Number.isInteger(d.amount) || d.amount < 100) return erro(400, 'amount must be at least 100');
    if (d.description && d.description.length > 140) return erro(400, 'description too long');
    if (d.expiresIn != null && d.expiresIn < 300) return erro(400, 'expiresIn must be at least 300 seconds');
    if (d.customer) return erro(422, "Property 'data.customer.cellphone' is missing");
    // Mesmo externalId com Pix pendente devolve o mesmo Pix.
    const igual = [...pix.values()].find(p => d.externalId && p.externalId === d.externalId && p.status === 'PENDING');
    if (igual) return ok(igual);
    const agora = Date.now();
    const p = {
      id: 'pix_char_' + crypto.randomBytes(8).toString('hex'), amount: d.amount, status: 'PENDING', devMode,
      brCode: brCode(d.amount / 100), brCodeBase64: PNG,
      platformFee: 80, receiptUrl: null, createdAt: new Date(agora).toISOString(), updatedAt: new Date(agora).toISOString(),
      expiresAt: new Date(agora + (d.expiresIn || 86400) * 1000).toISOString(), metadata: d.metadata || {}, externalId: d.externalId || null
    };
    pix.set(p.id, p);
    return ok(p);
  }
  if (req.method === 'GET' && u.pathname === '/v2/transparents/check') {
    const p = pix.get(u.searchParams.get('id'));
    if (!p) return erro(400, 'Pix QR Code not found');
    return ok({ id: p.id, status: p.status, expiresAt: p.expiresAt });
  }
  if (req.method === 'POST' && u.pathname === '/v2/transparents/simulate-payment') {
    if (!devMode) return erro(400, 'Simulate payment is only available in dev mode');
    const p = pix.get(u.searchParams.get('id'));
    if (!p || p.status !== 'PENDING') return erro(400, 'Pix QR Code not found');
    p.status = 'PAID';
    return ok(p);
  }
  if (req.method === 'GET' && u.pathname === '/v2/stores/get') {
    return ok({ id: 'store_teste', name: 'Loja Vaga Certa Teste', balance: { available: 0, pending: 0, blocked: 0 } });
  }
  return erro(404, 'Not found');
}).listen(PORT, () => console.log('mock abacatepay :' + PORT));
