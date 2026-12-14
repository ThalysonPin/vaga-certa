// Os testes de fluxo entram com a escolha de cookies já feita ("só os necessários"), para o
// aviso não cobrir os botões. O aviso em si é testado em privacidade-e2e.mjs.
export function semAvisoCookies(browser) {
  const novo = browser.newContext.bind(browser);
  browser.newContext = async opts => {
    const ctx = await novo(opts);
    await ctx.addInitScript(() => { try { if (!localStorage.getItem('vc_cookies')) localStorage.setItem('vc_cookies', 'nao'); } catch (_) { /* sem armazenamento */ } });
    return ctx;
  };
  return browser;
}
