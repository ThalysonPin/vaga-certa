/* Aviso de saída (página inicial, quiz e resultado de quem não pagou).
   Aparece uma vez por sessão quando a pessoa:
   - toca em "voltar" no celular (o site guarda um passo no histórico depois do primeiro toque), ou
   - leva o mouse para fechar a aba, no computador.
   Não mostra data: só o nome da promoção (ou "oferta por tempo limitado"), o desconto, a prova social, os entregáveis, os bônus e a
   garantia. Sem desconto ligado, não fala de oferta nem mostra preço riscado.
   Uso:
   - página inicial e quiz: <script src="/js/saida.js" data-pagina="home|quiz" defer></script> (busca /api/oferta)
   - resultado: <script src="/js/saida.js" defer></script> + VCSaida.iniciar({...}) chamado pelo resultado.js */
(function () {
  'use strict';
  var VISTO = 'vc_saida_visto', COMPROU = 'vc_comprou';
  var st = { pronto: false, ligado: false, aberto: false, guarda: false, url: '', opts: null, el: null, foco: null };

  function ss(k, v) { try { if (v === undefined) return sessionStorage.getItem(k); sessionStorage.setItem(k, v); } catch (_) { return null; } }
  function ls(k, v) { try { if (v === undefined) return localStorage.getItem(k); localStorage.setItem(k, v); } catch (_) { return null; } }
  function evento(n) {
    try { if (window.clarity) window.clarity('event', n); } catch (_) { /* sem Clarity */ }
    if (/^saida_(vista|cta|sair)$/.test(n)) { if (window.vcMetrica) window.vcMetrica(n); else (window.vcMq = window.vcMq || []).push(n); }
  }
  function money(v) { return 'R$ ' + Number(v).toFixed(2).replace('.', ','); }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }

  var ENTREGA = [
    ['Currículo reescrito para as suas vagas', 'Em 2 modelos de PDF: simples e com foto'],
    ['Carta de apresentação', 'Pronta para mandar junto com o currículo']
  ];
  var BONUS = [
    ['Análise do seu LinkedIn', 'Chega no seu WhatsApp em até 48 h'],
    ['Grupo secreto de vagas no WhatsApp', 'Acesso antecipado (abre em 2027)']
  ];

  // Texto do topo do aviso. Sem data: só "oferta por tempo limitado" (a data de fim fica no painel e na página de resultado).
  function textos(of, pagina) {
    var pct = of.promo && of.desconto ? of.desconto + '%' : '';
    if (!of.promo) return { tag: 'Antes de sair', h: pagina === 'resultado' ? 'Espere! Seu currículo novo já está pronto' : 'Seu currículo novo está a poucos minutos' };
    // Resultado de antes de uma mudança de valor: o preço não vai acabar, então não diz que vai.
    if (of.fixo) return { tag: 'Seu preço está guardado', h: 'Espere! Seu currículo novo já está pronto', sub: 'O valor subiu para resultados novos, mas o seu continua o mesmo.' };
    if (of.nome) return pagina === 'resultado'
      ? { tag: of.nome, h: 'Espere! Seu currículo novo já está pronto', sub: 'Aproveite o desconto' + (pct ? ' de ' + pct : '') + ' da ' + of.nome + (of.garantido ? '.' : ', que é por tempo limitado.') }
      : { tag: of.nome, h: 'Espere! Não perca ' + (pct ? 'os ' + pct + ' de desconto' : 'o desconto'), sub: of.garantido ? 'Aproveite o desconto da ' + of.nome + '.' : 'O desconto da ' + of.nome + ' é por tempo limitado.' };
    if (pagina === 'resultado') return { tag: 'Oferta por tempo limitado', h: 'Espere! Seu currículo novo já está pronto', sub: 'Se você sair agora, pode perder o desconto' + (pct ? ' de ' + pct : '') + '. A oferta é por tempo limitado e pode sair do ar a qualquer momento.' };
    return { tag: 'Oferta por tempo limitado', h: 'Espere! Não perca ' + (pct ? 'os ' + pct + ' de desconto' : 'o desconto'), sub: 'A oferta é por tempo limitado e pode sair do ar a qualquer momento. Garanta o seu preço agora.' };
  }
  // Prova social pedida pelo dono do site. Precisa ser verdadeira e comprovável (CDC, art. 37).
  var PROVA = '+100 pessoas já passaram para a próxima etapa em processos seletivos com a Vaga Certa';

  function css() {
    if (document.getElementById('vcSaidaCss')) return;
    var s = document.createElement('style'); s.id = 'vcSaidaCss';
    s.textContent =
      '.vcs{position:fixed;inset:0;z-index:1000;display:grid;place-items:center;padding:16px;background:rgba(11,27,52,.55);-webkit-backdrop-filter:blur(3px);backdrop-filter:blur(3px);opacity:0;transition:opacity .2s}' +
      '.vcs.is-on{opacity:1}.vcs[hidden]{display:none}' +
      '.vcs__box{position:relative;width:100%;max-width:440px;max-height:calc(100dvh - 32px);overflow:auto;background:#fff;color:#0B1B34;border-radius:22px;padding:26px 22px 20px;box-shadow:0 30px 80px -20px rgba(11,27,52,.5);transform:translateY(12px) scale(.98);transition:transform .25s;font-family:inherit}' +
      '.vcs.is-on .vcs__box{transform:none}' +
      '.vcs__x{position:absolute;top:10px;right:10px;width:40px;height:40px;border:0;border-radius:50%;background:#F1F4F9;color:#46556F;font-size:22px;line-height:1;cursor:pointer}' +
      '.vcs__tag{display:inline-flex;align-items:center;gap:6px;padding:6px 12px;border-radius:999px;background:#FFE27A;color:#5B4300;font-weight:600;font-size:.85rem}' +
      '.vcs__tag svg{width:16px;height:16px}' +
      '.vcs h2{margin:12px 0 4px;font-family:Outfit,system-ui,sans-serif;font-weight:600;font-size:1.55rem;line-height:1.15;letter-spacing:-.02em;padding-right:28px}' +
      '.vcs__sub{margin:0;color:#46556F;font-size:.95rem}' +
      '.vcs__price{display:flex;align-items:baseline;gap:10px;flex-wrap:wrap;margin:14px 0 4px}' +
      '.vcs__de{color:#8A96AB;text-decoration:line-through;font-size:1.05rem}' +
      '.vcs__por{font-family:Outfit,system-ui,sans-serif;font-size:2.1rem;font-weight:600;color:#1F4FD8;letter-spacing:-.02em}' +
      '.vcs__off{padding:3px 9px;border-radius:999px;background:#E7F5EE;color:#11875D;font-weight:600;font-size:.9rem}' +
      '.vcs h3{margin:16px 0 6px;font-size:.78rem;letter-spacing:.12em;text-transform:uppercase;color:#46556F}' +
      '.vcs ul{list-style:none;margin:0;padding:0;display:grid;gap:8px}' +
      '.vcs li{position:relative;padding-left:30px;font-weight:600;font-size:.97rem;line-height:1.3}' +
      '.vcs li small{display:block;font-weight:400;color:#46556F;font-size:.85rem}' +
      '.vcs li::before{content:"";position:absolute;left:0;top:1px;width:20px;height:20px;border-radius:50%;background:#E7F5EE url("data:image/svg+xml,%3Csvg xmlns=%27http://www.w3.org/2000/svg%27 viewBox=%270 0 20 20%27%3E%3Cpath d=%27M5.5 10.3l3 3 6-6.3%27 stroke=%27%2311875D%27 stroke-width=%272.2%27 fill=%27none%27 stroke-linecap=%27round%27 stroke-linejoin=%27round%27/%3E%3C/svg%3E") center/20px no-repeat}' +
      '.vcs .vcs__b li::before{background:#FFF6D6 url("data:image/svg+xml,%3Csvg xmlns=%27http://www.w3.org/2000/svg%27 viewBox=%270 0 20 20%27%3E%3Cpath d=%27M4 9h12v7H4zM3 6.5h14V9H3zM10 6.5V16M10 6.5C8.5 3.5 6 4 6.3 5.5c.3 1.2 3.7 1 3.7 1zm0 0c1.5-3 4-2.5 3.7-1-.3 1.2-3.7 1-3.7 1z%27 stroke=%27%23B7791F%27 stroke-width=%271.4%27 fill=%27none%27 stroke-linejoin=%27round%27/%3E%3C/svg%3E") center/16px no-repeat}' +
      '.vcs__g{display:flex;gap:10px;align-items:flex-start;margin:16px 0 0;padding:12px;border-radius:14px;background:#E7F5EE;color:#0E5A3E;font-size:.88rem;line-height:1.35}' +
      '.vcs__g svg{flex:none;width:22px;height:22px;color:#11875D}.vcs__g a{color:inherit;font-weight:600;text-decoration:underline}' +
      '.vcs__prova{display:flex;gap:10px;align-items:center;margin:12px 0 0;padding:10px 12px;border-radius:14px;background:#EAF0FF;color:#16328F;font-weight:600;font-size:.9rem;line-height:1.3}' +
      '.vcs__prova svg{flex:none;width:26px;height:26px;padding:4px;border-radius:8px;background:#1F4FD8;color:#fff}' +
      '.vcs__cta{display:block;width:100%;margin-top:16px;padding:15px 18px;border:0;border-radius:14px;background:#1F4FD8;color:#fff;font-family:inherit;font-weight:600;font-size:1.05rem;line-height:1.2;text-align:center;text-decoration:none;cursor:pointer;box-shadow:0 12px 24px -12px rgba(31,79,216,.7)}' +
      '.vcs__cta:focus-visible,.vcs__sair:focus-visible,.vcs__x:focus-visible{outline:3px solid #1F4FD8;outline-offset:2px}' +
      '.vcs__sair{display:block;margin:10px auto 0;padding:8px;border:0;background:none;color:#46556F;font-family:inherit;font-weight:500;font-size:.9rem;text-decoration:underline;cursor:pointer}' +
      '.vcs__box{padding-bottom:0}.vcs__foot{position:sticky;bottom:0;margin:0 -22px;padding:4px 22px 10px;background:linear-gradient(rgba(255,255,255,0),#fff 14px)}' +
      '@media (max-width:480px),(max-height:760px){.vcs__box{padding:20px 18px 0;border-radius:20px}.vcs__foot{margin:0 -18px;padding:2px 18px 8px}.vcs h2{font-size:1.3rem;margin-top:10px}.vcs__por{font-size:1.75rem}.vcs__price{margin:8px 0 2px}.vcs h3{margin:12px 0 5px}.vcs ul{gap:6px}.vcs li{font-size:.92rem}.vcs li small{font-size:.8rem}.vcs__g{margin-top:12px;padding:10px;font-size:.82rem}.vcs__cta{margin-top:10px;padding:14px}.vcs__sair{margin-top:4px;padding:6px}}' +
      '@media (prefers-reduced-motion:reduce){.vcs,.vcs__box{transition:none}}';
    document.head.appendChild(s);
  }

  function lista(itens) { return itens.map(function (b) { return '<li>' + esc(b[0]) + '<small>' + esc(b[1]) + '</small></li>'; }).join(''); }

  function montar() {
    var o = st.opts, of = o.oferta, p = textos(of, o.pagina);
    var home = o.pagina === 'home';
    if (home) p = { tag: 'Análise grátis', h: 'Quer saber a nota do seu currículo?', sub: 'Envie o seu arquivo ou comece do zero. Você só paga se quiser baixar.' };
    var entrega = ENTREGA.slice();
    if (o.fotoIA) entrega.push(['Currículo bônus com foto profissional', o.pagina === 'resultado' ? 'Sua foto refeita por IA, com roupa e fundo de estúdio' : 'Se você mandar sua foto, ela é refeita por IA com roupa e fundo de estúdio']);
    var cta = o.pagina === 'resultado' ? 'Liberar meu currículo por ' + money(of.por) : o.pagina === 'quiz' ? 'Continuar meu currículo' : 'Fazer meu currículo agora';
    var nota = o.pagina === 'resultado' ? '' : '<p class="vcs__sub" style="margin-top:6px;font-size:.82rem;text-align:center">A análise é grátis. Você só paga para baixar os arquivos.</p>';
    var el = document.createElement('div');
    el.className = 'vcs'; el.hidden = true;
    el.innerHTML = '<div class="vcs__box" role="dialog" aria-modal="true" aria-labelledby="vcsH">' +
      '<button class="vcs__x" type="button" data-vcs="fechar" aria-label="Fechar">×</button>' +
      '<span class="vcs__tag"><svg viewBox="0 0 20 20" fill="none" aria-hidden="true"><circle cx="10" cy="11" r="7" stroke="currentColor" stroke-width="1.8"/><path d="M10 7.5V11l2.4 1.6M8 2.5h4" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>' + esc(p.tag) + '</span>' +
      '<h2 id="vcsH">' + esc(p.h) + '</h2>' + (p.sub ? '<p class="vcs__sub">' + esc(p.sub) + '</p>' : '') +
      (home ? '' : '<p class="vcs__price">' + (of.promo ? '<span class="vcs__de">' + money(of.de) + '</span>' : '') + '<span class="vcs__por">' + money(of.por) + '</span>' +
        (of.promo && of.desconto ? '<span class="vcs__off">-' + of.desconto + '%</span>' : '') + '</p>') +
      '<p class="vcs__sub">Pagamento único no Pix, sem assinatura.</p>' +
      '<p class="vcs__prova"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 20h16M6 20V11m6 9V5m6 15v-6" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/></svg><span>' + esc(PROVA) + '</span></p>' +
      '<p class="vcs__g"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2.5 4 5.6v6.1c0 4.9 3.4 8.6 8 9.8 4.6-1.2 8-4.9 8-9.8V5.6L12 2.5Z" fill="currentColor"/><path d="M8.4 12.2l2.5 2.5 4.8-5" stroke="#fff" stroke-width="2" fill="none" stroke-linecap="round" stroke-linejoin="round"/></svg>' +
        '<span><b>Risco zero, garantia de 100%:</b> se você se candidatar com os nossos currículos e não passar em nenhuma oportunidade, devolvemos todo o valor. <a href="/reembolso" target="_blank" rel="noopener">Veja as condições</a>.</span></p>' +
      '<h3>Você recebe</h3><ul>' + lista(entrega) + '</ul>' +
      '<h3>Bônus exclusivos</h3><ul class="vcs__b">' + lista(BONUS) + '</ul>' +
      '<div class="vcs__foot">' + (o.pagina === 'home' ? '<a class="vcs__cta" data-vcs="cta" href="#comecar">' + esc(cta) + '</a>' : '<button class="vcs__cta" type="button" data-vcs="cta">' + esc(cta) + '</button>') +
      nota +
      '<button class="vcs__sair" type="button" data-vcs="sair">Sair mesmo assim</button></div></div>';
    el.addEventListener('click', function (e) {
      var a = e.target.closest('[data-vcs]');
      if (!a) { if (e.target === el) fechar(); return; }
      var t = a.getAttribute('data-vcs');
      if (t === 'fechar') fechar();
      else if (t === 'sair') { evento('saida_sair'); fechar(true); sair(); }
      else if (t === 'cta') {
        evento('saida_cta');
        fechar();
        if (o.pagina === 'home') return;
        if (o.pagina === 'resultado') {
          var alvo = document.getElementById('liberar');
          if (alvo) alvo.scrollIntoView({ behavior: 'smooth', block: 'start' });
          var pay = document.getElementById('pay'); if (pay) setTimeout(function () { pay.focus({ preventScroll: true }); }, 500);
        }
      }
    });
    el.addEventListener('keydown', function (e) {
      if (e.key === 'Escape') { fechar(); return; }
      if (e.key !== 'Tab') return;
      var f = el.querySelectorAll('button, a[href]'); if (!f.length) return;
      var a = f[0], z = f[f.length - 1];
      if (e.shiftKey && document.activeElement === a) { e.preventDefault(); z.focus(); }
      else if (!e.shiftKey && document.activeElement === z) { e.preventDefault(); a.focus(); }
    });
    document.body.appendChild(el);
    st.el = el;
  }

  function abrir(origem) {
    if (st.aberto || !st.ligado || ss(VISTO)) return;
    ss(VISTO, '1');
    if (!st.el) { css(); montar(); }
    st.aberto = true; st.foco = document.activeElement;
    st.el.hidden = false;
    requestAnimationFrame(function () { st.el.classList.add('is-on'); });
    document.documentElement.style.overflow = 'hidden';
    var b = st.el.querySelector('.vcs__cta'); if (b) b.focus({ preventScroll: true });
    evento('saida_vista'); evento('saida_vista_' + origem);
  }
  function fechar(saindo) {
    if (!st.aberto) return;
    st.aberto = false;
    st.el.classList.remove('is-on'); st.el.hidden = true;
    document.documentElement.style.overflow = '';
    if (!saindo && st.foco && st.foco.focus) try { st.foco.focus({ preventScroll: true }); } catch (_) { /* ok */ }
  }
  // "Sair mesmo assim": volta de verdade. Se não houver página anterior (aberto direto do WhatsApp), só fecha.
  function sair() { st.ligado = false; history.back(); }

  /* Voltar no celular: um passo extra no histórico, criado só depois de um toque (o Chrome ignora
     passos criados sem interação). Ao voltar, a pessoa cai no passo original e vê o aviso uma vez. */
  function guardar() {
    if (st.guarda || !st.ligado || ss(VISTO)) return;
    st.guarda = true; st.url = location.href;
    try { history.pushState({ vcSaida: 1 }, '', location.href); } catch (_) { st.guarda = false; }
  }
  function onPop(e) {
    // Voltando de um link interno (#âncora) para o passo guardado: ainda está na página, não faz nada.
    if (e && e.state && e.state.vcSaida) return;
    if (!st.guarda) return;
    // Clicar numa âncora também dispara popstate (endereço com outro #): não é saída.
    if (location.href !== st.url) return;
    st.guarda = false;
    if (st.aberto) { fechar(true); return; }
    if (!st.ligado || ss(VISTO)) { history.back(); return; }
    abrir('voltar');
  }
  // Mouse saindo pelo topo da janela (computador), depois de 6 s na página.
  var t0 = Date.now();
  function onMouseOut(e) {
    if (e.relatedTarget || e.clientY > 0 || Date.now() - t0 < 6000) return;
    abrir('mouse');
  }

  function ligar(opts) {
    if (st.pronto) return;
    var of = opts.oferta || {};
    if (!of.por || opts.pagamento === 'desligado' || opts.pago || ls(COMPROU) || ss(VISTO)) return;
    st.pronto = true; st.ligado = true; st.opts = opts;
    ['pointerdown', 'keydown', 'touchstart'].forEach(function (ev) { addEventListener(ev, guardar, { once: true, passive: true, capture: true }); });
    addEventListener('popstate', onPop);
    if (matchMedia('(hover: hover) and (pointer: fine)').matches) document.addEventListener('mouseout', onMouseOut);
  }

  window.VCSaida = {
    iniciar: ligar,
    // Pagou: nunca mais mostra o aviso neste navegador.
    comprou: function () { ls(COMPROU, '1'); st.ligado = false; fechar(true); },
    abrir: function () { abrir('teste'); }
  };

  var tag = document.currentScript;
  var pagina = tag && tag.getAttribute('data-pagina');
  if (pagina) {
    fetch('/api/oferta', { cache: 'no-store' }).then(function (r) { return r.json(); }).then(function (of) {
      ligar({ pagina: pagina, oferta: of, pagamento: of.pagamento, fotoIA: of.fotoIA });
    }).catch(function () { /* sem aviso */ });
  }
})();
