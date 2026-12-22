// Servidor SMTP simulado para os testes de e-mail (SMTP 4950, HTTP 4951). Login válido: vc / smtp-teste.
// recusa@... é recusado (550); depois@... pede para tentar mais tarde (451) uma vez e então aceita.
// HTTP: /__log lista os e-mails já decodificados; /__fora?s=1 recusa todo login (0 volta ao normal); /__zera recomeça.
import net from 'node:net';
import http from 'node:http';

const log = []; let fora = false; const adiados = new Set();
const qp = s => Buffer.from(s.replace(/=\r?\n/g, '').replace(/=([0-9A-F]{2})/gi, (_, h) => String.fromCharCode(parseInt(h, 16))), 'latin1').toString('utf8');
const palavra = s => s.replace(/\?=\s+=\?/g, '?==?').replace(/=\?utf-8\?([bq])\?([^?]*)\?=/gi, (_, t, d) => (t.toLowerCase() === 'b' ? Buffer.from(d, 'base64').toString('utf8') : qp(d.replace(/_/g, ' '))));
function partes(bruto) {
  const i = bruto.indexOf('\r\n\r\n'), cab = {};
  for (const l of bruto.slice(0, i).replace(/\r\n[ \t]+/g, ' ').split('\r\n')) { const k = l.indexOf(':'); cab[l.slice(0, k).toLowerCase()] = palavra(l.slice(k + 1).trim()); }
  const corpo = bruto.slice(i + 4), b = /boundary="?([^";]+)"?/.exec(cab['content-type'] || '');
  if (b) return { cab, filhos: corpo.split('--' + b[1]).slice(1, -1).map(p => partes(p.replace(/^\r\n/, ''))) };
  const enc = (cab['content-transfer-encoding'] || '').toLowerCase();
  return { cab, texto: enc === 'base64' ? Buffer.from(corpo, 'base64').toString('utf8') : enc === 'quoted-printable' ? qp(corpo) : corpo };
}
net.createServer(s => {
  let buf = '', dados = false, de = '', para = [], logado = false;
  const diz = t => s.write(t + '\r\n');
  diz('220 mock ESMTP');
  s.on('error', () => {});
  s.on('data', d => {
    buf += d.toString('latin1');
    for (;;) {
      if (dados) {
        const f = buf.indexOf('\r\n.\r\n'); if (f < 0) return;
        const m = partes(buf.slice(0, f).replace(/\r\n\.\./g, '\r\n.')); buf = buf.slice(f + 5); dados = false;
        const tipo = t => (m.filhos || [m]).find(x => (x.cab['content-type'] || '').startsWith(t));
        log.push({ de, para: para[0], assunto: m.cab.subject, from: m.cab.from, responder: m.cab['reply-to'] || '', sair: m.cab['list-unsubscribe'] || '', umClique: m.cab['list-unsubscribe-post'] || '', texto: (tipo('text/plain') || {}).texto || '', html: (tipo('text/html') || {}).texto || '', em: new Date().toISOString() });
        diz('250 ok'); continue;
      }
      const n = buf.indexOf('\r\n'); if (n < 0) return;
      const l = buf.slice(0, n); buf = buf.slice(n + 2);
      const end = (/<([^>]*)>/.exec(l) || [])[1] || '';
      if (/^EHLO/i.test(l)) s.write('250-mock\r\n250 AUTH PLAIN\r\n');
      else if (/^AUTH PLAIN/i.test(l)) { const [, u, p] = Buffer.from(l.split(' ')[2] || '', 'base64').toString().split('\0'); logado = !fora && u === 'vc' && p === 'smtp-teste'; diz(logado ? '235 ok' : '535 5.7.8 Authentication failed'); }
      else if (/^MAIL FROM/i.test(l)) { de = end; para = []; diz(logado ? '250 ok' : '530 5.7.0 Authentication required'); }
      else if (/^RCPT TO/i.test(l)) {
        if (/^recusa/.test(end)) diz('550 5.1.1 User unknown');
        else if (/^depois/.test(end) && !adiados.has(end)) { adiados.add(end); diz('451 4.7.1 Try again later'); }
        else { para.push(end); diz('250 ok'); }
      }
      else if (/^DATA/i.test(l)) { dados = true; diz('354 manda'); }
      else if (/^QUIT/i.test(l)) { diz('221 tchau'); s.end(); return; }
      else diz('250 ok');
    }
  });
}).listen(4950, () => console.log('mock smtp em 4950'));
http.createServer((req, res) => {
  const u = new URL(req.url, 'http://x');
  if (u.pathname === '/__zera') { log.length = 0; adiados.clear(); fora = false; }
  if (u.pathname === '/__fora') fora = u.searchParams.get('s') === '1';
  res.writeHead(200, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(u.pathname === '/__log' ? log : { fora }));
}).listen(4951);
