/* Renderiza o currículo nas duas versões. Usado na prévia (navegador) e no download (Node). */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.VC_CV = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }
  function list(arr) { return Array.isArray(arr) ? arr.filter(function (x) { return x && String(x).trim(); }) : []; }

  function section(title, body) {
    if (!body) return '';
    return '<section class="cv__sec"><h3 class="cv__h">' + esc(title) + '</h3>' + body + '</section>';
  }
  function sub() {
    var xs = [].slice.call(arguments).filter(function (x) { return x && String(x).trim(); });
    return xs.length ? '<div class="cv__org">' + xs.map(esc).join(' | ') + '</div>' : '';
  }
  function experiencias(cv) {
    var xs = list(cv.experiencias);
    if (!xs.length) return '';
    return xs.map(function (x) {
      var head = '<div class="cv__item-head"><strong>' + esc(x.cargo || x.empresa) + '</strong></div>' + sub(x.cargo ? x.empresa : '', x.periodo);
      var at = list(x.atividades);
      return '<div class="cv__item">' + head + (at.length ? '<ul class="cv__bul">' + at.map(function (a) { return '<li>' + esc(a) + '</li>'; }).join('') + '</ul>' : '') + '</div>';
    }).join('');
  }
  function formacao(cv) {
    var xs = list(cv.formacao);
    if (!xs.length) return '';
    return xs.map(function (f) {
      return '<div class="cv__item"><div class="cv__item-head"><strong>' + esc(f.curso) + '</strong></div>' + sub(f.instituicao, f.periodo) + '</div>';
    }).join('');
  }
  function plainList(arr) {
    var xs = list(arr);
    return xs.length ? '<ul class="cv__bul">' + xs.map(function (a) { return '<li>' + esc(a) + '</li>'; }).join('') + '</ul>' : '';
  }
  function contatos(p) {
    var c = [];
    if (p.whatsapp) c.push(esc(p.whatsapp));
    if (p.email) c.push(esc(p.email));
    if (p.cidade) c.push(esc(p.cidade));
    if (p.linkedin) c.push(esc(p.linkedin));
    return c;
  }

  function corpo(cv) {
    var txt = function (a) { return list(a).length ? '<p>' + list(a).map(esc).join(', ') + '</p>' : ''; };
    return section('Resumo profissional', cv.resumo ? '<p>' + esc(cv.resumo) + '</p>' : '') +
      section('Objetivo', cv.objetivo ? '<p>' + esc(cv.objetivo) + '</p>' : '') +
      section('Experiência profissional', experiencias(cv)) +
      section('Formação acadêmica', formacao(cv)) +
      section('Cursos', plainList(cv.cursos)) +
      section('Habilidades', txt(cv.habilidades)) +
      section('Competências', txt(cv.competencias)) +
      section('Idiomas', txt(cv.idiomas)) +
      section('Informações adicionais', plainList(cv.adicionais));
  }
  function contatoLinha(p) {
    var c = contatos(p);
    if (p.idade) c.push(esc(p.idade) + ' anos');
    return '<p class="cv__contact">' + c.map(function (x) { return x.length <= 60 ? '<span>' + x + '</span>' : x; }).join(' | ') + '</p>';
  }

  /* Uma coluna, na mesma ordem do PDF (lido por sistemas de triagem/ATS). */
  function simples(d) {
    var p = d.pessoal || {}, cv = d.curriculo || {};
    return '<article class="cv cv--simples" data-clarity-mask="true">' +
      '<header class="cv__top">' +
        '<h2 class="cv__name">' + esc(p.nome) + '</h2>' +
        (cv.titulo ? '<p class="cv__title">' + esc(cv.titulo) + '</p>' : '') +
        contatoLinha(p) +
      '</header>' + corpo(cv) +
    '</article>';
  }

  function foto(d) {
    var p = d.pessoal || {}, cv = d.curriculo || {};
    var photo = p.foto
      ? '<img class="cv__photo" src="' + esc(p.foto) + '" alt="Foto de ' + esc(p.nome) + '">'
      : '<div class="cv__photo cv__photo--ini" aria-hidden="true"></div>';
    return '<article class="cv cv--foto" data-clarity-mask="true">' +
      '<header class="cv__band">' + photo +
        '<div><h2 class="cv__name">' + esc(p.nome) + '</h2>' +
        (cv.titulo ? '<p class="cv__title">' + esc(cv.titulo) + '</p>' : '') +
        contatoLinha(p) + '</div>' +
      '</header>' +
      '<div class="cv__main">' + corpo(cv) + '</div>' +
    '</article>';
  }

  // 'foto-ia' é o currículo bônus: mesmo modelo com foto, com a foto profissional feita por IA.
  function render(d, version) { return version === 'foto' || version === 'foto-ia' ? foto(d) : simples(d); }
  return { render: render, esc: esc };
});
