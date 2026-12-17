/* Vaga Certa · quiz
   Uma pergunta por tela. As respostas ficam salvas neste navegador (rascunho)
   até o envio. Campos usam name="caminho.do.estado"; "[]" no fim = lista de checkboxes. */
(function () {
  'use strict';
  var DATA = window.VC_VAGAS;
  /* Dois caminhos: /quiz (criar do zero) e /enviar (a pessoa manda o currículo que já tem). */
  var ENVIAR = location.pathname === '/enviar';
  var KEY = ENVIAR ? 'vc_enviar_v1' : 'vc_quiz_v2';
  var FILE = null; // currículo enviado: fica só na memória (não vai para o rascunho)
  /* Eventos no Clarity: cada tela vista vira "quiz_05_setores" / "enviar_05_setores", para ver
     em que pergunta as pessoas desistem (Clarity > Smart events / filtro de eventos). */
  var FLUXO = ENVIAR ? 'enviar' : 'quiz', vistos = {};
  // Métricas anônimas do funil (consent.js): só o nome da etapa, uma vez por sessão.
  function metrica(n) { if (window.vcMetrica) window.vcMetrica(n); else (window.vcMq = window.vcMq || []).push(n); }
  function evento(n) { if (vistos[n]) return; vistos[n] = 1; try { if (window.clarity) window.clarity('event', n); } catch (_) { /* sem Clarity */ } }
  if (ENVIAR) document.title = 'Enviar currículo · Vaga Certa';
  /* Navegador interno do Instagram/Facebook: ele oferece "Salvar as informações"
     sempre que vê um formulário ser enviado com nome, cidade, telefone etc. Por isso
     o quiz não usa <form>/submit e, nesses apps, desliga o preenchimento automático. */
  var IN_APP = /Instagram|FBAN|FBAV|FB_IAB|FBIOS|FB4A|Messenger|musical_ly|TikTok|BytedanceWebview/i.test(navigator.userAgent);
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };

  var blank = {
    vagas: [], vagaOutra: '', momento: '', nome: '', cidade: '', idade: '',
    whatsapp: '', email: '', linkedin: '',
    escolaridade: { nivel: '', curso: '', instituicao: '', situacao: '', ano: '' },
    cursos: [{ nome: '', instituicao: '', ano: '' }],
    temExperiencia: '', experiencias: [{ cargo: '', empresa: '', inicio: '', fim: '', atual: false, atividades: '' }], informal: '',
    habilidades: [], habilidadeOutra: '', competencias: [],
    idiomas: [], turnos: [], inicioImediato: false, cnh: 'Não tenho', veiculo: false,
    palavras: '', conquista: '', foto: '', consentimento: false,
    // Primeira parte: o plano (perguntas no estilo das plataformas de otimização de currículo)
    prazo: '3m', entrevistas: 3, obstaculo: '', setores: ['Aberto a todos os setores'], nivel: '', tipo: 'integral', modelo: 'qualquer',
    salMin: 1800, salMax: 3000, objetivo: ''
  };
  var S = JSON.parse(JSON.stringify(blank));
  var at = 0;
  try {
    var saved = JSON.parse(localStorage.getItem(KEY) || 'null');
    if (saved && saved.s) { S = Object.assign(S, saved.s); at = Math.max(0, saved.at | 0); }
    else if (!ENVIAR) { // rascunho do quiz antigo: aproveita as respostas e recomeça do início
      var old = JSON.parse(localStorage.getItem('vc_quiz_v1') || 'null');
      if (old && old.s) S = Object.assign(S, old.s);
    }
  } catch (_) { /* sem armazenamento: começa do zero */ }
  function persist() { try { localStorage.setItem(KEY, JSON.stringify({ s: S, at: at })); } catch (_) { /* cheio ou bloqueado */ } }

  /* ------------------------------------------------------- helpers -- */
  function chip(name, value, label, checked, disabled) {
    return '<label class="chip"><input type="checkbox" name="' + name + '" value="' + esc(value) + '"' + (checked ? ' checked' : '') + (disabled ? ' disabled' : '') + '><span>' + esc(label) + '</span></label>';
  }
  function opt(name, value, title, sub, checked) {
    var id = 'o-' + name.replace(/\W/g, '') + '-' + String(value).replace(/\W/g, '');
    return '<div class="opt"><input type="radio" id="' + id + '" name="' + name + '" value="' + esc(value) + '"' + (checked ? ' checked' : '') + '><label for="' + id + '"><strong>' + esc(title) + '</strong>' + (sub ? '<small>' + esc(sub) + '</small>' : '') + '</label></div>';
  }
  function field(name, label, value, o) {
    o = o || {};
    var id = 'f-' + name.replace(/\W/g, '-');
    var input;
    if (o.type === 'textarea') input = '<textarea data-clarity-mask="true" class="vc-textarea" id="' + id + '" name="' + name + '"' + (IN_APP ? ' autocomplete="off"' : '') + ' placeholder="' + esc(o.ph || '') + '" maxlength="' + (o.max || 600) + '">' + esc(value) + '</textarea>';
    else if (o.type === 'select') input = '<select class="vc-select" id="' + id + '" name="' + name + '">' + o.options.map(function (x) { return '<option' + (x === value ? ' selected' : '') + '>' + esc(x) + '</option>'; }).join('') + '</select>';
    else input = '<input data-clarity-mask="true" class="vc-input" id="' + id + '" name="' + name + '" type="' + (o.type || 'text') + '" value="' + esc(value) + '" placeholder="' + esc(o.ph || '') + '"' + (IN_APP ? ' autocomplete="off"' : o.auto ? ' autocomplete="' + o.auto + '"' : '') + (o.mode ? ' inputmode="' + o.mode + '"' : '') + (o.attrs || '') + ' enterkeyhint="next" maxlength="' + (o.max || 120) + '">';
    return '<div class="vc-field' + (o.full ? ' qfull' : '') + '"><label for="' + id + '">' + esc(label) + (o.opt ? ' <span class="vc-hint" style="display:inline;font-weight:400">(opcional)</span>' : '') + '</label>' + input + (o.hint ? '<p class="vc-hint">' + esc(o.hint) + '</p>' : '') + '</div>';
  }
  function head(kicker, h, sub) {
    return (kicker ? '<p class="qkicker">' + esc(kicker) + '</p>' : '') + '<h1 class="qh" tabindex="-1">' + esc(h) + '</h1>' + (sub ? '<p class="qsub">' + esc(sub) + '</p>' : '');
  }
  function firstName() { return (S.nome || '').trim().split(/\s+/)[0] || ''; }
  function brl(n) { return 'R$ ' + Number(n).toLocaleString('pt-BR') + (n >= 10000 ? '+' : ''); }
  var PRAZOS = [['1m', '1 mês'], ['3m', '3 meses'], ['6m', '6+ meses']];
  var PRAZO_SEM = { '1m': 4, '3m': 13, '6m': 26 };
  function cargo() {
    var v = (DATA.VAGAS.filter(function (x) { return x.id === S.vagas[0]; })[0] || {}).nome;
    return v || S.vagaOutra || 'emprego';
  }
  function dataAlvo() {
    var d = new Date(Date.now() + (PRAZO_SEM[S.prazo] || 13) * 7 * 864e5);
    return d.toLocaleDateString('pt-BR', { day: 'numeric', month: 'long' });
  }
  function candidaturas() { var e = +S.entrevistas || 3; return e <= 2 ? '4 a 6' : e <= 4 ? '6 a 8' : '10 a 12'; }
  // Barra deslizante sem name: o valor vai para S[data-key] no evento input (ver abaixo).
  function range(key, min, max, step, val, label) {
    return '<input class="qrange" type="range" data-key="' + key + '" min="' + min + '" max="' + max + '" step="' + step + '" value="' + val + '" aria-label="' + esc(label) + '" style="--f:' + ((val - min) / (max - min) * 100) + '%">';
  }

  /* --------------------------------------------------------- telas -- */
  var VAGAS_STEP =     {
      id: 'vagas',
      render: function () {
        var n = S.vagas.length;
        return head(ENVIAR ? 'Vagas' : '', 'Qual cargo você está procurando?', 'Seja específico: escolha até 3. A Vaga Certa mede sua compatibilidade com cada um.') +
          '<fieldset class="chips"><legend class="sr-only">Vagas</legend>' + chip('vagas[]', 'qualquer', 'Qualquer oportunidade', S.vagas.indexOf('qualquer') > -1) + DATA.VAGAS.map(function (v) {
            var on = S.vagas.indexOf(v.id) > -1; return chip('vagas[]', v.id, v.nome, on, !on && n >= 3);
          }).join('') + '</fieldset>' + field('vagaOutra', 'Outra vaga que não está na lista', S.vagaOutra, { opt: true, ph: 'Ex.: Auxiliar de farmácia' });
      },
      check: function () { return S.vagas.length || S.vagaOutra.trim() ? '' : 'Escolha pelo menos uma vaga.'; },
      live: true
    };

  var CV_STEPS = [
    {
      id: 'pessoal',
      render: function () {
        return head('Seu currículo', 'Como você se chama?', 'Do jeito que deve aparecer no currículo.') + '<div class="qgrid">' +
          field('nome', 'Nome completo', S.nome, { full: true, auto: 'name', ph: 'Ex.: Maria Aparecida dos Santos', max: 90, attrs: ' autocapitalize="words"' }) +
          field('idade', 'Idade', S.idade, { opt: true, mode: 'numeric', max: 3, ph: 'Ex.: 24' }) + '</div>';
      },
      check: function () { return S.nome.trim().split(/\s+/).length >= 2 ? '' : 'Escreva seu nome e sobrenome.'; }
    },
    {
      id: 'contato',
      render: function () {
        return head('', 'Como o RH fala com você?', 'Use um e-mail com seu nome. Se o seu for antigo, crie um novo, é grátis.') + '<div class="qgrid">' +
          field('whatsapp', 'WhatsApp', S.whatsapp, { type: 'tel', auto: 'tel', mode: 'tel', ph: '(67) 99999-0000', max: 22 }) +
          field('email', 'E-mail', S.email, { type: 'email', auto: 'email', ph: 'seu.nome@gmail.com', attrs: ' autocapitalize="none" autocorrect="off" spellcheck="false"' }) +
          field('linkedin', 'LinkedIn', S.linkedin, { opt: true, full: true, type: 'url', ph: 'linkedin.com/in/seu-nome', max: 160, attrs: ' autocapitalize="none" autocorrect="off" spellcheck="false"' }) + '</div>';
      },
      check: function () {
        if (!S.whatsapp.replace(/\D/g, '') && !S.email.trim()) return 'Informe pelo menos um WhatsApp ou e-mail.';
        if (S.whatsapp && S.whatsapp.replace(/\D/g, '').length < 10) return 'Confira o WhatsApp com DDD.';
        if (S.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(S.email)) return 'Confira o e-mail.';
        return '';
      }
    },
    {
      id: 'escolaridade',
      render: function () {
        var e = S.escolaridade;
        var niveis = ['Selecione', 'Ensino fundamental', 'Ensino médio', 'Ensino técnico', 'Ensino superior', 'Pós-graduação'];
        return head('Estudos', 'Até onde você estudou?') + '<div class="qgrid">' +
          field('escolaridade.nivel', 'Escolaridade', e.nivel || 'Selecione', { type: 'select', options: niveis, full: true }) +
          field('escolaridade.curso', 'Curso', e.curso, { opt: true, ph: 'Ex.: Técnico em Administração' }) +
          field('escolaridade.instituicao', 'Escola ou instituição', e.instituicao, { opt: true, ph: 'Ex.: E.E. Presidente Vargas' }) +
          '</div><fieldset class="opts opts--row"><legend class="vc-legend" style="margin-bottom:.6rem">Situação</legend>' +
          opt('escolaridade.situacao', 'Concluído', 'Concluído', '', e.situacao === 'Concluído') +
          opt('escolaridade.situacao', 'Cursando', 'Cursando', '', e.situacao === 'Cursando') +
          opt('escolaridade.situacao', 'Incompleto', 'Incompleto', '', e.situacao === 'Incompleto') + '</fieldset>' +
          field('escolaridade.ano', e.situacao === 'Cursando' ? 'Previsão de término' : 'Ano de conclusão', e.ano, { opt: true, mode: 'numeric', max: 4, ph: 'Ex.: 2022' });
      },
      check: function () { return S.escolaridade.nivel && S.escolaridade.nivel !== 'Selecione' ? '' : 'Escolha sua escolaridade.'; },
      live: true
    },
    {
      id: 'cursos',
      render: function () {
        return head('', 'Fez algum curso extra?', 'Informática, SENAI, SENAC, cursos online, NR, atendimento. Tudo conta. Pode pular se não fez.') +
          '<div class="rep">' + S.cursos.map(function (c, i) {
            return '<div class="rep__item"><div class="rep__head"><strong>Curso ' + (i + 1) + '</strong>' + (S.cursos.length > 1 ? '<button type="button" class="rep__del" data-del="cursos" data-i="' + i + '">Remover</button>' : '') + '</div><div class="qgrid qgrid--3">' +
              field('cursos.' + i + '.nome', 'Nome do curso', c.nome, { ph: 'Ex.: Excel básico' }) +
              field('cursos.' + i + '.instituicao', 'Onde', c.instituicao, { ph: 'Ex.: SENAI' }) +
              field('cursos.' + i + '.ano', 'Ano', c.ano, { mode: 'numeric', max: 4, ph: '2023' }) + '</div></div>';
          }).join('') + (S.cursos.length < 4 ? '<button type="button" class="vc-btn vc-btn--ghost rep__add" data-add="cursos">Adicionar outro curso</button>' : '') + '</div>';
      },
      check: function () { return ''; }
    },
    {
      id: 'experiencia',
      render: function () {
        var html = head('Experiência', 'Você já trabalhou de carteira assinada ou com contrato?') +
          '<fieldset class="opts opts--row">' + opt('temExperiencia', 'sim', 'Sim, já trabalhei', '', S.temExperiencia === 'sim') + opt('temExperiencia', 'nao', 'Ainda não', '', S.temExperiencia === 'nao') + '</fieldset>';
        if (S.temExperiencia === 'sim') {
          html += '<div class="rep">' + S.experiencias.map(function (x, i) {
            return '<div class="rep__item"><div class="rep__head"><strong>Trabalho ' + (i + 1) + (i === 0 ? ' (o mais recente)' : '') + '</strong>' + (S.experiencias.length > 1 ? '<button type="button" class="rep__del" data-del="experiencias" data-i="' + i + '">Remover</button>' : '') + '</div>' +
              '<div class="qgrid">' + field('experiencias.' + i + '.cargo', 'Cargo ou função', x.cargo, { ph: 'Ex.: Operadora de caixa' }) +
              field('experiencias.' + i + '.empresa', 'Empresa', x.empresa, { ph: 'Ex.: Mercado São José' }) +
              field('experiencias.' + i + '.inicio', 'Começou em', x.inicio, { ph: 'Ex.: mar/2022', max: 20 }) +
              (x.atual ? '' : field('experiencias.' + i + '.fim', 'Saiu em', x.fim, { ph: 'Ex.: jan/2024', max: 20 })) + '</div>' +
              '<label class="check"><input type="checkbox" name="experiencias.' + i + '.atual"' + (x.atual ? ' checked' : '') + '> Trabalho lá atualmente</label>' +
              field('experiencias.' + i + '.atividades', 'O que você fazia no dia a dia?', x.atividades, { type: 'textarea', ph: 'Do seu jeito mesmo. Ex.: abria e fechava o caixa, atendia cliente, ajudava na reposição', hint: 'Se você bateu meta, foi elogiado ou ganhou promoção, conte aqui.' }) + '</div>';
          }).join('') + (S.experiencias.length < 3 ? '<button type="button" class="vc-btn vc-btn--ghost rep__add" data-add="experiencias">Adicionar outro trabalho</button>' : '') + '</div>';
        }
        if (S.temExperiencia) {
          html += field('informal', S.temExperiencia === 'nao' ? 'Já fez bico, ajudou em negócio da família ou trabalho voluntário?' : 'Algum bico ou trabalho informal que vale contar?', S.informal,
            { type: 'textarea', opt: S.temExperiencia === 'sim', ph: 'Ex.: ajudo na lanchonete da minha tia nos fins de semana, atendo e cuido do caixa' });
        }
        return html;
      },
      check: function () {
        if (!S.temExperiencia) return 'Escolha uma opção.';
        if (S.temExperiencia === 'sim' && !S.experiencias.some(function (x) { return x.cargo.trim(); })) return 'Informe pelo menos o cargo do seu último trabalho.';
        return '';
      },
      live: true
    },
    {
      id: 'habilidades',
      render: function () {
        return head('', 'O que você sabe fazer?', 'Marque tudo que você faz bem.') +
          '<fieldset class="chips"><legend class="sr-only">Habilidades</legend>' + DATA.HABILIDADES.map(function (h) { return chip('habilidades[]', h, h, S.habilidades.indexOf(h) > -1); }).join('') + '</fieldset>' +
          field('habilidadeOutra', 'Outras habilidades', S.habilidadeOutra, { opt: true, ph: 'Ex.: Canva, sistema de PDV, maquiagem' });
      },
      check: function () { return S.habilidades.length || S.habilidadeOutra.trim() ? '' : 'Marque pelo menos uma habilidade.'; }
    },
    {
      id: 'competencias',
      render: function () {
        var n = S.competencias.length;
        return head('', 'Como você é no trabalho?', 'Escolha até 5 qualidades que combinam com você.') +
          '<fieldset class="chips"><legend class="sr-only">Qualidades</legend>' + DATA.COMPETENCIAS.map(function (c) { var on = S.competencias.indexOf(c) > -1; return chip('competencias[]', c, c, on, !on && n >= 5); }).join('') + '</fieldset>';
      },
      check: function () { return S.competencias.length >= 2 ? '' : 'Escolha pelo menos 2 qualidades.'; },
      live: true
    },
    {
      id: 'idiomas',
      render: function () {
        var niveis = ['Básico', 'Intermediário', 'Avançado', 'Fluente'];
        var opts = ['Inglês', 'Espanhol', 'Guarani', 'Libras'];
        return head('', 'Fala algum outro idioma?', 'Espanhol e outras línguas contam pontos em muitas vagas. Pode pular se não fala.') +
          opts.map(function (lang) {
            var cur = S.idiomas.filter(function (x) { return x.idioma === lang; })[0];
            return '<div class="rep__item" style="padding:.9rem 1.1rem"><label class="check"><input type="checkbox" data-lang="' + lang + '"' + (cur ? ' checked' : '') + '> ' + lang + '</label>' +
              (cur ? '<fieldset class="chips"><legend class="sr-only">Nível de ' + lang + '</legend>' + niveis.map(function (nv) {
                return '<label class="chip"><input type="radio" name="lvl-' + lang + '" data-lvl="' + lang + '" value="' + nv + '"' + (cur.nivel === nv ? ' checked' : '') + '><span>' + nv + '</span></label>';
              }).join('') + '</fieldset>' : '') + '</div>';
          }).join('');
      },
      check: function () { return ''; },
      live: true
    },
    {
      id: 'disponibilidade',
      render: function () {
        var turnos = ['Manhã', 'Tarde', 'Noite', 'Horário comercial', 'Escala 6x1', 'Escala 12x36', 'Fins de semana'];
        return head('', 'Qual a sua disponibilidade?') +
          '<fieldset class="chips"><legend class="vc-legend" style="margin-bottom:.6rem">Horários em que pode trabalhar</legend>' + turnos.map(function (t) { return chip('turnos[]', t, t, S.turnos.indexOf(t) > -1); }).join('') + '</fieldset>' +
          '<label class="check"><input type="checkbox" name="inicioImediato"' + (S.inicioImediato ? ' checked' : '') + '> Posso começar imediatamente</label>' +
          '<div class="qgrid">' + field('cnh', 'Carteira de motorista (CNH)', S.cnh, { type: 'select', options: ['Não tenho', 'A', 'B', 'AB', 'C', 'D', 'E'] }) + '</div>' +
          (S.cnh && S.cnh !== 'Não tenho' ? '<label class="check"><input type="checkbox" name="veiculo"' + (S.veiculo ? ' checked' : '') + '> Tenho veículo próprio</label>' : '');
      },
      check: function () { return ''; },
      live: true
    },
    {
      id: 'sobre',
      render: function () {
        return head('Quase lá' + (firstName() ? ', ' + firstName() : ''), 'Conta um pouco de você', 'É daqui que tiramos as suas melhores qualidades.') +
          field('palavras', 'Como seus amigos ou ex-chefes te descrevem em 3 palavras?', S.palavras, { ph: 'Ex.: calma, caprichosa, pontual', max: 120 }) +
          field('conquista', 'Uma coisa que você fez e tem orgulho', S.conquista, { type: 'textarea', max: 400, opt: true, ph: 'Pode ser do trabalho, da escola ou da vida. Ex.: treinei duas pessoas novas no mercado', hint: 'Não precisa ser grande. Fatos reais chamam muita atenção do RH.' });
      },
      check: function () { return ''; }
    },
    {
      id: 'foto',
      render: function () {
        return head('', 'Quer uma foto no currículo personalizado?', 'Ela aparece na versão com foto, e você ganha um currículo bônus com a sua foto refeita por IA, com roupa e fundo profissionais. A versão simples fica sem foto. Pode pular.') +
          '<div class="photo"><div class="photo__preview" data-clarity-mask="true" id="pv"' + (S.foto ? ' style="background-image:url(' + S.foto + ')"' : '') + '>' + (S.foto ? '' : 'Sem foto') + '</div>' +
          '<div class="photo__actions"><div class="photo__btns"><label class="vc-btn" for="camFoto">Tirar foto agora</label>' +
          '<label class="vc-btn vc-btn--ghost" for="fileFoto">' + (S.foto ? 'Trocar pela galeria' : 'Escolher da galeria') + '</label></div>' +
          '<input type="file" id="camFoto" accept="image/*" capture="user">' +
          '<input type="file" id="fileFoto" accept="image/*">' +
          (S.foto ? '<button type="button" class="rep__del" id="rmFoto">Remover foto</button>' : '') +
          '<p class="vc-hint">Rosto de frente, fundo claro, sem óculos escuros.</p></div></div>';
      },
      check: function () { return ''; },
      live: true
    },
    {
      id: 'revisao',
      render: function () {
        var vagas = S.vagas.map(function (id) { return id === 'qualquer' ? 'Qualquer oportunidade' : (DATA.VAGAS.filter(function (v) { return v.id === id; })[0] || {}).nome; }).filter(Boolean);
        if (S.vagaOutra) vagas.push(S.vagaOutra);
        var exp = S.temExperiencia === 'sim' ? S.experiencias.filter(function (x) { return x.cargo; }).map(function (x) { return x.cargo + (x.empresa ? ' em ' + x.empresa : ''); }).join('; ') : 'Primeiro emprego';
        var row = function (k, v) { return '<div><dt>' + esc(k) + '</dt><dd>' + esc(v || '·') + '</dd></div>'; };
        return head('Tudo certo?', 'Confira antes de gerar', 'Se algo estiver errado, volte e corrija.') +
          '<dl class="review" data-clarity-mask="true">' + row('Nome', S.nome) + row('Contato', [S.whatsapp, S.email].filter(Boolean).join(' · ')) +
          row('Vagas', vagas.join(', ')) + row('Escolaridade', [S.escolaridade.nivel, S.escolaridade.situacao].filter(Boolean).join(' · ')) +
          row('Experiência', exp) + row('Qualidades', S.competencias.join(', ')) + row('Foto', S.foto ? 'Enviada' : 'Sem foto') + '</dl>' +
          '<label class="consent"><input type="checkbox" name="consentimento"' + (S.consentimento ? ' checked' : '') + '> <span>Autorizo a Vaga Certa a usar minhas respostas para gerar meu currículo e minha análise. <a href="/privacidade" target="_blank" rel="noopener">Política de privacidade</a>.</span></label>';
      },
      check: function () { return S.consentimento ? '' : 'Marque a autorização para gerar o resultado.'; },
      last: true
    }
  ];

  /* Parte 1 · Seu plano. Mesma sequência das plataformas de otimização de currículo,
     adaptada para quem procura emprego no interior do Brasil. */
  var none = function () { return ''; };
  var CIDADE_SUGERIDA = '';
  var CIDADE_STEP = {
    id: 'cidade',
    render: function () {
      return head('', 'Em qual cidade você está procurando emprego?', 'Vamos usar isso no seu currículo e no seu plano.') +
        field('cidade', 'Cidade e estado', S.cidade, { auto: 'address-level2', ph: 'Ex.: Campo Grande, MS', attrs: ' autocapitalize="words"' }) +
        (CIDADE_SUGERIDA && S.cidade === CIDADE_SUGERIDA ? '<p class="vc-hint">Sugerimos pela sua localização aproximada (<a href="https://db-ip.com" target="_blank" rel="noopener">DB-IP</a>). Se não for a sua cidade, é só trocar.</p>' : '');
    },
    check: function () { return S.cidade.trim().length >= 3 ? '' : 'Informe sua cidade.'; }
  };
  var SETORES = ['Aberto a todos os setores', 'Comércio e varejo', 'Indústria e frigoríficos', 'Agronegócio', 'Saúde', 'Escritório e administração', 'Alimentação e restaurantes', 'Logística e transporte', 'Educação', 'Construção', 'Beleza e estética', 'Tecnologia'];
  var PLANO = [
    {
      id: 'prazo',
      render: function () {
        var i = Math.max(0, PRAZOS.map(function (p) { return p[0]; }).indexOf(S.prazo));
        return head('Vamos montar seu plano', 'Em quanto tempo você quer conseguir um emprego?') +
          '<div class="qslider"><output class="qslider__val" id="out-prazo">' + PRAZOS[i][1] + '</output>' + range('prazo', 0, 2, 1, i, 'Prazo') +
          '<div class="qslider__ticks">' + PRAZOS.map(function (p, k) { return '<span>' + p[1] + (k === 1 ? '<em>Recomendado</em>' : '') + '</span>'; }).join('') + '</div></div>';
      },
      check: none
    },
    {
      id: 'entrevistas',
      render: function () {
        return head('', 'Quantas entrevistas por semana você gostaria de conseguir?') +
          '<div class="qslider"><output class="qslider__val" id="out-entrevistas">' + S.entrevistas + (S.entrevistas > 1 ? ' entrevistas' : ' entrevista') + ' por semana</output>' +
          range('entrevistas', 1, 7, 1, S.entrevistas, 'Entrevistas por semana') +
          '<div class="qslider__ticks qslider__ticks--n">' + [1, 2, 3, 4, 5, 6, 7].map(function (n) { return '<span>' + n + '</span>'; }).join('') + '</div></div>';
      },
      check: none
    },
    {
      id: 'obstaculo',
      render: function () {
        return head('', 'O que mais te impede de ser chamado para entrevistas?') + '<fieldset class="opts">' +
          opt('obstaculo', 'convites', 'Não recebo convites', 'Mando currículo e ninguém responde', S.obstaculo === 'convites') +
          opt('obstaculo', 'profissional', 'Meu currículo não parece profissional', 'Não sei deixar bonito e organizado', S.obstaculo === 'profissional') +
          opt('obstaculo', 'mudando', 'Estou mudando de área', 'Não sei como apresentar minha experiência', S.obstaculo === 'mudando') +
          opt('obstaculo', 'primeiro', 'Nunca tive um currículo', 'É meu primeiro emprego', S.obstaculo === 'primeiro') + '</fieldset>';
      },
      check: function () { return S.obstaculo ? '' : 'Escolha uma opção.'; },
      auto: true
    },
    {
      id: 'i-filtros', inter: true,
      render: function () {
        return '<div class="qinter">' + head('Você não está sozinho', 'Com a Vaga Certa, seu currículo chega pronto para os filtros') +
          '<p class="qsub">Muitas empresas usam sistemas que leem o currículo antes do RH. Currículo fora do padrão nem chega a ser visto.</p>' +
          '<div class="qcompare">' +
            '<div class="qcompare__col"><span class="qcompare__bar qcompare__bar--bad" style="--h:31%"><b>31</b></span><p>Currículo comum</p></div>' +
            '<div class="qcompare__col"><span class="qcompare__bar" style="--h:96%"><b>96</b></span><p>Com a Vaga Certa</p></div>' +
          '</div><p class="vc-note">Exemplo com a régua de pontuação da Vaga Certa: estrutura, conteúdo, palavras-chave e clareza.</p></div>';
      },
      check: none
    },
    CIDADE_STEP,
    VAGAS_STEP,
    {
      id: 'setores',
      render: function () {
        return head('', 'Em quais setores você quer trabalhar?', 'Pode escolher mais de um.') +
          '<fieldset class="chips"><legend class="sr-only">Setores</legend>' + SETORES.map(function (t) { return chip('setores[]', t, t, S.setores.indexOf(t) > -1); }).join('') + '</fieldset>';
      },
      check: function () { return S.setores.length ? '' : 'Escolha pelo menos um setor, ou "Aberto a todos os setores".'; },
      live: true
    },
    {
      id: 'nivel',
      render: function () {
        return head('', 'Qual o seu nível de carreira?') + '<fieldset class="opts">' +
          opt('nivel', 'primeiro', 'Primeiro emprego', 'Ainda não trabalhei de carteira assinada', S.nivel === 'primeiro') +
          opt('nivel', 'estagio', 'Estágio ou estudante', 'Estou estudando e quero começar', S.nivel === 'estagio') +
          opt('nivel', 'junior', 'Júnior', 'Até 2 anos de experiência', S.nivel === 'junior') +
          opt('nivel', 'pleno', 'Pleno', 'De 2 a 5 anos de experiência', S.nivel === 'pleno') +
          opt('nivel', 'senior', 'Sênior', 'Mais de 5 anos de experiência', S.nivel === 'senior') +
          opt('nivel', 'lideranca', 'Liderança', 'Supervisão, gerência ou coordenação', S.nivel === 'lideranca') + '</fieldset>';
      },
      check: function () { return S.nivel ? '' : 'Escolha uma opção.'; },
      auto: true
    },
    {
      id: 'tipo',
      render: function () {
        return head('', 'Que tipo de emprego você está buscando?') + '<fieldset class="opts">' +
          opt('tipo', 'integral', 'Tempo integral', 'Carteira assinada (CLT)', S.tipo === 'integral') +
          opt('tipo', 'meio', 'Meio período', '', S.tipo === 'meio') +
          opt('tipo', 'temporario', 'Temporário ou freelancer', 'Por projeto, safra ou fim de ano', S.tipo === 'temporario') +
          opt('tipo', 'estagio', 'Estágio ou Jovem Aprendiz', '', S.tipo === 'estagio') +
          opt('tipo', 'naosei', 'Ainda não sei', '', S.tipo === 'naosei') + '</fieldset>';
      },
      check: function () { return S.tipo ? '' : 'Escolha uma opção.'; },
      auto: true
    },
    {
      id: 'modelo',
      render: function () {
        return head('', 'Você está aberto a trabalhar remotamente?') + '<fieldset class="opts">' +
          opt('modelo', 'presencial', 'Prefiro presencial', 'Perto de casa', S.modelo === 'presencial') +
          opt('modelo', 'hibrido', 'Híbrido', 'Alguns dias em casa', S.modelo === 'hibrido') +
          opt('modelo', 'remoto', 'Sim, prefiro remoto', 'De casa', S.modelo === 'remoto') +
          opt('modelo', 'qualquer', 'Aberto a qualquer modelo', '', S.modelo === 'qualquer') + '</fieldset>';
      },
      check: function () { return S.modelo ? '' : 'Escolha uma opção.'; },
      auto: true
    },
    {
      id: 'salario',
      render: function () {
        var lo = 1000, hi = 10000;
        return head('', 'Qual faixa salarial você está procurando?', 'Por mês. Fica só no seu plano, não vai para o currículo.') +
          '<div class="qslider"><output class="qslider__val" id="out-sal">' + brl(S.salMin) + ' a ' + brl(S.salMax) + '</output>' +
          '<div class="qdual" style="--a:' + ((S.salMin - lo) / (hi - lo) * 100) + '%;--b:' + ((S.salMax - lo) / (hi - lo) * 100) + '%">' +
            range('salMin', lo, hi, 100, S.salMin, 'Salário mínimo') + range('salMax', lo, hi, 100, S.salMax, 'Salário máximo') + '</div>' +
          '<div class="qslider__ticks qslider__ticks--ends"><span>R$ 1.000</span><span>R$ 10.000+</span></div></div>';
      },
      check: none
    },
    {
      id: 'objetivo',
      render: function () {
        return head('', 'Qual é o seu objetivo principal?') + '<fieldset class="opts">' +
          opt('objetivo', 'empolgue', 'Encontrar um trabalho que me empolgue', '', S.objetivo === 'empolgue') +
          opt('objetivo', 'entrevistas', 'Conseguir mais entrevistas', '', S.objetivo === 'entrevistas') +
          opt('objetivo', 'salario', 'Ganhar mais', '', S.objetivo === 'salario') +
          opt('objetivo', 'rapido', 'Conseguir emprego o mais rápido possível', '', S.objetivo === 'rapido') + '</fieldset>';
      },
      check: function () { return S.objetivo ? '' : 'Escolha uma opção.'; },
      auto: true
    },
    {
      id: 'gerar', inter: true, gera: true, nextLabel: 'Gerar plano',
      render: function () {
        var P = { '1m': '1 mês', '3m': '3 meses', '6m': '6+ meses' };
        var tag = function (k, v) { return '<li><span>' + esc(k) + '</span><b>' + esc(v) + '</b></li>'; };
        return '<div class="qinter">' + head('Tudo pronto', 'Estamos prontos para criar o seu plano personalizado') +
          '<ul class="qsum">' + tag('Cargo', cargo()) + tag('Cidade', S.cidade) + tag('Prazo', P[S.prazo]) + tag('Meta', S.entrevistas + ' entrevista' + (S.entrevistas > 1 ? 's' : '') + ' por semana') + '</ul>' +
          '<ol class="qgen" id="qgen" hidden><li>Analisando seu perfil</li><li>Criando seu plano de 3 passos</li><li>Quase pronto!</li></ol></div>';
      },
      check: none
    },
    {
      id: 'plano', inter: true, nextLabel: 'Montar meu currículo',
      render: function () {
        var sem = PRAZO_SEM[S.prazo] || 13;
        return '<div class="qplan">' + head('Seu plano personalizado', 'Conquiste uma vaga de ' + cargo() + ' até ' + dataAlvo()) +
          '<p class="qsub">Plano de ' + sem + ' semanas, com a sua meta de ' + S.entrevistas + ' entrevista' + (S.entrevistas > 1 ? 's' : '') + ' por semana.</p>' +
          '<div class="qplan__line" aria-hidden="true"><span>Hoje</span><i></i><span>' + dataAlvo() + '</span></div>' +
          '<ol class="qplan__steps">' +
            '<li class="is-next"><b>Crie um currículo que se destaque</b><span>Agora: a Vaga Certa monta seus dois currículos prontos para os filtros (ATS). Leva uns 5 minutos.</span><em>Próximo passo</em></li>' +
            '<li><b>Candidate-se às vagas certas</b><span>' + candidaturas() + ' candidaturas por semana em vagas de ' + esc(cargo()) + ' em ' + esc(S.cidade.split(',')[0] || 'sua cidade') + '.</span></li>' +
            '<li><b>Fique na frente dos concorrentes</b><span>Carta de apresentação, LinkedIn revisado e o grupo secreto de vagas no WhatsApp.</span></li>' +
          '</ol><p class="qplan__pct">0% concluído</p></div>';
      },
      check: none
    }
  ];
  PLANO.forEach(function (st) { st.fase = 'plano'; });
  if (ENVIAR) PLANO[PLANO.length - 1].nextLabel = 'Continuar';
  CV_STEPS.forEach(function (st) { st.fase = 'cv'; });
  var STEPS = PLANO.concat(CV_STEPS);

  /* Telas do caminho "enviar meu currículo". */
  function fmtSize(n) { return n > 1048576 ? (n / 1048576).toFixed(1).replace('.', ',') + ' MB' : Math.max(1, Math.round(n / 1024)) + ' KB'; }
  var ARQUIVO = {
    id: 'arquivo',
    render: function () {
      return head('Enviar meu currículo', 'Mande o currículo que você já tem', 'PDF, Word (.docx) ou foto do currículo impresso. A Vaga Certa lê, dá uma nota e reescreve para as vagas que você quer.') +
        '<div class="upl' + (FILE ? ' upl--ok' : '') + '">' +
          (FILE ? '<p class="upl__file"><b>' + esc(FILE.nome) + '</b><span>' + fmtSize(FILE.tamanho) + '</span></p>' : '<p class="upl__ph">Nenhum arquivo escolhido</p>') +
          '<div class="photo__btns"><label class="vc-btn" for="cvFile">' + (FILE ? 'Trocar arquivo' : 'Escolher arquivo') + '</label>' +
          '<label class="vc-btn vc-btn--ghost" for="cvCam">Tirar foto do currículo</label></div>' +
          '<input type="file" id="cvFile" accept=".pdf,.docx,.txt,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document,image/*">' +
          '<input type="file" id="cvCam" accept="image/*" capture="environment">' +
          '<p class="upl__drop" aria-hidden="true">ou arraste o arquivo para cá</p>' +
          '<p class="vc-hint">Foto: papel inteiro, reto e com boa luz. Seu arquivo é usado só para montar o seu currículo.</p>' +
        '</div><p class="upl__alt">Não tem currículo? <a href="/quiz">Criar do zero pelo quiz</a></p>';
    },
    check: function () { return FILE ? '' : 'Escolha o arquivo ou tire uma foto do seu currículo.'; }
  };
  var REVISAO_ENVIAR = {
    id: 'revisao',
    render: function () {
      var vagas = S.vagas.map(function (id) { return id === 'qualquer' ? 'Qualquer oportunidade' : (DATA.VAGAS.filter(function (v) { return v.id === id; })[0] || {}).nome; }).filter(Boolean);
      if (S.vagaOutra) vagas.push(S.vagaOutra);
      var row = function (k, v) { return '<div><dt>' + esc(k) + '</dt><dd>' + esc(v || '·') + '</dd></div>'; };
      return head('Tudo certo?', 'Confira antes de enviar', 'A Vaga Certa vai ler seu currículo e reescrever para essas vagas.') +
        '<dl class="review" data-clarity-mask="true">' + row('Arquivo', FILE ? FILE.nome : 'Nenhum') + row('Nome', S.nome) +
        row('Contato', [S.whatsapp, S.email].filter(Boolean).join(' · ')) + row('Vagas', vagas.join(', ')) + row('Foto', S.foto ? 'Enviada' : 'Sem foto') + '</dl>' +
        '<label class="consent"><input type="checkbox" name="consentimento"' + (S.consentimento ? ' checked' : '') + '> <span>Autorizo a Vaga Certa a usar meu currículo e minhas respostas para gerar meu novo currículo e minha análise. <a href="/privacidade" target="_blank" rel="noopener">Política de privacidade</a>.</span></label>';
    },
    check: function () { return S.consentimento ? '' : 'Marque a autorização para continuar.'; },
    last: true
  };
  if (ENVIAR) {
    var byId = function (id) { return STEPS.filter(function (x) { return x.id === id; })[0]; };
    ARQUIVO.fase = 'cv'; REVISAO_ENVIAR.fase = 'cv';
    STEPS = [ARQUIVO].concat(PLANO, [byId('pessoal'), byId('contato'), byId('foto'), REVISAO_ENVIAR]);
  }

  function readCv(file) {
    if (!file) return;
    var nome = file.name || 'curriculo';
    var img = /^image\//.test(file.type) || /\.(jpe?g|png|webp|heic|heif)$/i.test(nome);
    var ext = (nome.match(/\.(\w+)$/) || [])[1] || '';
    var MIME = { pdf: 'application/pdf', docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', txt: 'text/plain' };
    if (!img && !MIME[ext.toLowerCase()] && !/pdf|wordprocessingml|text\/plain/.test(file.type)) {
      fail(/\.doc$/i.test(nome) ? 'Arquivo .doc antigo: salve como .docx ou PDF, ou mande uma foto.' : 'Envie o currículo em PDF, Word (.docx) ou foto.'); return;
    }
    err.hidden = true;
    if (img) {
      var im = new Image(), url = URL.createObjectURL(file);
      im.onload = function () {
        var k = Math.min(1, 1800 / Math.max(im.width, im.height));
        var c = document.createElement('canvas'); c.width = Math.round(im.width * k); c.height = Math.round(im.height * k);
        var g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(im, 0, 0, c.width, c.height);
        var d = c.toDataURL('image/jpeg', 0.85);
        URL.revokeObjectURL(url);
        evento('enviar_arquivo_ok'); FILE = { nome: /\.\w+$/.test(nome) ? nome.replace(/\.\w+$/, '.jpg') : 'foto-do-curriculo.jpg', tamanho: Math.round(d.length * 0.75), dados: d };
        show(false);
      };
      im.onerror = function () { URL.revokeObjectURL(url); fail('Não foi possível ler essa foto. Tente outra.'); };
      im.src = url;
      return;
    }
    if (file.size > 5 * 1048576) { fail('Arquivo grande demais (máximo 5 MB). Envie um PDF menor ou uma foto do currículo.'); return; }
    var fr = new FileReader();
    fr.onload = function () {
      var d = String(fr.result).replace(/^data:[^;]*;/, 'data:' + (MIME[ext.toLowerCase()] || file.type) + ';');
      FILE = { nome: nome, tamanho: file.size, dados: d }; evento('enviar_arquivo_ok');
      show(false);
    };
    fr.onerror = function () { fail('Não foi possível ler esse arquivo.'); };
    fr.readAsDataURL(file);
  }

  /* ------------------------------------------------------- estado -- */
  function setPath(path, val) {
    var parts = path.split('.'), o = S;
    for (var i = 0; i < parts.length - 1; i++) { o = o[parts[i]]; if (o == null) return; }
    o[parts[parts.length - 1]] = val;
  }
  function collect() {
    var form = $('#step');
    var groups = {};
    [].forEach.call(form.querySelectorAll('[name]'), function (el) {
      var n = el.name;
      if (/^lvl-/.test(n)) return;
      if (n.slice(-2) === '[]') { var k = n.slice(0, -2); groups[k] = groups[k] || []; if (el.checked) groups[k].push(el.value); return; }
      if (el.type === 'radio') { if (el.checked) setPath(n, el.value); return; }
      if (el.type === 'checkbox') { setPath(n, el.checked); return; }
      setPath(n, el.value);
    });
    Object.keys(groups).forEach(function (k) { S[k] = groups[k]; });
    if (S.escolaridade.nivel === 'Selecione') S.escolaridade.nivel = '';
    persist();
  }

  /* -------------------------------------------------------- render -- */
  var stepEl = $('#step'), err = $('#err'), back = $('#back'), next = $('#next');
  function show(focus) {
    var st = STEPS[at];
    clearTimeout(autoTimer);
    evento(FLUXO + '_' + (at < 9 ? '0' : '') + (at + 1) + '_' + st.id);
    if (at === 1) metrica(FLUXO === 'quiz' ? 'quiz_inicio' : 'envio_inicio');
    stepEl.innerHTML = st.render();
    stepEl.classList.remove('is-in'); void stepEl.offsetWidth; stepEl.classList.add('is-in');
    err.hidden = true;
    back.hidden = at === 0;
    next.textContent = st.last ? 'Gerar meu resultado' : (st.nextLabel || 'Continuar');
    next.disabled = false;
    stepEl.parentNode.classList.toggle('is-inter', !!st.inter);
    if (st.fase) {
      var fase = STEPS.filter(function (x) { return x.fase === st.fase; }), k = fase.indexOf(st);
      $('#count').textContent = (st.fase === 'plano' ? 'Seu plano · ' : 'Seu currículo · ') + (k + 1) + ' de ' + fase.length;
    } else $('#count').textContent = (at + 1) + ' de ' + STEPS.length;
    $('#bar').style.transform = 'scaleX(' + ((at + 1) / STEPS.length) + ')';
    if (focus) { var h = stepEl.querySelector('.qh'); if (h) h.focus({ preventScroll: true }); scrollTo({ top: 0 }); }
  }
  function rerender() {
    var a = document.activeElement, id = a && a.id, name = a && a.name, val = a && a.value;
    show(false);
    var el = id ? document.getElementById(id) : null;
    if (!el && name) el = stepEl.querySelector('[name="' + name + '"][value="' + (val || '').replace(/"/g, '') + '"]');
    if (el) el.focus({ preventScroll: true });
  }

  stepEl.addEventListener('change', function (ev) {
    var t = ev.target;
    if (t.dataset.lang) {
      var lang = t.dataset.lang;
      S.idiomas = S.idiomas.filter(function (x) { return x.idioma !== lang; });
      if (t.checked) S.idiomas.push({ idioma: lang, nivel: 'Básico' });
      persist(); rerender(); return;
    }
    if (t.dataset.lvl) { S.idiomas.forEach(function (x) { if (x.idioma === t.dataset.lvl) x.nivel = t.value; }); persist(); return; }
    if (t.id === 'fileFoto' || t.id === 'camFoto') { readPhoto(t.files && t.files[0]); return; }
    if (t.id === 'cvFile' || t.id === 'cvCam') { readCv(t.files && t.files[0]); return; }
    var antesSet = S.setores.slice();
    collect();
    if (t.name === 'vagas[]') { // "Qualquer oportunidade" não se mistura com cargos específicos
      if (t.value === 'qualquer' && t.checked) S.vagas = ['qualquer'];
      else if (t.checked) S.vagas = S.vagas.filter(function (x) { return x !== 'qualquer'; });
      persist();
    }
    if (t.name === 'setores[]') {
      var ab = 'Aberto a todos os setores';
      if (t.value === ab && t.checked) S.setores = [ab];
      else if (t.checked && antesSet.indexOf(ab) > -1) S.setores = S.setores.filter(function (x) { return x !== ab; });
      persist();
    }
    if (!err.hidden && !STEPS[at].check()) err.hidden = true;
    if (STEPS[at].live && (t.type === 'checkbox' || t.type === 'radio' || t.tagName === 'SELECT')) rerender();
  });
  stepEl.addEventListener('input', function (ev) {
    var t = ev.target;
    if (t.dataset.key) {
      var k = t.dataset.key, v = +t.value;
      t.style.setProperty('--f', ((v - t.min) / (t.max - t.min) * 100) + '%');
      if (k === 'prazo') { S.prazo = PRAZOS[v][0]; $('#out-prazo').textContent = PRAZOS[v][1]; }
      if (k === 'entrevistas') { S.entrevistas = v; $('#out-entrevistas').textContent = v + (v > 1 ? ' entrevistas' : ' entrevista') + ' por semana'; }
      if (k === 'salMin' || k === 'salMax') {
        if (k === 'salMin' && v > S.salMax - 200) { v = S.salMax - 200; t.value = v; }
        if (k === 'salMax' && v < S.salMin + 200) { v = S.salMin + 200; t.value = v; }
        S[k] = v;
        var box = t.parentNode; box.style.setProperty('--a', ((S.salMin - 1000) / 90) + '%'); box.style.setProperty('--b', ((S.salMax - 1000) / 90) + '%');
        $('#out-sal').textContent = brl(S.salMin) + ' a ' + brl(S.salMax);
      }
      persist(); return;
    }
    if (t.name === 'whatsapp') {
      // O celular costuma preencher com +55 ("+55 67 99888-7766"): tira o 55 antes de limitar a 11 dígitos,
      // senão o número fica cortado ("(55) 67998-8877") e sai errado no currículo.
      var d = t.value.replace(/\D/g, '');
      if (d.length > 11 && d.slice(0, 2) === '55') d = d.slice(2);
      if (d.length > 11 && d.charAt(0) === '0') d = d.replace(/^0+/, '');
      d = d.slice(0, 11);
      t.value = d.length > 6 ? '(' + d.slice(0, 2) + ') ' + d.slice(2, d.length - 4) + '-' + d.slice(-4) : d.length > 2 ? '(' + d.slice(0, 2) + ') ' + d.slice(2) : d;
    }
    if (t.type !== 'checkbox' && t.type !== 'radio') collect();
  });
  stepEl.addEventListener('click', function (ev) {
    var add = ev.target.closest('[data-add]'), del = ev.target.closest('[data-del]');
    if (add) {
      collect();
      if (add.dataset.add === 'cursos') S.cursos.push({ nome: '', instituicao: '', ano: '' });
      else S.experiencias.push({ cargo: '', empresa: '', inicio: '', fim: '', atual: false, atividades: '' });
      persist(); show(false);
      var items = stepEl.querySelectorAll('.rep__item'); var last = items[items.length - 1];
      if (last) { var f = last.querySelector('input'); if (f) f.focus(); }
    }
    if (del) { collect(); S[del.dataset.del].splice(+del.dataset.i, 1); persist(); show(false); }
    if (ev.target.id === 'rmFoto') { S.foto = ''; persist(); show(false); }
  });

  function readPhoto(file) {
    if (!file) return;
    if (file.type && !/^image\//.test(file.type)) { fail('Escolha um arquivo de imagem.'); return; }
    var img = new Image(), url = URL.createObjectURL(file);
    img.onload = function () {
      var s = Math.min(img.width, img.height), size = 480;
      var c = document.createElement('canvas'); c.width = size; c.height = size;
      var g = c.getContext('2d'), r = size / 2, ring = 12;
      g.fillStyle = '#0E2A66'; g.fillRect(0, 0, size, size);
      g.fillStyle = '#FFFFFF'; g.beginPath(); g.arc(r, r, r - 2, 0, Math.PI * 2); g.fill();
      g.save(); g.beginPath(); g.arc(r, r, r - 2 - ring, 0, Math.PI * 2); g.clip();
      g.drawImage(img, (img.width - s) / 2, Math.max(0, (img.height - s) / 2 - s * 0.08), s, s, 0, 0, size, size);
      g.restore();
      S.foto = c.toDataURL('image/jpeg', 0.84);
      URL.revokeObjectURL(url); persist(); show(false);
    };
    img.onerror = function () { fail('Não foi possível ler essa foto. Tente outra.'); };
    img.src = url;
  }

  function fail(msg) { err.textContent = msg; err.hidden = false; }

  stepEl.addEventListener('keydown', function (ev) {
    var t = ev.target;
    if (ev.key !== 'Enter' || t.tagName !== 'INPUT' || /checkbox|radio|file/.test(t.type)) return;
    var fields = [].slice.call(stepEl.querySelectorAll('input.vc-input, select.vc-select, textarea.vc-textarea'));
    var nx = fields[fields.indexOf(t) + 1];
    ev.preventDefault();
    if (nx) nx.focus(); else goNext();
  });
  var autoTimer = null;
  stepEl.addEventListener('change', function (ev) {
    if (STEPS[at].auto && ev.target.type === 'radio') {
      clearTimeout(autoTimer);
      autoTimer = setTimeout(goNext, matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 320);
    }
  });

  back.addEventListener('click', function () { collect(); if (at > 0) { at--; persist(); show(true); } });
  next.addEventListener('click', goNext);
  function goNext() {
    clearTimeout(autoTimer);
    collect();
    var msg = STEPS[at].check();
    if (msg) { fail(msg); return; }
    if (STEPS[at].last) { submit(); return; }
    if (STEPS[at].gera) { gerarPlano(); return; }
    if (STEPS[at].id === 'cidade' && S.cidade.trim()) { try { document.cookie = 'vc_cidade=' + encodeURIComponent(S.cidade.trim()) + '; path=/; max-age=31536000; samesite=lax'; } catch (_) { /* ok */ } }
    at++; persist(); show(true);
  }
  function gerarPlano() {
    var box = $('#qgen'), lis = box.querySelectorAll('li'), i = 0;
    var rapido = matchMedia('(prefers-reduced-motion: reduce)').matches;
    box.hidden = false; next.disabled = true; back.hidden = true;
    var sum = stepEl.querySelector('.qsum'); if (sum) sum.hidden = true;
    lis[0].classList.add('is-on');
    var t = setInterval(function () {
      lis[i].classList.remove('is-on'); lis[i].classList.add('is-done'); i++;
      if (i < lis.length) { lis[i].classList.add('is-on'); return; }
      clearInterval(t); at++; persist(); show(true);
    }, rapido ? 250 : 900);
  }

  /* --------------------------------------------------------- envio -- */
  function submit() {
    var payload = JSON.parse(JSON.stringify(S));
    payload.cursos = payload.cursos.filter(function (c) { return c.nome.trim(); });
    if (payload.temExperiencia !== 'sim') payload.experiencias = [];
    payload.momento = (S.nivel === 'primeiro' || S.obstaculo === 'primeiro') ? 'primeiro' : S.obstaculo === 'mudando' ? 'mudar' : S.objetivo === 'salario' ? 'crescer' : 'recolocacao';
    if (ENVIAR) {
      payload = { arquivo: FILE.dados, nome: S.nome, cidade: S.cidade, idade: S.idade, whatsapp: S.whatsapp, email: S.email, linkedin: S.linkedin,
        vagas: S.vagas, vagaOutra: S.vagaOutra, foto: S.foto, consentimento: S.consentimento,
        prazo: S.prazo, entrevistas: S.entrevistas, obstaculo: S.obstaculo, setores: S.setores, nivel: S.nivel, tipo: S.tipo, modelo: S.modelo,
        salMin: S.salMin, salMax: S.salMax, objetivo: S.objetivo, momento: payload.momento };
    }
    $('#quiz').hidden = true;
    var load = $('#loading'); load.hidden = false;
    var lis = load.querySelectorAll('li'), i = 0;
    if (ENVIAR) ['Lendo seu currículo', 'Dando a nota do currículo atual', 'Reescrevendo para as vagas que você quer', 'Montando os dois modelos'].forEach(function (t, k) { if (lis[k]) lis[k].textContent = t; });
    lis[0].classList.add('is-on');
    var timer = setInterval(function () {
      if (i < lis.length - 1) { lis[i].classList.remove('is-on'); lis[i].classList.add('is-done'); i++; lis[i].classList.add('is-on'); }
    }, 6000);
    prepararArquivo(payload)
      .then(function (pl) { return fetch(ENVIAR ? '/api/importar' : '/api/analisar', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(pl) }); })
      .then(function (r) {
        return r.json().catch(function () { return { erro: r.status === 413 ? 'Arquivo grande demais. Envie um PDF menor ou uma foto do currículo.' : '' }; })
          .then(function (j) { if (!r.ok) { var e = new Error(j.erro || 'Não foi possível gerar agora.'); e.usarQuiz = j.usarQuiz; throw e; } return j; });
      })
      .then(function (j) {
        clearInterval(timer); evento(FLUXO + '_resultado_gerado');
        try { localStorage.removeItem(KEY); localStorage.setItem('vc_last_result', j.id); } catch (_) { /* ok */ }
        location.href = '/resultado/' + j.id;
      })
      .catch(function (e) {
        clearInterval(timer);
        load.hidden = true; $('#quiz').hidden = false; vistos[FLUXO + '_erro'] = 0; evento(FLUXO + '_erro');
        fail(e.message + (ENVIAR ? '' : ' Suas respostas continuam salvas.'));
        if (e.usarQuiz) err.insertAdjacentHTML('beforeend', ' <a href="/quiz">Fazer pelo quiz</a>');
      });
  }

  /* Arquivo acima de ~1 MB sobe antes, em pedaços de até 1,4 MB (o servidor aceita até 2 MB por
     requisição); o /api/importar recebe só o código do arquivo já enviado. */
  var PEDACO = 1400000;
  function prepararArquivo(payload) {
    if (!ENVIAR || !payload.arquivo || payload.arquivo.length <= PEDACO) return Promise.resolve(payload);
    var dados = payload.arquivo, total = dados.length, token = '';
    function manda(offset) {
      var parte = dados.slice(offset, offset + PEDACO);
      return fetch('/api/arquivo' + (token ? '/' + token : '') + '?offset=' + offset + '&total=' + total, { method: 'POST', headers: { 'Content-Type': 'text/plain' }, body: parte })
        .then(function (r) {
          return r.json().catch(function () { return {}; }).then(function (j) {
            if (!r.ok) { var e = new Error(j.erro || 'Não foi possível enviar o arquivo. Tente de novo.'); e.usarQuiz = j.usarQuiz; throw e; }
            token = j.token;
            return j.completo ? null : manda(offset + parte.length);
          });
        });
    }
    return manda(0).then(function () {
      var pl = {}; for (var k in payload) if (k !== 'arquivo') pl[k] = payload[k];
      pl.arquivoToken = token;
      return pl;
    });
  }

  /* Arrastar o currículo para a caixa do envio (computador). */
  ['dragenter', 'dragover'].forEach(function (t) {
    document.addEventListener(t, function (ev) {
      if (!ev.dataTransfer || [].indexOf.call(ev.dataTransfer.types || [], 'Files') < 0) return;
      ev.preventDefault();
      var box = stepEl.querySelector('.upl'); if (box) box.classList.add('upl--over');
    });
  });
  document.addEventListener('dragleave', function (ev) {
    if (ev.relatedTarget && document.documentElement.contains(ev.relatedTarget)) return;
    var box = stepEl.querySelector('.upl'); if (box) box.classList.remove('upl--over');
  });
  document.addEventListener('drop', function (ev) {
    if (!ev.dataTransfer || !ev.dataTransfer.files || !ev.dataTransfer.files.length) return;
    ev.preventDefault(); // nunca deixa o navegador abrir o arquivo no lugar do quiz
    var box = stepEl.querySelector('.upl'); if (box) box.classList.remove('upl--over');
    if (box) readCv(ev.dataTransfer.files[0]);
  });

  /* Cidade sugerida pela localização aproximada (só quando a pessoa ainda não escreveu). */
  if (!S.cidade) {
    fetch('/api/cidade').then(function (r) { return r.json(); }).then(function (j) {
      if (!j.cidade || S.cidade) return;
      CIDADE_SUGERIDA = S.cidade = j.cidade; persist();
      if (STEPS[at].id === 'cidade') show(false);
    }).catch(function () { /* sem sugestão */ });
  }

  // Volta a tela atual se o rascunho apontar para uma que não existe mais.
  if (at >= STEPS.length || (ENVIAR && !FILE)) at = 0;
  var pre = new URLSearchParams(location.search).get('vaga');
  if (pre && !S.vagas.length && DATA.VAGAS.some(function (v) { return v.id === pre; })) S.vagas = [pre];
  show(false);
})();
