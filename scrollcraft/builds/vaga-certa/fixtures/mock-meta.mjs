// API de Conversões simulada (4960). /__log lista os eventos aceitos; /__erro?s=500 responde com esse erro (0 volta ao normal); /__zera recomeça.
import http from 'node:http';
const log = []; let erro = 0;
http.createServer((req, res) => {
  const u = new URL(req.url, 'http://x'); let b = '';
  const diz = (s, j) => { res.writeHead(s, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(j)); };
  req.on('data', d => { b += d; }).on('end', () => {
    if (u.pathname === '/__log') return diz(200, log);
    if (u.pathname === '/__zera') { log.length = 0; erro = 0; return diz(200, {}); }
    if (u.pathname === '/__erro') { erro = +u.searchParams.get('s'); return diz(200, {}); }
    if (!/^\/v\d+\.0\/\d+\/events$/.test(u.pathname) || req.method !== 'POST') return diz(404, {});
    const j = JSON.parse(b);
    if (erro || j.access_token !== 'token-de-teste') return diz(erro || 400, { error: { message: 'Token inválido: ' + j.access_token } });
    for (const e of j.data) log.push({ ...e, _url: req.url, _corpo: b.replace(j.access_token, ''), _teste: j.test_event_code });
    diz(200, { events_received: j.data.length });
  });
}).listen(4960, () => console.log('mock meta em 4960'));
