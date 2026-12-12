'use strict';
/* Parceiros que divulgam com um link UTM próprio e ganham comissão sobre as vendas.

   - Cada parceiro tem usuário e senha próprios e um ou mais utm_source. Ele só vê as
     conversões desses utm_source (sem nome, telefone ou e-mail de ninguém).
   - Conversão: venda paga de verdade (Pix em produção, AbacatePay ou Asaas) de um pedido
     que chegou com UTM (o sandbox só conta com PARCEIROS_CONTAR_SANDBOX=1, para testes), ou um lançamento manual feito no painel do superadmin.
   - Estornos continuam na lista, marcados, e não geram comissão.
   - Repasses: pagamentos feitos ao parceiro, registrados no painel. Saldo = comissão − repasses.

   Arquivos em DATA_DIR: parceiros.json (parceiros, lançamentos manuais, repasses, segredo das
   sessões) e utm-visitas.json (visitas por dia, utm_source e utm_medium). */
const fs = require('node:fs');
const fsp = require('node:fs/promises');
const path = require('node:path');
const crypto = require('node:crypto');

const TZ = 'America/Campo_Grande';
const fmtDia = new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' });
// Dia (AAAA-MM-DD) no fuso do Mato Grosso do Sul.
const dia = d => fmtDia.format(d ? new Date(d) : new Date());
const DIA_RE = /^\d{4}-\d{2}-\d{2}$/;
const limpaUtm = v => String(v == null ? '' : v).toLowerCase().trim().replace(/\s+/g, '-').replace(/[^a-z0-9._-]/g, '').slice(0, 60);
const dinheiro = v => Math.round(Number(v) * 100) / 100;
const novoId = () => crypto.randomBytes(9).toString('base64url');
const USUARIO_RE = /^[a-z0-9._-]{3,40}$/;
const PRODUTOS = ['Currículo', 'E-books', 'Outro'];

function hashSenha(senha) {
  const sal = crypto.randomBytes(16);
  const h = crypto.scryptSync(String(senha), sal, 32);
  return `scrypt:${sal.toString('hex')}:${h.toString('hex')}`;
}
function confereSenha(senha, guardada) {
  const [tipo, sal, h] = String(guardada || '').split(':');
  if (tipo !== 'scrypt' || !sal || !h) return false;
  const calc = crypto.scryptSync(String(senha), Buffer.from(sal, 'hex'), 32);
  const esperado = Buffer.from(h, 'hex');
  return esperado.length === calc.length && crypto.timingSafeEqual(calc, esperado);
}

/* Conversões de um pedido do site: a compra principal e a oferta extra (e-books), cada uma
   com seu valor. Pagamentos no modo teste ou no sandbox não contam. */
function conversoesDoPedido(r, contarSandbox = false) {
  const out = [];
  const utm = r.utm || {};
  const base = { origem: 'site', pedido: r.id, source: utm.source || '', medium: utm.medium || '', campaign: utm.campaign || '' };
  const real = (pag, cob) => pag && ['asaas', 'abacatepay'].includes(pag.modo) && cob && (cob.ambiente === 'producao' || (contarSandbox && cob.ambiente === 'sandbox'));
  if (r.pagoEm && real(r.pagamento, r.cobranca)) {
    out.push({ ...base, id: r.id, produto: 'Currículo', data: r.pagoEm, dia: dia(r.pagoEm), valor: dinheiro(r.pagamento.valor || 0), status: r.pagamento.estorno || !r.pago ? 'estornado' : 'pago' });
  }
  const u = r.upsell;
  if (u && u.pagoEm && real(u.pagamento, u.cobranca)) {
    out.push({ ...base, id: `${r.id}.up`, produto: 'E-books', data: u.pagoEm, dia: dia(u.pagoEm), valor: dinheiro(u.pagamento.valor || 0), status: u.estorno || !u.pago ? 'estornado' : 'pago' });
  }
  return out;
}

function criar(DATA, { contarSandbox = false } = {}) {
  const FILE = path.join(DATA, 'parceiros.json');
  const VIS = path.join(DATA, 'utm-visitas.json');
  let db = { parceiros: [], manuais: [], repasses: [], segredo: '' };
  try { db = { ...db, ...JSON.parse(fs.readFileSync(FILE, 'utf8')) }; } catch (_) { /* primeira vez */ }
  const salvarSync = () => fs.writeFileSync(FILE, JSON.stringify(db, null, 2), { mode: 0o600 });
  if (!db.segredo) { db.segredo = crypto.randomBytes(32).toString('hex'); salvarSync(); }
  const salvar = () => fsp.writeFile(FILE, JSON.stringify(db, null, 2), { mode: 0o600 });

  /* ---------------------------------------------------------- visitas -- */
  let visitas = {};
  try { visitas = JSON.parse(fs.readFileSync(VIS, 'utf8')); } catch (_) { /* nenhuma ainda */ }
  let timerVis = null;
  function contarVisita(source, medium) {
    source = limpaUtm(source); medium = limpaUtm(medium);
    if (!source) return;
    const k = `${dia()}|${source}|${medium}`;
    visitas[k] = (visitas[k] || 0) + 1;
    if (!timerVis) timerVis = setTimeout(() => { timerVis = null; fsp.writeFile(VIS, JSON.stringify(visitas), { mode: 0o600 }).catch(() => {}); }, 5000);
  }
  function salvarVisitasAgora() { if (timerVis) { clearTimeout(timerVis); timerVis = null; } try { fs.writeFileSync(VIS, JSON.stringify(visitas), { mode: 0o600 }); } catch (_) { /* ignora */ } }

  /* ------------------------------------------------------- conversões -- */
  const indice = new Map(); // pedido -> conversões do site
  function indexar(r) {
    if (!r || !r.id) return;
    const cs = conversoesDoPedido(r, contarSandbox);
    if (cs.length) indice.set(r.id, cs); else indice.delete(r.id);
  }
  function indexarPasta(dir) {
    let n = 0;
    for (const f of fs.readdirSync(dir)) {
      if (!f.endsWith('.json')) continue;
      try { indexar(JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8'))); n++; } catch (_) { /* arquivo corrompido */ }
    }
    return n;
  }
  const manuaisComoConversao = () => db.manuais.map(x => ({ origem: 'manual', id: x.id, pedido: null, source: x.source, medium: x.medium, campaign: x.campaign || '', produto: x.produto, data: `${x.dia}T12:00:00-04:00`, dia: x.dia, valor: x.valor, status: 'pago', nota: x.nota || '' }));

  // Dono de cada utm_source (um source pertence a um parceiro só).
  const donoDe = source => db.parceiros.find(p => p.utms.includes(source)) || null;

  /* Filtro comum: período (dias AAAA-MM-DD, inclusive), lista de sources permitidos (parceiro),
     um source e um medium específicos. */
  function filtrar(lista, { de, ate, sources, source, medium } = {}) {
    return lista.filter(c =>
      (!de || c.dia >= de) && (!ate || c.dia <= ate) &&
      (!sources || sources.includes(c.source)) &&
      (source == null || source === '' || c.source === (source === '(direto)' ? '' : source)) &&
      (medium == null || medium === '' || c.medium === (medium === '(sem medium)' ? '' : medium)));
  }
  function visitasNo({ de, ate, sources, source, medium } = {}) {
    let n = 0;
    for (const [k, v] of Object.entries(visitas)) {
      const [d, s, md] = k.split('|');
      if ((de && d < de) || (ate && d > ate) || (sources && !sources.includes(s)) || (source && s !== source) || (medium && md !== (medium === '(sem medium)' ? '' : medium))) continue;
      n += v;
    }
    return n;
  }
  function todas() {
    const out = [];
    for (const cs of indice.values()) out.push(...cs);
    out.push(...manuaisComoConversao());
    return out.sort((a, b) => String(b.data).localeCompare(String(a.data)));
  }
  const comComissao = (c, pct) => ({ ...c, comissao: c.status === 'pago' ? dinheiro(c.valor * pct / 100) : 0 });
  function totais(lista) {
    const pagas = lista.filter(c => c.status === 'pago');
    return {
      vendas: pagas.length, estornos: lista.length - pagas.length,
      faturamento: dinheiro(pagas.reduce((s, c) => s + c.valor, 0)),
      comissao: dinheiro(pagas.reduce((s, c) => s + (c.comissao || 0), 0))
    };
  }
  const comissaoTotal = p => dinheiro(todas().filter(c => p.utms.includes(c.source) && c.status === 'pago').reduce((s, c) => s + c.valor * p.comissao / 100, 0));
  const repassado = p => dinheiro(db.repasses.filter(x => x.parceiroId === p.id).reduce((s, x) => s + x.valor, 0));
  const saldo = p => dinheiro(comissaoTotal(p) - repassado(p));

  /* Visão do superadmin: tudo, com o parceiro e a comissão de cada conversão. */
  function relatorioAdmin(f = {}) {
    const lista = filtrar(todas(), f).map(c => { const p = donoDe(c.source); return { ...comComissao(c, p ? p.comissao : 0), parceiro: p ? p.nome : '' }; });
    const porSource = {};
    for (const c of lista) {
      const k = c.source || '(direto)';
      const s = porSource[k] || (porSource[k] = { source: k, parceiro: c.parceiro, vendas: 0, estornos: 0, faturamento: 0, comissao: 0, visitas: 0 });
      if (c.status === 'pago') { s.vendas++; s.faturamento = dinheiro(s.faturamento + c.valor); s.comissao = dinheiro(s.comissao + c.comissao); } else s.estornos++;
    }
    for (const [k, v] of Object.entries(visitas)) {
      const [d, s, md] = k.split('|');
      if ((f.de && d < f.de) || (f.ate && d > f.ate) || (f.source && f.source !== s) || (f.medium && md !== (f.medium === '(sem medium)' ? '' : f.medium))) continue;
      const p = donoDe(s);
      const x = porSource[s] || (porSource[s] = { source: s, parceiro: p ? p.nome : '', vendas: 0, estornos: 0, faturamento: 0, comissao: 0, visitas: 0 });
      x.visitas += v;
    }
    const sources = new Set(Object.keys(visitas).map(k => k.split('|')[1]));
    const mediums = new Set(Object.keys(visitas).map(k => k.split('|')[2]));
    for (const c of todas()) { sources.add(c.source || '(direto)'); mediums.add(c.medium); }
    db.parceiros.forEach(p => p.utms.forEach(u => sources.add(u)));
    return {
      totais: { ...totais(lista), visitas: visitasNo(f) },
      porSource: Object.values(porSource).sort((a, b) => b.faturamento - a.faturamento || b.visitas - a.visitas),
      itens: lista.slice(0, 500),
      opcoes: { sources: [...sources].filter(Boolean).sort(), mediums: [...mediums].map(m => m || '(sem medium)').sort() }
    };
  }

  /* Visão do parceiro: só os sources dele e nada que identifique o cliente. */
  function relatorioParceiro(p, f = {}) {
    const sources = p.utms;
    const fs2 = { ...f, sources, source: f.source && sources.includes(f.source) ? f.source : '' };
    const lista = filtrar(todas(), fs2).map(c => {
      const x = comComissao(c, p.comissao);
      return { data: x.data, dia: x.dia, source: x.source, medium: x.medium, campaign: x.campaign, produto: x.produto, valor: x.valor, comissao: x.comissao, status: x.status, manual: x.origem === 'manual' };
    });
    const mediums = new Set();
    for (const k of Object.keys(visitas)) { const [, s, md] = k.split('|'); if (sources.includes(s)) mediums.add(md || '(sem medium)'); }
    for (const c of todas()) if (sources.includes(c.source)) mediums.add(c.medium || '(sem medium)');
    return {
      parceiro: { nome: p.nome, usuario: p.usuario, comissao: p.comissao, utms: p.utms },
      totais: { ...totais(lista), visitas: visitasNo(fs2) },
      saldo: { comissaoTotal: comissaoTotal(p), repassado: repassado(p), aReceber: saldo(p) },
      repasses: db.repasses.filter(x => x.parceiroId === p.id).sort((a, b) => b.dia.localeCompare(a.dia)).map(x => ({ dia: x.dia, valor: x.valor, nota: x.nota || '' })),
      itens: lista.slice(0, 500),
      opcoes: { sources, mediums: [...mediums].sort() }
    };
  }

  /* --------------------------------------------------------- parceiros -- */
  const publico = p => ({ id: p.id, nome: p.nome, usuario: p.usuario, utms: p.utms, comissao: p.comissao, ativo: p.ativo, criadoEm: p.criadoEm, comissaoTotal: comissaoTotal(p), repassado: repassado(p), aReceber: saldo(p) });
  const listar = () => db.parceiros.map(publico);
  const porId = id => db.parceiros.find(p => p.id === id) || null;
  const erro = m => Object.assign(new Error(m), { status: 400 });

  function validar(dados, atual) {
    const nome = String(dados.nome == null ? (atual ? atual.nome : '') : dados.nome).trim().slice(0, 80);
    if (!nome) throw erro('Informe o nome do parceiro.');
    const usuario = String(dados.usuario == null ? (atual ? atual.usuario : '') : dados.usuario).trim().toLowerCase();
    if (!USUARIO_RE.test(usuario)) throw erro('Usuário: de 3 a 40 letras minúsculas, números, ponto, hífen ou sublinhado.');
    if (db.parceiros.some(p => p.usuario === usuario && p !== atual)) throw erro('Esse usuário já existe.');
    const brutos = dados.utms == null ? (atual ? atual.utms : []) : (Array.isArray(dados.utms) ? dados.utms : String(dados.utms).split(/[,\n]/));
    const utms = [...new Set(brutos.map(limpaUtm).filter(Boolean))].slice(0, 20);
    if (!utms.length) throw erro('Informe pelo menos um utm_source para o parceiro.');
    for (const u of utms) { const d = donoDe(u); if (d && d !== atual) throw erro(`O utm_source "${u}" já é do parceiro ${d.nome}.`); }
    const comissao = dados.comissao == null ? (atual ? atual.comissao : 50) : Number(dados.comissao);
    if (!(comissao >= 0 && comissao <= 100)) throw erro('A comissão vai de 0 a 100%.');
    const ativo = dados.ativo == null ? (atual ? atual.ativo : true) : !!dados.ativo;
    return { nome, usuario, utms, comissao: Math.round(comissao * 100) / 100, ativo };
  }
  async function criarParceiro(dados) {
    const v = validar(dados, null);
    if (String(dados.senha || '').length < 8) throw erro('A senha precisa ter pelo menos 8 caracteres.');
    const p = { id: novoId(), ...v, senha: hashSenha(dados.senha), sv: 1, criadoEm: new Date().toISOString() };
    db.parceiros.push(p); await salvar();
    return publico(p);
  }
  async function editarParceiro(id, dados) {
    const p = porId(id); if (!p) throw Object.assign(new Error('Parceiro não encontrado.'), { status: 404 });
    const v = validar(dados, p);
    if (dados.senha) {
      if (String(dados.senha).length < 8) throw erro('A senha precisa ter pelo menos 8 caracteres.');
      p.senha = hashSenha(dados.senha); p.sv = (p.sv || 1) + 1; // derruba as sessões abertas
    }
    if (p.ativo && !v.ativo) p.sv = (p.sv || 1) + 1;
    Object.assign(p, v); await salvar();
    return publico(p);
  }
  async function apagarParceiro(id) {
    const n = db.parceiros.length;
    db.parceiros = db.parceiros.filter(p => p.id !== id);
    db.repasses = db.repasses.filter(x => x.parceiroId !== id);
    if (db.parceiros.length === n) throw Object.assign(new Error('Parceiro não encontrado.'), { status: 404 });
    await salvar();
  }

  /* ----------------------------------------------- lançamentos manuais -- */
  async function addManual(d) {
    const source = limpaUtm(d.source);
    if (!source) throw erro('Informe o utm_source da conversão.');
    const valor = dinheiro(d.valor);
    if (!(valor > 0 && valor <= 100000)) throw erro('Informe um valor maior que zero.');
    const diaC = DIA_RE.test(d.dia || '') ? d.dia : dia();
    if (diaC > dia()) throw erro('A data não pode ser no futuro.');
    const x = { id: `m_${novoId()}`, dia: diaC, source, medium: limpaUtm(d.medium), campaign: limpaUtm(d.campaign), valor, produto: PRODUTOS.includes(d.produto) ? d.produto : 'Currículo', nota: String(d.nota || '').trim().slice(0, 140), criadoEm: new Date().toISOString() };
    db.manuais.push(x); await salvar();
    return x;
  }
  async function removerManual(id) {
    const n = db.manuais.length;
    db.manuais = db.manuais.filter(x => x.id !== id);
    if (db.manuais.length === n) throw Object.assign(new Error('Lançamento não encontrado.'), { status: 404 });
    await salvar();
  }

  /* ---------------------------------------------------------- repasses -- */
  async function addRepasse(d) {
    const p = porId(d.parceiroId); if (!p) throw Object.assign(new Error('Parceiro não encontrado.'), { status: 404 });
    const valor = dinheiro(d.valor);
    if (!(valor > 0 && valor <= 100000)) throw erro('Informe um valor maior que zero.');
    const x = { id: `r_${novoId()}`, parceiroId: p.id, dia: DIA_RE.test(d.dia || '') ? d.dia : dia(), valor, nota: String(d.nota || '').trim().slice(0, 140), criadoEm: new Date().toISOString() };
    db.repasses.push(x); await salvar();
    return x;
  }
  async function removerRepasse(id) {
    const n = db.repasses.length;
    db.repasses = db.repasses.filter(x => x.id !== id);
    if (db.repasses.length === n) throw Object.assign(new Error('Repasse não encontrado.'), { status: 404 });
    await salvar();
  }
  const repassesAdmin = () => db.repasses.map(x => ({ ...x, parceiro: (porId(x.parceiroId) || {}).nome || '' })).sort((a, b) => b.dia.localeCompare(a.dia));
  const manuaisAdmin = () => db.manuais.slice().sort((a, b) => b.dia.localeCompare(a.dia));

  /* ----------------------------------------------------- login e sessão -- */
  const assinar = s => crypto.createHmac('sha256', db.segredo).update(s).digest('base64url');
  function entrar(usuario, senha) {
    const p = db.parceiros.find(x => x.usuario === String(usuario || '').trim().toLowerCase());
    // Confere a senha mesmo sem usuário, para o tempo de resposta não revelar quem existe.
    const ok = confereSenha(senha, p ? p.senha : 'scrypt:00:00') && p && p.ativo;
    if (!ok) return null;
    const corpo = `${p.id}.${Date.now() + 7 * 864e5}.${p.sv || 1}`;
    return `${corpo}.${assinar(corpo)}`;
  }
  function daSessao(token) {
    const partes = String(token || '').split('.');
    if (partes.length !== 4) return null;
    const corpo = partes.slice(0, 3).join('.');
    const a = Buffer.from(assinar(corpo)), b = Buffer.from(partes[3]);
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
    const p = porId(partes[0]);
    if (!p || !p.ativo || +partes[1] < Date.now() || String(p.sv || 1) !== partes[2]) return null;
    return p;
  }

  return {
    contarVisita, salvarVisitasAgora, indexar, indexarPasta, relatorioAdmin, relatorioParceiro,
    listar, criarParceiro, editarParceiro, apagarParceiro, addManual, removerManual, manuaisAdmin,
    addRepasse, removerRepasse, repassesAdmin, entrar, daSessao, donoDe
  };
}

module.exports = { criar, limpaUtm, dia, conversoesDoPedido, PRODUTOS };
