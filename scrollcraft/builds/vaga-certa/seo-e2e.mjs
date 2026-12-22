// robots.txt, sitemap.xml e pedidos HEAD (ferramentas de monitoramento e robôs de busca).
// Também: títulos, descrições, Schema.org, Search Console, compressão e cache.
// Uso: BASE=http://localhost:3002 node seo-e2e.mjs
import fs from 'node:fs';
const BASE = process.env.BASE || 'http://localhost:3002';
let falhas = 0; const ok = (c, m) => { if (!c) falhas++; console.log((c ? 'OK   ' : 'FALHA') + ' ' + m); };

// HEAD responde igual ao GET, sem corpo
for (const rota of ['/', '/quiz', '/privacidade', '/css/brand.css', '/img/logo.svg', '/robots.txt', '/sitemap.xml']) {
  const h = await fetch(BASE + rota, { method: 'HEAD' });
  const g = await fetch(BASE + rota);
  const corpo = await h.text();
  ok(h.status === 200 && h.headers.get('content-type') === g.headers.get('content-type') && corpo === '', `HEAD ${rota} → ${h.status}, mesmo tipo do GET (${h.headers.get('content-type')}), sem corpo`);
}
ok((await fetch(BASE + '/nao-existe', { method: 'HEAD' })).status === 404, 'HEAD de página que não existe → 404');
const hu = await fetch(BASE + '/?utm_source=monitor', { method: 'HEAD' });
ok(hu.status === 200 && !hu.headers.get('set-cookie'), 'HEAD com UTM não grava cookie nem conta visita');

// robots.txt
const r = await fetch(BASE + '/robots.txt'); const rt = await r.text();
ok(r.status === 200 && /^text\/plain/.test(r.headers.get('content-type')), 'robots.txt existe e é texto');
for (const d of ['/admin-secret', '/parceiro', '/api/', '/resultado/', '/curriculo/', '/ebook/']) ok(rt.includes('Disallow: ' + d), `robots.txt bloqueia ${d}`);
const sm = (rt.match(/^Sitemap: (\S+)$/m) || [])[1];
ok(!!sm && /^https?:\/\/[^/]+\/sitemap\.xml$/.test(sm), 'robots.txt aponta o sitemap: ' + sm);

// sitemap.xml
const s = await fetch(BASE + '/sitemap.xml'); const st = await s.text();
const locs = [...st.matchAll(/<loc>([^<]+)<\/loc>/g)].map(x => x[1]);
const base = sm.replace(/\/sitemap\.xml$/, '');
ok(s.status === 200 && /xml/.test(s.headers.get('content-type')) && st.startsWith('<?xml') && st.includes('http://www.sitemaps.org/schemas/sitemap/0.9'), 'sitemap.xml existe e é XML de sitemap');
ok(locs.includes(base + '/') && locs.includes(base + '/quiz') && locs.includes(base + '/privacidade') && locs.includes(base + '/reembolso'), 'sitemap tem início, quiz, privacidade e reembolso: ' + locs.join(', '));
ok(locs.every(u => u.startsWith(base + '/')) && !locs.some(u => /\/(resultado|admin|parceiro|api)|\/curriculo\/[^/]*\//.test(u)), 'sitemap só tem páginas públicas, no mesmo endereço do robots.txt');
ok(/<lastmod>\d{4}-\d{2}-\d{2}<\/lastmod>/.test(st), 'sitemap informa a data da última mudança');

// Títulos, descrições e endereço canônico de cada página
const env = Object.fromEntries(fs.readFileSync('../../../.env', 'utf8').split('\n').filter(l => l.includes('=')).map(l => [l.split('=')[0], l.slice(l.indexOf('=') + 1)]));
const PAG = [
  ['/', 'Análise de Currículo Grátis com IA | Vaga Certa', 'https://vagacerta.tedsptech.com/'],
  ['/quiz', 'Crie seu currículo com IA em minutos | Vaga Certa', 'https://vagacerta.tedsptech.com/quiz'],
  ['/enviar', 'Envie seu currículo para análise grátis com IA | Vaga Certa', 'https://vagacerta.tedsptech.com/enviar'],
  ['/privacidade', 'Política de privacidade | Vaga Certa', 'https://vagacerta.tedsptech.com/privacidade'],
  ['/reembolso', 'Garantia e reembolso | Vaga Certa', 'https://vagacerta.tedsptech.com/reembolso']
];
const descs = new Set();
for (const [rota, titulo, canon] of PAG) {
  const h = await (await fetch(BASE + rota)).text();
  const t = (h.match(/<title>([^<]*)<\/title>/) || [])[1];
  const d = (h.match(/<meta name="description" content="([^"]*)"/) || [])[1] || '';
  const c = (h.match(/<link rel="canonical" href="([^"]*)"/) || [])[1];
  ok(t === titulo, `${rota}: título "${t}"`);
  ok(d.length >= 70 && d.length <= 160 && !descs.has(d), `${rota}: descrição própria com ${d.length} caracteres`); descs.add(d);
  ok(c === canon, `${rota}: endereço canônico ${c}`);
  ok(/<link rel="preload" as="style" href="https:\/\/fonts\.googleapis\.com[^"]*" onload=/.test(h) && !/<link rel="stylesheet" href="https:\/\/fonts\.googleapis\.com/.test(h.replace(/<noscript>[\s\S]*?<\/noscript>/g, '')), `${rota}: fontes do Google não travam a página`);
}

// Dados estruturados (Schema.org) na página inicial
const home = await (await fetch(BASE + '/')).text();
const ldTxt = (home.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/) || [])[1];
let ld = null; try { ld = JSON.parse(ldTxt); } catch (_) { /* */ }
const tipos = ld ? ld['@graph'].map(x => x['@type']) : [];
ok(!!ld && ld['@context'] === 'https://schema.org', 'página inicial tem JSON-LD válido do Schema.org');
ok(['Organization', 'WebSite', 'Product', 'FAQPage'].every(t => tipos.includes(t)), 'tem Organization, WebSite, Product e FAQPage: ' + tipos.join(', '));
const of = await (await fetch(BASE + '/api/oferta')).json();
const prod = ld && ld['@graph'].find(x => x['@type'] === 'Product');
ok(prod && prod.offers.price === Number(of.por).toFixed(2) && prod.offers.priceCurrency === 'BRL', `preço no Schema igual ao do site: R$ ${prod && prod.offers.price}`);
ok(prod && !prod.aggregateRating && !prod.review, 'sem nota nem avaliação inventada no Schema');
const faq = ld && ld['@graph'].find(x => x['@type'] === 'FAQPage');
const nDet = ((home.match(/<div class="faq">([\s\S]*?)<\/div>/) || [])[1] || '').match(/<details>/g).length;
ok(faq && faq.mainEntity.length === nDet && faq.mainEntity.every(q => q.name && q.acceptedAnswer.text && !/[<>]/.test(q.acceptedAnswer.text)), `FAQ do Schema igual às ${nDet} perguntas da página, sem HTML`);

// Google Search Console: a tag colada no painel aparece na página inicial
const login = await fetch(BASE + '/admin-secret/login', { method: 'POST', redirect: 'manual', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ senha: env.ADMIN_PASSWORD }) });
const ck = (login.headers.get('set-cookie') || '').split(';')[0];
const cfg = body => fetch(BASE + '/admin-secret/api/config', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-VC-Admin': '1', Cookie: ck }, body: JSON.stringify(body) });
ok((await cfg({ googleVerificacao: 'abc<script>' })).status === 400, 'painel recusa código do Search Console inválido');
ok((await cfg({ googleVerificacao: '<meta name="google-site-verification" content="Teste_Verificacao-123abc" />' })).ok, 'painel aceita a tag inteira do Search Console');
ok((await (await fetch(BASE + '/')).text()).includes('<meta name="google-site-verification" content="Teste_Verificacao-123abc">'), 'a tag de verificação aparece na página inicial');
await cfg({ googleVerificacao: '' });
ok(!(await (await fetch(BASE + '/')).text()).includes('google-site-verification'), 'sem código, nada de tag');

// Carregamento no celular: compressão e cache
const br = await fetch(BASE + '/css/landing.css', { headers: { 'Accept-Encoding': 'br' } });
const gz = await fetch(BASE + '/css/landing.css', { headers: { 'Accept-Encoding': 'gzip' } });
const nada = await fetch(BASE + '/css/landing.css', { headers: { 'Accept-Encoding': 'identity' } });
ok(br.headers.get('content-encoding') === 'br' && gz.headers.get('content-encoding') === 'gzip' && !nada.headers.get('content-encoding') && /Accept-Encoding/.test(br.headers.get('vary') || ''), 'CSS sai comprimido (brotli ou gzip, conforme o navegador)');
ok((await br.text()) === (await nada.text()), 'o conteúdo comprimido é igual ao original');
ok((await fetch(BASE + '/', { headers: { 'Accept-Encoding': 'br' } })).headers.get('content-encoding') === 'br', 'página inicial sai comprimida');
ok((await fetch(BASE + '/img/logo.svg', { headers: { 'Accept-Encoding': 'br' } })).headers.get('content-encoding') === null, 'arquivo pequeno (menos de 1 KB) não perde tempo comprimindo');
ok(/immutable/.test((await fetch(BASE + '/css/landing.css?v=1')).headers.get('cache-control')), 'arquivo com versão (?v=) fica guardado no celular por 1 ano');
ok((await fetch(BASE + '/css/landing.css')).headers.get('cache-control') === 'public, max-age=300', 'arquivo sem versão continua com cache curto');

process.exit(falhas ? 1 : 0);
