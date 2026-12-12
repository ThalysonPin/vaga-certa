/* Painel do parceiro: só as conversões dos utm_source dele. */
(function () {
  'use strict';
  var $ = function (id) { return document.getElementById(id); };
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function brl(v) { return 'R$ ' + Number(v || 0).toFixed(2).replace('.', ',').replace(/\B(?=(\d{3})+(?!\d))/g, '.'); }
  function diaBr(d) { var p = String(d || '').slice(0, 10).split('-'); return p.length === 3 ? p[2] + '/' + p[1] + '/' + p[0] : d; }
  function iso(d) { return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); }
  function periodo(tipo) {
    var h = new Date(); h.setHours(12, 0, 0, 0);
    var seg = new Date(h); seg.setDate(h.getDate() - ((h.getDay() + 6) % 7));
    if (tipo === 'semana') return [iso(seg), iso(h)];
    if (tipo === 'semana-passada') { var a = new Date(seg); a.setDate(seg.getDate() - 7); var b = new Date(seg); b.setDate(seg.getDate() - 1); return [iso(a), iso(b)]; }
    if (tipo === '30') { var c = new Date(h); c.setDate(h.getDate() - 29); return [iso(c), iso(h)]; }
    return ['', ''];
  }
  function opcoes(sel, lista) {
    var atual = sel.value;
    sel.innerHTML = '<option value="">Todos</option>' + lista.map(function (x) { return '<option>' + esc(x) + '</option>'; }).join('');
    sel.value = lista.indexOf(atual) >= 0 ? atual : '';
  }
  var MEDIUMS = [['story', 'Story'], ['feed', 'Feed (link na bio)'], ['grupos', 'Grupos de WhatsApp'], ['status', 'Status do WhatsApp']];

  function carregar() {
    var q = new URLSearchParams();
    ['de', 'ate', 'source', 'medium'].forEach(function (k) { var v = $('f' + k.charAt(0).toUpperCase() + k.slice(1)).value; if (v) q.set(k, v); });
    return fetch('/parceiro/api/relatorio?' + q, { credentials: 'same-origin' }).then(function (r) {
      if (r.status === 401) { location.reload(); throw new Error('Sessão expirada'); }
      return r.json().then(function (j) { if (!r.ok) throw new Error(j.erro || 'Erro ' + r.status); return j; });
    }).then(function (d) {
      $('erro').textContent = '';
      $('nome').textContent = 'Olá, ' + d.parceiro.nome;
      $('resumo').textContent = 'Sua comissão é de ' + String(d.parceiro.comissao).replace('.', ',') + '% de cada venda feita pelos seus links.';
      var neg = d.saldo.aReceber < 0;
      $('sReceber').textContent = brl(Math.abs(d.saldo.aReceber));
      $('sReceberTit').textContent = neg ? 'Pago a mais (sai das próximas comissões, por causa de um estorno)' : 'A receber';
      $('sReceberBox').className = neg ? 'devendo' : 'destaque'; $('sTotal').textContent = brl(d.saldo.comissaoTotal); $('sPago').textContent = brl(d.saldo.repassado);
      $('fSourceBox').hidden = d.opcoes.sources.length < 2;
      opcoes($('fSource'), d.opcoes.sources); opcoes($('fMedium'), d.opcoes.mediums);
      var t = d.totais;
      $('stats').innerHTML = [['Visitas', t.visitas], ['Vendas', t.vendas], ['Estornos', t.estornos], ['Valor vendido', brl(t.faturamento)], ['Sua comissão', brl(t.comissao)]]
        .map(function (x) { return '<div><b>' + esc(x[1]) + '</b><span>' + x[0] + '</span></div>'; }).join('');
      $('conv').innerHTML = d.itens.length ? d.itens.map(function (c) {
        var sit = c.status === 'pago' ? '<span class="tag tag--pago">pago</span>' : '<span class="tag tag--bad">estornado</span>';
        return '<tr><td class="num">' + diaBr(c.dia) + '</td><td><code>' + esc(c.source) + '</code>' + (c.medium ? ' · ' + esc(c.medium) : '') + '</td><td>' + esc(c.produto) + '</td><td class="num">' + brl(c.valor) + '</td><td class="num"><b>' + brl(c.comissao) + '</b></td><td>' + sit + '</td></tr>';
      }).join('') : '<tr><td colspan="6" class="small">Nenhuma venda neste período ainda.</td></tr>';
      $('links').innerHTML = d.parceiro.utms.map(function (u) {
        return MEDIUMS.map(function (m) {
          var link = d.site + '/?utm_source=' + encodeURIComponent(u) + '&utm_medium=' + m[0];
          return '<li><span>' + m[1] + '</span><code>' + esc(link) + '</code><button class="linkbtn" type="button" data-copiar="' + esc(link) + '">Copiar</button></li>';
        }).join('');
      }).join('');
      $('rep').innerHTML = d.repasses.length ? d.repasses.map(function (x) {
        return '<tr><td class="num">' + diaBr(x.dia) + '</td><td class="num"><b>' + brl(x.valor) + '</b></td><td>' + esc(x.nota) + '</td></tr>';
      }).join('') : '<tr><td colspan="3" class="small">Nenhum pagamento ainda.</td></tr>';
    }).catch(function (e) { $('erro').textContent = e.message; });
  }

  $('filtro').addEventListener('submit', function (e) { e.preventDefault(); carregar(); });
  document.querySelectorAll('[data-periodo]').forEach(function (b) {
    b.addEventListener('click', function () { var p = periodo(b.dataset.periodo); $('fDe').value = p[0]; $('fAte').value = p[1]; carregar(); });
  });
  document.addEventListener('click', function (e) {
    var b = e.target.closest('[data-copiar]'); if (!b) return;
    var link = b.dataset.copiar;
    (navigator.clipboard ? navigator.clipboard.writeText(link) : Promise.reject()).then(function () {
      var t = b.textContent; b.textContent = 'Copiado!'; setTimeout(function () { b.textContent = t; }, 1500);
    }, function () { prompt('Copie o link:', link); });
  });
  carregar();
})();
