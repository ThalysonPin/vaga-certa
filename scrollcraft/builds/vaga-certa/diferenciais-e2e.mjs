// Oferta do resultado: acesso vitalício, suporte humanizado e print de depoimento enviado pelo painel.
// Uso: BASE=http://localhost:3002 DATA_DIR=... node diferenciais-e2e.mjs fixtures/sample.json
import fs from 'node:fs'; import { chromium } from 'playwright-core'; import { semAvisoCookies } from './fixtures/sem-aviso.mjs';
const BASE = process.env.BASE || 'http://localhost:3002', DATA = process.env.DATA_DIR;
let falhas = 0; const ok = (c, m) => { if (!c) falhas++; console.log((c ? 'OK   ' : 'FALHA') + ' ' + m); };
const env = Object.fromEntries(fs.readFileSync('../../../.env', 'utf8').split('\n').filter(l => l.includes('=')).map(l => [l.split('=')[0], l.slice(l.indexOf('=') + 1)]));
const sample = JSON.parse(fs.readFileSync(process.argv[2], 'utf8')); fs.mkdirSync('lab/diferenciais', { recursive: true });
const id = (await (await fetch(`${BASE}/api/analisar`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(sample) })).json()).id;
const view = async () => (await fetch(`${BASE}/api/resultado/${id}`)).json();
const b = semAvisoCookies(await chromium.launch({ executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome' })), errs = [];
const adm = await b.newPage({ viewport: { width: 1280, height: 900 } }); adm.on('pageerror', e => errs.push(String(e)));
await adm.goto(`${BASE}/admin-secret`); await adm.fill('#senha', env.ADMIN_PASSWORD); await adm.click('button[type=submit]'); await adm.click('[data-aba-btn=site]');
const cfg = x => adm.evaluate(x => fetch('/admin-secret/api/config', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-VC-Admin': '1' }, body: JSON.stringify(x) }).then(r => r.status), x);
await cfg({ paymentMode: 'asaas', asaasKey: '$aact_hmlg_000TESTE', suporteWhatsapp: '(67) 99123-4567' });

const pg = await b.newPage({ viewport: { width: 390, height: 844 } }); pg.on('pageerror', e => errs.push(String(e)));
await pg.goto(`${BASE}/resultado/${id}`); await pg.waitForSelector('.offer');
const t = await pg.textContent('.perks');
ok(/Acesso vitalício/.test(t) && /Suporte 100% humanizado/.test(t) && /WhatsApp/.test(t), 'oferta destaca acesso vitalício e suporte humanizado');
ok(/Pagamento único via Pix · Sem assinatura · Acesso vitalício/.test(await pg.textContent('.checkout')), 'abaixo do preço: pagamento único, sem assinatura, acesso vitalício');
ok(await pg.locator('.depo').count() === 0 && (await view()).depoimento === null, 'sem print enviado, nenhum depoimento aparece');
await cfg({ suporteWhatsapp: '' }); await pg.reload(); await pg.waitForSelector('.offer');
ok(await pg.locator('.perks li').count() === 1, 'sem WhatsApp de suporte configurado, não promete suporte'); await cfg({ suporteWhatsapp: '(67) 99123-4567' });

// Print pelo painel (imagem de teste, em pé como um print de celular)
ok(/conversa real, com a autorização/.test(await adm.textContent('#aba-site')) && /Sem print/.test(await adm.textContent('#depPrev')), 'painel pede conversa real, com autorização e dados cobertos');
const jpg = Buffer.from(await adm.evaluate(() => { const c = document.createElement('canvas'); c.width = 1080; c.height = 1300; const g = c.getContext('2d'); g.fillStyle = '#e9e4dc'; g.fillRect(0, 0, 1080, 1300); g.fillStyle = '#fff'; g.fillRect(60, 400, 900, 300); g.fillStyle = '#333'; g.font = '64px sans-serif'; g.fillText('IMAGEM DE TESTE', 110, 570); return c.toDataURL('image/jpeg', 0.9).split(',')[1]; }), 'base64');
const exif = Buffer.concat([Buffer.from([0xFF, 0xE1, 0, 24]), Buffer.from('Exif\0\0SEGREDO-GPS-1234')]);
fs.writeFileSync('lab/diferenciais/print.jpg', Buffer.concat([jpg.subarray(0, 2), exif, jpg.subarray(2)]));
await adm.setInputFiles('#depImg', 'lab/diferenciais/print.jpg'); await adm.waitForFunction(() => /Imagem enviada|Falhou/.test(document.getElementById('depMsg').textContent));
ok(/Imagem enviada/.test(await adm.textContent('#depMsg')) && await adm.locator('#depPrev img').count() === 1, 'print enviado pelo painel: ' + await adm.textContent('#depMsg'));
await adm.fill('#depTxt', 'Texto "de teste" <b>'); await adm.click('#depSave'); await adm.waitForFunction(() => /Texto salvo/.test(document.getElementById('depMsg').textContent));
await adm.locator('#aba-site .arte').screenshot({ path: 'lab/diferenciais/painel.png' });
const d = (await view()).depoimento, img = await fetch(BASE + d.url), buf = Buffer.from(await img.arrayBuffer());
ok(img.status === 200 && /^image\//.test(img.headers.get('content-type')) && img.headers.get('x-robots-tag') === 'noindex' && d.largura === 1080 && !buf.includes('SEGREDO-GPS'), 'print no ar, fora do Google e sem os dados escondidos da foto');
ok(!JSON.stringify(d).includes('print.jpg'), 'o nome do arquivo não vai para a página');
for (const w of [320, 390, 1280]) {
  await pg.setViewportSize({ width: w, height: 844 }); await pg.reload(); await pg.waitForSelector('.depo img'); await pg.locator('.depo img').scrollIntoViewIfNeeded(); await pg.waitForFunction(() => document.querySelector('.depo img').naturalWidth > 0);
  const m = await pg.evaluate(() => ({ x: document.documentElement.scrollWidth - innerWidth, i: document.querySelector('.depo img').getBoundingClientRect(), o: document.querySelector('.depo').getBoundingClientRect(), alt: document.querySelector('.depo img').alt, ordem: [...document.querySelectorAll('.depo, .perks, .guarantee, .checkout')].map(e => e.className).join() }));
  ok(m.x <= 0 && m.i.left >= m.o.left && m.i.right <= m.o.right && m.alt === 'Conversa no WhatsApp: Texto "de teste" <b>' && /depo,perks,guarantee,checkout/.test(m.ordem), `em ${w} px: print, destaques e garantia antes do preço, print dentro do cartão`);
  await pg.locator('.valor').screenshot({ path: `lab/diferenciais/oferta-${w}.png` });
}
ok(await adm.evaluate(() => fetch('/admin-secret/api/depoimento/imagem', { method: 'POST', headers: { 'X-VC-Admin': '1' }, body: '<svg onload=alert(1)>' }).then(r => r.status)) === 400 && [401, 403].includes((await fetch(`${BASE}/admin-secret/api/depoimento/imagem`, { method: 'DELETE', headers: { 'X-VC-Admin': '1' } })).status), 'recusa SVG e envio sem login');
// Depois da compra
const arq = `${DATA}/results/${id}.json`, r = JSON.parse(fs.readFileSync(arq, 'utf8')); r.pago = true; r.pagoEm = '2020-01-01T12:00:00.000Z'; r.criadoEm = r.pagoEm; r.vipAte = '2020-02-01T12:00:00.000Z'; fs.writeFileSync(arq, JSON.stringify(r));
await adm.evaluate(() => fetch('/admin-secret/api/privacidade/limpar', { method: 'POST', headers: { 'X-VC-Admin': '1' } }));
const pdf = await fetch(`${BASE}/curriculo/${id}/simples.pdf`); await pg.reload(); await pg.waitForSelector('.unlocked');
ok(pdf.status === 200 && /Seu acesso é vitalício/.test(await pg.textContent('.unlocked')), 'vitalício de verdade: compra de 2020 passa pela limpeza e ainda baixa o PDF');
ok((await view()).depoimento === undefined, 'depois da compra o print não é enviado para a página');
adm.on('dialog', x => x.accept()); await adm.click('#depDel'); await adm.waitForFunction(() => /removida/.test(document.getElementById('depMsg').textContent));
ok((await fetch(BASE + d.url)).status === 404, 'remover o print tira a imagem do ar');
ok(!errs.length, 'sem erros de JavaScript' + errs.join(' | ')); await b.close();
await fetch(BASE); process.exit(falhas ? 1 : 0);
