/* Vaga Certa · aviso de cookies (LGPD)
   O Microsoft Clarity (cookies de análise e gravação de sessão) só carrega depois que a
   pessoa toca em "Aceitar". A escolha fica em localStorage ("vc_cookies": "sim" ou "nao").
   Qualquer elemento com data-cookies reabre o aviso para mudar a escolha. */
(function () {
  'use strict';
  var KEY = 'vc_cookies', ID = 'zjwkheyanz';

  /* Métricas do funil, sem cookie e sem identificador: manda só o nome da etapa ("lp",
     "quiz_visto"...) uma vez por sessão; o servidor soma +1 no dia. Vale com ou sem aceite. */
  function metrica(n) {
    try { if (sessionStorage.getItem('vc_m_' + n)) return; sessionStorage.setItem('vc_m_' + n, '1'); } catch (_) { /* sem armazenamento: manda assim mesmo */ }
    try { if (navigator.sendBeacon && navigator.sendBeacon('/api/m', new Blob([n], { type: 'text/plain' }))) return; } catch (_) { /* segue */ }
    try { fetch('/api/m', { method: 'POST', body: n, keepalive: true, headers: { 'Content-Type': 'text/plain' } }); } catch (_) { /* sem rede */ }
  }
  window.vcMetrica = metrica;
  (window.vcMq || []).forEach(metrica); window.vcMq = [];
  var pg = location.pathname.replace(/\/+$/, '') || '/';
  if (pg === '/') metrica('lp'); else if (pg === '/quiz') metrica('quiz_visto'); else if (pg === '/enviar') metrica('envio_visto');
  function ler() { try { return localStorage.getItem(KEY); } catch (_) { return null; } }
  function gravar(v) { try { localStorage.setItem(KEY, v); } catch (_) { /* navegador sem armazenamento */ } }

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

  var CSS = '.vc-ck{position:fixed;z-index:9999;left:50%;bottom:max(12px,env(safe-area-inset-bottom));transform:translateX(-50%);width:min(560px,calc(100% - 24px));' +
    'background:#fff;color:#14213D;border-radius:16px;box-shadow:0 10px 40px rgba(20,33,61,.22),0 0 0 1px rgba(20,33,61,.08);padding:14px 16px;font:15px/1.45 Geist,system-ui,sans-serif}' +
    '.vc-ck p{margin:0 0 10px}.vc-ck a{color:#1D4ED8}.vc-ck__b{display:flex;gap:8px;flex-wrap:wrap}' +
    '.vc-ck button{font:600 15px/1 Geist,system-ui,sans-serif;border-radius:999px;padding:11px 16px;cursor:pointer;border:0;flex:1 1 auto}' +
    '.vc-ck__ok{background:#1D4ED8;color:#fff}.vc-ck__no{background:#EEF2F8;color:#14213D}' +
    '@media (prefers-reduced-motion:no-preference){.vc-ck{animation:vcck .25s ease-out}@keyframes vcck{from{opacity:0;transform:translate(-50%,10px)}}}';

  function aviso() {
    if (document.getElementById('vcCk')) return;
    if (!document.getElementById('vcCkCss')) { var st = document.createElement('style'); st.id = 'vcCkCss'; st.textContent = CSS; document.head.appendChild(st); }
    var d = document.createElement('div');
    d.className = 'vc-ck'; d.id = 'vcCk'; d.setAttribute('role', 'region'); d.setAttribute('aria-label', 'Aviso de cookies');
    d.innerHTML = '<p>Usamos cookies necessários para o site funcionar e, se você aceitar, cookies de análise (Microsoft Clarity) para entender como as pessoas usam o site e melhorá-lo. <a href="/privacidade">Política de privacidade</a>.</p>' +
      '<div class="vc-ck__b"><button type="button" class="vc-ck__no" data-ck="nao">Só os necessários</button><button type="button" class="vc-ck__ok" data-ck="sim">Aceitar</button></div>';
    d.addEventListener('click', function (ev) {
      var v = ev.target.getAttribute && ev.target.getAttribute('data-ck');
      if (!v) return;
      var antes = ler();
      if (!antes) metrica(v === 'sim' ? 'cookies_sim' : 'cookies_nao');
      gravar(v); d.remove();
      if (v === 'sim') carregarClarity();
      else if (antes === 'sim') {
        // Retirou o aceite: pede ao Clarity para apagar os cookies e recarrega a página sem ele.
        try { window.clarity('consentv2', { ad_Storage: 'denied', analytics_Storage: 'denied' }); window.clarity('consent', false); } catch (_) { /* sem Clarity */ }
        setTimeout(function () { location.reload(); }, 300);
      }
    });
    document.body.appendChild(d);
  }

  function iniciar() {
    var v = ler();
    if (v === 'sim') carregarClarity();
    else if (v !== 'nao') { aviso(); metrica('cookies_aviso'); }
    document.addEventListener('click', function (ev) {
      var t = ev.target.closest && ev.target.closest('[data-cookies]');
      if (t) { ev.preventDefault(); aviso(); }
    });
  }
  if (document.body) iniciar(); else document.addEventListener('DOMContentLoaded', iniciar);
})();
