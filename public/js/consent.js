/* Vaga Certa · métricas, Microsoft Clarity e Pixel da Meta
   Não há aviso de cookies: Clarity e Pixel carregam em toda visita. A política de privacidade explica
   e tem um botão (data-cookies) para desligar os dois naquele navegador. A escolha fica em
   localStorage: "vc_cookies" = "nao" desliga. Vale também para quem recusou no aviso antigo. */
(function () {
  'use strict';
  var KEY = 'vc_cookies', ID = 'zjwkheyanz';
  var PIXEL = '{{META_PIXEL_ID}}'; // o servidor troca pelo número (META_PIXEL_ID)
  if (!/^\d+$/.test(PIXEL)) PIXEL = '';

  /* Métricas do funil, sem cookie e sem identificador: manda só o nome da etapa ("lp",
     "quiz_visto"...) uma vez por sessão; o servidor soma +1 no dia. */
  function metrica(n) {
    try { if (sessionStorage.getItem('vc_m_' + n)) return; sessionStorage.setItem('vc_m_' + n, '1'); } catch (_) { /* sem armazenamento: manda assim mesmo */ }
    try { if (navigator.sendBeacon && navigator.sendBeacon('/api/m', new Blob([n], { type: 'text/plain' }))) return; } catch (_) { /* segue */ }
    try { fetch('/api/m', { method: 'POST', body: n, keepalive: true, headers: { 'Content-Type': 'text/plain' } }); } catch (_) { /* sem rede */ }
  }
  window.vcMetrica = metrica;
  (window.vcMq || []).forEach(metrica); window.vcMq = [];
  var pg = location.pathname.replace(/\/+$/, '') || '/';
  if (pg === '/') metrica('lp'); else if (pg === '/quiz') metrica('quiz_visto'); else if (pg === '/enviar') metrica('envio_visto');
  function desligado() { try { return localStorage.getItem(KEY) === 'nao'; } catch (_) { return false; } }

  /* Pixel da Meta. vcMeta('Evento', { id, dados, ped }) manda pelo Pixel e avisa o servidor (/api/meta),
     que repete pela API de Conversões com o mesmo event_id. Com "id" sozinho (compra), o servidor já cuida.
     Na página do resultado o endereço abre o currículo pago, com telefone e e-mail, e o fbevents.js manda
     o endereço inteiro. Por isso lá o evento sai por imagem (o formato sem script da Meta), com o endereço limpo. */
  var RESULTADO = pg.indexOf('/resultado') === 0, anuncios = false;
  function ck(n) { var m = document.cookie.match(new RegExp('(?:^|; )' + n + '=([^;]*)')); return m ? m[1] : ''; }
  function gravarCk(nome, v, dias, dominio) { document.cookie = nome + '=' + v + '; path=/; max-age=' + dias * 86400 + (dominio ? '; domain=' + dominio : '') + '; SameSite=Lax' + (location.protocol === 'https:' ? '; Secure' : ''); }
  function vcMeta(ev, o) {
    o = o || {};
    if (!anuncios) return;
    var id = o.id || ev + '.' + Date.now().toString(36) + Math.random().toString(36).slice(2, 12), d = o.dados || {};
    if (RESULTADO) {
      var q = { id: PIXEL, ev: ev, eid: id, dl: location.origin + '/resultado', ts: Date.now(), fbp: ck('_fbp'), fbc: ck('_fbc') };
      for (var k in d) q['cd[' + k + ']'] = d[k];
      var img = new Image(); img.referrerPolicy = 'origin';
      img.src = 'https://www.facebook.com/tr?' + Object.keys(q).filter(function (n) { return q[n] !== ''; }).map(function (n) { return encodeURIComponent(n) + '=' + encodeURIComponent(q[n]); }).join('&');
    } else window.fbq('track', ev, d, { eventID: id });
    if (o.id && !o.ped) return;
    var corpo = JSON.stringify({ ev: ev, id: id, pg: RESULTADO ? '/resultado' : pg, ped: o.ped });
    try { if (navigator.sendBeacon && navigator.sendBeacon('/api/meta', new Blob([corpo], { type: 'text/plain' }))) return; } catch (_) { /* segue */ }
    try { fetch('/api/meta', { method: 'POST', body: corpo, keepalive: true, headers: { 'Content-Type': 'text/plain' } }); } catch (_) { /* sem rede */ }
  }
  function ligarAnuncios() {
    if (!PIXEL || anuncios) return;
    anuncios = true; gravarCk('vc_mkt', '', 0);
    if (!RESULTADO) {
      (function (f, b, e, v, n, t, s) {
        if (f.fbq) return; n = f.fbq = function () { n.callMethod ? n.callMethod.apply(n, arguments) : n.queue.push(arguments); };
        if (!f._fbq) f._fbq = n; n.push = n; n.loaded = !0; n.version = '2.0'; n.queue = [];
        t = b.createElement(e); t.async = !0; t.src = v; s = b.getElementsByTagName(e)[0]; s.parentNode.insertBefore(t, s);
      })(window, document, 'script', 'https://connect.facebook.net/pt_BR/fbevents.js');
      window.fbq.disablePushState = true; // o aviso de saída usa pushState, e isso não é outra visita
      window.fbq('set', 'autoConfig', false, PIXEL); // sem leitura automática de botões e formulários
      window.fbq('init', PIXEL);
      vcMeta('PageView');
    } else if (!ck('_fbp')) {
      // Quem chega direto no resultado (link do e-mail ou do WhatsApp) não tem o _fbp que o fbevents.js criaria.
      var fbp = 'fb.1.' + Date.now() + '.' + Math.floor(1e9 + Math.random() * 9e9);
      gravarCk('_fbp', fbp, 90, '.' + location.hostname.split('.').slice(-2).join('.'));
      if (!ck('_fbp')) gravarCk('_fbp', fbp, 90);
    }
  }
  function desligarAnuncios() {
    gravarCk('vc_mkt', '0', 180); // avisa o servidor, que para de mandar pela API de Conversões
    if (anuncios && window.fbq) window.fbq('consent', 'revoke');
    anuncios = false;
    var h = location.hostname.split('.');
    ['_fbp', '_fbc'].forEach(function (n) {
      document.cookie = n + '=; path=/; max-age=0';
      for (var i = 0; i < h.length - 1; i++) document.cookie = n + '=; path=/; max-age=0; domain=.' + h.slice(i).join('.');
    });
  }

  function carregarClarity() {
    if (window.clarity && window.clarity.carregado) return;
    (function (c, l, a, r, i, t, y) {
      c[a] = c[a] || function () { (c[a].q = c[a].q || []).push(arguments); };
      t = l.createElement(r); t.async = 1; t.src = 'https://www.clarity.ms/tag/' + i;
      y = l.getElementsByTagName(r)[0]; y.parentNode.insertBefore(t, y);
    })(window, document, 'clarity', 'script', ID);
    window.clarity.carregado = true;
    window.clarity('consentv2', { ad_Storage: 'denied', analytics_Storage: 'granted' });
  }

  /* Botão da política de privacidade: desliga ou liga de novo neste navegador. */
  function botoes() {
    var fora = desligado();
    document.querySelectorAll('[data-cookies]').forEach(function (b) { b.textContent = fora ? 'Ligar de novo' : 'Desligar neste navegador'; });
    document.querySelectorAll('[data-cookies-estado]').forEach(function (e) { e.textContent = fora ? 'Desligados neste navegador.' : 'Ligados neste navegador.'; });
  }
  function trocar() {
    try { if (desligado()) localStorage.removeItem(KEY); else localStorage.setItem(KEY, 'nao'); } catch (_) { return; }
    if (!desligado()) { carregarClarity(); ligarAnuncios(); botoes(); return; }
    desligarAnuncios(); botoes();
    // Pede ao Clarity para apagar os cookies e recarrega a página sem Clarity e sem Pixel.
    try { window.clarity('consentv2', { ad_Storage: 'denied', analytics_Storage: 'denied' }); window.clarity('consent', false); } catch (_) { /* sem Clarity */ }
    setTimeout(function () { location.reload(); }, 300);
  }

  if (desligado()) desligarAnuncios(); else { carregarClarity(); ligarAnuncios(); }
  window.vcMeta = vcMeta;
  (window.vcMtq || []).forEach(function (x) { vcMeta(x[0], x[1]); }); window.vcMtq = [];
  function iniciar() {
    botoes();
    document.addEventListener('click', function (ev) { if (ev.target.closest && ev.target.closest('[data-cookies]')) { ev.preventDefault(); trocar(); } });
  }
  if (document.body) iniciar(); else document.addEventListener('DOMContentLoaded', iniciar);
})();
