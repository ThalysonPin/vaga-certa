// Parceiros: UTM guardada no pedido, conversões por utm_source, filtros, lançamentos manuais,
// repasses, estorno e painel do parceiro que só vê as próprias UTMs.
// Uso: BASE=http://localhost:3002 DATA_DIR=... node parceiros-e2e.mjs fixtures/sample.json
// Requer: mock-abacatepay (4800) e mock-openrouter (4700); servidor com PARCEIROS_CONTAR_SANDBOX=1
import fs from 'node:fs';
import { chromium } from 'playwright-core';
import { semAvisoCookies } from './fixtures/sem-aviso.mjs';
const BASE = process.env.BASE || 'http://localhost:3002', MOCK = 'http://localhost:4800';
const env = Object.fromEntries(fs.readFileSync('../../../.env', 'utf8').split('\n').filter(l => l.includes('=')).map(l => [l.split('=')[0], l.slice(l.indexOf('=') + 1)]));
const sample = JSON.parse(fs.readFileSync(process.argv[2], 'utf8'));
let falhas = 0; const ok = (c, m) => { if (!c) falhas++; console.log((c ? 'OK   ' : 'FALHA') + ' ' + m); };
fs.mkdirSync('lab/parceiros', { recursive: true });
const ipf = () => ({ 'X-Forwarded-For': `10.7.${Math.floor(Math.random() * 250)}.${Math.floor(Math.random() * 250)}` });
const UA = { 'User-Agent': 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148' };
const hoje = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Campo_Grande' }).format(new Date());

const login = await fetch(`${BASE}/admin-secret/login`, { method: 'POST', redirect: 'manual', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: 'senha=' + encodeURIComponent(env.ADMIN_PASSWORD) });
const cookie = (login.headers.get('set-cookie') || '').split(';')[0];
const admRaw = (p, body, method) => fetch(`${BASE}/admin-secret/api/${p}`, { method: method || (body ? 'POST' : 'GET'), headers: { Cookie: cookie, 'X-VC-Admin': '1', 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });
const adm = (p, body, method) => admRaw(p, body, method).then(r => r.json());
const wh = (secret, pixId, ref, status = 'PAID', event = 'transparent.completed') => fetch(`${BASE}/api/pagamento/webhook/abacatepay`, {
  method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Webhook-Secret': secret },
  body: JSON.stringify({ id: 'log_' + Math.random().toString(36).slice(2), event, apiVersion: 2, devMode: true, data: { transparent: { id: pixId, amount: 1290, status, metadata: { pedido: ref, tipo: 'curriculo' } } } })
});
// Abre um link e devolve o cookie de UTM que o site gravou (ou '').
async function abrir(qs, ua = UA, cookieAntes = '') {
  const r = await fetch(`${BASE}/${qs}`, { headers: { ...ua, ...(cookieAntes ? { Cookie: cookieAntes } : {}) } });
  await r.text();
  return (r.headers.get('set-cookie') || '').split(';')[0];
}
async function comprar(utmCookie, secret) {
  const r = await fetch(`${BASE}/api/analisar`, { method: 'POST', headers: { 'Content-Type': 'application/json', ...ipf(), ...(utmCookie ? { Cookie: utmCookie } : {}) }, body: JSON.stringify(sample) });
  const id = (await r.json()).id;
  await fetch(`${BASE}/api/checkout/${id}`, { method: 'POST', headers: { 'Content-Type': 'application/json', ...ipf() }, body: '{}' });
  const pixId = JSON.parse(fs.readFileSync(`${process.env.DATA_DIR}/results/${id}.json`, 'utf8')).cobranca.id;
  await fetch(`${MOCK}/__pay?id=${pixId}`);
  await wh(secret, pixId, id);
  return { id, pixId };
}

// 1 · Preparação: Pix pela AbacatePay (sandbox, contado nos testes)
await adm('config', { clearAsaasKey: true, abacateKey: 'abc_dev_teste1234567890', gerarAbacateSecret: true, preco: { por: 12.9, de: 64.5 } });
await adm('config', { paymentMode: 'abacatepay' });
const secret = (await adm('config')).abacateWebhookSecret;
ok((await adm('config')).paymentMode === 'abacatepay' && secret.length >= 32, 'Pix pela AbacatePay pronto para o teste');

// 2 · Cadastro de parceiros
let r = await admRaw('parceiros', { nome: 'Vagas CG', usuario: 'vagascg', senha: 'curta', utms: 'vagascg', comissao: 50 });
ok(r.status === 400 && /8 caracteres/.test((await r.json()).erro), 'senha curta é recusada');
r = await admRaw('parceiros', { nome: 'Vagas CG', usuario: 'vagascg', senha: 'senha-parceiro-1', utms: '', comissao: 50 });
ok(r.status === 400 && /utm_source/.test((await r.json()).erro), 'parceiro sem utm_source é recusado');
r = await admRaw('parceiros', { nome: 'Vagas CG', usuario: 'vagascg', senha: 'senha-parceiro-1', utms: 'VagasCG, vagascg-grupos', comissao: 50 });
const pA = (await r.json()).parceiro;
ok(r.status === 200 && pA.utms.join() === 'vagascg,vagascg-grupos' && pA.comissao === 50 && pA.ativo && !('senha' in pA), 'parceiro A criado: utm_source em minúsculas, 50%, sem a senha na resposta');
r = await admRaw('parceiros', { nome: 'Outro', usuario: 'vagascg', senha: 'senha-parceiro-2', utms: 'outro' });
ok(r.status === 400 && /já existe/.test((await r.json()).erro), 'usuário repetido é recusado');
r = await admRaw('parceiros', { nome: 'Outro', usuario: 'outro', senha: 'senha-parceiro-2', utms: 'vagascg' });
ok(r.status === 400 && /já é do parceiro Vagas CG/.test((await r.json()).erro), 'utm_source de outro parceiro é recusado');
const pB = (await adm('parceiros', { nome: 'Empregos Dourados', usuario: 'dourados', senha: 'senha-parceiro-2', utms: 'dourados', comissao: 40 })).parceiro;
ok(pB && pB.comissao === 40, 'parceiro B criado com 40%');
const cfgFile = JSON.parse(fs.readFileSync(`${process.env.DATA_DIR}/parceiros.json`, 'utf8'));
ok(cfgFile.parceiros.every(p => /^scrypt:/.test(p.senha) && !p.senha.includes('senha-parceiro')), 'senhas guardadas com hash (scrypt), nunca em texto');

// 3 · Visitas e cookie de UTM
const cA = await abrir('?utm_source=vagascg&utm_medium=story');
ok(/^vc_utm=/.test(cA) && decodeURIComponent(cA).includes('"s":"vagascg"') && decodeURIComponent(cA).includes('"m":"story"'), 'link do parceiro grava o cookie com utm_source e utm_medium');
ok((await abrir('?utm_source=vagascg&utm_medium=story', { 'User-Agent': 'WhatsApp/2.23.20.0 A' })) === '', 'robô de prévia do WhatsApp não ganha cookie');
await abrir('?utm_source=vagascg&utm_medium=story', UA, cA);
await abrir('quiz?utm_source=vagascg&utm_medium=grupos');
const cB = await abrir('?utm_source=dourados&utm_medium=feed');
await new Promise(res => setTimeout(res, 300));
let rel = (await adm('parceiros')).relatorio;
const vis = s => (rel.porSource.find(x => x.source === s) || {}).visitas;
ok(vis('vagascg') === 2 && vis('dourados') === 1, `visitas: vagascg ${vis('vagascg')} (robô e recarga não contam), dourados ${vis('dourados')}`);
ok((await fetch(`${BASE}/api/resultado/x?utm_source=vagascg`)).headers.get('set-cookie') === null, 'rotas de API não mexem no cookie');

// 4 · Vendas pelo link
const v1 = await comprar(cA, secret);
const rec1 = JSON.parse(fs.readFileSync(`${process.env.DATA_DIR}/results/${v1.id}.json`, 'utf8'));
ok(rec1.utm && rec1.utm.source === 'vagascg' && rec1.utm.medium === 'story' && rec1.utm.em === hoje, 'pedido guarda a UTM de quem chegou pelo link');
ok(rec1.pago, 'venda 1 paga');
const v2 = await comprar(cB, secret);
const v3 = await comprar('', secret);
ok(!JSON.parse(fs.readFileSync(`${process.env.DATA_DIR}/results/${v3.id}.json`, 'utf8')).utm, 'pedido sem link de parceiro fica sem UTM');
rel = (await adm('parceiros')).relatorio;
const ps = s => rel.porSource.find(x => x.source === s) || {};
ok(ps('vagascg').vendas === 1 && ps('vagascg').faturamento === 12.9 && ps('vagascg').comissao === 6.45 && ps('vagascg').parceiro === 'Vagas CG', 'vagascg: 1 venda, R$ 12,90, comissão R$ 6,45 (50%)');
ok(ps('dourados').vendas === 1 && ps('dourados').comissao === 5.16, 'dourados: 1 venda, comissão R$ 5,16 (40%)');
ok(ps('(direto)').vendas === 1 && ps('(direto)').comissao === 0, 'venda sem link aparece como direto, sem comissão');

// 5 · Filtros do superadmin
let f = (await adm('parceiros?source=vagascg')).relatorio;
ok(f.itens.length === 1 && f.itens[0].pedido === v1.id && f.totais.visitas === 2, 'filtro por utm_source mostra só vagascg');
f = (await adm('parceiros?medium=feed')).relatorio;
ok(f.itens.length === 1 && f.itens[0].source === 'dourados', 'filtro por utm_medium (feed) mostra só a venda de dourados');
f = (await adm('parceiros?de=2000-01-01&ate=2000-01-31')).relatorio;
ok(f.itens.length === 0 && f.totais.vendas === 0 && f.totais.visitas === 0, 'período sem vendas fica vazio');
f = (await adm(`parceiros?de=${hoje}&ate=${hoje}`)).relatorio;
ok(f.totais.vendas === 3, 'período de hoje traz as 3 vendas');
ok(f.opcoes.sources.includes('vagascg') && f.opcoes.sources.includes('vagascg-grupos') && f.opcoes.mediums.includes('story'), 'listas de filtro trazem os utm_source e utm_medium');

// 6 · Conversão manual
r = await admRaw('conversoes', { source: '', valor: 10 });
ok(r.status === 400, 'conversão manual sem utm_source é recusada');
r = await admRaw('conversoes', { source: 'vagascg', valor: 0 });
ok(r.status === 400, 'conversão manual com valor zero é recusada');
r = await admRaw('conversoes', { source: 'vagascg', valor: 10, dia: '2999-01-01' });
ok(r.status === 400 && /futuro/.test((await r.json()).erro), 'conversão manual no futuro é recusada');
const man = (await adm('conversoes', { source: 'VagasCG-Grupos', medium: 'grupos', valor: 20, dia: hoje, produto: 'Currículo', nota: 'pagou no Pix direto' })).conversao;
ok(man && man.source === 'vagascg-grupos' && man.valor === 20, 'conversão manual de R$ 20,00 em vagascg-grupos');
let lista = await adm('parceiros');
const parcA = () => lista.parceiros.find(p => p.id === pA.id);
ok(parcA().comissaoTotal === 16.45 && parcA().aReceber === 16.45, 'parceiro A: comissão R$ 16,45 (6,45 + 10,00 da manual)');
ok(lista.relatorio.itens.some(c => c.origem === 'manual' && c.nota === 'pagou no Pix direto'), 'manual aparece na lista com a observação');

// 7 · Repasse
r = await admRaw('repasses', { parceiroId: pA.id, valor: -5 });
ok(r.status === 400, 'repasse negativo é recusado');
const rep = (await adm('repasses', { parceiroId: pA.id, valor: 10, dia: hoje, nota: 'Pix da semana' })).repasse;
lista = await adm('parceiros');
ok(rep && parcA().repassado === 10 && parcA().aReceber === 6.45, 'repasse de R$ 10,00: a receber cai para R$ 6,45');

// 8 · Painel do parceiro
r = await fetch(`${BASE}/parceiro/entrar`, { method: 'POST', redirect: 'manual', headers: { 'Content-Type': 'application/x-www-form-urlencoded', ...ipf() }, body: 'usuario=vagascg&senha=errada123' });
ok(r.status === 303 && /erro=senha/.test(r.headers.get('location')), 'senha errada volta para o login com erro');
const entrar = async (u, s) => { const x = await fetch(`${BASE}/parceiro/entrar`, { method: 'POST', redirect: 'manual', headers: { 'Content-Type': 'application/x-www-form-urlencoded', ...ipf() }, body: `usuario=${u}&senha=${encodeURIComponent(s)}` }); return (x.headers.get('set-cookie') || '').split(';')[0]; };
const ckA = await entrar('VagasCG', 'senha-parceiro-1');
ok(/^vc_parc=/.test(ckA), 'parceiro A entra (usuário sem diferença de maiúsculas)');
ok((await fetch(`${BASE}/parceiro/api/relatorio`)).status === 401, 'relatório sem login: 401');
const relA = async qs => (await fetch(`${BASE}/parceiro/api/relatorio${qs || ''}`, { headers: { Cookie: ckA } })).json();
let ra = await relA();
ok(ra.itens.length === 2 && ra.itens.every(c => c.source.startsWith('vagascg')), 'parceiro A vê só as 2 conversões dos links dele');
ok(ra.totais.vendas === 2 && ra.totais.faturamento === 32.9 && ra.totais.comissao === 16.45 && ra.totais.visitas === 2, 'totais do parceiro A: 2 vendas, R$ 32,90, comissão R$ 16,45, 2 visitas');
ok(ra.saldo.aReceber === 6.45 && ra.saldo.repassado === 10 && ra.repasses[0].nota === 'Pix da semana', 'saldo e repasse aparecem para o parceiro');
const txt = JSON.stringify(ra);
ok(!txt.includes(v1.id) && !txt.includes('Joana') && !txt.includes('99123') && !txt.includes('joana.lima') && !txt.includes('pagou no Pix direto') && !txt.includes('dourados'), 'nada de pedido, nome, telefone, e-mail, observação interna ou outro parceiro');
ra = await relA('?source=dourados');
ok(ra.itens.every(c => c.source.startsWith('vagascg')) && !JSON.stringify(ra.itens).includes('dourados'), 'filtrar por utm_source de outro parceiro não mostra nada dele');
ra = await relA('?source=vagascg-grupos');
ok(ra.itens.length === 1 && ra.itens[0].valor === 20, 'parceiro filtra pelos próprios utm_source');
ra = await relA('?medium=story');
ok(ra.itens.length === 1 && ra.itens[0].medium === 'story', 'parceiro filtra por utm_medium');
ok((await fetch(`${BASE}/admin-secret/api/parceiros`, { headers: { Cookie: ckA, 'X-VC-Admin': '1' } })).status === 401, 'login de parceiro não abre o superadmin');
const ckB = await entrar('dourados', 'senha-parceiro-2');
const rb = await (await fetch(`${BASE}/parceiro/api/relatorio`, { headers: { Cookie: ckB } })).json();
ok(rb.itens.length === 1 && rb.itens[0].source === 'dourados' && rb.totais.comissao === 5.16, 'parceiro B vê só a venda de dourados');

// 9 · Estorno tira a comissão
await fetch(`${MOCK}/__status?id=${v1.pixId}&s=REFUNDED`);
await wh(secret, v1.pixId, v1.id, 'REFUNDED', 'transparent.refunded');
ra = await relA();
const est = ra.itens.find(c => c.medium === 'story');
ok(est && est.status === 'estornado' && est.comissao === 0 && ra.totais.estornos === 1 && ra.totais.comissao === 10, 'estorno: venda marcada como estornada, comissão R$ 0');
ok(ra.saldo.aReceber === 0, 'saldo a receber volta para R$ 0,00 (10,00 de comissão − 10,00 pagos)');

// 10 · Remover manual, trocar senha e bloquear
await adm(`conversoes/${man.id}`, null, 'DELETE');
ok((await relA()).totais.vendas === 0, 'conversão manual removida some do painel do parceiro');
await adm(`parceiros/${pA.id}`, { senha: 'senha-nova-123' });
ok((await fetch(`${BASE}/parceiro/api/relatorio`, { headers: { Cookie: ckA } })).status === 401, 'trocar a senha encerra a sessão aberta do parceiro');
ok(!(await entrar('vagascg', 'senha-parceiro-1')) && /^vc_parc=/.test(await entrar('vagascg', 'senha-nova-123')), 'senha antiga não entra mais; a nova entra');
await adm(`parceiros/${pB.id}`, { ativo: false });
ok((await fetch(`${BASE}/parceiro/api/relatorio`, { headers: { Cookie: ckB } })).status === 401 && !(await entrar('dourados', 'senha-parceiro-2')), 'parceiro bloqueado perde o acesso');
await adm(`parceiros/${pB.id}`, { ativo: true });

// 11 · Telas
await adm('conversoes', { source: 'vagascg', medium: 'grupos', valor: 12.9, dia: hoje, produto: 'Currículo' });
const browser = semAvisoCookies(await chromium.launch({ executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome' }));
const erros = [];
for (const [w, h] of [[1280, 900], [390, 844]]) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 2 });
  const pg = await ctx.newPage();
  pg.on('console', m => { if (m.type() === 'error') erros.push(`${w}: ${m.text()}`); });
  pg.on('pageerror', e => erros.push(`${w}: ${e.message}`));
  await pg.goto(`${BASE}/parceiro`);
  await pg.fill('#usuario', 'vagascg'); await pg.fill('#senha', 'senha-nova-123');
  await Promise.all([pg.waitForNavigation(), pg.click('button[type=submit]')]);
  await pg.waitForFunction(() => document.getElementById('sReceber').textContent.startsWith('R$'));
  ok((await pg.textContent('#nome')) === 'Olá, Vagas CG' && (await pg.locator('#links li').count()) === 8, `painel do parceiro em ${w}px: nome e 8 links (2 utm_source × 4 lugares)`);
  ok((await pg.textContent('#sReceberTit')).startsWith('Pago a mais') && (await pg.textContent('#sReceber')) === 'R$ 3,55', `${w}px: saldo negativo aparece como "pago a mais R$ 3,55", não como valor a receber`);
  ok((await pg.textContent('#links code')).startsWith(BASE + '/?utm_source=vagascg&utm_medium=story'), `${w}px: links usam o endereço do site`);
  ok(await pg.evaluate(() => getComputedStyle(document.querySelector('.tag--bad')).backgroundColor !== 'rgba(0, 0, 0, 0)'), `${w}px: etiqueta "estornado" com cor`);
  const scrollX = await pg.evaluate(() => document.documentElement.scrollWidth - innerWidth);
  ok(scrollX <= 0, `painel do parceiro em ${w}px sem rolagem lateral da página`);
  await pg.screenshot({ path: `lab/parceiros/parceiro-${w}.png`, fullPage: true });
  await ctx.close();
}
const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, deviceScaleFactor: 1 });
await ctx.addCookies([{ name: 'vc_admin', value: cookie.split('=')[1], url: BASE }]);
const pg = await ctx.newPage();
pg.on('pageerror', e => erros.push('admin: ' + e.message));
await pg.goto(`${BASE}/admin-secret`); await pg.click('[data-aba-btn=parceiros]');
await pg.waitForFunction(() => document.querySelectorAll('#pLista tr').length >= 2);
await pg.selectOption('#fSource', 'vagascg');
await pg.click('#pFiltro button[type=submit]');
await pg.waitForFunction(() => document.querySelectorAll('#pPorSource tr').length === 1);
ok((await pg.textContent('#pPorSource')).includes('vagascg'), 'superadmin: filtro por utm_source na tela');
await pg.selectOption('#fSource', '');
await pg.click('[data-periodo=tudo]');
await pg.waitForFunction(() => document.querySelectorAll('#pPorSource tr').length > 1);
await pg.fill('#mSource', 'dourados'); await pg.fill('#mValor', '15'); await pg.fill('#mNota', 'teste pela tela');
await pg.click('#mForm button[type=submit]');
await pg.waitForFunction(() => /adicionada/.test(document.getElementById('mMsg').textContent));
ok((await pg.textContent('#mLista')).includes('teste pela tela'), 'superadmin: conversão manual adicionada pela tela');
await pg.locator('#h-parc').scrollIntoViewIfNeeded();
const sec = await pg.locator('section[aria-labelledby=h-parc]');
await sec.screenshot({ path: 'lab/parceiros/admin-parceiros.png' });
await browser.close();
ok(erros.length === 0, 'sem erros de console' + (erros.length ? ': ' + erros.join(' | ') : ''));

console.log(falhas ? `\n${falhas} FALHA(S)` : '\nTUDO OK');
process.exit(falhas ? 1 : 0);
