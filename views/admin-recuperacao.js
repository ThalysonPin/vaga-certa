/* Painel do superadmin: recuperação automática pelo WhatsApp (Evolution API). */
(function () {
  'use strict';
  var $ = function (id) { return document.getElementById(id); };
  var H = { 'Content-Type': 'application/json', 'X-VC-Admin': '1' };
  function api(path, opts) {
    opts = opts || {};
    return fetch('/admin-secret/api/' + path, { method: opts.method || 'GET', headers: H, body: opts.body ? JSON.stringify(opts.body) : undefined, credentials: 'same-origin' })
      .then(function (r) {
        if (r.status === 401) { location.reload(); throw new Error('Sessão expirada'); }
        return r.json().then(function (j) { if (!r.ok) throw new Error(j.erro || ('Erro ' + r.status)); return j; });
      });
  }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function msg(t, ok) { var m = $('evMsg'); m.textContent = t; m.className = 'msg ' + (ok ? 'ok' : 'bad'); }
  function quando(s) {
    var d = new Date(s); if (isNaN(d)) return s;
    return new Intl.DateTimeFormat('pt-BR', { timeZone: 'America/Campo_Grande', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }).format(d);
  }
  var NOMES = { resultado: '1ª: resultado', pix: '1ª: Pix pendente', lembrete: 'Lembrete' };
  var ativo = false;

  function preencher(c) {
    $('evUrl').value = c.url || '';
    $('evInst').value = c.instancia || '';
    $('evKey').value = '';
    $('evKeyInfo').textContent = c.apiKeyMasked ? 'Chave salva: ' + c.apiKeyMasked : 'Nenhuma chave salva.';
    $('evMin').value = c.minutos; $('evHoras').value = c.horas;
    $('evIni').value = c.horaIni; $('evFim').value = c.horaFim;
    $('evLembrete').checked = !!c.lembrete;
    $('evMsgResultado').value = c.msg.resultado; $('evMsgPix').value = c.msg.pix; $('evMsgLembrete').value = c.msg.lembrete;
    ativo = !!c.ativo;
    $('evEstado').textContent = ativo ? 'Ligada desde ' + quando(c.desde) : 'Desligada';
    $('evEstado').style.color = ativo ? 'var(--sc-ok, #1a7f37)' : '';
    var tab = document.getElementById('tab-recuperacao'); // bolinha verde na aba quando ligada
    if (tab) { tab.classList.toggle('is-on', !!ativo); tab.title = ativo ? 'Recuperação ligada' : ''; }
    $('evLigar').textContent = ativo ? 'Desligar recuperação' : 'Ligar recuperação';
  }
  function relatorio(r) {
    $('evStats').innerHTML = [['Pessoas que receberam', r.pessoas], ['Mensagens enviadas', r.enviadas], ['Pagaram depois', r.pagaram], ['Aguardando', r.naFila], ['Falhas', r.falhas]]
      .map(function (x) { return '<div><b>' + x[1] + '</b><span>' + x[0] + '</span></div>'; }).join('');
    $('evLista').innerHTML = r.itens.length ? r.itens.map(function (i) {
      return '<tr><td>' + esc(quando(i.em)) + '</td><td>' + esc(i.nome) + ' <a class="small" href="/resultado/' + encodeURIComponent(i.id) + '" target="_blank" rel="noopener">ver</a></td><td>' + esc(NOMES[i.tipo] || i.tipo) +
        '</td><td>' + (i.ok ? '<span class="tag tag--ok">enviada</span>' : '<span class="tag tag--bad" title="' + esc(i.erro) + '">falhou</span> <span class="small">' + esc(i.erro) + '</span>') +
        '</td><td>' + (i.pagou ? '<span class="tag tag--ok">sim</span>' : '·') + '</td></tr>';
    }).join('') : '<tr><td colspan="5" class="small">Nenhuma mensagem enviada ainda.</td></tr>';
  }
  function carregar() {
    return api('recuperacao').then(function (j) { preencher(j.config); relatorio(j.relatorio); }).catch(function (e) { msg(e.message); });
  }
  function corpo() {
    var b = {
      url: $('evUrl').value, instancia: $('evInst').value, minutos: $('evMin').value, horas: $('evHoras').value,
      horaIni: $('evIni').value, horaFim: $('evFim').value, lembrete: $('evLembrete').checked,
      msg: { resultado: $('evMsgResultado').value, pix: $('evMsgPix').value, lembrete: $('evMsgLembrete').value }
    };
    if ($('evKey').value.trim()) b.apiKey = $('evKey').value.trim();
    return b;
  }
  function salvar() { return api('recuperacao', { method: 'POST', body: corpo() }).then(function (j) { preencher(j.config); return j; }); }

  $('evSalvar').addEventListener('click', function () {
    salvar().then(function () { msg('Salvo.', true); }).catch(function (e) { msg(e.message); });
  });
  $('evTestar').addEventListener('click', function () {
    msg('Testando…', true);
    salvar().then(function () { return api('recuperacao/testar', { method: 'POST', body: {} }); })
      .then(function (r) { msg(r.ok ? 'Conectado: a instância está com o WhatsApp aberto.' : r.erro, r.ok); })
      .catch(function (e) { msg(e.message); });
  });
  $('evEnviarTeste').addEventListener('click', function () {
    if (!$('evNumTeste').value.trim()) return msg('Informe seu WhatsApp para receber o teste.');
    msg('Enviando…', true);
    salvar().then(function () { return api('recuperacao/enviar-teste', { method: 'POST', body: { numero: $('evNumTeste').value } }); })
      .then(function (r) { msg(r.ok ? 'Mensagem de teste enviada. Confira no seu WhatsApp.' : r.erro, r.ok); })
      .catch(function (e) { msg(e.message); });
  });
  $('evLigar').addEventListener('click', function () {
    var b = corpo(); b.ativo = !ativo;
    api('recuperacao', { method: 'POST', body: b }).then(function (j) {
      preencher(j.config);
      msg(j.config.ativo ? 'Recuperação ligada. Vale para quem gerar o resultado a partir de agora.' : 'Recuperação desligada.', true);
    }).catch(function (e) { msg(e.message); });
  });
  carregar();
  setInterval(function () { if (!document.hidden) api('recuperacao').then(function (j) { relatorio(j.relatorio); }).catch(function () {}); }, 60000);
})();
