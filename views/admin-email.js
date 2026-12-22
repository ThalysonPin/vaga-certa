/* Painel do superadmin: conta de envio (SMTP), campanhas de e-mail e recuperação por e-mail. */
(function () {
  'use strict';
  var $ = function (id) { return document.getElementById(id); };
  var H = { 'Content-Type': 'application/json', 'X-VC-Admin': '1' };
  function api(path, body) {
    return fetch('/admin-secret/api/email' + (path || ''), { method: body ? 'POST' : 'GET', headers: H, body: body ? JSON.stringify(body) : undefined, credentials: 'same-origin' })
      .then(function (r) {
        if (r.status === 401) { location.reload(); throw new Error('Sessão expirada'); }
        return r.json().then(function (j) { if (!r.ok) { var e = new Error(j.erro || ('Erro ' + r.status)); e.dados = j; throw e; } return j; });
      });
  }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function aviso(id) { return function (t, ok) { var m = $(id); m.textContent = t; m.className = 'msg ' + (ok ? 'ok' : 'bad'); }; }
  var msgS = aviso('smMsg'), msgC = aviso('cpMsg'), msgR = aviso('reMsg');
  function quando(s) {
    var d = new Date(s); if (isNaN(d)) return s;
    return new Intl.DateTimeFormat('pt-BR', { timeZone: 'America/Campo_Grande', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }).format(d);
  }
  function stats(id, itens) { $(id).innerHTML = itens.map(function (x) { return '<div><b>' + esc(x[1]) + '</b><span>' + esc(x[0]) + '</span></div>'; }).join(''); }

  /* ------------------------------------------------------- números e listas */
  var PUB = { todos: 'Todos', compraram: 'Compraram', 'nao-compraram': 'Não compraram' };
  var SIT = { enviando: ['Enviando', 'tag--ia'], pausada: ['Pausada', 'tag--local'], concluida: ['Concluída', 'tag--ok'], cancelada: ['Cancelada', 'tag--off'] };
  var contagem = {}, pronto = false, ligada = false;
  function publico() { return document.querySelector('input[name="cpPub"]:checked').value; }
  function botaoEnviar() {
    var n = contagem[publico()] || 0;
    $('cpEnviar').disabled = !pronto || !n;
    $('cpEnviar').textContent = !pronto ? 'Configure a conta de envio' : n ? 'Enviar para ' + n + (n === 1 ? ' pessoa' : ' pessoas') : 'Ninguém para receber';
  }
  function numeros(j) {
    contagem = j.contagem; pronto = j.config.pronto;
    document.querySelectorAll('#cpPublico [data-n]').forEach(function (b) { b.textContent = contagem[b.dataset.n]; });
    botaoEnviar();
    stats('cpStats', [['E-mails nas últimas 24 h', j.enviados24h], ['Limite em 24 h', j.config.porDia || 'sem limite'], ['Pessoas que se descadastraram', j.saidas]]);
    $('cpLista').innerHTML = j.campanhas.length ? j.campanhas.map(function (c) {
      var s = SIT[c.status], feitos = c.total - c.naFila, b = function (a, t) { return '<button class="linkbtn small" type="button" data-camp="' + esc(c.id) + '" data-acao="' + a + '">' + t + '</button>'; };
      var obs = c.erro || (c.status === 'enviando' && j.noLimite ? 'Limite de 24 h atingido. Continua sozinha.' : c.falhas ? 'Exemplo de falha: ' + c.exemploFalha : '');
      return '<tr><td>' + esc(quando(c.criadaEm)) + '</td><td>' + esc(c.assunto) + '</td><td>' + esc(PUB[c.publico]) + '</td><td>' + feitos + ' de ' + c.total +
        '<br><span class="small">' + 'Enviados: ' + c.enviados + (c.falhas ? ' · Falhas: ' + c.falhas : '') + (c.pulados ? ' · Pulados: ' + c.pulados : '') + '</span></td>' +
        '<td><span class="tag ' + s[1] + '">' + s[0] + '</span>' + (obs ? '<br><span class="small">' + esc(obs) + '</span>' : '') + '</td>' +
        '<td><div class="row">' + (c.status === 'enviando' ? b('pausar', 'Pausar') : c.status === 'pausada' ? b('continuar', 'Continuar') : '') + (c.status === 'enviando' || c.status === 'pausada' ? b('cancelar', 'Cancelar') : '') + '</div></td></tr>';
    }).join('') : '<tr><td colspan="6" class="small">Nenhuma campanha enviada ainda.</td></tr>';

    var c = j.config;
    $('smEstado').textContent = !c.pronto ? 'Não configurada' : j.ultimoErro ? 'Com erro desde ' + quando(j.ultimoErro.em) + ': ' + j.ultimoErro.erro : 'Configurada';
    $('smEstado').style.color = c.pronto && !j.ultimoErro ? 'var(--vc-ok)' : j.ultimoErro ? 'var(--vc-pen)' : '';
    $('smSenhaInfo').textContent = (c.temSenha ? 'Senha salva.' : 'Nenhuma senha salva.') + (c.siteLocal ? ' Atenção: o endereço do site está como localhost, então os links dos e-mails não vão abrir. Ajuste a variável SITE_URL.' : '');

    var r = j.recuperacao, rr = j.relatorioRecuperacao;
    ligada = r.ativo;
    $('reSemConta').hidden = c.pronto;
    $('reEstado').textContent = ligada ? (r.somentePix ? 'Só Pix pendente' : 'Todos que não pagaram') + ' · Ligada desde ' + quando(r.desde) : 'Desligada';
    $('reEstado').style.color = ligada ? 'var(--vc-ok)' : '';
    var tab = $('tab-recuperacao'); tab.dataset.email = ligada ? '1' : ''; tab.classList.toggle('is-on', !!(tab.dataset.whats || tab.dataset.email));
    $('tab-email').classList.toggle('is-on', j.campanhas.some(function (x) { return x.status === 'enviando'; }));
    stats('reStats', [['Pessoas que receberam', rr.pessoas], ['E-mails enviados', rr.enviadas], ['Pagaram depois', rr.pagaram], ['Aguardando', rr.naFila], ['Falhas', rr.falhas]]);
    var NOMES = { resultado: '1º: resultado', pix: '1º: Pix pendente', lembrete: 'Lembrete' };
    $('reLista').innerHTML = rr.itens.length ? rr.itens.map(function (i) {
      return '<tr><td>' + esc(quando(i.em)) + '</td><td>' + esc(i.nome) + ' <a class="small" href="/resultado/' + encodeURIComponent(i.id) + '" target="_blank" rel="noopener">ver</a></td><td>' + esc(NOMES[i.tipo] || i.tipo) +
        '</td><td>' + (i.ok ? '<span class="tag tag--ok">enviado</span>' : '<span class="tag tag--local">falhou</span> <span class="small">' + esc(i.erro) + '</span>') +
        '</td><td>' + (i.pagou ? '<span class="tag tag--ok">sim</span>' : '·') + '</td></tr>';
    }).join('') : '<tr><td colspan="5" class="small">Nenhum e-mail enviado ainda.</td></tr>';
    regra();
  }

  /* ---------------------------------------------------------- formulários */
  function preencherConta(c) {
    $('smHost').value = c.host; $('smPort').value = c.port; $('smUser').value = c.usuario; $('smSenha').value = '';
    $('smNome').value = c.deNome; $('smDe').value = c.deEmail; $('smResp').value = c.responder; $('smMin').value = c.porMinuto; $('smDia').value = c.porDia;
  }
  function corpoConta() {
    var b = { host: $('smHost').value, port: $('smPort').value, usuario: $('smUser').value, deNome: $('smNome').value, deEmail: $('smDe').value, responder: $('smResp').value, porMinuto: $('smMin').value, porDia: $('smDia').value };
    if ($('smSenha').value) b.senha = $('smSenha').value;
    return b;
  }
  var T = [['resultado', 'Resultado'], ['pix', 'Pix'], ['lembrete', 'Lembrete']];
  function preencherRecup(r) {
    $('reSomentePix').checked = r.somentePix; $('reTodos').checked = !r.somentePix;
    $('reMin').value = r.minutos; $('reHoras').value = r.horas; $('reIni').value = r.horaIni; $('reFim').value = r.horaFim; $('reLembrete').checked = r.lembrete;
    T.forEach(function (t) { $('reAssunto' + t[1]).value = r.assunto[t[0]]; $('reMsg' + t[1]).value = r.msg[t[0]]; });
  }
  function corpoRecup() {
    var b = { somentePix: $('reSomentePix').checked, minutos: $('reMin').value, horas: $('reHoras').value, horaIni: $('reIni').value, horaFim: $('reFim').value, lembrete: $('reLembrete').checked, msg: {}, assunto: {} };
    T.forEach(function (t) { b.assunto[t[0]] = $('reAssunto' + t[1]).value; b.msg[t[0]] = $('reMsg' + t[1]).value; });
    return b;
  }
  function regra() {
    var pix = $('reSomentePix').checked;
    document.querySelectorAll('[data-re-geral]').forEach(function (el) { el.hidden = pix; });
    $('reRegra').textContent = pix
      ? 'Um e-mail por pedido, depois de gerar o Pix, e só se o gateway confirmar que ele continua pendente.'
      : 'O primeiro e-mail sai depois do resultado, mesmo sem Pix. Quem já gerou o Pix recebe o texto de pagamento pendente. O lembrete é opcional.';
    $('reLigar').textContent = ligada ? 'Desligar recuperação por e-mail' : 'Ligar recuperação por e-mail';
    $('reLigar').disabled = !ligada && !pronto;
  }
  document.querySelectorAll('input[name="reModo"]').forEach(function (el) { el.addEventListener('change', function () { regra(); if (ligada) msgR('Clique em Salvar para mudar quem recebe.', true); }); });
  document.querySelectorAll('input[name="cpPub"]').forEach(function (el) { el.addEventListener('change', botaoEnviar); });
  function campanha() { return { assunto: $('cpAssunto').value, texto: $('cpTexto').value, botao: { texto: $('cpBtTexto').value, url: $('cpBtUrl').value }, publico: publico() }; }

  /* Desliga o botão enquanto a ação roda, para um clique duplo não enviar duas vezes. */
  function acao(id, msg, fn) {
    $(id).addEventListener('click', function () {
      var b = $(id); if (b.disabled) return;
      var p; try { p = fn(); } catch (e) { return msg(e.message); }
      if (!p) return;
      b.disabled = true;
      p.catch(function (e) { msg(e.message); }).then(function () { b.disabled = false; botaoEnviar(); regra(); });
    });
  }
  function salvarConta() { return api('', corpoConta()).then(function (j) { preencherConta(j.config); numeros(j); return j; }); }
  acao('smSalvar', msgS, function () { return salvarConta().then(function (j) { msgS(j.config.pronto ? 'Salvo. Agora teste a conexão.' : 'Salvo. Ainda faltam dados para enviar.', true); }); });
  acao('smTestar', msgS, function () {
    msgS('Testando…', true);
    return salvarConta().then(function () { return api('/testar', {}); }).then(function (r) { msgS(r.ok ? 'Conectado. Envie um e-mail de teste com o texto de verdade: texto sem sentido, como “teste teste”, costuma cair no spam.' : r.erro, r.ok); });
  });

  function salvarRecup(extra) { var b = corpoRecup(); if (extra) b.ativo = extra.ativo; return api('/recuperacao', b).then(function (j) { preencherRecup(j.recuperacao); numeros(j); return j; }); }
  acao('reSalvar', msgR, function () { return salvarRecup().then(function () { msgR('Salvo.', true); }); });
  acao('reLigar', msgR, function () { return salvarRecup({ ativo: !ligada }).then(function (j) { msgR(j.recuperacao.ativo ? 'Recuperação por e-mail ligada para novos pedidos.' : 'Recuperação por e-mail desligada.', true); }); });
  function para(id) { var v = $(id).value.trim(); if (!v) throw new Error('Informe seu e-mail para receber o teste.'); return v; }
  acao('reTeste', msgR, function () {
    var e = para('rePara'); msgR('Enviando…', true);
    return salvarRecup().then(function () { return api('/recuperacao/enviar-teste', { para: e }); }).then(function (r) { msgR(r.ok ? (r.enviados > 1 ? r.enviados + ' e-mails de teste enviados, um de cada tipo.' : 'E-mail de teste enviado.') + ' Confira também a caixa de spam.' : r.erro, r.ok); });
  });

  acao('cpPrevia', msgC, function () {
    return api('/campanha/previa', campanha()).then(function (r) { $('cpPreviaAssunto').textContent = r.assunto; $('cpPreviaFrame').srcdoc = r.html; $('cpPreviaBox').hidden = false; msgC('', true); });
  });
  acao('cpTeste', msgC, function () {
    var b = campanha(); b.para = para('cpPara'); msgC('Enviando…', true);
    return api('/campanha/enviar-teste', b).then(function (r) { msgC(r.ok ? 'Teste enviado, igual ao que as pessoas vão receber. Confira também a caixa de spam.' : r.erro, r.ok); });
  });
  acao('cpEnviar', msgC, function () {
    var b = campanha(); b.total = contagem[b.publico];
    if (!b.assunto.trim() || !b.texto.trim()) throw new Error('Escreva o assunto e a mensagem.');
    if (!confirm('Enviar "' + b.assunto.trim() + '" para ' + b.total + (b.total === 1 ? ' pessoa' : ' pessoas') + ' (' + PUB[b.publico].toLowerCase() + ')?\n\nO que já saiu não pode ser desfeito.')) return null;
    return api('/campanhas', b).then(function (j) {
      ['cpAssunto', 'cpTexto', 'cpBtTexto', 'cpBtUrl'].forEach(function (id) { $(id).value = ''; }); $('cpPreviaBox').hidden = true;
      numeros(j); msgC('Campanha criada. Os e-mails saem aos poucos; acompanhe abaixo.', true);
    }).catch(function (e) { if (e.dados && e.dados.total != null) return api().then(function (j) { numeros(j); throw e; }); throw e; });
  });
  $('cpLista').addEventListener('click', function (ev) {
    var b = ev.target.closest('button[data-camp]'); if (!b) return;
    if (b.dataset.acao === 'cancelar' && !confirm('Cancelar esta campanha? Quem ainda não recebeu não vai receber.')) return;
    b.disabled = true;
    api('/campanhas/' + b.dataset.camp + '/' + b.dataset.acao, {}).then(numeros).catch(function (e) { b.disabled = false; msgC(e.message); });
  });

  api().then(function (j) { preencherConta(j.config); preencherRecup(j.recuperacao); numeros(j); }).catch(function (e) { msgS(e.message); msgR(e.message); });
  setInterval(function () { if (!document.hidden && !($('aba-email').hidden && $('aba-recuperacao').hidden)) api().then(numeros).catch(function () {}); }, 15000);
})();
