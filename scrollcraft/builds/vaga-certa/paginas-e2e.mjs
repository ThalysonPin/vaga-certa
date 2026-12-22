// Páginas de busca (3 comparativas e 7 por cargo): preço do painel, botão, FAQ, dados estruturados, links, robots, sitemap e telas.
// Uso: BASE=http://localhost:3002 node paginas-e2e.mjs
import fs from 'node:fs'; import { chromium } from 'playwright-core'; import { createRequire } from 'node:module';
const { urls } = createRequire(import.meta.url)('../../../lib/paginas');
const BASE = process.env.BASE || 'http://localhost:3002';
let falhas = 0; const ok = (c, m) => { if (!c) falhas++; console.log((c ? 'OK   ' : 'FALHA') + ' ' + m); };
const env = Object.fromEntries(fs.readFileSync('../../../.env', 'utf8').split('\n').filter(l => l.includes('=')).map(l => [l.split('=')[0], l.slice(l.indexOf('=') + 1)]));
const login = await fetch(BASE + '/admin-secret/login', { method: 'POST', redirect: 'manual', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ senha: env.ADMIN_PASSWORD }) });
const cookie = (login.headers.get('set-cookie') || '').split(';')[0];
const cfg = b => fetch(BASE + '/admin-secret/api/config', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-VC-Admin': '1', Cookie: cookie }, body: JSON.stringify(b) });
const get = async u => { const r = await fetch(BASE + u, { redirect: 'manual' }); return { st: r.status, loc: r.headers.get('location'), h: await r.text() }; };
const txt = h => h.replace(/<(script|style)[\s\S]*?<\/\1>/g, '').replace(/<[^>]+>/g, ' ').replace(/&nbsp;|\u00a0/g, ' ').replace(/\s+/g, ' ').trim();
const LISTA = ['/melhor-site-curriculo-ia-sem-assinatura', '/curriculo-ia-pix-pagamento-unico', '/vaga-certa-vs-geracv', ...['atendente', 'vendedor', 'auxiliar-administrativo', 'recepcionista', 'operador-de-loja', 'primeiro-emprego', 'auxiliar-de-estoque'].map(x => '/curriculo/' + x)];
ok(JSON.stringify(urls) === JSON.stringify(LISTA), 'as 10 páginas existem, nos endereços pedidos');

await cfg({ preco: { por: 19.89, de: 91 }, ofertaFim: '', paymentMode: 'desligado' });
const robots = (await get('/robots.txt')).h, mapa = (await get('/sitemap.xml')).h, vistos = new Set(), internos = new Set();
// Regra do Google: vale a linha mais longa que combina com o endereço.
const liberado = u => { const r = [...robots.matchAll(/^(Allow|Disallow): (\S+)$/gm)].filter(x => u.startsWith(x[2])).sort((a, b) => b[2].length - a[2].length)[0]; return !r || r[1] === 'Allow'; };
for (const u of LISTA) {
  const { st, h } = await get(u), corpo = h.split('<main')[1].split('</main>')[0], t = txt('<main' + corpo);
  const title = (h.match(/<title>([^<]*)/) || [])[1] || '', desc = (h.match(/name="description" content="([^"]*)"/) || [])[1] || '';
  const resp = txt((corpo.match(/<p class="pg-resp">([\s\S]*?)<\/p>/) || [])[1] || '');
  const ctas = [...corpo.matchAll(/<a class="vc-btn[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/g)];
  ok(st === 200 && title.length >= 30 && title.length <= 60 && desc.length >= 70 && desc.length <= 155 && !vistos.has(title) && !vistos.has(desc) && /R\$ 19,89/.test(txt(desc)), `${u}: título (${title.length}) e descrição (${desc.length}) próprios, com preço`);
  vistos.add(title); vistos.add(desc);
  const niveis = [...corpo.matchAll(/<h([1-6])/g)].map(x => +x[1]);
  ok(niveis[0] === 1 && niveis.filter(n => n === 1).length === 1 && niveis.every((n, i) => !i || n - niveis[i - 1] <= 1), `${u}: um H1 e títulos em ordem`);
  ok(resp.length >= 150 && resp.length <= 240 && /R\$ 19,89/.test(resp) && /Vaga Certa/.test(resp), `${u}: resposta direta no topo, com preço (${resp.length} letras)`);
  ok(ctas.length >= 2 && ctas.every(x => x[1] === '/quiz' && txt(x[2]) === 'Gerar o meu por R$ 19,89, pagamento único no Pix'), `${u}: ${ctas.length} botões para o quiz, com o preço`);
  const ld = JSON.parse((h.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/) || [])[1])['@graph'], de = k => ld.find(x => x['@type'] === k);
  const faq = [...corpo.split('class="pg-faq"')[1].split('</div>')[0].matchAll(/<h3>([\s\S]*?)<\/h3><p>([\s\S]*?)<\/p>/g)].map(x => [txt(x[1]), txt(x[2])]);
  ok(faq.length >= 3 && faq.length <= 5 && faq.some(x => /R\$ 19,89/.test(x[1])) && JSON.stringify(de('FAQPage').mainEntity.map(q => [q.name, q.acceptedAnswer.text])) === JSON.stringify(faq), `${u}: ${faq.length} perguntas, com preço, iguais nos dados estruturados`);
  ok(de('Product').offers.price === '19.89' && !de('Product').aggregateRating && de('BreadcrumbList') && h.includes(`<link rel="canonical" href="https://vagacerta.tedsptech.com${u}">`), `${u}: preço no Schema, sem avaliação inventada, endereço canônico`);
  ok(!/pr[ée]via/i.test(t) && !/undefined|NaN/.test(t) && [...t.matchAll(/[^.?]*mais barat[^.?]*[.?]/gi)].every(x => /não é o mais barato|opções mais baratas|é o mais barato\?|Qual é mais barato/i.test(x[0])), `${u}: não promete prévia nem diz que é o mais barato`);
  ok(mapa.includes(`${u}</loc>`) && liberado(u), `${u}: no sitemap e liberada no robots.txt`);
  const links = [...corpo.matchAll(/href="(\/[^"#]*)/g)].map(x => x[1]); links.forEach(l => internos.add(l));
  if (u.startsWith('/curriculo/')) ok(/Exemplo fictício/.test(t) && links.includes(LISTA[0]) && links.filter(l => l.startsWith('/curriculo/')).length >= 3 && corpo.indexOf(`href="${LISTA[0]}"`) < corpo.lastIndexOf('href="/quiz"'), `${u}: exemplo marcado como fictício; links para a comparativa, o quiz e outros cargos`);
  else ok(/Esta página é do Vaga Certa/.test(t) && LISTA.filter(l => l !== u).every(l => links.includes(l)) && [...corpo.matchAll(/<a href="https:[^>]*>/g)].every(x => /rel="nofollow noopener"/.test(x[0])), `${u}: avisa que é do Vaga Certa e leva às outras páginas`);
}
ok(!liberado('/curriculo/abc123XYZ/simples.pdf') && !liberado('/resultado/abc123XYZ'), 'currículos e resultados das pessoas continuam bloqueados para os buscadores');
ok((await Promise.all([...internos].map(async l => (await get(l)).st))).every(s => s === 200), 'todos os links internos abrem: ' + internos.size);
const home = (await get('/')).h; ok(LISTA.every(u => home.includes(`href="${u}"`)) && !home.includes('{{'), 'rodapé da página inicial leva às 10 páginas');
const barra = await get('/curriculo/atendente/?utm_source=x'); ok(barra.st === 301 && barra.loc === '/curriculo/atendente?utm_source=x', 'endereço com barra no fim leva ao certo');
ok((await get('/curriculo/astronauta')).st === 404, 'cargo que não existe dá 404');

// Contas da página de custo
const custo = txt((await get(LISTA[1])).h);
ok(/GeraCV \(mensal\) R\$ 19,90 R\$ 59,70 R\$ 119,40/.test(custo) && /PreparaCV \(30 dias\) R\$ 54,90 R\$ 164,70 R\$ 329,40/.test(custo) && /PreparaCV \(7 dias\) R\$ 119,60 R\$ 388,70 R\$ 777,40/.test(custo) && /segunda semana, o total chega a R\$ 59,80/.test(custo), 'custo em 1, 3 e 6 meses certo');
// Preço do painel
await cfg({ preco: { por: 24.5, de: 91 } }); const novo = (await get(LISTA[3])).h;
ok(!/19,89/.test(novo) && txt(novo).includes('Gerar o meu por R$ 24,50') && novo.includes('"price":"24.50"'), 'mudar o preço no painel muda a página toda');
await cfg({ preco: { por: 19.89, de: 91 } });

// Telas
const b = await chromium.launch({ executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome' }); const erros = [], larga = [], pequeno = [];
fs.mkdirSync('lab/paginas', { recursive: true });
for (const w of [320, 390, 1280]) {
  const cx = await b.newContext({ viewport: { width: w, height: 844 }, isMobile: w < 500, hasTouch: w < 500 }); await cx.addInitScript(() => localStorage.setItem('vc_cookies', 'nao'));
  const pg = await cx.newPage(); pg.on('pageerror', e => erros.push(String(e)));
  for (const u of LISTA) {
    await pg.goto(BASE + u); await pg.waitForTimeout(150);
    const m = await pg.evaluate(() => ({ x: document.documentElement.scrollWidth - document.documentElement.clientWidth, cortado: [...document.querySelectorAll('.pg *')].filter(e => { const r = e.getBoundingClientRect(); return r.width > 2 && r.right > innerWidth + 1; }).length, botao: document.querySelector('.pg-cta a').getBoundingClientRect() }));
    if (m.x > 0 || m.cortado) larga.push(`${w} ${u}`);
    if (m.botao.height < 44) pequeno.push(`${w} ${u}`);
    if (w !== 320) await pg.screenshot({ path: `lab/paginas/${w}-${u.replace(/\W+/g, '-').slice(1)}.png`, fullPage: true });
  }
  await cx.close();
}
await b.close();
ok(!larga.length, 'nada passa da tela em 320, 390 e 1280 px' + (larga.length ? ': ' + larga.join(', ') : ''));
ok(!pequeno.length && !erros.length, 'botão grande para o dedo e sem erros de JavaScript' + erros.join(' | '));
process.exit(falhas ? 1 : 0);
