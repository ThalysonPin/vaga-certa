'use strict';
/* Lê o currículo que a pessoa enviou: PDF e Word (.docx) viram texto aqui mesmo;
   foto vai como imagem para a IA ler. */
const zlib = require('node:zlib');

const TIPOS = {
  'application/pdf': 'pdf',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document': 'docx',
  'text/plain': 'txt',
  'image/jpeg': 'imagem', 'image/png': 'imagem', 'image/webp': 'imagem'
};

/* "data:<tipo>;base64,<dados>" → { tipo, buf } */
function lerDataUrl(s) {
  const m = /^data:([\w/.+-]+);base64,([A-Za-z0-9+/=]+)$/.exec(String(s || ''));
  if (!m || !TIPOS[m[1]]) return null;
  return { mime: m[1], tipo: TIPOS[m[1]], buf: Buffer.from(m[2], 'base64'), dataUrl: s };
}

/* .docx é um zip: acha word/document.xml no diretório central e descompacta. */
function docxTexto(buf) {
  let eocd = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 66000); i--) if (buf.readUInt32LE(i) === 0x06054b50) { eocd = i; break; }
  if (eocd < 0) throw new Error('docx inválido');
  const n = buf.readUInt16LE(eocd + 10);
  let p = buf.readUInt32LE(eocd + 16);
  for (let k = 0; k < n; k++) {
    if (buf.readUInt32LE(p) !== 0x02014b50) break;
    const metodo = buf.readUInt16LE(p + 10), tam = buf.readUInt32LE(p + 20);
    const nl = buf.readUInt16LE(p + 28), el = buf.readUInt16LE(p + 30), cl = buf.readUInt16LE(p + 32);
    const local = buf.readUInt32LE(p + 42);
    const nome = buf.slice(p + 46, p + 46 + nl).toString('utf8');
    if (nome === 'word/document.xml') {
      const ini = local + 30 + buf.readUInt16LE(local + 26) + buf.readUInt16LE(local + 28);
      const dados = buf.slice(ini, ini + tam);
      const xml = (metodo === 8 ? zlib.inflateRawSync(dados) : dados).toString('utf8');
      return xml
        .replace(/<w:tab\/>/g, ' ')
        .replace(/<\/w:p>|<w:br\/>/g, '\n')
        .replace(/<[^>]+>/g, '')
        .replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'");
    }
    p += 46 + nl + el + cl;
  }
  throw new Error('docx sem texto');
}

async function pdfTexto(buf) {
  const { getDocumentProxy, extractText } = await import('unpdf');
  const pdf = await getDocumentProxy(new Uint8Array(buf));
  const { text } = await extractText(pdf, { mergePages: true });
  return String(text || '');
}

const limpar = t => String(t || '').replace(/\r/g, '').replace(/[ \t]+/g, ' ').replace(/\n{3,}/g, '\n\n').trim().slice(0, 15000);

/* Devolve { texto } ou { imagem } (data URL), ou { erro } com uma frase para a pessoa. */
async function extrair(arquivo) {
  const a = lerDataUrl(arquivo);
  if (!a) return { erro: 'Envie o currículo em PDF, Word (.docx) ou foto.' };
  if (a.tipo === 'imagem') return { imagem: a.dataUrl, tipo: 'imagem' };
  let texto = '';
  try {
    if (a.tipo === 'pdf') texto = await pdfTexto(a.buf);
    else if (a.tipo === 'docx') texto = docxTexto(a.buf);
    else texto = a.buf.toString('utf8');
  } catch (_) {
    return { erro: 'Não conseguimos abrir esse arquivo. Tente outro PDF ou mande uma foto do currículo.' };
  }
  texto = limpar(texto);
  if (texto.replace(/\s/g, '').length < 60) {
    return { erro: a.tipo === 'pdf' ? 'Esse PDF parece ser uma imagem escaneada. Tire uma foto do currículo e envie a foto.' : 'O arquivo está quase vazio. Confira se é o seu currículo.' };
  }
  return { texto, tipo: a.tipo };
}

module.exports = { extrair, docxTexto, TIPOS };
