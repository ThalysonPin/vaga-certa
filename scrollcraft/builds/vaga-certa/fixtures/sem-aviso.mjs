// Os testes de fluxo entram com análise e anúncios desligados, para nada ir ao Clarity nem à Meta de
// verdade. O botão que liga e desliga é testado em privacidade-e2e.mjs e meta-e2e.mjs.
export function semAvisoCookies(browser) {
  const novo = browser.newContext.bind(browser);
  browser.newContext = async opts => {
    const ctx = await novo(opts);
    await ctx.addInitScript(() => { try { if (!localStorage.getItem('vc_cookies')) localStorage.setItem('vc_cookies', 'nao'); } catch (_) { /* sem armazenamento */ } });
    return ctx;
  };
  return browser;
}
