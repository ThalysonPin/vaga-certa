// Envio que não trava: PDF escaneado, trocar o arquivo na conferência, nova tentativa, conexão caída, dados que vão
// para o quiz e contagem dos erros no painel. Também a promessa da foto por IA e o botão "Começar" da página inicial.
// Uso: BASE=http://localhost:3002 DATA_DIR=... node envio-e2e.mjs fixtures/sample.json
// Requer: mock-openrouter (4700), sem outra suíte usando o simulador ao mesmo tempo. Use uma pasta de dados limpa.
import fs from 'node:fs';
import { chromium } from 'playwright-core';
import { semAvisoCookies } from './fixtures/sem-aviso.mjs';
import { passarPlano } from './fixtures/plano.mjs';
import * as pdfs from './fixtures/pdfs.mjs';
const BASE = process.env.BASE || 'http://localhost:3002', IA = 'http://localhost:4700';
const env = Object.fromEntries(fs.readFileSync('../../../.env', 'utf8').split('\n').filter(l => l.includes('=')).map(l => [l.split('=')[0], l.slice(l.indexOf('=') + 1)]));
let falhas = 0; const ok = (c, m) => { if (!c) falhas++; console.log((c ? 'OK   ' : 'FALHA') + ' ' + m); };
fs.mkdirSync('lab/envio', { recursive: true });
const arq = (nome, buf) => { const f = 'lab/envio/' + nome; fs.writeFileSync(f, buf); return f; };
const ESCANEADO = arq('escaneado.pdf', await pdfs.escaneado()), SENHA = arq('com-senha.pdf', await pdfs.comSenha()), BOM = arq('curriculo.pdf', await pdfs.comTexto());
const FALSO = arq('falso.pdf', Buffer.from('<html>baixe o aplicativo</html>')), VAZIO = arq('vazio.docx', Buffer.alloc(0)), ANTIGO = arq('antigo.doc', Buffer.from('x'));
const ip = () => `10.22.${Math.floor(Math.random() * 250)}.${Math.floor(Math.random() * 250)}`;
const login = await fetch(`${BASE}/admin-secret/login`, { method: 'POST', redirect: 'manual', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: 'senha=' + encodeURIComponent(env.ADMIN_PASSWORD) });
const cookie = (login.headers.get('set-cookie') || '').split(';')[0];
const adm = (p, body) => fetch(`${BASE}/admin-secret/api/${p}`, { method: body ? 'POST' : 'GET', headers: { Cookie: cookie, 'X-VC-Admin': '1', 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined }).then(r => r.json());
const ia = p => fetch(IA + p), leituras = async () => (await (await ia('/__leituras')).json()).leituras;
const totais = async () => { await new Promise(r => setTimeout(r, 250)); return (await adm('metricas?de=&ate=')).totais; };
let base = {}; const marca = async () => { base = await totais(); };
const somou = async () => { const t = await totais(), o = {}; for (const k of Object.keys(t).sort()) if (/^envio_(?!visto|inicio)/.test(k) && t[k] !== (base[k] || 0)) o[k] = t[k] - (base[k] || 0); return JSON.stringify(o); };
await ia('/__falha?n=0');
await adm('config', { paymentMode: 'teste', aiEnabled: true, provedorIA: 'openrouter', importarAtivo: true, fotoIA: false });

const browser = semAvisoCookies(await chromium.launch({ executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome' }));
const errs = [];
const UA = 'Mozilla/5.0 (Linux; Android 14; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Mobile Safari/537.36';
async function celular(largura = 390) {
  const ctx = await browser.newContext({ viewport: { width: largura, height: 844 }, isMobile: largura < 700, hasTouch: largura < 700, userAgent: UA });
  const xf = ip(); await ctx.route(`${BASE}/**`, r => r.continue({ headers: { ...r.request().headers(), 'x-forwarded-for': xf } }));
  const pg = await ctx.newPage(); pg.on('pageerror', e => errs.push(e.message)); return pg;
}
const erro = pg => pg.waitForFunction(() => !document.getElementById('err').hidden).then(() => pg.textContent('#err')).then(t => t.replace(/\s+/g, ' ').trim());
/* Do arquivo até a conferência, com a autorização marcada. */
async function preencher(pg, arquivo) {
  await pg.goto(`${BASE}/enviar`); await pg.setInputFiles('#cvFile', arquivo); await pg.waitForSelector('.upl--ok');
  await pg.click('#next'); await passarPlano(pg);
  await pg.fill('[name=nome]', 'Joana Pereira Lima'); await pg.fill('[name=whatsapp]', '67998887766'); await pg.fill('[name=email]', 'joana@pessoa.test');
  await pg.click('#next'); await pg.waitForSelector('.consent'); await pg.check('.consent input');
}
const gerar = pg => pg.click('#next');
const resultado = pg => pg.waitForURL(/\/resultado\//, { timeout: 30000 }).then(() => JSON.parse(fs.readFileSync(`${process.env.DATA_DIR}/results/${pg.url().split('/').pop()}.json`, 'utf8')));

// 1 · "Começar" leva direto ao envio
let pg = await celular();
await pg.goto(`${BASE}/`); await Promise.all([pg.waitForURL(/\/enviar$/), pg.click('.top__cta')]);
ok(/Mande o currículo que você já tem/.test(await pg.textContent('.qh')), '"Começar" abre o envio do currículo');
for (const [w, h] of [[390, 844], [360, 740], [1280, 800]]) {
  await pg.setViewportSize({ width: w, height: h }); await pg.goto(`${BASE}/`); await pg.waitForLoadState('networkidle');
  const b = await pg.evaluate(() => [...document.querySelectorAll('.hero .vc-btn')].map(e => { const r = e.getBoundingClientRect(); return { href: e.getAttribute('href'), alt: r.height, fim: r.bottom, cor: getComputedStyle(e).backgroundColor }; }));
  ok(b.length === 2 && b[0].href === '/enviar' && b[1].href === '/quiz' && b[1].alt >= 44 && b[1].fim < h && b[0].cor !== b[1].cor && await pg.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `início em ${w} px: os dois botões na primeira tela, o envio em destaque (o quiz termina em ${Math.round(b[1].fim)} de ${h} px)`);
  await pg.screenshot({ path: `lab/envio/inicio-${w}.png` });
}
await pg.setViewportSize({ width: 390, height: 844 });
await adm('config', { importarAtivo: false }); await pg.goto(`${BASE}/`);
ok(await pg.locator('.hero .vc-btn').count() === 1 && !/Ainda não tem currículo/.test(await pg.textContent('.hero')), 'com o envio desligado, sobra um botão só');
ok(await pg.getAttribute('.top__cta', 'href') === '/quiz' && await pg.locator('.top__cta').count() === 1, 'com o envio desligado, "Começar" abre o quiz');
await adm('config', { importarAtivo: true });

// 2 · Foto por IA: só promete quando está no ar
const telaFoto = async (rota) => {
  if (rota === '/quiz') { await pg.goto(`${BASE}/quiz`); await pg.evaluate(() => localStorage.setItem('vc_quiz_v2', JSON.stringify({ version: 3, at: 6, s: { nome: 'Joana Pereira Lima' } }))); await pg.reload(); await pg.waitForSelector('.photo'); }
  else { await pg.evaluate(() => localStorage.clear()); await pg.goto(`${BASE}/enviar`); await pg.setInputFiles('#cvFile', BOM); await pg.waitForSelector('.upl--ok'); await pg.click('#next'); await passarPlano(pg); await pg.click('[data-extra=foto] summary'); }
  return (await pg.textContent('#step')).replace(/\s+/g, ' ');
};
for (const rota of ['/quiz', '/enviar']) {
  const t = await telaFoto(rota);
  ok(/Ela aparece na versão com foto\. A versão simples fica sem foto/.test(t) && !/IA|bônus/.test(t), `${rota}: foto por IA desligada, a tela não promete o bônus`);
}
await adm('config', { fotoIA: true });
for (const rota of ['/quiz', '/enviar']) ok(/currículo bônus com a sua foto refeita por IA/.test(await telaFoto(rota)), `${rota}: foto por IA ligada, a tela fala do bônus`);
await adm('config', { fotoIA: false });
await pg.context().close();

// 3 · Arquivo com defeito: avisa já na escolha
await marca(); pg = await celular(); await pg.goto(`${BASE}/enviar`);
for (const [f, re, nome] of [[FALSO, /vazio ou com defeito/, 'PDF que não é PDF'], [VAZIO, /vazio ou com defeito/, 'Word vazio'], [ANTIGO, /\.doc antigo/, '.doc antigo']]) {
  await pg.setInputFiles('#cvFile', f); const t = await erro(pg);
  ok(re.test(t) && !(await pg.locator('.upl--ok').count()), `${nome}: recusado na primeira tela`);
}
ok(await somou() === '{"envio_recusado":1}', 'painel: conta 1 pessoa com arquivo recusado na escolha');
await pg.context().close();

// 4 · PDF escaneado vira resultado
await marca(); pg = await celular(); await preencher(pg, ESCANEADO); await gerar(pg);
let rec = await resultado(pg);
let pedido = await (await ia('/__last')).json();
ok(rec.meta.entrada === 'pdf_escaneado' && rec.pessoal.nome === 'Joana Pereira Lima', 'PDF escaneado: gera o resultado');
ok(pedido.messages[1].content[0].type === 'file' && pedido.messages[1].content[0].file.file_data.startsWith('data:application/pdf;base64,JVBER'), 'PDF escaneado: a IA recebe o PDF inteiro');
ok(await somou() === '{"envio_escaneado":1,"envio_gerar":1}', 'painel: 1 tentativa e 1 PDF escaneado que virou resultado ' + await somou());
ok(await pg.evaluate(() => !localStorage.getItem('vc_enviar_v1')), 'rascunho do envio apagado depois do resultado');
await pg.context().close();

// 5 · Erro do arquivo na conferência: troca ali mesmo, sem voltar
await marca(); pg = await celular(); await preencher(pg, SENHA); await gerar(pg);
let t = await erro(pg);
ok(/tem senha/.test(t) && /Trocar arquivo/.test(t) && /Tirar foto do currículo/.test(t) && !/Continuar pelo quiz/.test(t), 'PDF com senha: explica e mostra "Trocar arquivo" e "Tirar foto"');
ok(await pg.evaluate(() => document.documentElement.scrollWidth <= innerWidth), '390 px: aviso sem rolagem lateral');
await pg.screenshot({ path: 'lab/envio/trocar-390.png' });
await pg.setInputFiles('#trocaArquivo', FALSO); await pg.waitForFunction(() => /defeito/.test(document.getElementById('err').textContent));
ok(await pg.locator('label[for=trocaArquivo]').isVisible(), 'trocou por outro com defeito: avisa e deixa trocar de novo');
await pg.setInputFiles('#trocaArquivo', BOM); await pg.waitForFunction(() => /curriculo\.pdf/.test(document.querySelector('.review').textContent));
ok(await pg.isHidden('#err') && await pg.isChecked('.consent input') && /4 de 4/.test(await pg.textContent('#count')) && /Joana Pereira Lima/.test(await pg.textContent('.review')), 'trocou: continua na conferência, com tudo preenchido');
await gerar(pg); rec = await resultado(pg);
ok(rec.meta.entrada === 'pdf', 'arquivo trocado: gera o resultado');
ok(await somou() === '{"envio_erro":1,"envio_erro_arquivo":1,"envio_gerar":1,"envio_recusado":1}', 'painel: 1 pessoa, 1 erro de arquivo ' + await somou());
await pg.context().close();

// 5b · Conferência: tocar na linha abre o campo certo, e "Salvar e voltar" devolve à conferência
pg = await celular(); await preencher(pg, SENHA);
const linha = nome => pg.locator('.review div', { has: pg.locator(`dt:text-is("${nome}")`) });
const foco = () => pg.evaluate(() => document.activeElement.name || '');
const voltou = () => pg.waitForSelector('.review');
ok(await pg.locator('.review__ed').count() === 6 && await pg.evaluate(() => [...document.querySelectorAll('.review div')].every(d => { const b = d.getBoundingClientRect(); return b.height >= 40 && document.elementFromPoint(b.left + 5, Math.min(b.top + 5, innerHeight - 1)); })), 'envio: as 6 linhas têm "Alterar"');
await pg.screenshot({ path: 'lab/envio/conferencia-390.png' });
await linha('Nome').click({ position: { x: 8, y: 8 } }); await pg.waitForSelector('[name=nome]');
ok(await foco() === 'nome' && await pg.isHidden('#back') && await pg.textContent('#next') === 'Salvar e voltar', 'tocar em qualquer ponto da linha "Nome" abre o campo do nome');
await pg.screenshot({ path: 'lab/envio/corrigir-390.png' });
await pg.fill('[name=nome]', 'Joana'); await pg.click('#next');
ok(/nome e sobrenome/.test(await erro(pg)), 'correção inválida não volta para a conferência');
await pg.fill('[name=nome]', 'Joana Souza Lima'); await pg.click('#next'); await voltou();
ok(/Joana Souza Lima/.test(await linha('Nome').textContent()) && /4 de 4/.test(await pg.textContent('#count')) && await pg.textContent('#next') === 'Gerar meu resultado' && await pg.isVisible('#back') && await pg.isChecked('.consent input'), 'salvou: volta direto à conferência, com o nome novo e a autorização marcada');
await linha('Contato').click(); await pg.waitForSelector('[name=whatsapp]'); ok(await foco() === 'whatsapp', '"Contato" abre o WhatsApp'); await pg.click('#next'); await voltou();
await linha('Cidade').click(); await pg.waitForSelector('[name=cidade]'); ok(await foco() === 'cidade', '"Cidade" abre a cidade'); await pg.click('#next'); await voltou();
await linha('Vagas').click(); await pg.waitForSelector('label.chip'); await pg.click('label.chip:has-text("Recepcionista")'); await pg.click('#next'); await voltou();
ok(/Recepcionista/.test(await linha('Vagas').textContent()), '"Vagas" deixa trocar o cargo');
await linha('Foto').click(); ok(await pg.locator('.photo').isVisible(), '"Foto" abre a parte da foto'); await pg.click('#next'); await voltou();
await linha('Arquivo').click(); await pg.waitForSelector('#cvFile', { state: 'attached' }); await pg.setInputFiles('#cvFile', BOM); await pg.waitForSelector('.upl__file:has-text("curriculo.pdf")');
ok(await pg.textContent('#next') === 'Salvar e voltar', '"Arquivo" deixa trocar o currículo'); await pg.click('#next'); await voltou();
await gerar(pg); rec = await resultado(pg);
ok(rec.pessoal.nome === 'Joana Souza Lima' && rec.meta.entrada === 'pdf' && rec.respostas.vagas.length === 2, 'o resultado sai com os dados corrigidos');
await pg.context().close();
pg = await celular(); await pg.goto(`${BASE}/quiz`);
await pg.evaluate(() => localStorage.setItem('vc_quiz_v2', JSON.stringify({ version: 3, at: 7, s: { nome: 'Joana Pereira Lima', email: 'joana@pessoa.test', cidade: 'Dourados, MS', vagas: ['atendente'], temExperiencia: 'nao', escolaridade: { nivel: 'Ensino médio', situacao: 'Concluído', curso: '', instituicao: '', ano: '' }, habilidades: ['Excel'], competencias: ['Organização', 'Responsabilidade'] } })));
await pg.reload(); await voltou();
let certos = [];
for (const [nome, campo] of [['Nome', 'nome'], ['Contato', 'email'], ['Cidade', 'cidade'], ['Vagas', ''], ['Escolaridade', 'escolaridade.nivel'], ['Experiência', ''], ['Qualidades', 'competencias[]'], ['Foto', '']]) {
  await linha(nome).click(); await pg.waitForSelector('.review', { state: 'detached' }); if (await foco() === campo && await pg.textContent('#next') === 'Salvar e voltar') certos.push(nome);
  if (nome === 'Qualidades') await pg.evaluate(() => { if (!document.querySelector('[name="habilidades[]"]:checked')) document.querySelector('[name="habilidades[]"]').click(); });
  await pg.click('#next'); await voltou();
}
ok(certos.length === 8, 'quiz: as 8 linhas abrem a etapa certa e voltam para a conferência: ' + certos.join(', '));
await pg.context().close();

// 6 · A IA falha uma vez: a pessoa nem percebe
await marca(); pg = await celular(); let l0 = await leituras(); await preencher(pg, BOM); await ia('/__falha?n=1&modo=json'); await gerar(pg);
rec = await resultado(pg);
ok(await leituras() - l0 === 2 && rec.analise && await somou() === '{"envio_gerar":1}', 'uma falha da IA: tenta de novo sozinho e entrega, sem erro na tela nem no painel');
await pg.context().close();

// 7 · A IA falha duas vezes: dá para repetir, e o quiz já vem preenchido
await marca(); pg = await celular(); await preencher(pg, BOM); await ia('/__falha?n=2&modo=500'); await gerar(pg); t = await erro(pg);
ok(/Toque de novo em “Gerar meu resultado”/.test(t) && /Continuar pelo quiz/.test(t) && !/Trocar arquivo/.test(t), 'IA fora do ar: ensina a repetir ou seguir pelo quiz');
ok(/"envio_erro_leitura":1/.test(await somou()), 'painel: erro de leitura contado');
ok(await pg.evaluate(() => { const a = document.querySelector('#err a').getBoundingClientRect(), b = document.querySelector('.qnav').getBoundingClientRect(); return a.bottom < b.top - 4; }), '390 px: a barra de baixo não encosta no link do quiz');
await pg.screenshot({ path: 'lab/envio/leitura-390.png' });
await pg.click('#err a'); await pg.waitForURL(/\/quiz$/); await pg.waitForSelector('[name=cidade]');
ok(/Auxiliar administrativo/.test(await pg.textContent('label.chip:has(input:checked)')) && /Dourados/.test(await pg.inputValue('[name=cidade]')), 'quiz: vaga e cidade já preenchidas');
await pg.click('#next'); await pg.waitForSelector('[name=nome]');
ok(await pg.inputValue('[name=nome]') === 'Joana Pereira Lima' && await pg.inputValue('[name=whatsapp]') === '(67) 99888-7766' && await pg.inputValue('[name=email]') === 'joana@pessoa.test', 'quiz: nome, WhatsApp e e-mail já preenchidos');
await pg.fill('[name=nome]', 'Joana P. Lima'); await pg.reload(); await pg.waitForSelector('[name=nome]');
ok(await pg.inputValue('[name=nome]') === 'Joana P. Lima', 'o que a pessoa muda no quiz vale mais que o rascunho do envio');
await pg.context().close();
pg = await celular(); await preencher(pg, BOM); await ia('/__falha?n=2&modo=500'); await gerar(pg); await erro(pg); await gerar(pg);
ok(!!(await resultado(pg)).analise, 'tocar de novo em "Gerar meu resultado" funciona sem escolher o arquivo outra vez');
await pg.context().close();

// 8 · Conexão caída e arquivo que não é currículo
await marca(); pg = await celular(); await preencher(pg, BOM); await pg.route('**/api/importar', r => r.abort()); await gerar(pg); t = await erro(pg);
ok(/A conexão falhou/.test(t) && !/fetch|Failed/i.test(t) && /"envio_erro_conexao":1/.test(await somou()), 'sem internet: aviso em português e contado no painel');
await pg.unroute('**/api/importar');
await pg.context().close();
await marca(); pg = await celular(); await preencher(pg, 'fixtures/bolo.txt'); await gerar(pg); t = await erro(pg);
ok(/Não encontramos um currículo/.test(t) && /Trocar arquivo/.test(t) && /Continuar pelo quiz/.test(t) && /"envio_erro_nao_curriculo":1/.test(await somou()), 'arquivo que não é currículo: trocar ou ir para o quiz');
await pg.context().close();
await marca(); pg = await celular(); await preencher(pg, ESCANEADO); await ia('/__falha?n=1&modo=400'); await gerar(pg); t = await erro(pg);
ok(/Mande uma foto do currículo/.test(t) && /Trocar arquivo/.test(t) && /"envio_erro_arquivo":1/.test(await somou()), 'a IA recusa o PDF escaneado: pede a foto');
await pg.context().close();

// 9 · Computador e painel
pg = await celular(1280); await preencher(pg, SENHA); await gerar(pg); await erro(pg); await pg.screenshot({ path: 'lab/envio/trocar-1280.png' }); await pg.context().close();
const pd = await browser.newPage({ viewport: { width: 1280, height: 900 } }); pd.on('pageerror', e => errs.push(e.message));
await pd.goto(`${BASE}/admin-secret`); await pd.fill('#senha', env.ADMIN_PASSWORD); await pd.click('button[type=submit]');
await pd.click('[data-aba-btn=metricas]'); await pd.waitForSelector('#mtEnvio div');
t = (await pd.textContent('#mtEnvio')).replace(/\s+/g, ' ');
ok(/Tocaram em “Gerar meu resultado”\s?\d/.test(t) && /Tiveram algum erro/.test(t) && /PDF escaneado que virou resultado\s?1/.test(t) && /Ficaram com o código do currículo copiado/.test(await pd.textContent('#mtPix')), 'painel: quadro do envio e cópias do Pix');
await pd.locator('.mt-grid').screenshot({ path: 'lab/envio/painel-1280.png' });
await pd.setViewportSize({ width: 390, height: 844 }); ok(await pd.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'painel em 390 px sem rolagem lateral');

ok(!errs.length, 'nenhum erro de JavaScript' + (errs.length ? ': ' + errs.join(' | ') : ''));
await ia('/__falha?n=0'); await browser.close();
console.log(falhas ? `\n${falhas} FALHA(S)` : '\nTudo certo');
process.exit(falhas ? 1 : 0);
