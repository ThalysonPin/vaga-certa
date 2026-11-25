'use strict';
/* PDF real (texto selecionável, lido por sistemas de RH) gerado no servidor.
   Funciona igual em iPhone, Android e computador: é um arquivo baixado, não uma impressão. */
const path = require('node:path');
const PdfPrinter = require('pdfmake');

const F = p => path.join(__dirname, '..', 'node_modules', '@fontsource', p);
const printer = new PdfPrinter({
  Geist: {
    normal: F('geist-sans/files/geist-sans-latin-400-normal.woff'),
    bold: F('geist-sans/files/geist-sans-latin-600-normal.woff'),
    italics: F('geist-sans/files/geist-sans-latin-400-normal.woff'),
    bolditalics: F('geist-sans/files/geist-sans-latin-600-normal.woff')
  },
  Outfit: {
    normal: F('outfit/files/outfit-latin-500-normal.woff'),
    bold: F('outfit/files/outfit-latin-600-normal.woff'),
    italics: F('outfit/files/outfit-latin-500-normal.woff'),
    bolditalics: F('outfit/files/outfit-latin-600-normal.woff')
  }
});

const C = { ink: '#14213D', soft: '#4A5873', blue: '#1F4FD8', navy: '#0E2A66', line: '#E2E8F2', sideInk: '#E9EFFC', sideHead: '#9DB5F2' };
const A4W = 595.28, A4H = 841.89;
const list = a => (Array.isArray(a) ? a : []).map(x => String(x || '').trim()).filter(Boolean);

function contacts(p) {
  const c = [p.whatsapp, p.email, p.cidade, p.linkedin].filter(Boolean);
  if (p.idade) c.push(`${p.idade} anos`);
  return c;
}

function experiences(cv, headColor) {
  const xs = (cv.experiencias || []).filter(x => x && (x.cargo || x.empresa));
  return xs.length ? xs.map(x => ({
    unbreakable: true, margin: [0, 0, 0, 8],
    stack: [
      { columns: [{ text: x.cargo || '', bold: true, fontSize: 10.2, color: headColor || C.ink }, { text: x.periodo || '', width: 'auto', fontSize: 8.8, color: C.soft, margin: [8, 1, 0, 0] }] },
      x.empresa ? { text: x.empresa, color: C.soft, margin: [0, 1, 0, 0] } : null,
      list(x.atividades).length ? { ul: list(x.atividades), markerColor: C.blue, margin: [0, 3, 0, 0] } : null
    ].filter(Boolean)
  })) : null;
}
function education(cv) {
  const xs = (cv.formacao || []).filter(f => f && f.curso);
  return xs.length ? xs.map(f => ({
    unbreakable: true, margin: [0, 0, 0, 6],
    stack: [
      { columns: [{ text: f.curso, bold: true, fontSize: 10.2 }, { text: f.periodo || '', width: 'auto', fontSize: 8.8, color: C.soft, margin: [8, 1, 0, 0] }] },
      f.instituicao ? { text: f.instituicao, color: C.soft, margin: [0, 1, 0, 0] } : null
    ].filter(Boolean)
  })) : null;
}
const bullets = a => (list(a).length ? [{ ul: list(a), markerColor: C.blue }] : null);
const para = t => (t ? [{ text: t }] : null);
const joined = (a, sep) => (list(a).length ? [{ text: list(a).join(sep) }] : null);

/* ----------------------------------------------- versão simples, sem foto -- */
function simples(p, cv) {
  const W = A4W - 104;
  const sec = (title, body) => body ? [
    { text: title.toUpperCase(), fontSize: 7.8, bold: true, color: C.blue, characterSpacing: 1.3, margin: [0, 15, 0, 3] },
    { canvas: [{ type: 'line', x1: 0, y1: 0, x2: W, y2: 0, lineWidth: 0.6, lineColor: C.line }], margin: [0, 0, 0, 6] },
    ...body
  ] : [];
  return {
    pageSize: 'A4', pageMargins: [52, 50, 52, 50],
    background: () => ({ canvas: [{ type: 'rect', x: 0, y: 0, w: A4W, h: A4H, color: '#FFFFFF' }] }),
    defaultStyle: { font: 'Geist', fontSize: 9.6, lineHeight: 1.32, color: C.ink },
    content: [
      { text: p.nome || '', font: 'Outfit', bold: true, fontSize: 24, characterSpacing: -0.3, lineHeight: 1.05 },
      cv.titulo ? { text: cv.titulo, bold: true, color: C.blue, fontSize: 11, margin: [0, 3, 0, 0] } : null,
      { text: contacts(p).join('   ·   '), color: C.soft, margin: [0, 6, 0, 10] },
      { canvas: [{ type: 'line', x1: 0, y1: 0, x2: W, y2: 0, lineWidth: 1.6, lineColor: C.blue }] },
      ...sec('Objetivo', para(cv.objetivo)),
      ...sec('Resumo profissional', para(cv.resumo)),
      ...sec('Experiência', experiences(cv)),
      ...sec('Formação', education(cv)),
      ...sec('Cursos', bullets(cv.cursos)),
      ...sec('Habilidades', joined(cv.habilidades, '  ·  ')),
      ...sec('Competências', joined(cv.competencias, '  ·  ')),
      ...sec('Idiomas', joined(cv.idiomas, ', ')),
      ...sec('Informações adicionais', bullets(cv.adicionais))
    ].filter(Boolean)
  };
}

/* ------------------------------------------- versão personalizada, com foto -- */
function initials(n) {
  const parts = String(n || '').trim().split(/\s+/);
  return ((parts[0] || '')[0] || '').toUpperCase() + ((parts.length > 1 ? parts[parts.length - 1][0] : '') || '').toUpperCase();
}
function foto(p, cv) {
  const SIDE = 182;
  const sideSec = (title, items) => list(items).length ? [
    { text: title.toUpperCase(), fontSize: 7.6, bold: true, color: C.sideHead, characterSpacing: 1.3, margin: [0, 16, 0, 5] },
    ...list(items).map(t => ({ text: t, color: C.sideInk, fontSize: 9, margin: [0, 0, 0, 3] }))
  ] : [];
  const mainSec = (title, body) => body ? [
    { columns: [{ width: 15, canvas: [{ type: 'rect', x: 0, y: 4.2, w: 11, h: 2.4, r: 1.2, color: C.blue }] }, { text: title.toUpperCase(), fontSize: 7.8, bold: true, color: C.navy, characterSpacing: 1.3 }], margin: [0, 15, 0, 7] },
    ...body
  ] : [];
  const photo = p.foto && /^data:image\/(jpeg|png);base64,/.test(p.foto)
    ? { image: p.foto, width: 112, alignment: 'center', margin: [0, 0, 0, 4] }
    : { stack: [
        { canvas: [{ type: 'ellipse', x: 56, y: 56, r1: 56, r2: 56, color: C.blue }], alignment: 'center' },
        { text: initials(p.nome), font: 'Outfit', bold: true, fontSize: 34, color: '#FFFFFF', alignment: 'center', relativePosition: { x: 0, y: -76 } }
      ], margin: [0, 0, 0, 0] };
  return {
    pageSize: 'A4', pageMargins: [0, 44, 44, 44],
    background: () => ({ canvas: [{ type: 'rect', x: 0, y: 0, w: A4W, h: A4H, color: '#FFFFFF' }, { type: 'rect', x: 0, y: 0, w: SIDE, h: A4H, color: C.navy }] }),
    defaultStyle: { font: 'Geist', fontSize: 9.6, lineHeight: 1.32, color: C.ink },
    content: [{
      columns: [
        { width: SIDE, margin: [20, 0, 18, 0], stack: [
          photo,
          ...sideSec('Contato', contacts(p)),
          ...sideSec('Habilidades', cv.habilidades),
          ...sideSec('Competências', cv.competencias),
          ...sideSec('Idiomas', cv.idiomas)
        ] },
        { width: '*', margin: [30, 2, 0, 0], stack: [
          { text: p.nome || '', font: 'Outfit', bold: true, fontSize: 24, characterSpacing: -0.3, lineHeight: 1.05 },
          cv.titulo ? { text: cv.titulo, bold: true, color: C.blue, fontSize: 11, margin: [0, 3, 0, 0] } : null,
          { canvas: [{ type: 'line', x1: 0, y1: 0, x2: A4W - SIDE - 30 - 44, y2: 0, lineWidth: 0.6, lineColor: C.line }], margin: [0, 10, 0, 0] },
          ...mainSec('Sobre mim', para(cv.resumo)),
          ...mainSec('Objetivo', para(cv.objetivo)),
          ...mainSec('Experiência', experiences(cv, C.ink)),
          ...mainSec('Formação', education(cv)),
          ...mainSec('Cursos', bullets(cv.cursos)),
          ...mainSec('Informações adicionais', bullets(cv.adicionais))
        ].filter(Boolean) }
      ]
    }]
  };
}

function buildPdf(pessoal, curriculo, versao) {
  const def = versao === 'foto' ? foto(pessoal || {}, curriculo || {}) : simples(pessoal || {}, curriculo || {});
  def.info = { title: `Currículo · ${pessoal.nome || ''}`, author: pessoal.nome || '', creator: 'Vaga Certa' };
  return new Promise((resolve, reject) => {
    const doc = printer.createPdfKitDocument(def);
    const chunks = [];
    doc.on('data', c => chunks.push(c));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);
    doc.end();
  });
}

function fileName(nome, versao) {
  const slug = String(nome || 'curriculo').normalize('NFD').replace(/[̀-ͯ]/g, '')
    .replace(/[^A-Za-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60) || 'curriculo';
  return `Curriculo-${slug}-${versao === 'foto' ? 'com-foto' : 'simples'}.pdf`;
}

module.exports = { buildPdf, fileName };
