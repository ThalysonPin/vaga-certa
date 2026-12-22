// Virada para a Promoção de Natal: sobe o site com o preço antigo salvo (R$ 16,90) e um resultado já gerado.
// Sobe os próprios servidores (portas 3401 a 3403) e usa o Asaas simulado.
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import { spawn } from 'node:child_process'; import { createRequire } from 'node:module';
import { chromium } from 'playwright-core';
const RAIZ = path.resolve(import.meta.dirname, '../../..'), sample = JSON.parse(fs.readFileSync(process.argv[2] || 'fixtures/sample.json', 'utf8'));
let falhas = 0; const ok = (c, t) => { console.log((c ? 'OK    ' : 'FALHA ') + t); if (!c) falhas++; };
const dia = createRequire(import.meta.url)(path.join(RAIZ, 'lib/parceiros.js')).dia();
const espera = ms => new Promise(r => setTimeout(r, ms));
async function subir(dir, porta) {
  const p = spawn('node', ['server.js'], { cwd: RAIZ, stdio: 'ignore', env: { ...process.env, PORT: porta, DATA_DIR: dir, SITE_URL: `http://localhost:${porta}`, ASAAS_BASE_URL: 'http://localhost:4600', OPENROUTER_BASE_URL: 'http://localhost:4700', OPENROUTER_API_KEY: 'mock' } });
  const B = `http://localhost:${porta}`;
  for (let i = 0; i < 60; i++) { try { await fetch(B); break; } catch { await espera(200); } }
  const post = (u, b) => fetch(B + u, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(b) }).then(r => r.json());
  return { oferta: () => fetch(B + '/api/oferta').then(r => r.json()), ver: id => fetch(`${B}/api/resultado/${id}`).then(r => r.json()), novo: async () => (await post('/api/analisar', sample)).id,
    pix: id => post('/api/checkout/' + id, { cpf: '52998224725' }), parar: () => new Promise(r => { p.on('exit', r); p.kill(); }) };
}
const pasta = c => { const d = fs.mkdtempSync(path.join(os.tmpdir(), 'vc-natal-')); if (c) fs.writeFileSync(path.join(d, 'config.json'), JSON.stringify({ paymentMode: 'asaas', asaasEnv: 'producao', asaasKey: '$aact_prod_000TESTE', aiEnabled: false, ...c })); return d; };
const ler = d => JSON.parse(fs.readFileSync(path.join(d, 'config.json'), 'utf8'));

// 1) Site novo com outro preço: nada muda
const outro = pasta({ preco: { por: 12.9, de: 64.5 } }); let s = await subir(outro, 3401); let o = await s.oferta(); await s.parar();
ok(o.por === 12.9 && !o.nome && !ler(outro).precoAntigo, 'com outro preço salvo, a virada não acontece');

// 2) O preço que está no ar vira R$ 19,89, só para resultados novos; o nome e a data valem até 26/12
const natal = dia <= '2026-12-26';
const d = pasta({ preco: { por: 16.9, de: 91 }, precoAntigo: { ate: '2000-01-01', por: 16.9, de: 91 } });
s = await subir(d, 3402); const velho = await s.novo(), comPix = await s.novo(); const p1 = await s.pix(comPix); await s.parar();
const c = ler(d); delete c.precoAntigo; fs.writeFileSync(path.join(d, 'config.json'), JSON.stringify(c));
s = await subir(d, 3403); o = await s.oferta(); const novo = await s.novo();
ok(o.por === 19.89 && o.de === 91 && o.desconto === 78 && o.fim === (natal ? '2026-12-26' : '') && o.nome === (natal ? 'Promoção de Natal' : ''), `oferta nova: R$ ${o.por} (-${o.desconto}%), ${o.nome || 'sem nome'} até ${o.fim || 'sem data'}`);
let v = await s.ver(novo), a = await s.ver(velho);
ok(v.preco.por === 19.89 && (await s.pix(novo)).pix.valor === 19.89, 'resultado novo: página e Pix a R$ 19,89');
ok(a.preco.por === 16.9 && a.preco.fixo && !a.preco.nome && !a.preco.fim && (await s.pix(velho)).pix.valor === 16.9, 'resultado antigo: página e Pix continuam a R$ 16,90, sem prazo');
a = await s.ver(comPix); ok(p1.pix.valor === 16.9 && a.pix.valor === 16.9 && a.preco.por === 16.9, 'Pix gerado antes continua valendo, a R$ 16,90');
const nav = await chromium.launch({ executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome' }), cx = await nav.newContext({ viewport: { width: 390, height: 844 } }); await cx.addInitScript(() => localStorage.setItem('vc_cookies', 'nao'));
const tela = async id => { const pg = await cx.newPage(); await pg.goto(`http://localhost:3403/resultado/${id}`); await pg.waitForSelector('#liberar'); await pg.waitForFunction(() => window.VCSaida); await pg.evaluate(() => VCSaida.abrir()); return { of: await pg.textContent('#liberar'), sd: await pg.textContent('.vcs') }; };
const tn = await tela(novo), ta = await tela(velho); await nav.close();
ok(/19,89/.test(tn.of) && (!natal || /Promoção de Natal · preço garantido até 26\/12\/2026/.test(tn.of) && /Promoção de Natal/.test(tn.sd) && !/tempo limitado/.test(tn.sd)), 'tela do resultado novo: Promoção de Natal, R$ 19,89 e prazo');
ok(/16,90/.test(ta.of) && !/Natal|19,89/.test(ta.of + ta.sd) && /Seu preço está guardado/.test(ta.sd) && !/tempo limitado|qualquer momento/.test(ta.sd), 'tela do resultado antigo: R$ 16,90, sem Natal e sem dizer que o preço vai acabar');
const ate = ler(d).precoAntigo.ate; await s.parar();

// 3) Reiniciar não repete a virada, nem se o dono voltar o preço no painel
const x = ler(d); x.preco = { por: 16.9, de: 91 }; x.ofertaNome = ''; fs.writeFileSync(path.join(d, 'config.json'), JSON.stringify(x));
s = await subir(d, 3403); o = await s.oferta(); await s.parar();
ok(o.por === 16.9 && !o.nome && ler(d).precoAntigo.ate === ate, 'reiniciar não muda de novo o que foi salvo no painel');
// 4) Acabou o Natal: novos continuam em R$ 19,89, sem o nome; antigos no preço deles
x.preco = { por: 19.89, de: 91 }; x.ofertaFim = '2026-12-01'; fs.writeFileSync(path.join(d, 'config.json'), JSON.stringify(x));
s = await subir(d, 3403); v = await s.ver(novo); a = await s.ver(velho); await s.parar();
ok(v.preco.por === 19.89 && v.preco.desconto === 78 && !v.preco.nome && !v.preco.fim && a.preco.por === 16.9, 'depois de 26/12: resultado novo continua a R$ 19,89, sem Natal; antigo a R$ 16,90');
for (const f of [outro, d]) fs.rmSync(f, { recursive: true, force: true });
process.exit(falhas ? 1 : 0);
