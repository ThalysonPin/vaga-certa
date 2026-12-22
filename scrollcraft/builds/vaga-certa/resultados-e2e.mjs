// Painel: "Últimos resultados" paginado (50 por página), filtros (só pagos, LinkedIn, datas), colunas de LinkedIn e origem (UTM).
// Também confere que o link do LinkedIn sai sem UTM no currículo, inclusive nos já criados.
// Uso: BASE=http://localhost:3002 DATA_DIR=... node resultados-e2e.mjs fixtures/sample.json
// Requer: mock-asaas (4600); servidor com ASAAS_BASE_URL=http://localhost:4600. Use uma pasta de dados limpa.
import fs from 'node:fs';
import { chromium } from 'playwright-core';
import { getDocumentProxy, extractText } from 'unpdf';
import { semAvisoCookies } from './fixtures/sem-aviso.mjs';
const BASE = process.env.BASE || 'http://localhost:3002', MOCKAS = 'http://localhost:4600', DATA = process.env.DATA_DIR;
const env = Object.fromEntries(fs.readFileSync('../../../.env', 'utf8').split('\n').filter(l => l.includes('=')).map(l => [l.split('=')[0], l.slice(l.indexOf('=') + 1)]));
const sample = JSON.parse(fs.readFileSync(process.argv[2], 'utf8'));
let falhas = 0; const ok = (c, m) => { if (!c) falhas++; console.log((c ? 'OK   ' : 'FALHA') + ' ' + m); };
fs.mkdirSync('lab/resultados', { recursive: true });

const login = await fetch(`${BASE}/admin-secret/login`, { method: 'POST', redirect: 'manual', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: 'senha=' + encodeURIComponent(env.ADMIN_PASSWORD) });
const cookie = (login.headers.get('set-cookie') || '').split(';')[0];
const adm = (path, body) => fetch(`${BASE}/admin-secret/api/${path}`, { method: body ? 'POST' : 'GET', headers: { Cookie: cookie, 'X-VC-Admin': '1', 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined }).then(r => r.json());
await adm('config', { paymentMode: 'asaas', asaasEnv: 'producao', asaasKey: '$aact_prod_000TESTE', preco: { por: 12.9, de: 64.5 } });
const tok = (await adm('config')).asaasWebhookToken || (await adm('config', { gerarWebhookToken: true }), (await adm('config')).asaasWebhookToken);
const ipf = () => ({ 'X-Forwarded-For': `10.11.${Math.floor(Math.random() * 250)}.${Math.floor(Math.random() * 250)}` });
const utm = (s, m, c = '') => ({ Cookie: 'vc_utm=' + encodeURIComponent(JSON.stringify({ s, m, c, d: Date.now() })) });
const novo = async (extra, h = {}) => (await (await fetch(`${BASE}/api/analisar`, { method: 'POST', headers: { 'Content-Type': 'application/json', ...ipf(), ...h }, body: JSON.stringify({ ...sample, ...extra }) })).json()).id;
const pagar = async id => {
  await fetch(`${BASE}/api/checkout/${id}`, { method: 'POST', headers: { 'Content-Type': 'application/json', ...ipf() }, body: '{"cpf":"52998224725"}' });
  const rec = JSON.parse(fs.readFileSync(`${DATA}/results/${id}.json`, 'utf8'));
  await fetch(`${MOCKAS}/__pay/${rec.cobranca.id}`);
  await fetch(`${BASE}/api/pagamento/webhook`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'asaas-access-token': tok }, body: JSON.stringify({ event: 'PAYMENT_RECEIVED', payment: { id: rec.cobranca.id, externalReference: id } }) });
};

// 57 resultados: 3 vendas (2 por link de parceiro, 1 direta)
const vendaA = await novo({ nome: 'Venda Parceiro Story' }, utm('vagascg', 'story', 'dezembro')); await pagar(vendaA);
const vendaB = await novo({ nome: 'Venda Parceiro Grupos' }, utm('dourados', 'grupos')); await pagar(vendaB);
const vendaC = await novo({ nome: 'Venda Direta' }); await pagar(vendaC);
for (let i = 0; i < 54; i++) await novo({ nome: 'Previa Numero ' + (i + 1) }, i % 3 ? {} : utm('vagascg', 'feed'));

let d = await adm('resultados');
ok(d.total === 57 && d.pagina === 1 && d.paginas === 2 && d.itens.length === 50 && d.filtrados === 57, `página 1: 50 de 57 (${d.paginas} páginas)`);
const p2 = await adm('resultados?pagina=2');
ok(p2.pagina === 2 && p2.itens.length === 7 && !p2.itens.some(x => d.itens.some(y => y.id === x.id)), 'página 2: os 7 restantes, sem repetir');
ok((await adm('resultados?pagina=99')).pagina === 2, 'página além do fim volta para a última');
d = await adm('resultados?status=pagos');
ok(d.filtrados === 3 && d.itens.every(x => x.pago) && d.total === 57 && d.pagos === 3, '"Só pagos": as 3 vendas (totais do topo continuam com todos)');
const a = d.itens.find(x => x.id === vendaA), b = d.itens.find(x => x.id === vendaB), c = d.itens.find(x => x.id === vendaC);
ok(a.utm.source === 'vagascg' && a.utm.medium === 'story' && a.utm.campaign === 'dezembro' && b.utm.source === 'dourados' && b.utm.medium === 'grupos' && !c.utm, 'cada venda traz a UTM (ou nada, se foi direta)');

const browser = semAvisoCookies(await chromium.launch({ executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome' }));
const pg = await browser.newPage({ viewport: { width: 1280, height: 900 } });
const errs = []; pg.on('pageerror', e => errs.push(String(e)));
await pg.goto(`${BASE}/admin-secret`); await pg.fill('#senha', env.ADMIN_PASSWORD); await pg.click('button[type=submit]'); await pg.click('[data-aba-btn=resultados]');
await pg.waitForFunction(() => document.querySelectorAll('#rows tr').length === 50);
ok(/Página 1 de 2 · 57 resultados/.test(await pg.textContent('#pgInfo')) && await pg.isDisabled('#pgPrev'), 'painel: 50 linhas e "Página 1 de 2 · 57 resultados"');
ok(/Origem \(UTM\)/.test(await pg.$eval('#rows', el => el.closest('table').querySelector('thead').textContent)), 'painel: coluna "Origem (UTM)"');
await pg.click('#pgNext'); await pg.waitForFunction(() => document.querySelectorAll('#rows tr').length === 7);
ok(/Página 2 de 2/.test(await pg.textContent('#pgInfo')) && await pg.isDisabled('#pgNext'), 'painel: "Próxima" leva à página 2 (7 linhas)');
await pg.click('#pgPrev'); await pg.waitForFunction(() => document.querySelectorAll('#rows tr').length === 50);
await pg.selectOption('#fStatus', 'pagos'); await pg.waitForFunction(() => document.querySelectorAll('#rows tr').length === 3);
const linhas = await pg.$$eval('#rows tr', trs => trs.map(t => t.textContent.replace(/\s+/g, ' ')));
ok(linhas.some(t => /Venda Parceiro Story.*vagascg.*story.*dezembro/.test(t)) && linhas.some(t => /Venda Parceiro Grupos.*dourados.*grupos/.test(t)) && linhas.some(t => /Venda Direta.*Direto/.test(t)), 'painel "Só pagos": 3 vendas com a origem de cada uma');
ok(await pg.isHidden('#pager'), 'uma página só: sem botões de página');
await pg.locator('#h-res').locator('xpath=ancestor::section').screenshot({ path: 'lab/resultados/vendas.png' });
ok(!errs.length, 'sem erros de JavaScript' + (errs.length ? ': ' + errs.join(' | ') : ''));

// ---- LinkedIn: sem UTM no currículo e com coluna no painel (só de quem comprou)
const SUJO = 'https://www.linkedin.com/in/maria-silva-a0575444b?utm_source=share_via&utm_content=profile&utm_medium=member_ios', LIMPO = 'linkedin.com/in/maria-silva-a0575444b';
const arq = id => `${DATA}/results/${id}.json`, ler = id => JSON.parse(fs.readFileSync(arq(id), 'utf8'));
const mudar = (id, f) => { const r = ler(id); f(r); fs.writeFileSync(arq(id), JSON.stringify(r)); };
const pdf = async (id, v) => (await extractText(await getDocumentProxy(new Uint8Array(await (await fetch(`${BASE}/curriculo/${id}/${v}.pdf`)).arrayBuffer())), { mergePages: true })).text.replace(/\s+/g, ' ');
const limpoEm = t => t.includes(LIMPO) && !/utm_|https?:\/\/www\.linkedin/i.test(t);
const novoLi = await novo({ nome: 'Maria Linkedin', linkedin: SUJO }), semCompra = await novo({ nome: 'Previa Linkedin', linkedin: SUJO });
ok(ler(novoLi).pessoal.linkedin === LIMPO, 'quiz: o link colado do app é guardado sem UTM');
await pagar(novoLi);
// Pedido antigo: já comprado, com o link sujo salvo no contato e no texto do currículo
mudar(vendaA, r => { r.pessoal.linkedin = SUJO; r.analise.curriculo.adicionais = ['Perfil: ' + SUJO]; });
for (const [id, nome] of [[novoLi, 'novo'], [vendaA, 'já criado']]) ok(limpoEm(await pdf(id, 'simples')) && limpoEm(await pdf(id, 'foto')) && limpoEm(await (await fetch(`${BASE}/curriculo/${id}/simples`)).text()), `currículo ${nome}: os 2 PDFs e a página saem com ${LIMPO}, sem UTM`);
const vip = (id, linkedin) => fetch(`${BASE}/api/resultado/${id}/vip`, { method: 'POST', headers: { 'Content-Type': 'application/json', ...ipf() }, body: JSON.stringify({ linkedin }) });
ok((await vip(vendaB, 'https://br.linkedin.com/in/outro-perfil/?trk=x')).status === 200 && ler(vendaB).vip.linkedin.url === 'linkedin.com/in/outro-perfil' && (await vip(vendaB, 'https://golpe.com/in/x')).status === 400, 'bônus de LinkedIn: guarda o link limpo e recusa outro site');
d = await adm('resultados?status=linkedin');
ok(d.filtrados === 3 && d.comLinkedin === 3 && d.itens.every(x => x.pago && x.linkedin.length === 1) && d.itens.find(x => x.id === vendaB).linkedin[0].analise && !(await adm('resultados')).itens.find(x => x.id === semCompra).linkedin.length, 'painel: LinkedIn só de quem comprou e preencheu (quiz ou bônus)');
ok((await adm('resultados?q=maria-silva')).filtrados === 2, 'busca acha pelo LinkedIn');

// ---- Instagram: só de quem comprou; o que não for um @ válido é ignorado
mudar(vendaB, r => { r.vip.instagram = { usuario: 'ana.teste_1' }; }); mudar(vendaC, r => { r.vip = { instagram: { usuario: 'x"><img src=x>' } }; }); mudar(semCompra, r => { r.vip = { instagram: { usuario: 'nao.comprou' } }; });
d = await adm('resultados?status=instagram');
ok(d.filtrados === 1 && d.comInstagram === 1 && d.itens[0].id === vendaB && d.itens[0].instagram === 'ana.teste_1' && (await adm('resultados?q=@ana.teste')).filtrados === 1, 'painel: Instagram só de quem comprou e preencheu, com filtro e busca');

// ---- Datas (dias no horário de Campo Grande, UTC-4)
mudar(vendaA, r => { r.criadoEm = '2026-10-05T15:00:00.000Z'; r.pagoEm = '2026-10-11T03:30:00.000Z'; }); // compra: 10/10 às 23h30
mudar(vendaC, r => { r.criadoEm = '2026-10-11T03:59:00.000Z'; r.pagoEm = '2026-10-11T04:01:00.000Z'; }); // resultado 10/10, compra 11/10
const ids = async q => (await adm('resultados?' + q)).itens.map(x => x.id).join();
ok(await ids('de=2026-10-10&ate=2026-10-10') === vendaC && await ids('data=compra&de=2026-10-10&ate=2026-10-10') === vendaA && await ids('data=compra&ate=2026-10-11') === [vendaC, vendaA].join(), 'datas: pela criação ou pela compra, no fuso de Campo Grande, em ordem');
d = await adm('resultados?data=compra');
ok(d.filtrados === 4 && d.total === 4, 'pela data da compra: só quem comprou');
const n1 = (await adm('resultados?de=2026-10-11')).total, n2 = (await adm('resultados?de=x&ate=2026')).total;
ok(n1 === 57 && n2 === 59, 'só a data inicial vale como "desde"; data inválida é ignorada');

await pg.setViewportSize({ width: 1600, height: 950 }); await pg.reload(); await pg.waitForFunction(() => document.querySelectorAll('#rows tr').length === 50);
const linhasAte = n => pg.waitForFunction(x => document.querySelectorAll('#rows tr').length === x, n);
ok(/^Data Pessoa LinkedIn e Instagram Vagas/.test((await pg.$$eval('#aba-resultados thead th', x => x.map(t => t.textContent).join(' ')))) && await pg.textContent('#s-li') === '3', 'painel: coluna LinkedIn ao lado da pessoa e total no resumo');
await pg.selectOption('#fStatus', 'linkedin'); await linhasAte(3);
const hrefs = await pg.$$eval('.rs-li a[href*="linkedin.com"]', x => x.map(a => a.href + '|' + a.textContent + '|' + a.rel));
ok(hrefs.length === 3 && hrefs.filter(h => h === `https://www.${LIMPO}|in/maria-silva-a0575444b|noopener noreferrer`).length === 2, 'painel: o perfil abre no LinkedIn, sem UTM');
await pg.selectOption('#fStatus', 'instagram'); await linhasAte(1);
ok(await pg.$eval('#rows a[href*="instagram.com"]', a => a.href + a.textContent) === 'https://www.instagram.com/ana.teste_1/@ana.teste_1' && await pg.textContent('#s-ig') === '1' && !/IG:/.test(await pg.textContent('#rows')), 'painel: o @ abre o perfil no Instagram');
await pg.selectOption('#fStatus', 'linkedin'); await linhasAte(3);
const larg = await pg.evaluate(() => ({ painel: document.querySelector('#aba-resultados').getBoundingClientRect().width, abas: document.querySelector('#abas').getBoundingClientRect().width, tbl: (t => t.scrollWidth - t.clientWidth)(document.querySelector('#aba-resultados .tbl')), pg: document.documentElement.scrollWidth - innerWidth }));
ok(larg.painel > 1400 && larg.tbl <= 0 && larg.pg <= 0, `painel: a lista usa a largura da tela (${Math.round(larg.painel)} de 1600 px), sem rolar para o lado`);
await pg.evaluate(() => scrollTo(0, 140)); await pg.waitForTimeout(200); await pg.screenshot({ path: 'lab/resultados/linkedin-1600.png' });
await pg.click('[data-rs=pers]'); await pg.fill('#rsDe', '2026-10-01'); await pg.fill('#rsAte', '2026-10-10'); await pg.selectOption('#fStatus', 'pagos'); await pg.click('#rsPers button'); await linhasAte(2);
ok(/2 resultados de 01\/10\/2026 a 10\/10\/2026/.test(await pg.textContent('#rsInfo')) && await pg.textContent('#s-total') === '2', 'painel: "Escolher datas" filtra a lista e o resumo');
await pg.selectOption('#fData', 'compra'); await linhasAte(1);
ok(/Venda Parceiro Story/.test(await pg.textContent('#rows')) && /10\/10\/2026, 23:30/.test(await pg.textContent('#rows')), 'painel: pela data da compra, com o dia e a hora da compra na linha');
await pg.screenshot({ path: 'lab/resultados/datas-1600.png' });
await pg.fill('#rsAte', '2026-09-01'); await pg.click('#rsPers button');
ok(/precisa ser antes/.test(await pg.textContent('#rsErro')), 'painel: avisa se as datas estão trocadas');
await pg.click('#rsLimpar'); await linhasAte(50);
ok(await pg.isHidden('#rsPers') && await pg.isHidden('#rsLimpar') && await pg.textContent('#s-total') === '59' && !await pg.textContent('#rsErro'), 'painel: "Limpar filtros" volta para a lista toda');
await pg.click('[data-rs=ontem]'); await pg.waitForFunction(() => /Nada encontrado/.test(document.getElementById('rows').textContent));
await pg.click('[data-rs=hoje]'); await linhasAte(50);
ok(await pg.textContent('#s-total') === '57', 'painel: "Hoje" e "Ontem"');
for (const w of [1280, 900, 390]) {
  await pg.setViewportSize({ width: w, height: 900 }); if (w === 390) await pg.click('[data-rs=pers]'); await pg.waitForTimeout(400);
  ok(await pg.evaluate(() => document.documentElement.scrollWidth <= innerWidth && (innerWidth < 1200 || (t => t.scrollWidth <= t.clientWidth)(document.querySelector('#aba-resultados .tbl')))), `painel em ${w} px: a página não passa da tela` + (w > 1200 ? ' e a lista cabe inteira' : ''));
  if (w > 1200) await pg.selectOption('#fStatus', 'pagos').then(() => linhasAte(2));
  await pg.screenshot({ path: `lab/resultados/lista-${w}.png` });
}
ok(!errs.length, 'filtros sem erros de JavaScript' + (errs.length ? ': ' + errs.join(' | ') : ''));
await browser.close();
await adm('config', { paymentMode: 'desligado', asaasEnv: 'sandbox' });
process.exit(falhas ? 1 : 0);
