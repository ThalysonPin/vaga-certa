'use strict';
/* PDF real gerado no servidor, pensado para passar em sistemas de triagem (ATS):
   - uma coluna só, na ordem de leitura (nada de barra lateral ou colunas de texto);
   - títulos de seção padrão, sem espaçamento entre letras (senão o ATS lê "E X P E R I Ê N C I A");
   - datas na mesma linha da empresa, no fluxo do texto;
   - texto selecionável com fontes embutidas e metadados (título, autor, palavras-chave, idioma).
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

const C = { ink: '#14213D', soft: '#4A5873', blue: '#1F4FD8', navy: '#0E2A66', line: '#E2E8F2', bandInk: '#E9EFFC', bandHead: '#B9CBF7' };
const A4W = 595.28, A4H = 841.89;

/* Texto limpo para o ATS: sem emoji/símbolos fora do latim, separadores simples. */
function T(s) {
  return String(s == null ? '' : s)
    .normalize('NFC')
    .replace(/\s+/g, ' ')
    .replace(/\s*[·•▪●◦|]\s*/g, ' - ')
    .replace(/[^\p{Script=Latin}\p{N}\p{P}\p{Zs}$+=<>^`~°ºª]/gu, '')
    .replace(/\s{2,}/g, ' ')
    .replace(/^[\s-]+|[\s-]+$/g, '');
}
const list = a => (Array.isArray(a) ? a : []).map(T).filter(Boolean);

function contacts(p) {
  const c = [p.whatsapp, p.email, p.cidade, p.linkedin].map(T).filter(Boolean);
  if (p.idade) c.push(`${T(p.idade)} anos`);
  return c;
}
/* Linha de contato: telefone, e-mail e LinkedIn não quebram no hífen (link partido não abre). */
const contactLine = p => contacts(p).flatMap((t, i, xs) => {
  const x = t + (i < xs.length - 1 ? ' |' : '');
  return [t.length <= 60 ? { text: x, noWrap: true } : x, ' '];
}).slice(0, -1);
/* "Empresa | período": na mesma linha, no fluxo do texto. */
const subline = (...xs) => xs.map(T).filter(Boolean).join(' | ');

function experiences(cv) {
  const xs = (cv.experiencias || []).filter(x => x && (x.cargo || x.empresa));
  return xs.length ? xs.map(x => ({
    unbreakable: true, margin: [0, 0, 0, 8],
    stack: [
      { text: T(x.cargo || x.empresa), bold: true, fontSize: 10.2 },
      subline(x.cargo ? x.empresa : '', x.periodo) ? { text: subline(x.cargo ? x.empresa : '', x.periodo), color: C.soft, margin: [0, 1, 0, 0] } : null,
      list(x.atividades).length ? { ul: list(x.atividades), markerColor: C.blue, margin: [0, 3, 0, 0] } : null
    ].filter(Boolean)
  })) : null;
}
function education(cv) {
  const xs = (cv.formacao || []).filter(f => f && f.curso);
  return xs.length ? xs.map(f => ({
    unbreakable: true, margin: [0, 0, 0, 6],
    stack: [
      { text: T(f.curso), bold: true, fontSize: 10.2 },
      subline(f.instituicao, f.periodo) ? { text: subline(f.instituicao, f.periodo), color: C.soft, margin: [0, 1, 0, 0] } : null
    ].filter(Boolean)
  })) : null;
}
const bullets = a => (list(a).length ? [{ ul: list(a), markerColor: C.blue }] : null);
const para = t => (T(t) ? [{ text: T(t) }] : null);
const joined = a => (list(a).length ? [{ text: list(a).join(', ') }] : null);

/* Seções na ordem que o ATS espera, com nomes padrão. */
function sections(cv, sec) {
  return [
    ...sec('Resumo profissional', para(cv.resumo)),
    ...sec('Objetivo', para(cv.objetivo)),
    ...sec('Experiência profissional', experiences(cv)),
    ...sec('Formação acadêmica', education(cv)),
    ...sec('Cursos', bullets(cv.cursos)),
    ...sec('Habilidades', joined(cv.habilidades)),
    ...sec('Competências', joined(cv.competencias)),
    ...sec('Idiomas', joined(cv.idiomas)),
    ...sec('Informações adicionais', bullets(cv.adicionais))
  ];
}
/* Densidade: 0 = normal; 1 = compacta (usada quando sobram poucas linhas para a 2ª página). */
let D = 0;
const gap = () => (D ? 10 : 15);
const base = () => ({ pageSize: 'A4', defaultStyle: { font: 'Geist', fontSize: D ? 9.2 : 9.6, lineHeight: D ? 1.24 : 1.32, color: C.ink } });

/* ----------------------------------------------- versão simples, sem foto -- */
function simples(p, cv) {
  const W = A4W - 104;
  const sec = (title, body) => body ? [
    { text: title.toUpperCase(), fontSize: 8.6, bold: true, color: C.blue, margin: [0, gap(), 0, 3] },
    { canvas: [{ type: 'line', x1: 0, y1: 0, x2: W, y2: 0, lineWidth: 0.6, lineColor: C.line }], margin: [0, 0, 0, 6] },
    ...body
  ] : [];
  return {
    ...base(), pageMargins: D ? [52, 40, 52, 36] : [52, 50, 52, 50],
    background: () => ({ canvas: [{ type: 'rect', x: 0, y: 0, w: A4W, h: A4H, color: '#FFFFFF' }] }),
    content: [
      { text: T(p.nome), font: 'Outfit', bold: true, fontSize: 24, lineHeight: 1.05 },
      T(cv.titulo) ? { text: T(cv.titulo), bold: true, color: C.blue, fontSize: 11, margin: [0, 3, 0, 0] } : null,
      { text: contactLine(p), color: C.soft, margin: [0, 6, 0, 10] },
      { canvas: [{ type: 'line', x1: 0, y1: 0, x2: W, y2: 0, lineWidth: 1.6, lineColor: C.blue }] },
      ...sections(cv, sec)
    ].filter(Boolean)
  };
}

/* ------------------------------------------- versão personalizada, com foto --
   Faixa azul no topo (foto + nome + contato) e corpo em uma coluna. */
function foto(p, cv) {
  const M = 44, PH = 92;
  const photo = p.foto && /^data:image\/(jpeg|png);base64,/.test(p.foto)
    ? { image: p.foto, width: PH, height: PH }
    : { canvas: [ // silhueta, sem texto (iniciais virariam a 1ª linha lida pelo ATS)
        { type: 'ellipse', x: PH / 2, y: PH / 2, r1: PH / 2, r2: PH / 2, color: C.blue },
        { type: 'ellipse', x: PH / 2, y: PH * 0.4, r1: PH * 0.17, r2: PH * 0.17, color: '#FFFFFF' },
        { type: 'rect', x: PH * 0.24, y: PH * 0.62, w: PH * 0.52, h: PH * 0.2, r: PH * 0.1, color: '#FFFFFF' }
      ] };
  const band = {
    // Uma célula só (duas células deixam uma emenda visível entre os fundos).
    table: { widths: ['*'], body: [[{ columnGap: 22, columns: [
      { width: PH, stack: [photo] },
      { width: '*', margin: [0, 10, 0, 0], stack: [
        { text: T(p.nome), font: 'Outfit', bold: true, fontSize: 24, lineHeight: 1.05, color: '#FFFFFF' },
        T(cv.titulo) ? { text: T(cv.titulo), bold: true, color: C.bandHead, fontSize: 11, margin: [0, 4, 0, 0] } : null,
        { text: contactLine(p), color: C.bandInk, fontSize: 9.2, margin: [0, 7, 0, 0] }
      ].filter(Boolean) }
    ] }]] },
    layout: {
      hLineWidth: () => 0, vLineWidth: () => 0, hLineColor: () => C.navy, vLineColor: () => C.navy, fillColor: () => C.navy,
      paddingLeft: () => M, paddingRight: () => M,
      paddingTop: () => (D ? 26 : 34), paddingBottom: () => (D ? 22 : 28)
    },
    margin: [-M, -40, -M, 2]
  };
  const sec = (title, body) => body ? [
    { columns: [{ width: 15, canvas: [{ type: 'rect', x: 0, y: 4.6, w: 11, h: 2.4, r: 1.2, color: C.blue }] }, { text: title.toUpperCase(), fontSize: 8.6, bold: true, color: C.navy }], margin: [0, gap(), 0, 6] },
    ...body
  ] : [];
  return {
    ...base(), pageMargins: [M, 40, M, D ? 34 : 44],
    background: () => ({ canvas: [{ type: 'rect', x: 0, y: 0, w: A4W, h: A4H, color: '#FFFFFF' }] }),
    content: [band, ...sections(cv, sec)]
  };
}

function render(def) {
  return new Promise((resolve, reject) => {
    const doc = printer.createPdfKitDocument(def);
    const chunks = [];
    doc.on('data', c => chunks.push(c));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);
    doc.end();
  });
}
const pages = buf => (buf.toString('latin1').match(/\/Type \/Page\b(?!s)/g) || []).length;

async function buildPdf(pessoal, curriculo, versao) {
  const p = pessoal || {}, cv = curriculo || {};
  const make = dens => {
    D = dens;
    const def = versao === 'foto' ? foto(p, cv) : simples(p, cv);
    D = 0;
    def.language = 'pt-BR';
    def.info = {
      title: `Currículo - ${T(p.nome)}${T(cv.titulo) ? ' - ' + T(cv.titulo) : ''}`,
      author: T(p.nome), subject: T(cv.titulo) || 'Currículo',
      keywords: [T(cv.titulo), ...list(cv.habilidades)].filter(Boolean).join(', '),
      creator: 'Vaga Certa'
    };
    return render(def);
  };
  const normal = await make(0);
  if (pages(normal) !== 2) return normal;
  // Poucas linhas na 2ª página: tenta caber em uma, mais compacto.
  const compacta = await make(1);
  return pages(compacta) === 1 ? compacta : normal;
}

/* ------------------------------------------------- carta de apresentação -- */
const MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
function hoje(cidade) {
  const d = new Date(Date.now() - 4 * 3600e3); // horário de Mato Grosso do Sul
  const lugar = T(String(cidade || '').split(/[,-]/)[0]);
  return `${lugar ? lugar + ', ' : ''}${d.getUTCDate()} de ${MESES[d.getUTCMonth()]} de ${d.getUTCFullYear()}`;
}
function buildCarta(pessoal, curriculo, carta) {
  const p = pessoal || {}, cv = curriculo || {};
  const W = A4W - 120;
  const ps = list(carta && carta.paragrafos);
  const def = {
    ...base(), pageMargins: [60, 58, 60, 58],
    defaultStyle: { font: 'Geist', fontSize: 10.4, lineHeight: 1.45, color: C.ink },
    background: () => ({ canvas: [{ type: 'rect', x: 0, y: 0, w: A4W, h: A4H, color: '#FFFFFF' }] }),
    content: [
      { text: T(p.nome), font: 'Outfit', bold: true, fontSize: 22, lineHeight: 1.05 },
      T(cv.titulo) ? { text: T(cv.titulo), bold: true, color: C.blue, fontSize: 11, margin: [0, 3, 0, 0] } : null,
      { text: contactLine(p), color: C.soft, fontSize: 9.6, margin: [0, 6, 0, 10] },
      { canvas: [{ type: 'line', x1: 0, y1: 0, x2: W, y2: 0, lineWidth: 1.6, lineColor: C.blue }] },
      { text: hoje(p.cidade), color: C.soft, margin: [0, 22, 0, 18] },
      { text: 'Prezado(a) recrutador(a),', margin: [0, 0, 0, 12] },
      ...ps.map(t => ({ text: t, alignment: 'justify', margin: [0, 0, 0, 11] })),
      { text: 'Atenciosamente,', margin: [0, 10, 0, 4] },
      { text: T(p.nome), bold: true },
      { text: [p.whatsapp, p.email].map(T).filter(Boolean).join(' | '), color: C.soft, fontSize: 9.6, margin: [0, 2, 0, 0] }
    ].filter(Boolean)
  };
  def.language = 'pt-BR';
  def.info = { title: `Carta de apresentação - ${T(p.nome)}`, author: T(p.nome), subject: T(cv.titulo) || 'Carta de apresentação', creator: 'Vaga Certa' };
  return render(def);
}

function fileName(nome, versao) {
  const slug = String(nome || 'curriculo').normalize('NFD').replace(/[̀-ͯ]/g, '')
    .replace(/[^A-Za-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60) || 'curriculo';
  if (versao === 'carta') return `Carta-de-apresentacao-${slug}.pdf`;
  if (versao === 'ebook') return `${slug}.pdf`;
  return `Curriculo-${slug}-${versao === 'foto-ia' ? 'foto-profissional' : versao === 'foto' ? 'com-foto' : 'simples'}.pdf`;
}

module.exports = { buildPdf, buildCarta, fileName, T };
