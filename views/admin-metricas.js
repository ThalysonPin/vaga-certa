/* Painel do superadmin: aba Métricas (funil, conversão, upsell e aviso de saída). */
(function () {
  'use strict';
  var $ = function (id) { return document.getElementById(id); };
  var H = { 'X-VC-Admin': '1' };
  var periodo = '7', carregado = false, origem = '', pers = { de: '', ate: '' };
  try { var salvo = JSON.parse(localStorage.getItem('vc_admin_met') || 'null'); if (salvo) { periodo = salvo.periodo || periodo; origem = salvo.origem || ''; pers = salvo.pers || pers; } } catch (_) { /* sem localStorage */ }
  function guardar() { try { localStorage.setItem('vc_admin_met', JSON.stringify({ periodo: periodo, origem: origem, pers: pers })); } catch (_) { /* ok */ } }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  var nf = new Intl.NumberFormat('pt-BR');
  function n(v) { return nf.format(v || 0); }
  function money(v) { return (v || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' }); }
  // Taxa a/b em %, com uma casa quando for pequena. Sem base, mostra "–".
  function pct(a, b) {
    if (!b) return '–';
    var p = (a || 0) / b * 100;
    return (p > 0 && p < 10 ? p.toFixed(1).replace('.', ',') : String(Math.round(p))) + '%';
  }
  function diaBr(d) { return d ? d.slice(8, 10) + '/' + d.slice(5, 7) : ''; }
  function somaDias(hoje, k) { var d = new Date(hoje + 'T12:00:00'); d.setDate(d.getDate() + k); return d.toISOString().slice(0, 10); }

  function intervalo(hoje) {
    if (periodo === 'hoje') return { de: hoje, ate: hoje };
    if (periodo === '7') return { de: somaDias(hoje, -6), ate: hoje };
    if (periodo === '30') return { de: somaDias(hoje, -29), ate: hoje };
    if (periodo === 'pers') return { de: pers.de, ate: pers.ate };
    return { de: '', ate: '' };
  }

  function dl(linhas) {
    return linhas.map(function (l) { return '<div' + (l[3] ? ' class="mt-hl"' : '') + '><dt>' + esc(l[0]) + '</dt><dd>' + l[1] + (l[2] ? '<small>' + esc(l[2]) + '</small>' : '') + '</dd></div>'; }).join('');
  }

  /* Desenho do funil (SVG): 5 faixas de largura fixa, como um funil de verdade, com o número dentro.
     A largura não é proporcional ao número (senão o fim do funil sumiria); a proporção fica na legenda. */
  var CORES = [['#4C6EF5', '#3651C9', '#2A3F9E'], ['#3FA9DB', '#2C86B5', '#1F6A91'], ['#A8CB1C', '#86A314', '#6B8310'], ['#FBBF24', '#D69E0B', '#B07F06'], ['#E53935', '#B71C1C', '#8E1414']];
  function cone(etapas) {
    var cx = 200, y = 26, h = 70, gap = 13, tops = [372, 298, 230, 168, 110];
    var defs = '<defs>' + CORES.map(function (c, i) {
      return '<linearGradient id="mtG' + i + '" x1="0" x2="1" y1="0" y2="0"><stop offset="0" stop-color="' + c[1] + '"/><stop offset=".45" stop-color="' + c[0] + '"/><stop offset="1" stop-color="' + c[1] + '"/></linearGradient>';
    }).join('') + '</defs>';
    var out = '';
    etapas.forEach(function (e, i) {
      var wt = tops[i], ult = i === etapas.length - 1, wb = ult ? 0 : tops[i + 1] * 0.97, hh = ult ? 96 : h;
      var c = CORES[i], ry = wt * 0.075, ryb = wb * 0.075;
      var x1 = cx - wt / 2, x2 = cx + wt / 2, b1 = cx - wb / 2, b2 = cx + wb / 2, yb = y + hh;
      var corpo = ult
        ? 'M' + x1 + ' ' + y + ' L' + x2 + ' ' + y + ' L' + cx + ' ' + yb + ' Z'
        : 'M' + x1 + ' ' + y + ' L' + x2 + ' ' + y + ' L' + b2 + ' ' + yb + ' Q' + cx + ' ' + (yb + ryb * 2) + ' ' + b1 + ' ' + yb + ' Z';
      // brilho na lateral direita
      var hx = 0.30, hw = 0.07;
      var brilho = ult
        ? 'M' + (cx + wt * hx) + ' ' + (y + ry * .6) + ' L' + (cx + wt * (hx + hw)) + ' ' + (y + ry * .4) + ' L' + (cx + 3) + ' ' + (yb - 8) + ' Z'
        : 'M' + (cx + wt * hx) + ' ' + (y + ry * .6) + ' L' + (cx + wt * (hx + hw)) + ' ' + (y + ry * .4) + ' L' + (cx + wb * (hx + hw)) + ' ' + (yb + ryb * .5) + ' L' + (cx + wb * hx) + ' ' + (yb + ryb * .7) + ' Z';
      out += '<g>' +
        '<path d="' + corpo + '" fill="url(#mtG' + i + ')"/>' +
        '<path d="' + brilho + '" fill="#fff" opacity=".22"/>' +
        '<ellipse cx="' + cx + '" cy="' + y + '" rx="' + (wt / 2) + '" ry="' + ry + '" fill="' + c[1] + '"/>' +
        (i === 0 ? '<ellipse cx="' + cx + '" cy="' + (y + 1.5) + '" rx="' + (wt / 2 - 14) + '" ry="' + (ry - 5) + '" fill="' + c[2] + '"/>' : '<ellipse cx="' + cx + '" cy="' + y + '" rx="' + (wt / 2 - 3) + '" ry="' + (ry - 2) + '" fill="' + c[0] + '" opacity=".55"/>') +
        '<text x="' + cx + '" y="' + (ult ? y + 38 : y + hh / 2 + 15) + '" text-anchor="middle" font-size="' + (ult ? 24 : 28) + '">' + n(e.n) + '</text>' +
        '</g>';
      y += hh + gap - (ult ? 0 : 4);
    });
    $('mtCone').innerHTML = '<title id="mtConeT">Funil de vendas: ' + etapas.map(function (e) { return e.nome + ' ' + e.n; }).join(', ') + '</title>' + defs + out;
    $('mtLeg').innerHTML = etapas.map(function (e, i) {
      var ant = i ? etapas[i - 1].n : 0;
      return '<li><i style="background:' + CORES[i][0] + '"></i><span>' + esc(e.nome) + '</span><b>' + n(e.n) + '</b>' +
        '<small>' + (i ? '<b>' + pct(e.n, ant) + '</b> de quem ' + esc(etapas[i - 1].verbo) : esc(e.sub || 'Topo do funil')) + '</small></li>';
    }).join('') +
      '<li class="mt-leg__tot"><i style="background:#fff"></i><span>Conversão do funil</span><b>' + pct(etapas[etapas.length - 1].n, etapas[0].n) + '</b><small>compraram ÷ ' + esc(etapas[0].nome.toLowerCase()) + '</small></li>';
  }

  $('checkPix').addEventListener('click', async function () {
    var out = $('checkPixStatus');
    this.disabled = true;
    out.textContent = 'Conferindo pagamentos no gateway…';
    try {
      var res = await fetch('/admin-secret/api/conferir-pix', { headers: H, cache: 'no-store' });
      var d = await res.json();
      if (!res.ok) throw new Error(d.erro || 'Não foi possível consultar os pagamentos.');
      out.textContent = 'Últimos ' + d.total + ' Pix de currículo em produção · ' + d.pagos + ' pagos e registrados · ' +
        d.pendentes + ' sem pagamento confirmado · ' + d.divergentes.length + ' divergências · ' + d.erros.length + ' sem consulta.' +
        (d.divergentes.length ? ' Revisar cobranças ' + d.divergentes.join(', ') + '.' : '') +
        (d.erros.length ? ' Falhas na consulta de ' + d.erros.join(', ') + '.' : '') +
        (d.ilegiveis ? ' Arquivos não lidos ' + d.ilegiveis + '.' : '');
    } catch (e) { out.textContent = e.message; }
    finally { this.disabled = false; }
  });

  function render(d) {
    var t = d.totais || {};
    // Funil e conversão: só o que aconteceu depois que a contagem de visitas começou (d.funil).
    // Vendas, receita e ticket: o período todo (t), com os pedidos antigos.
    var f = d.funil || t;
    var visitas = f.lp || 0, abriu = (f.quiz_visto || 0) + (f.envio_visto || 0), comecou = (f.quiz_inicio || 0) + (f.envio_inicio || 0);
    var fv = f.venda || 0;
    var vendas = t.venda || 0, receita = t.receita || 0;
    var base = visitas || abriu;
    $('mtKpis').innerHTML =
      '<div class="mt-kpi mt-kpi--main"><b>' + pct(fv, base) + '</b><span>Conversão do funil (' + (visitas ? 'compras ÷ visitas' : 'compras ÷ quiz') + ')</span></div>' +
      '<div class="mt-kpi"><b>' + n(vendas) + '</b><span>Vendas</span></div>' +
      '<div class="mt-kpi"><b>' + money(receita + (t.up_receita || 0)) + '</b><span>Receita (currículo + e-books)</span></div>' +
      '<div class="mt-kpi"><b>' + (vendas ? money(receita / vendas) : '–') + '</b><span>Ticket médio do currículo</span></div>' +
      '<div class="mt-kpi"><b>' + pct(vendas, t.resultado) + '</b><span>Resultado → compra</span></div>';

    var passos = [
      ['Viram a página inicial', visitas, ''],
      ['Abriram o quiz ou o envio', abriu, 'quiz ' + n(f.quiz_visto) + ' · envio de currículo ' + n(f.envio_visto)],
      ['Começaram a responder', comecou, 'quiz ' + n(f.quiz_inicio) + ' · envio ' + n(f.envio_inicio)],
      ['Geraram o resultado', f.resultado || 0, ''],
      ['Viram a oferta', f.oferta_vista || 0, 'rolaram até o preço no resultado'],
      ['Clicaram em pagar', f.clicou_pagar || 0, ''],
      ['Geraram o Pix', f.pix || 0, ''],
      ['Compraram', fv, '', 'venda']
    ];
    cone([
      { nome: visitas ? 'Visitas na página inicial' : 'Abriram o quiz ou o envio', n: visitas || abriu, verbo: visitas ? 'visitou' : 'abriu o quiz', sub: 'Topo do funil' },
      { nome: 'Abriram o quiz ou o envio', n: abriu, verbo: 'abriu o quiz ou o envio' },
      { nome: 'Geraram o resultado', n: f.resultado || 0, verbo: 'gerou o resultado' },
      { nome: 'Geraram o Pix', n: f.pix || 0, verbo: 'gerou o Pix' },
      { nome: 'Compraram', n: fv, verbo: 'comprou' }
    ].map(function (e, i, arr) { if (i === 1 && !visitas) e.nome = 'Começaram a responder', e.n = comecou, arr[1].verbo = 'começou'; return e; }));
    var topo = Math.max.apply(null, passos.map(function (p) { return p[1]; }).concat([1]));
    $('mtFunil').innerHTML = passos.map(function (p, i) {
      var ant = i ? passos[i - 1][1] : 0;
      return '<li class="mt-step' + (p[3] ? ' mt-step--' + p[3] : '') + '">' +
        '<span class="mt-step__nome">' + esc(p[0]) + (p[2] ? '<small>' + esc(p[2]) + '</small>' : '') + '</span>' +
        '<span class="mt-bar" aria-hidden="true"><i style="width:' + (p[1] / topo * 100).toFixed(1) + '%"></i></span>' +
        '<span class="mt-step__n">' + n(p[1]) + '</span>' +
        '<span class="mt-step__pct">' + (i ? '<b>' + pct(p[1], ant) + '</b> do passo anterior' : (base ? '100%' : '')) + '</span></li>';
    }).join('');

    $('mtPix').innerHTML = dl([
      ['Ficaram com o código do currículo copiado', n(t.pix_codigo), pct(t.pix_codigo, t.pix) + ' dos Pix gerados', true],
      ['Copiado sozinho ao gerar o Pix', n(t.pix_auto)],
      ['Tocaram no botão ou no código para copiar', n(t.pix_copiado)],
      ['Falha ao copiar o código do currículo', n(t.pix_falha_copia)],
      ['Copiaram o código dos e-books', n(t.up_pix_copiado)],
      ['Falha ao copiar o código dos e-books', n(t.up_pix_falha_copia)]
    ]);
    $('mtEnvio').innerHTML = dl([
      ['Tocaram em “Gerar meu resultado”', n(t.envio_gerar)],
      ['Tiveram algum erro', n(t.envio_erro), pct(t.envio_erro, t.envio_gerar) + ' de quem tocou', true],
      ['Arquivo que não abriu', n(t.envio_erro_arquivo)],
      ['Arquivo que não era currículo', n(t.envio_erro_nao_curriculo)],
      ['A IA não conseguiu ler', n(t.envio_erro_leitura)],
      ['Conexão caiu', n(t.envio_erro_conexao)],
      ['Outro erro', n(t.envio_erro_outro)],
      ['Arquivo recusado já na escolha', n(t.envio_recusado)],
      ['PDF escaneado que virou resultado', n(t.envio_escaneado)]
    ]);
    $('mtUp').innerHTML = dl([
      ['Viram a oferta dos e-books', n(t.upsell_visto)],
      ['Geraram o Pix dos e-books', n(t.up_pix)],
      ['Compraram os e-books', n(t.up_venda)],
      ['Taxa de upsell', pct(t.up_venda, vendas), 'e-books ÷ vendas do currículo', true],
      ['Receita dos e-books', money(t.up_receita)]
    ]);
    $('mtSaida').innerHTML = dl([
      ['Viram o aviso', n(t.saida_vista), pct(t.saida_vista, (visitas + abriu + (t.resultado_visto || 0))) + ' das páginas com aviso'],
      ['Clicaram no botão do aviso', n(t.saida_cta)],
      ['Taxa de clique', pct(t.saida_cta, t.saida_vista), 'cliques ÷ avisos vistos', true],
      ['Tocaram em "Sair mesmo assim"', n(t.saida_sair), pct(t.saida_sair, t.saida_vista) + ' dos avisos']
    ]);

    var dias = d.dias || [];
    $('mtDias').innerHTML = dias.length ? dias.map(function (x) {
      var ab = (x.quiz_visto || 0) + (x.envio_visto || 0), b = x.lp || ab;
      return '<tr><td>' + diaBr(x.dia) + '</td><td>' + n(x.lp) + '</td><td>' + n(ab) + '</td><td>' + n(x.resultado) + '</td><td>' + n(x.pix) + '</td><td>' + n(x.venda) + '</td><td>' + money((x.receita || 0) + (x.up_receita || 0)) + '</td><td>' + (x.lp || ab ? pct(x.f_venda, b) : '–') + '</td></tr>';
    }).join('') : '<tr><td colspan="8" class="small">Nada neste período.</td></tr>';

    var ini = d.inicio ? new Date(d.inicio) : null;
    var quando = ini ? ini.toLocaleDateString('pt-BR', { timeZone: 'America/Campo_Grande', day: '2-digit', month: '2-digit' }) + ' às ' + ini.toLocaleTimeString('pt-BR', { timeZone: 'America/Campo_Grande', hour: '2-digit', minute: '2-digit' }) : '';
    var qual = d.source ? (d.source === '(direto)' ? 'Sem UTM (direto)' : d.source) + ' · ' : '';
    var iv2 = periodo === 'pers' && pers.de ? diaBr(pers.de) + ' a ' + diaBr(pers.ate) + ' · ' : '';
    $('mtDesde').textContent = qual + iv2 + (ini
      ? 'Funil e conversão: desde ' + quando + ', quando as visitas ' + (d.source ? 'por origem ' : '') + 'começaram a ser contadas. Vendas, receita e ticket: o período todo, com os pedidos antigos.'
      : 'As visitas começam a ser contadas a partir da próxima visita. Vendas, receita e ticket já incluem os pedidos antigos.');
  }

  function carregar() {
    var hoje = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Campo_Grande' }).format(new Date());
    var iv = intervalo(hoje);
    return fetch('/admin-secret/api/metricas?de=' + iv.de + '&ate=' + iv.ate + '&source=' + encodeURIComponent(origem), { headers: H, credentials: 'same-origin', cache: 'no-store' })
      .then(function (r) { if (r.status === 401) { location.reload(); throw new Error('Sessão expirada'); } return r.json(); })
      .then(function (d) { carregado = true; origens(d.origens || []); render(d); })
      .catch(function (e) { $('mtFunil').innerHTML = '<li class="small">' + esc(e.message) + '</li>'; });
  }

  // Lista de origens: as que já trouxeram gente, mais a escolhida (mesmo sem dados no período).
  function origens(lista) {
    var sel = $('mtSrc'), atual = origem;
    if (atual && lista.indexOf(atual) < 0) lista = lista.concat([atual]);
    var html = '<option value="">Todas as origens</option>' + lista.map(function (s) {
      return '<option value="' + esc(s) + '">' + esc(s === '(direto)' ? 'Sem UTM (direto)' : s) + '</option>';
    }).join('');
    if (sel.innerHTML !== html) sel.innerHTML = html;
    sel.value = atual;
  }
  function marcar() {
    [].forEach.call(document.querySelectorAll('[data-mt]'), function (x) { x.setAttribute('aria-pressed', x.getAttribute('data-mt') === periodo ? 'true' : 'false'); });
    $('mtPers').hidden = periodo !== 'pers';
    $('mtDe').value = pers.de; $('mtAte').value = pers.ate;
  }
  [].forEach.call(document.querySelectorAll('[data-mt]'), function (b) {
    b.addEventListener('click', function () {
      var p = b.getAttribute('data-mt');
      if (p === 'pers') {
        // Abre as datas já preenchidas com o período que estava na tela.
        if (!pers.de) { var hoje = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Campo_Grande' }).format(new Date()), iv = intervalo(hoje); pers = { de: iv.de || somaDias(hoje, -6), ate: iv.ate || hoje }; }
        periodo = 'pers'; marcar(); guardar(); $('mtDe').focus();
        return carregar();
      }
      periodo = p; marcar(); guardar(); carregar();
    });
  });
  $('mtPers').addEventListener('submit', function (e) {
    e.preventDefault();
    var de = $('mtDe').value, ate = $('mtAte').value;
    if (!de || !ate) { $('mtPersErro').textContent = 'Escolha as duas datas.'; return; }
    if (de > ate) { $('mtPersErro').textContent = 'A data inicial precisa ser antes da final.'; return; }
    $('mtPersErro').textContent = '';
    pers = { de: de, ate: ate }; guardar(); carregar();
  });
  $('mtSrc').addEventListener('change', function () { origem = this.value; guardar(); carregar(); });
  marcar();
  // Carrega quando a aba abre (e a cada 60 s enquanto ela estiver aberta).
  var aba = $('aba-metricas');
  function aberta() { return aba && !aba.hidden; }
  if (aba) new MutationObserver(function () { if (aberta()) carregar(); }).observe(aba, { attributes: true, attributeFilter: ['hidden'] });
  if (aberta()) carregar();
  setInterval(function () { if (aberta() && !document.hidden) carregar(); }, 60000);
  window.vcMetricasRecarregar = carregar;
  void carregado;
})();
