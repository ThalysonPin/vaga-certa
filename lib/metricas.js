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
   Na primeira vez, os pedidos que já existem entram pelas datas deles (backfill). */
const fs = require('node:fs');
const fsp = require('node:fs/promises');
const path = require('node:path');

const EVENTOS = new Set([
  'lp', 'quiz_visto', 'envio_visto', 'quiz_inicio', 'envio_inicio', 'resultado_visto', 'oferta_vista', 'clicou_pagar',
  'upsell_visto', 'saida_vista', 'saida_cta', 'saida_sair', 'cookies_aviso', 'cookies_sim', 'cookies_nao'
]);
const ROBO_RE = /bot|crawl|spider|slurp|facebookexternalhit|whatsapp|telegram|preview|discord|slack|curl|wget|headless|lighthouse/i;
const dinheiro = v => Math.round(Number(v) * 100) / 100;

function criar({ DATA, RESULTS, dia, contarSandbox = false }) {
  const FILE = path.join(DATA, 'metricas.json');
  let db = { dias: {}, backfill: false };
  try { db = { ...db, ...JSON.parse(fs.readFileSync(FILE, 'utf8')) }; } catch (_) { /* primeira vez */ }
  let sujo = false, timer = null;
  function salvar() {
    sujo = true; if (timer) return;
    timer = setTimeout(async () => {
      timer = null; if (!sujo) return; sujo = false;
      try { await fsp.writeFile(FILE + '.tmp', JSON.stringify(db)); await fsp.rename(FILE + '.tmp', FILE); } catch (e) { console.error('[metricas]', e.message); }
    }, 3000);
    timer.unref && timer.unref();
  }
  function somar(d, k, v = 1) {
    const x = db.dias[d] || (db.dias[d] = {});
    x[k] = k.endsWith('receita') ? dinheiro((x[k] || 0) + v) : (x[k] || 0) + v;
    salvar();
  }

  // Limite simples contra abuso: cada IP (ou rede de celular compartilhada) soma no máximo 30 vezes a mesma etapa por dia.
  let porIp = new Map(), diaIp = dia();
  function evento(nome, req) {
    if (!EVENTOS.has(nome)) return false;
    if (ROBO_RE.test(req.headers['user-agent'] || '')) return false;
    const hoje = dia();
    if (hoje !== diaIp) { porIp = new Map(); diaIp = hoje; }
    const ip = String(req.headers['x-forwarded-for'] || req.socket.remoteAddress || '').split(',')[0].trim();
    const k = ip + '|' + nome, n = porIp.get(k) || 0;
    if (n >= 30) return false;
    porIp.set(k, n + 1);
    somar(hoje, nome);
    return true;
  }

  const real = (pag, cob) => pag && ['asaas', 'abacatepay'].includes(pag.modo) && cob && (cob.ambiente === 'producao' || (contarSandbox && cob.ambiente === 'sandbox'));
  /* Chamado antes de gravar um pedido: conta o que for novo e marca em r.met. Devolve true se mudou. */
  function pedido(r) {
    if (!r || !r.id || r.apagado) return false;
    const met = r.met || {}; let mudou = false;
    const marca = (k, d, nome, v) => { if (met[k]) return; met[k] = 1; mudou = true; somar(d, nome, v); };
    if (r.criadoEm) marca('g', dia(r.criadoEm), 'resultado');
    if (r.cobranca) marca('p', dia(r.cobranca.criadaEm || r.criadoEm), 'pix');
    if (r.pagoEm && real(r.pagamento, r.cobranca)) { if (!met.v) { marca('v', dia(r.pagoEm), 'venda'); somar(dia(r.pagoEm), 'receita', Number(r.pagamento.valor) || 0); } }
    const u = r.upsell;
    if (u && u.cobranca) marca('up', dia(u.cobranca.criadaEm || u.pagoEm || r.criadoEm), 'up_pix');
    if (u && u.pagoEm && real(u.pagamento, u.cobranca)) { if (!met.uv) { marca('uv', dia(u.pagoEm), 'up_venda'); somar(dia(u.pagoEm), 'up_receita', Number(u.pagamento.valor) || 0); } }
    if (mudou) r.met = met;
    return mudou;
  }

  // Pedidos que já existiam antes das métricas: entram uma vez, pelas datas deles.
  async function backfill() {
    if (db.backfill) return 0;
    let n = 0;
    try {
      for (const f of await fsp.readdir(RESULTS)) {
        if (!f.endsWith('.json')) continue;
        try {
          const fp = path.join(RESULTS, f), r = JSON.parse(await fsp.readFile(fp, 'utf8'));
          if (pedido(r)) { await fsp.writeFile(fp, JSON.stringify(r), { mode: 0o600 }); n++; }
        } catch (_) { /* arquivo corrompido: pula */ }
      }
    } catch (_) { /* sem pasta */ }
    db.backfill = true; salvar();
    if (n) console.log(`[metricas] ${n} pedido(s) antigos somados`);
    return n;
  }

  function relatorio({ de = '', ate = '' } = {}) {
    const t = {}, serie = [];
    for (const d of Object.keys(db.dias).sort()) {
      if ((de && d < de) || (ate && d > ate)) continue;
      const x = db.dias[d];
      for (const [k, v] of Object.entries(x)) t[k] = k.endsWith('receita') ? dinheiro((t[k] || 0) + v) : (t[k] || 0) + v;
      serie.push({ dia: d, ...x });
    }
    const comVisita = Object.keys(db.dias).filter(d => Object.keys(db.dias[d]).some(k => EVENTOS.has(k))).sort();
    return { totais: t, dias: serie.reverse(), desde: Object.keys(db.dias).sort()[0] || '', desdeVisitas: comVisita[0] || '' };
  }

  return { evento, pedido, backfill, relatorio, EVENTOS };
}

module.exports = { criar, EVENTOS };
