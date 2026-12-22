'use strict';
/* Link do LinkedIn como sai no currículo e no painel: "linkedin.com/in/nome", sem https, www,
   UTM nem outro código de rastreio (o app do LinkedIn cola tudo isso ao compartilhar o perfil). */
const LINK = /(?<![\w.@-])(?:https?:\/\/)?(?:[a-z0-9-]+\.)*linkedin\.com(?=[/?#\s]|$)(?:[/?#][^\s"'<>|]*)?/i;
const CURTO = /(?<![\w.@-])(?:https?:\/\/)?(?:www\.)?lnkd\.in\/[\w-]+(?:[/?#][^\s"'<>|]*)?/i;

const semRastreio = s => s.replace(/([?&])(?:(?:utm_\w+|trk\w*|fbclid|gclid|igshi?d?)=[^&\s#]*&?)+/gi, (m, sinal) => m.endsWith('&') ? sinal : '');

function doLink(url) {
  const curto = url.match(/lnkd\.in\/[\w-]+/i);
  if (curto) return curto[0].replace(/^lnkd\.in/i, 'lnkd.in');
  const resto = url.replace(/^.*?linkedin\.com/i, '');
  const perfil = resto.match(/^[^?#]*?\/(in|company|school)\/([^/?#]+)/i);
  if (perfil) return `linkedin.com/${perfil[1].toLowerCase()}/${perfil[2]}`;
  const id = /^\/profile\/view/i.test(resto) && resto.match(/[?&](id=[\w-]+)/i); // endereço antigo: o perfil está no id
  return 'linkedin.com' + resto.replace(/[?#].*$/, '').replace(/\/+$/, '') + (id ? `?${id[1]}` : '');
}
/* O campo do LinkedIn. O que não for link do LinkedIn fica como a pessoa escreveu, só sem rastreio. */
function limpo(s) {
  const v = String(s == null ? '' : s).trim();
  const m = v.match(LINK) || v.match(CURTO);
  if (m) return doLink(m[0].replace(/[.,;:)]+$/, ''));
  const so = v.match(/^\/?in\/([^\s/?#]+)\/?(?:[?#]\S*)?$/i);
  return so ? `linkedin.com/in/${so[1]}` : semRastreio(v);
}
/* Endereço para abrir, ou '' se não der para confiar que é um perfil do LinkedIn. */
function abrir(s) {
  const v = limpo(s);
  return /^linkedin\.com\/[^\s"'<>]+$/.test(v) ? `https://www.${v}` : /^lnkd\.in\/[\w-]+$/.test(v) ? `https://${v}` : '';
}
/* Limpa os links no meio dos textos do currículo (por exemplo, um que veio do arquivo enviado). */
function nosTextos(x) {
  if (typeof x === 'string') {
    if (!/linkedin\.com|lnkd\.in|[?&]utm_/i.test(x)) return x;
    const troca = m => { const fim = (m.match(/[.,;:)]+$/) || [''])[0]; return doLink(m.slice(0, m.length - fim.length)) + fim; };
    return semRastreio(x.replace(new RegExp(LINK.source, 'gi'), troca).replace(new RegExp(CURTO.source, 'gi'), troca));
  }
  if (Array.isArray(x)) return x.map(nosTextos);
  if (x && typeof x === 'object') return Object.fromEntries(Object.entries(x).map(([k, v]) => [k, nosTextos(v)]));
  return x;
}
module.exports = { limpo, abrir, nosTextos };
