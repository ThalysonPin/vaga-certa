// PDFs de teste feitos na hora: com texto, escaneado (só imagem), com a marca do aplicativo e com senha.
import zlib from 'node:zlib';
import PdfPrinter from 'pdfmake';

export const TEXTO = 'Joana Pereira Lima, operadora de caixa no Mercado do Zé por dois anos, ensino médio completo, atendimento ao cliente.';

function png(w, h) {
  const tab = Array.from({ length: 256 }, (_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1; return n >>> 0; });
  const crc = b => { let x = -1; for (const v of b) x = tab[(x ^ v) & 255] ^ (x >>> 8); return (x ^ -1) >>> 0; };
  const parte = (tipo, d) => { const l = Buffer.alloc(4), c = Buffer.alloc(4), td = Buffer.concat([Buffer.from(tipo), d]); l.writeUInt32BE(d.length); c.writeUInt32BE(crc(td)); return Buffer.concat([l, td, c]); };
  const ih = Buffer.alloc(13); ih.writeUInt32BE(w, 0); ih.writeUInt32BE(h, 4); ih[8] = 8; ih[9] = 2;
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 13, 10, 26, 10]), parte('IHDR', ih), parte('IDAT', zlib.deflateSync(Buffer.alloc((w * 3 + 1) * h, 200))), parte('IEND', Buffer.alloc(0))]);
}
const FOLHA = 'data:image/png;base64,' + png(40, 56).toString('base64');

function pdf(content, extra = {}) {
  const doc = new PdfPrinter({ Helvetica: { normal: 'Helvetica' } }).createPdfKitDocument({ defaultStyle: { font: 'Helvetica' }, content, ...extra });
  return new Promise((ok, nao) => { const b = []; doc.on('data', d => b.push(d)); doc.on('end', () => ok(Buffer.concat(b))); doc.on('error', nao); doc.end(); });
}
export const comTexto = (extra) => pdf([TEXTO], extra);
export const comSenha = () => comTexto({ userPassword: '1234' });
export const escaneado = (paginas = 1, marca = '') => pdf(Array.from({ length: paginas }, (_, i) => [{ image: FOLHA, width: 400, ...(i ? { pageBreak: 'before' } : {}) }, marca]).flat().filter(Boolean));
export const dataUrl = buf => 'data:application/pdf;base64,' + buf.toString('base64');
