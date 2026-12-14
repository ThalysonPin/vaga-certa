// Evolution API simulada para os testes da recuperação (porta 4900). apikey válida: "evo-teste".
// /__log lista as mensagens; /__estado?s=close troca o estado da instância; número com 900000000 é recusado.
import http from 'node:http';

const PORT = +process.env.MOCK_PORT || 4900;
const log = []; let estado = 'open';
http.createServer(async (req, res) => {
  const u = new URL(req.url, 'http://x');
  const send = (s, o) => { res.writeHead(s, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(o)); };
  let body = ''; for await (const c of req) body += c;
  if (u.pathname === '/__log') return send(200, log);
  if (u.pathname === '/__estado') { estado = u.searchParams.get('s') || 'open'; return send(200, { estado }); }
  if (req.headers.apikey !== 'evo-teste') return send(401, { status: 401, error: 'Unauthorized', response: { message: 'Unauthorized' } });
  let m = u.pathname.match(/^\/instance\/connectionState\/([\w-]+)$/);
  if (m && req.method === 'GET') return m[1] === 'vc' ? send(200, { instance: { instanceName: 'vc', state: estado } }) : send(404, { status: 404, response: { message: ['The "' + m[1] + '" instance does not exist'] } });
  m = u.pathname.match(/^\/message\/sendText\/([\w-]+)$/);
  if (m && req.method === 'POST') {
    let j = {}; try { j = JSON.parse(body); } catch (_) { return send(400, { response: { message: 'JSON inválido' } }); }
    if (estado !== 'open') return send(400, { status: 400, response: { message: 'Connection Closed' } });
    if (!/^55\d{10,11}$/.test(j.number || '') || !j.text) return send(400, { status: 400, response: { message: [{ exists: false, number: j.number }] } });
    if (/900000000/.test(j.number)) return send(400, { status: 400, response: { message: [{ exists: false, jid: j.number + '@s.whatsapp.net', number: j.number }] } });
    log.push({ instancia: m[1], number: j.number, text: j.text, em: new Date().toISOString() });
    return send(201, { key: { remoteJid: j.number + '@s.whatsapp.net', fromMe: true, id: 'MSG' + log.length }, status: 'PENDING' });
  }
  send(404, { status: 404, response: { message: 'Cannot ' + req.method + ' ' + u.pathname } });
}).listen(PORT, () => console.log('mock evolution em', PORT));
