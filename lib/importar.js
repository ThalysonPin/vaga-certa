'use strict';
/* Lê o currículo que a pessoa enviou: PDF e Word (.docx) viram texto aqui mesmo;
   foto e PDF escaneado (sem texto dentro) vão inteiros para a IA ler. */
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

// PDF escaneado custa mais para ler (cada página vira imagem na IA): limite de páginas.
const ESCANEADO_MAX = 10;
// Aplicativos de escanear escrevem só a própria marca no PDF: isso não conta como texto do currículo.
const MARCA_SCANNER = /(digitalizad[oa]|escanead[oa]|scanned)\s+(com|por|pelo|with|by)\s+(o\s+)?(\w*\s?scan\w*)/gi;

async function pdfTexto(buf) {
  const { getDocumentProxy, extractText } = await import('unpdf');
  const pdf = await getDocumentProxy(new Uint8Array(buf));
  const { text } = await extractText(pdf, { mergePages: true });
  return { texto: String(text || ''), paginas: pdf.numPages };
}

const limpar = t => String(t || '').replace(/\r/g, '').replace(/[ \t]+/g, ' ').replace(/\n{3,}/g, '\n\n').trim().slice(0, 15000);

/* Devolve { texto }, { imagem } ou { pdf } (data URL), ou { erro } com uma frase para a pessoa. */
async function extrair(arquivo) {
  const a = lerDataUrl(arquivo);
  if (!a) return { erro: 'Envie o currículo em PDF, Word (.docx) ou foto.' };
  if (a.tipo === 'imagem') return { imagem: a.dataUrl, tipo: 'imagem' };
  let texto = '', paginas = 0;
  try {
    if (a.tipo === 'pdf') ({ texto, paginas } = await pdfTexto(a.buf));
    else if (a.tipo === 'docx') texto = docxTexto(a.buf);
    else texto = a.buf.toString('utf8');
  } catch (e) {
    if (e && e.name === 'PasswordException') return { erro: 'Esse PDF tem senha. Envie uma cópia sem senha ou mande uma foto do currículo.' };
    return { erro: 'Não conseguimos abrir esse arquivo. Tente outro PDF ou mande uma foto do currículo.' };
  }
  texto = limpar(texto);
  if (texto.replace(MARCA_SCANNER, '').replace(/\s/g, '').length < 60) {
    if (a.tipo !== 'pdf') return { erro: 'O arquivo está quase vazio. Confira se é o seu currículo.' };
    if (paginas > ESCANEADO_MAX) return { erro: `Esse PDF tem ${paginas} páginas escaneadas. Envie só as páginas do currículo ou uma foto dele.` };
    return { pdf: a.dataUrl, tipo: 'pdf_escaneado' };
  }
  return { texto, tipo: a.tipo };
}

module.exports = { extrair, docxTexto, TIPOS };
