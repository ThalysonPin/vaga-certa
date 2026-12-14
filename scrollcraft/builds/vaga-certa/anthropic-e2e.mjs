// Provedor da IA escolhido no painel: OpenRouter ou Anthropic (API do Claude).
// Uso: BASE=http://localhost:3002 DATA_DIR=... node anthropic-e2e.mjs fixtures/sample.json
// Requer: mock-openrouter (4700, que também simula a Anthropic) e servidor com
// OPENROUTER_BASE_URL=http://localhost:4700 ANTHROPIC_BASE_URL=http://localhost:4700 OPENROUTER_API_KEY=mock (sem ANTHROPIC_API_KEY).
import fs from 'node:fs';
import { chromium } from 'playwright-core';
import { semAvisoCookies } from './fixtures/sem-aviso.mjs';
const BASE = process.env.BASE || 'http://localhost:3002', MOCK = 'http://localhost:4700', DATA = process.env.DATA_DIR;
const env = Object.fromEntries(fs.readFileSync('../../../.env', 'utf8').split('\n').filter(l => l.includes('=')).map(l => [l.split('=')[0], l.slice(l.indexOf('=') + 1)]));
const sample = JSON.parse(fs.readFileSync(process.argv[2], 'utf8'));
let falhas = 0; const ok = (c, m) => { if (!c) falhas++; console.log((c ? 'OK   ' : 'FALHA') + ' ' + m); };
fs.mkdirSync('lab/anthropic', { recursive: true });
const ipf = () => ({ 'X-Forwarded-For': `10.7.${Math.floor(Math.random() * 250)}.${Math.floor(Math.random() * 250)}` });
const sleep = ms => new Promise(r => setTimeout(r, ms));
const FOTO = 'data:image/jpeg;base64,' + fs.readFileSync('lab/foto-teste.jpg').toString('base64');
const DOCX = 'data:application/vnd.openxmlformats-officedocument.wordprocessingml.document;base64,' + fs.readFileSync('fixtures/cv.docx').toString('base64');
const BOA = 'sk-ant-api03-testeboa0000000000000000000000';

const login = await fetch(`${BASE}/admin-secret/login`, { method: 'POST', redirect: 'manual', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: 'senha=' + encodeURIComponent(env.ADMIN_PASSWORD) });
const cookie = (login.headers.get('set-cookie') || '').split(';')[0];
const admRaw = (p, body) => fetch(`${BASE}/admin-secret/api/${p}`, { method: body ? 'POST' : 'GET', headers: { Cookie: cookie, 'X-VC-Admin': '1', 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });
const adm = (p, body) => admRaw(p, body).then(r => r.json());
const ant = () => fetch(`${MOCK}/__anthropic`).then(r => r.json());
const fotos = () => fetch(`${MOCK}/__fotos`).then(r => r.json()).then(j => j.pedidos);
const criar = async extra => (await (await fetch(`${BASE}/api/analisar`, { method: 'POST', headers: { 'Content-Type': 'application/json', ...ipf() }, body: JSON.stringify({ ...sample, ...extra }) })).json()).id;
const importar = body => fetch(`${BASE}/api/importar`, { method: 'POST', headers: { 'Content-Type': 'application/json', ...ipf() }, body: JSON.stringify({ nome: 'Joana Pereira Lima', whatsapp: '67999998888', vagas: ['aux-adm'], consentimento: true, ...body }) });
const rec = id => JSON.parse(fs.readFileSync(`${DATA}/results/${id}.json`, 'utf8'));

// 1 · Painel: só troca para a Anthropic com chave
await adm('config', { clearAnthropicKey: true, provedorIA: 'openrouter', aiEnabled: true, paymentMode: 'teste', importarAtivo: true, fotoIA: true, anthropicModelo: '', anthropicEsforco: 'medium' });
await fetch(`${MOCK}/__foto?modo=ok&ms=800`);
let cfg = await adm('config');
ok(cfg.provedorIA === 'openrouter' && cfg.anthropicKeyFonte === 'nenhuma' && cfg.anthropicModelo === 'claude-opus-5-5' && cfg.anthropicEsforco === 'medium', 'padrão: OpenRouter; Anthropic sem chave, modelo claude-opus-5-5, esforço médio');
let r = await admRaw('config', { provedorIA: 'anthropic' });
ok(r.status === 400 && /chave da Anthropic/.test((await r.json()).erro), 'sem chave, o painel não deixa trocar para a Anthropic');
ok((await adm('config')).provedorIA === 'openrouter', 'continua na OpenRouter depois da recusa');
r = await admRaw('config', { anthropicKey: 'sk-or-v1-isso-nao-e-anthropic' });
ok(r.status === 400 && /sk-ant-/.test((await r.json()).erro), 'chave que não é da Anthropic é recusada');
await adm('config', { anthropicKey: BOA });
cfg = await adm('config');
ok(cfg.anthropicKeyFonte === 'painel' && /^sk-ant/.test(cfg.anthropicKeyMasked) && !cfg.anthropicKeyMasked.includes('testeboa0000000000') && !JSON.stringify(cfg).includes(BOA), 'chave salva e mascarada; a chave inteira não volta para o navegador');
ok(cfg.provedorIA === 'openrouter', 'salvar a chave não troca o provedor sozinho');
await adm('config', { provedorIA: 'anthropic' });
cfg = await adm('config');
ok(cfg.provedorIA === 'anthropic' && cfg.iaNoAr === true && cfg.importarNoAr === true && cfg.fotoIANoAr === true, 'com chave, troca para a Anthropic; IA, envio e foto no ar');

// 2 · Testar conexão
let a0 = (await ant()).pedidos;
const t = await adm('testar', {});
let A = (await ant()).last;
ok(t.ok && t.provedor === 'Anthropic' && t.modelo === 'claude-opus-5-5', 'testar conexão vai pela Anthropic: ' + t.provedor + ', ' + t.modelo);
ok(A.key === BOA && /^\d{4}-\d{2}-\d{2}$/.test(A.version), 'chave do painel enviada pelo SDK oficial, com anthropic-version ' + A.version);
ok(A.model === 'claude-opus-5-5' && A.max_tokens === 16000 && A.output_config && A.output_config.effort === 'medium' && A.temperature === undefined && !A.thinking, 'pedido: claude-opus-5-5, 16000 tokens, esforço médio, sem temperature e sem desligar o pensamento');
ok(/server-side-fallback-2026-07-01/.test(A.beta) && A.fallbacks === 'default', 'recusa do modelo cai no fallback automático da Anthropic');

// 3 · Quiz
const id1 = await criar();
A = (await ant()).last;
let res1 = rec(id1);
ok(res1.meta.fonte === 'anthropic' && res1.meta.modelo === 'claude-opus-5-5' && res1.analise.curriculo.resumo.length > 50, 'quiz: currículo escrito pela Anthropic (fonte anthropic, claude-opus-5-5)');
ok(Array.isArray(A.system) && A.system[0].cache_control && A.system[0].cache_control.type === 'ephemeral' && /REGRAS DE ATS/.test(A.system[0].text), 'prompt do sistema vai no campo system, com cache');
ok(A.messages.length === 1 && A.messages[0].role === 'user' && /Respostas do quiz/.test(A.messages[0].content), 'mensagens só com o usuário (nada de role system dentro de messages)');
const lista = await adm('resultados');
ok(lista.itens.find(x => x.id === id1).fonte === 'anthropic' && lista.ia >= 1, 'painel conta o resultado como escrito pela IA');

// 4 · Enviar meu currículo: Word e foto
r = await importar({ arquivo: DOCX });
let j = await r.json();
A = (await ant()).last;
ok(r.status === 200 && j.id && rec(j.id).meta.fonte === 'anthropic' && /ENTRADA DIFERENTE/.test(A.system[0].text), 'Word enviado: lido e reescrito pela Anthropic');
r = await importar({ arquivo: FOTO });
j = await r.json();
A = (await ant()).last;
const img = A.messages[0].content.find && A.messages[0].content.find(b => b.type === 'image');
ok(r.status === 200 && img && img.source.type === 'base64' && img.source.media_type === 'image/jpeg' && img.source.data.length > 1000 && !JSON.stringify(A).includes('image_url'), 'foto do currículo vai como imagem base64 no formato da Anthropic');

// 5 · Foto profissional continua pela OpenRouter
const f0 = await fotos();
const id2 = await criar({ foto: FOTO });
const a1 = (await ant()).pedidos;
let v; for (let i = 0; i < 40; i++) { v = await (await fetch(`${BASE}/api/resultado/${id2}`)).json(); if (v.fotoPro && v.fotoPro.status === 'pronta') break; await sleep(250); }
ok(v.fotoPro && v.fotoPro.status === 'pronta' && (await fotos()) === f0 + 1, 'foto profissional gerada pela OpenRouter mesmo com a Anthropic escolhida');
ok((await ant()).pedidos === a1, 'nenhum pedido de imagem foi para a Anthropic');

// 6 · Carta de apresentação depois do pagamento
await fetch(`${BASE}/api/checkout/${id1}`, { method: 'POST', headers: { 'Content-Type': 'application/json', ...ipf() }, body: '{}' });
let carta; for (let i = 0; i < 30; i++) { await sleep(250); carta = rec(id1).carta; if (carta) break; }
ok(carta && carta.fonte === 'anthropic' && carta.paragrafos.length === 3, 'carta de apresentação escrita pela Anthropic');

// 7 · Modelo e esforço do painel
await adm('config', { anthropicModelo: 'claude-haiku-5-5', anthropicEsforco: 'low' });
await adm('testar', {});
A = (await ant()).last;
ok(A.model === 'claude-haiku-5-5' && A.output_config.effort === 'low' && !/server-side-fallback/.test(A.beta) && A.fallbacks === undefined, 'modelo e esforço do painel valem no pedido (Haiku 5.5, baixo, sem fallback)');
r = await admRaw('config', { anthropicEsforco: 'turbo' });
ok((await adm('config')).anthropicEsforco === 'low', 'esforço inválido é ignorado');
await adm('config', { anthropicModelo: '', anthropicEsforco: 'medium' });
ok((await adm('config')).anthropicModelo === 'claude-opus-5-5', 'modelo vazio volta para claude-opus-5-5');

// 8 · Sem crédito na Anthropic
await adm('config', { anthropicKey: 'sk-ant-api03-semcredito000000000000000000' });
const id3 = await criar();
let res3 = rec(id3);
ok(res3.meta.fonte === 'local' && /Anthropic/.test(res3.meta.erro) && /credit balance/.test(res3.meta.erro), 'sem crédito: o quiz usa o gerador local e anota o erro da Anthropic');
cfg = await adm('config');
ok(cfg.anthropicPausadaAte && cfg.iaNoAr === false && cfg.importarNoAr === false, 'chave sem crédito fica pausada e o “Enviar meu currículo” some');
r = await importar({ arquivo: DOCX });
ok(r.status !== 200, 'envio de currículo não passa com a chave pausada');
await adm('config', { anthropicKey: BOA });
cfg = await adm('config');
ok(!cfg.anthropicPausadaAte && cfg.iaNoAr === true && cfg.importarNoAr === true, 'chave boa salva: tudo volta ao ar');

// 9 · Voltar para a OpenRouter
a0 = (await ant()).pedidos;
await adm('config', { provedorIA: 'openrouter' });
const id4 = await criar();
ok(rec(id4).meta.fonte !== 'anthropic' && (await ant()).pedidos === a0, 'de volta à OpenRouter: nenhum pedido vai para a Anthropic');
await adm('config', { provedorIA: 'anthropic' });
await adm('config', { clearAnthropicKey: true });
cfg = await adm('config');
ok(cfg.provedorIA === 'openrouter' && cfg.anthropicKeyFonte === 'nenhuma', 'apagar a chave em uso volta o site para a OpenRouter');

// 10 · Painel no navegador
await adm('config', { anthropicKey: BOA, provedorIA: 'anthropic' });
const browser = semAvisoCookies(await chromium.launch({ executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome' }));
const pg = await (await browser.newContext({ viewport: { width: 1280, height: 900 } })).newPage();
const errs = []; pg.on('pageerror', e => errs.push(e.message));
await pg.goto(`${BASE}/admin-secret`); await pg.fill('#senha', env.ADMIN_PASSWORD); await pg.click('button[type=submit]');
await pg.click('[data-aba-btn=ia]'); await pg.waitForSelector('#anthropicKeyInfo');
await pg.waitForFunction(() => /Chave ativa/.test(document.getElementById('anthropicKeyInfo').textContent));
ok(await pg.isChecked('input[name=prov][value=anthropic]') && /Anthropic \(claude-opus-5-5\)/.test(await pg.textContent('#provInfo')), 'painel: “Anthropic” marcado e o texto diz quem escreve agora');
ok(/sempre feita pela OpenRouter/.test(await pg.textContent('#provInfo')), 'painel avisa que a foto continua pela OpenRouter');
await pg.click('label:has(input[name=prov][value=openrouter])');
await pg.waitForFunction(() => /Provedor: OpenRouter/.test(document.getElementById('provMsg').textContent));
ok((await adm('config')).provedorIA === 'openrouter', 'clicar em “OpenRouter” no painel troca o provedor');
await pg.click('label:has(input[name=prov][value=anthropic])');
await pg.waitForFunction(() => /Provedor: Anthropic/.test(document.getElementById('provMsg').textContent));
await pg.click('#test');
await pg.waitForFunction(() => /Conectado|Falhou/.test(document.getElementById('msg').textContent), null, { timeout: 15000 });
ok(/Conectado \(Anthropic\)\. Modelo claude-opus-5-5/.test(await pg.textContent('#msg')), 'botão “Testar conexão”: ' + await pg.textContent('#msg'));
await pg.locator('#h-ia').locator('xpath=ancestor::section').screenshot({ path: 'lab/anthropic/painel-ia.png' });
ok(!errs.length, 'painel sem erros de JavaScript' + (errs.length ? ': ' + errs.join(' | ') : ''));
await browser.close();

await adm('config', { provedorIA: 'openrouter' });
await adm('config', { clearAnthropicKey: true });
console.log(falhas ? `\n${falhas} FALHA(S)` : '\nTUDO OK');
process.exit(falhas ? 1 : 0);
