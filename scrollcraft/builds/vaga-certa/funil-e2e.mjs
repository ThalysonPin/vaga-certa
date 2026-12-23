// Funil novo: página inicial com preço do painel, caminho "enviar meu currículo"
// (PDF, Word, foto), pontuação no resultado e variáveis do painel.
// Uso: BASE=http://localhost:3002 DATA_DIR=... node funil-e2e.mjs fixtures/sample.json
// Requer: mock-asaas (4600) e mock-openrouter (4700), servidor com OPENROUTER_BASE_URL=http://localhost:4700
import fs from 'node:fs';
import crypto from 'node:crypto';
import { chromium } from 'playwright-core';
import { semAvisoCookies } from './fixtures/sem-aviso.mjs';
import { passarPlano } from './fixtures/plano.mjs';
const BASE = process.env.BASE || 'http://localhost:3002', MOCKAI = 'http://localhost:4700';
const env = Object.fromEntries(fs.readFileSync('../../../.env', 'utf8').split('\n').filter(l => l.includes('=')).map(l => [l.split('=')[0], l.slice(l.indexOf('=') + 1)]));
const sample = JSON.parse(fs.readFileSync(process.argv[2], 'utf8'));
let falhas = 0; const ok = (c, m) => { if (!c) falhas++; console.log((c ? 'OK   ' : 'FALHA') + ' ' + m); };
fs.mkdirSync('lab/funil', { recursive: true });

const login = await fetch(`${BASE}/admin-secret/login`, { method: 'POST', redirect: 'manual', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: 'senha=' + encodeURIComponent(env.ADMIN_PASSWORD) });
const cookie = (login.headers.get('set-cookie') || '').split(';')[0];
const admRaw = (p, body) => fetch(`${BASE}/admin-secret/api/${p}`, { method: body ? 'POST' : 'GET', headers: { Cookie: cookie, 'X-VC-Admin': '1', 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });
const adm = (p, body) => admRaw(p, body).then(r => r.json());
await adm('config', { paymentMode: 'teste', aiEnabled: true, importarAtivo: true, promoLimite: 50, vendidas: 12, preco: { por: 12.9, de: 64.5 }, suporteWhatsapp: '(67) 99123-4567' });
const ipf = () => ({ 'X-Forwarded-For': `10.3.${Math.floor(Math.random() * 250)}.${Math.floor(Math.random() * 250)}` });
const lastAI = () => fetch(`${MOCKAI}/__last`).then(r => r.json());
const dataUrl = (file, mime) => `data:${mime};base64,${fs.readFileSync(file).toString('base64')}`;
const importar = body => fetch(`${BASE}/api/importar`, { method: 'POST', headers: { 'Content-Type': 'application/json', ...ipf() }, body: JSON.stringify({ nome: 'Joana Pereira Lima', whatsapp: '67999998888', vagas: ['aux-adm'], consentimento: true, ...body }) });

// 1 · Página inicial
let html = await (await fetch(`${BASE}/`)).text();
// O texto visível é o <body> sem scripts. O título e a descrição (SEO) podem falar "com IA", como pedido.
const corpo = html.slice(html.indexOf('<body')).replace(/<script[\s\S]*?<\/script>/g, '');
ok(!/\{\{|\}\}/.test(corpo), 'página inicial sem marcadores {{ }} sobrando');
const txt = corpo.replace(/<[^>]+>/g, ' ');
ok(!/R\$|Restam \d+ vagas|price__/.test(html), 'página inicial sem preços nem escassez');
ok(!/\bIA\b/.test(txt), 'texto da página inicial sem a palavra "IA" (fala Vaga Certa); só o título de SEO fala "com IA"');
ok(!/Dourados/.test(txt.replace(/vagas\.de\.emprego\.dourados/g, '')) && !/Exemplos fictícios/.test(txt), 'sem "Dourados" fixo e sem o aviso de exemplos fictícios');
ok(/<b>\+100<\/b><span>pessoas passaram de fase em processos seletivos com nossos currículos otimizados<\/span>/.test(html) && /class="results__num">\+100</.test(html), 'resultados em destaque: no topo e na faixa abaixo dos currículos');
ok(/Faça seu currículo hoje e ganhe <mark>2 bônus exclusivos!<\/mark>/.test(html) && (html.match(/class="gift__n"/g) || []).length === 2 && !/Close Friends/.test(html), 'seção "2 bônus exclusivos" com os 2 bônus, sem Close Friends');
const lpIp = async (ip, extra = {}) => (await fetch(`${BASE}/`, { headers: { 'X-Forwarded-For': ip, ...extra } })).text();
ok(/Para quem procura emprego em <b class="cidade">Dourados<\/b>/.test(await lpIp('38.10.138.5')), 'cidade pelo IP: visitante de Dourados vê "Dourados"');
ok(/Para quem procura emprego na sua cidade/.test(await lpIp('8.8.8.8')), 'IP sem cidade conhecida: "na sua cidade"');
ok(/em <b class="cidade">Campo Grande<\/b>/.test(await lpIp('38.10.138.5', { Cookie: 'vc_cidade=' + encodeURIComponent('Campo Grande, MS') })), 'cidade digitada no quiz (cookie) vale mais que a do IP');
ok(/em <b class="cidade">Ponta Por/.test(await lpIp('8.8.8.8', { Cookie: 'vc_cidade=' + encodeURIComponent('Ponta Porã, MS<script>') })) && !/<script>alert/.test(await lpIp('8.8.8.8', { Cookie: 'vc_cidade=%3Cscript%3Ealert(1)' })), 'cidade do cookie é limpa (sem HTML)');
ok((await (await fetch(`${BASE}/api/cidade`, { headers: { 'X-Forwarded-For': '45.6.78.10' } })).json()).cidade === 'Dourados, MS', '/api/cidade devolve "Dourados, MS" para IP de Dourados');
await adm('config', { resultado: { numero: '', texto: '' } });
ok(!/results__num|class="proof"/.test(await (await fetch(`${BASE}/`)).text()), 'frase de resultados vazia no painel esconde o destaque');
await adm('config', { resultado: { numero: '+100', texto: 'pessoas passaram de fase em processos seletivos com nossos currículos otimizados' } });
ok((html.match(/href="\/enviar"/g) || []).length >= 2 && /class="vc-btn vc-btn--lg" href="\/enviar">Analisar meu currículo grátis/.test(html), 'IA ligada: botão principal de análise gratuita');
ok((html.match(/class="sc-card sc-old/g) || []).length === 18 && (html.match(/class="sc-card sc-new/g) || []).length === 18 && !/\{\{SCANNER\}\}/.test(html), 'scanner com 6 currículos (3 voltas) antes e depois');
ok(!/currículos já criados/.test(html) && !/db-ip/i.test(html), 'sem contador de currículos e sem o crédito DB-IP no rodapé');
await adm('config', { preco: { por: 19.9, de: 19.9 } });
html = await (await fetch(`${BASE}/`)).text();
ok(!/R\$/.test(html), 'mudar o preço no painel não coloca preço na página');
await adm('config', { preco: { por: 12.9, de: 64.5 }, importarAtivo: false });
html = await (await fetch(`${BASE}/`)).text();
ok(!/\/enviar/.test(html) && /class="vc-btn vc-btn--lg" href="\/quiz">Criar meu currículo/.test(html), 'painel desliga o envio: some da página e o botão principal vira "Criar meu currículo"');
ok((await fetch(`${BASE}/enviar`, { redirect: 'manual' })).headers.get('location') === '/quiz', '/enviar desligado manda para o quiz');
const off = await importar({ arquivo: dataUrl('fixtures/cv.docx', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document') });
ok(off.status === 503 && (await off.json()).usarQuiz, 'API de envio desligada responde 503 e sugere o quiz');
await adm('config', { importarAtivo: true });

// 2 · Variáveis do painel: suporte
ok((await admRaw('config', { suporteWhatsapp: '123' })).status === 400, 'WhatsApp de suporte inválido é recusado');
const cfg = await adm('config');
ok(cfg.suporteWhatsapp === '5567991234567' && cfg.importarNoAr === true, 'painel guarda o suporte com 55 e mostra o envio no ar');

// Várias chaves da OpenRouter: a sem crédito é pulada
ok((await admRaw('config', { apiKey: 'chave-errada' })).status === 400, 'chave que não é da OpenRouter é recusada');
await adm('config', { clearKey: true });
await adm('config', { apiKey: 'sk-or-v1-semcredito0000000000' }); await adm('config', { apiKey: 'sk-or-v1-boa000000000000000' });
let cf = await adm('config');
ok(cf.chaves.length === 3 && cf.chaves[0].mask.startsWith('sk-or-v1') && cf.chaves[2].fonte === '.env', 'painel lista as chaves (2 do painel + a do servidor)');
const sal = await adm('chaves');
ok(sal.chaves[0].restante === 0.04 && sal.chaves[1].restante === 42.5, 'painel mostra o saldo de cada chave');

// 3 · Envio por Word, texto e PDF (API)
let r = await importar({ arquivo: dataUrl('fixtures/cv.docx', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document') });
let j = await r.json();
ok(r.status === 200 && j.id, 'Word (.docx) enviado gera resultado');
let ai = await lastAI();
ok(/sk-or-v1-boa/.test(ai.auth), 'chave sem crédito pulada na hora: usou a próxima da lista');
cf = await adm('config');
ok(cf.chaves[0].pausadaAte && !cf.chaves[1].pausadaAte, 'chave sem crédito aparece pausada no painel');
ok(/JOANA PEREIRA LIMA/.test(JSON.stringify(ai.messages[1].content)) && /ENTRADA DIFERENTE/.test(ai.messages[0].content), 'texto do Word chega à IA com as regras de envio');
let v = await (await fetch(`${BASE}/api/resultado/${j.id}`)).json();
const sc = v.analise.pontuacao;
ok(sc && sc.antes && sc.depois && sc.antes.total < 50 && sc.depois.total > 85, `pontuação antes ${sc && sc.antes && sc.antes.total} → depois ${sc && sc.depois && sc.depois.total}`);
ok((v.analise.problemas || []).length === 4 && !v.analise.curriculo, 'antes da compra: o resultado traz os problemas do original, mas não o currículo reescrito');
ok(v.suporte && v.suporte.rotulo === '(67) 99123-4567', 'resultado recebe o suporte do painel');
ok(v.pessoal.nome === 'Joana' && !v.pessoal.whatsapp && !v.pessoal.email, 'antes da compra: só o primeiro nome, sem WhatsApp nem e-mail');
const idWord = j.id;

r = await importar({ arquivo: dataUrl('fixtures/bolo.txt', 'text/plain') });
j = await r.json();
ok(r.status === 422 && j.usarQuiz, 'arquivo que não é currículo: 422 e sugere o quiz');
r = await importar({ arquivo: 'data:application/zip;base64,UEsDBA==' });
ok(r.status === 400, 'tipo de arquivo não aceito é recusado');
r = await importar({ arquivo: dataUrl('fixtures/cv.docx', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'), consentimento: false });
ok(r.status === 400, 'sem autorização não envia');
r = await importar({ arquivo: dataUrl('lab/foto-teste.jpg', 'image/jpeg') });
ai = await lastAI();
ok(r.status === 200 && JSON.stringify(ai.messages[1].content).includes('"image_url"'), 'foto do currículo vai para a IA como imagem');

// sem crédito na OpenRouter: o envio pausa sozinho e o botão some
await adm('config', { clearKey: true }); await adm('config', { apiKey: 'sk-or-v1-semcredito0000000000' });
r = await importar({ arquivo: 'data:text/plain;base64,' + Buffer.from('SEM CREDITO\nJoana Pereira Lima, caixa no Mercado do Zé por 2 anos, ensino médio completo.').toString('base64') });
ok(r.status === 502 && (await r.json()).usarQuiz, 'OpenRouter sem crédito: erro amigável com link para o quiz');
html = await (await fetch(`${BASE}/`)).text();
ok(!/\/enviar/.test(html) && (await adm('config')).importarPausa, 'sem crédito: botão "Enviar" some e o painel mostra a pausa');
await adm('config', { clearKey: true }); await adm('config', { apiKey: 'sk-or-v1-boa000000000000000' });
ok(/\/enviar/.test(await (await fetch(`${BASE}/`)).text()), 'adicionar uma chave com crédito religa o envio');

// "Qualquer oportunidade"
const qq = await (await fetch(`${BASE}/api/analisar`, { method: 'POST', headers: { 'Content-Type': 'application/json', ...ipf() }, body: JSON.stringify({ ...sample, vagas: ['qualquer'], vagaOutra: '', prazo: '3m', nivel: 'junior', objetivo: 'rapido' }) })).json();
const vq = await (await fetch(`${BASE}/api/resultado/${qq.id}`)).json();
ok(qq.id && vq.plano && vq.plano.cargo === 'emprego', '"Qualquer oportunidade" gera resultado e o plano fala "vaga de emprego"');
ok(/aceita qualquer oportunidade/.test(JSON.stringify((await lastAI()).messages[1].content)), 'IA é orientada a escolher as vagas que mais combinam');

// 4 · Caminho do quiz: só a pontuação "depois"
const q = await (await fetch(`${BASE}/api/analisar`, { method: 'POST', headers: { 'Content-Type': 'application/json', ...ipf() }, body: JSON.stringify(sample) })).json();
v = await (await fetch(`${BASE}/api/resultado/${q.id}`)).json();
ok(v.analise.pontuacao && v.analise.pontuacao.depois.total > 0 && !v.analise.pontuacao.antes, `quiz: pontuação do novo currículo (${v.analise.pontuacao && v.analise.pontuacao.depois.total}), sem "antes"`);
ok(v.plano === null, 'resposta sem o plano (quiz antigo): sem bloco de plano');
const qp = await (await fetch(`${BASE}/api/analisar`, { method: 'POST', headers: { 'Content-Type': 'application/json', ...ipf() }, body: JSON.stringify({ ...sample, prazo: '1m', entrevistas: 5, obstaculo: 'convites', setores: ['Saúde'], nivel: 'junior', tipo: 'meio', modelo: 'hibrido', salMin: 3000, salMax: 2000, objetivo: 'rapido' }) })).json();
const vp = await (await fetch(`${BASE}/api/resultado/${qp.id}`)).json();
const dias = Math.round((new Date(vp.plano.ate) - new Date(vp.criadoEm)) / 864e5);
ok(vp.plano && vp.plano.semanas === 4 && dias === 28 && vp.plano.candidaturas === '10 a 12' && vp.plano.entrevistas === 5, `plano no resultado: 4 semanas (${dias} dias), 10 a 12 candidaturas para 5 entrevistas`);
const recp = JSON.parse(fs.readFileSync(`${process.env.DATA_DIR}/results/${qp.id}.json`, 'utf8'));
ok(recp.respostas.plano.salMin === 2000 && recp.respostas.plano.salMax === 3000 && recp.respostas.plano.tipo === 'meio', 'respostas do plano guardadas (faixa de salário corrigida)');
const ai2 = await lastAI();
const u2 = JSON.stringify(ai2.messages[1].content);
ok(/O que busca/.test(u2) && /meio período/.test(u2) && /modelo híbrido/.test(u2) && !/2000|3000/.test(u2), 'IA recebe o tipo e o modelo de trabalho, mas não o salário');
// resultado antigo, sem pontuação salva
const fq = `${process.env.DATA_DIR}/results/${q.id}.json`, rec = JSON.parse(fs.readFileSync(fq, 'utf8'));
delete rec.analise.pontuacao; fs.writeFileSync(fq, JSON.stringify(rec));
v = await (await fetch(`${BASE}/api/resultado/${q.id}`)).json();
ok(v.analise.pontuacao && v.analise.pontuacao.depois.total > 0, 'currículo gerado antes da mudança ganha pontuação ao abrir');

// 5 · Navegador: caminho completo pelo celular, com PDF
const browser = semAvisoCookies(await chromium.launch({ executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome' }));
const errs = [];
const ctxM = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
const pg = await ctxM.newPage(); pg.on('pageerror', e => errs.push(String(e)));
await pg.goto(`${BASE}/`); await pg.waitForTimeout(300);
ok(await pg.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'celular: página inicial sem rolagem lateral');
ok(await pg.evaluate(() => document.querySelector('.hero .vc-btn').getBoundingClientRect().bottom < innerHeight), 'celular: botão principal na primeira tela');
await pg.screenshot({ path: 'lab/funil/lp-390.png', fullPage: true });
await pg.screenshot({ path: 'lab/funil/lp-390-topo.png' });
await pg.click('.hero .vc-btn'); await pg.waitForURL(/\/enviar$/);
await pg.evaluate(() => localStorage.clear()); await pg.reload();
ok(/Mande o currículo que você já tem/.test(await pg.textContent('.qh')) && /Seu currículo · 1 de 4/.test(await pg.textContent('#count')), '/enviar abre na tela do arquivo');
await pg.click('#next'); ok(/Escolha o arquivo/.test(await pg.textContent('#err')), 'sem arquivo não avança');
const b64 = fs.readFileSync('fixtures/cv.docx').toString('base64');
const dt = await pg.evaluateHandle(b => { const s = atob(b), u = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) u[i] = s.charCodeAt(i); const d = new DataTransfer(); d.items.add(new File([u], 'cv-arrastado.docx', { type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' })); return d; }, b64);
await pg.dispatchEvent('.upl', 'dragover', { dataTransfer: dt });
ok(await pg.locator('.upl--over').count() === 1, 'arrastar um arquivo por cima destaca a caixa');
await pg.dispatchEvent('.upl', 'drop', { dataTransfer: dt }); await pg.waitForSelector('.upl--ok');
ok(/cv-arrastado\.docx/.test(await pg.textContent('.upl__file')), 'soltar o arquivo na caixa escolhe o currículo');
// PDFs grandes de teste: o currículo simples + um comentário PDF com bytes aleatórios depois do %%EOF (~3 MB e ~6 MB).
{ const base = fs.readFileSync('lab/e2e/d-simples.pdf'), pad = Buffer.from('\n%' + crypto.randomBytes(2300000).toString('base64').match(/.{1,120}/g).join('\n%') + '\n');
  fs.mkdirSync('lab/funil', { recursive: true });
  fs.writeFileSync('lab/funil/cv-grande.pdf', Buffer.concat([base, pad])); fs.writeFileSync('lab/funil/cv-6mb.pdf', Buffer.concat([base, pad, pad])); }
ok(await pg.locator('.upl__drop').isHidden(), 'celular: "ou arraste o arquivo para cá" fica escondido');
await pg.setInputFiles('#cvFile', 'lab/funil/cv-6mb.pdf'); await pg.waitForFunction(() => !document.getElementById('err').hidden);
ok(/máximo 5 MB/.test(await pg.textContent('#err')), 'PDF acima de 5 MB é recusado: ' + await pg.textContent('#err'));
await pg.setInputFiles('#cvFile', 'lab/funil/cv-grande.pdf'); await pg.waitForSelector('.upl__file:has-text("cv-grande.pdf")');
ok(/cv-grande\.pdf.*3,0 MB/.test(await pg.textContent('.upl__file')), 'PDF de 3 MB aceito: ' + await pg.textContent('.upl__file'));
const pedacos = []; pg.on('request', q => { if (q.url().includes('/api/arquivo')) pedacos.push(q.postData().length); });
const imp = []; pg.on('request', q => { if (q.url().endsWith('/api/importar')) imp.push(q.postData().length); });
await pg.screenshot({ path: 'lab/funil/enviar-arquivo.png' });
await pg.click('#next');
const visE = await passarPlano(pg);
ok(/2 de 4/.test(visE.count), 'vagas e cidade aparecem logo após o arquivo');
await pg.fill('[name=nome]', 'Lucas Pereira Gomes');
await pg.fill('[name=whatsapp]', '67998887766');
await pg.waitForSelector('#fileFoto', { state: 'attached' });
await pg.click('#next');
ok(/4 de 4/.test(await pg.textContent('#count')), 'revisão encerra as quatro etapas');
await pg.waitForSelector('.consent'); ok(/cv-grande\.pdf/.test(await pg.textContent('.review')), 'revisão mostra o arquivo');
ok(await pg.locator('.consent').count() === 1 && !/vendidos/.test(await pg.textContent('.consent')), 'revisão tem só a autorização principal, sem caixa de WhatsApp');
await pg.check('.consent input');
await Promise.all([pg.waitForURL(/\/resultado\//, { timeout: 60000 }), pg.click('#next')]);
ai = await lastAI();
ok(/Lucas Pereira Gomes/.test(JSON.stringify(ai.messages[1].content)), 'texto do PDF de 3 MB foi lido no servidor e enviado à IA');
ok(pedacos.length === 3 && pedacos.every(n => n <= 1400000) && imp[0] < 20000, `arquivo subiu em ${pedacos.length} pedaços (${pedacos.join(', ')} caracteres) e o /api/importar só levou o código (${imp[0]} caracteres)`);
const idE = pg.url().split('/').pop();
ok(JSON.parse(fs.readFileSync(`${process.env.DATA_DIR}/results/${idE}.json`, 'utf8')).contatoWhats === true, 'pedido com WhatsApp entra na recuperação (contatoWhats)');
ok(fs.readdirSync(`${process.env.DATA_DIR}/uploads`).length === 0, 'arquivo temporário apagado depois de lido');
// Antes da compra o plano fica recolhido em "Planejar minhas candidaturas".
await pg.waitForSelector('.goals summary');
ok(!(await pg.isVisible('.plan h2')) && /Planejar minhas candidaturas/.test(await pg.textContent('.goals summary')), 'antes da compra, o plano fica recolhido');
await pg.click('.goals summary'); await pg.waitForSelector('.plan h2', { state: 'visible' });
ok(/Seu plano de candidaturas/.test(await pg.textContent('.plan h2')), 'resultado do envio também mostra o plano ao abrir');
ok(await pg.locator('.rproof li').count() === 2, 'duas provas sociais na página de resultado');
ok(!(await pg.locator('#mobileBuy').isVisible()), 'sem botão fixo antes de a pessoa ver a oferta');
await pg.waitForSelector('.score__numbers');
const notas = (await pg.locator('.score__numbers strong').allTextContents()).map(t => parseInt(t, 10));
ok(notas.length === 2 && notas[0] < notas[1] && /Antes/.test(await pg.textContent('.score__numbers')) && /Depois/.test(await pg.textContent('.score__numbers')), `resultado mostra antes → depois (${notas.join(' → ')})`);
ok(await pg.locator('.issues li').count() === 4, 'mostra o que foi identificado no currículo enviado');
await pg.locator('.score').screenshot({ path: 'lab/funil/score-390.png' });
await pg.close();

// "Qualquer oportunidade" não se mistura com cargos específicos
{
  const pq = await browser.newPage({ viewport: { width: 390, height: 844 } });
  await pq.goto(`${BASE}/quiz`); await pq.evaluate(() => localStorage.setItem('vc_quiz_v2', JSON.stringify({ s: {}, at: 5 }))); await pq.reload();
  await pq.waitForSelector('input[value=qualquer]');
  ok(await pq.evaluate(() => document.querySelector('input[name="vagas[]"]').value) === 'qualquer', '"Qualquer oportunidade" é a primeira opção do cargo');
  await pq.click('label.chip:has-text("Recepcionista")'); await pq.click('label.chip:has-text("Qualquer oportunidade")');
  let sv = await pq.evaluate(() => JSON.parse(localStorage.getItem('vc_quiz_v2')).s.vagas);
  ok(sv.length === 1 && sv[0] === 'qualquer', 'marcar "Qualquer oportunidade" desmarca os outros cargos');
  await pq.click('label.chip:has-text("Atendente")');
  sv = await pq.evaluate(() => JSON.parse(localStorage.getItem('vc_quiz_v2')).s.vagas);
  ok(sv.length === 1 && sv[0] === 'atendente', 'marcar um cargo desmarca "Qualquer oportunidade"');
  await pq.close();
}

// 6 · Computador
const pd = await browser.newPage({ viewport: { width: 1280, height: 860 } }); pd.on('pageerror', e => errs.push(String(e)));
await pd.goto(`${BASE}/`); await pd.waitForTimeout(300);
await pd.screenshot({ path: 'lab/funil/lp-1280.png', fullPage: true });
await pd.screenshot({ path: 'lab/funil/lp-1280-topo.png' });
await pd.goto(`${BASE}/resultado/${idWord}`); await pd.waitForSelector('.score');
await pd.locator('.score').screenshot({ path: 'lab/funil/score-1280.png' });
ok(/Garantia de 100% do seu dinheiro de volta/.test(await pd.textContent('.guarantee')) && /não passar em nenhuma oportunidade, reembolsamos 100% do valor/.test(await pd.textContent('.guarantee')), 'resultado mostra a garantia de reembolso de 100%');
await pd.locator('.valor').screenshot({ path: 'lab/funil/oferta-garantia.png' });
// painel
await pd.goto(`${BASE}/admin-secret`); await pd.fill('#senha', env.ADMIN_PASSWORD); await pd.click('button[type=submit]'); await pd.click('[data-aba-btn=site]');
await pd.waitForFunction(() => document.getElementById('suporteWhatsapp').value !== '');
ok(await pd.inputValue('#suporteWhatsapp') === '(67) 99123-4567' && await pd.isChecked('#importarAtivo'), 'painel mostra o WhatsApp formatado e o envio ligado');
await pd.fill('#suporteWhatsapp', ''); await pd.click('#saveSite'); await pd.waitForFunction(() => /Salvo/.test(document.getElementById('siteMsg').textContent));
v = await (await fetch(`${BASE}/api/resultado/${idWord}`)).json();
ok(v.suporte === null, 'WhatsApp vazio no painel esconde o suporte');
await pd.locator('#h-site').locator('xpath=ancestor::section').screenshot({ path: 'lab/funil/admin-site.png' });
ok(!errs.length, 'sem erros de JavaScript' + (errs.length ? ': ' + errs.join(' | ') : ''));
await browser.close();

await adm('config', { paymentMode: 'desligado', vendidas: 0, suporteWhatsapp: '(67) 99123-4567', importarAtivo: true });
process.exit(falhas ? 1 : 0);
