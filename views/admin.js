(function () {
  'use strict';
  var $ = function (id) { return document.getElementById(id); };
  var H = { 'Content-Type': 'application/json', 'X-VC-Admin': '1' };
  var defaults = {}, TZ = 'America/Campo_Grande';
  function api(path, opts) {
    opts = opts || {};
    return fetch('/admin-secret/api/' + path, { method: opts.method || 'GET', headers: H, body: opts.body ? JSON.stringify(opts.body) : undefined, credentials: 'same-origin' })
      .then(function (r) {
        if (r.status === 401) { location.reload(); throw new Error('Sessão expirada'); }
        return r.json().then(function (j) { if (!r.ok) throw new Error(j.erro || ('Erro ' + r.status)); return j; });
      });
  }
  function say(t, ok) { var m = $('msg'); m.textContent = t; m.className = 'msg ' + (ok ? 'ok' : 'bad'); }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function dt(s) { try { return new Date(s).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short', timeZone: TZ }); } catch (_) { return s; } }

  function loadConfig() {
    return api('config').then(function (c) {
      defaults = c;
      $('model').value = c.model; $('temperature').value = c.temperature; $('maxTokens').value = c.maxTokens;
      $('systemPrompt').value = c.systemPrompt; $('aiEnabled').checked = !!c.aiEnabled;
      renderKeys(c.chaves || []);
      var pv = document.querySelector('input[name=prov][value="' + c.provedorIA + '"]'); if (pv) pv.checked = true;
      $('anthropicModelo').value = c.anthropicModelo || ''; $('anthropicEsforco').value = c.anthropicEsforco || 'medium';
      $('anthropicKeyInfo').textContent = c.anthropicKeyMasked
        ? 'Chave ativa (' + c.anthropicKeyFonte + '): ' + c.anthropicKeyMasked + (c.anthropicPausadaAte ? ' · pausada até ' + dt(c.anthropicPausadaAte) + ' (recusada: sem crédito ou inválida)' : '')
        : 'Nenhuma chave salva.';
      $('provInfo').textContent = 'Agora quem escreve é a ' + (c.provedorIA === 'anthropic' ? 'Anthropic (' + (c.anthropicModelo || '') + ')' : 'OpenRouter (' + (c.model || '') + ')') + (c.iaNoAr ? '.' : ', mas a IA está fora do ar (desligada, sem chave ou chave pausada): o site usa o gerador local.') +
        ' A foto profissional do currículo bônus é sempre feita pela OpenRouter, porque a API do Claude lê imagens mas não gera.';
      var r = document.querySelector('input[name=pm][value="' + c.paymentMode + '"]'); if (r) r.checked = true;
      var e = document.querySelector('input[name=aenv][value="' + c.asaasEnv + '"]'); if (e) e.checked = true;
      $('asaasKeyInfo').textContent = c.asaasKeyMasked ? 'Chave ativa (' + c.asaasKeyFonte + '): ' + c.asaasKeyMasked : 'Nenhuma chave salva.';
      var warn = $('asaasWarn');
      warn.hidden = !(c.asaasKeyAmbiente && c.asaasKeyAmbiente !== c.asaasEnv);
      warn.textContent = 'A chave salva é de ' + (c.asaasKeyAmbiente === 'producao' ? 'produção' : 'sandbox') + ', mas o ambiente escolhido é ' + (c.asaasEnv === 'producao' ? 'produção' : 'sandbox') + '.';
      var err = c.asaasUltimoErro;
      if (err && !$('asaasMsg').textContent) sayA('Último erro ao gerar Pix (' + dt(err.em) + '): ' + err.msg);
      var of = c.oferta || {};
      $('ofertaFim').value = c.ofertaFim || ''; $('ofertaNome').value = c.ofertaNome || ''; $('ofertaManter').checked = !!c.ofertaManter;
      var va = c.precoAntigo; $('antigoInfo').hidden = !va;
      if (va) $('antigoInfo').textContent = 'Quem gerou o resultado até ' + dt(va.ate) + ' continua com o preço antigo, ' + brl(va.por) + ', sem prazo.';
      $('retencaoDias').value = c.retencaoDias || 90;
      $('promoInfo').textContent = of.promo ? 'No ar: a página cobra ' + brl(of.por) + (of.fim ? ' até ' + of.fim.split('-').reverse().join('/') + (of.garantido ? ' como ' + (of.nome || 'promoção') + '. Depois, o preço continua o mesmo.' : '.') : of.promo && c.ofertaManter && c.ofertaFim ? '. A data da promoção já passou e o preço foi mantido.' : ' e diz que o desconto acaba em breve.') : 'Sem desconto agora: a página cobra ' + brl(of.por) + '.';
      var pr = c.preco || {};
      $('precoPor').value = pr.por != null ? Number(pr.por).toFixed(2) : '';
      $('precoDe').value = pr.de != null ? Number(pr.de).toFixed(2) : '';
      calcPct();
      renderUpsell(c.upsell || {}, c.upsellNoAr);
      var w = String(c.suporteWhatsapp || '').replace(/^55/, '');
      $('suporteWhatsapp').value = w.length >= 10 ? '(' + w.slice(0, 2) + ') ' + w.slice(2, w.length - 4) + '-' + w.slice(-4) : w;
      $('importarAtivo').checked = !!c.importarAtivo;
      $('googleVerificacao').value = c.googleVerificacao || '';
      $('fotoIA').checked = !!c.fotoIA; $('fotoIAModelo').value = c.fotoIAModelo || '';
      $('fotoIAInfo').textContent = 'Quem manda foto no quiz ganha um terceiro currículo com a foto refeita por IA. Cada foto gerada é cobrada na OpenRouter. ' + (c.fotoIANoAr ? 'Está no ar.' : c.fotoIA ? 'Ligado, mas fora do ar: a IA está desligada ou sem chave.' : 'Desligado.');
      renderDepoimento(c.depoimento || {}, c.depoimentoNoAr);
      $('resNum').value = (c.resultado || {}).numero || ''; $('resTxt').value = (c.resultado || {}).texto || '';
      $('metaInfo').textContent = !c.meta.pixel ? 'Meta: Pixel desligado (falta META_PIXEL_ID no servidor).' :
        'Meta: Pixel ' + c.meta.pixel + ' ligado. API de Conversões ' + (c.meta.api ? 'ligada: ' + c.meta.enviados + ' evento(s) aceito(s) desde que o servidor iniciou' +
          (c.meta.ultimo ? ', último em ' + dt(c.meta.ultimo) : '') + '.' + (c.meta.teste ? ' Modo de teste ligado: apague META_TEST_EVENT_CODE ao terminar.' : '') + (c.meta.erro ? ' Último erro: ' + c.meta.erro : '')
          : 'desligada (falta META_CAPI_ACCESS_TOKEN no servidor).');
      $('siteInfo').textContent = c.importarNoAr ? '“Enviar meu currículo” está no ar.' : (c.importarPausa ? '“Enviar meu currículo” pausado até ' + dt(c.importarPausa.ate) + ' (' + c.importarPausa.motivo + '). Coloque crédito e clique em Salvar para religar.' : c.importarAtivo ? '“Enviar meu currículo” está ligado, mas fora do ar: a IA está desligada ou sem chave.' : '“Enviar meu currículo” está desligado: todos vão para o quiz.');
      $('whUrl').value = c.webhookUrl || ''; $('whToken').value = c.asaasWebhookToken || '';
      $('abWhUrl').value = c.abacateWebhookUrl || ''; $('abWhSecret').value = c.abacateWebhookSecret || '';
      $('abacateKeyInfo').textContent = c.abacateKeyMasked
        ? 'Chave ativa (' + c.abacateKeyFonte + '): ' + c.abacateKeyMasked + (c.abacateAmbiente === 'producao' ? ' · produção, cobra de verdade' : (c.abacateAmbiente === 'sandbox' ? ' · modo teste, não cobra' : ''))
        : 'Nenhuma chave salva.';
      if (c.abacateUltimoErro && !$('abacateMsg').textContent) sayAb('Último erro ao gerar Pix (' + dt(c.abacateUltimoErro.em) + '): ' + c.abacateUltimoErro.msg);
      (c.gateways || []).forEach(function (g) { var el = document.querySelector('input[name=pm][value="' + g.id + '"]'); if (el) el.closest('label').title = g.pronto ? '' : 'Salve a chave ' + g.doNome + ' primeiro'; });
    });
  }
  /* Chaves da OpenRouter: lista, saldo, ordem e remoção. */
  var saldos = {};
  function usd(n) { return 'US$ ' + Number(n).toFixed(2).replace('.', ','); }
  function renderKeys(list) {
    var ul = $('keyList');
    if (!list.length) { ul.innerHTML = '<li class="keys__none">Nenhuma chave. Sem chave, o site usa o gerador local e o “Enviar meu currículo” some.</li>'; return; }
    ul.innerHTML = list.map(function (k, i) {
      var s = saldos[k.id], st = '';
      if (k.pausadaAte) st = '<span class="tag tag--off">Pausada até ' + esc(dt(k.pausadaAte)) + '</span>';
      else if (s && !s.ok) st = '<span class="tag tag--bad">' + esc(s.erro) + '</span>';
      else if (s && s.restante != null) st = '<span class="tag ' + (s.restante < 0.5 ? 'tag--bad' : 'tag--pago') + '">Restam ' + usd(s.restante) + (s.limite != null ? ' de ' + usd(s.limite) : '') + '</span>';
      else if (s && s.ok) st = '<span class="tag tag--pago">Sem limite · usado ' + usd(s.usado || 0) + '</span>';
      return '<li><span class="keys__n">' + (i + 1) + '</span><code>' + esc(k.mask) + '</code><span class="small">' + esc(k.fonte) + '</span>' + st +
        '<span class="keys__act">' + (i > 0 && k.fonte === 'painel' ? '<button type="button" class="linkbtn" data-up="' + k.id + '">Usar primeiro</button>' : '') +
        (k.fonte === 'painel' ? '<button type="button" class="linkbtn" data-rm="' + k.id + '">Remover</button>' : '') + '</span></li>';
    }).join('');
  }
  function loadSaldos() {
    $('keyInfo').textContent = 'Consultando saldo na OpenRouter…';
    return api('chaves').then(function (r) {
      (r.chaves || []).forEach(function (x) { saldos[x.id] = x; });
      renderKeys(defaults.chaves || []);
      $('keyInfo').textContent = 'O site usa a primeira chave da lista. Se ela ficar sem crédito ou for recusada, pula para a próxima na hora e tenta a primeira de novo depois de 1 hora.';
    }).catch(function (e) { $('keyInfo').textContent = e.message; });
  }
  $('saldoKeys').addEventListener('click', loadSaldos);
  $('addKey').addEventListener('click', function () {
    var k = $('apiKey').value.trim(); if (!k) { say('Cole a chave no campo antes de adicionar.'); return; }
    api('config', { method: 'POST', body: { apiKey: k } }).then(function () { $('apiKey').value = ''; return loadConfig(); }).then(loadSaldos)
      .then(function () { say('Chave adicionada.', true); }).catch(function (e) { say(e.message); });
  });
  $('keyList').addEventListener('click', function (ev) {
    var rm = ev.target.closest('[data-rm]'), up = ev.target.closest('[data-up]');
    if (rm && confirm('Remover esta chave do painel?')) api('config', { method: 'POST', body: { removerChave: rm.dataset.rm } }).then(loadConfig).then(function () { say('Chave removida.', true); }).catch(function (e) { say(e.message); });
    if (up) api('config', { method: 'POST', body: { subirChave: up.dataset.up } }).then(loadConfig).then(function () { say('Ordem salva.', true); }).catch(function (e) { say(e.message); });
  });

  function save(extra) {
    var body = Object.assign({
      model: $('model').value, temperature: $('temperature').value, maxTokens: $('maxTokens').value,
      systemPrompt: $('systemPrompt').value, aiEnabled: $('aiEnabled').checked,
      anthropicModelo: $('anthropicModelo').value, anthropicEsforco: $('anthropicEsforco').value
    }, extra || {});
    if ($('apiKey').value.trim()) body.apiKey = $('apiKey').value.trim();
    return api('config', { method: 'POST', body: body }).then(function () { $('apiKey').value = ''; return loadConfig(); });
  }

  $('save').addEventListener('click', function () { save().then(function () { say('Configurações salvas.', true); }).catch(function (e) { say(e.message); }); });
  $('test').addEventListener('click', function () {
    say('Testando…', true);
    save().then(function () { return api('testar', { method: 'POST' }); })
      .then(function (r) { say('Conectado (' + r.provedor + '). Modelo ' + r.modelo + ' respondeu em ' + r.ms + ' ms.', true); })
      .catch(function (e) { say('Falhou: ' + e.message); });
  });
  function sayProv(t, ok) { var m = $('provMsg'); m.textContent = t; m.className = 'msg ' + (ok ? 'ok' : 'bad'); }
  document.querySelectorAll('input[name=prov]').forEach(function (r) {
    r.addEventListener('change', function () {
      api('config', { method: 'POST', body: { provedorIA: r.value } }).then(loadConfig)
        .then(function () { sayProv('Provedor: ' + (r.value === 'anthropic' ? 'Anthropic' : 'OpenRouter') + '. Use “Testar conexão” para conferir.', true); })
        .catch(function (e) { sayProv(e.message); loadConfig(); });
    });
  });
  $('saveAnthropicKey').addEventListener('click', function () {
    var k = $('anthropicKey').value.trim(); if (!k) { sayProv('Cole a chave no campo antes de salvar.'); return; }
    api('config', { method: 'POST', body: { anthropicKey: k } }).then(function () { $('anthropicKey').value = ''; return loadConfig(); })
      .then(function () { sayProv('Chave da Anthropic salva. Escolha “Anthropic” acima para usá-la.', true); }).catch(function (e) { sayProv(e.message); });
  });
  $('clearAnthropicKey').addEventListener('click', function () {
    if (!confirm('Apagar a chave da Anthropic do painel? Se ela estiver em uso, o site volta para a OpenRouter.')) return;
    api('config', { method: 'POST', body: { clearAnthropicKey: true } }).then(loadConfig)
      .then(function () { sayProv('Chave da Anthropic apagada.', true); }).catch(function (e) { sayProv(e.message); });
  });
  $('resetPrompt').addEventListener('click', function () { $('systemPrompt').value = defaults.defaultPrompt || ''; say('Prompt padrão restaurado no campo. Clique em Salvar para aplicar.', true); });
  $('clearKey').addEventListener('click', function () {
    if (!confirm('Apagar a chave salva no painel?')) return;
    save({ clearKey: true }).then(function () { say('Chaves do painel apagadas.', true); }).catch(function (e) { say(e.message); });
  });
  document.querySelectorAll('input[name=pm]').forEach(function (r) {
    r.addEventListener('change', function () {
      var nomes = { desligado: 'desligado', teste: 'teste (libera sem cobrar)', abacatepay: 'Pix pela AbacatePay', asaas: 'Pix pelo Asaas' };
      api('config', { method: 'POST', body: { paymentMode: r.value } })
        .then(function () { sayPm('Pagamento: ' + nomes[r.value] + '.', true); })
        .catch(function (e) { sayPm(e.message); loadConfig(); });
    });
  });

  /* ------------------------------------------------------------- preço -- */
  function brl(v) { return 'R$ ' + Number(v || 0).toFixed(2).replace('.', ','); }
  function num(id) { var v = parseFloat($(id).value); return isFinite(v) ? v : NaN; }
  function calcPct() {
    var por = num('precoPor'), de = num('precoDe');
    $('precoPct').value = por > 0 && de > por ? Math.round((1 - por / de) * 100) : (por > 0 && de > 0 ? 0 : '');
  }
  $('precoPor').addEventListener('input', calcPct);
  $('precoDe').addEventListener('input', calcPct);
  $('precoPct').addEventListener('input', function () {
    var de = num('precoDe'), pct = num('precoPct');
    if (de > 0 && pct >= 0 && pct < 100) $('precoPor').value = (Math.round(de * (1 - pct / 100) * 100) / 100).toFixed(2);
  });
  $('savePreco').addEventListener('click', function () {
    var m = $('precoMsg');
    api('config', { method: 'POST', body: { preco: { por: num('precoPor'), de: num('precoDe') } } }).then(loadConfig)
      .then(function () { m.textContent = 'Preço salvo: ' + brl(num('precoPor')) + ' (de ' + brl(num('precoDe')) + ', ' + ($('precoPct').value || 0) + '% de desconto).'; m.className = 'msg ok'; })
      .catch(function (e) { m.textContent = e.message; m.className = 'msg bad'; });
  });

  $('saveSite').addEventListener('click', function () {
    var m = $('siteMsg');
    api('config', { method: 'POST', body: { googleVerificacao: $('googleVerificacao').value, suporteWhatsapp: $('suporteWhatsapp').value, importarAtivo: $('importarAtivo').checked, fotoIA: $('fotoIA').checked, fotoIAModelo: $('fotoIAModelo').value, resultado: { numero: $('resNum').value, texto: $('resTxt').value } } }).then(loadConfig)
      .then(function () { m.textContent = 'Salvo.'; m.className = 'msg ok'; })
      .catch(function (e) { m.textContent = e.message; m.className = 'msg bad'; });
  });

  $('savePromo').addEventListener('click', function () {
    var m = $('promoMsg');
    api('config', { method: 'POST', body: { ofertaFim: $('ofertaFim').value || '', ofertaNome: $('ofertaNome').value, ofertaManter: $('ofertaManter').checked } }).then(loadConfig)
      .then(function () { m.textContent = 'Oferta salva.'; m.className = 'msg ok'; })
      .catch(function (e) { m.textContent = e.message; m.className = 'msg bad'; });
  });

  /* ------------------------------------------------------------ upsell -- */
  function kb(n) { return n > 1048576 ? (n / 1048576).toFixed(1).replace('.', ',') + ' MB' : Math.max(1, Math.round(n / 1024)) + ' KB'; }
  function sayU(t, ok) { var m = $('upMsg'); m.textContent = t; m.className = 'msg ' + (ok ? 'ok' : 'bad'); }
  function renderUpsell(u, noAr) {
    $('upAtivo').checked = !!u.ativo; $('upTitulo').value = u.titulo || ''; $('upDescricao').value = u.descricao || '';
    $('upPreco').value = u.preco || ''; $('upPrecoDe').value = u.precoDe || '';
    var st = $('upStatus');
    var prontos = (u.ebooks || []).filter(function (e) { return e.ok; }).length;
    st.textContent = noAr ? 'No ar' : (!u.ativo ? 'Desligado' : (!prontos ? 'Falta enviar os PDFs' : 'Falta o preço'));
    st.className = 'tag ' + (noAr ? 'tag--pago' : 'tag--off');
    var im = u.imagem, url = defaults.upsellImagem;
    $('upImgPrev').innerHTML = url ? '<img src="' + esc(url) + '" alt="Arte da oferta">' : '<span class="small">Sem imagem</span>';
    $('upImgInfo').textContent = url ? 'Enviada: ' + (im.nome || 'imagem') + ' (' + (im.largura && im.altura ? im.largura + ' × ' + im.altura + ', ' : '') + kb(im.tamanho || 0) + ').' : 'Aparece no topo da oferta. Use uma imagem horizontal, como 1200 × 675 (16:9). JPG, PNG ou WebP.';
    $('upImgBtn').textContent = url ? 'Trocar imagem' : 'Enviar imagem';
    $('upImgDel').hidden = !url;
    $('ebooks').innerHTML = (u.ebooks || []).map(function (e, i) {
      var n = i + 1;
      return '<div class="ebook"><span class="ebook__n">' + n + '</span>' +
        '<div class="vc-field" style="margin:0"><label class="sr-only" for="ebT' + n + '">Título do e-book ' + n + '</label><input class="vc-input" id="ebT' + n + '" data-titulo="' + n + '" maxlength="120" placeholder="Título do e-book ' + n + '" value="' + esc(e.titulo) + '"></div>' +
        (e.ok ? '<button class="vc-btn vc-btn--ghost vc-btn--sm" type="button" data-del="' + n + '">Remover PDF</button>' : '<span></span>') +
        '<div class="ebook__file">' +
          (e.ok ? '<span class="small">PDF enviado: ' + esc(e.nome || 'arquivo') + ' (' + kb(e.tamanho || 0) + ')</span>' : '<span class="small">Nenhum PDF enviado.</span>') +
          '<label class="vc-btn vc-btn--sm" style="cursor:pointer">' + (e.ok ? 'Trocar PDF' : 'Enviar PDF') + '<input type="file" accept="application/pdf,.pdf" data-up="' + n + '" hidden></label>' +
          '<progress max="100" value="0" id="ebP' + n + '" hidden></progress>' +
        '</div></div>';
    }).join('');
  }
  function uploadEbook(n, file) {
    var CH = 1.5 * 1024 * 1024, off = 0, bar = $('ebP' + n);
    if (!/\.pdf$/i.test(file.name) && file.type !== 'application/pdf') { sayU('Envie um arquivo PDF.'); return; }
    if (file.size > 80 * 1024 * 1024) { sayU('O PDF passa de 80 MB.'); return; }
    bar.hidden = false; sayU('Enviando ' + file.name + '…', true);
    function next() {
      var part = file.slice(off, off + CH);
      return fetch('/admin-secret/api/upsell/ebook/' + n + '?offset=' + off + '&total=' + file.size + '&nome=' + encodeURIComponent(file.name), {
        method: 'POST', headers: { 'X-VC-Admin': '1', 'Content-Type': 'application/octet-stream' }, body: part, credentials: 'same-origin'
      }).then(function (r) { return r.json().then(function (j) { if (!r.ok) throw new Error(j.erro || ('Erro ' + r.status)); return j; }); })
        .then(function (j) {
          off = j.recebido; bar.value = Math.round(off / file.size * 100);
          if (off < file.size) return next();
          sayU('E-book ' + n + ' enviado.', true); return loadConfig();
        });
    }
    next().catch(function (e) { bar.hidden = true; sayU('Falhou: ' + e.message); });
  }
  /* A imagem é reduzida no navegador (máx. 1600 px) para caber no limite de 2 MB do servidor. */
  function prepararImagem(file, refazer) {
    return new Promise(function (ok, falha) {
      var img = new Image(), src = URL.createObjectURL(file);
      img.onload = function () {
        URL.revokeObjectURL(src);
        var MAX = 1600, s = Math.min(1, MAX / Math.max(img.naturalWidth, img.naturalHeight));
        var w = Math.round(img.naturalWidth * s), h = Math.round(img.naturalHeight * s);
        if (!refazer && s === 1 && file.size <= 1.4 * 1024 * 1024 && /^image\/(jpeg|png|webp)$/.test(file.type)) return ok({ blob: file, w: w, h: h });
        var c = document.createElement('canvas'); c.width = w; c.height = h;
        c.getContext('2d').drawImage(img, 0, 0, w, h);
        var tenta = function (tipo, q, depois) {
          c.toBlob(function (b) { if (b && b.type === tipo && b.size <= 1.5 * 1024 * 1024) ok({ blob: b, w: w, h: h }); else depois(); }, tipo, q);
        };
        tenta('image/webp', 0.86, function () { tenta('image/jpeg', 0.85, function () { tenta('image/jpeg', 0.7, function () { falha(new Error('A imagem ficou grande demais. Tente uma menor.')); }); }); });
      };
      img.onerror = function () { URL.revokeObjectURL(src); falha(new Error('Não consegui abrir essa imagem. Use JPG, PNG ou WebP.')); };
      img.src = src;
    });
  }
  /* Arte dos e-books e print do depoimento: mesmo envio. `refazer` redesenha a imagem e tira os dados escondidos da foto. */
  function ligarImagem(o) {
    $(o.campo).addEventListener('change', function (ev) {
      var file = ev.target.files[0]; ev.target.value = '';
      if (!file) return;
      if (!/^image\//.test(file.type)) { o.diz('Envie uma imagem JPG, PNG ou WebP.'); return; }
      o.diz('Enviando a imagem…', true);
      prepararImagem(file, o.refazer).then(function (r) {
        return fetch('/admin-secret/api/' + o.rota + '?w=' + r.w + '&h=' + r.h + '&nome=' + encodeURIComponent(file.name), {
          method: 'POST', headers: { 'X-VC-Admin': '1', 'Content-Type': 'application/octet-stream' }, body: r.blob, credentials: 'same-origin'
        }).then(function (res) { return res.json().then(function (j) { if (!res.ok) throw new Error(j.erro || ('Erro ' + res.status)); return j; }); });
      }).then(loadConfig).then(function () { o.diz('Imagem enviada. Ela já aparece na oferta.', true); })
        .catch(function (e) { o.diz('Falhou: ' + e.message); });
    });
    $(o.apagar).addEventListener('click', function () {
      if (!confirm(o.pergunta)) return;
      api(o.rota, { method: 'DELETE' }).then(loadConfig).then(function () { o.diz('Imagem removida.', true); }).catch(function (e) { o.diz(e.message); });
    });
  }
  function sayDep(t, ok) { var m = $('depMsg'); m.textContent = t; m.className = 'msg ' + (ok ? 'ok' : 'bad'); }
  function renderDepoimento(d, noAr) {
    var im = noAr && d.imagem;
    $('depPrev').innerHTML = im ? '<img src="' + esc(noAr.url) + '" alt="Print do depoimento" style="object-fit:contain">' : '<span class="small">Sem print</span>';
    $('depInfo').textContent = im ? 'No ar: ' + (im.nome || 'imagem') + ' (' + im.largura + ' × ' + im.altura + ').' : 'Aparece no fim da oferta, para quem ainda não pagou. JPG, PNG ou WebP.';
    $('depBtn').textContent = im ? 'Trocar print' : 'Enviar print';
    $('depDel').hidden = !im; $('depTxt').value = (d && d.texto) || '';
  }
  ligarImagem({ campo: 'upImg', apagar: 'upImgDel', rota: 'upsell/imagem', diz: sayU, pergunta: 'Remover a arte da oferta?' });
  ligarImagem({ campo: 'depImg', apagar: 'depDel', rota: 'depoimento/imagem', diz: sayDep, pergunta: 'Remover o print do depoimento?', refazer: true });
  $('depSave').addEventListener('click', function () {
    api('config', { method: 'POST', body: { depoimento: { texto: $('depTxt').value } } }).then(loadConfig).then(function () { sayDep('Texto salvo.', true); }).catch(function (e) { sayDep(e.message); });
  });
  $('ebooks').addEventListener('change', function (ev) {
    var n = ev.target.dataset.up; if (n && ev.target.files[0]) uploadEbook(n, ev.target.files[0]);
  });
  $('ebooks').addEventListener('click', function (ev) {
    var n = ev.target.dataset.del; if (!n) return;
    if (!confirm('Remover o PDF do e-book ' + n + '? Quem já comprou deixa de conseguir baixar este arquivo.')) return;
    api('upsell/ebook/' + n, { method: 'DELETE' }).then(loadConfig).then(function () { sayU('PDF removido.', true); }).catch(function (e) { sayU(e.message); });
  });
  $('saveUp').addEventListener('click', function () {
    var titulos = [1, 2, 3].map(function (n) { var el = $('ebT' + n); return el ? el.value : ''; });
    api('config', { method: 'POST', body: { upsell: { ativo: $('upAtivo').checked, titulo: $('upTitulo').value, descricao: $('upDescricao').value, preco: $('upPreco').value || 0, precoDe: $('upPrecoDe').value || 0, titulos: titulos } } })
      .then(loadConfig).then(function () { sayU('Upsell salvo.', true); }).catch(function (e) { sayU(e.message); });
  });

  function sayPm(t, ok) { var m = $('pmMsg'); m.textContent = t; m.className = 'msg ' + (ok ? 'ok' : 'bad'); }
  function sayAb(t, ok) { var m = $('abacateMsg'); m.textContent = t; m.className = 'msg ' + (ok ? 'ok' : 'bad'); }
  function saveAbacate(extra) {
    var body = Object.assign({}, extra || {});
    if ($('abacateKey').value.trim()) body.abacateKey = $('abacateKey').value.trim();
    return api('config', { method: 'POST', body: body }).then(function () { $('abacateKey').value = ''; return loadConfig(); });
  }
  $('saveAbacate').addEventListener('click', function () { saveAbacate().then(function () { sayAb('AbacatePay salva.', true); }).catch(function (e) { sayAb(e.message); }); });
  $('testAbacate').addEventListener('click', function () {
    sayAb('Testando…', true);
    saveAbacate().then(function () { return api('abacatepay/testar', { method: 'POST' }); })
      .then(function (r) {
        var amb = r.ambiente === 'producao' ? 'produção' : (r.ambiente === 'sandbox' ? 'modo teste' : 'ambiente desconhecido');
        sayAb('Conectado à AbacatePay (' + amb + ')' + (r.loja ? ', loja ' + r.loja : '') + ' em ' + r.ms + ' ms.', true);
      })
      .catch(function (e) { sayAb('Falhou: ' + e.message); });
  });
  $('clearAbacate').addEventListener('click', function () {
    if (!confirm('Apagar a chave da AbacatePay salva no painel?')) return;
    saveAbacate({ clearAbacateKey: true }).then(function () { sayAb('Chave da AbacatePay apagada.', true); }).catch(function (e) { sayAb(e.message); });
  });
  $('genAbSecret').addEventListener('click', function () {
    if ($('abWhSecret').value && !confirm('Gerar um novo secret? Você vai precisar recriar o webhook na AbacatePay com o secret novo.')) return;
    saveAbacate({ gerarAbacateSecret: true }).then(function () { sayAb('Secret gerado. Copie e cole no webhook da AbacatePay.', true); }).catch(function (e) { sayAb(e.message); });
  });

  function sayA(t, ok) { var m = $('asaasMsg'); m.textContent = t; m.className = 'msg ' + (ok ? 'ok' : 'bad'); }
  function saveAsaas(extra) {
    var env = document.querySelector('input[name=aenv]:checked');
    var body = Object.assign({ asaasEnv: env ? env.value : 'sandbox' }, extra || {});
    if ($('asaasKey').value.trim()) body.asaasKey = $('asaasKey').value.trim();
    return api('config', { method: 'POST', body: body }).then(function () { $('asaasKey').value = ''; return loadConfig(); });
  }
  $('saveAsaas').addEventListener('click', function () { saveAsaas().then(function () { sayA('Asaas salvo.', true); }).catch(function (e) { sayA(e.message); }); });
  $('testAsaas').addEventListener('click', function () {
    sayA('Testando…', true);
    saveAsaas().then(function () { return api('asaas/testar', { method: 'POST' }); })
      .then(function (r) {
        var amb = r.ambiente === 'producao' ? 'produção' : 'sandbox';
        if (r.chavesPix === 0) return sayA('Conectado ao Asaas (' + amb + '), mas a conta não tem chave Pix ativa. Cadastre uma em Pix → Minhas chaves no Asaas, senão o Pix não é gerado.');
        sayA('Conectado ao Asaas (' + amb + ') em ' + r.ms + ' ms' + (r.chavesPix ? '. Chave Pix ativa: ok.' : '.'), true);
      })
      .catch(function (e) { sayA('Falhou: ' + e.message); });
  });
  $('clearAsaas').addEventListener('click', function () {
    if (!confirm('Apagar a chave do Asaas salva no painel?')) return;
    saveAsaas({ clearAsaasKey: true }).then(function () { sayA('Chave do Asaas apagada.', true); }).catch(function (e) { sayA(e.message); });
  });
  $('genToken').addEventListener('click', function () {
    if ($('whToken').value && !confirm('Gerar um novo token? Você vai precisar atualizar o token no webhook do Asaas.')) return;
    saveAsaas({ gerarWebhookToken: true }).then(function () { sayA('Token gerado. Copie e cole no webhook do Asaas.', true); }).catch(function (e) { sayA(e.message); });
  });
  document.querySelectorAll('input[name=aenv]').forEach(function (r) { r.addEventListener('change', function () { saveAsaas().then(function () { sayA('Ambiente: ' + (r.value === 'producao' ? 'produção' : 'sandbox') + '.', true); }); }); });
  document.addEventListener('click', function (ev) {
    var b = ev.target.closest('[data-copy]'); if (!b) return;
    var el = $(b.dataset.copy); el.select();
    (navigator.clipboard ? navigator.clipboard.writeText(el.value) : Promise.reject()).then(function () { b.textContent = 'Copiado'; setTimeout(function () { b.textContent = 'Copiar'; }, 1500); }).catch(function () { document.execCommand('copy'); });
  });

  var pagina = 1;
  // Origem da venda: utm_source / utm_medium (e a campanha, se houver). Sem UTM = acesso direto.
  function utmCell(u) {
    if (!u || !u.source) return '<span class="small">Direto</span>';
    return '<div class="utm"><b>' + esc(u.source) + '</b>' + (u.medium ? '<div class="small">' + esc(u.medium) + '</div>' : '') + (u.campaign ? '<div class="small">' + esc(u.campaign) + '</div>' : '') + '</div>';
  }
  function pager(d) {
    $('pager').hidden = d.paginas <= 1;
    $('pgInfo').textContent = 'Página ' + d.pagina + ' de ' + d.paginas + ' · ' + d.filtrados + (d.filtrados === 1 ? ' resultado' : ' resultados');
    $('pgPrev').disabled = d.pagina <= 1; $('pgNext').disabled = d.pagina >= d.paginas;
  }
  // Período da lista: dias no horário de Campo Grande. "Escolher datas" aceita só uma das pontas.
  var periodo = 'tudo', pedido = 0;
  function somaDias(d, n) { var x = new Date(d + 'T12:00:00Z'); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); }
  function diaBr(d) { return d.split('-').reverse().join('/'); }
  function intervalo(p) {
    var h = new Intl.DateTimeFormat('en-CA', { timeZone: TZ }).format(new Date()), o = somaDias(h, -1);
    return p === 'hoje' ? [h, h] : p === 'ontem' ? [o, o] : p === '7' ? [somaDias(h, -6), h] : p === '30' ? [somaDias(h, -29), h] : p === 'mes' ? [h.slice(0, 8) + '01', h]
      : p === 'pers' ? [$('rsDe').value, $('rsAte').value] : ['', ''];
  }
  function periodoTexto(iv) {
    return !iv[0] && !iv[1] ? '' : iv[0] === iv[1] ? 'em ' + diaBr(iv[0]) : iv[0] && iv[1] ? 'de ' + diaBr(iv[0]) + ' a ' + diaBr(iv[1]) : iv[0] ? 'desde ' + diaBr(iv[0]) : 'até ' + diaBr(iv[1]);
  }
  function perfis(r) {
    return (r.linkedin || []).map(function (l) {
      var nome = l.texto.replace(/^linkedin\.com\//, '');
      return '<div class="rs-li">' + (l.url ? '<a href="' + esc(l.url) + '" target="_blank" rel="noopener noreferrer">' + esc(nome) + '</a>' : esc(nome)) + (l.analise ? '<div class="small">Pediu a análise</div>' : '') + '</div>';
    }).join('') + (r.instagram ? '<div class="rs-li"><a href="https://www.instagram.com/' + encodeURIComponent(r.instagram) + '/" target="_blank" rel="noopener noreferrer">@' + esc(r.instagram) + '</a><div class="small">Instagram</div></div>' : '') || '<span class="small">' + (r.pago && !r.apagado ? 'Não informou' : '·') + '</span>';
  }
  function loadRows() {
    var q = $('busca').value.trim(), st = $('fStatus').value;
    var iv = intervalo(periodo), base = $('fData').value, esta = ++pedido;
    $('rsErro').textContent = iv[0] && iv[1] && iv[0] > iv[1] ? 'A data inicial precisa ser antes da final.' : '';
    if ($('rsErro').textContent) return Promise.resolve();
    var qs = '?pagina=' + pagina + (q ? '&q=' + encodeURIComponent(q) : '') + (st ? '&status=' + st : '') + (base ? '&data=' + base : '') + (iv[0] ? '&de=' + iv[0] : '') + (iv[1] ? '&ate=' + iv[1] : '');
    var filtrou = !!(q || st || base || iv[0] || iv[1]), quando = periodoTexto(iv);
    return api('resultados' + qs).then(function (d) {
      if (esta !== pedido) return; // já saiu outra busca depois desta
      $('rsLimpar').hidden = !filtrou && periodo === 'tudo';
      $('rsPeriodo').textContent = quando;
      $('rsInfo').textContent = !filtrou ? '' : d.filtrados + (d.filtrados === 1 ? ' resultado' : ' resultados') + (base ? ', pela data da compra' : '') + (quando ? ' ' + quando : '') + '.';
      $('s-li').textContent = d.comLinkedin; $('s-ig').textContent = d.comInstagram;
      $('s-total').textContent = d.total; $('s-ia').textContent = d.ia; $('s-pagos').textContent = d.pagos;
      pagina = d.pagina; pager(d);
      if (!d.itens.length) { $('rows').innerHTML = '<tr><td colspan="9" class="small">' + (filtrou ? 'Nada encontrado com esses filtros.' : 'Nenhum resultado ainda.') + '</td></tr>'; return; }
      $('rows').innerHTML = d.itens.map(function (r) {
        var ger = (r.fonte === 'openrouter' || r.fonte === 'anthropic') ? '<span class="tag tag--ia">IA</span><div class="small">' + esc(r.modelo || '') + '</div>'
          : '<span class="tag tag--local">Local</span><div class="small">' + esc(r.erro || '') + '</div>';
        var vip = [];
        if (r.vipAte) vip.push('até ' + dt(r.vipAte).split(/[ ,]/)[0]);
        return '<tr><td>' + dt(r.criadoEm) + '</td>' +
          '<td><strong>' + esc(r.nome) + '</strong><div class="small">' + esc(r.whatsapp || '') + ' ' + esc(r.email || '') + '</div></td>' +
          '<td>' + perfis(r) + '</td>' +
          '<td>' + esc((r.vagas || []).join(', ')) + '</td><td>' + ger + '</td><td class="small">' + (vip.join('<br>') || '·') + '</td>' +
          '<td>' + (r.pago ? '<span class="tag tag--pago">Pago</span><div class="small">' + esc((r.pagamento && r.pagamento.modo) || '') + (r.pagoEm ? '<br>' + dt(r.pagoEm) : '') + '</div>' : '<span class="small">Prévia</span>') +
            (r.cobranca ? '<div class="small">Pix ' + esc(r.cobranca.status || '') + (r.cobranca.ambiente === 'sandbox' ? ' (sandbox)' : '') + '</div>' : '') +
            (r.upsell ? '<div class="small">' + (r.upsell.pago ? '<span class="tag tag--pago">E-books</span>' : 'E-books: ' + esc(r.upsell.status || 'pendente')) + '</div>' : '') + '</td>' +
          '<td>' + utmCell(r.utm) + '</td>' +
          '<td class="row">' + (r.apagado ? '<span class="small">Dados apagados</span>' :
            '<a class="small" href="/resultado/' + esc(r.id) + '" target="_blank" rel="noopener">Abrir</a>' +
            '<button class="vc-btn vc-btn--ghost vc-btn--sm" data-id="' + esc(r.id) + '" data-pago="' + (r.pago ? '0' : '1') + '" type="button">' + (r.pago ? 'Bloquear' : 'Liberar') + '</button>' +
            (r.contatoWhats || r.avisosEmail ? '<button class="linkbtn small" data-semwhats="' + esc(r.id) + '" type="button">Parar avisos</button>' : '') +
            '<button class="linkbtn small" data-apagar="' + esc(r.id) + '" data-nome="' + esc(r.nome) + '" data-pagou="' + (r.pago ? '1' : '0') + '" type="button" style="color:#B42318">Apagar dados</button>') + '</td></tr>';
      }).join('');
    }).catch(function (e) { if (esta === pedido) $('rows').innerHTML = '<tr><td colspan="9" class="small">' + esc(e.message) + '</td></tr>'; });
  }
  $('rows').addEventListener('click', function (ev) {
    var del = ev.target.closest('button[data-apagar]');
    if (del) {
      var aviso = del.dataset.pagou === '1'
        ? 'Apagar os dados de ' + del.dataset.nome + '?\n\nO pedido foi pago: fica só o registro da venda (valor, data, Pix e UTM). Nome, contato, respostas, currículo e foto são apagados e a página do resultado deixa de abrir. Não dá para desfazer.'
        : 'Apagar o pedido de ' + del.dataset.nome + '?\n\nTudo é apagado (resultado, respostas, currículo e foto). Não dá para desfazer.';
      if (!confirm(aviso)) return;
      api('resultados/' + del.dataset.apagar + '/apagar', { method: 'POST', body: {} }).then(loadRows).catch(function (e) { alert(e.message); });
      return;
    }
    var sw = ev.target.closest('button[data-semwhats]');
    if (sw) { api('resultados/' + sw.dataset.semwhats + '/sem-whats', { method: 'POST', body: {} }).then(loadRows).catch(function (e) { alert(e.message); }); return; }
    var b = ev.target.closest('button[data-id]'); if (!b) return;
    api('resultados/' + b.dataset.id + '/pago', { method: 'POST', body: { pago: b.dataset.pago === '1' } }).then(loadRows).catch(function (e) { alert(e.message); });
  });
  $('reload').addEventListener('click', loadRows);
  $('buscaForm').addEventListener('submit', function (ev) { ev.preventDefault(); pagina = 1; loadRows(); });
  ['fStatus', 'fData'].forEach(function (id) { $(id).addEventListener('change', function () { pagina = 1; loadRows(); }); });
  function marcarPeriodo(p) {
    if (p === 'pers' && periodo !== 'pers') { var iv = intervalo(periodo), s = intervalo('7'); $('rsDe').value = iv[0] || s[0]; $('rsAte').value = iv[1] || s[1]; }
    periodo = p; pagina = 1; $('rsPers').hidden = p !== 'pers';
    document.querySelectorAll('[data-rs]').forEach(function (b) { b.setAttribute('aria-pressed', b.dataset.rs === p ? 'true' : 'false'); });
  }
  document.querySelectorAll('[data-rs]').forEach(function (b) { b.addEventListener('click', function () { marcarPeriodo(b.dataset.rs); loadRows(); if (periodo === 'pers') $('rsDe').focus(); }); });
  $('rsLimpar').addEventListener('click', function () { $('busca').value = ''; $('fStatus').value = ''; $('fData').value = ''; marcarPeriodo('tudo'); loadRows(); $('busca').focus(); });
  function irPara(n) { pagina = n; loadRows().then(function () { document.getElementById('h-res').scrollIntoView({ block: 'start' }); }); }
  $('pgPrev').addEventListener('click', function () { irPara(pagina - 1); });
  $('pgNext').addEventListener('click', function () { irPara(pagina + 1); });
  $('saveRetencao').addEventListener('click', function () {
    var m = $('retencaoMsg');
    api('config', { method: 'POST', body: { retencaoDias: $('retencaoDias').value } }).then(loadConfig)
      .then(function () { m.textContent = 'Prazo salvo.'; m.className = 'msg ok'; })
      .catch(function (e) { m.textContent = e.message; m.className = 'msg bad'; });
  });

  loadConfig().then(loadSaldos).catch(function (e) { say(e.message); });
  loadRows();
})();
