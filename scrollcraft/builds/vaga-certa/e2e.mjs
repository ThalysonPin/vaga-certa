// Ponta a ponta: quiz real no navegador -> resultado -> proteção -> pagamento (modo teste) -> download.
import { chromium } from 'playwright-core';
import { semAvisoCookies } from './fixtures/sem-aviso.mjs';
import { passarPlano } from './fixtures/plano.mjs';
import fs from 'node:fs';
import path from 'node:path';

const BASE = process.env.BASE || 'http://localhost:3001';
const OUT = path.resolve('lab/e2e'); fs.mkdirSync(OUT, { recursive: true });
const env = Object.fromEntries(fs.readFileSync('../../../.env', 'utf8').split('\n').filter(l => l.includes('=')).map(l => [l.split('=')[0], l.slice(l.indexOf('=') + 1)]));
const W = +(process.argv[2] || 1280), H = +(process.argv[3] || 900);
const tag = W < 600 ? 'm' : 'd';

const browser = semAvisoCookies(await chromium.launch({ executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: true }));
const ctx = await browser.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: 1 });
const page = await ctx.newPage();
const errors = [];
page.on('pageerror', e => errors.push(String(e)));
page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });

const shot = async n => page.screenshot({ path: `${OUT}/${tag}-${n}.png`, fullPage: false });
const next = async () => { await page.click('#next'); await page.waitForTimeout(250); };

{ const a0 = await ctx.newPage(); await a0.goto(`${BASE}/admin-secret`); await a0.fill('#senha', env.ADMIN_PASSWORD); await a0.click('button[type=submit]'); await a0.click('[data-aba-btn=pagamento]'); await a0.waitForSelector('input[name=pm]'); await a0.waitForTimeout(300); await a0.click('label:has-text("Desligado")'); await a0.waitForTimeout(300); await a0.close(); }
await page.goto(`${BASE}/quiz`);
await page.evaluate(() => localStorage.clear()); await page.reload();
// 1 · cargo e cidade
const vis = await passarPlano(page, { vagas: ['Auxiliar administrativo', 'Recepcionista', 'Atendente'] });
console.log('início:', vis.count);
await page.fill('[name=nome]', 'Lucas Pereira Gomes'); await page.fill('[name=idade]', '19');
await page.fill('[name=whatsapp]', '67998887766'); console.log('máscara whatsapp:', await page.inputValue('[name=whatsapp]'));
await page.fill('[name=email]', 'lucas.gomes@gmail.com'); await shot('04-contato'); await next();
await page.selectOption('[name="escolaridade.nivel"]', 'Ensino médio'); await page.click('label:has-text("Cursando")'); await page.fill('[name="escolaridade.ano"]', '2025');
await page.click('[data-extra=cursos] summary');
await page.fill('[name="cursos.0.nome"]', 'Informática básica'); await page.fill('[name="cursos.0.instituicao"]', 'SENAC');
await page.click('[data-extra=idiomas] summary');
await page.click('label.check:has-text("Espanhol")'); await page.waitForTimeout(150); await page.click('label.chip:has-text("Intermediário")'); await next();
await page.click('label:has-text("Ainda não")'); await page.fill('[name=informal]', 'Ajudo na oficina do meu pai aos sábados, atendo clientes e organizo as peças'); await shot('07-exp'); await next();
await page.click('text=Atendimento ao público'); await page.click('text=Informática básica');
for (const c of ['Proatividade', 'Aprender rápido', 'Responsabilidade']) await page.click(`label.chip:has-text("${c}")`);
await page.click('[data-extra=sobre] summary');
await page.fill('[name=palavras]', 'esforçado, educado, curioso'); await page.fill('[name=conquista]', 'Organizei o estoque de peças da oficina numa planilha'); await next();
await page.click('text=Tarde'); await page.click('label:has-text("Posso começar")'); await next();
await page.setInputFiles('#fileFoto', 'lab/foto-teste.jpg'); await page.waitForTimeout(700); await shot('13-foto'); await next();
await next(); console.log('validação consentimento:', await page.textContent('#err'));
await page.check('.consent input'); await shot('14-revisao');
await Promise.all([page.waitForURL(/\/resultado\//, { timeout: 90000 }), page.click('#next')]);
await page.waitForSelector('.rintro h1'); await page.waitForTimeout(800);
const url = page.url(); const id = url.split('/').pop(); console.log('resultado:', url);
await shot('20-resultado');
await page.screenshot({ path: `${OUT}/${tag}-21-resultado-full.png`, fullPage: true });

// proteção: antes da compra não há prévia dos currículos na página nem os textos na resposta da API
const confere = (c, m) => { console.log((c ? 'OK    ' : 'FALHA ') + m); if (!c) errors.push('FALHA: ' + m); };
confere(await page.locator('.cvframe, .cv, #cvsec').count() === 0, 'antes da compra: nenhuma prévia de currículo na página');
const apiAntes = await (await page.request.get(`${BASE}/api/resultado/${id}`)).json();
confere(!apiAntes.analise.curriculo && !apiAntes.pessoal.whatsapp && !apiAntes.pessoal.email, 'antes da compra: a API não entrega o currículo nem o contato');
confere(await page.locator('#liberar .offer__price').count() === 1 && await page.locator('#pay').count() === 1, 'oferta com preço e botão do Pix');
await page.emulateMedia({ media: 'print' }); await page.screenshot({ path: `${OUT}/${tag}-24-print.png` }); await page.emulateMedia({ media: 'screen' });

// pagamento desligado
await page.click('#pay'); await page.waitForTimeout(600); console.log('pagamento desligado:', await page.textContent('#payMsg'));
const dl = await page.request.get(`${BASE}/curriculo/${id}/simples`, { maxRedirects: 0 }); confere(dl.status() !== 200, 'download antes de pagar bloqueado: ' + dl.status());

// admin -> modo teste
{ const c2 = await browser.newContext(); const a2 = await c2.newPage(); await a2.goto(`${BASE}/admin-secret`); await a2.fill('#senha', 'errada123'); await a2.click('button[type=submit]'); console.log('senha errada:', await a2.textContent('#e')); await c2.close(); }
const admin = await ctx.newPage();
await admin.goto(`${BASE}/admin-secret`); await admin.click('[data-aba-btn=resultados]'); await admin.waitForSelector('#rows tr td');
await admin.waitForTimeout(500); await admin.screenshot({ path: `${OUT}/${tag}-30-admin.png`, fullPage: true });
await admin.click('[data-aba-btn=pagamento]'); await admin.click('label:has-text("Teste")'); await admin.waitForTimeout(400); console.log('admin:', await admin.textContent('#msg'));

await page.click('#pay'); await page.waitForSelector('.unlocked', { timeout: 10000 }); await page.waitForTimeout(500);
const apiDepois = await (await page.request.get(`${BASE}/api/resultado/${id}`)).json();
confere(!!apiDepois.analise.curriculo && apiDepois.pessoal.whatsapp === '(67) 99888-7766', 'depois da compra: a API entrega o currículo e o contato');
confere(await page.locator('a[href$="/simples.pdf"]').count() === 1 && await page.locator('a[href$="/foto.pdf"]').count() === 1 && await page.locator('a[href$="/carta.pdf"]').count() === 1, 'depois da compra: botões para baixar os 2 currículos e a carta');
console.log('close friends na página:', (await page.locator('#ig').count()) + (await page.getByText('Close Friends').count()));
await page.fill('#li', 'linkedin.com/in/lucas-gomes'); await page.click('form[data-vip=linkedin] button'); await page.waitForSelector('.vip-done');
await page.locator('#liberar').screenshot({ path: `${OUT}/${tag}-40-liberado.png` });
for (const v of ['simples', 'foto']) { const r = await page.request.get(`${BASE}/curriculo/${id}/${v}.pdf`); const b = await r.body(); fs.writeFileSync(`${OUT}/${tag}-${v}.pdf`, b); console.log('pdf', v, r.status(), r.headers()['content-type'], r.headers()['content-disposition'], b.slice(0, 5).toString(), b.length); }
const d2 = await ctx.newPage(); await d2.goto(`${BASE}/curriculo/${id}/foto`); await d2.waitForTimeout(600);
await d2.screenshot({ path: `${OUT}/${tag}-41-download.png` });
await admin.click('label:has-text("Desligado")'); await admin.waitForTimeout(300);
console.log('erros de console:', errors.length ? errors : 'nenhum');
await browser.close();
if (errors.length) process.exit(1);
