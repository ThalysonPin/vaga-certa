'use strict';
/* Recuperação automática de quem não pagou, pelo WhatsApp (Evolution API) ou por e-mail (lib/email.js).
   As regras são as mesmas nos dois canais; o que muda é o contato e o jeito de enviar (ver CANAL_WHATS).

   Por padrão, apenas um aviso por pedido com Pix pendente, contado da criação do Pix.
   No modo geral, quem gerou o resultado e não pagou recebe até 2 mensagens no WhatsApp que informou:
   - a 1ª, X minutos depois de gerar o resultado: "resultado" (ainda não gerou o Pix) ou
     "pix" (gerou o Pix e não pagou);
   - a 2ª ("lembrete"), Y horas depois de gerar, se ainda não pagou (pode ser desligada).
   Regras: só pedidos com WhatsApp informado (contatoWhats, que "Parar avisos" no painel desliga), criados
   depois que a recuperação foi ligada, e só entre o horário de início e de fim (fuso de MS).
   Antes de cada envio o pedido é lido de novo: pagou, não envia. Uma mensagem por vez,
   no máximo uma por minuto, para não parecer disparo em massa.

   O registro dos envios fica em DATA_DIR/recuperacao.json, separado dos pedidos, para
   nunca sobrescrever um pagamento confirmado ao mesmo tempo. O do e-mail fica em recuperacao-email.json. */
const fs = require('node:fs');
const fsp = require('node:fs/promises');
const path = require('node:path');
const { VAGAS } = require('../public/js/vagas.js');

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
const PADRAO = { ativo: false, somentePix: true, url: '', instancia: '', apiKey: '', minutos: 30, lembrete: true, horas: 20, horaIni: 8, horaFim: 21, desde: '', msg: { ...MSG_PADRAO } };

/* (67) 99123-4567 → 5567991234567. Só números do Brasil com DDD. */
function fone(s) {
  let d = String(s || '').replace(/\D/g, '');
  if (d.length === 10 || d.length === 11) d = '55' + d;
  return /^55\d{10,11}$/.test(d) ? d : null;
}
const money = v => 'R$ ' + Number(v || 0).toFixed(2).replace('.', ',');
// Só letras, hífen e apóstrofo: o nome vem do formulário e não pode virar um link na mensagem.
const primeiroNome = s => { const n = (String(s || '').trim().split(/\s+/)[0] || '').replace(/[^\p{L}'’-]/gu, '').slice(0, 30); return n ? n.charAt(0).toUpperCase() + n.slice(1).toLowerCase() : 'tudo bem'; };

// Só os nomes da lista do site: o cargo digitado à mão não entra, porque poderia levar um link na mensagem.
function vagasDoPedido(r) {
  const ids = (r.respostas && r.respostas.vagas) || [], nomes = ids.filter(id => id !== 'qualquer').map(id => (VAGAS.find(v => v.id === id) || {}).nome).filter(Boolean).slice(0, 3);
  return nomes.length ? nomes.join(', ').replace(/, ([^,]*)$/, ' e $1') : 'as vagas que você escolheu';
}

/* Aviso da promoção com nome e data (ex.: Natal), do jeito que o site mostra. Vazio quando ela acaba e para
   quem tem outro preço (o antigo, ou um Pix gerado antes). O preço continua depois da data, então o texto
   diz "garantido até" e não que ele vai subir. */
function promocao(of, preco) {
  if (!of || !of.promo || !of.nome || !of.fim || Number(preco) !== Number(of.por)) return { promo: '', prazo: '' };
  const [a, m, d] = of.fim.split('-'), hoje = of.fim === of.hoje, valor = of.garantido ? 'preço garantido' : 'válido';
  return {
    promo: `${/natal/i.test(of.nome) ? '🎄 ' : ''}*${hoje ? 'Último dia: ' : ''}${of.nome.replace(/\*/g, '')}!* De ${money(of.de)} por *${money(of.por)}* (${of.desconto}% de desconto), ${valor} ${hoje ? 'só ' : ''}até ${hoje ? 'hoje, ' : ''}${d}/${m}/${a}.`,
    prazo: `: ${of.nome} ${hoje ? 'acaba hoje' : `até ${d}/${m}`}`
  };
}

function preencher(modelo, r, extra) {
  const sc = r.analise && r.analise.pontuacao;
  const nota = sc && sc.depois ? (sc.antes ? `a nota subiu de ${sc.antes.total} para ${sc.depois.total}` : `ficou com nota ${sc.depois.total} de 100`) : 'está pronto para as vagas que você escolheu';
  const valores = { nome: primeiroNome(r.pessoal && r.pessoal.nome), link: extra.link, preco: money(extra.preco), nota, vagas: vagasDoPedido(r), garantia: String(extra.link || '').replace(/\/resultado\/.*$/, '/reembolso'), ...promocao(extra.oferta, extra.preco) };
  return String(modelo || '').replace(/\{(nome|link|preco|nota|vagas|garantia|promo|prazo)\}/g, (_, k) => valores[k]).replace(/\n{3,}/g, '\n\n');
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

// Pedido fictício das mensagens de teste.
const EXEMPLO = { id: 'exemplo', pessoal: { nome: 'Teste' }, respostas: { vagas: ['atendente', 'vendedor'] }, analise: { pontuacao: { antes: { total: 41 }, depois: { total: 92 } } } };

/* Um canal diz onde está a configuração, quem pode receber e como enviar.
   enviar devolve { ok, erro }; com temporario: true a falha é do serviço (não da pessoa) e não conta como tentativa. */
const CANAL_WHATS = {
  config: 'recuperacao', arquivo: 'recuperacao.json',
  pronta: c => !!(c.url && c.instancia && c.apiKey),
  autorizado: r => !!(r.contatoWhats && fone(r.pessoal && r.pessoal.whatsapp)),
  enviar: (c, r, tipo, extra) => enviarTexto(c, fone(r.pessoal.whatsapp), preencher(c.msg[tipo] || MSG_PADRAO[tipo], r, extra))
};

/* ------------------------------------------------------------- motor -- */
function criar({ DATA, RESULTS, config, readResult, oferta, siteUrl, consultarPix, canal = CANAL_WHATS }) {
  const LOG = path.join(DATA, canal.arquivo);
  let log = {}; // id -> [{ tipo, em, ok, erro }]
  try { log = JSON.parse(fs.readFileSync(LOG, 'utf8')); } catch (_) { /* primeiro uso */ }
  const salvarLog = () => fsp.writeFile(LOG, JSON.stringify(log), { mode: 0o600 }).catch(() => {});
  const cfg = () => config[canal.config];
  const pendentes = new Map(); // só dados de agendamento, sem contatos
  const reconsultar = new Map(); // espera após indisponibilidade do gateway

  function agendamento(r) {
    const cob = r.cobranca;
    return {
      id: r.id, criado: Date.parse(r.criadoEm),
      tipo: cob?.status === 'PENDING' ? 'pix' : 'resultado',
      pixEm: cob?.id && cob.status === 'PENDING' && cob.ambiente === 'producao' ? Date.parse(cob.criadaEm) : NaN,
      expira: Date.parse(cob?.expira)
    };
  }

  function acompanhar(r) {
    if (!r || !r.id) return;
    const pedido = agendamento(r);
    if (r.pago || !canal.autorizado(r) || !Number.isFinite(pedido.criado) || Date.now() - pedido.criado > JANELA_MAX) {
      pendentes.delete(r.id);
      reconsultar.delete(r.id);
    } else pendentes.set(r.id, pedido);
  }
  try {
    for (const f of fs.readdirSync(RESULTS)) {
      if (!f.endsWith('.json')) continue;
      try { acompanhar(JSON.parse(fs.readFileSync(path.join(RESULTS, f), 'utf8'))); } catch (_) { /* ignora */ }
    }
  } catch (_) { /* sem pedidos */ }

  // A fila do painel e a do envio usam as mesmas regras, inclusive após trocar o público.
  function proxima(p, agora) {
    const c = cfg();
    if (!p || !c.ativo || p.criado < (Date.parse(c.desde) || 0) || agora - p.criado > JANELA_MAX) return null;
    const env = log[p.id] || [];
    const primeira = env.some(x => x.ok && (x.tipo === 'resultado' || x.tipo === 'pix'));
    let tipo = p.tipo, quando = p.criado + c.minutos * MIN;
    if (c.somentePix) {
      if (primeira || !Number.isFinite(p.pixEm) || p.expira <= agora) return null;
      quando = p.pixEm + c.minutos * MIN;
      if (quando >= p.expira) return null;
    } else if (primeira) {
      if (!c.lembrete || env.some(x => x.ok && x.tipo === 'lembrete')) return null;
      tipo = 'lembrete';
      quando = p.criado + c.horas * HORA;
    }
    if (quando > p.criado + JANELA_MAX || env.filter(x => !x.ok && x.tipo === tipo).length >= MAX_TENTATIVAS) return null;
    return { tipo, quando };
  }

  let ocupado = false, ultimoEnvio = 0;
  async function tick() {
    const c = cfg();
    if (ocupado || !c.ativo || !canal.pronta(c)) return;
    const h = horaLocal();
    if (h < c.horaIni || h >= c.horaFim) return;
    if (Date.now() - ultimoEnvio < MIN * 0.9) return; // no máximo 1 mensagem por minuto
    ocupado = true;
    try {
      const agora = Date.now(), fila = [];
      for (const [id, p] of pendentes) {
        if (agora - p.criado > JANELA_MAX) { pendentes.delete(id); reconsultar.delete(id); continue; }
        const item = proxima(p, agora);
        if (item && item.quando <= agora && !(reconsultar.get(id) > agora)) fila.push({ id, quando: item.quando });
      }
      fila.sort((a, b) => a.quando - b.quando);
      for (const { id } of fila) {
        let r = await readResult(id);
        if (!r) { pendentes.delete(id); continue; }
        acompanhar(r);
        const item = proxima(pendentes.get(id), Date.now());
        if (cfg() !== c) return;
        if (!item || item.quando > Date.now()) continue;
        const { tipo } = item;
        if (c.somentePix) {
          // O webhook pode estar atrasado. Na dúvida, não enviar.
          const cob = r.cobranca;
          let status;
          try { status = await consultarPix(cob, id); }
          catch (_) {
            reconsultar.set(id, Date.now() + 5 * MIN);
            console.error('[recuperacao] consulta Pix indisponível', id);
            continue;
          }
          r = await readResult(id);
          if (cfg() !== c || !c.ativo || horaLocal() < c.horaIni || horaLocal() >= c.horaFim) return;
          if (!r) { pendentes.delete(id); continue; }
          acompanhar(r);
          if (r.cobranca?.id !== cob.id) continue;
          if (status !== 'PENDING') { pendentes.delete(id); continue; }
          const atual = proxima(pendentes.get(id), Date.now());
          if (!atual || atual.quando > Date.now() || atual.tipo !== 'pix') continue;
        }
        const res = await canal.enviar(c, r, tipo, { link: `${siteUrl()}/resultado/${r.id}`, preco: (r.cobranca && r.cobranca.valor) || oferta(r).por, oferta: oferta(r) });
        if (!res.ok && res.temporario) {
          reconsultar.set(id, Date.now() + 5 * MIN);
          console.error('[recuperacao]', canal.config, id, res.erro);
          break;
        }
        (log[id] = log[id] || []).push({ tipo, em: new Date().toISOString(), ok: res.ok, ...(res.ok ? {} : { erro: res.erro }) });
        await salvarLog();
        ultimoEnvio = Date.now();
        if (!res.ok) console.error('[recuperacao]', canal.config, id, tipo, res.erro);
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
    const agora = Date.now();
    const naFila = [...pendentes.values()].filter(p => proxima(p, agora)).length;
    return { pessoas, enviadas, falhas, pagaram, naFila, itens: itens.slice(0, 100) };
  }
  async function enviarTeste(numero) {
    const n = fone(numero);
    if (!n) return { ok: false, erro: 'Número inválido. Use DDD + número, por exemplo (67) 99999-9999.' };
    const exemplo = EXEMPLO;
    const tipo = cfg().somentePix ? 'pix' : 'resultado';
    const texto = preencher(cfg().msg[tipo] || MSG_PADRAO[tipo], exemplo, { link: `${siteUrl()}/resultado/exemplo`, preco: oferta().por, oferta: oferta() });
    return enviarTexto(cfg(), n, '[Teste da Vaga Certa]\n\n' + texto);
  }

  return { acompanhar, tick, relatorio, enviarTeste, testar: () => testar(cfg()) };
}

module.exports = { criar, PADRAO, MSG_PADRAO, TIPOS, EXEMPLO, MIN, fone, preencher, primeiroNome };
