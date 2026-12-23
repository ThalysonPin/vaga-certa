/* Análise, oferta e entrega dos arquivos após a confirmação do pagamento. */
(function () {
  'use strict';
  var id = location.pathname.split('/').pop();
  /* Eventos do funil no Clarity (aparecem em "Smart events" e servem de filtro). Cada um conta 1 vez por página. */
  var vistos = {};
  // Métricas anônimas do funil (consent.js): só o nome da etapa, uma vez por sessão.
  function metrica(n) { if (window.vcMetrica) window.vcMetrica(n); else (window.vcMq = window.vcMq || []).push(n); }
  var FUNIL = { pix_auto: 1, pix_codigo: 1, pix_copiado: 1, pix_falha_copia: 1, up_pix_copiado: 1, up_pix_falha_copia: 1, resultado_visto: 1, oferta_vista: 1, clicou_pagar: 1, upsell_visto: 1 };
  function evento(n) { if (vistos[n]) return; vistos[n] = 1; if (FUNIL[n]) metrica(n); try { if (window.clarity) window.clarity('event', n); } catch (_) { /* sem Clarity */ } }
  /* Eventos de anúncio (consent.js). R.mt não vem para menor de 18 anos nem com a integração desligada. */
  function anuncio(ev, o) { if (!R || !R.mt) return; if (window.vcMeta) window.vcMeta(ev, o); else (window.vcMtq = window.vcMtq || []).push([ev, o]); }
  function valorBRL(v) { return { value: v, currency: 'BRL' }; }
  function anuncioCompra(antes) {
    if (!antes || !R.mt) return;
    if (!antes.pago && R.mt.compra) anuncio('Purchase', { id: 'compra.' + R.mt.h, dados: valorBRL(R.mt.compra) });
    if (!(antes.upsell && antes.upsell.pago) && R.mt.extra) anuncio('Purchase', { id: 'extra.' + R.mt.h, dados: valorBRL(R.mt.extra) });
  }
  function anuncioVisita() {
    var novo = false;
    anuncio('PageView', { ped: id });
    try { novo = sessionStorage.getItem('vc_lead') === id; if (novo) sessionStorage.removeItem('vc_lead'); } catch (_) { /* sem armazenamento */ }
    if (novo) anuncio('Lead', { id: 'lead.' + (R.mt && R.mt.h), ped: id });
    if (!R.pago) anuncio('ViewContent', { ped: id, dados: valorBRL(R.preco.por) });
  }
  var app = document.getElementById('app');
  var reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  function esc(value) {
    return String(value == null ? '' : value).replace(/[&<>"']/g, function (ch) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch];
    });
  }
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

  function firstSentence(t, max) {
    var s = String(t || '').trim(), m = s.match(/^.*?[.!?](\s|$)/);
    s = m ? m[0].trim() : s;
    return s.length > (max || 140) ? s.slice(0, (max || 140) - 1).replace(/\s+\S*$/, '') + '…' : s;
  }

  function render() {
    var a = R.analise, p = R.pessoal, paid = R.pago;
    document.body.classList.toggle('is-paid', paid);
    var nome = firstName(p.nome);
    var html = '';

    var target = a.titulo_perfil || (a.compatibilidade || []).map(function (v) { return v.vaga; }).join(', ') || 'Seu currículo';
    html += '<header class="rintro"><p class="rintro__hi">' +
      (nome ? '<span data-clarity-mask="true">' + esc(nome) + '</span>, seu' : 'Seu') + ' currículo está pronto</p>' +
      '<h1>' + esc(target) + '</h1></header>';
    if (paid) {
      html += unlockedBlock() + scoreBlock(a) + '<div class="report">' + perfilBlock(a) + fortesBlock(a);
    } else {
      // Primeiro o valor (nota, perfil e vagas, provas, o que recebe, garantia); preço e Pix só no fim.
      html += '<div class="decision">' + scoreBlock(a) + '<div class="lado"><div class="perfil">' + perfilBlock(a) + '</div></div></div>' + fortesBlock(a) + socialProof() +
        '<div class="valor' + (R.depoimento ? '' : ' valor--sem') + '">' + depoimentoBlock() + entregaBlock() + garantiaBlock() + '</div>' + offerBlock() +
        '<div class="buybar" hidden><a href="#liberar" class="vc-btn" id="mobileBuy">Ver oferta</a></div><div class="report">';
    }
    html += '<details class="goals"' + (paid ? ' open' : '') + '><summary>Planejar minhas candidaturas</summary>' +
      planBlock(R.plano, paid) + '</details></div>';
    html += '<footer class="rfoot"><a class="vc-mark" href="/"><img src="/img/logo.svg" alt="" width="24" height="24"><span>Vaga <b>Certa</b></span></a>' +
      '<p><a href="https://www.instagram.com/vagas.de.emprego.dourados/" target="_blank" rel="noopener">@vagas.de.emprego.dourados</a> · <a href="/privacidade">Política de privacidade</a> · <a href="/reembolso">Garantia e reembolso</a> · <a href="/privacidade#cookies">Cookies</a></p></footer>';

    app.innerHTML = html;
    updatePlan(false);
    if (!paid) equilibrar();
    if (location.hash === '#liberar' || location.hash === '#payArea') {
      var anchor = document.getElementById(location.hash.slice(1)) || document.getElementById('liberar');
      if (anchor) anchor.scrollIntoView({ block: 'start' });
    }
    app.setAttribute('aria-busy', 'false');
    observeBars();
    watchFoto();
    if (!paid && R.pix) startPolling(); else stopPolling();
    if (paid && R.upsell && !R.upsell.pago && R.upsell.pix) startUpPolling();
    evento(paid ? 'resultado_pago_visto' : 'resultado_visto');
    if (paid && document.getElementById('upsell')) evento('upsell_visto');
    updateBuyBar();
    if (!paid) observarOferta();
  }
  /* No computador, a nota e o perfil ficam lado a lado e a altura muda com o número de vagas. Os pontos fortes
     sobem para a coluna do perfil quando isso deixa as duas colunas mais parecidas. A ordem não muda. */
  function equilibrar() {
    var lado = app.querySelector('.lado'), nota = app.querySelector('.score'), fortes = app.querySelector('.fortes');
    if (!fortes || !matchMedia('(min-width: 941px)').matches) return;
    function sobra() { return Math.abs(nota.offsetHeight - lado.offsetHeight); }
    var antes = sobra(), fora = lado.parentNode;
    lado.appendChild(fortes);
    if (sobra() >= antes) fora.parentNode.insertBefore(fortes, fora.nextSibling);
  }
  function perfilBlock(a) {
    var html = '';
    if (a.resumo_ia) html += '<section class="rsec"><h2 class="rh2">Seu perfil profissional</h2><p class="rlead">' + esc(firstSentence(a.resumo_ia, 320)) + '</p></section>';
    if ((a.compatibilidade || []).length) {
      html += '<section class="rsec" aria-labelledby="h-c"><h2 class="rh2" id="h-c">Seu perfil e as vagas escolhidas</h2>' +
        '<ul class="compat">' + a.compatibilidade.map(function (c) {
          var tip = c.dica || c.motivo;
          return '<li class="cmp" style="--v:' + (c.percentual / 100) + '"><h3>' + esc(c.vaga) + '</h3><span class="cmp__pct">' + c.percentual + '%</span>' +
            '<span class="cmp__bar" role="img" aria-label="' + c.percentual + ' por cento"><i></i></span>' +
            (tip ? '<details class="cmp__more"><summary>Dica para a candidatura</summary><p>' + esc(firstSentence(tip, 200)) + '</p></details>' : '') + '</li>';
        }).join('') + '</ul><p class="compat-note">Estimativa da Vaga Certa. Não é garantia de contratação.</p></section>';
    }
    return html;
  }
  function fortesBlock(a) {
    var quals = a.qualidades || [];
    return !quals.length ? '' : '<section class="rsec fortes" aria-labelledby="h-q"><h2 class="rh2" id="h-q">Seus pontos fortes</h2>' +
      '<ul class="qchips">' + quals.map(function (q, i) {
        return '<li><details' + (i === 0 ? ' open' : '') + '><summary>' + esc(q.nome) + '</summary><p>' + esc(firstSentence(q.descricao, 200)) + '</p></details></li>';
      }).join('') + '</ul></section>';
  }
  // "oferta_vista": a pessoa rolou até a oferta (ou chegou nela pelo botão do topo).
  function observarOferta() {
    var o = document.querySelector('#liberar .offer__price');
    if (!o || vistos.oferta_vista || !('IntersectionObserver' in window)) return;
    var io = new IntersectionObserver(function (es) { if (es.some(function (e) { return e.isIntersecting; })) { evento('oferta_vista'); io.disconnect(); } }, { threshold: 0.25 });
    io.observe(o);
  }
  var barCta = document.getElementById('barCta');
  if (barCta) barCta.addEventListener('click', function () { evento('clicou_liberar_topo'); });

  function socialProof() {
    var proof = R.prova || {};
    var items = [];
    if (proof.total > 0) items.push('<li><b>' + Number(proof.total).toLocaleString('pt-BR') + '</b><span>' + (proof.total === 1 ? 'análise gerada' : 'análises geradas') + ' pela Vaga Certa</span></li>');
    if (proof.texto && proof.numero) items.push('<li><b>' + esc(proof.numero) + '</b><span>' + esc(proof.texto) + '</span></li>');
    return items.length ? '<ul class="rproof" aria-label="Resultados da Vaga Certa">' + items.join('') + '</ul>' : '';
  }

  /* O atalho para a oferta (barra fixa no celular, botão do topo no computador) só existe depois que a pessoa
     viu o botão do Pix ou gerou o Pix, e some enquanto o pagamento está na tela. */
  var offerObserver, viuBotao = false;
  function updateBuyBar() {
    var link = document.getElementById('mobileBuy');
    if (offerObserver) offerObserver.disconnect();
    if (!link) { barCta.hidden = true; return; }
    var label = R.pix ? 'Ver Pix de ' + money(+R.pix.valor || R.preco.por) : 'Ver oferta por ' + money(R.preco.por);
    link.textContent = barCta.textContent = label;
    link.href = barCta.href = R.pix ? '#payArea' : '#liberar';
    function mostrar(sim) { link.parentNode.hidden = barCta.hidden = !sim; }
    mostrar(!!R.pix);
    if (!('IntersectionObserver' in window)) return;
    offerObserver = new IntersectionObserver(function (entries) {
      var e = entries[entries.length - 1];
      if (e.isIntersecting) viuBotao = true;
      mostrar(!e.isIntersecting && (viuBotao || !!R.pix));
    });
    offerObserver.observe(document.getElementById('payArea'));
  }

  // As metas são opcionais e ficam apenas neste navegador.
  function planBlock(pl, paid) {
    var weeks = pl ? pl.semanas : 13, interviews = pl ? pl.entrevistas : 3;
    var prefs = {};
    try { prefs = JSON.parse(localStorage.getItem('vc_plan_' + id)) || {}; } catch (_) {}
    function options(list, selected) {
      return list.map(function (value) { return '<option' + (value === selected ? ' selected' : '') + '>' + value + '</option>'; }).join('');
    }
    return '<section class="plan" aria-labelledby="h-pl"><h2 class="rh2" id="h-pl">Seu plano de candidaturas</h2>' +
      '<p class="plan__k">Ajuste suas metas quando quiser. Elas ficam neste navegador e não entram no currículo.</p>' +
      '<div class="plan__fields" data-clarity-mask="true">' +
      '<label>Prazo em semanas<select name="weeks">' + options([4, 13, 26], prefs.weeks || weeks) + '</select></label>' +
      '<label>Entrevistas por semana<select name="interviews">' + options([1,2,3,4,5,6,7], prefs.interviews || interviews) + '</select></label>' +
      '<label>Objetivo<select name="goal">' + options(['Conseguir mais entrevistas', 'Conseguir emprego logo', 'Ganhar mais', 'Mudar de área'], prefs.goal) + '</select></label>' +
      '<label>Salário mínimo desejado (R$)<input type="number" name="salary" min="0" max="999999" inputmode="numeric" placeholder="Opcional" value="' + esc(prefs.salary || '') + '"></label></div>' +
      '<ol class="plan__steps"><li class="is-done"><b>Currículo preparado</b><span>' + (paid ? 'Baixe seus arquivos e comece a se candidatar.' : 'Confira sua análise e escolha as vagas para se candidatar.') + '</span></li>' +
      '<li class="is-next"><b id="planTarget"></b><span id="planAdvice"></span></li></ol></section>';
  }
  function updatePlan(save) {
    var fields = app.querySelector('.plan__fields');
    if (!fields) return;
    function value(key) { return fields.querySelector('[name="' + key + '"]').value; }
    var prefs = { weeks: +value('weeks'), interviews: +value('interviews'), goal: value('goal'), salary: value('salary') };
    var end = new Date((Date.parse(R.criadoEm) || Date.now()) + prefs.weeks * 7 * 86400000);
    var count = prefs.interviews <= 2 ? '4 a 6' : prefs.interviews <= 4 ? '6 a 8' : '10 a 12';
    document.getElementById('planTarget').textContent = 'Meta até ' + end.toLocaleDateString('pt-BR') + ' · ' + prefs.goal;
    document.getElementById('planAdvice').textContent = 'Experimente enviar ' + count + ' candidaturas por semana' +
      (prefs.salary > 0 ? ' para vagas a partir de ' + money(+prefs.salary) : '') + '. Revise as respostas toda sexta-feira.';
    if (save) try { localStorage.setItem('vc_plan_' + id, JSON.stringify(prefs)); } catch (_) {}
  }
  app.addEventListener('change', function (ev) { if (ev.target.closest('.plan__fields')) updatePlan(true); });

  // Só há uma nota anterior quando a pessoa enviou um currículo.
  var criterios = [
    ['estrutura', 'Organização', 'Seções bem definidas ajudam quem recruta a localizar sua formação e suas habilidades.'],
    ['conteudo', 'Conteúdo', 'Detalhes sobre atividades e habilidades mostram o que você sabe fazer no dia a dia.'],
    ['keywords', 'Palavras-chave', 'Termos da vaga ajudam os sistemas de seleção a relacionar seu currículo ao cargo.'],
    ['clareza', 'Clareza', 'Frases diretas facilitam a leitura das suas qualificações em uma primeira triagem.']
  ];
  function nota(valor) {
    return Number.isFinite(valor) && valor >= 0 && valor <= 100;
  }
  function scoreBlock(a) {
    var sc = a.pontuacao || {}, d = sc.depois || {}, an = sc.antes || {};
    var compara = nota(an.total), delta = d.total - an.total;
    if (!nota(d.total)) return '<section class="score"><h2 class="rh2">Seu perfil profissional</h2><p>Preparamos dois modelos para a sua candidatura, com o cargo e as habilidades em destaque.</p></section>';
    var rows = criterios.filter(function (c) { return d.criterios && nota(d.criterios[c[0]]); }).map(function (c) {
      var pre = compara && an.criterios ? an.criterios[c[0]] : null;
      var pos = d.criterios[c[0]];
      return { titulo:c[1], beneficio:c[2], pre: pre, pos: pos, peso: compara ? (nota(pre) ? pos - pre : 0) : pos };
    });
    var melhor = rows.slice().sort(function (x,y) { return y.peso - x.peso; })[0];
    var ganho = compara && delta > 0;
    var destaque = melhor && melhor.peso > 0 && (compara || melhor.pos >= 70);
    var caption = destaque ? (compara ? 'Maior avanço' : 'Ponto forte') + ' · ' + melhor.titulo : 'Seu currículo em dois formatos';
    var beneficio = destaque ? melhor.beneficio : 'Use o modelo simples em portais de emprego e o personalizado para enviar diretamente a quem está contratando.';
    var probs = compara ? a.problemas || [] : [];
    return '<section class="score" aria-labelledby="h-s"><div class="score__band">' +
      '<h2 id="h-s">Pontuação do currículo</h2><div class="score__numbers">' +
      (compara ? '<div><span>Antes</span><strong>' + an.total + '</strong></div>' +
        '<svg class="score__arrow" aria-hidden="true" viewBox="0 0 36 24" fill="none"><path d="M2 12h30m-10-9 10 9-10 9" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/></svg>' : '') +
      '<div><span>' + (compara ? 'Depois' : 'Nota do seu novo currículo') + '</span><strong>' + d.total + '<small>/100</small></strong></div>' +
      (ganho ? '<b class="gain">+' + delta + (delta === 1 ? ' ponto' : ' pontos') + '</b>' : '') +
      '</div></div><div class="score__body"><h3>' + esc(caption) + '</h3><p>' + esc(beneficio) + '</p>' +
      '<ul class="measures">' + rows.map(function (row) {
        return '<li><span>' + row.titulo + '</span><b>' +
          (nota(row.pre) ? '<span class="old">' + row.pre + '% → </span>' : '') + row.pos + '%</b>' +
          '<i aria-hidden="true" style="--after:' + row.pos + '%">' +
          (nota(row.pre) ? '<em style="left:' + row.pre + '%"></em>' : '') + '</i></li>';
      }).join('') + '</ul>' +
      '<p class="measureNote">Avaliação da Vaga Certa. A nota mede o currículo e não prevê a contratação.</p>' +
      (probs.length ? '<details class="issues"><summary>O que identificamos no original</summary><ul>' +
        probs.map(function (t) { return '<li>' + esc(t) + '</li>'; }).join('') + '</ul></details>' : '') +
      '</div></section>';
  }

  function precoAtual() {
    var valor = R.pix && Number(R.pix.valor);
    return valor > 0 && valor !== R.preco.por ? { por: valor, promo: false } : R.preco;
  }

  // O que diferencia a Vaga Certa. O suporte só aparece se houver WhatsApp configurado no painel.
  function perksBlock() {
    var item = function (icone, titulo, texto) {
      return '<li><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + icone + '</svg><p><b>' + titulo + '</b>' + texto + '</p></li>';
    };
    return '<ul class="perks">' +
      item('<path d="M12 12c-2-2.7-3.6-4-5.5-4a4 4 0 0 0 0 8c1.9 0 3.5-1.3 5.5-4s3.6-4 5.5-4a4 4 0 0 1 0 8c-1.9 0-3.5-1.3-5.5-4Z"/>', 'Acesso vitalício', 'Pague uma vez e baixe seus arquivos de novo sempre que precisar.') +
      (R.suporte ? item('<path d="M20.5 11.7a8.3 8.3 0 0 1-12.2 7.3L3.5 20.5l1.5-4.7a8.3 8.3 0 1 1 15.5-4.1Z"/><path d="M8.8 10.3h6.4M8.8 13.6h4"/>', 'Suporte 100% humanizado', 'Uma pessoa de verdade responde você no WhatsApp.') : '') + '</ul>';
  }
  // Print real enviado pelo painel. Sem print, nada aparece.
  function depoimentoBlock() {
    var d = R.depoimento;
    if (!d) return '';
    return '<figure class="depo"><figcaption>Quem usou conta</figcaption><img src="' + esc(d.url) + '" alt="' + esc('Conversa no WhatsApp' + (d.texto ? ': ' + d.texto : ' com o depoimento de um cliente')) + '"' +
      (d.largura && d.altura ? ' width="' + d.largura + '" height="' + d.altura + '"' : '') + ' loading="lazy" decoding="async"></figure>';
  }

  function entregaBlock() {
    return '<section class="entrega" aria-labelledby="h-e"><h2 class="rh2" id="h-e">Tudo para enviar sua candidatura</h2>' +
      '<ul class="ticks"><li><b>2 currículos em PDF</b><small>Um simples para sites de emprego e um personalizado' +
        (R.pessoal.foto ? ' com foto' : '') + ' para enviar por WhatsApp ou e-mail.</small></li>' +
      '<li><b>Carta de apresentação</b><small>Apresente seu perfil para a vaga sem escrever a carta do zero.</small></li>' +
      (R.fotoPro ? '<li id="bonusFoto"><b>Modelo extra com foto profissional</b><small>Sua foto com fundo e roupa de estúdio, gerada por IA.</small></li>' : '') +
      '</ul><details class="extras"><summary>Bônus de LinkedIn e grupo de vagas</summary>' +
      '<p><b>Análise do LinkedIn</b> pelo WhatsApp em até 48 horas após o envio do perfil.</p>' +
      '<p><b>Grupo de vagas no WhatsApp.</b> Você entra na lista para receber o convite quando o grupo abrir, em 2027.</p></details>' + perksBlock() + '</section>';
  }
  function garantiaBlock() {
    return '<div class="guarantee"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2.5 4 5.6v6.1c0 4.9 3.4 8.6 8 9.8 4.6-1.2 8-4.9 8-9.8V5.6L12 2.5Z" fill="currentColor"/><path d="M8.4 12.2l2.5 2.5 4.8-5" stroke="#fff" stroke-width="2" fill="none" stroke-linecap="round" stroke-linejoin="round"/></svg>' +
      '<p><b>Garantia de 100% do seu dinheiro de volta</b>Se você se candidatar com os nossos currículos e análises e não passar em nenhuma oportunidade, reembolsamos 100% do valor. <a href="/reembolso" target="_blank" rel="noopener">Veja as condições</a>.</p></div>';
  }
  function dataBR(d) { return d.split('-').reverse().join('/'); }
  // Faixa da promoção com nome (ex.: Natal), no topo da oferta. Sem nome, não aparece.
  function promoBlock(pr) {
    if (!pr.promo || !pr.nome) return '';
    var natal = /natal/i.test(pr.nome);
    var prazo = !pr.fim ? '' : pr.garantido ? 'Preço garantido até ' + dataBR(pr.fim) : pr.fim === pr.hoje ? 'Só até hoje, às 23h59' : 'Até ' + dataBR(pr.fim);
    return '<div class="promo' + (natal ? ' promo--natal' : '') + '"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
      (natal ? '<path d="M12 5.2 8 10h2l-3.4 4h2.2L5 18.5h14L15.2 14h2.2L14 10h2l-4-4.8Z"/><path d="M12 18.5V22"/><path d="m12 1.4.7 1.4 1.5.2-1.1 1 .3 1.6-1.4-.8-1.4.8.3-1.6-1.1-1 1.5-.2Z" fill="currentColor" stroke="none"/>' :
        '<path d="M20 12v8H4v-8M3 8h18v4H3zM12 8v12"/><path d="M12 8S10.5 3.5 8 4.5 9 8 12 8Zm0 0s1.5-4.5 4-3.5S15 8 12 8Z"/>') + '</svg>' +
      '<div><p class="offer__promo">' + esc(pr.nome) + '</p>' +
      (pr.desconto ? '<p class="promo__off">' + pr.desconto + '% de desconto no seu currículo completo</p>' : '') +
      (prazo ? '<p class="promo__fim">' + prazo + '</p>' : '') + '</div></div>';
  }
  // Pergunta acima do preço: na virada do ano fala do ano novo; fora dela, não fica com data vencida.
  function pergunta(hoje) {
    var ano = +hoje.slice(0, 4), mes = +hoje.slice(5, 7);
    return mes > 10 || mes === 1 ? 'Vamos começar ' + (mes === 1 ? ano : ano + 1) + ' de um jeito diferente?' : 'Vamos dar o próximo passo na sua carreira?';
  }

  function offerBlock() {
    var pr = precoAtual(), promo = promoBlock(pr);
    // Sem o nome da promoção, o prazo (se houver) fica junto do preço.
    var validade = !promo && pr.promo && pr.fim ? (pr.fim === pr.hoje ? 'Desconto até hoje às 23h59' :
      'Desconto até ' + pr.fim.slice(8,10) + '/' + pr.fim.slice(5,7)) : '';
    return '<section class="offer" id="liberar" aria-labelledby="h-o">' + promo +
      '<div class="checkout"><h2 class="rh2" id="h-o">' + pergunta(R.preco.hoje) + '</h2>' +
      '<p class="offer__sub">Seus 2 currículos e a carta de apresentação estão prontos. Libere para baixar.</p>' +
      '<p class="offer__price">' +
        (pr.promo ? '<del class="vc-price-old">' + money(pr.de) + '</del>' : '') +
        '<strong>' + money(pr.por) + '</strong>' +
        (pr.promo && pr.desconto ? '<span class="offer__off">−' + pr.desconto + '%</span>' : '') + '</p>' +
      '<p class="vc-note">Pagamento único via Pix · Sem assinatura · Acesso vitalício</p>' +
      (validade ? '<p class="validity">' + esc(validade) + '</p>' : '') +
      '<div id="payArea">' + (R.pix ? pixPanel(R.pix) : '<button class="vc-btn vc-btn--lg" id="pay" type="button">Gerar Pix de ' + money(pr.por) + '</button>') + '</div>' +
      '<p class="pay-msg" id="payMsg" role="status" aria-live="polite"></p>' +
      '<p class="vc-note">Baixe os PDFs aqui após a confirmação do Pix.</p></div></section>';
  }

  function fotoDownload() {
    if (!R.fotoPro) return '';
    return R.fotoPro.status === 'pronta' ? pdfLink('/curriculo/' + R.id + '/foto-ia.pdf', 'vc-btn', 'Currículo com foto profissional') :
      '<span id="fotoPaga" role="status">Estamos preparando seu PDF com foto profissional. Os outros arquivos já estão disponíveis.</span>';
  }

  /* Guardar o link: quem paga e fecha a página precisa dele para voltar. O número do WhatsApp não vem
     para a página: o servidor monta o endereço em /resultado/:id/whatsapp. */
  function formEmail(botao) {
    return '<form data-email novalidate><label class="sr-only" for="keepEmail">Seu e-mail</label>' +
      '<input class="vc-input" id="keepEmail" data-clarity-mask="true" type="email" name="email" autocomplete="email" autocapitalize="none" spellcheck="false" maxlength="120" placeholder="seu.nome@gmail.com">' +
      '<button class="vc-btn vc-btn--sm" type="submit">' + botao + '</button></form>' +
      '<p class="keep__dica">Usamos esse e-mail só para enviar o link do seu currículo.</p>';
  }
  function outroEmail(botao) { return '<details><summary>Usar outro e-mail</summary>' + formEmail(botao) + '</details>'; }
  function keepBlock(aviso, ruim) {
    var e = R.envio || {}, para = e.email ? '<b data-clarity-mask="true">' + esc(e.email) + '</b>' : '';
    var html = '<div class="keep">';
    html += R.pago ? '<p><b>Seu acesso é vitalício.</b> Guarde o link para baixar de novo quando precisar.</p>' :
      '<p><b>Não perca seu currículo.</b> Assim que o pagamento for confirmado, ele aparece <b>nesta página</b>' +
        (e.ativo ? ' e o link chega no seu <b>e-mail</b>' + (para ? ' (' + para + '; olhe também o spam)' : '') : '') + '.</p>';
    if (e.ativo) {
      if (R.pago && e.enviado) html += '<p>Também enviamos o link para ' + para + '. Olhe também o spam.</p>' + outroEmail('Enviar o link');
      else if (R.pago && para) html += '<form data-email><button class="vc-btn vc-btn--sm" type="submit">Receber o link por e-mail</button></form>' + outroEmail('Enviar o link');
      else if (para) html += outroEmail('Salvar e-mail');
      else html += '<p>Escreva o seu e-mail para receber o link:</p>' + formEmail(R.pago ? 'Enviar o link' : 'Salvar e-mail');
    }
    html += '<p class="pay-msg keep__msg' + (ruim ? ' bad' : '') + '" role="status">' + esc(aviso || '') + '</p>' +
      (R.pago ? '' : '<p>Se quiser, guarde também o link desta página:</p>') +
      '<input class="keep__url" data-clarity-mask="true" readonly aria-label="Link do seu currículo" value="' + esc(location.origin + '/resultado/' + id) + '">';
    var copiar = '<button class="vc-btn vc-btn--ghost vc-btn--sm" type="button" data-copiar-link>Copiar link</button>';
    var zap = '<a class="vc-btn vc-btn--ghost vc-btn--sm" href="/resultado/' + encodeURIComponent(id) + '/whatsapp" target="_blank" rel="noopener">Mandar no meu WhatsApp</a>';
    // Enquanto o Pix espera, o WhatsApp vem primeiro: ele guarda o link sem apagar o código Pix copiado.
    html += '<div class="keep__acoes">' + (R.pago ? copiar + zap : zap + copiar) + '</div></div>';
    return html;
  }
  function copiarLink(btn) {
    var campo = btn.closest('.keep').querySelector('.keep__url');
    function fim(ok) {
      btn.textContent = ok ? 'Link copiado' : 'Toque e segure o link acima';
      if (!ok) return;
      setTimeout(function () { btn.textContent = 'Copiar link'; }, 2500);
      avisarPixTrocado(btn);
    }
    function manual() {
      var ok = false;
      try { campo.focus(); campo.select(); campo.setSelectionRange(0, campo.value.length); ok = document.execCommand('copy') === true; } catch (_) { /* cópia manual */ }
      fim(ok);
    }
    if (navigator.clipboard && window.isSecureContext) navigator.clipboard.writeText(campo.value).then(function () { fim(true); }, manual);
    else manual();
  }
  /* O celular guarda uma cópia por vez: copiar o link apaga o código Pix. A tela avisa e oferece copiar de novo. */
  function avisarPixTrocado(btn) {
    var status = document.getElementById('copyStatus');
    if (!status || !document.getElementById('pixCode')) return;
    statusCopia('Você copiou o link. Copie o código Pix de novo antes de pagar.', false);
    var msg = btn.closest('.keep').querySelector('.keep__msg');
    msg.className = 'pay-msg keep__msg';
    msg.innerHTML = 'Link copiado. Guarde o link e depois copie o código Pix de novo. ' +
      '<button class="vc-btn vc-btn--sm" type="button" data-copiar-pix>Copiar código Pix de novo</button>';
  }
  function salvarEmail(f) {
    var caixa = f.closest('.keep'), campo = f.elements.email, btn = f.querySelector('button'), msg = caixa.querySelector('.keep__msg');
    var valor = campo ? campo.value.trim() : '';
    function diz(t) { msg.textContent = t; msg.className = 'pay-msg keep__msg bad'; }
    if (campo && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(valor)) { diz('Confira o e-mail.'); campo.focus(); return; }
    btn.disabled = true;
    fetch('/api/resultado/' + id + '/email', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(valor ? { email: valor } : {}) })
      .then(function (r) { return r.json().then(function (j) { if (!r.ok) throw new Error(j.erro || 'Não foi possível salvar.'); return j; }); })
      .then(function (j) { R.envio = j.envio; caixa.outerHTML = keepBlock(R.pago ? 'Enviado. Chega em alguns minutos.' : 'E-mail salvo.'); })
      .catch(function (e) { diz(e.message); btn.disabled = false; });
  }

  function unlockedBlock() {
    var v = R.vip || {};
    var zap = R.pessoal && R.pessoal.whatsapp ? ' <span data-clarity-mask="true">' + esc(R.pessoal.whatsapp) + '</span>' : '';
    return '<section class="unlocked" id="liberar" aria-labelledby="h-u">' +
      '<p class="unlocked__ok"><svg width="20" height="20" viewBox="0 0 20 20" aria-hidden="true"><circle cx="10" cy="10" r="9" fill="currentColor"/><path d="M6 10.3l2.6 2.6L14 7.4" stroke="#fff" stroke-width="2" fill="none" stroke-linecap="round" stroke-linejoin="round"/></svg> Tudo liberado</p>' +
      '<h2 class="rh2" id="h-u">Baixe seus arquivos</h2>' +
      '<div class="downloads">' + pdfLink('/curriculo/' + R.id + '/simples.pdf', 'vc-btn', 'Currículo simples') +
      pdfLink('/curriculo/' + R.id + '/foto.pdf', 'vc-btn', R.pessoal.foto ? 'Currículo com foto' : 'Currículo personalizado') +
      fotoDownload() +
      pdfLink('/curriculo/' + R.id + '/carta.pdf', 'vc-btn vc-btn--ghost', 'Carta de apresentação') + '</div>' +
      '<p class="vc-note">' + saveHint() + '</p>' +
      keepBlock() +
      (R.suporte ? '<div class="support"><p><b>Precisa de ajuda?</b> Fale com o suporte da Vaga Certa no WhatsApp.</p>' +
        '<a class="vc-btn vc-btn--ghost" href="' + suporteUrl() + '" target="_blank" rel="noopener">WhatsApp ' + R.suporte.rotulo + '</a></div>' : '') +
      '<p class="li-alert"><b>Análise do LinkedIn:</b> chega no seu WhatsApp' + zap + ' em até 48 horas. Envie o link do seu perfil abaixo.</p>' +
      upsellBlock() +
      '<h2 class="rh2 rh2--sm">Seus bônus</h2>' +
      '<div class="vip">' +
        '<div class="vipcard"><h3>LinkedIn</h3><p>Cole o link do seu perfil.</p>' +
          (v.linkedin ? '<p class="vip-done">Recebido! A análise chega no seu WhatsApp em até 48 h.</p>' : '') +
          '<form data-vip="linkedin"><label class="sr-only" for="li">Link do LinkedIn</label><input class="vc-input" id="li" data-clarity-mask="true" name="linkedin" placeholder="linkedin.com/in/seu-nome" maxlength="400" autocomplete="off"><button class="vc-btn" type="submit">Enviar</button></form></div>' +
        '<div class="vipcard"><h3>Grupo secreto no WhatsApp</h3><p>Você está na lista. O convite chega no seu WhatsApp quando o grupo abrir, em 2027.</p></div>' +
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

  // A chegada do bônus não deve interromper o Pix nem apagar campos em edição.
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
          var slot = document.getElementById('fotoPaga');
          if (slot) slot.outerHTML = fotoDownload();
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
    if (ev.target.id === 'mobileBuy') evento('clicou_liberar_rodape');
    if (ev.target.id === 'pay') { if (!vistos.clicou_pagar) anuncio('InitiateCheckout', { ped: id, dados: valorBRL(R.preco.por) }); evento('clicou_pagar'); pay(ev.target); }
    if (ev.target.id === 'upBuy') buyUpsell();
    if (ev.target.id === 'copyPix' || ev.target.id === 'pixCode') copyPix(document.getElementById('copyPix'));
    if (ev.target.hasAttribute && ev.target.hasAttribute('data-copiar-link')) copiarLink(ev.target);
    if (ev.target.hasAttribute && ev.target.hasAttribute('data-copiar-pix')) copyPix(document.getElementById('copyPix'));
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
    if (ev.target.hasAttribute('data-email')) { ev.preventDefault(); salvarEmail(ev.target); return; }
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
    var copia = prepararCopia();
    fetch('/api/checkout/' + id, { method: 'POST' })
      .then(function (r) { return r.json(); })
      .then(function (j) {
        if (!j.pix) copia.desistir();
        if (j.pago) { return load().then(function () { document.getElementById('liberar').scrollIntoView({ block: 'start' }); }); }
        if (j.pix) { // AbacatePay: o Pix sai direto, sem pedir CPF
          mostrarPix(j.pix, copia);
          return;
        }
        payMsg(j.mensagem || j.erro || 'Não foi possível abrir o pagamento.', true);
        btn.disabled = false; btn.textContent = 'Gerar Pix de ' + money(R.preco.por);
      })
      .catch(function () { copia.desistir(); payMsg('Sem conexão. Tente de novo.', true); btn.disabled = false; btn.textContent = 'Gerar Pix de ' + money(R.preco.por); });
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
    var copia = prepararCopia();
    fetch('/api/checkout/' + id, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ cpf: cpf }) })
      .then(function (r) { return r.json().then(function (j) { if (!r.ok) throw new Error(j.erro || 'Não foi possível gerar o Pix.'); return j; }); })
      .then(function (j) {
        if (j.pago) { copia.desistir(); return load(); }
        mostrarPix(j.pix, copia);
      })
      .catch(function (e) { copia.desistir(); payMsg(e.message, true); btn.disabled = false; btn.textContent = 'Gerar Pix de ' + money(R.preco.por); });
  }

  function mostrarPix(px, copia) {
    R.pix = px;
    document.getElementById('payArea').innerHTML = pixPanel(px);
    startPolling(); updateBuyBar(); evento('pix_gerado');
    document.getElementById('copyPix').focus({ preventScroll: true });
    document.getElementById('payArea').scrollIntoView({ block: 'start' });
    copia.concluir(px.copiaECola).then(function (ok) {
      if (!ok) return;
      evento('pix_auto'); evento('pix_codigo');
      statusCopia('Código Pix já copiado. Abra o app do banco e cole em Pix Copia e Cola.', true);
    });
  }

  /* Copia o código assim que o Pix sai, sem outro toque. No iPhone a cópia só é aceita se começar no próprio
     toque: por isso ela começa aqui, com a promessa do código que ainda vai chegar. Se o aparelho não deixar,
     nada aparece e o botão "Copiar código Pix" continua valendo. */
  function prepararCopia() {
    var entregar, desistir, escrita = null;
    var codigo = new Promise(function (ok, nao) { entregar = ok; desistir = nao; });
    codigo.catch(function () { /* o Pix não saiu: nada a copiar */ });
    try {
      if (window.ClipboardItem && window.isSecureContext && navigator.clipboard && navigator.clipboard.write) {
        escrita = navigator.clipboard.write([new ClipboardItem({ 'text/plain': codigo.then(function (t) { return new Blob([t], { type: 'text/plain' }); }) })]);
        escrita.catch(function () { /* tratado em concluir() */ });
      }
    } catch (_) { escrita = null; }
    return {
      desistir: function () { desistir(new Error('sem Pix')); },
      concluir: function (t) {
        entregar(t);
        var limite = new Promise(function (ok, nao) { setTimeout(function () { nao(new Error('demorou')); }, 1500); });
        return (escrita ? Promise.race([escrita, limite]) : Promise.reject(new Error('sem suporte')))
          .catch(function () { return navigator.clipboard.writeText(t); })
          .then(function () { return true; }, copiaSemTeclado);
      }
    };
  }
  // Último recurso da cópia automática: seleciona o código sem abrir o teclado do celular.
  function copiaSemTeclado() {
    var ta = document.getElementById('pixCode'), btn = document.getElementById('copyPix'), ok = false;
    try { ta.focus({ preventScroll: true }); ta.select(); ok = document.execCommand('copy') === true; ta.setSelectionRange(0, 0); btn.focus({ preventScroll: true }); } catch (_) { /* fica o botão */ }
    return ok;
  }
  function statusCopia(texto, ok) {
    var status = document.getElementById('copyStatus');
    if (!status) return;
    status.textContent = texto;
    status.classList.toggle('ok', ok); status.classList.toggle('bad', !ok);
  }

  function pixPanel(px) {
    return '<div class="pix" data-clarity-mask="true">' +
      '<div class="pix__head"><span class="pix__dot" aria-hidden="true"></span><strong>Aguardando o pagamento de ' + money(+px.valor || R.preco.por) + '</strong></div>' +
      (px.recebedor ? '<p class="pix__quem"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2.5 4 5.6v6.1c0 4.9 3.4 8.6 8 9.8 4.6-1.2 8-4.9 8-9.8V5.6L12 2.5Z" fill="currentColor"/><path d="M8.4 12.2l2.5 2.5 4.8-5" fill="none" stroke="#fff" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>' +
        '<span>Confira o recebedor no banco<b>' + esc(px.recebedor.nome) + '</b>' + (px.recebedor.cidade ? esc(px.recebedor.cidade) : '') +
        '<small>Nome informado no código Pix da Vaga Certa. Confira também o valor antes de pagar.</small></span></p>' :
        '<p class="vc-note">Confira o recebedor e o valor no banco. Em caso de dúvida, fale com o suporte antes de pagar.</p>') +
      '<button class="vc-btn vc-btn--lg vc-btn--block" id="copyPix" type="button">Copiar código Pix</button>' +
      '<p id="copyStatus" role="status" class="pay-msg"></p>' +
      '<div class="pix__body">' +
        (px.qr ? '<img class="pix__qr" src="' + esc(px.qr) + '" width="220" height="220" alt="QR Code do Pix">' : '') +
        '<ol class="pix__steps"><li>Toque no código para copiar' + (px.qr ? ' ou leia o QR Code' : '') + '.</li>' +
        '<li>No app do banco: <b>Pix copia e cola</b>.</li><li>Pagou? Libera sozinho aqui' + (!R.pago && R.envio && R.envio.ativo ? ' e o link vai para o seu e-mail' : '') + '.</li></ol>' +
      '</div>' +
      '<label class="sr-only" for="pixCode">Código Pix copia e cola</label>' +
      '<textarea class="pix__code" id="pixCode" readonly rows="3">' + esc(px.copiaECola) + '</textarea>' +
      (R.pago ? '' : keepBlock()) +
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
    var prefix = R.pago ? 'up_' : '';
    function finish(ok) {
      evento(prefix + (ok ? 'pix_copiado' : 'pix_falha_copia'));
      if (ok && !prefix) evento('pix_codigo');
      statusCopia(ok ? 'Cole no app do banco em Pix Copia e Cola.' : 'Não foi possível copiar automaticamente. Toque e segure o código para copiar.', ok);
      var aviso = document.querySelector('[data-copiar-pix]');
      if (ok && aviso) aviso.parentNode.textContent = 'Código Pix copiado de novo. Pode abrir o banco.';
      btn.textContent = ok ? 'Código copiado' : 'Tentar copiar novamente';
      if (ok) setTimeout(function () { btn.textContent = 'Copiar código Pix'; }, 2500);
      else ta.scrollIntoView({ block: 'center' });
    }
    function fallback() {
      var copied = false;
      try {
        ta.removeAttribute('readonly'); ta.focus(); ta.select(); ta.setSelectionRange(0, ta.value.length);
        copied = document.execCommand('copy') === true;
      } catch (_) { /* cópia manual */ }
      finally { ta.setAttribute('readonly', ''); }
      finish(copied);
    }
    if (!ta.value.trim()) { finish(false); return; }
    try {
      if (navigator.clipboard && window.isSecureContext) {
        navigator.clipboard.writeText(ta.value).then(function () { finish(true); }, fallback);
      } else fallback();
    } catch (_) { fallback(); }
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

  /* ---------------------------------------------------------- carga -- */
  function load() {
    return fetch('/api/resultado/' + encodeURIComponent(id))
      .then(function (r) { return r.json().then(function (j) { if (!r.ok) throw new Error(j.erro || 'Resultado não encontrado.'); return j; }); })
      .then(function (j) {
        var antes = R; R = j; render();
        if (antes) anuncioCompra(antes); else anuncioVisita();
        // Aviso de saída só para quem ainda não pagou; quem já pagou nunca mais vê.
        if (window.VCSaida) { if (R.pago) VCSaida.comprou(); else VCSaida.iniciar({ pagina: 'resultado', oferta: precoAtual(), pagamento: R.pagamento, fotoIA: !!R.fotoPro }); }
      });
  }
  load().catch(function (e) {
    app.setAttribute('aria-busy', 'false');
    app.innerHTML = '<section class="rintro"><h1>Não encontramos esse resultado</h1><p class="rlead">' + esc(e.message) + '</p><p><a class="vc-btn" href="/quiz">Fazer o quiz</a></p></section>';
  });
})();
