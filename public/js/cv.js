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
  function initials(nome) {
    var p = String(nome || '').trim().split(/\s+/);
    return ((p[0] || '')[0] || '').toUpperCase() + ((p.length > 1 ? p[p.length - 1][0] : '') || '').toUpperCase();
  }

  function section(title, body) {
    if (!body) return '';
    return '<section class="cv__sec"><h3 class="cv__h">' + esc(title) + '</h3>' + body + '</section>';
  }
  function experiencias(cv) {
    var xs = list(cv.experiencias);
    if (!xs.length) return '';
    return xs.map(function (x) {
      var head = '<div class="cv__item-head"><strong>' + esc(x.cargo) + '</strong>' +
        (x.periodo ? '<span class="cv__when">' + esc(x.periodo) + '</span>' : '') + '</div>' +
        (x.empresa ? '<div class="cv__org">' + esc(x.empresa) + '</div>' : '');
      var at = list(x.atividades);
      return '<div class="cv__item">' + head + (at.length ? '<ul class="cv__bul">' + at.map(function (a) { return '<li>' + esc(a) + '</li>'; }).join('') + '</ul>' : '') + '</div>';
    }).join('');
  }
  function formacao(cv) {
    var xs = list(cv.formacao);
    if (!xs.length) return '';
    return xs.map(function (f) {
      return '<div class="cv__item"><div class="cv__item-head"><strong>' + esc(f.curso) + '</strong>' +
        (f.periodo ? '<span class="cv__when">' + esc(f.periodo) + '</span>' : '') + '</div>' +
        (f.instituicao ? '<div class="cv__org">' + esc(f.instituicao) + '</div>' : '') + '</div>';
    }).join('');
  }
  function plainList(arr) {
    var xs = list(arr);
    return xs.length ? '<ul class="cv__bul">' + xs.map(function (a) { return '<li>' + esc(a) + '</li>'; }).join('') + '</ul>' : '';
  }
  function chips(arr) {
    var xs = list(arr);
    return xs.length ? '<ul class="cv__chips">' + xs.map(function (a) { return '<li>' + esc(a) + '</li>'; }).join('') + '</ul>' : '';
  }
  function contatos(p) {
    var c = [];
    if (p.whatsapp) c.push(esc(p.whatsapp));
    if (p.email) c.push(esc(p.email));
    if (p.cidade) c.push(esc(p.cidade));
    if (p.linkedin) c.push(esc(p.linkedin));
    return c;
  }

  function simples(d) {
    var p = d.pessoal || {}, cv = d.curriculo || {};
    var extra = [];
    if (p.idade) extra.push(esc(p.idade) + ' anos');
    return '<article class="cv cv--simples">' +
      '<header class="cv__top">' +
        '<h2 class="cv__name">' + esc(p.nome) + '</h2>' +
        (cv.titulo ? '<p class="cv__title">' + esc(cv.titulo) + '</p>' : '') +
        '<p class="cv__contact">' + contatos(p).concat(extra).join('<span aria-hidden="true"> · </span>') + '</p>' +
      '</header>' +
      section('Objetivo', cv.objetivo ? '<p>' + esc(cv.objetivo) + '</p>' : '') +
      section('Resumo profissional', cv.resumo ? '<p>' + esc(cv.resumo) + '</p>' : '') +
      section('Experiência', experiencias(cv)) +
      section('Formação', formacao(cv)) +
      section('Cursos', plainList(cv.cursos)) +
      section('Habilidades', '<p>' + list(cv.habilidades).map(esc).join(' · ') + '</p>') +
      section('Competências', list(cv.competencias).length ? '<p>' + list(cv.competencias).map(esc).join(' · ') + '</p>' : '') +
      section('Idiomas', list(cv.idiomas).length ? '<p>' + list(cv.idiomas).map(esc).join(', ') + '</p>' : '') +
      section('Informações adicionais', plainList(cv.adicionais)) +
    '</article>';
  }

  function foto(d) {
    var p = d.pessoal || {}, cv = d.curriculo || {};
    var photo = p.foto
      ? '<img class="cv__photo" src="' + esc(p.foto) + '" alt="Foto de ' + esc(p.nome) + '">'
      : '<div class="cv__photo cv__photo--ini" aria-hidden="true">' + esc(initials(p.nome)) + '</div>';
    var contact = contatos(p).map(function (c) { return '<li>' + c + '</li>'; }).join('');
    if (p.idade) contact += '<li>' + esc(p.idade) + ' anos</li>';
    return '<article class="cv cv--foto">' +
      '<aside class="cv__side">' + photo +
        '<section class="cv__sec"><h3 class="cv__h">Contato</h3><ul class="cv__plain">' + contact + '</ul></section>' +
        section('Habilidades', chips(cv.habilidades)) +
        section('Competências', chips(cv.competencias)) +
        section('Idiomas', list(cv.idiomas).length ? '<ul class="cv__plain">' + list(cv.idiomas).map(function (x) { return '<li>' + esc(x) + '</li>'; }).join('') + '</ul>' : '') +
      '</aside>' +
      '<div class="cv__main">' +
        '<header class="cv__top"><h2 class="cv__name">' + esc(p.nome) + '</h2>' +
        (cv.titulo ? '<p class="cv__title">' + esc(cv.titulo) + '</p>' : '') + '</header>' +
        section('Sobre mim', cv.resumo ? '<p>' + esc(cv.resumo) + '</p>' : '') +
        section('Objetivo', cv.objetivo ? '<p>' + esc(cv.objetivo) + '</p>' : '') +
        section('Experiência', experiencias(cv)) +
        section('Formação', formacao(cv)) +
        section('Cursos', plainList(cv.cursos)) +
        section('Informações adicionais', plainList(cv.adicionais)) +
      '</div>' +
    '</article>';
  }

  function render(d, version) { return version === 'foto' ? foto(d) : simples(d); }
  return { render: render, esc: esc };
});
