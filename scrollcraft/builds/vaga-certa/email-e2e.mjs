// E-mail: conta de envio (SMTP), campanhas, descadastro e recuperação por e-mail.
// Uso: BASE=http://localhost:3002 DATA_DIR=... node email-e2e.mjs fixtures/sample.json
// Requer: mock-smtp (4950/4951), mock-asaas (4600) e o servidor com os mesmos RECUPERACAO_* de recuperacao-e2e.mjs.
import fs from 'node:fs';
import { chromium } from 'playwright-core';
const BASE = process.env.BASE || 'http://localhost:3002', SMTP = 'http://localhost:4951', MOCKAS = 'http://localhost:4600';
const env = Object.fromEntries(fs.readFileSync('../../../.env', 'utf8').split('\n').filter(l => l.includes('=')).map(l => [l.split('=')[0], l.slice(l.indexOf('=') + 1)]));
const sample = JSON.parse(fs.readFileSync(process.argv[2], 'utf8'));
let falhas = 0; const ok = (c, m) => { if (!c) falhas++; console.log((c ? 'OK   ' : 'FALHA') + ' ' + m); };
const espera = ms => new Promise(r => setTimeout(r, ms));
const ate = async (f, ms = 15000) => { const fim = Date.now() + ms; let v; while (!(v = await f()) && Date.now() < fim) await espera(150); return v; };
fs.mkdirSync('lab/email', { recursive: true });
await fetch(`${SMTP}/__zera`);

const login = await fetch(`${BASE}/admin-secret/login`, { method: 'POST', redirect: 'manual', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: 'senha=' + encodeURIComponent(env.ADMIN_PASSWORD) });
const cookie = (login.headers.get('set-cookie') || '').split(';')[0];
const raw = (path, body) => fetch(`${BASE}/admin-secret/api/${path}`, { method: body ? 'POST' : 'GET', headers: { Cookie: cookie, 'X-VC-Admin': '1', 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });
const adm = (path, body) => raw(path, body).then(r => r.json());
const log = async () => (await fetch(`${SMTP}/__log`)).json();
const para = async e => (await log()).filter(x => x.para === e);
const ip = () => ({ 'Content-Type': 'application/json', 'X-Forwarded-For': `10.8.${Math.floor(Math.random() * 250)}.${Math.floor(Math.random() * 250)}` });
const novo = async extra => (await (await fetch(`${BASE}/api/analisar`, { method: 'POST', headers: ip(), body: JSON.stringify({ ...sample, whatsapp: '', ...extra }) })).json()).id;
const pix = id => fetch(`${BASE}/api/checkout/${id}`, { method: 'POST', headers: ip(), body: '{"cpf":"52998224725"}' }).then(r => r.json());
const rec = id => JSON.parse(fs.readFileSync(`${process.env.DATA_DIR}/results/${id}.json`, 'utf8'));
const estado = () => fs.readFileSync(`${process.env.DATA_DIR}/email.json`, 'utf8');
const camp = async id => (await adm('email')).campanhas.find(c => !id || c.id === id);
const texto = { assunto: '{nome}, novidade', texto: 'Oi, {nome}!\n\nVeja <b>isto</b>: {link}', botao: { texto: 'Abrir', url: '{link}' } };

// ---------------------------------------------------------------- conta de envio
ok((await fetch(`${BASE}/admin-secret/api/email`)).status === 401, 'sem login, a API de e-mail não abre');
ok((await raw('email/recuperacao', { ativo: true })).status === 400, 'recuperação não liga sem conta de envio');
ok((await raw('email/campanhas', { ...texto, publico: 'todos', total: 1 })).status === 400, 'campanha não sai sem conta de envio');
ok((await raw('email', { host: 'http://smtp.x.com' })).status === 400, 'servidor SMTP inválido é recusado');
ok((await raw('email', { deEmail: 'nao-e-email' })).status === 400, 'remetente inválido é recusado');
let j = await adm('email', { host: 'localhost', port: 4950, usuario: 'vc', senha: 'errada', deNome: 'Vaga Certa', deEmail: 'contato@vaga.test', responder: 'ajuda@vaga.test', porMinuto: 60, porDia: 0 });
ok(j.config.pronto && j.config.temSenha && !JSON.stringify(j).includes('errada'), 'conta salva e a senha nunca volta para o painel');
let r = await adm('email/testar', {});
ok(!r.ok && /usuário ou a senha/.test(r.erro), 'senha errada é explicada: ' + r.erro);
j = await adm('email', { host: 'outro.test' });
ok(!j.config.temSenha, 'trocar de servidor sem a senha apaga a senha antiga');
await adm('email', { host: 'localhost', senha: 'smtp-teste' });
ok((await adm('email/testar', {})).ok, 'testar conexão funciona');

// ---------------------------------------------------------------- campanhas
const A = await novo({ nome: 'ana maria souza', email: 'Ana@pessoa.test' });
const A2 = await novo({ nome: 'ana maria souza', email: 'ana@pessoa.test' }); // mesma pessoa, segundo pedido
const B = await novo({ nome: 'bruno lima', email: 'bruno@pessoa.test' });
const C = await novo({ nome: 'http://golpe.test Silva', email: 'carla@pessoa.test' });
const D = await novo({ nome: 'davi rocha', email: 'davi@pessoa.test' });
const F = await novo({ nome: 'fabio reis', email: 'recusa@pessoa.test' });
const G = await novo({ nome: 'gabi alves', email: 'depois@pessoa.test' });
await novo({ nome: 'sem email', email: '', whatsapp: '67911112222' });
await adm(`resultados/${A}/pago`, { pago: true });
ok(await ate(async () => (await para('ana@pessoa.test')).length === 1) && (await para('ana@pessoa.test'))[0].assunto === 'Ana, seu currículo está liberado', 'liberar no painel manda o link por e-mail');
await fetch(`${SMTP}/__zera`);
j = await adm('email');
ok(j.contagem.todos === 6 && j.contagem.compraram === 1 && j.contagem['nao-compraram'] === 5, `públicos contam pessoas, não pedidos (${JSON.stringify(j.contagem)})`);

for (const [b, m] of [[{ ...texto, assunto: '' }, 'sem assunto'], [{ ...texto, texto: ' ' }, 'sem mensagem'], [{ ...texto, botao: { texto: 'x', url: 'javascript:alert(1)' } }, 'com link perigoso no botão'], [{ ...texto, botao: { texto: 'x', url: '' } }, 'com botão sem link'], [{ ...texto, publico: 'outro' }, 'com público desconhecido']])
  ok((await raw('email/campanhas', { publico: 'todos', total: 6, ...b })).status === 400, 'campanha recusada ' + m);
r = await adm('email/campanha/previa', texto);
ok(r.assunto === 'Teste, novidade' && /&lt;b&gt;isto&lt;\/b&gt;/.test(r.html) && /Não quero mais receber/.test(r.html), 'prévia troca o nome, não aceita HTML e tem o descadastro');
ok((await adm('email/campanha/enviar-teste', { ...texto, para: 'eu@vaga.test' })).ok && (await para('eu@vaga.test'))[0].assunto === 'Teste, novidade', 'e-mail de teste chega');
r = await raw('email/campanhas', { ...texto, publico: 'todos', total: 99 });
ok(r.status === 409 && (await r.json()).total === 6 && !(await adm('email')).campanhas.length, 'número de pessoas diferente do confirmado: não envia');

// Dados apagados e descadastro entre a criação e o envio: ninguém recebe. Limite de 24 h segura a campanha.
await adm('email', { porDia: 1 });
j = await adm('email/campanhas', { ...texto, publico: 'todos', total: 6 });
const id1 = j.campanhas[0].id;
await espera(1200);
ok((await log()).length === 1 && (await adm('email')).noLimite, 'limite em 24 h segura a campanha');
ok((await raw('email/campanhas', { ...texto, publico: 'todos', total: 6 })).status === 409, 'mesma campanha duas vezes é recusada');
await adm(`resultados/${B}/apagar`, {});
await adm(`resultados/${D}/sem-whats`, {});
await adm('email', { porDia: 0 });
await ate(async () => (await camp(id1)).status === 'concluida');
let c = await camp(id1);
ok(c.status === 'concluida' && c.enviados === 3 && c.falhas === 1 && c.pulados === 2, `campanha termina: ${c.enviados} enviados, ${c.falhas} falha, ${c.pulados} pulados`);
ok((await para('ana@pessoa.test')).length === 1, 'quem tem dois pedidos recebe uma vez');
ok(!(await para('bruno@pessoa.test')).length, 'quem pediu para apagar os dados não recebe');
ok(!(await para('davi@pessoa.test')).length, '"Parar avisos" no painel também para os e-mails');
ok(/550/.test(c.exemploFalha), 'endereço recusado vira falha com o motivo');
ok((await para('depois@pessoa.test')).length === 1, 'servidor que pede para esperar: tenta de novo e chega');
const mAna = (await para('ana@pessoa.test'))[0], mC = (await para('carla@pessoa.test'))[0];
ok(mAna.assunto === 'Ana, novidade' && mAna.texto.includes(`/resultado/${A2}`) && mAna.html.includes(`/resultado/${A2}`), 'nome e link do pedido mais recente');
ok(/Vaga Certa <contato@vaga\.test>/.test(mAna.from.replace(/"/g, '')) && mAna.responder.includes('ajuda@vaga.test'), 'remetente e e-mail de resposta certos');
ok(!/golpe\.test/.test(mC.texto + mC.html + mC.assunto), 'nome digitado como link não vira link no e-mail');
ok(!/pessoa\.test/.test(estado()), 'email.json não guarda nenhum endereço');

// Servidor fora do ar: pausa sem queimar a lista, e continua depois.
await fetch(`${SMTP}/__fora?s=1`);
j = await adm('email/campanhas', { ...texto, assunto: 'Segunda', publico: 'compraram', total: 1 });
const id2 = j.campanhas[0].id;
await ate(async () => (await camp(id2)).status === 'pausada');
c = await camp(id2);
ok(c.status === 'pausada' && c.naFila === 1 && !c.falhas && /senha/.test(c.erro), 'senha recusada pausa a campanha e mantém a fila');
await fetch(`${SMTP}/__fora?s=0`);
await adm(`email/campanhas/${id2}/continuar`, {});
await ate(async () => (await camp(id2)).status === 'concluida');
ok((await para('ana@pessoa.test')).length === 2 && (await camp(id2)).enviados === 1, 'continuar envia quem faltava');
await adm('email', { porDia: 1 });
j = await adm('email/campanhas', { ...texto, assunto: 'Terceira', publico: 'compraram', total: 1 });
await adm(`email/campanhas/${j.campanhas[0].id}/cancelar`, {});
await adm('email', { porDia: 0 }); await espera(800);
ok((await camp(j.campanhas[0].id)).status === 'cancelada' && (await para('ana@pessoa.test')).length === 2, 'campanha cancelada não envia');

// ---------------------------------------------------------------- descadastro
const link = mC.sair.replace(/[<>]/g, '');
ok(/^http.*\/sair-email\?t=[0-9a-f]{64}$/.test(link) && !/carla/.test(link) && mC.umClique === 'List-Unsubscribe=One-Click' && mC.html.includes(link) && mC.texto.includes(link), 'link de descadastro no cabeçalho, no HTML e no texto, sem o e-mail nele');
r = await fetch(link);
ok(r.status === 200 && /Parar de receber/.test(await r.text()) && (await adm('email')).contagem.todos === 4, 'abrir o link só pergunta, não descadastra');
ok((await fetch(link.slice(0, -1) + (link.endsWith('0') ? '1' : '0'), { method: 'POST' })).status === 400, 'link adulterado é recusado');

const browser = await chromium.launch({ executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome' });
const erros = [];
let pg = await browser.newPage({ viewport: { width: 375, height: 740 } });
await pg.goto(link); await pg.screenshot({ path: 'lab/email/sair.png' });
await pg.click('button[type=submit]'); await pg.waitForSelector('text=Pronto, você saiu da lista');
ok((await adm('email')).saidas === 2 && (await adm('email')).contagem.todos === 3, 'botão descadastra e a pessoa sai dos públicos');
const anaSair = mAna.sair.replace(/[<>]/g, '');
ok((await fetch(anaSair, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: 'List-Unsubscribe=One-Click' })).status === 200 && (await adm('email')).contagem.compraram === 0, 'descadastro de um clique do Gmail funciona');
await pg.close();

// ---------------------------------------------------------------- recuperação por e-mail
await adm('config', { paymentMode: 'asaas', asaasEnv: 'producao', asaasKey: '$aact_prod_000TESTE', preco: { por: 12.9, de: 64.5 }, ofertaFim: '' });
r = (await adm('email')).recuperacao;
ok(r.somentePix === true && !r.ativo, 'padrão: desligada e só Pix pendente');
const antigo = await novo({ email: 'antigo@pessoa.test' }); await pix(antigo); await espera(300);
await adm('email/recuperacao', { ativo: true, minutos: 5, horas: 4, horaIni: 0, horaFim: 24, lembrete: true });
const P = await novo({ nome: 'paula dias', email: 'paula@pessoa.test' }); await pix(P);
const Q = await novo({ email: 'soresultado@pessoa.test' });
const R = await novo({ email: 'pagou@pessoa.test' }); await pix(R); await fetch(`${MOCKAS}/__pay/${rec(R).cobranca.id}`); // pagou, webhook atrasado
const X = await novo({ email: 'carla@pessoa.test' }); await pix(X); // já se descadastrou
// Uma pessoa com vários resultados: 3 com 1 pago, e 2 sem pagar.
const K = []; for (let i = 0; i < 3; i++) K.push(await novo({ email: 'kelly@pessoa.test' }));
await adm(`resultados/${K[2]}/pago`, { pago: true }); await pix(K[0]); await pix(K[1]);
const L1 = await novo({ email: 'lia@pessoa.test' }), L2 = await novo({ email: 'LIA@pessoa.test' }); await pix(L1); await pix(L2);
await ate(async () => (await para('paula@pessoa.test')).length);
await espera(3000);
const mp = await para('paula@pessoa.test');
ok(mp.length === 1 && mp[0].assunto === 'Paula, falta só o Pix do seu currículo' && /R\$ 12,90/.test(mp[0].texto) && mp[0].html.includes(`/resultado/${P}`) && mp[0].sair, 'Pix pendente recebe um e-mail com preço, link e descadastro');
ok(!(await para('soresultado@pessoa.test')).length, 'quem não gerou Pix não recebe');
ok(!(await para('pagou@pessoa.test')).length, 'gateway diz que pagou: não envia, mesmo sem webhook');
ok((await para('carla@pessoa.test')).length === 1, 'quem se descadastrou não recebe recuperação');
ok(!(await para('antigo@pessoa.test')).length, 'pedido de antes de ligar não recebe');
ok(rec(K[2]).pago && !(await para('kelly@pessoa.test')).some(m => /falta só o Pix/.test(m.assunto)), '3 resultados e 1 pago: nenhum lembrete dos outros dois');
const lia = await para('lia@pessoa.test');
ok(lia.length === 1 && lia[0].html.includes(`/resultado/${L2}`), '2 resultados com Pix pendente: um e-mail só, o do mais recente');
await adm('email/recuperacao', { somentePix: false });
await ate(async () => (await para('soresultado@pessoa.test')).length >= 2, 20000);
const mq = await para('soresultado@pessoa.test');
ok(mq.length === 2 && /currículo ficou pronto/.test(mq[0].assunto) && /ainda está parado/.test(mq[1].assunto), 'todos que não pagaram: resultado e depois lembrete');
ok(mq.concat(mp).every(m => !/\{\w+\}|undefined/.test(m.assunto + m.texto + m.html) && m.html.indexOf('border-radius:999px') < m.html.search(/responda este e-mail/i)), 'nenhuma marca sobra no texto e o botão vem antes da despedida');
ok(mq.concat(mp).every(m => m.html.includes('/reembolso"') && /100% do seu dinheiro/.test(m.texto) && !/7 dias|Promoção/.test(m.texto + m.assunto)), 'todos falam da garantia com o link das condições; sem promoção ativa, nada de promoção');
const fimPromo = new Date(Date.now() + 3 * 864e5).toISOString().slice(0, 10);
await adm('config', { ofertaFim: fimPromo, ofertaNome: 'Promoção de Natal', ofertaManter: true });
await adm('email/recuperacao/enviar-teste', { para: 'teste@pessoa.test' });
ok((await para('teste@pessoa.test')).every(m => m.assunto.includes('Promoção de Natal até ' + fimPromo.slice(8) + '/' + fimPromo.slice(5, 7)) && m.texto.includes('preço garantido até ' + fimPromo.split('-').reverse().join('/'))), 'com promoção ativa, assunto e texto trazem o nome e a data dela');
ok((await para('teste@pessoa.test')).length === 3, 'o teste manda um e-mail de cada tipo em uso');
await adm('email/recuperacao', { ativo: false });
j = await adm('email');
ok(j.relatorioRecuperacao.pessoas >= 2 && !j.recuperacao.ativo, 'relatório da recuperação conta os envios');
ok((await adm('recuperacao')).relatorio.enviadas === 0, 'a recuperação do WhatsApp não foi tocada');

// ---------------------------------------------------------------- link do currículo depois de pagar
await fetch(`${SMTP}/__zera`);
const pagar = id => fetch(`${MOCKAS}/__pay/${rec(id).cobranca.id}`);
const cel = await browser.newContext({ viewport: { width: 390, height: 844 }, permissions: ['clipboard-read', 'clipboard-write'] });
pg = await cel.newPage(); pg.on('pageerror', e => erros.push(e.message));
const txt = sel => pg.textContent(sel).then(t => t.replace(/\s+/g, ' '));
const gerarPix = async id => {
  await pg.goto(`${BASE}/resultado/${id}`); await pg.click('#pay'); await pg.fill('#cpf', '529.982.247-25'); await pg.press('#cpf', 'Enter');
  await pg.waitForSelector('.pix .keep');
};
const E = await novo({ nome: 'edu prado', email: 'edu@pessoa.test', whatsapp: '(67) 99999-8888' });
await gerarPix(E);
let t = await txt('.pix');
ok(/nesta página/.test(t) && /o link chega no seu e-mail \(edu•••@pessoa\.test/.test(t) && /o link vai para o seu e-mail/.test(t), 'tela do Pix: avisa que o resultado fica nesta página e vai por e-mail');
ok(!/99999/.test(JSON.stringify(await (await fetch(`${BASE}/api/resultado/${E}`)).json())), 'antes de pagar, o WhatsApp continua fora da API');
const zap = async id => { const x = await fetch(`${BASE}/resultado/${id}/whatsapp`, { redirect: 'manual' }); return { status: x.status, url: x.headers.get('location') || '' }; };
let z = await zap(E);
ok(z.status === 303 && z.url.startsWith('https://wa.me/5567999998888?text=') && decodeURIComponent(z.url).includes(`/resultado/${E}`), '"Mandar no meu WhatsApp" abre a conversa da própria pessoa com o link');
ok(await pg.getAttribute('.pix .keep a', 'href') === `/resultado/${E}/whatsapp`, 'botão do WhatsApp na tela do Pix');
await pg.click('[data-copiar-link]');
ok(await ate(async () => await pg.evaluate(() => navigator.clipboard.readText()) === `${BASE}/resultado/${E}`), '"Copiar link" copia o endereço do resultado');
ok(await pg.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'tela do Pix sem rolagem lateral em 390 px');
await pg.locator('.pix').screenshot({ path: 'lab/email/pix-390.png' });
await pagar(E);
await pg.waitForSelector('.unlocked .keep', { timeout: 20000 });
ok(await ate(async () => (await para('edu@pessoa.test')).length === 1), 'pagamento confirmado: o e-mail sai na hora');
let m1 = (await para('edu@pessoa.test'))[0];
ok(m1.assunto === 'Edu, seu currículo está liberado' && m1.html.includes(`/resultado/${E}`) && /Baixar meu currículo/.test(m1.html) && !/\{\w+\}|undefined/.test(m1.texto + m1.html), 'e-mail com o nome, o botão e o link');
await fetch(`${BASE}/api/checkout/${E}/status`); await espera(1500);
ok((await para('edu@pessoa.test')).length === 1, 'não repete o e-mail');
ok(/Também enviamos o link para edu•••@pessoa\.test/.test(await txt('.unlocked')) && /Seu acesso é vitalício/.test(await txt('.unlocked')) && await pg.locator('.unlocked [data-copiar-link]').count() === 1 && await pg.locator('.unlocked .keep a').count() === 1, 'tela de quem pagou: e-mail enviado, copiar link e WhatsApp');
await pg.locator('.unlocked').screenshot({ path: 'lab/email/pago-390.png' });

// Quem não deu e-mail no questionário escreve na tela do Pix; o currículo não muda.
const N = await novo({ nome: 'nina reis', email: '', whatsapp: '67 98888-7777' });
await gerarPix(N);
await pg.locator('.pix').screenshot({ path: 'lab/email/pix-form-390.png' });
await pg.fill('#keepEmail', 'nina@'); await pg.click('form[data-email] button');
ok(/Confira o e-mail/.test(await txt('.keep__msg')), 'e-mail incompleto é recusado');
await pg.fill('#keepEmail', 'Nina@pessoa.test'); await pg.click('form[data-email] button');
await pg.waitForSelector('text=E-mail salvo.');
ok(rec(N).entregaPara === 'nina@pessoa.test' && rec(N).pessoal.email === '' && /nin•••@pessoa\.test/.test(await txt('.pix .keep')), 'e-mail guardado só para a entrega, fora do currículo');
await pg.locator('.pix').screenshot({ path: 'lab/email/pix-sem-email-390.png' });
await pagar(N);
ok(await ate(async () => (await para('nina@pessoa.test')).length === 1, 20000), 'o link chega no e-mail escrito na tela do Pix');

// Outro e-mail depois de pagar, com limite de envios.
const outro = (id, email) => fetch(`${BASE}/api/resultado/${id}/email`, { method: 'POST', headers: ip(), body: JSON.stringify({ email }) });
ok((await outro(N, 'x')).status === 400, 'API recusa e-mail inválido');
ok((await outro(N, 'nina2@pessoa.test')).status === 200 && await ate(async () => (await para('nina2@pessoa.test')).length === 1), 'quem já pagou pode receber em outro e-mail');
await outro(N, 'nina3@pessoa.test'); await outro(N, 'nina3@pessoa.test');
ok((await outro(N, 'nina4@pessoa.test')).status === 429, 'depois de 3 reenvios, não envia mais');

// Servidor de e-mail fora do ar na hora da venda: tenta de novo.
await fetch(`${SMTP}/__fora?s=1`);
const M = await novo({ nome: 'mara luz', email: 'mara@pessoa.test' });
await adm(`resultados/${M}/pago`, { pago: true }); await espera(700);
ok(!(await para('mara@pessoa.test')).length, 'com o servidor fora, o e-mail fica na fila');
await fetch(`${SMTP}/__fora?s=0`);
ok(await ate(async () => (await para('mara@pessoa.test')).length === 1, 20000), 'servidor voltou: o link é entregue');
ok(!/pessoa\.test/.test(estado()), 'a fila de entrega não guarda endereço');
await cel.close();

// ---------------------------------------------------------------- telas
for (const [w, h] of [[390, 844], [1280, 900]]) {
  const cx = await browser.newContext({ viewport: { width: w, height: h } });
  await cx.addCookies([{ name: cookie.split('=')[0], value: cookie.split('=')[1], url: BASE + '/admin-secret' }]);
  pg = await cx.newPage(); pg.on('pageerror', e => erros.push(e.message)); pg.on('dialog', d => d.accept());
  await pg.goto(`${BASE}/admin-secret#email`);
  await pg.waitForFunction(() => /Enviar para/.test(document.getElementById('cpEnviar').textContent));
  ok(await pg.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `aba E-mail sem rolagem lateral em ${w} px`);
  await pg.fill('#cpAssunto', `Tela ${w}`); await pg.fill('#cpTexto', 'Oi, {nome}!\n\nTemos novidade.'); await pg.fill('#cpBtTexto', 'Ver'); await pg.fill('#cpBtUrl', '{link}');
  await pg.click('#cpPrevia'); await pg.waitForSelector('#cpPreviaFrame');
  ok(await pg.frameLocator('#cpPreviaFrame').getByText('Temos novidade.').isVisible(), `prévia aparece em ${w} px`);
  await pg.screenshot({ path: `lab/email/aba-${w}.png`, fullPage: true });
  await pg.click('#cpEnviar'); await pg.waitForSelector(`#cpLista td:text-is("Tela ${w}")`);
  ok(/Campanha criada/.test(await pg.textContent('#cpMsg')) && !(await pg.inputValue('#cpAssunto')), `campanha criada pela tela em ${w} px`);
  await pg.click('#tab-recuperacao'); await pg.waitForSelector('#recuperacaoEmail >> visible=true');
  ok(await pg.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `aba Recuperação sem rolagem lateral em ${w} px`);
  await pg.locator('#recuperacaoEmail').screenshot({ path: `lab/email/recup-${w}.png` });
  await pg.click('#reLigar'); await pg.waitForFunction(() => /Ligada desde/.test(document.getElementById('reEstado').textContent));
  await pg.click('#reLigar'); await pg.waitForFunction(() => document.getElementById('reEstado').textContent === 'Desligada');
  ok(true, `liga e desliga a recuperação pela tela em ${w} px`);
  await cx.close();
}
const pol = await (await fetch(`${BASE}/privacidade`)).text();
ok(/link do currículo que você comprou/.test(pol) && /novidades e ofertas da própria Vaga Certa/.test(pol) && /Provedor de envio de e-mails/.test(pol), 'política de privacidade explica os e-mails');
ok(!erros.length, 'sem erros de console ' + erros.join(' | '));
await browser.close();
console.log(falhas ? `\n${falhas} falha(s)` : '\nPASS');
process.exit(falhas ? 1 : 0);
