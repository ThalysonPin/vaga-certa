/* Aviso "Você já tem um resultado" (página inicial, /quiz e /enviar).
   O quiz guarda neste navegador o código do último resultado (localStorage "vc_last_result"). Quem volta ao
   site vê o caminho até ele, em vez de refazer tudo. Outra análise continua liberada: o aviso não cobre nada
   e some quando a pessoa avança no quiz.
   O endereço do resultado abre o currículo. Por isso ele não é escrito na página (Clarity e Pixel rodam aqui):
   os botões leem o código só na hora do toque. */
(function () {
  'use strict';
  var CHAVE = 'vc_last_result', el = null;

  function ler() {
    try { var v = localStorage.getItem(CHAVE) || ''; return /^[A-Za-z0-9_-]{12,32}$/.test(v) ? v : ''; } catch (_) { return ''; }
  }
  function tirar() { if (el) el.remove(); el = null; }

  function css() {
    if (document.getElementById('vcVoltaCss')) return;
    var s = document.createElement('style'); s.id = 'vcVoltaCss';
    s.textContent =
      '.volta{box-sizing:border-box;width:min(40rem,100%);display:flex;align-items:center;justify-content:space-between;gap:.7rem 1rem;margin:0 0 1.5rem;padding:.8rem 1rem;border-radius:16px;background:#fff;box-shadow:inset 0 0 0 1px #DCE6FD,0 10px 24px -20px rgba(14,42,102,.5);text-align:left}' +
      '.volta p{margin:0;font-size:.9rem;line-height:1.35;color:var(--sc-ink-soft)}' +
      '.volta b{display:block;font-weight:600;font-size:.98rem;color:var(--sc-ink)}' +
      '.volta__acoes{display:flex;flex:none;align-items:center;gap:.35rem}' +
      '.volta button{min-height:44px;padding:0 1.05rem;border:0;border-radius:999px;background:var(--vc-blue-50);color:var(--vc-blue-700);font:inherit;font-weight:600;font-size:.93rem;white-space:nowrap;cursor:pointer}' +
      '.volta button.volta__pix{background:var(--sc-accent);color:#fff}' +
      '.volta button:focus-visible{outline:2px solid var(--sc-accent);outline-offset:2px}' +
      '@media (hover:hover) and (pointer:fine){.volta button:hover{background:var(--vc-blue-100)}.volta button.volta__pix:hover{background:var(--vc-blue-700)}}' +
      '@media (max-width:640px){.volta{flex-direction:column;align-items:stretch;margin-bottom:1.2rem}.volta__acoes button{flex:1 1 auto;padding:0 .8rem}.qmain>.volta{width:calc(100% - 2.3rem);margin:.9rem 1.15rem 0}}';
    document.head.appendChild(s);
  }

  function montar(st) {
    var onde = document.querySelector('.hero__in, .qmain');
    if (!onde) return;
    css(); tirar();
    el = document.createElement('aside');
    el.className = 'volta'; el.setAttribute('aria-label', 'Seu último resultado');
    el.innerHTML = '<p><b>Você já tem um resultado</b>' +
      (st.pago ? 'Seus arquivos estão liberados para baixar.' : st.pix ? 'O código Pix que você gerou ainda vale.' : 'Ele continua guardado para você.') + '</p>' +
      '<div class="volta__acoes">' + (st.pix ? '<button type="button" role="link" class="volta__pix">Pagar o Pix</button>' : '') +
      '<button type="button" role="link" class="volta__ver">Ver meu resultado</button></div>';
    el.addEventListener('click', function (ev) {
      var b = ev.target.closest('button'), id = ler();
      if (b && id) location.href = '/resultado/' + id + (b.className === 'volta__pix' ? '#payArea' : '');
    });
    onde.insertBefore(el, onde.firstChild);
  }

  function mostrar() {
    var id = ler();
    if (!id) { tirar(); return; }
    fetch('/api/resultado/' + id + '/situacao', { cache: 'no-store' }).then(function (r) {
      if (r.status === 404) { // dados apagados ou prazo de guarda vencido
        tirar();
        try { if (ler() === id) localStorage.removeItem(CHAVE); } catch (_) { /* sem armazenamento */ }
      } else if (r.ok) return r.json().then(montar);
    }).catch(function () { /* sem rede: segue sem o aviso */ });
  }

  mostrar();
  // Voltar do resultado pode devolver a página guardada pelo navegador, de antes de ele existir.
  addEventListener('pageshow', function (ev) { if (ev.persisted) mostrar(); });
  var avancar = document.getElementById('next');
  if (avancar) avancar.addEventListener('click', tirar);
})();
