'use strict';
/* Recuperação automática pelo WhatsApp (Evolution API).

   Quem gerou o resultado e não pagou recebe até 2 mensagens no WhatsApp que informou:
   - a 1ª, X minutos depois de gerar o resultado: "resultado" (ainda não gerou o Pix) ou
     "pix" (gerou o Pix e não pagou);
   - a 2ª ("lembrete"), Y horas depois de gerar, se ainda não pagou (pode ser desligada).
   Regras: só pedidos com WhatsApp informado (contatoWhats, que "Parar avisos" no painel desliga), criados
   depois que a recuperação foi ligada, e só entre o horário de início e de fim (fuso de MS).
   Antes de cada envio o pedido é lido de novo: pagou, não envia. Uma mensagem por vez,
   no máximo uma por minuto, para não parecer disparo em massa.

   O registro dos envios fica em DATA_DIR/recuperacao.json, separado dos pedidos, para
   nunca sobrescrever um pagamento confirmado ao mesmo tempo. */
const fs = require('node:fs');
const fsp = require('node:fs/promises');
const path = require('node:path');

const TZ = 'America/Campo_Grande';
const horaLocal = d => Number(new Intl.DateTimeFormat('en-GB', { timeZone: TZ, hour: '2-digit', hourCycle: 'h23' }).format(d || new Date()));
const TIPOS = ['resultado', 'pix', 'lembrete'];
// Nos testes, RECUPERACAO_MINUTO_MS / RECUPERACAO_HORA_MS encurtam o relógio (ex.: 1 min = 200 ms).
const MIN = Number(process.env.RECUPERACAO_MINUTO_MS) || 60e3;
const HORA = Number(process.env.RECUPERACAO_HORA_MS) || 3600e3;
const JANELA_MAX = 72 * HORA; // depois de 3 dias, para de tentar
const MAX_TENTATIVAS = 3; // falhas de envio por mensagem

const MSG_PADRAO = {
  resultado: 'Oi, {nome}! Aqui é da Vaga Certa 👋\n\nSeu currículo novo ficou pronto e {nota}. Para baixar os PDFs (simples e com foto) e a carta de apresentação, é só liberar aqui:\n{link}\n\nA oferta de {preco} acaba em breve. E tem garantia de 100%: se você se candidatar com ele e não passar em nenhuma oportunidade, devolvemos o valor.\n\nQualquer dúvida, é só responder esta mensagem.',
  pix: 'Oi, {nome}! Aqui é da Vaga Certa 👋\n\nVi que você gerou o Pix de {preco} para liberar seu currículo, mas o pagamento ainda não apareceu por aqui. O código Pix continua na sua página:\n{link}\n\nÉ só copiar e colar no app do banco, em Pix copia e cola. Assim que pagar, os PDFs liberam na hora.\n\nFicou alguma dúvida? Responda esta mensagem que eu te ajudo.',
  lembrete: '{nome}, seu currículo continua guardado na Vaga Certa:\n{link}\n\nEle já está pronto para as vagas que você escolheu. O preço de {preco} acaba em breve, e você tem garantia de 100% do dinheiro de volta.'
};
const PADRAO = { ativo: false, url: '', instancia: '', apiKey: '', minutos: 30, lembrete: true, horas: 20, horaIni: 8, horaFim: 21, desde: '', msg: { ...MSG_PADRAO } };

/* (67) 99123-4567 → 5567991234567. Só números do Brasil com DDD. */
function fone(s) {
  let d = String(s || '').replace(/\D/g, '');
  if (d.length === 10 || d.length === 11) d = '55' + d;
  return /^55\d{10,11}$/.test(d) ? d : null;
}
const money = v => 'R$ ' + Number(v || 0).toFixed(2).replace('.', ',');
const primeiroNome = s => { const n = String(s || '').trim().split(/\s+/)[0] || ''; return n ? n.charAt(0).toUpperCase() + n.slice(1).toLowerCase() : 'tudo bem'; };

function preencher(modelo, r, extra) {
  const sc = r.analise && r.analise.pontuacao;
  const nota = sc && sc.depois ? (sc.antes ? `a nota subiu de ${sc.antes.total} para ${sc.depois.total}` : `ficou com nota ${sc.depois.total} de 100`) : 'está pronto para as vagas que você escolheu';
  const valores = { nome: primeiroNome(r.pessoal && r.pessoal.nome), link: extra.link, preco: money(extra.preco), nota };
  return String(modelo || '').replace(/\{(nome|link|preco|nota)\}/g, (_, k) => valores[k]);
}

/* ---------------------------------------------------------- Evolution -- */
async function chamar(cfg, metodo, rota, corpo, timeoutMs = 15000) {
  const base = String(cfg.url || '').replace(/\/+$/, '');
  const ctrl = new AbortController(); const t = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const r = await fetch(base + rota, { method: metodo, headers: { apikey: cfg.apiKey, 'Content-Type': 'application/json' }, body: corpo ? JSON.stringify(corpo) : undefined, signal: ctrl.signal });
    const txt = await r.text(); let j = null; try { j = JSON.parse(txt); } catch (_) { /* resposta sem JSON */ }
    if (!r.ok) {
      const m = j && (j.response && j.response.message || j.message || j.error);
      if (Array.isArray(m) && m.some(x => x && x.exists === false)) return { ok: false, status: r.status, erro: 'Esse número não tem WhatsApp.' };
      return { ok: false, status: r.status, erro: `Evolution respondeu ${r.status}${m ? ': ' + (Array.isArray(m) ? JSON.stringify(m) : String(m)) : ''}`.slice(0, 300) };
    }
    return { ok: true, status: r.status, dados: j };
  } catch (e) {
    return { ok: false, status: 0, erro: e.name === 'AbortError' ? 'A Evolution não respondeu em 15 s.' : `Não foi possível falar com a Evolution: ${e.message}`.slice(0, 300) };
  } finally { clearTimeout(t); }
}
const enviarTexto = (cfg, numero, texto) => chamar(cfg, 'POST', `/message/sendText/${encodeURIComponent(cfg.instancia)}`, { number: numero, text: texto });
async function testar(cfg) {
  const r = await chamar(cfg, 'GET', `/instance/connectionState/${encodeURIComponent(cfg.instancia)}`);
  if (!r.ok) return r;
  const estado = (r.dados && (r.dados.instance && r.dados.instance.state || r.dados.state)) || '';
  return { ok: estado === 'open', estado, erro: estado === 'open' ? '' : `A instância está "${estado || 'desconhecida'}". Conecte o WhatsApp dela na Evolution (estado "open").` };
}

/* ------------------------------------------------------------- motor -- */
function criar({ DATA, RESULTS, config, readResult, oferta, siteUrl }) {
  const LOG = path.join(DATA, 'recuperacao.json');
  let log = {}; // id -> [{ tipo, em, ok, erro }]
  try { log = JSON.parse(fs.readFileSync(LOG, 'utf8')); } catch (_) { /* primeiro uso */ }
  const salvarLog = () => fsp.writeFile(LOG, JSON.stringify(log), { mode: 0o600 }).catch(() => {});
  const cfg = () => config.recuperacao;
  const pendentes = new Map(); // id -> criadoEm (ms)

  function acompanhar(r) {
    if (!r || !r.id) return;
    const criado = Date.parse(r.criadoEm || 0);
    if (r.pago || !r.contatoWhats || !fone(r.pessoal && r.pessoal.whatsapp) || Date.now() - criado > JANELA_MAX) pendentes.delete(r.id);
    else pendentes.set(r.id, criado);
  }
  try {
    for (const f of fs.readdirSync(RESULTS)) {
      if (!f.endsWith('.json')) continue;
      try { acompanhar(JSON.parse(fs.readFileSync(path.join(RESULTS, f), 'utf8'))); } catch (_) { /* ignora */ }
    }
  } catch (_) { /* sem pedidos */ }

  const pronta = c => !!(c.url && c.instancia && c.apiKey);
  // Qual mensagem esse pedido deve receber agora (ou null).
  function proxima(r, agora) {
    const c = cfg(), env = log[r.id] || [];
    const okDe = t => env.some(x => x.ok && x.tipo === t);
    const falhas = t => env.filter(x => !x.ok && x.tipo === t).length;
    const idade = agora - Date.parse(r.criadoEm);
    const primeira = okDe('resultado') || okDe('pix');
    if (!primeira) {
      if (idade < c.minutos * MIN) return null;
      const t = r.cobranca && r.cobranca.status === 'PENDING' ? 'pix' : 'resultado';
      return falhas(t) >= MAX_TENTATIVAS ? null : t;
    }
    if (c.lembrete && !okDe('lembrete') && idade >= c.horas * HORA && falhas('lembrete') < MAX_TENTATIVAS) return 'lembrete';
    return null;
  }
  function concluido(r) {
    const c = cfg(), env = log[r.id] || [];
    const okDe = t => env.some(x => x.ok && x.tipo === t);
    return (okDe('resultado') || okDe('pix')) && (!c.lembrete || okDe('lembrete'));
  }

  let ocupado = false, ultimoEnvio = 0;
  async function tick() {
    const c = cfg();
    if (ocupado || !c.ativo || !pronta(c)) return;
    const h = horaLocal();
    if (h < c.horaIni || h >= c.horaFim) return;
    if (Date.now() - ultimoEnvio < MIN * 0.9) return; // no máximo 1 mensagem por minuto
    ocupado = true;
    try {
      const desde = Date.parse(c.desde || 0) || 0;
      const fila = [...pendentes.entries()].filter(([, t]) => t >= desde).sort((a, b) => a[1] - b[1]);
      for (const [id] of fila) {
        const r = await readResult(id); // sempre a versão mais nova: pagou, não envia
        if (!r) { pendentes.delete(id); continue; }
        acompanhar(r);
        if (!pendentes.has(id)) continue;
        if (concluido(r)) { pendentes.delete(id); continue; }
        const tipo = proxima(r, Date.now());
        if (!tipo) continue;
        const texto = preencher(c.msg[tipo] || MSG_PADRAO[tipo], r, { link: `${siteUrl()}/resultado/${r.id}`, preco: (r.cobranca && r.cobranca.valor) || oferta().por });
        const res = await enviarTexto(c, fone(r.pessoal.whatsapp), texto);
        (log[id] = log[id] || []).push({ tipo, em: new Date().toISOString(), ok: res.ok, ...(res.ok ? {} : { erro: res.erro }) });
        await salvarLog();
        ultimoEnvio = Date.now();
        if (!res.ok) console.error('[recuperacao]', id, tipo, res.erro);
        break; // uma mensagem por vez
      }
    } catch (e) { console.error('[recuperacao]', e.message); } finally { ocupado = false; }
  }
  const timer = setInterval(() => { tick(); }, Number(process.env.RECUPERACAO_TICK_MS) || 20e3);
  timer.unref();

  /* Painel: últimos envios e quantos pagaram depois da mensagem. */
  async function relatorio() {
    const itens = [];
    let pessoas = 0, enviadas = 0, falhas = 0, pagaram = 0;
    for (const [id, env] of Object.entries(log)) {
      const oks = env.filter(x => x.ok);
      enviadas += oks.length; falhas += env.length - oks.length;
      if (oks.length) pessoas++;
      const r = await readResult(id);
      const pagouDepois = !!(r && r.pago && oks.length && Date.parse(r.pagoEm || 0) > Date.parse(oks[0].em));
      if (pagouDepois) pagaram++;
      for (const x of env) itens.push({ id, nome: r ? primeiroNome(r.pessoal && r.pessoal.nome) : '', tipo: x.tipo, em: x.em, ok: x.ok, erro: x.erro || '', pagou: !!(r && r.pago) });
    }
    itens.sort((a, b) => b.em.localeCompare(a.em));
    // Aguardando: pedidos depois de ligar que ainda vão receber alguma mensagem.
    const c = cfg(), desde = Date.parse(c.desde || 0) || 0;
    const esgotado = id => { const env = log[id] || []; return !env.some(x => x.ok) && env.filter(x => !x.ok).length >= MAX_TENTATIVAS; };
    const naFila = c.ativo ? [...pendentes.entries()].filter(([id, t]) => t >= desde && !concluido({ id }) && !esgotado(id)).length : 0;
    return { pessoas, enviadas, falhas, pagaram, naFila, itens: itens.slice(0, 100) };
  }
  async function enviarTeste(numero) {
    const n = fone(numero);
    if (!n) return { ok: false, erro: 'Número inválido. Use DDD + número, por exemplo (67) 99999-9999.' };
    const exemplo = { id: 'exemplo', pessoal: { nome: 'Teste' }, analise: { pontuacao: { antes: { total: 41 }, depois: { total: 92 } } } };
    const texto = preencher(cfg().msg.resultado || MSG_PADRAO.resultado, exemplo, { link: `${siteUrl()}/resultado/exemplo`, preco: oferta().por });
    return enviarTexto(cfg(), n, '[Teste da Vaga Certa]\n\n' + texto);
  }

  return { acompanhar, tick, relatorio, enviarTeste, testar: () => testar(cfg()) };
}

module.exports = { criar, PADRAO, MSG_PADRAO, TIPOS, fone, preencher };
