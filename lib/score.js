'use strict';
/* Pontuação do currículo (0 a 100), por regras fixas: a mesma régua vale para o
   currículo que a pessoa enviou e para o que a Vaga Certa escreveu. Nada é sorteado.
   Quatro critérios: estrutura, conteúdo, palavras-chave das vagas (ATS) e clareza. */
const { VAGAS } = require('../public/js/vagas.js');

const sem = t => String(t || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
const words = t => String(t || '').trim().split(/\s+/).filter(Boolean).length;
const arr = v => (Array.isArray(v) ? v : []).filter(x => x && (typeof x !== 'string' || x.trim()));
const clamp = n => Math.max(0, Math.min(100, Math.round(n)));
const ratio = (n, alvo) => Math.min(1, n / alvo);

function pontuar(cv, vagaNomes, vagaIds) {
  cv = cv && typeof cv === 'object' ? cv : {};
  const exps = arr(cv.experiencias).filter(x => x.cargo || x.empresa);
  const forms = arr(cv.formacao).filter(f => f.curso);
  const hab = arr(cv.habilidades), comp = arr(cv.competencias), cursos = arr(cv.cursos), idi = arr(cv.idiomas);
  const acts = exps.flatMap(x => arr(x.atividades));

  // Estrutura: as seções que o recrutador e o sistema de triagem procuram.
  const secoes = [!!S(cv.titulo), !!S(cv.objetivo), !!S(cv.resumo), exps.length > 0 || forms.length > 0, forms.length > 0, hab.length > 0, comp.length > 0, idi.length > 0];
  const estrutura = clamp(secoes.filter(Boolean).length / secoes.length * 100);

  // Conteúdo: quanto cada seção diz.
  const resumoW = words(cv.resumo);
  const actsPorExp = exps.length ? exps.reduce((s, x) => s + Math.min(3, arr(x.atividades).length), 0) / (exps.length * 3) : (cursos.length || forms.length ? 0.6 : 0);
  const conteudo = clamp(
    ratio(resumoW, 40) * 30 + actsPorExp * 25 + ratio(hab.length, 6) * 20 + ratio(comp.length, 4) * 10 +
    (cursos.length ? 8 : 0) + (S(cv.objetivo) && words(cv.objetivo) >= 8 ? 7 : 0)
  );

  // Palavras-chave (ATS): o nome da vaga no título e no texto, e os termos que os anúncios pedem.
  const nomes = arr(vagaNomes).map(sem);
  const titulo = sem(cv.titulo), texto = sem([cv.objetivo, cv.resumo].join(' '));
  const tudo = sem([cv.titulo, cv.objetivo, cv.resumo, hab.join(' '), comp.join(' '), acts.join(' '), cursos.join(' ')].join(' '));
  const chaves = [...new Set(arr(vagaIds).map(id => (VAGAS.find(v => v.id === id) || {}).chaves || []).flat())];
  const achou = chaves.filter(k => tudo.includes(sem(k).split(' ')[0])).length;
  const keywords = nomes.length ? clamp(
    (nomes.some(n => titulo.includes(n.split(/[ (/]/)[0])) ? 40 : 0) +
    (nomes.some(n => texto.includes(n.split(/[ (/]/)[0])) ? 25 : 0) +
    (chaves.length ? ratio(achou, Math.min(5, chaves.length)) * 35 : (hab.length >= 4 ? 35 : hab.length * 8))
  ) : clamp(ratio(hab.length, 6) * 100);

  // Clareza: frases curtas, sem "eu", sem gritos nem informalidade.
  const frases = [cv.resumo, cv.objetivo, ...acts].filter(Boolean).map(String);
  let clareza = 100;
  if (!frases.length) clareza = 20;
  frases.forEach((f, i) => {
    if (words(f) > (i === 0 && f === String(cv.resumo) ? 95 : 40)) clareza -= 12;
    if (/\b(eu|meu|minha)\b/i.test(f)) clareza -= 8;
    if (/!!|\?\?|\b[A-ZÁÉÍÓÚÃÕÇ]{6,}\b.*\b[A-ZÁÉÍÓÚÃÕÇ]{6,}\b/.test(f)) clareza -= 8;
    if (/\b(vc|pq|tb|tbm|blz|ajudava em tudo|qualquer (área|coisa))\b/i.test(f)) clareza -= 10;
  });
  if (acts.length && acts.filter(x => words(x) < 3).length > acts.length / 2) clareza -= 15;
  clareza = clamp(clareza);

  const total = clamp(estrutura * 0.25 + conteudo * 0.3 + keywords * 0.25 + clareza * 0.2);
  return { total: Math.min(98, total), criterios: { estrutura, conteudo, keywords, clareza } };
}
function S(v) { return typeof v === 'string' ? v.trim() : ''; }

module.exports = { pontuar };
