// Funil novo: página inicial com preço do painel, caminho "enviar meu currículo"
// (PDF, Word, foto), pontuação no resultado e variáveis do painel.
// Uso: BASE=http://localhost:3002 DATA_DIR=... node funil-e2e.mjs fixtures/sample.json
// Requer: mock-asaas (4600) e mock-openrouter (4700), servidor com OPENROUTER_BASE_URL=http://localhost:4700
import fs from 'node:fs';
import { chromium } from 'playwright-core';
const BASE = process.env.BASE || 'http://localhost:3002', MOCKAI = 'http://localhost:4700';
const env = Object.fromEntries(fs.readFileSync('../../../.env', 'utf8').split('\n').filter(l => l.includes('=')).map(l => [l.split('=')[0], l.slice(l.indexOf('=') + 1)]));
const sample = JSON.parse(fs.readFileSync(process.argv[2], 'utf8'));
let falhas = 0; const ok = (c, m) => { if (!c) falhas++; console.log((c ? 'OK   ' : 'FALHA') + ' ' + m); };
fs.mkdirSync('lab/funil', { recursive: true });

const login = await fetch(`${BASE}/admin-secret/login`, { method: 'POST', redirect: 'manual', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: 'senha=' + encodeURIComponent(env.ADMIN_PASSWORD) });
const cookie = (login.headers.get('set-cookie') || '').split(';')[0];
const admRaw = (p, body) => fetch(`${BASE}/admin-secret/api/${p}`, { method: body ? 'POST' : 'GET', headers: { Cookie: cookie, 'X-VC-Admin': '1', 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });
const adm = (p, body) => admRaw(p, body).then(r => r.json());
await adm('config', { paymentMode: 'teste', aiEnabled: true, importarAtivo: true, promoLimite: 50, vendidas: 12, preco: { por: 12.9, de: 64.5 }, suporteWhatsapp: '(67) 98172-8232' });
const ipf = () => ({ 'X-Forwarded-For': `10.3.${Math.floor(Math.random() * 250)}.${Math.floor(Math.random() * 250)}` });
const lastAI = () => fetch(`${MOCKAI}/__last`).then(r => r.json());
const dataUrl = (file, mime) => `data:${mime};base64,${fs.readFileSync(file).toString('base64')}`;
const importar = body => fetch(`${BASE}/api/importar`, { method: 'POST', headers: { 'Content-Type': 'application/json', ...ipf() }, body: JSON.stringify({ nome: 'Joana Pereira Lima', whatsapp: '67999998888', vagas: ['aux-adm'], consentimento: true, ...body }) });

// 1 · Página inicial
let html = await (await fetch(`${BASE}/`)).text();
ok(!/\{\{|\}\}/.test(html), 'página inicial sem marcadores {{ }} sobrando');
ok(/R\$ 12,90/.test(html) && /<s class="price__old">R\$ 64,50<\/s>/.test(html) && /-80%/.test(html), 'preço do painel na página: R$ 12,90, de R$ 64,50 riscado, -80%');
ok(/Restam 38 vagas com o preço de lançamento/.test(html), 'escassez real do painel: restam 38 de 50');
ok((html.match(/href="\/enviar"/g) || []).length >= 2 && /class="vc-btn vc-btn--lg" href="\/enviar">Enviar currículo/.test(html), 'IA ligada: botão principal "Enviar currículo" e "Criar agora"');
ok((html.match(/class="sc-card sc-old/g) || []).length === 18 && (html.match(/class="sc-card sc-new/g) || []).length === 18 && !/\{\{SCANNER\}\}/.test(html), 'scanner com 6 currículos (3 voltas) antes e depois');
ok(!/currículos já criados/.test(html), 'contador real escondido enquanto há menos de 50 currículos');
await adm('config', { preco: { por: 19.9, de: 19.9 } });
html = await (await fetch(`${BASE}/`)).text();
ok(/R\$ 19,90/.test(html) && !/price__old/.test(html) && !/price__off/.test(html) && !/Restam/.test(html), 'sem desconto: só o preço, sem riscado, selo ou escassez');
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
ok(cfg.suporteWhatsapp === '5567981728232' && cfg.importarNoAr === true, 'painel guarda o suporte com 55 e mostra o envio no ar');

// 3 · Envio por Word, texto e PDF (API)
let r = await importar({ arquivo: dataUrl('fixtures/cv.docx', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document') });
let j = await r.json();
ok(r.status === 200 && j.id, 'Word (.docx) enviado gera resultado');
let ai = await lastAI();
ok(/JOANA PEREIRA LIMA/.test(JSON.stringify(ai.messages[1].content)) && /ENTRADA DIFERENTE/.test(ai.messages[0].content), 'texto do Word chega à IA com as regras de envio');
let v = await (await fetch(`${BASE}/api/resultado/${j.id}`)).json();
const sc = v.analise.pontuacao;
ok(sc && sc.antes && sc.depois && sc.antes.total < 50 && sc.depois.total > 85, `pontuação antes ${sc && sc.antes && sc.antes.total} → depois ${sc && sc.depois && sc.depois.total}`);
ok((v.analise.problemas || []).length === 4 && v.analise.curriculo.resumo.length > 100, 'resultado traz os problemas do original e o currículo reescrito');
ok(v.suporte && v.suporte.rotulo === '(67) 98172-8232', 'resultado recebe o suporte do painel');
ok(v.pessoal.nome === 'Joana Pereira Lima' && /•/.test(v.pessoal.whatsapp), 'nome do formulário e contato mascarado antes do pagamento');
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
r = await importar({ arquivo: 'data:text/plain;base64,' + Buffer.from('SEM CREDITO\nJoana Pereira Lima, caixa no Mercado do Zé por 2 anos, ensino médio completo.').toString('base64') });
ok(r.status === 502 && (await r.json()).usarQuiz, 'OpenRouter sem crédito: erro amigável com link para o quiz');
html = await (await fetch(`${BASE}/`)).text();
ok(!/\/enviar/.test(html) && (await adm('config')).importarPausa, 'sem crédito: botão "Enviar" some e o painel mostra a pausa');
await adm('config', { importarAtivo: true });
ok(/\/enviar/.test(await (await fetch(`${BASE}/`)).text()), 'salvar no painel religa o envio');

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
const browser = await chromium.launch({ executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome' });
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
ok(/Mande o currículo que você já tem/.test(await pg.textContent('.qh')) && /1 de 7/.test(await pg.textContent('#count')), '/enviar abre na tela do arquivo (1 de 7)');
await pg.click('#next'); ok(/Escolha o arquivo/.test(await pg.textContent('#err')), 'sem arquivo não avança');
await pg.setInputFiles('#cvFile', 'lab/e2e/d-simples.pdf'); await pg.waitForSelector('.upl--ok');
ok(/d-simples\.pdf/.test(await pg.textContent('.upl__file')), 'PDF escolhido aparece com nome e tamanho');
await pg.screenshot({ path: 'lab/funil/enviar-arquivo.png' });
await pg.click('#next'); await pg.waitForSelector('input[name="vagas[]"]');
await pg.click('text=Auxiliar administrativo'); await pg.click('#next');
await pg.waitForSelector('[name=cidade]'); await pg.click('#next');
await pg.fill('[name=nome]', 'Lucas Pereira Gomes'); await pg.click('#next');
await pg.fill('[name=whatsapp]', '67998887766'); await pg.click('#next');
await pg.waitForSelector('#fileFoto', { state: 'attached' }); await pg.click('#next');
await pg.waitForSelector('.consent'); ok(/d-simples\.pdf/.test(await pg.textContent('.review')), 'revisão mostra o arquivo');
await pg.click('.consent');
await Promise.all([pg.waitForURL(/\/resultado\//, { timeout: 60000 }), pg.click('#next')]);
ai = await lastAI();
ok(/Lucas Pereira Gomes/.test(JSON.stringify(ai.messages[1].content)), 'texto do PDF foi lido no servidor e enviado à IA');
await pg.waitForSelector('.score .ring');
ok(await pg.locator('.score .ring').count() === 2 && /Seu currículo subiu de \d+ para \d+/.test(await pg.textContent('.score')), 'resultado mostra antes → depois');
ok(await pg.locator('.score__issues li').count() === 4, 'mostra o que foi corrigido no currículo enviado');
await pg.locator('.score').screenshot({ path: 'lab/funil/score-390.png' });
await pg.close();

// 6 · Computador
const pd = await browser.newPage({ viewport: { width: 1280, height: 860 } }); pd.on('pageerror', e => errs.push(String(e)));
await pd.goto(`${BASE}/`); await pd.waitForTimeout(300);
await pd.screenshot({ path: 'lab/funil/lp-1280.png', fullPage: true });
await pd.screenshot({ path: 'lab/funil/lp-1280-topo.png' });
await pd.goto(`${BASE}/resultado/${idWord}`); await pd.waitForSelector('.score');
await pd.locator('.score').screenshot({ path: 'lab/funil/score-1280.png' });
// painel
await pd.goto(`${BASE}/admin-secret`); await pd.fill('#senha', env.ADMIN_PASSWORD); await pd.click('button[type=submit]');
await pd.waitForFunction(() => document.getElementById('suporteWhatsapp').value !== '');
ok(await pd.inputValue('#suporteWhatsapp') === '(67) 98172-8232' && await pd.isChecked('#importarAtivo'), 'painel mostra o WhatsApp formatado e o envio ligado');
await pd.fill('#suporteWhatsapp', ''); await pd.click('#saveSite'); await pd.waitForFunction(() => /Salvo/.test(document.getElementById('siteMsg').textContent));
v = await (await fetch(`${BASE}/api/resultado/${idWord}`)).json();
ok(v.suporte === null, 'WhatsApp vazio no painel esconde o suporte');
await pd.locator('#h-site').locator('xpath=ancestor::section').screenshot({ path: 'lab/funil/admin-site.png' });
ok(!errs.length, 'sem erros de JavaScript' + (errs.length ? ': ' + errs.join(' | ') : ''));
await browser.close();

await adm('config', { paymentMode: 'desligado', vendidas: 0, suporteWhatsapp: '(67) 98172-8232', importarAtivo: true });
process.exit(falhas ? 1 : 0);
