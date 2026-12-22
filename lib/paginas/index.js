/* Páginas de busca (SEO e IAs): 3 comparativas e 7 por cargo.
   O texto fica em comparativas.js e cargos.js. O preço vem sempre da oferta do painel, então
   mudar o preço lá muda o botão, os textos, o título e os dados estruturados daqui. */
const SITE = 'https://vagacerta.tedsptech.com';
// Troque quando revisar os textos ou os preços dos concorrentes (aparece nas comparativas e no sitemap).
const ATUALIZADA = '2026-12-22';

const br = v => Number(v).toFixed(2).replace('.', ',').replace(/\B(?=(\d{3})+(?!\d))/g, '.');
const brl = v => `R$\u00a0${br(v)}`;
const dataBR = d => d.split('-').reverse().join('/');
const esc = t => String(t).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const texto = t => String(t).replace(/<[^>]+>/g, '').replace(/\u00a0/g, ' ').replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim();

const LISTA = [...require('./comparativas'), ...require('./cargos')];
const MAPA = new Map(LISTA.map(p => [p.url, p]));
const COMPARATIVAS = LISTA.filter(p => !p.cargo), CARGOS = LISTA.filter(p => p.cargo);

const cta = c => `<div class="pg-cta"><a class="vc-btn vc-btn--lg" href="/quiz">Gerar o meu por ${c.preco}, pagamento único no Pix</a>
  <p>2 currículos em PDF, carta de apresentação e match com as vagas. Sem assinatura.</p></div>`;

/* Tabela que vira cartões no celular: cada célula leva o nome da coluna. */
function tabela(legenda, colunas, linhas) {
  return `<table class="pg-tab"><caption>${legenda}</caption><thead><tr>${colunas.map(c => `<th scope="col">${c}</th>`).join('')}</tr></thead><tbody>${
    linhas.map(l => `<tr${l.nosso ? ' class="nosso"' : ''}><th scope="row">${l.c[0]}</th>${l.c.slice(1).map((x, i) => `<td data-c="${esc(texto(colunas[i + 1]))}"><span>${x}</span></td>`).join('')}</tr>`).join('')}</tbody></table>`;
}

const ul = itens => `<ul>${itens.map(i => `<li>${i}</li>`).join('')}</ul>`;
const tags = itens => `<ul class="pg-tags">${itens.map(i => `<li>${i}</li>`).join('')}</ul>`;

/* Currículo de exemplo. Pessoa, empresas e telefone são inventados, e a página diz isso. */
function exemplo(e) {
  return `<div class="pg-ex"><p class="pg-ex__selo">Exemplo fictício: pessoa e empresas inventadas</p>
  <p class="pg-ex__nome">${e.nome}</p><p class="pg-ex__cargo">${e.cargo}</p><p class="pg-ex__ct">${e.cidade} · (67) 90000-0000 · nome@exemplo.com</p>
  <h3>Objetivo</h3><p>${e.objetivo}</p>
  <h3>Resumo</h3><p>${e.resumo}</p>
  ${e.exp.map((x, i) => `${i ? '' : `<h3>${e.tituloExp || 'Experiência'}</h3>`}<p class="pg-ex__job"><b>${x.cargo}</b>, ${x.onde} <span>${x.quando}</span></p>${ul(x.itens)}`).join('')}
  <h3>Formação e cursos</h3>${ul(e.formacao)}
  <h3>Habilidades</h3><p>${e.habilidades}</p></div>`;
}

const link = u => { const p = MAPA.get(u); return `<a href="${u}">${p.link}</a>`; };

function relacionadas(p) {
  if (!p.cargo) return `<h2>Veja também</h2>${ul(COMPARATIVAS.filter(x => x !== p).map(x => link(x.url)))}
    <h3>Currículo por cargo</h3>${ul(CARGOS.map(x => link(x.url)))}`;
  return `<h2>Próximo passo</h2><p>Quer comparar preços antes? Veja a página ${link('/melhor-site-curriculo-ia-sem-assinatura')}. Já decidiu? <a href="/quiz">Comece o seu currículo pelo quiz</a>.</p>
    <h3>Outros cargos</h3>${ul(p.vizinhos.map(link))}`;
}

function dados(p, c, faq, base, of) {
  const u = base + p.url, trilha = [['Início', `${base}/`], [p.link, u]];
  return { '@context': 'https://schema.org', '@graph': [
    { '@type': 'WebPage', '@id': `${u}#pagina`, url: u, name: texto(p.titulo(c)), description: texto(p.desc(c)), inLanguage: 'pt-BR', dateModified: ATUALIZADA, isPartOf: { '@id': `${base}/#site` }, publisher: { '@id': `${base}/#org` } },
    { '@type': 'Organization', '@id': `${base}/#org`, name: 'Vaga Certa', url: `${base}/`, logo: `${base}/img/logo.svg` },
    { '@type': 'BreadcrumbList', itemListElement: trilha.map(([name, item], i) => ({ '@type': 'ListItem', position: i + 1, name, item })) },
    { '@type': 'Product', name: 'Currículo com IA do Vaga Certa', description: '2 currículos em PDF (simples e com foto), carta de apresentação e match com as vagas escolhidas. Pagamento único no Pix, sem assinatura.',
      image: `${base}/img/og.jpg`, brand: { '@type': 'Brand', name: 'Vaga Certa' },
      offers: { '@type': 'Offer', url: u, price: Number(of.por).toFixed(2), priceCurrency: 'BRL', availability: 'https://schema.org/InStock', seller: { '@id': `${base}/#org` } } },
    { '@type': 'FAQPage', mainEntity: faq.map(([q, a]) => ({ '@type': 'Question', name: texto(q), acceptedAnswer: { '@type': 'Answer', text: texto(a) } })) }
  ] };
}

function html(url, of, base = SITE) {
  const p = MAPA.get(url);
  if (!p) return null;
  const c = { n: Number(of.por), preco: brl(of.por), brl, tabela, ul, tags, exemplo, link, cta: null, data: dataBR(ATUALIZADA) };
  c.cta = cta(c);
  const t = esc(texto(p.titulo(c))), d = esc(texto(p.desc(c))), faq = p.faq(c), u = base + p.url;
  return `<!doctype html>
<html lang="pt-BR">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${t}</title>
<meta name="description" content="${d}">
<meta name="theme-color" content="#FFFFFF">
<link rel="canonical" href="${u}">
<meta property="og:type" content="article">
<meta property="og:site_name" content="Vaga Certa">
<meta property="og:locale" content="pt_BR">
<meta property="og:url" content="${u}">
<meta property="og:title" content="${t}">
<meta property="og:description" content="${d}">
<meta property="og:image" content="${base}/img/og.jpg?v=1">
<link rel="icon" href="/img/logo.svg" type="image/svg+xml">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link rel="preload" as="style" href="https://fonts.googleapis.com/css2?family=Geist:wght@400;500;600&family=Outfit:wght@400;500;600&display=swap" onload="this.onload=null;this.rel='stylesheet'">
<noscript><link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Geist:wght@400;500;600&family=Outfit:wght@400;500;600&display=swap"></noscript>
<link rel="stylesheet" href="/css/scrollcraft.css?v=20261218">
<link rel="stylesheet" href="/css/brand.css?v=20261218">
<link rel="stylesheet" href="/css/paginas.css?v=20261222">
<script type="application/ld+json">${JSON.stringify(dados(p, c, faq, base, of)).replace(/</g, '\\u003c')}</script>
</head>
<body>
<header class="pg-top"><div class="pg-top__in">
  <a class="vc-mark" href="/" aria-label="Vaga Certa, início"><img src="/img/logo.svg" alt="" width="30" height="30"><span>Vaga <b>Certa</b></span></a>
  <a class="pg-top__cta" href="/quiz">Começar</a>
</div></header>
<main class="pg">
  <nav class="pg-trilha" aria-label="Você está em"><a href="/">Início</a> › <span>${p.link}</span></nav>
  <h1>${p.h1}</h1>
  ${p.cargo ? '' : `<p class="pg-aviso">Esta página é do Vaga Certa, então compare com isso em mente. Preços conferidos nos sites em ${c.data}.</p>`}
  <p class="pg-resp">${p.resposta(c)}</p>
  ${c.cta}
  ${p.corpo(c)}
  <h2>Perguntas frequentes</h2>
  <div class="pg-faq">${faq.map(([q, a]) => `<h3>${q}</h3><p>${a}</p>`).join('\n')}</div>
  ${c.cta}
  <section class="pg-rel">${relacionadas(p)}</section>
</main>
<footer class="pg-foot"><div class="pg-foot__in">
  <span>THALYSON EMANUEL DE SOUZA PINTO LTDA · CNPJ 69.313.127/0001-67</span>
  <span><a href="/">Página inicial</a> · <a href="/reembolso">Garantia e reembolso</a> · <a href="/privacidade">Privacidade</a> · <a href="/privacidade#cookies">Cookies</a></span>
</div></footer>
<script src="/js/consent.js?v=20261222"></script>
</body>
</html>
`;
}

// Links para o rodapé da página inicial, que não usa a palavra "IA" no texto.
const linkRodape = p => `<a href="${p.url}">${p.rodape || p.link}</a>`;
const rodape = () => `<p class="foot__pg"><b>Compare:</b> ${COMPARATIVAS.map(linkRodape).join(' · ')}<br><b>Currículo por cargo:</b> ${CARGOS.map(linkRodape).join(' · ')}</p>`;

module.exports = { html, rodape, tem: u => MAPA.has(u), urls: LISTA.map(p => p.url), ATUALIZADA };
