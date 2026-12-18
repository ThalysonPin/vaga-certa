// Mede o carregamento no celular em 4G lento (como o Lighthouse): bytes transferidos, FCP e LCP.
// Uso: BASE=http://localhost:3002 node velocidade.mjs [rota...]
import { chromium } from 'playwright-core';

const BASE = process.env.BASE || 'http://localhost:3002';
const rotas = process.argv.slice(2).length ? process.argv.slice(2) : ['/', '/quiz', '/reembolso'];
const browser = await chromium.launch({ executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome' });

for (const rota of rotas) {
  const medidas = [];
  for (let i = 0; i < 3; i++) {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
    await ctx.addInitScript(() => { try { localStorage.setItem('vc_cookies', 'nao'); } catch (_) { /* */ } });
    const pg = await ctx.newPage();
    const cdp = await ctx.newCDPSession(pg);
    await cdp.send('Network.enable');
    // 4G lento do Lighthouse: 150 ms de latência, 1,6 Mbps, CPU 4x mais lenta.
    await cdp.send('Network.emulateNetworkConditions', { offline: false, latency: 150, downloadThroughput: 1.6 * 1024 * 1024 / 8, uploadThroughput: 750 * 1024 / 8 });
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
    let bytes = 0; cdp.on('Network.loadingFinished', e => { bytes += e.encodedDataLength; });
    await pg.addInitScript(() => {
      window.__lcp = 0;
      new PerformanceObserver(l => { for (const e of l.getEntries()) window.__lcp = e.startTime; }).observe({ type: 'largest-contentful-paint', buffered: true });
    });
    await pg.goto(BASE + rota, { waitUntil: 'load' }); await pg.waitForTimeout(1500);
    const m = await pg.evaluate(() => ({ fcp: (performance.getEntriesByName('first-contentful-paint')[0] || {}).startTime || 0, lcp: window.__lcp }));
    medidas.push({ ...m, bytes });
    await ctx.close();
  }
  const med = k => medidas.map(x => x[k]).sort((a, b) => a - b)[1];
  console.log(`${rota.padEnd(12)} transferido ${(med('bytes') / 1024).toFixed(0).padStart(4)} KB · FCP ${(med('fcp') / 1000).toFixed(2)} s · LCP ${(med('lcp') / 1000).toFixed(2)} s`);
}
await browser.close();
