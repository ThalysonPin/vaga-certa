/* Vaga Certa · resultado
   Mostra a análise da IA e os currículos, todos juntos. Antes do pagamento a prévia é
   protegida: marca d'água com a logomarca, contato mascarado (vem assim do
   servidor), sem seleção, sem clique direito, sem arrastar, sem imprimir, e a
   prévia embaça quando a janela perde o foco ou quando teclas de captura são usadas.
   Nenhum site impede 100% uma foto de tela; a marca d'água e o contato
   mascarado tornam essa foto inútil para mandar a uma empresa. */
(function () {
  'use strict';
  var id = location.pathname.split('/').pop();
  /* Eventos do funil no Clarity (aparecem em "Smart events" e servem de filtro). Cada um conta 1 vez por página. */
  var vistos = {};
  // Métricas anônimas do funil (consent.js): só o nome da etapa, uma vez por sessão.
  function metrica(n) { if (window.vcMetrica) window.vcMetrica(n); else (window.vcMq = window.vcMq || []).push(n); }
  var FUNIL = { resultado_visto: 1, oferta_vista: 1, clicou_pagar: 1, upsell_visto: 1 };
  function evento(n) { if (vistos[n]) return; vistos[n] = 1; if (FUNIL[n]) metrica(n); try { if (window.clarity) window.clarity('event', n); } catch (_) { /* sem Clarity */ } }
  var app = document.getElementById('app');
  var reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  var esc = VC_CV.esc;
  var R = null;

  /* iPhone (Safari antigo) e navegadores internos (Instagram, Facebook) não baixam
     anexos: neles o PDF abre na tela (?abrir=1) e a pessoa guarda pelo Compartilhar. */
  var UA = navigator.userAgent;
  var IOS = /iPhone|iPad|iPod/.test(UA) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  var IN_APP = /Instagram|FBAN|FBAV|FB_IAB|FBIOS|FB4A|Messenger|musical_ly|TikTok|BytedanceWebview/i.test(UA);
  function pdfLink(href, cls, label) { return '<a class="' + cls + '" href="' + href + (IOS ? '?abrir=1"' : '" download') + '>' + label + '</a>'; }
  function saveHint() {
    if (IOS) return 'No iPhone o arquivo abre na tela. Para guardar, toque em <b>Compartilhar</b> e escolha <b>Salvar em Arquivos</b> (ou mande pelo WhatsApp).' +
      (IN_APP ? ' Se estiver pelo Instagram, também dá para tocar em <b>•••</b> e em <b>Abrir no navegador</b>.' : '');
    return 'Os arquivos vão para a pasta Downloads do aparelho.' + (IN_APP ? ' Se o download não começar, toque em <b>⋮</b> e em <b>Abrir no navegador</b>.' : '');
  }

  /* Suporte (WhatsApp) mostrado depois da compra e enquanto o Pix aguarda. */
  /* Número vem do painel (R.suporte); sem número, os blocos de suporte não aparecem. */
  function suporteUrl() {
    return 'https://wa.me/' + R.suporte.numero + '?text=' + encodeURIComponent('Olá! Comprei na Vaga Certa e preciso de ajuda. Código do pedido: ' + id);
  }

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

  /* --------------------------------------------------------- render --
     Pouco texto: frases curtas, números grandes e detalhes só para quem toca. */
  function firstSentence(t, max) {
    var s = String(t || '').trim(), m = s.match(/^.*?[.!?](\s|$)/);
    s = m ? m[0].trim() : s;
    return s.length > (max || 140) ? s.slice(0, (max || 140) - 1).replace(/\s+\S*$/, '') + '…' : s;
  }

  function render() {
    var a = R.analise, p = R.pessoal, paid = R.pago;
    document.body.classList.toggle('is-paid', paid);
    var nome = firstName(p.nome);
    var quals = a.qualidades || [];
    var html = '';

    html += '<section class="rintro">' +
      '<p class="rintro__hi">Pronto' + (nome ? ', <span data-clarity-mask="true">' + esc(nome) + '</span>' : '') + '! Seu resultado:</p>' +
      '<h1>' + esc(a.titulo_perfil) + '</h1>' +
      (a.resumo_ia ? '<p class="rlead">' + esc(firstSentence(a.resumo_ia, 220)) + '</p>' : '') + '</section>';

    html += planBlock(R.plano, paid);
    html += scoreBlock(a);

    if (quals.length) {
      html += '<section class="rsec" aria-labelledby="h-q"><h2 class="rh2" id="h-q">Seus pontos fortes</h2>' +
        '<ul class="qchips">' + quals.map(function (q, i) {
          return '<li><details' + (i === 0 ? ' open' : '') + '><summary>' + esc(q.nome) + '</summary><p>' + esc(firstSentence(q.descricao, 200)) + '</p></details></li>';
        }).join('') + '</ul></section>';
    }

    if ((a.compatibilidade || []).length) {
      html += '<section class="rsec" aria-labelledby="h-c"><h2 class="rh2" id="h-c">Onde você mais combina</h2>' +
        '<ul class="compat">' + a.compatibilidade.map(function (c) {
          var tip = c.dica || c.motivo;
          return '<li class="cmp" style="--v:' + (c.percentual / 100) + '"><h3>' + esc(c.vaga) + '</h3><span class="cmp__pct">' + c.percentual + '%</span>' +
            '<span class="cmp__bar" role="img" aria-label="' + c.percentual + ' por cento"><i></i></span>' +
            (tip ? '<details class="cmp__more"><summary>Como subir</summary><p>' + esc(firstSentence(tip, 200)) + '</p></details>' : '') + '</li>';
        }).join('') + '</ul><p class="compat-note">Estimativa da Vaga Certa. Não é garantia de contratação.</p></section>';
    }

    html += cvSection(paid);

    html += paid ? unlockedBlock() : offerBlock();
    html += '<footer class="rfoot"><a class="vc-mark" href="/"><img src="/img/logo.svg" alt="" width="24" height="24"><span>Vaga <b>Certa</b></span></a>' +
      '<p><a href="https://www.instagram.com/vagas.de.emprego.dourados/" target="_blank" rel="noopener">@vagas.de.emprego.dourados</a> · <a href="/privacidade">Política de privacidade</a> · <a href="/privacidade" data-cookies>Cookies</a></p></footer>';

    app.innerHTML = html;
    app.setAttribute('aria-busy', 'false');
    drawAll();
    observeBars();
    watchFoto();
    if (!paid && R.pix) startPolling(); else stopPolling();
    if (paid && R.upsell && !R.upsell.pago && R.upsell.pix) startUpPolling();
    evento(paid ? 'resultado_pago_visto' : 'resultado_visto');
    if (paid && document.getElementById('upsell')) evento('upsell_visto');
    if (!paid) observarOferta();
  }
  // "oferta_vista": a pessoa rolou até a oferta (ou chegou nela pelo botão do topo).
  function observarOferta() {
    var o = document.getElementById('liberar');
    if (!o || vistos.oferta_vista || !('IntersectionObserver' in window)) return;
    var io = new IntersectionObserver(function (es) { if (es.some(function (e) { return e.isIntersecting; })) { evento('oferta_vista'); io.disconnect(); } }, { threshold: 0.25 });
    io.observe(o);
  }
  var barCta = document.getElementById('barCta');
  if (barCta) barCta.addEventListener('click', function () { evento('clicou_liberar_topo'); });

  /* Plano personalizado (respostas do começo do quiz). O passo 1 conclui com o pagamento. */
  function planBlock(pl, paid) {
    if (!pl) return '';
    var ate = new Date(pl.ate).toLocaleDateString('pt-BR', { day: 'numeric', month: 'long' });
    var pct = paid ? 33 : 0;
    return '<section class="plan" aria-labelledby="h-pl"><p class="plan__k">Seu plano de ' + pl.semanas + ' semanas</p>' +
      '<h2 class="rh2" id="h-pl">Conquiste uma vaga de ' + esc(pl.cargo) + ' até ' + esc(ate) + '</h2>' +
      '<div class="plan__bar" style="--v:' + pct + '%"><i></i><span>' + pct + '% concluído</span></div>' +
      '<ol class="plan__steps">' +
        '<li class="' + (paid ? 'is-done' : 'is-next') + '"><b>Crie um currículo que se destaque</b><span>' + (paid ? 'Feito: seus currículos estão prontos para baixar.' : 'Seu currículo está pronto. Libere para baixar os PDFs.') + '</span></li>' +
        '<li class="' + (paid ? 'is-next' : '') + '"><b>Candidate-se às vagas certas</b><span>' + esc(pl.candidaturas) + ' candidaturas por semana, para chegar perto da sua meta de ' + pl.entrevistas + ' entrevista' + (pl.entrevistas > 1 ? 's' : '') + ' por semana.</span></li>' +
        '<li><b>Fique na frente dos concorrentes</b><span>Carta de apresentação, LinkedIn revisado e vagas antecipadas no Close Friends.</span></li>' +
      '</ol></section>';
  }

  /* Pontuação do currículo: mesma régua para o currículo enviado e para o novo. */
  function nivel(n) { return n >= 90 ? 'Excelente' : n >= 75 ? 'Muito bom' : n >= 55 ? 'Bom' : 'Precisa melhorar'; }
  function ring(n, rot, mod) {
    return '<div class="ring' + (mod ? ' ring--' + mod : '') + '" style="--p:' + n + '"><span class="ring__n">' + n + '</span><span class="ring__l">' + esc(rot) + '</span></div>';
  }
  function scoreBlock(a) {
    var sc = a.pontuacao;
    if (!sc || !sc.depois) return '';
    var d = sc.depois, an = sc.antes;
    var crit = [['Estrutura', 'estrutura'], ['Conteúdo', 'conteudo'], ['Palavras-chave das vagas', 'keywords'], ['Clareza', 'clareza']];
    var probs = a.problemas || [];
    return '<section class="score" aria-labelledby="h-s"><h2 class="rh2" id="h-s">Pontuação do currículo</h2>' +
      '<div class="score__card"><div class="score__top">' +
        (an ? '<div class="score__pair">' + ring(an.total, 'Seu currículo', 'antes') + '<span class="score__arrow" aria-hidden="true">→</span>' + ring(d.total, 'Vaga Certa') + '</div>'
            : ring(d.total, 'de 100')) +
        '<div class="score__verdict"><p class="score__lvl">' + nivel(d.total) + '</p><p>' +
          (an ? 'Seu currículo subiu de ' + an.total + ' para ' + d.total + ' pontos com a reescrita da Vaga Certa.' : 'Seu novo currículo já sai pronto para os filtros das empresas.') + '</p></div></div>' +
        '<ul class="score__bars">' + crit.map(function (c) {
          var v = d.criterios[c[1]], o = an ? an.criterios[c[1]] : null;
          return '<li><span>' + c[0] + '</span><b>' + v + '%</b><i style="--v:' + v + '%"' + (o != null ? ' data-antes="' + o + '"' : '') + '>' + (o != null ? '<em style="--o:' + o + '%"></em>' : '') + '</i></li>';
        }).join('') + '</ul>' +
        (probs.length ? '<div class="score__issues"><h3>O que corrigimos no currículo que você enviou</h3><ul>' + probs.map(function (t) { return '<li>' + esc(t) + '</li>'; }).join('') + '</ul></div>' : '') +
        '<p class="compat-note">Régua da Vaga Certa: estrutura, conteúdo, palavras-chave das vagas escolhidas e clareza' + (an ? '. A marca cinza na barra é o seu currículo antes.' : '.') + '</p>' +
      '</div></section>';
  }

  /* Todos os currículos aparecem juntos. Quem mandou foto ganha o bônus com a foto
     profissional feita por IA; enquanto a IA trabalha, o card mostra o aviso. */
  function versoes() {
    var vs = [
      { v: 'simples', t: 'Simples', d: 'Sem foto. O que os filtros ATS leem melhor.' },
      { v: 'foto', t: 'Com foto', d: 'Foto no topo. Ótimo para comércio e atendimento.' }
    ];
    var fp = R.fotoPro;
    if (fp) vs.push({ v: 'foto-ia', t: 'Foto profissional', bonus: true, gerando: fp.status !== 'pronta',
      d: fp.status === 'pronta' ? 'Sua foto refeita por IA, com roupa e fundo de estúdio.' : 'A IA está deixando sua foto profissional. Leva cerca de 1 minuto.' });
    return vs;
  }
  function cvSection(paid) {
    var vs = versoes();
    return '<section class="rsec" id="cvsec" aria-labelledby="h-cv"><h2 class="rh2" id="h-cv">Seus currículos</h2>' +
      '<div class="cvgrid cvgrid--' + vs.length + '">' + vs.map(function (x) {
        return '<article class="cvcard' + (x.bonus ? ' cvcard--bonus' : '') + '" aria-labelledby="h-' + x.v + '">' +
          '<header class="cvcard__head"><h3 id="h-' + x.v + '">' + (x.bonus ? '<span class="cvcard__tag">Bônus</span>' : '') + x.t + '</h3><p>' + x.d + '</p></header>' +
          '<div class="cvframe' + (paid ? '' : ' protect') + '" data-v="' + x.v + '">' +
            '<div class="cvscale"></div>' +
            (paid ? '' : '<div class="wm" style="--wm:' + watermark(R.id.slice(0, 8)) + '" aria-hidden="true"><span class="wm__stamp"><img src="/img/logo.svg" alt="">PRÉVIA · VAGA CERTA</span></div>' +
              '<div class="veil" aria-hidden="true">Prévia protegida. Volte para esta janela para ver.</div>') +
            (x.gerando ? '<div class="cvgen" role="status"><i aria-hidden="true"></i>Criando sua foto profissional…</div>' : '') +
          '</div>' +
          (paid && !x.gerando ? pdfLink('/curriculo/' + R.id + '/' + x.v + '.pdf', 'vc-btn', IOS ? 'Abrir PDF' : 'Baixar PDF') : '') +
        '</article>';
      }).join('') + '</div>' +
      (paid ? '' : '<div class="cvlock"><p>Prévias com marca d’água. Libere para baixar os PDFs.</p><a class="vc-btn" href="#liberar">Liberar agora</a></div>') +
      '</section>';
  }

  var BONUS = [
    ['2 currículos em PDF', 'Simples e com foto, prontos para ATS'],
    ['Carta de apresentação', 'Escrita pela Vaga Certa, junto com os currículos'],
    ['Análise do seu LinkedIn', 'Chega no seu WhatsApp em até 48 h'],
    ['Close Friends @vagas.de.emprego.dourados', 'Vagas exclusivas por 1 mês'],
    ['Grupo secreto de vagas no WhatsApp', 'Acesso antecipado (abre em 2027)']
  ];

  // Escassez por tempo (o servidor decide até quando vale o desconto; sem data, "acaba em breve").
  function scarcity(pr) {
    if (!pr.promo) return '';
    var quando = !pr.fim ? 'acaba em breve' : pr.fim === pr.hoje ? 'acaba hoje, às 23h59' : 'vale só até ' + pr.fim.slice(8, 10) + '/' + pr.fim.slice(5, 7);
    return '<div class="scarce" role="status">' +
      '<p class="scarce__left"><svg viewBox="0 0 20 20" width="18" height="18" fill="none" aria-hidden="true"><circle cx="10" cy="11" r="7" stroke="currentColor" stroke-width="1.8"/><path d="M10 7.5V11l2.4 1.6M8 2.5h4" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>' +
      (pr.fim === pr.hoje ? 'Último dia da oferta' : 'Oferta por tempo limitado') + '</p>' +
      '<p class="scarce__txt">O desconto' + (pr.desconto ? ' de <b>' + pr.desconto + '%</b>' : '') + ' ' + quando + '. Liberando agora, você paga ' + money(pr.por) + ' com todos os bônus.</p></div>';
  }

  function offerBlock() {
    var pr = R.preco;
    return '<section class="offer" id="liberar" aria-labelledby="h-o"><div class="offer__left">' +
      '<h2 class="rh2" id="h-o">Libere tudo agora</h2>' +
      '<p class="offer__price">' + (pr.promo ? '<span class="vc-price-old">' + money(pr.de) + '</span>' : '') + '<strong>' + money(pr.por) + '</strong>' +
        (pr.promo && pr.desconto ? '<span class="offer__off">-' + pr.desconto + '%</span>' : '') + '</p>' +
      scarcity(pr) +
      '<div id="payArea">' + (R.pix ? pixPanel(R.pix) : '<button class="vc-btn vc-btn--lg" id="pay" type="button">Quero liberar por ' + money(pr.por) + '</button>') + '</div>' +
      '<p class="pay-msg" id="payMsg" role="status" aria-live="polite"></p>' +
      '<p class="vc-note">Pagamento único via Pix. Liberação na hora.</p>' +
      '<div class="guarantee"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2.5 4 5.6v6.1c0 4.9 3.4 8.6 8 9.8 4.6-1.2 8-4.9 8-9.8V5.6L12 2.5Z" fill="currentColor"/><path d="M8.4 12.2l2.5 2.5 4.8-5" stroke="#fff" stroke-width="2" fill="none" stroke-linecap="round" stroke-linejoin="round"/></svg>' +
        '<p><b>Garantia de 100% do seu dinheiro de volta</b>Se você se candidatar com os nossos currículos e análises e não passar em nenhuma oportunidade, reembolsamos 100% do valor.' +
        (R.suporte ? ' É só chamar o suporte no WhatsApp.' : '') + '</p></div></div>' +
      '<div class="offer__box"><h3>Você recebe</h3><ul class="ticks">' +
        (R.fotoPro ? '<li id="bonusFoto">Currículo bônus com foto profissional<small>Sua foto refeita por IA, com roupa e fundo de estúdio</small></li>' : '') +
        BONUS.map(function (b) { return '<li>' + esc(b[0]) + '<small>' + esc(b[1]) + '</small></li>'; }).join('') +
      '</ul></div></section>';
  }

  function unlockedBlock() {
    var v = R.vip || {};
    var ate = R.vipAte ? new Date(R.vipAte).toLocaleDateString('pt-BR') : '';
    var zap = R.pessoal && R.pessoal.whatsapp ? ' <span data-clarity-mask="true">' + esc(R.pessoal.whatsapp) + '</span>' : '';
    return '<section class="unlocked" id="liberar" aria-labelledby="h-u">' +
      '<p class="unlocked__ok"><svg width="20" height="20" viewBox="0 0 20 20" aria-hidden="true"><circle cx="10" cy="10" r="9" fill="currentColor"/><path d="M6 10.3l2.6 2.6L14 7.4" stroke="#fff" stroke-width="2" fill="none" stroke-linecap="round" stroke-linejoin="round"/></svg> Tudo liberado</p>' +
      '<h2 class="rh2" id="h-u">Baixe seus arquivos</h2>' +
      '<div class="downloads">' + pdfLink('/curriculo/' + R.id + '/simples.pdf', 'vc-btn', 'Currículo simples') +
      pdfLink('/curriculo/' + R.id + '/foto.pdf', 'vc-btn', 'Currículo com foto') +
      (R.fotoPro && R.fotoPro.status === 'pronta' ? pdfLink('/curriculo/' + R.id + '/foto-ia.pdf', 'vc-btn', 'Currículo com foto profissional') : '') +
      pdfLink('/curriculo/' + R.id + '/carta.pdf', 'vc-btn vc-btn--ghost', 'Carta de apresentação') + '</div>' +
      '<p class="vc-note">' + saveHint() + '</p>' +
      (R.suporte ? '<div class="support"><p><b>Precisa de ajuda?</b> Fale com o suporte da Vaga Certa no WhatsApp.</p>' +
        '<a class="vc-btn vc-btn--ghost" href="' + suporteUrl() + '" target="_blank" rel="noopener">WhatsApp ' + R.suporte.rotulo + '</a></div>' : '') +
      '<p class="li-alert"><b>Análise do LinkedIn:</b> chega no seu WhatsApp' + zap + ' em até 48 horas. Envie o link do seu perfil abaixo.</p>' +
      upsellBlock() +
      '<h2 class="rh2 rh2--sm">Ative seu VIP' + (ate ? ' <span>até ' + ate + '</span>' : '') + '</h2>' +
      '<div class="vip">' +
        '<div class="vipcard"><h3>LinkedIn</h3><p>Cole o link do seu perfil.</p>' +
          (v.linkedin ? '<p class="vip-done">Recebido! A análise chega no seu WhatsApp em até 48 h.</p>' : '') +
          '<form data-vip="linkedin"><label class="sr-only" for="li">Link do LinkedIn</label><input class="vc-input" id="li" data-clarity-mask="true" name="linkedin" placeholder="linkedin.com/in/seu-nome" maxlength="200" autocomplete="off"><button class="vc-btn" type="submit">Enviar</button></form></div>' +
        '<div class="vipcard"><h3>Close Friends</h3><p>Seu @ para entrar no <a href="https://www.instagram.com/vagas.de.emprego.dourados/" target="_blank" rel="noopener">@vagas.de.emprego.dourados</a>.</p>' +
          (v.instagram ? '<p class="vip-done">Pedido enviado para @' + esc(v.instagram.usuario) + '.</p>' : '') +
          '<form data-vip="instagram"><label class="sr-only" for="ig">Seu @ do Instagram</label><input class="vc-input" id="ig" data-clarity-mask="true" name="instagram" placeholder="@seu.usuario" maxlength="31" autocomplete="off"><button class="vc-btn" type="submit">Enviar</button></form></div>' +
        '<div class="vipcard" style="grid-column:1/-1"><h3>Grupo secreto no WhatsApp</h3><p>Você está na lista. O convite chega no seu WhatsApp quando o grupo abrir, em 2027.</p></div>' +
      '</div></section>';
  }

  /* ---------------------------------------------------------- upsell -- */
  function upsellBlock() {
    var u = R.upsell;
    if (!u) return '';
    if (u.pago) {
      return '<div class="upsell upsell--ok"><h3>Seus e-books</h3><div class="downloads">' +
        (u.ebooks || []).map(function (e) { return pdfLink('/ebook/' + R.id + '/' + e.n + '.pdf', 'vc-btn vc-btn--ghost', esc(e.titulo)); }).join('') +
        '</div></div>';
    }
    var of = u.oferta;
    var im = of.imagem;
    return '<div class="upsell" id="upsell">' +
      (im && im.url ? '<img class="upsell__img" src="' + esc(im.url) + '" alt=""' + (im.largura && im.altura ? ' width="' + im.largura + '" height="' + im.altura + '"' : '') + ' decoding="async">' : '') +
      '<p class="upsell__tag">Oferta só para quem acabou de comprar</p>' +
      '<h3>' + esc(of.titulo) + '</h3>' + (of.descricao ? '<p class="upsell__desc">' + esc(of.descricao) + '</p>' : '') +
      '<ul class="ticks">' + of.ebooks.map(function (e) { return '<li>' + esc(e.titulo) + '</li>'; }).join('') + '</ul>' +
      '<p class="upsell__price">' + (of.precoDe > of.preco ? '<span class="vc-price-old">' + money(of.precoDe) + '</span>' : '') + '<strong>' + money(of.preco) + '</strong></p>' +
      '<div id="upArea">' + (u.pix ? pixPanel(u.pix) : '<button class="vc-btn vc-btn--lg" id="upBuy" type="button">Quero os e-books por ' + money(of.preco) + '</button>') + '</div>' +
      '<p class="pay-msg" id="upMsg" role="status" aria-live="polite"></p></div>';
  }
  function upMsg(t, bad) { var m = document.getElementById('upMsg'); if (m) { m.textContent = t || ''; m.className = 'pay-msg' + (bad ? ' bad' : ''); } }
  function buyUpsell(cpf) {
    var btn = document.getElementById('upBuy') || document.getElementById('upGen');
    if (btn) { btn.disabled = true; btn.textContent = 'Gerando Pix…'; }
    upMsg('');
    fetch('/api/upsell/' + id, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(cpf ? { cpf: cpf } : {}) })
      .then(function (r) { return r.json().then(function (j) { if (!r.ok && !j.precisaCpf) throw new Error(j.erro || 'Não foi possível gerar o Pix.'); return j; }); })
      .then(function (j) {
        if (j.pago) return load().then(function () { var e = document.querySelector('.upsell'); if (e) e.scrollIntoView({ block: 'center' }); });
        if (j.precisaCpf) {
          document.getElementById('upArea').innerHTML = '<form class="cpf-form" id="upCpfForm" novalidate><div class="vc-field"><label for="upCpf">CPF de quem vai pagar</label>' +
            '<input class="vc-input" id="upCpf" data-clarity-mask="true" name="cpf" inputmode="numeric" autocomplete="off" placeholder="000.000.000-00" maxlength="14" required><p class="vc-hint">Exigido pelo banco para o Pix.</p></div>' +
            '<button class="vc-btn vc-btn--lg" type="submit" id="upGen">Gerar Pix de ' + money(R.upsell.oferta.preco) + '</button></form>';
          if (j.erro && cpf) upMsg(j.erro, true);
          document.getElementById('upCpf').focus(); return;
        }
        if (j.mensagem) { upMsg(j.mensagem, true); if (btn) { btn.disabled = false; btn.textContent = 'Quero os e-books por ' + money(R.upsell.oferta.preco); } return; }
        R.upsell.pix = j.pix;
        document.getElementById('upArea').innerHTML = pixPanel(j.pix);
        startUpPolling();
      })
      .catch(function (e) { upMsg(e.message, true); if (btn) { btn.disabled = false; btn.textContent = 'Tentar de novo'; } });
  }
  var upTimer = null;
  function startUpPolling() {
    if (upTimer) return;
    var tick = function () {
      if (document.hidden) { upTimer = setTimeout(tick, 4000); return; }
      fetch('/api/upsell/' + id + '/status', { cache: 'no-store' }).then(function (r) { return r.json(); })
        .then(function (j) {
          if (j.pago) { upTimer = null; return load().then(function () { var e = document.querySelector('.upsell'); if (e) e.scrollIntoView({ block: 'center' }); }); }
          upTimer = setTimeout(tick, 4000);
        }).catch(function () { upTimer = setTimeout(tick, 8000); });
    };
    upTimer = setTimeout(tick, 3000);
  }

  /* --------------------------------------------- currículo em escala -- */
  var ro = null;
  function drawAll() {
    var frames = [].slice.call(document.querySelectorAll('.cvframe[data-v]'));
    if (ro) ro.disconnect();
    var fits = frames.map(function (frame) {
      var v = frame.dataset.v, box = frame.querySelector('.cvscale');
      var pessoal = R.pessoal;
      if (v === 'foto-ia' && R.fotoPro && R.fotoPro.url) pessoal = Object.assign({}, R.pessoal, { foto: R.fotoPro.url });
      box.innerHTML = VC_CV.render({ pessoal: pessoal, curriculo: R.analise.curriculo }, v);
      var cv = box.firstElementChild;
      [].forEach.call(box.querySelectorAll('img'), function (im) { im.draggable = false; im.addEventListener('load', fit); });
      function fit() {
        var s = frame.clientWidth / 794;
        box.style.transform = 'scale(' + s + ')';
        frame.style.height = Math.ceil(cv.offsetHeight * s) + 'px';
      }
      fit();
      return { frame: frame, fit: fit };
    });
    var all = function () { fits.forEach(function (f) { f.fit(); }); };
    // Ajusta no próximo quadro: mudar o tamanho dentro do próprio aviso do ResizeObserver gera o erro
    // "ResizeObserver loop completed with undelivered notifications" (aparecia no Clarity).
    var raf = 0;
    if ('ResizeObserver' in window) { ro = new ResizeObserver(function () { cancelAnimationFrame(raf); raf = requestAnimationFrame(all); }); fits.forEach(function (f) { ro.observe(f.frame); }); }
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(all);
  }

  /* Foto profissional em andamento: confere a cada 4 s (por até 4 min) e troca só a
     seção dos currículos, sem mexer no Pix ou em formulários abertos. */
  var fotoTimer = null, fotoStart = 0;
  function watchFoto() {
    if (fotoTimer || !R.fotoPro || R.fotoPro.status === 'pronta') return;
    fotoStart = fotoStart || Date.now();
    var tick = function () {
      fotoTimer = null;
      if (Date.now() - fotoStart > 4 * 60e3) return;
      if (document.hidden) { fotoTimer = setTimeout(tick, 4000); return; }
      fetch('/api/resultado/' + encodeURIComponent(id), { cache: 'no-store' }).then(function (r) { return r.json(); })
        .then(function (j) {
          var antes = R.fotoPro ? R.fotoPro.status : null, agora = j.fotoPro ? j.fotoPro.status : null;
          if (antes === agora) { fotoTimer = setTimeout(tick, 4000); return; }
          R.fotoPro = j.fotoPro;
          if (R.pago) { render(); return; }
          var sec = document.getElementById('cvsec');
          if (sec) { sec.outerHTML = cvSection(false); drawAll(); }
          if (!R.fotoPro) { var li = document.getElementById('bonusFoto'); if (li) li.remove(); }
        }).catch(function () { fotoTimer = setTimeout(tick, 8000); });
    };
    fotoTimer = setTimeout(tick, 4000);
  }

  function observeBars() {
    var items = document.querySelectorAll('.cmp');
    if (reduce || !('IntersectionObserver' in window)) { [].forEach.call(items, function (x) { x.classList.add('is-in'); }); return; }
    var io = new IntersectionObserver(function (es) { es.forEach(function (e) { if (e.isIntersecting) { e.target.classList.add('is-in'); io.unobserve(e.target); } }); }, { threshold: 0.15 });
    [].forEach.call(items, function (x) { io.observe(x); });
  }

  /* ------------------------------------------------------ interação -- */
  app.addEventListener('click', function (ev) {
    if (ev.target.id === 'pay') { evento('clicou_pagar'); pay(ev.target); }
    if (ev.target.id === 'upBuy') buyUpsell();
    if (ev.target.id === 'copyPix') copyPix(ev.target);
  });
  app.addEventListener('input', function (ev) {
    if (ev.target.id !== 'cpf' && ev.target.id !== 'upCpf') return;
    var d = ev.target.value.replace(/\D/g, '').slice(0, 11), o = d;
    if (d.length > 9) o = d.slice(0, 3) + '.' + d.slice(3, 6) + '.' + d.slice(6, 9) + '-' + d.slice(9);
    else if (d.length > 6) o = d.slice(0, 3) + '.' + d.slice(3, 6) + '.' + d.slice(6);
    else if (d.length > 3) o = d.slice(0, 3) + '.' + d.slice(3);
    ev.target.value = o;
  });
  app.addEventListener('submit', function (ev) {
    if (ev.target.id === 'cpfForm') { ev.preventDefault(); requestPix(ev.target); return; }
    if (ev.target.id === 'upCpfForm') {
      ev.preventDefault();
      if (!validCpf(ev.target.cpf.value)) { upMsg('Confira o CPF. Algum número está errado.', true); return; }
      buyUpsell(ev.target.cpf.value); return;
    }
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
        if (j.pix) { // AbacatePay: o Pix sai direto, sem pedir CPF
          R.pix = j.pix;
          document.getElementById('payArea').innerHTML = pixPanel(j.pix);
          startPolling(); evento('pix_gerado');
          var c = document.getElementById('copyPix'); if (c) c.focus({ preventScroll: true });
          return;
        }
        payMsg(j.mensagem || j.erro || 'Não foi possível abrir o pagamento.', true);
        btn.disabled = false; btn.textContent = 'Quero liberar por ' + money(R.preco.por);
      })
      .catch(function () { payMsg('Sem conexão. Tente de novo.', true); btn.disabled = false; btn.textContent = 'Quero liberar por ' + money(R.preco.por); });
  }

  /* ------------------------------------------------------------ Pix -- */
  function showCpfForm() {
    var area = document.getElementById('payArea');
    area.innerHTML = '<form class="cpf-form" id="cpfForm" novalidate>' +
      '<div class="vc-field"><label for="cpf">CPF de quem vai pagar</label>' +
      '<input class="vc-input" id="cpf" data-clarity-mask="true" name="cpf" inputmode="numeric" autocomplete="off" placeholder="000.000.000-00" maxlength="14" enterkeyhint="go" required>' +
      '<p class="vc-hint">Exigido pelo banco para o Pix.</p></div>' +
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
        startPolling(); evento('pix_gerado');
        var c = document.getElementById('copyPix'); if (c) c.focus({ preventScroll: true });
      })
      .catch(function (e) { payMsg(e.message, true); btn.disabled = false; btn.textContent = 'Gerar Pix de ' + money(R.preco.por); });
  }

  function pixPanel(px) {
    return '<div class="pix" data-clarity-mask="true">' +
      '<div class="pix__head"><span class="pix__dot" aria-hidden="true"></span><strong>Aguardando o pagamento de ' + money(+px.valor || R.preco.por) + '</strong></div>' +
      (px.recebedor ? '<p class="pix__quem"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2.5 4 5.6v6.1c0 4.9 3.4 8.6 8 9.8 4.6-1.2 8-4.9 8-9.8V5.6L12 2.5Z" fill="currentColor"/><path d="M8.4 12.2l2.5 2.5 4.8-5" fill="none" stroke="#fff" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>' +
        '<span>No app do banco, o Pix aparece no nome de <b>' + esc(px.recebedor.nome) + '</b>' + (px.recebedor.cidade ? ' (' + esc(px.recebedor.cidade) + ')' : '') +
        ', responsável pela Vaga Certa. Pode pagar tranquilo: o valor é de ' + money(+px.valor || R.preco.por) + ' e o seu currículo libera aqui na hora.</span></p>' : '') +
      '<div class="pix__body">' +
        (px.qr ? '<img class="pix__qr" src="' + esc(px.qr) + '" width="220" height="220" alt="QR Code do Pix">' : '') +
        '<ol class="pix__steps"><li>Copie o código' + (px.qr ? ' ou leia o QR Code' : '') + '.</li>' +
        '<li>No app do banco: <b>Pix copia e cola</b>.</li><li>Pagou? Libera sozinho aqui.</li></ol>' +
      '</div>' +
      '<label class="sr-only" for="pixCode">Código Pix copia e cola</label>' +
      '<textarea class="pix__code" id="pixCode" readonly rows="3">' + esc(px.copiaECola) + '</textarea>' +
      '<button class="vc-btn vc-btn--lg vc-btn--block" id="copyPix" type="button">Copiar código Pix</button>' +
      (px.expira ? '<p class="vc-note">Válido até ' + esc(fmtDate(px.expira)) + '.</p>' : '') +
      (R.suporte ? '<p class="vc-note">Pagou e não liberou em alguns minutos? Chame o suporte no WhatsApp: <a href="' + suporteUrl() + '" target="_blank" rel="noopener">' + R.suporte.rotulo + '</a>.</p>' : '') +
    '</div>';
  }
  function fmtDate(s) {
    // Data com fuso (ex.: 2026-11-10T19:38:28.573Z, da AbacatePay): mostra no horário de Brasília.
    if (/T\d{2}:\d{2}.*(Z|[+-]\d{2}:?\d{2})$/.test(String(s))) {
      var d = new Date(s);
      if (!isNaN(d)) {
        var f = new Intl.DateTimeFormat('pt-BR', { timeZone: 'America/Sao_Paulo', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }).format(d);
        return f.replace(', ', ' às ').replace(/^(\d{2}\/\d{2}\/\d{4}) (\d)/, '$1 às $2');
      }
    }
    var m = String(s).match(/^(\d{4})-(\d{2})-(\d{2})(?:[ T](\d{2}):(\d{2}))?/);
    return m ? m[3] + '/' + m[2] + '/' + m[1] + (m[4] ? ' às ' + m[4] + ':' + m[5] : '') : s;
  }
  function copyPix(btn) {
    var ta = document.getElementById('pixCode');
    var done = function () { evento('pix_copiado'); btn.textContent = 'Código copiado'; payMsg('Agora cole no app do seu banco, em Pix copia e cola.'); setTimeout(function () { btn.textContent = 'Copiar código Pix'; }, 2500); };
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
            stopPolling(); evento('pagou'); if (window.VCSaida) VCSaida.comprou(); try { if (window.clarity) window.clarity('set', 'pagou', 'sim'); } catch (_) { /* sem Clarity */ }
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
  function veil(on) { if (!R || R.pago) return; [].forEach.call(document.querySelectorAll('.cvframe'), function (f) { f.classList.toggle('is-veiled', on); }); }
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
      .then(function (j) {
        R = j; render();
        // Aviso de saída só para quem ainda não pagou; quem já pagou nunca mais vê.
        if (window.VCSaida) { if (R.pago) VCSaida.comprou(); else VCSaida.iniciar({ pagina: 'resultado', oferta: R.preco, pagamento: R.pagamento, fotoIA: !!R.fotoPro }); }
      });
  }
  load().catch(function (e) {
    app.setAttribute('aria-busy', 'false');
    app.innerHTML = '<section class="rintro"><h1>Não encontramos esse resultado</h1><p class="rlead">' + esc(e.message) + '</p><p><a class="vc-btn" href="/quiz">Fazer o quiz</a></p></section>';
  });
})();
