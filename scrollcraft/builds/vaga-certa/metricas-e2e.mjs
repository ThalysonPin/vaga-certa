// Aba Métricas: contagem anônima das etapas, pedidos e vendas reais, upsell, aviso de saída, cookies e painel.
// Uso: BASE=http://localhost:3002 DATA_DIR=... node metricas-e2e.mjs fixtures/sample.json
// Requer: mock-asaas (4600) e servidor com ASAAS_BASE_URL=http://localhost:4600. Use uma pasta de dados limpa.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { chromium, devices } from 'playwright-core';
import { passarPlano } from './fixtures/plano.mjs';
const require = createRequire(import.meta.url);
const BASE = process.env.BASE || 'http://localhost:3002', MOCKAS = 'http://localhost:4600', DATA = process.env.DATA_DIR;
const env = Object.fromEntries(fs.readFileSync('../../../.env', 'utf8').split('\n').filter(l => l.includes('=')).map(l => [l.split('=')[0], l.slice(l.indexOf('=') + 1)]));
const sample = JSON.parse(fs.readFileSync(process.argv[2], 'utf8'));
let falhas = 0; const ok = (c, m) => { if (!c) falhas++; console.log((c ? 'OK   ' : 'FALHA') + ' ' + m); };
const OUT = 'lab/metricas'; fs.mkdirSync(OUT, { recursive: true });
const espera = ms => new Promise(r => setTimeout(r, ms));

// 1. Regras do contador (lib/metricas.js) numa pasta temporária
{
  const lib = require('../../../lib/metricas.js');
  const dia = d => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Campo_Grande' }).format(d ? new Date(d) : new Date());
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'vc-met-')); fs.mkdirSync(path.join(tmp, 'results'));
  const antigo = { id: 'old1', criadoEm: '2026-11-02T13:00:00Z', cobranca: { criadaEm: '2026-11-02T13:05:00Z', ambiente: 'producao' }, pago: true, pagoEm: '2026-11-03T10:00:00Z', pagamento: { modo: 'asaas', valor: 12.9 } };
  fs.writeFileSync(path.join(tmp, 'results', 'old1.json'), JSON.stringify(antigo));
  const m = lib.criar({ DATA: tmp, RESULTS: path.join(tmp, 'results'), dia });
  await m.backfill();
  let r = m.relatorio({});
  ok(r.totais.resultado === 1 && r.totais.pix === 1 && r.totais.venda === 1 && r.totais.receita === 12.9 && r.dias.some(x => x.dia === '2026-11-03' && x.venda === 1), 'backfill: pedido antigo entra pelas datas dele');
  ok(JSON.parse(fs.readFileSync(path.join(tmp, 'results', 'old1.json'))).met.v === 1, 'backfill marca o pedido para não contar de novo');
  const teste = { id: 't1', criadoEm: new Date().toISOString(), pago: true, pagoEm: new Date().toISOString(), pagamento: { modo: 'teste', valor: 12.9 } };
  m.pedido(teste);
  const sand = { id: 's1', criadoEm: new Date().toISOString(), cobranca: { ambiente: 'sandbox', criadaEm: new Date().toISOString() }, pago: true, pagoEm: new Date().toISOString(), pagamento: { modo: 'asaas', valor: 12.9 } };
  m.pedido(sand);
  const up = { id: 'u1', criadoEm: new Date().toISOString(), cobranca: { ambiente: 'producao' }, pago: true, pagoEm: new Date().toISOString(), pagamento: { modo: 'abacatepay', valor: 12.9 },
    upsell: { cobranca: { ambiente: 'producao', criadaEm: new Date().toISOString() }, pago: true, pagoEm: new Date().toISOString(), pagamento: { modo: 'abacatepay', valor: 19.9 } } };
  m.pedido(up); m.pedido(up); m.pedido({ ...up, met: up.met });
  r = m.relatorio({ de: dia(), ate: dia() });
  ok(r.totais.resultado === 3 && r.totais.venda === 1 && r.totais.receita === 12.9, 'modo teste e sandbox não contam como venda; o mesmo pedido não conta duas vezes');
  ok(r.totais.up_pix === 1 && r.totais.up_venda === 1 && r.totais.up_receita === 19.9, 'upsell: Pix, venda e receita dos e-books');
  const req = ua => ({ headers: { 'user-agent': ua, 'x-forwarded-for': '10.0.0.9' }, socket: {} });
  ok(!m.evento('lp', req('Googlebot/2.1')) && !m.evento('qualquer', req('Mozilla/5.0')) && m.evento('lp', req('Mozilla/5.0')), 'robôs e etapas desconhecidas não contam');
  let n = 0; for (let i = 0; i < 40; i++) if (m.evento('quiz_visto', req('Mozilla/5.0'))) n++;
  ok(n === 30, 'limite de 30 por IP, por etapa e por dia');
  fs.rmSync(tmp, { recursive: true, force: true });
}
// 1b. O caso do painel: 96 pedidos antigos e visitas que só começaram a contar depois
{
  const lib = require('../../../lib/metricas.js');
  const dia = d => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Campo_Grande' }).format(d ? new Date(d) : new Date());
  const req = { headers: { 'user-agent': 'Mozilla/5.0', 'x-forwarded-for': '10.0.0.7' }, socket: {} };
  const mk = (id, quando, pago) => ({ id, criadoEm: quando, cobranca: { ambiente: 'producao', criadaEm: quando }, ...(pago ? { pago: true, pagoEm: quando, pagamento: { modo: 'asaas', valor: 12.9 } } : {}) });
  // Instalação nova: pedidos antigos, depois a primeira visita, depois um pedido novo
  let tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'vc-met-')); fs.mkdirSync(path.join(tmp, 'results'));
  const umaHora = new Date(Date.now() - 3600e3).toISOString();
  for (let i = 0; i < 5; i++) fs.writeFileSync(path.join(tmp, 'results', `v${i}.json`), JSON.stringify(mk('v' + i, umaHora, i < 2)));
  let m = lib.criar({ DATA: tmp, RESULTS: path.join(tmp, 'results'), dia });
  await m.backfill();
  m.evento('lp', req); m.evento('quiz_visto', req);
  await espera(5);
  m.pedido(mk('n1', new Date().toISOString(), true));
  let r = m.relatorio({});
  ok(r.totais.resultado === 6 && r.totais.venda === 3, 'totais do período: pedidos antigos + o novo (6 resultados, 3 vendas)');
  ok(r.funil.lp === 1 && r.funil.resultado === 1 && r.funil.pix === 1 && r.funil.venda === 1, 'funil: só o que veio depois da primeira visita (1 visita → 1 resultado → 1 venda), nada de 300%');
  fs.rmSync(tmp, { recursive: true, force: true });
  // Instalação que já tinha visitas antes desta correção (como o site no ar): o funil recomeça agora
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'vc-met-')); fs.mkdirSync(path.join(tmp, 'results'));
  fs.writeFileSync(path.join(tmp, 'metricas.json'), JSON.stringify({ backfill: true, dias: { [dia()]: { lp: 1, quiz_visto: 1, resultado: 96, pix: 18, venda: 3, receita: 38.7 } } }));
  m = lib.criar({ DATA: tmp, RESULTS: path.join(tmp, 'results'), dia });
  r = m.relatorio({});
  ok(r.inicio && r.funil.lp === 0 && r.funil.resultado === 0 && r.totais.resultado === 96 && r.totais.lp === 1, 'site já no ar: o funil recomeça do zero, os totais ficam');
  m.evento('lp', req); m.evento('lp', { ...req, headers: { ...req.headers, 'x-forwarded-for': '10.0.0.8' } }); m.pedido(mk('n2', new Date(Date.now() + 1000).toISOString(), false));
  r = m.relatorio({ de: dia(), ate: dia() });
  ok(r.funil.lp === 2 && r.funil.resultado === 1 && r.funil.venda === 0 && r.totais.lp === 3, 'depois da correção: funil 2 visitas → 1 resultado');
  fs.rmSync(tmp, { recursive: true, force: true });
}

// 1c. Por origem (utm_source)
{
  const lib = require('../../../lib/metricas.js');
  const dia = d => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Campo_Grande' }).format(d ? new Date(d) : new Date());
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'vc-met-')); fs.mkdirSync(path.join(tmp, 'results'));
  const ontem = new Date(Date.now() - 86400e3).toISOString();
  const mk = (id, quando, src, pago) => ({ id, criadoEm: quando, ...(src ? { utm: { source: src, medium: 'zap', campaign: '' } } : {}), cobranca: { ambiente: 'producao', criadaEm: quando }, ...(pago ? { pago: true, pagoEm: quando, pagamento: { modo: 'abacatepay', valor: 17.9 } } : {}) });
  fs.writeFileSync(path.join(tmp, 'results', 'a.json'), JSON.stringify(mk('a', ontem, 'parceria-cg', true)));
  fs.writeFileSync(path.join(tmp, 'results', 'b.json'), JSON.stringify(mk('b', ontem, null, false)));
  // Instalação que já tinha somado os pedidos antes de existir a conta por origem
  const m0 = lib.criar({ DATA: tmp, RESULTS: path.join(tmp, 'results'), dia }); await m0.backfill(); await espera(3300);
  const db0 = JSON.parse(fs.readFileSync(path.join(tmp, 'metricas.json'), 'utf8')); delete db0.src; delete db0.backfillSrc; delete db0.inicioSrc;
  fs.writeFileSync(path.join(tmp, 'metricas.json'), JSON.stringify(db0));
  const m = lib.criar({ DATA: tmp, RESULTS: path.join(tmp, 'results'), dia }); await m.backfill();
  let cg = m.relatorio({ source: 'parceria-cg' }), dir = m.relatorio({ source: '(direto)' }), tudo = m.relatorio({});
  ok(cg.totais.resultado === 1 && cg.totais.venda === 1 && cg.totais.receita === 17.9 && dir.totais.resultado === 1 && !dir.totais.venda && tudo.totais.resultado === 2, 'pedidos antigos entram na origem deles (parceria-cg: 1 venda; direto: 0)');
  const req = ip => ({ headers: { 'user-agent': 'Mozilla/5.0', 'x-forwarded-for': ip }, socket: {} });
  m.evento('lp', req('10.1.0.1'), 'parceria-cg'); m.evento('lp', req('10.1.0.2'), 'parceria-cg'); m.evento('lp', req('10.1.0.3'));
  await espera(5);
  m.pedido(mk('c', new Date().toISOString(), 'parceria-cg', false));
  cg = m.relatorio({ source: 'parceria-cg', de: dia(), ate: dia() }); dir = m.relatorio({ source: '(direto)', de: dia(), ate: dia() });
  ok(cg.funil.lp === 2 && cg.funil.resultado === 1 && cg.funil.pix === 1 && cg.funil.venda === 0 && dir.funil.lp === 1 && dir.funil.resultado === 0, 'funil por origem: 2 visitas de parceria-cg → 1 resultado; 1 visita direta → 0');
  ok(m.relatorio({ source: 'parceria-cg' }).totais.resultado === 2 && m.relatorio({}).totais.lp === 3, 'pedido novo soma na origem e no total');
  ok(JSON.stringify(m.relatorio({}).origens) === JSON.stringify(['parceria-cg', '(direto)']), 'lista de origens, da que mais traz gente: ' + m.relatorio({}).origens.join(', '));
  ok(Object.keys(m.relatorio({ source: 'nao-existe' }).totais).length === 0, 'origem sem dados: tudo zerado');
  fs.rmSync(tmp, { recursive: true, force: true });
}

// 2. No site de verdade
const login = await fetch(`${BASE}/admin-secret/login`, { method: 'POST', redirect: 'manual', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: 'senha=' + encodeURIComponent(env.ADMIN_PASSWORD) });
const cookie = (login.headers.get('set-cookie') || '').split(';')[0];
const adm = (p, body) => fetch(`${BASE}/admin-secret/api/${p}`, { method: body ? 'POST' : 'GET', headers: { Cookie: cookie, 'X-VC-Admin': '1', 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined }).then(r => r.json());
await adm('config', { paymentMode: 'asaas', asaasEnv: 'producao', asaasKey: '$aact_prod_000TESTE', preco: { por: 12.9, de: 64.5 }, ofertaFim: '' });
const tok = (await adm('config')).asaasWebhookToken || (await adm('config', { gerarWebhookToken: true }), (await adm('config')).asaasWebhookToken);
const totais = async () => (await adm('metricas?de=&ate=')).totais;
const antes = await totais();

const browser = await chromium.launch({ executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome' });
const errs = [];
async function contexto() {
  const ctx = await browser.newContext({ ...devices['Pixel 7'] });
  await ctx.route(/clarity\.ms/, r => r.abort()); // nada de mandar teste para o Clarity de verdade
  return ctx;
}
// Pessoa A: home duas vezes (conta 1), recusa cookies, abre o quiz e começa
let ctx = await contexto(); let pg = await ctx.newPage(); pg.on('pageerror', e => errs.push(String(e)));
await pg.goto(`${BASE}/?utm_source=teste-src&utm_medium=zap`); await pg.waitForSelector('#vcCk'); await pg.reload(); await pg.waitForSelector('#vcCk');
await pg.click('[data-ck=nao]');
await pg.goto(`${BASE}/quiz`); await pg.waitForLoadState('networkidle');
await passarPlano(pg, { vagas: ['Auxiliar administrativo', 'Recepcionista', 'Atendente'] });
await pg.fill('[name=nome]', 'Lucas Pereira Gomes'); await pg.click('#next'); await pg.waitForTimeout(400);
await ctx.close();
// Pessoa B: home, aceita cookies (Clarity bloqueado), vai ao envio de currículo
ctx = await contexto(); pg = await ctx.newPage(); pg.on('pageerror', e => errs.push(String(e)));
await pg.goto(`${BASE}/`); await pg.waitForSelector('#vcCk'); await pg.click('[data-ck=sim]');
await pg.goto(`${BASE}/enviar`); await pg.waitForLoadState('networkidle');
// Pessoa B gera resultado, vê a oferta, clica em pagar, gera o Pix, paga
const ip = () => ({ 'X-Forwarded-For': `10.12.${Math.floor(Math.random() * 250)}.${Math.floor(Math.random() * 250)}` });
const novo = async () => (await (await fetch(`${BASE}/api/analisar`, { method: 'POST', headers: { 'Content-Type': 'application/json', ...ip() }, body: JSON.stringify(sample) })).json()).id;
const id1 = await novo(), id2 = await novo(), id3 = await novo();
await pg.goto(`${BASE}/resultado/${id1}`); await pg.waitForSelector('#pay');
await pg.locator('#liberar').scrollIntoViewIfNeeded(); await pg.waitForTimeout(500);
await pg.click('#pay'); await pg.waitForSelector('#cpf'); await pg.fill('#cpf', '52998224725'); await pg.click('#genPix'); await pg.waitForSelector('.pix', { timeout: 15000 });
const rec = JSON.parse(fs.readFileSync(`${DATA}/results/${id1}.json`, 'utf8'));
await fetch(`${MOCKAS}/__pay/${rec.cobranca.id}`);
await fetch(`${BASE}/api/pagamento/webhook`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'asaas-access-token': tok }, body: JSON.stringify({ event: 'PAYMENT_RECEIVED', payment: { id: rec.cobranca.id, externalReference: id1 } }) });
await pg.waitForSelector('.unlocked', { timeout: 20000 });
// Pessoa C: resultado sem pagar, toca e volta → aviso de saída → clica no botão
await pg.goto(`${BASE}/resultado/${id2}`); // mesma sessão: já pagou, sem aviso
await ctx.close();
ctx = await contexto(); pg = await ctx.newPage(); pg.on('pageerror', e => errs.push(String(e)));
await pg.goto(`${BASE}/privacidade`); await pg.click('[data-ck=nao]').catch(() => {});
await pg.goto(`${BASE}/resultado/${id3}`); await pg.waitForSelector('#pay');
await pg.tap('h1'); await pg.evaluate(() => history.back()); await pg.waitForSelector('.vcs:not([hidden])');
await pg.click('.vcs__cta'); await pg.waitForTimeout(400);
await ctx.close();
// Robô não conta
await fetch(`${BASE}/api/m`, { method: 'POST', headers: { 'Content-Type': 'text/plain', 'User-Agent': 'facebookexternalhit/1.1' }, body: 'lp' });
await espera(500);

const d = await totais();
const dif = k => Math.round(((d[k] || 0) - (antes[k] || 0)) * 100) / 100;
ok(dif('lp') === 2, 'página inicial: 2 pessoas (recarregar não soma, robô não conta) → ' + dif('lp'));
ok(dif('quiz_visto') === 1 && dif('envio_visto') === 1 && dif('quiz_inicio') === 1, 'quiz aberto, envio aberto e quiz começado');
ok(dif('cookies_aviso') === 3 && dif('cookies_sim') === 1 && dif('cookies_nao') === 2, 'cookies: 3 avisos, 1 aceite, 2 recusas');
ok(dif('resultado') === 3 && dif('resultado_visto') === 2 && dif('oferta_vista') >= 1 && dif('clicou_pagar') === 1, 'resultados gerados, vistos, oferta vista e clique em pagar');
ok(dif('pix') === 1 && dif('venda') === 1 && dif('receita') === 12.9, 'Pix gerado, venda e receita (R$ 12,90) → ' + [dif('pix'), dif('venda'), dif('receita')].join(' / '));
ok(dif('saida_vista') === 1 && dif('saida_cta') === 1 && !dif('saida_sair'), 'aviso de saída: visto e clicado');
const met = JSON.parse(fs.readFileSync(path.join(DATA, 'metricas.json'), 'utf8'));
const ts = (await adm('metricas?de=&ate=&source=teste-src')).funil;
ok(ts.lp === 1 && ts.quiz_visto === 1 && ts.quiz_inicio === 1 && ts.cookies_nao === 1 && !ts.envio_visto && ts.resultado === 0, 'API por origem: teste-src tem 1 visita, 1 quiz começado e nada da outra pessoa');
ok(!/Lucas|Gomes|5299|@/.test(JSON.stringify(met)), 'o arquivo de métricas só tem números (nada pessoal)');

// 3. Painel
const pd = await browser.newPage({ viewport: { width: 1280, height: 900 } }); pd.on('pageerror', e => errs.push(String(e)));
await pd.goto(`${BASE}/admin-secret`); await pd.fill('#senha', env.ADMIN_PASSWORD); await pd.click('button[type=submit]');
await pd.click('[data-aba-btn=metricas]'); await pd.waitForSelector('#mtCone g');
const funil = (await pd.textContent('#mtFunil')).replace(/\s+/g, ' ');
ok(/Compraram/.test(funil) && (await pd.locator('.mt-step').count()) === 8, 'aba Métricas: detalhe com 8 passos');
ok((await pd.locator('#mtCone g').count()) === 5 && (await pd.locator('#mtLeg li').count()) === 6 && /Visitas na página inicial/.test(await pd.textContent('#mtLeg')) && /Conversão do funil/.test(await pd.textContent('#mtLeg')), 'desenho do funil: 5 faixas e a legenda com a conversão');
const kpis = (await pd.textContent('#mtKpis')).replace(/\s+/g, ' ');
ok(/Conversão do funil/.test(kpis) && /R\$\s?12,90/.test(kpis), 'aba Métricas: conversão e receita');
ok(/Taxa de upsell/.test(await pd.textContent('#mtUp')) && /Taxa de clique/.test(await pd.textContent('#mtSaida')) && /Taxa de aceite/.test(await pd.textContent('#mtCk')), 'upsell, aviso de saída e cookies com as taxas');
await pd.click('[data-mt=hoje]'); await pd.waitForTimeout(500);
ok((await pd.locator('#mtDias tr').count()) === 1, '"Hoje": uma linha na tabela por dia');
// Período personalizado
const ontemD = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Campo_Grande' }).format(new Date(Date.now() - 86400e3));
const hojeD = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Campo_Grande' }).format(new Date());
await pd.click('[data-mt=pers]');
ok(await pd.isVisible('#mtPers') && (await pd.inputValue('#mtDe')) === hojeD && (await pd.inputValue('#mtAte')) === hojeD, 'Personalizado: abre as datas já preenchidas com o período da tela');
await pd.fill('#mtDe', hojeD); await pd.fill('#mtAte', ontemD); await pd.click('#mtPers button[type=submit]');
ok(/antes da final/.test(await pd.textContent('#mtPersErro')), 'data inicial depois da final: avisa');
await pd.fill('#mtDe', ontemD); await pd.fill('#mtAte', ontemD); await pd.click('#mtPers button[type=submit]'); await pd.waitForTimeout(500);
ok(/Nada neste período/.test(await pd.textContent('#mtDias')) && /Compraram\s*0/.test((await pd.textContent('#mtLeg')).replace(/\s+/g, ' ')), 'período só com ontem: nada no funil');
await pd.fill('#mtAte', hojeD); await pd.click('#mtPers button[type=submit]'); await pd.waitForTimeout(500);
ok((await pd.locator('#mtDias tr').count()) === 1 && /Compraram\s*1/.test((await pd.textContent('#mtLeg')).replace(/\s+/g, ' ')), 'período de ontem a hoje: a venda de hoje aparece');
// Origem
ok((await pd.locator('#mtSrc option[value="teste-src"]').count()) === 1 && (await pd.locator('#mtSrc option[value="(direto)"]').textContent()) === 'Sem UTM (direto)', 'lista de origens com teste-src e "Sem UTM (direto)"');
await pd.selectOption('#mtSrc', 'teste-src'); await pd.waitForTimeout(500);
const legSrc = (await pd.textContent('#mtLeg')).replace(/\s+/g, ' ');
ok(/Visitas na página inicial\s*1(?!\d)/.test(legSrc) && /Compraram\s*0/.test(legSrc) && /^teste-src · /.test(await pd.textContent('#mtDesde')), 'origem teste-src: 1 visita, 0 compras, nome da origem no topo' + (falhas ? ' → ' + legSrc.slice(0, 120) + ' | ' + (await pd.textContent('#mtDesde')).slice(0, 60) : ''));
await pd.locator('#h-met').locator('xpath=ancestor::section').screenshot({ path: `${OUT}/origem-1280.png` });
await pd.reload(); await pd.click('[data-aba-btn=metricas]'); await pd.waitForTimeout(700);
ok((await pd.inputValue('#mtSrc')) === 'teste-src' && await pd.isVisible('#mtPers'), 'origem e período continuam escolhidos ao voltar ao painel');
await pd.selectOption('#mtSrc', ''); await pd.waitForTimeout(300);
await pd.click('[data-mt=tudo]'); await pd.waitForTimeout(400);
ok(!(await pd.isVisible('#mtPers')), 'outro período esconde as datas');
await pd.locator('#h-met').locator('xpath=ancestor::section').screenshot({ path: `${OUT}/funil-1280.png` });
await pd.locator('#aba-metricas').screenshot({ path: `${OUT}/painel-1280.png` });
await pd.setViewportSize({ width: 390, height: 844 }); await pd.waitForTimeout(300);
await pd.selectOption('#mtSrc', 'teste-src'); await pd.click('[data-mt=pers]'); await pd.waitForTimeout(500);
await pd.locator('#h-met').locator('xpath=ancestor::section').screenshot({ path: `${OUT}/funil-390.png` });
await pd.selectOption('#mtSrc', ''); await pd.click('[data-mt="7"]'); await pd.waitForTimeout(300);
ok(!errs.length, 'sem erros de JavaScript' + (errs.length ? ': ' + errs.join(' | ') : ''));
await browser.close();
await adm('config', { paymentMode: 'desligado', asaasEnv: 'sandbox' });
process.exit(falhas ? 1 : 0);
