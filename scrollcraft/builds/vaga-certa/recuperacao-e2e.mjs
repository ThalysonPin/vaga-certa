// Recuperação automática pelo WhatsApp (Evolution simulada) + autorização no quiz.
// Uso: BASE=http://localhost:3002 DATA_DIR=... node recuperacao-e2e.mjs fixtures/sample.json
// Requer: mock-evolution (4900), mock-asaas (4600) e servidor com
//   RECUPERACAO_TICK_MS=250 RECUPERACAO_MINUTO_MS=200 RECUPERACAO_HORA_MS=1500 ASAAS_BASE_URL=http://localhost:4600/v3
import fs from 'node:fs';
import { chromium } from 'playwright-core';
import { semAvisoCookies } from './fixtures/sem-aviso.mjs';
const BASE = process.env.BASE || 'http://localhost:3002', EVO = 'http://localhost:4900', MOCKAS = 'http://localhost:4600';
const env = Object.fromEntries(fs.readFileSync('../../../.env', 'utf8').split('\n').filter(l => l.includes('=')).map(l => [l.split('=')[0], l.slice(l.indexOf('=') + 1)]));
const sample = JSON.parse(fs.readFileSync(process.argv[2], 'utf8'));
let falhas = 0; const ok = (c, m) => { if (!c) falhas++; console.log((c ? 'OK   ' : 'FALHA') + ' ' + m); };
fs.mkdirSync('lab/recuperacao', { recursive: true });
const espera = ms => new Promise(r => setTimeout(r, ms));

const login = await fetch(`${BASE}/admin-secret/login`, { method: 'POST', redirect: 'manual', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: 'senha=' + encodeURIComponent(env.ADMIN_PASSWORD) });
const cookie = (login.headers.get('set-cookie') || '').split(';')[0];
const admRaw = (path, body) => fetch(`${BASE}/admin-secret/api/${path}`, { method: body ? 'POST' : 'GET', headers: { Cookie: cookie, 'X-VC-Admin': '1', 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });
const adm = (path, body) => admRaw(path, body).then(r => r.json());
await adm('config', { paymentMode: 'asaas', asaasEnv: 'producao', asaasKey: '$aact_prod_000TESTE', preco: { por: 12.9, de: 64.5 }, ofertaFim: '' });
const tok = (await adm('config')).asaasWebhookToken || (await adm('config', { gerarWebhookToken: true }), (await adm('config')).asaasWebhookToken);
const evoLog = async () => (await fetch(`${EVO}/__log`)).json();

const ipf = () => ({ 'X-Forwarded-For': `10.7.${Math.floor(Math.random() * 250)}.${Math.floor(Math.random() * 250)}` });
// Sem o e-mail do exemplo: com ele, todos os pedidos seriam da mesma pessoa.
const novo = async extra => (await (await fetch(`${BASE}/api/analisar`, { method: 'POST', headers: { 'Content-Type': 'application/json', ...ipf() }, body: JSON.stringify({ ...sample, email: '', ...extra }) })).json()).id;
const pix = async id => (await fetch(`${BASE}/api/checkout/${id}`, { method: 'POST', headers: { 'Content-Type': 'application/json', ...ipf() }, body: '{"cpf":"52998224725"}' })).json();
const pagar = async id => {
  const rec = JSON.parse(fs.readFileSync(`${process.env.DATA_DIR}/results/${id}.json`, 'utf8'));
  await fetch(`${MOCKAS}/__pay/${rec.cobranca.id}`);
  return fetch(`${BASE}/api/pagamento/webhook`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'asaas-access-token': tok }, body: JSON.stringify({ event: 'PAYMENT_RECEIVED', payment: { id: rec.cobranca.id, externalReference: id } }) });
};
const rec = id => JSON.parse(fs.readFileSync(`${process.env.DATA_DIR}/results/${id}.json`, 'utf8'));
const para = (log, fone) => log.filter(x => x.number === fone);

// ---------------------------------------------------------------- painel / validações
let r = await admRaw('recuperacao', { ativo: true });
ok(r.status === 400 && /Preencha o endereço/.test((await r.json()).erro), 'não liga sem endereço, instância e chave');
ok((await admRaw('recuperacao', { url: 'evolution sem http' })).status === 400, 'endereço inválido é recusado');
ok((await admRaw('recuperacao', { msg: { resultado: 'Oi {nome}, sem link' } })).status === 400, 'mensagem sem {link} é recusada');
ok((await admRaw('recuperacao', { horaIni: 20, horaFim: 8 })).status === 400, 'horário de fim antes do início é recusado');
ok((await adm('recuperacao')).config.somentePix === true, 'padrão: recuperação só para quem gerou Pix e não pagou');
let c = (await adm('recuperacao', { url: EVO + '/', instancia: 'vc', apiKey: 'evo-teste', minutos: 5, horas: 4, horaIni: 0, horaFim: 24, lembrete: true })).config;
ok(c.url === EVO && c.apiKeyMasked && !JSON.stringify(c).includes('evo-teste') && !c.ativo, 'configuração salva (chave só mascarada na resposta, ainda desligada)');
ok((await adm('recuperacao/testar', {})).ok, 'testar conexão: instância aberta');
await fetch(`${EVO}/__estado?s=close`);
r = await adm('recuperacao/testar', {});
ok(!r.ok && /close/.test(r.erro), 'testar conexão com WhatsApp desconectado explica o estado: ' + r.erro);
await fetch(`${EVO}/__estado?s=open`);
await adm('recuperacao', { apiKey: 'chave-errada' });
r = await adm('recuperacao/testar', {});
ok(!r.ok && /401/.test(r.erro), 'chave errada: ' + r.erro);
await adm('recuperacao', { apiKey: 'evo-teste' });
ok(!(await adm('recuperacao/enviar-teste', { numero: '123' })).ok, 'mensagem de teste com número inválido é recusada');
r = await adm('recuperacao/enviar-teste', { numero: '(67) 98888-7777' });
let log = await evoLog();
ok(r.ok && log.length === 1 && log[0].number === '5567988887777' && /^\[Teste da Vaga Certa\]/.test(log[0].text) && /gerou o Pix de/.test(log[0].text), 'só Pix pendente: mensagem de teste usa o texto do Pix e chega no número com 55 + DDD');
// O restante cobre o modo "todos que não pagaram" (resultado e lembrete). O modo só Pix, com a conferência
// no gateway antes de enviar, é coberto em tests/recuperacao.test.js.
await adm('recuperacao', { somentePix: false });
r = await adm('recuperacao/enviar-teste', { numero: '(67) 98888-7777' });
log = await evoLog();
ok(r.ok && log.length === 2 && /de 41 para 92/.test(log[1].text), 'todos que não pagaram: mensagem de teste usa o texto do resultado');

// ---------------------------------------------------------------- pedidos
const antigo = await novo({ whatsapp: '67911110001' }); // antes de ligar: nunca recebe
await espera(400);
c = (await adm('recuperacao', { ativo: true })).config;
ok(c.ativo && c.desde, 'recuperação ligada em ' + c.desde);
const A = await novo({ nome: 'ana maria souza', whatsapp: '67911110002' }); // sem Pix: "resultado" + lembrete
const B = await novo({ whatsapp: '', email: 'b@exemplo.com' }); // sem WhatsApp: nada
const C = await novo({ whatsapp: '67911110004' }); await pix(C); // Pix pendente: "pix" + lembrete
const D = await novo({ whatsapp: '67911110005' }); await pix(D); await pagar(D); // pagou logo: nada
const F = await novo({ whatsapp: '11900000000' }); // número sem WhatsApp: 3 tentativas e para
ok(rec(A).contatoWhats === true && !rec(B).contatoWhats, 'pedido com WhatsApp entra na recuperação; sem WhatsApp, não');
ok(rec(D).pago, 'pedido D pago antes da 1ª mensagem');

await espera(4500);
log = await evoLog();
const ma = para(log, '5567911110002'), mc = para(log, '5567911110004');
ok(ma.length >= 1 && /Oi, Ana!/.test(ma[0].text) && ma[0].text.includes(`/resultado/${A}`) && /R\$ 12,90/.test(ma[0].text) && /acaba em breve/.test(ma[0].text), '1ª mensagem (resultado) com nome, link e preço');
ok(mc.length >= 1 && /gerou o Pix de R\$ 12,90/.test(mc[0].text) && mc[0].text.includes(`/resultado/${C}`), '1ª mensagem de quem gerou o Pix fala do Pix pendente');
ok(!para(log, '5567911110001').length, 'pedido de antes de ligar não recebe nada');
ok(!para(log, '5567911110003').length, 'sem WhatsApp não recebe nada');
ok(!para(log, '5567911110005').length, 'quem pagou não recebe nada');
const gaps = log.slice(2).map(x => Date.parse(x.em)).sort().map((t, i, a) => i ? t - a[i - 1] : 999).slice(1);
ok(gaps.every(g => g >= 170), 'uma mensagem por vez, com intervalo mínimo (' + gaps.join(', ') + ' ms)');

await espera(5000);
log = await evoLog();
const ma2 = para(log, '5567911110002'), mc2 = para(log, '5567911110004');
ok(ma2.length === 2 && /continua guardado/.test(ma2[1].text) && ma2[1].text.includes(`/resultado/${A}`), 'lembrete chega horas depois (A)');
ok(mc2.length === 2, 'lembrete também para quem gerou o Pix (C)');
let rel = (await adm('recuperacao')).relatorio;
ok(rel.falhas === 3 && rel.naFila === 0 && rel.itens.filter(i => !i.ok).every(i => /não tem WhatsApp/.test(i.erro)), 'número sem WhatsApp: 3 tentativas registradas como falha (' + rel.falhas + ')');
await espera(1500);
log = await evoLog();
ok(para(log, '5567911110002').length === 2 && para(log, '5567911110004').length === 2 && (await adm('recuperacao')).relatorio.falhas === 3, 'nada é enviado de novo depois do lembrete nem depois das 3 falhas');
ok(rel.pessoas === 2 && rel.enviadas === 4 && rel.pagaram === 0, `relatório: ${rel.pessoas} pessoas, ${rel.enviadas} mensagens, ${rel.pagaram} pagaram`);
await pagar(C);
rel = (await adm('recuperacao')).relatorio;
ok(rel.pagaram === 1 && rel.itens.some(i => i.id === C && i.pagou), 'quem paga depois da mensagem conta como recuperado');

// Pagou entre a 1ª mensagem e o lembrete: não recebe o lembrete
await adm('recuperacao', { horas: 70 });
const G = await novo({ whatsapp: '67911110006' });
await espera(2500);
ok(para(await evoLog(), '5567911110006').length === 1, '1ª mensagem enviada para G');
await pix(G); await pagar(G); await adm('recuperacao', { horas: 4 });
await espera(2500);
ok(para(await evoLog(), '5567911110006').length === 1, 'G pagou depois da 1ª: o lembrete não sai');

// Fora do horário: espera
const h = +new Intl.DateTimeFormat('en-GB', { timeZone: 'America/Campo_Grande', hour: '2-digit', hourCycle: 'h23' }).format(new Date());
await adm('recuperacao', h < 23 ? { horaIni: h + 1, horaFim: 24 } : { horaIni: 0, horaFim: 23 });
const H = await novo({ whatsapp: '67911110007' });
await espera(2000);
ok(!para(await evoLog(), '5567911110007').length, 'fora do horário escolhido não envia');
await adm('recuperacao', { horaIni: 0, horaFim: 24 });
await espera(2000);
ok(para(await evoLog(), '5567911110007').length === 1, 'quando entra no horário, envia');

// Uma pessoa com vários resultados. Com o lembrete desligado e 60 min de espera, dá tempo de montar os casos.
const naFila = async () => (await adm('recuperacao')).relatorio.naFila;
await adm('recuperacao', { lembrete: false, minutos: 60 });
ok(await naFila() === 0, 'antes dos casos com vários resultados, ninguém na fila');
const K1 = await novo({ whatsapp: '67911110010', email: 'kelly@pessoa.test' }); await pix(K1);
const K2 = await novo({ whatsapp: '+55 67 91111-0010' }); // só o WhatsApp em comum
const K3 = await novo({ whatsapp: '67911110011', email: 'KELLY@pessoa.test' }); await pix(K3); // só o e-mail em comum
ok(await naFila() === 1, '3 resultados da mesma pessoa contam como 1 na fila do painel');
await pagar(K3);
ok(rec(K3).pago && !rec(K1).pago && !rec(K2).pago && await naFila() === 0, 'pagou um dos três: a pessoa sai da fila');
const L1 = await novo({ whatsapp: '67911110012' }); await pix(L1);
const L2 = await novo({ whatsapp: '67911110012' });
ok(await naFila() === 1, '2 resultados sem pagar contam como 1 na fila');
await adm('recuperacao', { lembrete: true, minutos: 5 });
await espera(9000);
log = await evoLog();
ok(!para(log, '5567911110010').length && !para(log, '5567911110011').length, '3 resultados e 1 pago: nenhum lembrete dos outros dois');
const ml = para(log, '5567911110012');
ok(ml.length === 2 && ml.every(x => x.text.includes(`/resultado/${L2}`)) && /continua guardado/.test(ml[1].text), `2 resultados sem pagar: uma sequência só, a do mais recente (${ml.length} mensagens)`);

// "Parar avisos" no painel: a pessoa sai da recuperação
const J = await novo({ whatsapp: '67911110009' });
await adm(`resultados/${J}/sem-whats`, {});
await espera(2000);
ok(!para(await evoLog(), '5567911110009').length && rec(J).contatoWhats === false, '"Parar avisos": não envia');

// Desligar: nada mais sai
await adm('recuperacao', { ativo: false });
const I = await novo({ whatsapp: '67911110008' });
await espera(2000);
ok(!para(await evoLog(), '5567911110008').length, 'desligada: não envia');

// Texto personalizado + volta ao padrão
c = (await adm('recuperacao', { msg: { resultado: 'Olá {nome}! Seu link: {link} ({preco}) {nota}' } })).config;
ok(c.msg.resultado.startsWith('Olá {nome}'), 'texto personalizado salvo');
c = (await adm('recuperacao', { msg: { resultado: '' } })).config;
ok(c.msg.resultado === c.padrao.resultado, 'texto vazio volta ao padrão');

// ---------------------------------------------------------------- painel no navegador
const browser = semAvisoCookies(await chromium.launch({ executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome' }));
const pg = await browser.newPage({ viewport: { width: 1280, height: 900 } });
const errs = []; pg.on('pageerror', e => errs.push(String(e)));
await pg.goto(`${BASE}/admin-secret`); await pg.fill('#senha', env.ADMIN_PASSWORD); await pg.click('button[type=submit]'); await pg.click('[data-aba-btn=recuperacao]');
await pg.waitForFunction(() => document.getElementById('evInst').value === 'vc');
ok(/Desligada/.test(await pg.textContent('#evEstado')) && /evo-test|Chave salva/.test(await pg.textContent('#evKeyInfo')), 'painel mostra estado e chave mascarada');
ok(await pg.locator('#evLista tr').count() >= 8, 'painel lista os envios (' + await pg.locator('#evLista tr').count() + ' linhas)');
await pg.click('#evTestar'); await pg.waitForFunction(() => /Conectado|Evolution/.test(document.getElementById('evMsg').textContent));
ok(/Conectado/.test(await pg.textContent('#evMsg')), 'botão testar: ' + await pg.textContent('#evMsg'));
await pg.click('#evLigar'); await pg.waitForFunction(() => /Ligada/.test(document.getElementById('evEstado').textContent));
ok(/Desligar/.test(await pg.textContent('#evLigar')), 'botão liga e vira "Desligar"');
await pg.click('#evLigar'); await pg.waitForFunction(() => /Desligada/.test(document.getElementById('evEstado').textContent));
await pg.locator('#recuperacao').screenshot({ path: 'lab/recuperacao/painel.png' });
// Oferta por tempo no painel
const amanha = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Campo_Grande' }).format(new Date(Date.now() + 864e5));
await pg.click('[data-aba-btn=pagamento]'); await pg.fill('#ofertaFim', amanha); await pg.click('#savePromo');
await pg.waitForFunction(() => /até \d\d\/\d\d\/\d{4}/.test(document.getElementById('promoInfo').textContent));
ok(true, 'painel da oferta: ' + await pg.textContent('#promoInfo'));
await pg.fill('#ofertaFim', ''); await pg.click('#savePromo'); await pg.waitForFunction(() => /em breve/.test(document.getElementById('promoInfo').textContent));

ok(!errs.length, 'sem erros de JavaScript' + (errs.length ? ': ' + errs.join(' | ') : ''));
await browser.close();

await adm('recuperacao', { ativo: false, url: '', instancia: '', clearApiKey: true });
await adm('config', { paymentMode: 'desligado', asaasEnv: 'sandbox', preco: { por: 12.9, de: 64.5 }, ofertaFim: '' });
process.exit(falhas ? 1 : 0);
