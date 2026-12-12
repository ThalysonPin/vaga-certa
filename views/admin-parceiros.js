/* Painel do superadmin: parceiros, relatório por UTM, conversões manuais e repasses. */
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
  function brl(v) { return 'R$ ' + Number(v || 0).toFixed(2).replace('.', ',').replace(/\B(?=(\d{3})+(?!\d))/g, '.'); }
  function diaBr(d) { var p = String(d || '').slice(0, 10).split('-'); return p.length === 3 ? p[2] + '/' + p[1] + '/' + p[0] : d; }
  function msg(id, t, ok) { var m = $(id); m.textContent = t; m.className = 'msg ' + (ok ? 'ok' : 'bad'); }
  function iso(d) { return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); }
  function periodo(tipo) {
    var h = new Date(); h.setHours(12, 0, 0, 0);
    var seg = new Date(h); seg.setDate(h.getDate() - ((h.getDay() + 6) % 7));
    if (tipo === 'semana') return [iso(seg), iso(h)];
    if (tipo === 'semana-passada') { var a = new Date(seg); a.setDate(seg.getDate() - 7); var b = new Date(seg); b.setDate(seg.getDate() - 1); return [iso(a), iso(b)]; }
    if (tipo === '30') { var c = new Date(h); c.setDate(h.getDate() - 29); return [iso(c), iso(h)]; }
    return ['', ''];
  }

  var dados = null;
  function filtros() {
    var q = new URLSearchParams();
    if ($('fDe').value) q.set('de', $('fDe').value);
    if ($('fAte').value) q.set('ate', $('fAte').value);
    if ($('fSource').value) q.set('source', $('fSource').value);
    if ($('fMedium').value) q.set('medium', $('fMedium').value);
    return q.toString();
  }
  function opcoes(sel, lista) {
    var atual = sel.value;
    sel.innerHTML = '<option value="">Todos</option>' + lista.map(function (x) { return '<option>' + esc(x) + '</option>'; }).join('');
    sel.value = lista.indexOf(atual) >= 0 ? atual : '';
  }
  function carregar() {
    return api('parceiros' + (filtros() ? '?' + filtros() : '')).then(function (d) {
      dados = d;
      $('pHoje').textContent = diaBr(d.hoje);
      var rel = d.relatorio, t = rel.totais;
      opcoes($('fSource'), rel.opcoes.sources.concat(rel.opcoes.sources.length ? ['(direto)'] : []));
      opcoes($('fMedium'), rel.opcoes.mediums);
      $('pStats').innerHTML = [['Visitas', t.visitas], ['Vendas', t.vendas], ['Estornos', t.estornos], ['Faturamento', brl(t.faturamento)], ['Comissão', brl(t.comissao)]]
        .map(function (x) { return '<div><b>' + esc(x[1]) + '</b><span>' + x[0] + '</span></div>'; }).join('');
      $('pPorSource').innerHTML = rel.porSource.length ? rel.porSource.map(function (s) {
        return '<tr><td><code>' + esc(s.source) + '</code></td><td>' + (esc(s.parceiro) || '<span class="small">sem parceiro</span>') + '</td><td class="num">' + s.visitas + '</td><td class="num">' + s.vendas + '</td><td class="num">' + s.estornos + '</td><td class="num">' + brl(s.faturamento) + '</td><td class="num">' + brl(s.comissao) + '</td></tr>';
      }).join('') : '<tr><td colspan="7" class="small">Nada no período.</td></tr>';
      $('pConvN').textContent = '(' + rel.itens.length + ')';
      $('pConv').innerHTML = rel.itens.length ? rel.itens.map(function (c) {
        var utm = '<code>' + esc(c.source || '(direto)') + '</code>' + (c.medium ? ' · ' + esc(c.medium) : '') + (c.campaign ? ' · ' + esc(c.campaign) : '');
        var orig = c.origem === 'manual' ? '<span class="tag tag--local">manual</span>' + (c.nota ? ' <span class="small">' + esc(c.nota) + '</span>' : '') : '<a href="/resultado/' + encodeURIComponent(c.pedido) + '" target="_blank" rel="noopener" class="small">pedido</a>';
        var sit = c.status === 'pago' ? '<span class="tag tag--pago">pago</span>' : '<span class="tag tag--bad">estornado</span>';
        var rm = c.origem === 'manual' ? '<button class="linkbtn" data-rm-conv="' + esc(c.id) + '">Remover</button>' : '';
        return '<tr><td class="num">' + diaBr(c.dia) + '</td><td>' + utm + '</td><td>' + esc(c.produto) + '</td><td class="num">' + brl(c.valor) + '</td><td class="num">' + brl(c.comissao) + '</td><td>' + sit + '</td><td>' + orig + '</td><td>' + rm + '</td></tr>';
      }).join('') : '<tr><td colspan="8" class="small">Nenhuma conversão no filtro.</td></tr>';

      $('pLista').innerHTML = d.parceiros.length ? d.parceiros.map(function (p) {
        return '<tr><td><b>' + esc(p.nome) + '</b></td><td><code>' + esc(p.usuario) + '</code></td><td>' + p.utms.map(function (u) { return '<code>' + esc(u) + '</code> <button class="linkbtn" data-link="' + esc(u) + '">copiar link</button>'; }).join('<br>') + '</td><td class="num">' + p.comissao + '%</td><td class="num"><b>' + (p.aReceber < 0 ? brl(-p.aReceber) + ' pago a mais' : brl(p.aReceber)) + '</b><br><span class="small">' + brl(p.comissaoTotal) + ' − ' + brl(p.repassado) + ' pagos</span></td><td>' + (p.ativo ? '<span class="tag tag--pago">acesso liberado</span>' : '<span class="tag tag--off">bloqueado</span>') + '</td><td><div class="row"><button class="linkbtn" data-edit="' + esc(p.id) + '">Editar</button><button class="linkbtn" data-ver="' + esc(p.utms.join(',')) + '">Filtrar</button><button class="linkbtn" data-del="' + esc(p.id) + '" style="color:#B42318">Apagar</button></div></td></tr>';
      }).join('') : '<tr><td colspan="7" class="small">Nenhum parceiro ainda. Crie o primeiro abaixo.</td></tr>';

      var rp = $('rParceiro'), atual = rp.value;
      rp.innerHTML = d.parceiros.map(function (p) { return '<option value="' + esc(p.id) + '">' + esc(p.nome) + (p.aReceber < 0 ? ' · pago a mais ' + brl(-p.aReceber) : ' · a receber ' + brl(p.aReceber)) + '</option>'; }).join('');
      if (atual) rp.value = atual;
      $('mSources').innerHTML = rel.opcoes.sources.map(function (s) { return '<option value="' + esc(s) + '">'; }).join('');
      var prod = $('mProduto'); if (!prod.options.length) prod.innerHTML = d.produtos.map(function (x) { return '<option>' + esc(x) + '</option>'; }).join('');
      if (!$('mDia').value) $('mDia').value = d.hoje;
      if (!$('rDia').value) $('rDia').value = d.hoje;
      $('mDia').max = d.hoje;

      $('mLista').innerHTML = d.manuais.length ? d.manuais.slice(0, 50).map(function (x) {
        return '<li><span class="num">' + diaBr(x.dia) + '</span><code>' + esc(x.source) + '</code>' + (x.medium ? '<span class="small">' + esc(x.medium) + '</span>' : '') + '<b class="num">' + brl(x.valor) + '</b><span class="small">' + esc(x.produto) + (x.nota ? ' · ' + esc(x.nota) : '') + '</span><span class="keys__act"><button class="linkbtn" data-rm-conv="' + esc(x.id) + '">Remover</button></span></li>';
      }).join('') : '<li class="keys__none">Nenhuma conversão manual.</li>';
      $('rLista').innerHTML = d.repasses.length ? d.repasses.slice(0, 50).map(function (x) {
        return '<li><span class="num">' + diaBr(x.dia) + '</span><b>' + esc(x.parceiro || '(parceiro apagado)') + '</b><b class="num">' + brl(x.valor) + '</b>' + (x.nota ? '<span class="small">' + esc(x.nota) + '</span>' : '') + '<span class="keys__act"><button class="linkbtn" data-rm-rep="' + esc(x.id) + '">Remover</button></span></li>';
      }).join('') : '<li class="keys__none">Nenhum repasse registrado.</li>';
    }).catch(function (e) { msg('pMsg', e.message, false); });
  }

  /* ------------------------------------------------------------ filtros -- */
  $('pFiltro').addEventListener('submit', function (e) { e.preventDefault(); carregar(); });
  document.querySelectorAll('[data-periodo]').forEach(function (b) {
    b.addEventListener('click', function () { var p = periodo(b.dataset.periodo); $('fDe').value = p[0]; $('fAte').value = p[1]; carregar(); });
  });

  /* ---------------------------------------------------------- parceiros -- */
  function limparForm() {
    $('pId').value = ''; $('pForm').reset(); $('pComissao').value = 50; $('pAtivo').checked = true;
    $('pFormTit').textContent = 'Novo parceiro'; $('pSalvar').textContent = 'Criar parceiro'; $('pCancelar').hidden = true;
    $('pSenhaDica').textContent = '(mínimo 8 caracteres)'; $('pSenha').required = true;
  }
  limparForm();
  $('pCancelar').addEventListener('click', limparForm);
  $('pForm').addEventListener('submit', function (e) {
    e.preventDefault();
    var id = $('pId').value;
    var body = { nome: $('pNome').value, usuario: $('pUsuario').value, utms: $('pUtms').value, comissao: Number($('pComissao').value), ativo: $('pAtivo').checked };
    if ($('pSenha').value) body.senha = $('pSenha').value;
    api('parceiros' + (id ? '/' + encodeURIComponent(id) : ''), { method: 'POST', body: body }).then(function (r) {
      msg('pMsg', (id ? 'Parceiro atualizado: ' : 'Parceiro criado: ') + r.parceiro.nome + '. Ele entra em ' + location.origin + '/parceiro com o usuário ' + r.parceiro.usuario + '.', true);
      limparForm(); carregar();
    }).catch(function (err) { msg('pMsg', err.message, false); });
  });

  document.addEventListener('click', function (e) {
    var t = e.target.closest('button'); if (!t || !dados) return;
    if (t.dataset.edit) {
      var p = dados.parceiros.filter(function (x) { return x.id === t.dataset.edit; })[0]; if (!p) return;
      $('pId').value = p.id; $('pNome').value = p.nome; $('pUsuario').value = p.usuario; $('pUtms').value = p.utms.join(', ');
      $('pComissao').value = p.comissao; $('pAtivo').checked = p.ativo; $('pSenha').value = ''; $('pSenha').required = false;
      $('pSenhaDica').textContent = '(deixe vazio para manter a atual)';
      $('pFormTit').textContent = 'Editar ' + p.nome; $('pSalvar').textContent = 'Salvar alterações'; $('pCancelar').hidden = false;
      $('pForm').scrollIntoView({ behavior: 'smooth', block: 'center' }); $('pNome').focus();
    } else if (t.dataset.del) {
      var q = dados.parceiros.filter(function (x) { return x.id === t.dataset.del; })[0]; if (!q) return;
      if (!confirm('Apagar o parceiro ' + q.nome + '? Ele perde o acesso e os repasses registrados para ele somem. As conversões continuam nos relatórios, sem parceiro.')) return;
      api('parceiros/' + encodeURIComponent(q.id), { method: 'DELETE' }).then(function () { msg('pMsg', 'Parceiro apagado.', true); carregar(); }).catch(function (err) { msg('pMsg', err.message, false); });
    } else if (t.dataset.ver) {
      var u = t.dataset.ver.split(',');
      $('fSource').value = u.length === 1 ? u[0] : ''; $('fMedium').value = '';
      carregar().then(function () { $('h-parc').scrollIntoView({ behavior: 'smooth' }); });
    } else if (t.dataset.link) {
      var link = location.origin + '/?utm_source=' + encodeURIComponent(t.dataset.link);
      (navigator.clipboard ? navigator.clipboard.writeText(link) : Promise.reject()).then(function () { msg('pMsg', 'Link copiado: ' + link, true); }, function () { prompt('Copie o link:', link); });
    } else if (t.dataset.rmConv) {
      if (!confirm('Remover esta conversão manual?')) return;
      api('conversoes/' + encodeURIComponent(t.dataset.rmConv), { method: 'DELETE' }).then(function () { msg('mMsg', 'Conversão removida.', true); carregar(); }).catch(function (err) { msg('mMsg', err.message, false); });
    } else if (t.dataset.rmRep) {
      if (!confirm('Remover este repasse? O valor volta para o saldo a receber do parceiro.')) return;
      api('repasses/' + encodeURIComponent(t.dataset.rmRep), { method: 'DELETE' }).then(function () { msg('rMsg', 'Repasse removido.', true); carregar(); }).catch(function (err) { msg('rMsg', err.message, false); });
    }
  });

  /* ----------------------------------------- conversão manual e repasse -- */
  $('mForm').addEventListener('submit', function (e) {
    e.preventDefault();
    api('conversoes', { method: 'POST', body: { dia: $('mDia').value, valor: Number($('mValor').value), source: $('mSource').value, medium: $('mMedium').value, campaign: $('mCampaign').value, produto: $('mProduto').value, nota: $('mNota').value } })
      .then(function (r) {
        var c = r.conversao;
        msg('mMsg', 'Conversão de ' + brl(c.valor) + ' adicionada em ' + c.source + '.', true);
        $('mValor').value = ''; $('mNota').value = ''; carregar();
      }).catch(function (err) { msg('mMsg', err.message, false); });
  });
  $('rForm').addEventListener('submit', function (e) {
    e.preventDefault();
    api('repasses', { method: 'POST', body: { parceiroId: $('rParceiro').value, dia: $('rDia').value, valor: Number($('rValor').value), nota: $('rNota').value } })
      .then(function (r) { msg('rMsg', 'Repasse de ' + brl(r.repasse.valor) + ' registrado.', true); $('rValor').value = ''; $('rNota').value = ''; carregar(); })
      .catch(function (err) { msg('rMsg', err.message, false); });
  });

  carregar();
})();
