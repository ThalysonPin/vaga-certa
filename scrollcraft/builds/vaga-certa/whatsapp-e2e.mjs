// Número de WhatsApp com +55 (preenchimento automático do celular): não pode sair cortado.
// Uso: BASE=http://localhost:3002 DATA_DIR=... node whatsapp-e2e.mjs fixtures/sample.json
import fs from 'node:fs';
import { chromium, devices } from 'playwright-core';
import { semAvisoCookies } from './fixtures/sem-aviso.mjs';
import { passarPlano } from './fixtures/plano.mjs';

const BASE = process.env.BASE || 'http://localhost:3002', DATA = process.env.DATA_DIR;
const sample = JSON.parse(fs.readFileSync(process.argv[2], 'utf8'));
let falhas = 0; const ok = (c, m) => { if (!c) falhas++; console.log((c ? 'OK   ' : 'FALHA') + ' ' + m); };

const browser = semAvisoCookies(await chromium.launch({ executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome' }));
const ctx = await browser.newContext({ ...devices['Pixel 7'] });
const pg = await ctx.newPage(); const errs = []; pg.on('pageerror', e => errs.push(String(e)));
await pg.goto(`${BASE}/quiz`); await pg.evaluate(() => localStorage.removeItem('vc_quiz_v2')); await pg.reload();
await passarPlano(pg, { vagas: ['Atendente'] });
await pg.fill('[name=nome]', 'Ana Teste'); await pg.fill('[name=idade]', '19'); await pg.click('#next'); await pg.waitForSelector('[name=whatsapp]');
const campo = '[name=whatsapp]';
const casos = [
  ['+55 67 99888-7766', 'preenchimento automático com +55'],
  ['+55 (67) 99888-7766', '+55 com parênteses'],
  ['5567998887766', '55 colado no número'],
  ['067998887766', 'com 0 de operadora'],
  ['67998887766', 'sem nada a mais'],
  ['(67) 99888-7766', 'já formatado']
];
for (const [v, nome] of casos) {
  await pg.fill(campo, v);
  ok(await pg.inputValue(campo) === '(67) 99888-7766', `${nome}: "${v}" → ${await pg.inputValue(campo)}`);
}
await pg.fill(campo, ''); await pg.locator(campo).pressSequentially('5567998887766', { delay: 15 });
ok(await pg.inputValue(campo) === '(67) 99888-7766', 'digitando 55 + número, dígito por dígito → ' + await pg.inputValue(campo));
await pg.fill(campo, ''); await pg.locator(campo).pressSequentially('6733214567', { delay: 15 });
ok(await pg.inputValue(campo) === '(67) 3321-4567', 'fixo com 10 dígitos continua certo → ' + await pg.inputValue(campo));
ok(+(await pg.getAttribute(campo, 'maxlength')) >= 20, 'o campo aceita "+55 (67) 99888-7766" inteiro (o navegador corta o preenchimento automático no limite do campo)');

// Servidor: quem mandar com +55 (ou de uma versão antiga da página) fica com o número certo
const novo = async w => {
  const r = await (await fetch(`${BASE}/api/analisar`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Forwarded-For': '10.77.' + Math.floor(Math.random() * 250) + '.1' }, body: JSON.stringify({ ...sample, whatsapp: w }) })).json();
  return JSON.parse(fs.readFileSync(`${DATA}/results/${r.id}.json`, 'utf8')).pessoal.whatsapp;
};
ok(await novo('+55 67 99888-7766') === '(67) 99888-7766', 'servidor tira o +55');
ok(await novo('(55) 67998-8877') === '(55) 67998-8877', 'número já cortado por versão antiga: o servidor não inventa dígitos');
ok(await novo('+351 912 345 678') === '+351 912 345 678', 'número de fora do Brasil fica como veio');
ok(!errs.length, 'sem erros de JavaScript' + (errs.length ? ': ' + errs.join(' | ') : ''));
await browser.close();
process.exit(falhas ? 1 : 0);
