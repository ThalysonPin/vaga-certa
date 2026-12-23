'use strict';
/* Métricas do funil, só números por dia (DATA/metricas.json). Nada identifica a pessoa:
   o navegador manda só o nome da etapa ("lp", "quiz_visto"...), uma vez por sessão, sem cookie
   e sem identificador; o servidor soma +1 no dia. Robôs (pelo user-agent) não contam.

   Etapas do navegador (EVENTOS) e etapas do servidor, contadas uma vez por pedido quando o pedido
   é gravado (marcadas em r.met para não contar de novo):
     resultado      resultado gerado (dia em que foi criado)
     pix            pedido que gerou Pix do currículo
     venda/receita  pagamento real (gateway em produção; sandbox só com PARCEIROS_CONTAR_SANDBOX=1)
     up_pix         pedido que gerou Pix dos e-books
     up_venda/up_receita  e-books pagos
   Na primeira vez, os pedidos que já existem entram pelas datas deles (backfill).

   Funil: as visitas só existem a partir de db.inicio (momento em que a contagem do navegador começou).
   Para o funil não comparar 1 visita com 96 resultados antigos, os pedidos criados depois desse momento
   contam também em f_resultado, f_pix, f_venda (marcas fg, fp, fv), e relatorio() devolve "funil"
   só com esses e com as etapas do navegador contadas depois do início.

   Por origem (utm_source): db.src[dia][source] guarda as mesmas contas separadas pela origem da pessoa
   (cookie vc_utm no navegador; r.utm.source no pedido; sem origem = "(direto)"). As etapas do navegador
   por origem começam em db.inicioSrc; os pedidos antigos entram uma vez pelas marcas r.met (backfill).
   O funil por origem usa só pedidos criados depois de db.inicioSrc (marcas sfg, sfp, sfv). */
const fs = require('node:fs');
const fsp = require('node:fs/promises');
const path = require('node:path');

const EVENTOS = new Set([
  'lp', 'quiz_visto', 'envio_visto', 'quiz_inicio', 'envio_inicio', 'resultado_visto', 'oferta_vista', 'clicou_pagar',
  // Pix: pix_auto = copiado sozinho ao gerar; pix_copiado = toque no botão; pix_codigo = um dos dois.
  'pix_auto', 'pix_codigo', 'pix_copiado', 'pix_falha_copia', 'up_pix_copiado', 'up_pix_falha_copia',
  'upsell_visto', 'saida_vista', 'saida_cta', 'saida_sair', 'cookies_aviso', 'cookies_sim', 'cookies_nao',
  // Envio do currículo: tentativas, erros por motivo e PDF escaneado que virou resultado.
  'envio_gerar', 'envio_escaneado', 'envio_recusado',
  'envio_erro', 'envio_erro_arquivo', 'envio_erro_nao_curriculo', 'envio_erro_leitura', 'envio_erro_conexao', 'envio_erro_outro'
]);
const ROBO_RE = /bot|crawl|spider|slurp|facebookexternalhit|whatsapp|telegram|preview|discord|slack|curl|wget|headless|lighthouse/i;
const dinheiro = v => Math.round(Number(v) * 100) / 100;

function criar({ DATA, RESULTS, dia, contarSandbox = false }) {
  const FILE = path.join(DATA, 'metricas.json');
  let db = { dias: {}, backfill: false };
  try { db = { ...db, ...JSON.parse(fs.readFileSync(FILE, 'utf8')) }; } catch (_) { /* primeira vez */ }
  // Instalações que já contavam visitas antes do campo "inicio": o funil recomeça agora, e as visitas
  // já somadas hoje ficam guardadas para serem descontadas do funil (sem horário, não dá para separar).
  if (!db.inicio && Object.values(db.dias).some(x => Object.keys(x).some(k => EVENTOS.has(k)))) {
    const hoje = dia();
    db.inicio = new Date().toISOString();
    db.antes = { dia: hoje, n: Object.fromEntries(Object.entries(db.dias[hoje] || {}).filter(([k]) => EVENTOS.has(k))) };
  }
  db.src = db.src || {};
  if (!db.inicioSrc) db.inicioSrc = new Date().toISOString();
  let sujo = false, timer = null;
  function salvar() {
    sujo = true; if (timer) return;
    timer = setTimeout(async () => {
      timer = null; if (!sujo) return; sujo = false;
      try { await fsp.writeFile(FILE + '.tmp', JSON.stringify(db)); await fsp.rename(FILE + '.tmp', FILE); } catch (e) { console.error('[metricas]', e.message); }
    }, 3000);
    timer.unref && timer.unref();
  }
  const add = (x, k, v) => { x[k] = k.endsWith('receita') ? dinheiro((x[k] || 0) + v) : (x[k] || 0) + v; };
  function somar(d, k, v = 1) { add(db.dias[d] || (db.dias[d] = {}), k, v); salvar(); }
  const ORIGEM_RE = /^[a-z0-9._-]{1,60}$/;
  const origem = s => (s && ORIGEM_RE.test(s) ? s : '(direto)');
  function somarSrc(d, src, k, v = 1) {
    const dd = db.src[d] || (db.src[d] = {});
    add(dd[src] || (dd[src] = {}), k, v); salvar();
  }

  // Limite simples contra abuso: cada IP (ou rede de celular compartilhada) soma no máximo 30 vezes a mesma etapa por dia.
  let porIp = new Map(), diaIp = dia();
  function evento(nome, req, source) {
    if (!EVENTOS.has(nome)) return false;
    if (ROBO_RE.test(req.headers['user-agent'] || '')) return false;
    const hoje = dia();
    if (hoje !== diaIp) { porIp = new Map(); diaIp = hoje; }
    const ip = String(req.headers['x-forwarded-for'] || req.socket.remoteAddress || '').split(',')[0].trim();
    const k = ip + '|' + nome, n = porIp.get(k) || 0;
    if (n >= 30) return false;
    porIp.set(k, n + 1);
    if (!db.inicio) db.inicio = new Date().toISOString();
    somar(hoje, nome);
    somarSrc(hoje, origem(source), nome);
    return true;
  }

  const real = (pag, cob) => pag && ['asaas', 'abacatepay'].includes(pag.modo) && cob && (cob.ambiente === 'producao' || (contarSandbox && cob.ambiente === 'sandbox'));
  /* O que um pedido soma, como [marca, dia, chave, valor]. A mesma marca pode somar duas chaves (venda + receita). */
  function basicos(r) {
    const o = [];
    if (r.criadoEm) o.push(['g', dia(r.criadoEm), 'resultado', 1]);
    if (r.cobranca) o.push(['p', dia(r.cobranca.criadaEm || r.criadoEm), 'pix', 1]);
    if (r.pagoEm && real(r.pagamento, r.cobranca)) o.push(['v', dia(r.pagoEm), 'venda', 1], ['v', dia(r.pagoEm), 'receita', Number(r.pagamento.valor) || 0]);
    const u = r.upsell;
    if (u && u.cobranca) o.push(['up', dia(u.cobranca.criadaEm || u.pagoEm || r.criadoEm), 'up_pix', 1]);
    if (u && u.pagoEm && real(u.pagamento, u.cobranca)) o.push(['uv', dia(u.pagoEm), 'up_venda', 1], ['uv', dia(u.pagoEm), 'up_receita', Number(u.pagamento.valor) || 0]);
    return o;
  }
  // Funil: só pedidos criados depois que a contagem de visitas começou (limiar), com marcas próprias (pref).
  function doFunil(r, limiar, pref) {
    if (!limiar || !r.criadoEm || r.criadoEm < limiar) return [];
    const o = [[pref + 'g', dia(r.criadoEm), 'f_resultado', 1]];
    if (r.cobranca) o.push([pref + 'p', dia(r.cobranca.criadaEm || r.criadoEm), 'f_pix', 1]);
    if (r.pagoEm && real(r.pagamento, r.cobranca)) o.push([pref + 'v', dia(r.pagoEm), 'f_venda', 1]);
    return o;
  }
  const origemDo = r => origem(r.utm && r.utm.source);
  /* Chamado antes de gravar um pedido: conta o que for novo e marca em r.met. Devolve true se mudou. */
  function pedido(r) {
    if (!r || !r.id || r.apagado) return false;
    const met = r.met || {}, novas = new Set(), src = origemDo(r);
    const conta = (lista, fn) => { for (const [f, d, k, v] of lista) { if (met[f] && !novas.has(f)) continue; novas.add(f); fn(d, k, v); } };
    // Enquanto os pedidos antigos não foram somados por origem, quem faz isso é o backfill (pelas marcas).
    conta(basicos(r), (d, k, v) => { somar(d, k, v); if (db.backfillSrc) somarSrc(d, src, k, v); });
    conta(doFunil(r, db.inicio, 'f'), (d, k, v) => somar(d, k, v));
    conta(doFunil(r, db.inicioSrc, 'sf'), (d, k, v) => somarSrc(d, src, k, v));
    if (!novas.size) return false;
    for (const f of novas) met[f] = 1;
    r.met = met;
    return true;
  }

  // Pedidos que já existiam antes das métricas: entram uma vez, pelas datas deles.
  async function arquivos() { try { return (await fsp.readdir(RESULTS)).filter(f => f.endsWith('.json')); } catch (_) { return []; } }
  async function backfill() {
    let n = 0;
    if (!db.backfill) {
      for (const f of await arquivos()) {
        try {
          const fp = path.join(RESULTS, f), r = JSON.parse(await fsp.readFile(fp, 'utf8'));
          if (pedido(r)) { await fsp.writeFile(fp, JSON.stringify(r), { mode: 0o600 }); n++; }
        } catch (_) { /* arquivo corrompido: pula */ }
      }
      db.backfill = true; salvar();
      if (n) console.log(`[metricas] ${n} pedido(s) antigos somados`);
    }
    // Por origem: soma uma vez o que cada pedido já tinha somado no total (marcas em r.met).
    if (!db.backfillSrc) {
      let k = 0;
      for (const f of await arquivos()) {
        try {
          const r = JSON.parse(await fsp.readFile(path.join(RESULTS, f), 'utf8'));
          if (!r.met || r.apagado) continue;
          const src = origemDo(r);
          for (const [fl, d, key, v] of basicos(r)) if (r.met[fl]) somarSrc(d, src, key, v);
          k++;
        } catch (_) { /* pula */ }
      }
      db.backfillSrc = true; salvar();
      if (k) console.log(`[metricas] ${k} pedido(s) somados por origem`);
    }
    return n;
  }

  // Origens que já apareceram, das que mais trazem gente para as que menos.
  function origens() {
    const n = {};
    for (const dd of Object.values(db.src)) for (const [s, x] of Object.entries(dd)) n[s] = (n[s] || 0) + (x.lp || 0) + (x.quiz_visto || 0) + (x.envio_visto || 0) + (x.resultado || 0);
    return Object.keys(n).sort((a, b) => n[b] - n[a] || a.localeCompare(b));
  }
  function relatorio({ de = '', ate = '', source = '' } = {}) {
    const t = {}, serie = [];
    const base = source ? db.src : db.dias;
    for (const d of Object.keys(base).sort()) {
      if ((de && d < de) || (ate && d > ate)) continue;
      const x = source ? (base[d][source] || null) : base[d];
      if (!x) continue;
      for (const [k, v] of Object.entries(x)) t[k] = k.endsWith('receita') ? dinheiro((t[k] || 0) + v) : (t[k] || 0) + v;
      serie.push({ dia: d, ...x });
    }
    // Funil: etapas do navegador + pedidos criados depois do início (f_*), descontando o que veio antes do início.
    const funil = {};
    for (const [k, v] of Object.entries(t)) {
      if (EVENTOS.has(k)) funil[k] = v;
      else if (k.startsWith('f_')) funil[k.slice(2)] = v;
    }
    if (!source && db.antes && (!de || db.antes.dia >= de) && (!ate || db.antes.dia <= ate))
      for (const [k, v] of Object.entries(db.antes.n)) funil[k] = Math.max(0, (funil[k] || 0) - v);
    for (const k of ['resultado', 'pix', 'venda']) funil[k] = funil[k] || 0;
    const ini = source ? db.inicioSrc : db.inicio;
    return { totais: t, funil, dias: serie.reverse(), desde: Object.keys(db.dias).sort()[0] || '', inicio: ini || '', desdeVisitas: ini ? dia(ini) : '', source, origens: origens() };
  }

  return { evento, pedido, backfill, relatorio, EVENTOS };
}

module.exports = { criar, EVENTOS, ROBO_RE };
