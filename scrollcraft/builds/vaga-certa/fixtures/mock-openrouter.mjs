// OpenRouter simulado para os testes (porta 4700): responde o JSON do caminho
// "enviar meu currículo" e guarda a última requisição para conferência.
import http from 'node:http';
let last = null;
// Foto profissional: devolve um PNG de verdade (gerado aqui), com atraso, ou falha.
// /__foto?modo=ok|erro|vazio&ms=1500 muda o comportamento; /__fotos conta os pedidos.
import zlib from 'node:zlib';
let fotoModo = 'ok', fotoMs = 1500, fotoPedidos = 0;
function png(w, h) {
  const crc = b => { let c, t = []; for (let n = 0; n < 256; n++) { c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } let x = -1; for (const v of b) x = t[(x ^ v) & 0xff] ^ (x >>> 8); return (x ^ -1) >>> 0; };
  const chunk = (tipo, dados) => { const l = Buffer.alloc(4); l.writeUInt32BE(dados.length); const td = Buffer.concat([Buffer.from(tipo), dados]); const c = Buffer.alloc(4); c.writeUInt32BE(crc(td)); return Buffer.concat([l, td, c]); };
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 2;
  const raw = Buffer.alloc((w * 3 + 1) * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * (w * 3 + 1) + 1 + x * 3, dx = x - w / 2, dy = y - h / 2, r = Math.hypot(dx, dy);
    const [R, G, B] = r > w * 0.47 ? [14, 42, 102] : r > w * 0.44 ? [255, 255, 255] : (Math.hypot(dx, dy + h * 0.08) < w * 0.16 || (dy > h * 0.12 && Math.abs(dx) < w * 0.3)) ? [40, 52, 70] : [214, 219, 226];
    raw[i] = R; raw[i + 1] = G; raw[i + 2] = B;
  }
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}
const FOTO_PNG = 'data:image/png;base64,' + png(240, 240).toString('base64');
const IMPORT = {
  titulo_perfil: 'Atendimento com organização',
  resumo_ia: 'Você tem experiência real em caixa e atendimento.',
  qualidades: [{ nome: 'Organização', descricao: 'Fechava o caixa sem diferença.' }, { nome: 'Responsabilidade', descricao: 'Cuidava dos valores da loja.' }, { nome: 'Atendimento', descricao: 'Lidava com clientes todos os dias.' }],
  compatibilidade: [{ vaga: 'Auxiliar administrativo', percentual: 82, motivo: 'Experiência com rotina e valores.', dica: 'Faça um curso de Excel.' }],
  curriculo: {
    titulo: 'Auxiliar Administrativo', objetivo: 'Atuar como Auxiliar Administrativo, apoiando a rotina do escritório com organização e atendimento cordial.',
    resumo: 'Profissional com ensino médio completo e dois anos de experiência como operadora de caixa, com atendimento ao cliente, conferência de valores e fechamento de caixa. Perfil organizado e responsável, com disposição para aprender rotinas administrativas.',
    experiencias: [{ cargo: 'Operadora de Caixa', empresa: 'Mercado do Zé', periodo: '2022 a 2024', atividades: ['Atendimento ao cliente no caixa', 'Recebimento de valores e troco', 'Fechamento diário de caixa com conferência'] }],
    formacao: [{ curso: 'Ensino Médio', instituicao: '', periodo: 'Concluído' }], cursos: ['Informática básica'],
    habilidades: ['Atendimento ao cliente', 'Operação de caixa', 'Conferência de valores', 'Informática básica', 'Organização de documentos', 'Controle de troco'],
    competencias: ['Organização', 'Responsabilidade', 'Comunicação', 'Pontualidade'], idiomas: ['Português (nativo)'], adicionais: ['Início imediato']
  },
  original: {
    titulo: '', objetivo: 'trabalhar em qualquer área', resumo: 'Sou esforçada e honesta!!',
    experiencias: [{ cargo: 'caixa', empresa: 'Mercado do Zé', periodo: '2 anos', atividades: ['fazia caixa e ajudava em tudo'] }],
    formacao: [], cursos: ['informatica'], habilidades: [], competencias: [], idiomas: [], adicionais: []
  },
  problemas: ['Objetivo vago, sem o nome da vaga', 'Sem resumo profissional', 'Atividades sem detalhe', 'Faltam habilidades'],
  respostas: { escolaridade: { nivel: 'Ensino médio', situacao: 'Concluído' }, temExperiencia: 'sim', experiencias: [{ cargo: 'Operadora de caixa', empresa: 'Mercado do Zé', inicio: '2022', fim: '2024', atividades: 'caixa e reposição' }], habilidades: ['Caixa'], competencias: ['Organização', 'Responsabilidade'], cursos: [{ nome: 'Informática' }] }
};
http.createServer((req, res) => {
  if (req.url.startsWith('/__foto?')) { const q = new URL(req.url, 'http://x').searchParams; fotoModo = q.get('modo') || fotoModo; if (q.has('ms')) fotoMs = +q.get('ms'); res.writeHead(200); return res.end('ok'); }
  if (req.url === '/__fotos') { res.writeHead(200, { 'Content-Type': 'application/json' }); return res.end(JSON.stringify({ pedidos: fotoPedidos, modo: fotoModo })); }
  if (req.url === '/__last') { res.writeHead(200, { 'Content-Type': 'application/json' }); return res.end(JSON.stringify(last)); }
  const auth = req.headers.authorization || '';
  if (req.url === '/key') {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    return res.end(JSON.stringify({ data: /semcredito/.test(auth) ? { limit: 20, limit_remaining: 0.04, usage: 19.96 } : { limit: 50, limit_remaining: 42.5, usage: 7.5 } }));
  }
  if (/semcredito/.test(auth)) { req.resume(); res.writeHead(402); return res.end('{"error":{"message":"Insufficient credits"}}'); }
  let body = '';
  req.on('data', c => body += c);
  req.on('end', () => {
    const j = JSON.parse(body || '{}');
    if (Array.isArray(j.modalities) && j.modalities.includes('image')) {
      fotoPedidos++;
      const foto = { model: j.model, modalities: j.modalities, temImagem: JSON.stringify(j.messages || []).includes('data:image/'), auth };
      return setTimeout(() => {
        if (fotoModo === 'erro') { res.writeHead(500); return res.end('{"error":{"message":"mock: falha na foto"}}'); }
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ model: j.model, choices: [{ message: { content: 'ok', images: fotoModo === 'vazio' ? [] : [{ type: 'image_url', image_url: { url: FOTO_PNG } }] } }], usage: {}, _foto: foto }));
      }, fotoMs);
    }
    last = { ...j, auth };
    const sys = (j.messages || [])[0]?.content || '';
    const user = JSON.stringify((j.messages || [])[1]?.content || '');
    let out;
    if (/ENTRADA DIFERENTE/.test(sys) && /SEM CREDITO/.test(user)) { res.writeHead(402); return res.end('{"error":{"message":"Insufficient credits"}}'); }
    if (/ENTRADA DIFERENTE/.test(sys)) out = /RECEITA DE BOLO/.test(user) ? { erro: 'nao_e_curriculo' } : IMPORT;
    else { res.writeHead(500); return res.end('{"error":{"message":"mock: use o gerador local"}}'); }
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ model: 'mock/claude', choices: [{ message: { content: JSON.stringify(out) } }], usage: {} }));
  });
}).listen(4700, () => console.log('mock openrouter :4700'));
