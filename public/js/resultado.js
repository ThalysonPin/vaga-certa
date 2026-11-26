/* Vaga Certa · resultado
   Mostra a análise da IA e os dois currículos. Antes do pagamento a prévia é
   protegida: marca d'água com a logomarca, contato mascarado (vem assim do
   servidor), sem seleção, sem clique direito, sem arrastar, sem imprimir, e a
   prévia embaça quando a janela perde o foco ou quando teclas de captura são usadas.
   Nenhum site impede 100% uma foto de tela; a marca d'água e o contato
   mascarado tornam essa foto inútil para mandar a uma empresa. */
(function () {
  'use strict';
  var id = location.pathname.split('/').pop();
  var app = document.getElementById('app');
  var reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  var esc = VC_CV.esc;
  var R = null, version = 'simples';

  function money(v) { return 'R$\u00a0' + v.toFixed(2).replace('.', ','); }
  function firstName(n) { return String(n || '').trim().split(/\s+/)[0] || ''; }

  function watermark(code) {
    // Duas camadas: azul aparece no papel branco, branca aparece na faixa azul-marinho.
    var mark = function (fill, op, dx) {
      return '<g transform="translate(' + dx + ' ' + dx + ') rotate(-24 150 95)" opacity="' + op + '">' +
        '<rect x="40" y="76" width="28" height="28" rx="7" fill="' + fill + '"/>' +
        '<text x="76" y="96" font-family="Outfit, Arial, sans-serif" font-size="17" font-weight="600" fill="' + fill + '">VAGA CERTA · PRÉVIA</text>' +
        '<text x="76" y="114" font-family="Arial, sans-serif" font-size="10" fill="' + fill + '">' + code + '</text></g>';
    };
    var svg = '<svg xmlns="http://www.w3.org/2000/svg" width="300" height="190">' + mark('#1F4FD8', 0.2, 0) + mark('#FFFFFF', 0.16, 1) + '</svg>';
    return "url('data:image/svg+xml," + encodeURIComponent(svg) + "')";
  }

  /* --------------------------------------------------------- render -- */
  function render() {
    var a = R.analise, p = R.pessoal, paid = R.pago;
    document.body.classList.toggle('is-paid', paid);
    var nome = firstName(p.nome);
    var quals = a.qualidades || [];
    var html = '';

    html += '<section class="rintro">' +
      '<p class="rintro__hi">Pronto' + (nome ? ', ' + esc(nome) : '') + '. Este é o seu resultado.</p>' +
      '<h1>' + esc(a.titulo_perfil) + '</h1>' +
      (a.resumo_ia ? '<p class="rlead">' + esc(a.resumo_ia) + '</p>' : '') + '</section>';

    if (quals.length) {
      html += '<section class="rsec" aria-labelledby="h-q"><div class="rsec__head"><h2 class="rh2" id="h-q">Suas melhores qualidades</h2>' +
        '<p class="rlead">O que mais chama atenção no seu perfil, segundo as suas respostas.</p></div>' +
        '<div class="quals"><article class="qual-main"><h3>' + esc(quals[0].nome) + '</h3><p>' + esc(quals[0].descricao) + '</p></article>' +
        '<ul class="qual-list">' + quals.slice(1).map(function (q) { return '<li><h3>' + esc(q.nome) + '</h3><p>' + esc(q.descricao) + '</p></li>'; }).join('') + '</ul></div></section>';
    }

    if ((a.compatibilidade || []).length) {
      html += '<section class="rsec" aria-labelledby="h-c"><div class="rsec__head"><h2 class="rh2" id="h-c">Sua compatibilidade com as vagas</h2>' +
        '<p class="rlead">Quanto o seu perfil combina com o que essas vagas costumam pedir, e o que fazer para subir.</p></div>' +
        '<ul class="compat">' + a.compatibilidade.map(function (c) {
          return '<li class="cmp" style="--v:' + (c.percentual / 100) + '"><h3>' + esc(c.vaga) + '</h3><span class="cmp__pct">' + c.percentual + '%</span>' +
            '<span class="cmp__bar" role="img" aria-label="' + c.percentual + ' por cento"><i></i></span>' +
            (c.motivo ? '<p class="cmp__why">' + esc(c.motivo) + '</p>' : '') + (c.dica ? '<p class="cmp__tip"><b>Dica:</b> ' + esc(c.dica) + '</p>' : '') + '</li>';
        }).join('') + '</ul><p class="compat-note">Estimativa feita pela IA a partir das suas respostas. Não é garantia de contratação.</p></section>';
    }

    html += '<section class="rsec" aria-labelledby="h-cv"><div class="rsec__head"><h2 class="rh2" id="h-cv">Seus dois currículos</h2>' +
      '<p class="rlead">' + (paid ? 'Liberados. Baixe em PDF quando quiser.' : 'Esta é a prévia. Para baixar sem marca d’água e com seus contatos, libere abaixo.') + '</p></div>' +
      '<div class="tabs" role="tablist" aria-label="Versão do currículo">' +
        '<button class="tab" role="tab" id="t-simples" aria-controls="cvpanel" aria-selected="' + (version === 'simples') + '" data-v="simples">Profissional simples</button>' +
        '<button class="tab" role="tab" id="t-foto" aria-controls="cvpanel" aria-selected="' + (version === 'foto') + '" data-v="foto">Personalizado com foto</button></div>' +
      '<div class="cvstage"><div class="cvframe' + (paid ? '' : ' protect') + '" id="cvpanel" role="tabpanel" aria-labelledby="t-' + version + '">' +
        '<div class="cvscale" id="cvscale"></div>' +
        (paid ? '' : '<div class="wm" style="--wm:' + watermark(R.id.slice(0, 8)) + '" aria-hidden="true"><span class="wm__stamp"><img src="/img/logo.svg" alt="">PRÉVIA · VAGA CERTA</span></div>' +
          '<div class="veil" aria-hidden="true">Prévia protegida. Volte para esta janela para ver.</div>') +
      '</div><aside class="cvside">' + sideText(paid) + '</aside></div></section>';

    html += paid ? unlockedBlock() : offerBlock();
    html += '<footer class="rfoot"><a class="vc-mark" href="/"><img src="/img/logo.svg" alt="" width="24" height="24"><span>Vaga <b>Certa</b></span></a>' +
      '<p>Dourados, MS · <a href="https://www.instagram.com/vagas.de.emprego.dourados/" target="_blank" rel="noopener">@vagas.de.emprego.dourados</a></p></footer>';

    app.innerHTML = html;
    app.setAttribute('aria-busy', 'false');
    drawCV();
    observeBars();
    if (!paid && R.pix) startPolling(); else stopPolling();
  }

  function sideText(paid) {
    if (version === 'foto') return '<h3>Personalizado com foto</h3><p>Sua foto numa faixa azul no topo e o texto em uma coluna, que os filtros ATS das empresas também leem. Bom para comércio, atendimento e vagas em que a apresentação conta.</p>' +
      (paid ? '<a class="vc-btn" href="/curriculo/' + R.id + '/foto.pdf" download>Baixar PDF desta versão</a>' : '<a class="vc-btn" href="#liberar">Liberar meu currículo</a>');
    return '<h3>Profissional simples</h3><p>Sem foto e em uma coluna. É o formato que os filtros ATS leem melhor e o mais pedido em empresas grandes.</p>' +
      (paid ? '<a class="vc-btn" href="/curriculo/' + R.id + '/simples.pdf" download>Baixar PDF desta versão</a>' : '<a class="vc-btn" href="#liberar">Liberar meu currículo</a>');
  }

  function offerBlock() {
    var pr = R.preco;
    return '<section class="offer" id="liberar" aria-labelledby="h-o"><div class="offer__left">' +
      '<h2 class="rh2" id="h-o">Libere seus dois currículos</h2>' +
      '<p class="offer__price"><span class="vc-price-old">' + money(pr.de) + '</span><strong>' + money(pr.por) + '</strong><span class="offer__off">80% de desconto</span></p>' +
      '<p class="rlead">Pagamento único. Você baixa as duas versões em PDF, sem marca d’água e com seus contatos.</p>' +
      '<div id="payArea">' + (R.pix ? pixPanel(R.pix) : '<button class="vc-btn vc-btn--lg" id="pay" type="button">Liberar meu currículo</button>') + '</div>' +
      '<p class="pay-msg" id="payMsg" role="status" aria-live="polite"></p></div>' +
      '<div class="offer__box"><h3>Bônus: 1 mês de VIP</h3><ul class="ticks">' +
        '<li>Close Friends do @vagas.de.emprego.dourados<small>Vagas exclusivas e pouco divulgadas</small></li>' +
        '<li>Acesso antecipado ao grupo secreto de vagas no WhatsApp<small>Lançamento em 2027</small></li>' +
        '<li>Análise do seu perfil no LinkedIn<small>Você envia o link depois de liberar</small></li>' +
      '</ul></div></section>';
  }

  function unlockedBlock() {
    var v = R.vip || {};
    var ate = R.vipAte ? new Date(R.vipAte).toLocaleDateString('pt-BR') : '';
    return '<section class="unlocked" id="liberar" aria-labelledby="h-u">' +
      '<p class="unlocked__ok"><svg width="20" height="20" viewBox="0 0 20 20" aria-hidden="true"><circle cx="10" cy="10" r="9" fill="currentColor"/><path d="M6 10.3l2.6 2.6L14 7.4" stroke="#fff" stroke-width="2" fill="none" stroke-linecap="round" stroke-linejoin="round"/></svg> Currículos liberados</p>' +
      '<h2 class="rh2" id="h-u">Baixe e ative seu VIP' + (ate ? ' (válido até ' + ate + ')' : '') + '</h2>' +
      '<div class="downloads"><a class="vc-btn" href="/curriculo/' + R.id + '/simples.pdf" download>Baixar PDF simples</a>' +
      '<a class="vc-btn vc-btn--ghost" href="/curriculo/' + R.id + '/foto.pdf" download>Baixar PDF com foto</a></div>' +
      '<p class="vc-note">No iPhone, o arquivo fica no app Arquivos, na pasta Downloads. No Android, na pasta Downloads.</p>' +
      '<div class="vip">' +
        '<div class="vipcard"><h3>Close Friends do Instagram</h3><p>Informe seu @ para entrarmos com você no Close Friends do <a href="https://www.instagram.com/vagas.de.emprego.dourados/" target="_blank" rel="noopener">@vagas.de.emprego.dourados</a>.</p>' +
          (v.instagram ? '<p class="vip-done">Pedido enviado para @' + esc(v.instagram.usuario) + '. A liberação é feita pela equipe.</p>' : '') +
          '<form data-vip="instagram"><label class="sr-only" for="ig">Seu @ do Instagram</label><input class="vc-input" id="ig" name="instagram" placeholder="@seu.usuario" maxlength="31" autocomplete="off"><button class="vc-btn" type="submit">Enviar</button></form></div>' +
        '<div class="vipcard"><h3>Análise do LinkedIn</h3><p>Cole o link do seu perfil. A análise chega pelo contato que você informou.</p>' +
          (v.linkedin ? '<p class="vip-done">Recebemos seu perfil. Análise em andamento.</p>' : '') +
          '<form data-vip="linkedin"><label class="sr-only" for="li">Link do LinkedIn</label><input class="vc-input" id="li" name="linkedin" placeholder="linkedin.com/in/seu-nome" maxlength="200" autocomplete="off"><button class="vc-btn" type="submit">Enviar</button></form></div>' +
        '<div class="vipcard" style="grid-column:1/-1"><h3>Grupo secreto de vagas no WhatsApp</h3><p>Você já está na lista de acesso antecipado. O grupo abre em 2027 e o convite vai para o seu WhatsApp.</p></div>' +
      '</div></section>';
  }

  /* --------------------------------------------- currículo em escala -- */
  var ro = null;
  function drawCV() {
    var box = document.getElementById('cvscale'), frame = document.getElementById('cvpanel');
    if (!box) return;
    box.innerHTML = VC_CV.render({ pessoal: R.pessoal, curriculo: R.analise.curriculo }, version);
    var cv = box.firstElementChild;
    [].forEach.call(box.querySelectorAll('img'), function (im) { im.draggable = false; });
    function fit() {
      var s = frame.clientWidth / 794;
      box.style.transform = 'scale(' + s + ')';
      frame.style.height = Math.ceil(cv.offsetHeight * s) + 'px';
    }
    fit();
    if (ro) ro.disconnect();
    if ('ResizeObserver' in window) { ro = new ResizeObserver(fit); ro.observe(frame); }
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(fit);
  }

  function observeBars() {
    var items = document.querySelectorAll('.cmp');
    if (reduce || !('IntersectionObserver' in window)) { [].forEach.call(items, function (x) { x.classList.add('is-in'); }); return; }
    var io = new IntersectionObserver(function (es) { es.forEach(function (e) { if (e.isIntersecting) { e.target.classList.add('is-in'); io.unobserve(e.target); } }); }, { threshold: 0.15 });
    [].forEach.call(items, function (x) { io.observe(x); });
  }

  /* ------------------------------------------------------ interação -- */
  app.addEventListener('click', function (ev) {
    var tab = ev.target.closest('.tab');
    if (tab && tab.dataset.v !== version) {
      version = tab.dataset.v;
      [].forEach.call(document.querySelectorAll('.tab'), function (t) { t.setAttribute('aria-selected', String(t.dataset.v === version)); });
      document.getElementById('cvpanel').setAttribute('aria-labelledby', 't-' + version);
      document.querySelector('.cvside').innerHTML = sideText(R.pago);
      drawCV();
    }
    if (ev.target.id === 'pay') pay(ev.target);
    if (ev.target.id === 'copyPix') copyPix(ev.target);
  });
  app.addEventListener('keydown', function (ev) {
    var tab = ev.target.closest && ev.target.closest('.tab');
    if (tab && (ev.key === 'ArrowRight' || ev.key === 'ArrowLeft')) {
      var other = document.querySelector('.tab:not([data-v="' + tab.dataset.v + '"])');
      other.focus(); other.click();
    }
  });
  app.addEventListener('input', function (ev) {
    if (ev.target.id !== 'cpf') return;
    var d = ev.target.value.replace(/\D/g, '').slice(0, 11), o = d;
    if (d.length > 9) o = d.slice(0, 3) + '.' + d.slice(3, 6) + '.' + d.slice(6, 9) + '-' + d.slice(9);
    else if (d.length > 6) o = d.slice(0, 3) + '.' + d.slice(3, 6) + '.' + d.slice(6);
    else if (d.length > 3) o = d.slice(0, 3) + '.' + d.slice(3);
    ev.target.value = o;
  });
  app.addEventListener('submit', function (ev) {
    if (ev.target.id === 'cpfForm') { ev.preventDefault(); requestPix(ev.target); return; }
    var f = ev.target.closest('form[data-vip]'); if (!f) return;
    ev.preventDefault();
    var body = {}; body[f.dataset.vip] = f.querySelector('input').value.trim();
    if (!body[f.dataset.vip]) return;
    var btn = f.querySelector('button'); btn.disabled = true;
    fetch('/api/resultado/' + id + '/vip', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
      .then(function (r) { return r.json().then(function (j) { if (!r.ok) throw new Error(j.erro || 'Não foi possível enviar.'); return j; }); })
      .then(function (j) { R.vip = j.vip; render(); document.getElementById('liberar').scrollIntoView({ block: 'start' }); })
      .catch(function (e) { alert(e.message); btn.disabled = false; });
  });

  function payMsg(t, bad) { var m = document.getElementById('payMsg'); if (m) { m.textContent = t || ''; m.className = 'pay-msg' + (bad ? ' bad' : ''); } }

  function pay(btn) {
    payMsg('');
    if (R.pagamento === 'asaas') { showCpfForm(); return; }
    btn.disabled = true; btn.textContent = 'Abrindo pagamento…';
    fetch('/api/checkout/' + id, { method: 'POST' })
      .then(function (r) { return r.json(); })
      .then(function (j) {
        if (j.pago) { return load().then(function () { document.getElementById('liberar').scrollIntoView({ block: 'start' }); }); }
        payMsg(j.mensagem || j.erro || 'Não foi possível abrir o pagamento.', true);
        btn.disabled = false; btn.textContent = 'Liberar meu currículo';
      })
      .catch(function () { payMsg('Sem conexão. Tente de novo.', true); btn.disabled = false; btn.textContent = 'Liberar meu currículo'; });
  }

  /* ------------------------------------------------------------ Pix -- */
  function showCpfForm() {
    var area = document.getElementById('payArea');
    area.innerHTML = '<form class="cpf-form" id="cpfForm" novalidate>' +
      '<div class="vc-field"><label for="cpf">CPF de quem vai pagar</label>' +
      '<input class="vc-input" id="cpf" name="cpf" inputmode="numeric" autocomplete="off" placeholder="000.000.000-00" maxlength="14" enterkeyhint="go" required>' +
      '<p class="vc-hint">O banco exige o CPF para gerar o Pix. Não usamos para mais nada.</p></div>' +
      '<button class="vc-btn vc-btn--lg" type="submit" id="genPix">Gerar Pix de ' + money(R.preco.por) + '</button></form>';
    document.getElementById('cpf').focus();
  }

  function validCpf(c) {
    c = String(c).replace(/\D/g, '');
    if (c.length !== 11 || /^(\d)\1{10}$/.test(c)) return false;
    function dv(n) { var s = 0; for (var i = 0; i < n; i++) s += +c[i] * (n + 1 - i); var r = (s * 10) % 11; return r === 10 ? 0 : r; }
    return dv(9) === +c[9] && dv(10) === +c[10];
  }

  function requestPix(form) {
    var cpf = form.cpf.value, btn = document.getElementById('genPix');
    if (!validCpf(cpf)) { form.cpf.setAttribute('aria-invalid', 'true'); payMsg('Confira o CPF. Algum número está errado.', true); form.cpf.focus(); return; }
    form.cpf.removeAttribute('aria-invalid');
    btn.disabled = true; btn.textContent = 'Gerando Pix…'; payMsg('');
    fetch('/api/checkout/' + id, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ cpf: cpf }) })
      .then(function (r) { return r.json().then(function (j) { if (!r.ok) throw new Error(j.erro || 'Não foi possível gerar o Pix.'); return j; }); })
      .then(function (j) {
        if (j.pago) return load();
        R.pix = j.pix;
        document.getElementById('payArea').innerHTML = pixPanel(j.pix);
        startPolling();
        var c = document.getElementById('copyPix'); if (c) c.focus({ preventScroll: true });
      })
      .catch(function (e) { payMsg(e.message, true); btn.disabled = false; btn.textContent = 'Gerar Pix de ' + money(R.preco.por); });
  }

  function pixPanel(px) {
    return '<div class="pix">' +
      '<div class="pix__head"><span class="pix__dot" aria-hidden="true"></span><strong>Aguardando o pagamento de ' + money(+px.valor || R.preco.por) + '</strong></div>' +
      '<div class="pix__body">' +
        (px.qr ? '<img class="pix__qr" src="' + esc(px.qr) + '" width="220" height="220" alt="QR Code do Pix">' : '') +
        '<ol class="pix__steps"><li>Abra o app do seu banco e escolha <b>Pix copia e cola</b>' + (px.qr ? ' ou aponte a câmera para o QR Code' : '') + '.</li>' +
        '<li>Cole o código e confira o valor.</li><li>Pague. Esta página libera seus currículos sozinha em alguns segundos.</li></ol>' +
      '</div>' +
      '<label class="sr-only" for="pixCode">Código Pix copia e cola</label>' +
      '<textarea class="pix__code" id="pixCode" readonly rows="3">' + esc(px.copiaECola) + '</textarea>' +
      '<button class="vc-btn vc-btn--lg vc-btn--block" id="copyPix" type="button">Copiar código Pix</button>' +
      (px.expira ? '<p class="vc-note">Válido até ' + esc(fmtDate(px.expira)) + '.</p>' : '') +
    '</div>';
  }
  function fmtDate(s) {
    var m = String(s).match(/^(\d{4})-(\d{2})-(\d{2})(?:[ T](\d{2}):(\d{2}))?/);
    return m ? m[3] + '/' + m[2] + '/' + m[1] + (m[4] ? ' às ' + m[4] + ':' + m[5] : '') : s;
  }
  function copyPix(btn) {
    var ta = document.getElementById('pixCode');
    var done = function () { btn.textContent = 'Código copiado'; payMsg('Agora cole no app do seu banco, em Pix copia e cola.'); setTimeout(function () { btn.textContent = 'Copiar código Pix'; }, 2500); };
    if (navigator.clipboard && window.isSecureContext) navigator.clipboard.writeText(ta.value).then(done, fallback);
    else fallback();
    function fallback() {
      ta.removeAttribute('readonly'); ta.select(); ta.setSelectionRange(0, ta.value.length);
      try { document.execCommand('copy'); done(); } catch (_) { payMsg('Toque e segure no código acima para copiar.', true); }
      ta.setAttribute('readonly', '');
    }
  }

  var pollTimer = null, pollStart = 0;
  function startPolling() {
    if (pollTimer) return;
    pollStart = Date.now();
    var tick = function () {
      if (document.hidden) { pollTimer = setTimeout(tick, 4000); return; }
      fetch('/api/checkout/' + id + '/status', { cache: 'no-store' })
        .then(function (r) { return r.json(); })
        .then(function (j) {
          if (j.pago) {
            stopPolling();
            return load().then(function () { var l = document.getElementById('liberar'); if (l) l.scrollIntoView({ block: 'start' }); });
          }
          pollTimer = setTimeout(tick, Date.now() - pollStart > 15 * 60e3 ? 15000 : 4000);
        })
        .catch(function () { pollTimer = setTimeout(tick, 8000); });
    };
    pollTimer = setTimeout(tick, 3000);
  }
  function stopPolling() { clearTimeout(pollTimer); pollTimer = null; }
  // Ao voltar do app do banco, confere na hora.
  document.addEventListener('visibilitychange', function () {
    if (!document.hidden && pollTimer) { clearTimeout(pollTimer); pollTimer = null; startPolling(); }
  });

  /* ------------------------------------------------------- proteção -- */
  function inPreview(t) { return !R.pago && t && t.closest && t.closest('.protect'); }
  function veil(on) { var f = document.getElementById('cvpanel'); if (f && !R.pago) f.classList.toggle('is-veiled', on); }
  ['contextmenu', 'dragstart', 'selectstart', 'copy', 'cut'].forEach(function (type) {
    document.addEventListener(type, function (ev) { if (inPreview(ev.target)) ev.preventDefault(); });
  });
  document.addEventListener('keydown', function (ev) {
    if (!R || R.pago) return;
    var k = (ev.key || '').toLowerCase(), mod = ev.ctrlKey || ev.metaKey;
    if (k === 'printscreen') {
      veil(true); setTimeout(function () { veil(false); }, 1500);
      try { navigator.clipboard && navigator.clipboard.writeText(''); } catch (_) { /* ok */ }
    }
    if (mod && (k === 'p' || k === 's')) { ev.preventDefault(); }
    if (ev.metaKey && ev.shiftKey) { veil(true); setTimeout(function () { veil(false); }, 2500); } // atalhos de captura do Mac
    if (ev.key === 'Meta' || (ev.shiftKey && ev.key === 'Shift' && ev.metaKey)) veil(true);
  });
  document.addEventListener('keyup', function (ev) { if (ev.key === 'Meta' || ev.key === 'Shift') setTimeout(function () { veil(false); }, 300); });
  addEventListener('blur', function () { veil(true); });
  addEventListener('focus', function () { veil(false); });
  document.addEventListener('visibilitychange', function () { veil(document.hidden); });
  addEventListener('beforeprint', function () { veil(true); });
  addEventListener('afterprint', function () { veil(false); });

  /* ---------------------------------------------------------- carga -- */
  function load() {
    return fetch('/api/resultado/' + encodeURIComponent(id))
      .then(function (r) { return r.json().then(function (j) { if (!r.ok) throw new Error(j.erro || 'Resultado não encontrado.'); return j; }); })
      .then(function (j) { R = j; render(); });
  }
  load().catch(function (e) {
    app.setAttribute('aria-busy', 'false');
    app.innerHTML = '<section class="rintro"><h1>Não encontramos esse resultado</h1><p class="rlead">' + esc(e.message) + '</p><p><a class="vc-btn" href="/quiz">Fazer o quiz</a></p></section>';
  });
})();
