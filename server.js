'use strict';
/* Vaga Certa · servidor (Node 18+, sem dependências)
   Páginas:  /  /quiz  /resultado/:id  /curriculo/:id/:versao  /admin-secret
   API:      POST /api/analisar · GET /api/resultado/:id · POST /api/checkout/:id
             GET /api/checkout/:id/status · POST /api/resultado/:id/vip
             POST /api/pagamento/webhook (Asaas)
             POST /api/pagamento/webhook/abacatepay (AbacatePay) */
const http = require('node:http');
const fs = require('node:fs');
const fsp = require('node:fs/promises');
const path = require('node:path');
const crypto = require('node:crypto');
const zlib = require('node:zlib');

const ROOT = __dirname;
loadEnv(path.join(ROOT, '.env'));

const ai = require('./lib/ai');
const CV = require('./public/js/cv.js');
const PDF = require('./lib/pdf');
const asaas = require('./lib/asaas');
const abacate = require('./lib/abacatepay');
const importador = require('./lib/importar');
const lp = require('./lib/lp');
const geo = require('./lib/geo');
const parceirosLib = require('./lib/parceiros');
const paginas = require('./lib/paginas');
const linkedin = require('./lib/linkedin');
const recuperacaoLib = require('./lib/recuperacao');
const emailLib = require('./lib/email');
const metricasLib = require('./lib/metricas');
const metaLib = require('./lib/meta');

const PORT = +process.env.PORT || 3000;
const PUBLIC = path.join(ROOT, 'public');
const VIEWS = path.join(ROOT, 'views');
const DATA = process.env.DATA_DIR ? path.resolve(process.env.DATA_DIR) : path.join(ROOT, 'data');
const RESULTS = path.join(DATA, 'results');
const CONFIG_FILE = path.join(DATA, 'config.json');
const EBOOKS = path.join(DATA, 'ebooks');
fs.mkdirSync(RESULTS, { recursive: true });
fs.mkdirSync(EBOOKS, { recursive: true });
const FOTOS_PRO = path.join(DATA, 'fotos-pro'); // fotos profissionais geradas por IA (currículo bônus)
fs.mkdirSync(FOTOS_PRO, { recursive: true });
// Parceiros, conversões por UTM e repasses (lib/parceiros.js).
const parc = parceirosLib.criar(DATA, { contarSandbox: process.env.PARCEIROS_CONTAR_SANDBOX === '1' });
// Métricas do funil (lib/metricas.js): contagem anônima por dia, sem cookie.
let met = null;
parc.indexarPasta(RESULTS);

function loadEnv(file) {
  try {
    for (const line of fs.readFileSync(file, 'utf8').split(/\r?\n/)) {
      const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
      if (m && !(m[1] in process.env)) process.env[m[1]] = m[2].replace(/^["']|["']$/g, '');
    }
  } catch (_) { /* sem .env */ }
}

/* ------------------------------------------------------------- config -- */
const DEFAULT_CONFIG = {
  apiKey: '',
  model: ai.DEFAULT_MODEL,
  temperature: 0.6,
  maxTokens: 3000,
  systemPrompt: ai.DEFAULT_PROMPT,
  aiEnabled: true,
  paymentMode: 'desligado', // desligado | teste | abacatepay (principal) | asaas
  abacateKey: '',
  abacateWebhookSecret: '',
  asaasEnv: process.env.ASAAS_ENV === 'producao' ? 'producao' : 'sandbox',
  asaasKey: '',
  asaasWebhookToken: '',
  // Preço do produto principal (editável no painel). "de" é o preço de comparação, riscado na oferta.
  preco: { por: 12.9, de: 64.5 },
  // Oferta por tempo limitado: vazio = "acaba em breve"; com data (AAAA-MM-DD), o desconto vale até o fim desse dia.
  ofertaFim: '',
  // Nome da promoção (ex.: "Promoção de Natal"), mostrado junto do desconto. Vazio = sem nome.
  ofertaNome: '',
  // Depois da data de fim: false = volta o preço de comparação; true = acaba só o nome e o preço com desconto continua.
  ofertaManter: false,
  // Preço de quem gerou o resultado antes de uma mudança de valor: { ate, por, de }.
  precoAntigo: null,
  // Recuperação automática pelo WhatsApp (Evolution API), para quem gerou o resultado e não pagou.
  recuperacao: recuperacaoLib.PADRAO,
  // E-mail: conta de envio (SMTP) e recuperação por e-mail (lib/email.js).
  email: emailLib.PADRAO,
  recuperacaoEmail: emailLib.RECUP_PADRAO,
  // Upsell oferecido depois da compra: até 3 e-books em PDF enviados pelo painel.
  // Print de um depoimento real na oferta do resultado (imagem enviada pelo painel).
  depoimento: { texto: '' },
  upsell: { ativo: false, titulo: 'Kit com 3 e-books para conseguir sua vaga', descricao: 'Guias práticos para usar junto com o seu currículo.', preco: 19.9, precoDe: 0, ebooks: [{}, {}, {}] },
  siteUrl: process.env.SITE_URL || `http://localhost:${PORT}`,
  // WhatsApp do suporte (só números, com 55 e DDD), mostrado depois da compra e no Pix.
  suporteWhatsapp: '5567981728232',
  // Caminho "Enviar meu currículo" (precisa da IA para ler o arquivo).
  importarAtivo: true,
  // Currículo bônus: quem manda foto ganha uma versão com a foto refeita por IA.
  fotoIA: true,
  fotoIAModelo: ai.FOTO_MODEL,
  // Chaves da OpenRouter: o site usa a primeira com saldo e pula as recusadas (sem crédito, inválidas).
  apiKeys: [],
  // Quem escreve os currículos e cartas: 'openrouter' ou 'anthropic' (API do Claude). A foto é sempre pela OpenRouter.
  provedorIA: 'openrouter',
  anthropicKey: '',
  anthropicModelo: ai.ANTHROPIC_MODEL,
  anthropicEsforco: 'medium',
  // Pedidos sem pagamento são apagados depois desse número de dias (LGPD: prazo de guarda).
  retencaoDias: 90,
  // Destaque de resultados na página inicial (vazio esconde).
  resultado: { numero: '+100', texto: 'pessoas passaram de fase em processos seletivos com nossos currículos otimizados' }
};
let config = { ...DEFAULT_CONFIG };
let salvo = null;
try { salvo = JSON.parse(fs.readFileSync(CONFIG_FILE, 'utf8')); config = { ...DEFAULT_CONFIG, ...salvo }; } catch (_) { /* primeira vez */ }
if (config.paymentMode === 'gateway') config.paymentMode = 'asaas';
config.upsell = { ...DEFAULT_CONFIG.upsell, ...(config.upsell || {}) };
config.depoimento = { ...DEFAULT_CONFIG.depoimento, ...(config.depoimento || {}) };
config.upsell.ebooks = [0, 1, 2].map(i => (config.upsell.ebooks || [])[i] || {});
config.preco = { ...DEFAULT_CONFIG.preco, ...(config.preco || {}) };
/* Promoção de Natal de 2026: na primeira vez que esta versão sobe, troca o preço que estava no ar
   (R$ 16,90, de R$ 91,00) por R$ 19,89. Depois de 26/12 acaba o nome "Promoção de Natal" e o preço de
   R$ 19,89 continua como promoção. Quem já tinha resultado continua com o preço antigo.
   Roda uma vez só: depois disso vale o que estiver salvo no painel. */
const NATAL = { por: 19.89, fim: '2026-12-26', nome: 'Promoção de Natal' };
if (salvo && !salvo.precoAntigo && config.preco.por === 16.9 && config.preco.de === 91) {
  config.precoAntigo = { ate: new Date().toISOString(), por: config.preco.por, de: config.preco.de };
  config.preco = { por: NATAL.por, de: config.preco.de };
  config.ofertaFim = NATAL.fim; config.ofertaNome = NATAL.nome; config.ofertaManter = true;
  try { fs.writeFileSync(CONFIG_FILE, JSON.stringify(config, null, 2), { mode: 0o600 }); console.log('[oferta] Promoção de Natal ligada: R$ 19,89 (o nome sai depois de 26/12/2026).'); }
  catch (e) { console.error('[oferta] não consegui salvar a Promoção de Natal:', e.message); }
}
config.recuperacao = { ...recuperacaoLib.PADRAO, ...(config.recuperacao || {}) };
config.recuperacao.msg = { ...recuperacaoLib.MSG_PADRAO, ...(config.recuperacao.msg || {}) };
config.email = { ...emailLib.PADRAO, ...(config.email || {}) };
config.recuperacaoEmail = emailLib.textosAtuais(config.recuperacaoEmail);
delete config.promoLimite; delete config.vendidas; // contador manual de vagas (substituído pela oferta por tempo)
function chavesOpenRouter() {
  const lista = [...(config.apiKeys || []).map(k => k.key), config.apiKey, process.env.OPENROUTER_API_KEY].filter(Boolean);
  return [...new Set(lista)];
}
const chaveAnthropic = () => config.anthropicKey || process.env.ANTHROPIC_API_KEY || '';
const effective = () => { const ks = chavesOpenRouter(); return { ...config, apiKeys: ks, apiKey: ai.primeiraChave(ks) || ks[0] || '', anthropicKey: chaveAnthropic() }; };
// A IA de texto está pronta: ligada e com chave do provedor escolhido que não está pausada.
const iaNoAr = () => config.aiEnabled !== false && !!ai.primeiraChave([ai.chaveIA(effective())]);
const asaasCfg = () => ({
  env: config.asaasEnv === 'producao' ? 'producao' : 'sandbox',
  apiKey: config.asaasKey || process.env.ASAAS_API_KEY || '',
  webhookToken: config.asaasWebhookToken || process.env.ASAAS_WEBHOOK_TOKEN || ''
});
const abacateCfg = () => ({
  apiKey: config.abacateKey || process.env.ABACATEPAY_API_KEY || '',
  webhookSecret: config.abacateWebhookSecret || process.env.ABACATEPAY_WEBHOOK_SECRET || ''
});
/* Gateways de Pix: o painel escolhe qual gera as cobranças novas. Cada cobrança guarda o seu
   gateway, então trocar no painel não perde a confirmação de quem já gerou um Pix. */
const GATEWAYS = ['abacatepay', 'asaas'];
const NOME_GATEWAY = { abacatepay: 'AbacatePay', asaas: 'Asaas' };
const DO_GATEWAY = { abacatepay: 'da AbacatePay', asaas: 'do Asaas' };
const online = () => GATEWAYS.includes(config.paymentMode);
const gatewayDe = c => (c && c.gateway) || 'asaas';
const temChave = g => !!(g === 'abacatepay' ? abacateCfg().apiKey : asaasCfg().apiKey);
const buscarCobranca = c => gatewayDe(c) === 'abacatepay' ? abacate.getPayment(abacateCfg(), c.id) : asaas.getPayment(asaasCfg(), c.id);
const valorPago = (c, pay) => gatewayDe(c) === 'abacatepay' ? Number(c.valor) : Number(pay.value);
const perdida = (c, pay) => (gatewayDe(c) === 'abacatepay' ? abacate.LOST : asaas.LOST).has(pay.status);
/* Confere uma cobrança no gateway antes de liberar. Na AbacatePay o valor é o que o
   servidor pediu ao criar o Pix (a consulta devolve só id e status). */
function pagoConfere(c, pay, ref, minimo) {
  if (!pay || !c || pay.id !== c.id) return false;
  if (gatewayDe(c) === 'abacatepay') {
    if (pay.amount != null && Number(pay.amount) !== Math.round(100 * Number(c.valor))) return false;
    return abacate.PAID.has(pay.status) && Number(c.valor) + 0.001 >= minimo;
  }
  return pay.externalReference === ref && Number(pay.value) + 0.001 >= minimo && asaas.PAID.has(pay.status);
}
async function saveConfig(dados = config) { await fsp.writeFile(CONFIG_FILE, JSON.stringify(dados, null, 2), { mode: 0o600 }); }

/* ---------------------------------------------------------- resultados -- */
const ID_RE = /^[A-Za-z0-9_-]{12,32}$/;
const resultPath = id => path.join(RESULTS, `${id}.json`);
async function readResult(id, { interno = false } = {}) {
  if (!ID_RE.test(id)) return null;
  let r; try { r = JSON.parse(await fsp.readFile(resultPath(id), 'utf8')); } catch (_) { return null; }
  if (r && r.apagado && !interno) return null; // dados apagados a pedido do titular: só sobra o registro da venda
  // Link do LinkedIn curto e sem UTM em tudo o que sai do pedido, inclusive nos currículos já criados.
  if (r && r.pessoal && r.pessoal.linkedin) r.pessoal.linkedin = linkedin.limpo(r.pessoal.linkedin);
  if (r && r.analise && r.analise.curriculo) r.analise.curriculo = linkedin.nosTextos(r.analise.curriculo);
  // Currículos gerados antes do preenchimento obrigatório também saem completos.
  if (r && r.analise && r.respostas) {
    try { ai.fillGaps(r.analise, r.respostas); if (!r.analise.pontuacao) r.analise.pontuacao = ai.pontuacao(r.analise, r.respostas); } catch (_) { /* mantém como está */ }
  }
  return r;
}
/* ---------------------------------------------------- privacidade (LGPD) --
   apagarDados: pedido sem pagamento some por inteiro; pedido pago vira só o registro da venda
   (valor, data, cobrança, UTM), para a contabilidade e a comissão de parceiros, sem dado pessoal.
   Pedidos não pagos são apagados sozinhos depois de config.retencaoDias (padrão 90). */
async function apagarFotos(id) {
  for (const f of [`${id}.png`, `${id}.jpg`, `${id}.erro`]) await fsp.rm(path.join(FOTOS_PRO, f), { force: true });
}
const vendeu = r => !!(r.pago || r.pagoEm || (r.upsell && (r.upsell.pago || r.upsell.pagoEm)));
async function apagarDados(id) {
  const r = await readResult(id, { interno: true });
  if (!r) return null;
  await apagarFotos(id);
  if (!vendeu(r)) { await fsp.rm(resultPath(id), { force: true }); parc.indexar({ id }); acompanharAvisos({ id, pago: true }); return 'apagado'; }
  const cob = c => c ? { id: c.id, gateway: c.gateway, ambiente: c.ambiente, status: c.status, valor: c.valor } : null;
  const u = r.upsell;
  const resto = {
    id: r.id, criadoEm: r.criadoEm, apagado: true, apagadoEm: new Date().toISOString(),
    pago: r.pago, pagoEm: r.pagoEm, pagamento: r.pagamento, cobranca: cob(r.cobranca), utm: r.utm,
    upsell: u ? { pago: u.pago, pagoEm: u.pagoEm, pagamento: u.pagamento, cobranca: cob(u.cobranca), estorno: u.estorno } : undefined,
    pessoal: { nome: '' }
  };
  await fsp.writeFile(resultPath(id), JSON.stringify(resto), { mode: 0o600 });
  parc.indexar(resto); acompanharAvisos({ id, pago: true });
  return 'anonimizado';
}
async function limparAntigos() {
  const dias = Math.max(7, Number(config.retencaoDias) || 90), limite = Date.now() - dias * 864e5;
  let n = 0;
  try {
    for (const f of await fsp.readdir(RESULTS)) {
      if (!f.endsWith('.json')) continue;
      try {
        const r = JSON.parse(await fsp.readFile(path.join(RESULTS, f), 'utf8'));
        if (!vendeu(r) && Date.parse(r.criadoEm) < limite) { await apagarDados(r.id); n++; }
      } catch (_) { /* arquivo corrompido: deixa */ }
    }
  } catch (_) { /* sem pasta */ }
  if (n) console.log(`[privacidade] ${n} pedido(s) sem pagamento com mais de ${dias} dias apagado(s)`);
  return n;
}
setTimeout(() => { limparAntigos(); setInterval(limparAntigos, 6 * 3600e3).unref(); }, 5000).unref();
met = metricasLib.criar({ DATA, RESULTS, dia: parceirosLib.dia, contarSandbox: process.env.PARCEIROS_CONTAR_SANDBOX === '1' });
setTimeout(() => met.backfill(), 1500).unref();

// Meta (lib/meta.js): API de Conversões. A compra é enviada aqui, depois de met.pedido marcar a venda real.
const mkt = metaLib.criar({ cookies, clientIp, siteUrl: () => siteBase(), robo: req => metricasLib.ROBO_RE.test(req.headers['user-agent'] || '') });
async function writeResult(r) { met.pedido(r); mkt.pedido(r); await fsp.writeFile(resultPath(r.id), JSON.stringify(r), { mode: 0o600 }); parc.indexar(r); acompanharAvisos(r); }
// Recuperação pelo WhatsApp (lib/recuperacao.js) e e-mails (lib/email.js). Os links usam o endereço público do site.
const siteBase = () => String(config.siteUrl || '').replace(/\/+$/, '');
let recup = null, recupEmail = null, correio = null;
const acompanharAvisos = r => { for (const x of [recup, correio, recupEmail]) if (x) x.acompanhar(r); };
setImmediate(() => {
  const base = { DATA, RESULTS, config, readResult, oferta, siteUrl: siteBase, consultarPix: async (c, id) => {
    const g = gatewayDe(c);
    if (!GATEWAYS.includes(g) || !temChave(g)) throw new Error('Gateway indisponível');
    const pay = await buscarCobranca(c);
    if (!pay?.status || pay.id !== c.id || (g === 'asaas' && pay.externalReference !== id)) throw new Error('Pix não identificado');
    return pay.status;
  } };
  recup = recuperacaoLib.criar(base);
  correio = emailLib.criar(base);
  recupEmail = recuperacaoLib.criar({ ...base, canal: correio.canal });
});
// Contador real de currículos gerados, mostrado na página inicial (só aparece a partir de 50).
let totalCurriculos = 0;
try { totalCurriculos = fs.readdirSync(RESULTS).filter(f => f.endsWith('.json')).length; } catch (_) { /* pasta vazia */ }

/* ----------------------------------------------- oferta por tempo limitado --
   Sem data de fim, a página diz que o desconto "acaba em breve". Com data, o desconto
   vale até o fim desse dia (fuso de MS) e depois volta o preço de comparação (cheio), ou continua
   o mesmo, sem nome e sem prazo, se ofertaManter estiver ligado.
   O valor fica travado na cobrança Pix gerada, então quem gerou o Pix paga o que viu.
   Com o pedido (r), respeita o preço antigo de quem gerou o resultado antes da mudança. */
const descontoPct = (por, de) => de > por && por > 0 ? Math.round((1 - por / de) * 100) : 0;
// "Oferta por tempo limitado: acaba em breve" / "acaba hoje" / "vale até 15/12".
function prazoOferta(of) {
  if (!of.fim) return 'Oferta por tempo limitado: o desconto acaba em breve';
  if (of.fim === of.hoje) return 'Último dia: o desconto acaba hoje, às 23h59';
  return `Oferta por tempo limitado: o desconto vale até ${of.fim.slice(8, 10)}/${of.fim.slice(5, 7)}`;
}
function oferta(r) {
  const por = Number(config.preco.por), de = Math.max(Number(config.preco.de) || 0, por);
  const fim = /^\d{4}-\d{2}-\d{2}$/.test(config.ofertaFim || '') ? config.ofertaFim : '';
  const noPrazo = !fim || parceirosLib.dia() <= fim, manter = !!config.ofertaManter;
  const promo = de > por && (noPrazo || manter);
  const atual = { de, por: promo ? por : de, desconto: promo ? descontoPct(por, de) : 0, promo, fim: promo && noPrazo ? fim : '', hoje: parceirosLib.dia(), nome: promo && noPrazo ? config.ofertaNome || '' : '',
    // O preço não acaba na data: as páginas dizem "preço garantido até", não "desconto só até".
    garantido: !!(promo && noPrazo && fim && manter) };
  const v = config.precoAntigo;
  if (r && r.criadoEm && v && r.criadoEm < v.ate && v.por < atual.por) return { ...atual, de: v.de, por: v.por, desconto: descontoPct(v.por, v.de), promo: v.de > v.por, fim: '', nome: '', garantido: false, fixo: true };
  return atual;
}

function upsellView(r) {
  const u = r.upsell || {};
  if (u.pago) return { pago: true, ebooks: config.upsell.ebooks.map((e, i) => ({ n: i + 1, titulo: e.titulo || `E-book ${i + 1}` })).filter(e => fs.existsSync(ebookFile(e.n))) };
  const of = upsellOferta();
  if (!of) return undefined;
  const c = u.cobranca;
  return { pago: false, oferta: of, temCliente: config.paymentMode === 'abacatepay' || !!(r.cobranca && r.cobranca.customer), pix: c && c.status === 'PENDING' && pixValido(c) ? pixPublico(c) : undefined };
}

async function publicView(r) {
  const paid = !!r.pago;
  const p = r.pessoal || {};
  const { titulo_perfil, pontuacao, problemas, resumo_ia, qualidades, compatibilidade } = r.analise || {};
  return {
    id: r.id, criadoEm: r.criadoEm, pago: paid, vipAte: r.vipAte || null,
    preco: oferta(r), pagamento: config.paymentMode, carta: paid,
    pix: !paid && r.cobranca && r.cobranca.status === 'PENDING' && pixValido(r.cobranca)
      ? pixPublico(r.cobranca)
      : undefined,
    // Antes da compra a página recebe apenas a análise, sem os documentos.
    pessoal: paid ? p : { nome: String(p.nome || '').trim().split(/\s+/)[0], foto: !!p.foto },
    analise: paid ? r.analise : { titulo_perfil, pontuacao, problemas, resumo_ia, qualidades, compatibilidade },
    vip: paid ? (r.vip || {}) : undefined,
    upsell: paid ? upsellView(r) : undefined,
    suporte: suporteView(),
    depoimento: paid ? undefined : depoimentoView(),
    prova: { total: totalCurriculos, numero: config.resultado?.numero || '', texto: config.resultado?.texto || '' },
    plano: planoView(r),
    envio: envioView(r),
    fotoPro: fotoProView(r),
    mt: mkt.view(r)
  };
}
function suporteView() {
  const d = String(config.suporteWhatsapp || '').replace(/\D/g, '');
  if (d.length < 12) return null;
  const n = d.slice(2);
  return { numero: d, rotulo: `(${n.slice(0, 2)}) ${n.slice(2, n.length - 4)}-${n.slice(-4)}` };
}
/* ------------------------------------------------- foto profissional (IA) --
   Gerada na primeira vez que o resultado é aberto, fora da requisição. O arquivo
   em disco é o estado: existe = pronta. Falha do modelo (sem imagem, formato
   estranho) não tenta de novo; falha de conta ou rede espera 30 min. */
const fotoGerando = new Map();
const fotoEspera = new Map();
const fotoProArquivo = id => {
  for (const ext of ['png', 'jpg']) { const f = path.join(FOTOS_PRO, `${id}.${ext}`); if (fs.existsSync(f)) return { f, ext }; }
  return null;
};
const fotoProFalhou = id => fs.existsSync(path.join(FOTOS_PRO, `${id}.erro`));
const fotoIANoAr = () => config.fotoIA !== false && config.aiEnabled !== false && !!ai.primeiraChave(chavesOpenRouter());
function fotoProStatus(r) {
  if (!(r.pessoal && r.pessoal.foto)) return null;
  if (fotoProArquivo(r.id)) return 'pronta';
  if (fotoGerando.has(r.id)) return 'gerando';
  if (fotoProFalhou(r.id) || (fotoEspera.get(r.id) || 0) > Date.now() || !fotoIANoAr()) return null;
  gerarFotoPro(r);
  return 'gerando';
}
function fotoProView(r) {
  const st = fotoProStatus(r);
  return st ? { status: st, url: r.pago && st === 'pronta' ? `/api/resultado/${r.id}/foto-pro` : null } : null;
}
function gerarFotoPro(r) {
  const job = (async () => {
    try {
      const out = await ai.fotoProfissional(effective(), r.pessoal.foto);
      const m = String(out.imagem).match(/^data:image\/(png|jpeg|jpg);base64,([A-Za-z0-9+/=\s]+)$/);
      if (!m) throw Object.assign(new Error('Formato de imagem não suportado no PDF.'), { code: 'formato' });
      const buf = Buffer.from(m[2], 'base64');
      const png = buf.slice(0, 4).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47])), jpg = buf[0] === 0xff && buf[1] === 0xd8;
      if (!(png || jpg) || buf.length < 1000 || buf.length > 8 * 1024 * 1024) throw Object.assign(new Error('Imagem inválida.'), { code: 'formato' });
      await fsp.writeFile(path.join(FOTOS_PRO, `${r.id}.${png ? 'png' : 'jpg'}`), buf, { mode: 0o600 });
      console.log('[foto-ia]', r.id, out.modelo, `${out.ms} ms`, `${Math.round(buf.length / 1024)} KB`);
    } catch (err) {
      console.error('[foto-ia]', r.id, err.status || err.code || '', err.message);
      const transitoria = !err.code && (!err.status || [401, 402, 403, 408, 429].includes(err.status) || err.status >= 500);
      if (transitoria) fotoEspera.set(r.id, Date.now() + 30 * 60 * 1000);
      else await fsp.writeFile(path.join(FOTOS_PRO, `${r.id}.erro`), JSON.stringify({ em: new Date().toISOString(), erro: String(err.message).slice(0, 300) }), { mode: 0o600 }).catch(() => {});
    } finally { fotoGerando.delete(r.id); }
  })();
  fotoGerando.set(r.id, job);
}
async function fotoProDataUrl(id) {
  const a = fotoProArquivo(id);
  return a ? `data:image/${a.ext === 'jpg' ? 'jpeg' : 'png'};base64,${(await fsp.readFile(a.f)).toString('base64')}` : '';
}

// Sem crédito no provedor de IA (402/401/403), o botão "Enviar" some por 1 hora e todos vão para o quiz.
let importarPausaAte = 0, importarPausaMotivo = '';
const importarNoAr = () => config.importarAtivo !== false && iaNoAr() && Date.now() > importarPausaAte;

/* Cidade do visitante: a que ele digitou no quiz (cookie) vale mais que a do IP. */
function cidadeVisitante(req) {
  const ck = String(cookies(req).vc_cidade || '').replace(/[^\p{L}\p{M}\s,.'-]/gu, '').trim().slice(0, 60);
  return ck || geo.cidade(clientIp(req));
}
const soCidade = c => String(c || '').split(',')[0].trim();

/* Página inicial: cidade, resultados e entradas montados no servidor (sem JavaScript na página). */
let lpCache = null;
async function landingHtml(req) {
  if (!lpCache || process.env.NODE_ENV !== 'production') lpCache = await fsp.readFile(path.join(PUBLIC, 'index.html'), 'utf8');
  const of = oferta();
  const brl = v => 'R$\u00a0' + Number(v).toFixed(2).replace('.', ',');
  const esc = t => String(t).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const cid = esc(soCidade(cidadeVisitante(req)));
  const res = config.resultado || {};
  return lpCache
    .replace(/\{\{CIDADE_EM\}\}/g, cid ? `em <b class="cidade">${cid}</b>` : 'na sua cidade')
    .replace(/\{\{CIDADE_DE\}\}/g, cid ? `de ${cid}` : 'da sua cidade')
    .replace(/<!--RESULTADO-->([\s\S]*?)<!--\/RESULTADO-->/g, (_, bloco) => res.texto ? bloco.replace(/\{\{RES_NUM\}\}/g, esc(res.numero || '')).replace(/\{\{RES_TXT\}\}/g, esc(res.texto)) : '')
    .replace(/\{\{PRECO_POR\}\}/g, brl(of.por))
    .replace(/\{\{PRECO_DE\}\}/g, of.promo ? `<s class="price__old">${brl(of.de)}</s>` : '')
    .replace(/\{\{DESCONTO\}\}/g, of.promo && of.desconto ? `<span class="price__off">-${of.desconto}%</span>` : '')
    .replace(/\{\{ESCASSEZ\}\}/g, of.promo ? esc(prazoOferta(of)) : '')
    .replace('{{SCANNER}}', lp.scannerHtml())
    .replace('{{PAGINAS}}', paginas.rodape())
    .replace(/<!--CONTADOR-->([\s\S]*?)<!--\/CONTADOR-->/g, (_, bloco) => totalCurriculos >= 50 ? bloco.replace('{{TOTAL}}', totalCurriculos.toLocaleString('pt-BR')) : '')
    .replace(/<!--SEMIMPORTAR-->([\s\S]*?)<!--\/SEMIMPORTAR-->/g, (_, bloco) => importarNoAr() ? '' : bloco)
    .replace(/<!--IMPORTAR-->([\s\S]*?)<!--\/IMPORTAR-->/g, (_, bloco) => importarNoAr() ? bloco : '')
    .replace('</head>', () => seoHead(req, of) + '</head>');
}

/* --------------------------------------------------------------- SEO -- */
const SITE_PUBLICO = 'https://vagacerta.tedsptech.com';
// Verificação do Google Search Console (painel, aba Site) e dados estruturados (Schema.org) da página inicial.
function seoHead(req, of) {
  const base = /\/\/(localhost|127\.0\.0\.1)(:|\/|$)/.test(siteBase()) ? SITE_PUBLICO : siteBase();
  const html = lpCache || '';
  const texto = t => String(t).replace(/<[^>]+>/g, '').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/\s+/g, ' ').trim();
  const faqBloco = (html.match(/<div class="faq">([\s\S]*?)<\/div>/) || [])[1] || '';
  const faq = [...faqBloco.replace(/<!--IMPORTAR-->([\s\S]*?)<!--\/IMPORTAR-->/g, (_, b) => importarNoAr() ? b : '').matchAll(/<details><summary>([\s\S]*?)<\/summary><p>([\s\S]*?)<\/p><\/details>/g)]
    .map(([, q, a]) => ({ '@type': 'Question', name: texto(q), acceptedAnswer: { '@type': 'Answer', text: texto(a) } }));
  const ld = {
    '@context': 'https://schema.org',
    '@graph': [
      { '@type': 'Organization', '@id': `${base}/#org`, name: 'Vaga Certa', url: `${base}/`, logo: `${base}/img/logo.svg`,
        sameAs: ['https://www.instagram.com/vagas.de.emprego.dourados/'] },
      { '@type': 'WebSite', '@id': `${base}/#site`, name: 'Vaga Certa', url: `${base}/`, inLanguage: 'pt-BR', publisher: { '@id': `${base}/#org` } },
      { '@type': 'Product', name: 'Currículo otimizado com IA',
        description: 'Análise de currículo grátis com IA e dois currículos em PDF reescritos para as vagas que você escolheu (um simples e um com foto), prontos para os sistemas de seleção (ATS), com carta de apresentação.',
        image: `${base}/img/og.jpg`, brand: { '@type': 'Brand', name: 'Vaga Certa' },
        offers: { '@type': 'Offer', url: `${base}/`, price: Number(of.por).toFixed(2), priceCurrency: 'BRL', availability: 'https://schema.org/InStock', ...(of.fim ? { priceValidUntil: of.fim } : {}), seller: { '@id': `${base}/#org` } } },
      ...(faq.length ? [{ '@type': 'FAQPage', mainEntity: faq }] : [])
    ]
  };
  const g = String(config.googleVerificacao || '');
  return (g ? `<meta name="google-site-verification" content="${g}">\n` : '') +
    `<script type="application/ld+json">${JSON.stringify(ld).replace(/</g, '\\u003c')}</script>\n`;
}

// A tela da foto só promete o currículo bônus quando ele está no ar.
async function quizHtml() {
  const html = await fsp.readFile(path.join(PUBLIC, 'quiz.html'), 'utf8');
  return fotoIANoAr() ? html.replace('<body class="vc-quiz">', '<body class="vc-quiz" data-foto-ia="1">') : html;
}
// "Enviar meu currículo" usa a página do quiz, com título, descrição e endereço próprios.
async function enviarHtml() {
  const html = await quizHtml();
  const titulo = 'Envie seu currículo para análise grátis com IA | Vaga Certa';
  const desc = 'Envie seu currículo em PDF, Word ou foto. A IA da Vaga Certa dá uma nota, mostra o que melhorar e reescreve para as vagas que você quer.';
  return html
    .replace(/<title>[^<]*<\/title>/, `<title>${titulo}</title>`)
    .replace(/(<meta name="description" content=")[^"]*/, `$1${desc}`)
    .replace(/(<link rel="canonical" href=")[^"]*/, `$1${SITE_PUBLICO}/enviar`)
    .replace(/(<meta property="og:url" content=")[^"]*/, `$1${SITE_PUBLICO}/enviar`)
    .replace(/(<meta (?:property="og:title"|name="twitter:title") content=")[^"]*/g, `$1${titulo}`)
    .replace(/(<meta (?:property="og:description"|name="twitter:description") content=")[^"]*/g, `$1${desc}`);
}

/* ----------------------------------------------------------- pagamento -- */
function pixValido(c) {
  // Reaproveita a mesma cobrança por até 20 horas (o vencimento é amanhã).
  return c && c.copiaECola && Date.now() - Date.parse(c.criadaEm || 0) < 20 * 3600e3;
}
/* Link por e-mail: vai quando o pagamento é confirmado, para o e-mail do currículo ou para o que a
   pessoa escreveu na tela do Pix (r.entregaPara, que não entra no currículo nem em outros envios). */
const destinoEntrega = r => emailLib.limpo(r.entregaPara) || emailLib.limpo(r.pessoal && r.pessoal.email);
const mascarar = e => e.replace(/^(.{1,3})[^@]*@/, '$1•••@');
function marcarEntrega(r) { if (correio && correio.pronto() && destinoEntrega(r)) r.entregaEm = new Date().toISOString(); }
// Passa pela fila do pedido: a entrega só começa depois que ele foi gravado como pago.
function entregarLink(id) { porPedido(id, async () => { if (correio) await correio.entregar(id); }).catch(err => console.error('[entrega]', id, err.message)); }
function envioView(r) {
  const para = destinoEntrega(r);
  return { ativo: !!(correio && correio.pronto()), email: para ? mascarar(para) : '', enviado: !!(r.pago && r.entregaEm) };
}
function liberar(r, info) {
  if (r.pago) return false;
  r.pago = true; r.pagoEm = new Date().toISOString();
  r.vipAte = new Date(Date.now() + 30 * 864e5).toISOString();
  r.pagamento = { ...(r.pagamento || {}), ...info };
  marcarEntrega(r);
  if (r.entregaEm) entregarLink(r.id);
  // Bônus: a carta de apresentação é gerada logo após o pagamento (o resultado é salvo pelo chamador).
  setTimeout(() => { prepararCarta(r.id).catch(err => console.error('[carta]', r.id, err.message)); }, 1500);
  return true;
}
function confere(r, pay) {
  return !!r.cobranca && pagoConfere(r.cobranca, pay, r.id, Number(r.cobranca.valor || oferta(r).por));
}
const lastCheck = new Map();
// Consulta e webhook podem chegar juntos. Ler o pedido só ao entrar na fila
// evita que uma resposta pendente sobrescreva uma venda ou a conte duas vezes.
const filaPix = new Map();
async function porPedido(id, executar) {
  const anterior = filaPix.get(id) || Promise.resolve();
  const atual = anterior.catch(() => {}).then(executar);
  filaPix.set(id, atual);
  try { return await atual; }
  finally { if (filaPix.get(id) === atual) filaPix.delete(id); }
}

// Conferência administrativa somente de leitura. Não libera compras nem reenvia cobranças.
async function conferirPix() {
  const pedidos = [];
  let ilegiveis = 0;
  for (const file of await fsp.readdir(RESULTS)) {
    if (!file.endsWith('.json')) continue;
    try {
      const r = JSON.parse(await fsp.readFile(path.join(RESULTS, file), 'utf8'));
      if (r.cobranca?.ambiente !== 'producao') continue;
      const { id, criadoEm, pago, pagoEm, pagamento, cobranca, met: marcas } = r;
      pedidos.push({ id, criadoEm, pago, pagoEm, pagamento, cobranca, marcas });
    } catch (_) { ilegiveis++; }
  }
  const data = r => r.cobranca.criadaEm || r.criadoEm || '';
  const recentes = pedidos.sort((a,b) => data(b).localeCompare(data(a))).slice(0, 20);
  const resumo = { total: recentes.length, pagos: 0, pendentes: 0, divergentes: [], erros: [], ilegiveis };
  async function verificar(r) {
    const c = r.cobranca, g = gatewayDe(c);
    try {
      const pay = await buscarCobranca(c);
      if (!pay || pay.id !== c.id || !pay.status || (g === 'asaas' && pay.externalReference !== r.id)) throw new Error('Consulta incompleta');
      const recebido = confere(r, pay);
      const registrado = r.pago && r.pagoEm && r.pagamento?.id === c.id && r.pagamento.modo === g &&
        Math.round(100 * r.pagamento.valor) === Math.round(100 * valorPago(c, pay)) && r.marcas?.v;
      if (recebido && registrado) resumo.pagos++;
      else if (recebido || r.pago || (g === 'asaas' ? asaas : abacate).PAID.has(pay.status)) resumo.divergentes.push(c.id);
      else resumo.pendentes++;
    } catch (_) { resumo.erros.push(c.id); }
  }
  for (let i = 0; i < recentes.length; i += 4) await Promise.all(recentes.slice(i, i + 4).map(verificar));
  return resumo;
}

/* -------------------------------------------------------------- upsell --
   Oferecido só depois da compra principal. Cobrança Pix própria, com
   externalReference "<id>.up" para o webhook saber que é o upsell. */
const ebookFile = n => path.join(EBOOKS, `ebook-${n}.pdf`);
/* Arte da oferta: uma imagem só, enviada pelo painel (já reduzida no navegador). */
const IMG_TIPOS = { jpg: 'image/jpeg', png: 'image/png', webp: 'image/webp' };
const capaFile = ext => path.join(EBOOKS, `capa.${ext}`);
function tipoImagem(b) {
  if (b[0] === 0xFF && b[1] === 0xD8 && b[2] === 0xFF) return 'jpg';
  if (b.slice(0, 8).equals(Buffer.from([0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A]))) return 'png';
  if (b.slice(0, 4).toString('latin1') === 'RIFF' && b.slice(8, 12).toString('latin1') === 'WEBP') return 'webp';
  return null;
}
const capaPronta = () => { const im = config.upsell.imagem; return im && IMG_TIPOS[im.ext] && fs.existsSync(capaFile(im.ext)) ? im : null; };
const capaUrl = () => { const im = capaPronta(); return im ? `/upsell/arte.${im.ext}?v=${im.v}` : null; };
/* Print de um depoimento real, enviado pelo painel. Sem imagem, a oferta não mostra nada. */
const depoimentoFile = ext => path.join(EBOOKS, `depoimento.${ext}`);
function depoimentoView() {
  const im = config.depoimento.imagem;
  if (!im || !IMG_TIPOS[im.ext] || !fs.existsSync(depoimentoFile(im.ext))) return null;
  return { url: `/depoimento.${im.ext}?v=${im.v}`, largura: im.largura, altura: im.altura, texto: config.depoimento.texto || '' };
}
/* Envio e remoção de uma imagem pelo painel. `dono.imagem` guarda os dados; `arquivo(ext)`, o lugar no disco. */
async function imagemDoPainel(req, res, m, dono, arquivo, url) {
  const antiga = dono.imagem;
  if (m === 'DELETE') {
    if (antiga && antiga.ext) await fsp.rm(arquivo(antiga.ext), { force: true });
    delete dono.imagem;
    await saveConfig();
    return json(res, 200, { ok: true });
  }
  if (m !== 'POST') return json(res, 405, { erro: 'Método não aceito.' });
  const buf = await readRaw(req, 1.6 * 1024 * 1024);
  const ext = tipoImagem(buf);
  if (!ext) return json(res, 400, { erro: 'Envie uma imagem JPG, PNG ou WebP.' });
  const q = new URL(req.url, 'http://x').searchParams, lado = k => Math.max(0, Math.min(10000, Math.round(+q.get(k) || 0)));
  await fsp.writeFile(arquivo(ext) + '.part', buf);
  await fsp.rename(arquivo(ext) + '.part', arquivo(ext));
  if (antiga && antiga.ext && antiga.ext !== ext) await fsp.rm(arquivo(antiga.ext), { force: true });
  dono.imagem = { ext, v: Date.now().toString(36), tamanho: buf.length, largura: lado('w'), altura: lado('h'), nome: String(q.get('nome') || '').slice(0, 160), enviadoEm: new Date().toISOString() };
  await saveConfig();
  return json(res, 200, { ok: true, url: url() });
}
const ebooksProntos = () => config.upsell.ebooks.map((e, i) => ({ n: i + 1, titulo: e.titulo || `E-book ${i + 1}`, ok: !!e.arquivo && fs.existsSync(ebookFile(i + 1)) })).filter(e => e.ok);
function upsellOferta() {
  const u = config.upsell, livros = ebooksProntos();
  if (!u.ativo || !livros.length || !(Number(u.preco) > 0)) return null;
  const im = capaPronta();
  return { titulo: u.titulo, descricao: u.descricao, preco: Number(u.preco), precoDe: Number(u.precoDe) || 0, imagem: im ? { url: capaUrl(), largura: im.largura, altura: im.altura } : null, ebooks: livros.map(e => ({ n: e.n, titulo: e.titulo })) };
}
function liberarUpsell(r, info) {
  r.upsell = r.upsell || {};
  if (r.upsell.pago) return false;
  r.upsell.pago = true; r.upsell.pagoEm = new Date().toISOString();
  r.upsell.pagamento = { ...(r.upsell.pagamento || {}), ...info };
  return true;
}
function confereUpsell(r, pay) {
  const c = r.upsell && r.upsell.cobranca;
  return !!c && pagoConfere(c, pay, `${r.id}.up`, Number(c.valor));
}
// O Asaas manda só o base64 da imagem; a AbacatePay já manda o "data:image/png;base64,...".
const qrUrl = c => !c.qr ? '' : (String(c.qr).startsWith('data:image/') ? c.qr : `data:image/png;base64,${c.qr}`);
/* Quem aparece como recebedor no app do banco: campos 59 (nome) e 60 (cidade) do código Pix (padrão EMV do BC).
   Vai junto do Pix para a página avisar antes, e a pessoa não achar que é golpe ao ver um nome que não é "Vaga Certa". */
function recebedorDoPix(code) {
  const s = String(code || ''), o = {};
  for (let k = 0; k + 4 <= s.length;) {
    const id = s.slice(k, k + 2), n = parseInt(s.slice(k + 2, k + 4), 10);
    if (!/^\d{4}$/.test(s.slice(k, k + 4)) || k + 4 + n > s.length) return null;
    o[id] = s.slice(k + 4, k + 4 + n); k += 4 + n;
  }
  const nome = (o['59'] || '').trim();
  if (!nome) return null;
  return { nome, cidade: (o['60'] || '').trim() };
}
const pixPublico = c => ({ qr: qrUrl(c), copiaECola: c.copiaECola, expira: c.expira, valor: c.valor, recebedor: recebedorDoPix(c.copiaECola) });
const ultimoErro = { asaas: null, abacatepay: null }; // mostrado no painel para não depender dos logs
const anotarErro = (g, err) => { ultimoErro[g] = { msg: String(err.message || err), em: new Date().toISOString() }; };
async function pixAbacate(ref, valor, descricao, tipo) {
  const c = await abacate.createPixCharge(abacateCfg(), { valor, descricao, ref, tipo });
  return { ...c, gateway: 'abacatepay', criadaEm: new Date().toISOString() };
}

/* ---------------------------------------------- carta de apresentação -- */
const cartasEmAndamento = new Map();
function prepararCarta(id) {
  if (cartasEmAndamento.has(id)) return cartasEmAndamento.get(id);
  const job = (async () => {
    const r = await readResult(id);
    if (!r || !r.pago) return null;
    if (r.carta && r.carta.paragrafos && r.carta.paragrafos.length) return r;
    const carta = await ai.coverLetter(r, effective());
    const atual = (await readResult(id)) || r; // relê para não sobrescrever o que mudou enquanto a IA escrevia
    atual.carta = carta;
    await writeResult(atual);
    return atual;
  })().finally(() => cartasEmAndamento.delete(id));
  cartasEmAndamento.set(id, job);
  return job;
}

/* ------------------------------------------------------------ helpers -- */
const SEC_HEADERS = {
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
  // Navegadores ignoram em http (localhost); em produção força sempre https.
  'Strict-Transport-Security': 'max-age=31536000'
};
// Texto (HTML, CSS, JS, JSON, SVG, XML) sai comprimido: brotli, ou gzip para navegador antigo.
// No celular, isso corta a maior parte dos bytes de cada página.
const COMPRIMIVEL = /^(text\/|application\/(json|javascript|xml)|image\/svg\+xml)/;
function send(res, status, body, headers = {}) {
  const h = { ...SEC_HEADERS, ...headers };
  if (body && body.length > 1024 && COMPRIMIVEL.test(String(h['Content-Type'] || '')) && !h['Content-Encoding']) {
    const aceita = String((res.req && res.req.headers['accept-encoding']) || '');
    h.Vary = 'Accept-Encoding';
    if (/\bbr\b/.test(aceita)) { body = zlib.brotliCompressSync(body, { params: { [zlib.constants.BROTLI_PARAM_QUALITY]: 5 } }); h['Content-Encoding'] = 'br'; }
    else if (/\bgzip\b/.test(aceita)) { body = zlib.gzipSync(body, { level: 6 }); h['Content-Encoding'] = 'gzip'; }
  }
  res.writeHead(status, h);
  res.end(body);
}
const json = (res, status, obj) => send(res, status, JSON.stringify(obj), { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
const redirect = (res, to) => send(res, 303, '', { Location: to });

function readBody(req, limit = 64 * 1024) {
  return new Promise((resolve, reject) => {
    let size = 0; const chunks = [];
    req.on('data', c => { size += c.length; if (size > limit) { reject(Object.assign(new Error('Corpo grande demais'), { status: 413 })); req.destroy(); } else chunks.push(c); });
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}
function readRaw(req, limit) {
  return new Promise((resolve, reject) => {
    let size = 0; const chunks = [];
    req.on('data', c => { size += c.length; if (size > limit) { reject(Object.assign(new Error('Pedaço grande demais'), { status: 413 })); req.destroy(); } else chunks.push(c); });
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}
async function readJSON(req, limit) {
  const raw = await readBody(req, limit);
  try { return JSON.parse(raw || '{}'); } catch (_) { throw Object.assign(new Error('JSON inválido'), { status: 400 }); }
}
// Pasta dos currículos enviados em pedaços (apagados depois de lidos ou em 1 h).
const UPLOADS = path.join(DATA, 'uploads');
const ARQ_MAX = Math.ceil(5 * 1048576 * 4 / 3) + 200; // 5 MB em base64 + o cabeçalho data:
try { fs.mkdirSync(UPLOADS, { recursive: true, mode: 0o700 }); } catch (_) { /* criada depois */ }
function limparUploads() {
  fsp.readdir(UPLOADS).then(fs_ => Promise.all(fs_.map(f => fsp.stat(path.join(UPLOADS, f))
    .then(st => { if (Date.now() - st.mtimeMs > 3600e3) return fsp.rm(path.join(UPLOADS, f), { force: true }); }).catch(() => {})))).catch(() => {});
}
function clientIp(req) { return (req.headers['x-forwarded-for'] || '').split(',')[0].trim() || req.socket.remoteAddress || ''; }
function cookies(req) {
  const out = {};
  for (const part of String(req.headers.cookie || '').split(';')) {
    const i = part.indexOf('='); if (i > 0) out[part.slice(0, i).trim()] = decodeURIComponent(part.slice(i + 1).trim());
  }
  return out;
}

/* ---------------------------------------------------------------- UTM --
   Cookie vc_utm por 30 dias com source, medium, campaign e o dia da visita.
   Robôs de prévia de link (WhatsApp, Facebook…) não contam como visita. */
const UTM_COOKIE = 'vc_utm';
const ROBO_RE = /bot|crawl|spider|slurp|facebookexternalhit|whatsapp|telegram|preview|discord|slack|curl|wget|headless/i;
function utmDoCookie(req) {
  try {
    const u = JSON.parse(cookies(req)[UTM_COOKIE] || 'null');
    const source = parceirosLib.limpaUtm(u && u.s);
    return source ? { source, medium: parceirosLib.limpaUtm(u.m), campaign: parceirosLib.limpaUtm(u.c), em: String(u.d || '').slice(0, 10) } : null;
  } catch (_) { return null; }
}
function marcarUtm(req, res, url) {
  const L = parceirosLib.limpaUtm;
  const novo = { s: L(url.searchParams.get('utm_source')), m: L(url.searchParams.get('utm_medium')), c: L(url.searchParams.get('utm_campaign')), d: parceirosLib.dia() };
  if (!novo.s) return;
  const antes = utmDoCookie(req);
  const robo = ROBO_RE.test(req.headers['user-agent'] || '');
  // Conta uma visita por pessoa, por dia e por link (recarregar a página não soma de novo).
  if (!robo && !(antes && antes.source === novo.s && antes.medium === novo.m && antes.em === novo.d)) parc.contarVisita(novo.s, novo.m);
  if (robo) return;
  res.setHeader('Set-Cookie', `${UTM_COOKIE}=${encodeURIComponent(JSON.stringify(novo))}; Path=/; Max-Age=${30 * 86400}; SameSite=Lax${req.headers['x-forwarded-proto'] === 'https' ? '; Secure' : ''}`);
}

const TYPES = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.ico': 'image/x-icon', '.json': 'application/json', '.woff2': 'font/woff2' };
async function serveFile(res, file, cache = 'public, max-age=300') {
  try {
    const buf = await fsp.readFile(file);
    send(res, 200, buf, { 'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream', 'Cache-Control': cache });
  } catch (_) { notFound(res); }
}
function notFound(res) { send(res, 404, '<!doctype html><meta charset="utf-8"><title>Não encontrado</title><p style="font-family:system-ui;padding:2rem">Página não encontrada. <a href="/">Voltar ao início</a></p>', { 'Content-Type': 'text/html; charset=utf-8' }); }

/* Limite simples por IP para não queimar crédito de IA. */
const hits = new Map();
function rateLimited(key, max, windowMs) {
  const now = Date.now();
  const arr = (hits.get(key) || []).filter(t => now - t < windowMs);
  arr.push(now); hits.set(key, arr);
  return arr.length > max;
}

/* -------------------------------------------------------------- admin -- */
const sessions = new Map(); // token -> expira
const ADMIN_COOKIE = 'vc_admin';
function isAdmin(req) {
  const t = cookies(req)[ADMIN_COOKIE];
  const exp = t && sessions.get(t);
  if (!exp) return false;
  if (exp < Date.now()) { sessions.delete(t); return false; }
  return true;
}
function safeEqual(a, b) {
  const ha = crypto.createHash('sha256').update(String(a)).digest();
  const hb = crypto.createHash('sha256').update(String(b)).digest();
  return crypto.timingSafeEqual(ha, hb);
}
const loginFails = new Map();
function maskKey(k) { return k ? `${k.slice(0, 8)}…${k.slice(-4)}` : ''; }

/* ------------------------------------------------------- validação quiz -- */
const str = (v, max = 200) => (typeof v === 'string' ? v : '').trim().slice(0, max);
const arr = (v, n, max = 80) => (Array.isArray(v) ? v : []).map(x => str(x, max)).filter(Boolean).slice(0, n);
/* Preferências de trabalho e compatibilidade com os planos anteriores. */
const PLANO_OPCOES = {
  prazo: ['1m', '3m', '6m'],
  obstaculo: ['convites', 'profissional', 'mudando', 'primeiro'],
  nivel: ['primeiro', 'estagio', 'junior', 'pleno', 'senior', 'lideranca'],
  tipo: ['integral', 'meio', 'temporario', 'estagio', 'naosei'],
  modelo: ['presencial', 'hibrido', 'remoto', 'qualquer'],
  objetivo: ['empolgue', 'entrevistas', 'salario', 'rapido']
};
function cleanPlano(b) {
  const pick = k => (PLANO_OPCOES[k].includes(b[k]) ? b[k] : '');
  const n = (v, min, max) => { const x = Math.round(Number(v)); return Number.isFinite(x) ? Math.min(max, Math.max(min, x)) : null; };
  const p = {
    prazo: pick('prazo'), entrevistas: n(b.entrevistas, 1, 7), obstaculo: pick('obstaculo'), setores: arr(b.setores, 8, 40),
    nivel: pick('nivel'), tipo: pick('tipo'), modelo: pick('modelo'), salMin: n(b.salMin, 0, 20000), salMax: n(b.salMax, 0, 20000), objetivo: pick('objetivo')
  };
  if (!p.prazo && !p.nivel && !p.objetivo && !p.tipo && !p.modelo) return null;
  if (p.salMin != null && p.salMax != null && p.salMin > p.salMax) [p.salMin, p.salMax] = [p.salMax, p.salMin];
  return p;
}
const PRAZO_SEMANAS = { '1m': 4, '3m': 13, '6m': 26 };
function planoView(r) {
  const p = r.respostas && r.respostas.plano;
  if (!p || !p.prazo) return null;
  const semanas = PRAZO_SEMANAS[p.prazo] || 13;
  const ate = new Date(new Date(r.criadoEm).getTime() + semanas * 7 * 864e5);
  const e = p.entrevistas || 3;
  const cand = e <= 2 ? '4 a 6' : e <= 4 ? '6 a 8' : '10 a 12';
  return { cargo: ai.vagaNomes(r.respostas)[0] || 'emprego', ate: ate.toISOString(), semanas, entrevistas: e, candidaturas: cand };
}

/* WhatsApp do Brasil: tira o +55 (e o 0 de operadora) e formata "(67) 99888-7766". Outro formato fica como veio. */
function foneBR(s) {
  const v = String(s || '').trim();
  if (/^\+(?!\s*55)/.test(v)) return v; // número de fora do Brasil
  let d = v.replace(/\D/g, '');
  if (d.length > 11 && d.startsWith('55')) d = d.slice(2);
  if (d.length > 11 && d.startsWith('0')) d = d.replace(/^0+/, '');
  if (d.length !== 10 && d.length !== 11) return v;
  return `(${d.slice(0, 2)}) ${d.slice(2, d.length - 4)}-${d.slice(-4)}`;
}
function cleanAnswers(b) {
  const a = {
    vagas: arr(b.vagas, 3, 40), vagaOutra: str(b.vagaOutra, 80), momento: str(b.momento, 20),
    nome: str(b.nome, 90), cidade: str(b.cidade, 90), idade: str(b.idade, 3).replace(/\D/g, ''),
    whatsapp: foneBR(str(b.whatsapp, 25)), email: str(b.email, 120), linkedin: linkedin.limpo(str(b.linkedin, 600)).slice(0, 160),
    escolaridade: {
      nivel: str(b.escolaridade && b.escolaridade.nivel, 60), curso: str(b.escolaridade && b.escolaridade.curso, 100),
      instituicao: str(b.escolaridade && b.escolaridade.instituicao, 100), situacao: str(b.escolaridade && b.escolaridade.situacao, 30),
      ano: str(b.escolaridade && b.escolaridade.ano, 10)
    },
    cursos: (Array.isArray(b.cursos) ? b.cursos : []).slice(0, 5).map(c => ({ nome: str(c && c.nome, 100), instituicao: str(c && c.instituicao, 80), ano: str(c && c.ano, 10) })).filter(c => c.nome),
    temExperiencia: b.temExperiencia === 'sim' ? 'sim' : 'nao',
    experiencias: (Array.isArray(b.experiencias) ? b.experiencias : []).slice(0, 3).map(x => ({
      cargo: str(x && x.cargo, 80), empresa: str(x && x.empresa, 80), inicio: str(x && x.inicio, 20), fim: str(x && x.fim, 20),
      atual: !!(x && x.atual), atividades: str(x && x.atividades, 600)
    })).filter(x => x.cargo || x.empresa),
    informal: str(b.informal, 600),
    habilidades: arr(b.habilidades, 12, 60), habilidadeOutra: str(b.habilidadeOutra, 120),
    competencias: arr(b.competencias, 5, 40),
    idiomas: (Array.isArray(b.idiomas) ? b.idiomas : []).slice(0, 3).map(x => ({ idioma: str(x && x.idioma, 30), nivel: str(x && x.nivel, 20) })).filter(x => x.idioma),
    turnos: arr(b.turnos, 6, 30), inicioImediato: !!b.inicioImediato, cnh: str(b.cnh, 12), veiculo: !!b.veiculo,
    palavras: str(b.palavras, 120), conquista: str(b.conquista, 400),
    consentimento: b.consentimento === true
  };
  const plano = cleanPlano(b);
  if (plano) a.plano = plano;
  let foto = '';
  if (typeof b.foto === 'string' && /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(b.foto) && b.foto.length < 900 * 1024) foto = b.foto;
  const erros = [];
  if (!a.nome) erros.push('Informe seu nome.');
  if (!a.vagas.length && !a.vagaOutra) erros.push('Escolha pelo menos uma vaga.');
  if (!a.whatsapp && !a.email) erros.push('Informe um WhatsApp ou e-mail.');
  if (!a.consentimento) erros.push('É preciso aceitar o uso das respostas para gerar o currículo.');
  return { a, foto, erros };
}

/* ------------------------------------------------------ download (pago) -- */
// iPhone e iPad: o Safari antigo e os navegadores internos (Instagram, Facebook)
// não baixam anexos. Neles o PDF abre na tela e a pessoa salva pelo Compartilhar.
const IOS_UA = /iPhone|iPad|iPod/i;
const isIOS = req => IOS_UA.test(req.headers['user-agent'] || '');
function pdfDisposition(req, url, name) {
  const inline = url.searchParams.has('abrir') || isIOS(req);
  return `${inline ? 'inline' : 'attachment'}; filename="${name}"; filename*=UTF-8''${encodeURIComponent(name)}`;
}
function downloadPage(r, versao, ios) {
  const pessoal = versao === 'foto-ia' ? { ...r.pessoal, foto: `/api/resultado/${r.id}/foto-pro` } : r.pessoal;
  const cvHtml = CV.render({ pessoal, curriculo: r.analise.curriculo }, versao);
  const nome = CV.esc(r.pessoal.nome || 'Currículo');
  return `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Currículo · ${nome}</title>
<link rel="icon" href="/img/logo.svg" type="image/svg+xml">
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Geist:wght@400;500;600&family=Outfit:wght@400;500;600&display=swap">
<link rel="stylesheet" href="/css/cv.css">
<style>
  :root{color-scheme:light}
  body{margin:0;background:#E9EEF6;font-family:Geist,system-ui,sans-serif;color:#0B1B34}
  .bar{position:sticky;top:0;z-index:2;display:flex;gap:12px;align-items:center;justify-content:space-between;flex-wrap:wrap;padding:14px 20px;background:#fff;box-shadow:0 1px 0 #DDE4EE}
  .bar p{margin:0;font-size:14px;color:#46556F}
  .bar a,.bar button{font:600 15px Geist,system-ui,sans-serif;border:0;border-radius:999px;padding:12px 20px;cursor:pointer;text-decoration:none}
  .bar a{background:#EEF3FE;color:#1F4FD8}.bar a.pdf{background:#1F4FD8;color:#fff}
  .bar button:focus-visible,.bar a:focus-visible{outline:2px solid #1F4FD8;outline-offset:3px}
  .wrap{display:grid;justify-content:center;padding:28px 12px 60px;overflow-x:auto}
  .cv{box-shadow:0 20px 50px -24px rgba(14,42,102,.45)}
  @page{size:A4;margin:0}
  @media print{body{background:#fff}.bar{display:none}.wrap{padding:0;display:block}.cv{box-shadow:none}}
</style></head><body>
<div class="bar"><p>${ios ? 'O PDF abre na tela. Para guardar, toque em Compartilhar e escolha Salvar em Arquivos ou mande pelo WhatsApp.' : 'O arquivo PDF vai para a pasta de downloads.'}</p>
<div style="display:flex;gap:8px"><a href="/resultado/${r.id}">Voltar</a><a class="pdf" href="/curriculo/${r.id}/${versao}.pdf${ios ? '?abrir=1"' : '" download'}>${ios ? 'Abrir PDF' : 'Baixar PDF'}</a></div></div>
<div class="wrap">${cvHtml}</div>
<script>(function(){var cv=document.querySelector('.cv');function fit(){cv.style.zoom=matchMedia('print').matches?'':String(Math.min(1,(innerWidth-24)/794));}fit();addEventListener('resize',fit);addEventListener('beforeprint',function(){cv.style.zoom='';});addEventListener('afterprint',fit);})();</script></body></html>`;
}

/* Página de garantia e reembolso, com o WhatsApp do suporte que está no painel. */
async function reembolsoHtml() {
  const html = await fsp.readFile(path.join(PUBLIC, 'reembolso.html'), 'utf8');
  const s = suporteView();
  const zap = s
    ? `<p><a class="vc-btn zap" href="https://wa.me/${s.numero}?text=${encodeURIComponent('Olá! Quero pedir o reembolso da Vaga Certa.')}" target="_blank" rel="noopener">WhatsApp do suporte ${s.rotulo}</a></p>`
    : '<p>O WhatsApp do suporte aparece na página do seu resultado, depois da compra.</p>';
  return html.replace('{{SUPORTE}}', zap);
}

/* Descadastro dos e-mails. O link abre uma página com um botão: só o POST descadastra, para
   antivírus e prévias de link não tirarem ninguém da lista. O Gmail e outros apps mandam o
   mesmo POST pelo botão "Cancelar inscrição" deles (List-Unsubscribe-Post). */
function sairEmailHtml(estado, token) {
  const T = {
    pergunta: ['Parar de receber e-mails?', `<p>Você não vai mais receber avisos nem novidades da Vaga Certa por e-mail. O seu resultado continua disponível no site.</p><form method="post" action="/sair-email?t=${token}"><button class="vc-btn" type="submit">Parar de receber</button></form>`],
    feito: ['Pronto, você saiu da lista', '<p>Não vamos mais enviar e-mails para este endereço.</p><p><a href="/">Voltar ao site</a></p>'],
    invalido: ['Este link não é válido', '<p>Abra de novo o link que está no fim do e-mail que você recebeu. Se ele foi cortado, copie o endereço inteiro.</p><p><a href="/">Voltar ao site</a></p>']
  }[estado];
  return `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex"><title>${T[0]} | Vaga Certa</title>
<link rel="icon" href="/img/logo.svg" type="image/svg+xml"><link rel="stylesheet" href="/css/scrollcraft.css?v=20261218"><link rel="stylesheet" href="/css/brand.css?v=20261218">
<style>body{background:#fff;color:var(--sc-ink)}main{max-width:32rem;margin:0 auto;padding:1.4rem 1.25rem 3rem;line-height:1.6}h1{font-family:var(--sc-font-display);font-size:1.7rem;line-height:1.2;margin:2.4rem 0 .8rem}form{margin-top:1.6rem}main p a{color:var(--sc-accent)}</style></head>
<body><main><a class="vc-mark" href="/"><img src="/img/logo.svg" alt="" width="30" height="30"><span>Vaga <b>Certa</b></span></a><h1>${T[0]}</h1>${T[1]}</main></body></html>`;
}

/* ------------------------------------------------------ robots e sitemap -- */
// Endereço público do site: SITE_URL; se ainda estiver como localhost, o domínio que chegou no pedido.
function origemPublica(req) {
  const s = siteBase();
  if (s && !/\/\/(localhost|127\.0\.0\.1)(:|\/|$)/.test(s)) return s;
  const host = String(req.headers['x-forwarded-host'] || req.headers.host || '').split(',')[0].trim();
  const proto = String(req.headers['x-forwarded-proto'] || 'http').split(',')[0].trim();
  return /^[A-Za-z0-9.:[\]-]+$/.test(host) ? `${proto === 'https' ? 'https' : 'http'}://${host}` : s;
}
function robotsTxt(req) {
  return ['User-agent: *', 'Allow: /',
    // As páginas por cargo ficam em /curriculo/, junto dos PDFs das pessoas, que são bloqueados logo abaixo.
    ...paginas.urls.filter(u => u.startsWith('/curriculo/')).map(u => `Allow: ${u}`),
    // Área restrita e páginas de cada pessoa (currículo, resultado, PDFs) ficam fora da busca.
    'Disallow: /admin-secret', 'Disallow: /parceiro', 'Disallow: /api/', 'Disallow: /resultado/', 'Disallow: /curriculo/', 'Disallow: /ebook/', 'Disallow: /upsell/', 'Disallow: /sair-email',
    '', `Sitemap: ${origemPublica(req)}/sitemap.xml`, ''].join('\n');
}
async function sitemapXml(req) {
  const base = origemPublica(req);
  const lista = [['/', 'index.html', '1.0'], ['/quiz', 'quiz.html', '0.8']];
  if (importarNoAr()) lista.push(['/enviar', 'quiz.html', '0.8']);
  lista.push(['/privacidade', 'privacidade.html', '0.3'], ['/reembolso', 'reembolso.html', '0.3']);
  const urls = await Promise.all(lista.map(async ([rota, arq, pri]) => {
    const st = await fsp.stat(path.join(PUBLIC, arq)).catch(() => null);
    return `  <url><loc>${base}${rota}</loc>${st ? `<lastmod>${st.mtime.toISOString().slice(0, 10)}</lastmod>` : ''}<priority>${pri}</priority></url>`;
  }));
  for (const u of paginas.urls) urls.push(`  <url><loc>${base}${u}</loc><lastmod>${paginas.ATUALIZADA}</lastmod><priority>0.7</priority></url>`);
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.join('\n')}\n</urlset>\n`;
}

/* -------------------------------------------------------------- rotas -- */
async function handle(req, res) {
  const url = new URL(req.url, 'http://x');
  const p = decodeURIComponent(url.pathname);
  // HEAD (ferramentas de monitoramento, robôs de busca) responde como GET, sem corpo: o Node
  // descarta o corpo sozinho. A API fica de fora para HEAD nunca disparar consulta ou cobrança.
  const m = req.method === 'HEAD' && !p.startsWith('/api/') ? 'GET' : req.method;

  // Link de parceiro: guarda a UTM em um cookie (vale a última) e conta a visita (HEAD não conta).
  if (req.method === 'GET' && url.searchParams.get('utm_source') && !/^\/(api|admin-secret|parceiro)(\/|$)/.test(p)) marcarUtm(req, res, url);

  // Páginas
  if (m === 'GET' && (p === '/' || p === '/index.html')) return send(res, 200, await landingHtml(req), { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-cache' });
  // Comparativas e páginas por cargo (lib/paginas), com o preço da oferta de quem chega agora.
  if (m === 'GET' && paginas.tem(p)) return send(res, 200, paginas.html(p, oferta()), { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-cache' });
  if (m === 'GET' && p.endsWith('/') && paginas.tem(p.slice(0, -1))) { res.writeHead(301, { ...SEC_HEADERS, Location: p.slice(0, -1) + url.search }); return res.end(); }
  if (m === 'GET' && p === '/robots.txt') return send(res, 200, robotsTxt(req), { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'public, max-age=3600' });
  if (m === 'GET' && p === '/sitemap.xml') return send(res, 200, await sitemapXml(req), { 'Content-Type': 'application/xml; charset=utf-8', 'Cache-Control': 'public, max-age=3600' });
  if (m === 'GET' && p === '/api/cidade') return json(res, 200, { cidade: cidadeVisitante(req) });
  // Métricas: o navegador manda só o nome da etapa (texto puro). Responde 204 sempre.
  if (m === 'POST' && p === '/api/m') {
    const nome = String(await readBody(req, 64).catch(() => '')).trim();
    const u = utmDoCookie(req);
    met.evento(nome, req, u && u.source);
    res.writeHead(204, { 'Cache-Control': 'no-store' }); return res.end();
  }
  // Evento de anúncio que o Pixel acabou de mandar: vai também pela API de Conversões, com o mesmo event_id.
  if (m === 'POST' && p === '/api/meta') {
    const b = await readBody(req, 1024).then(JSON.parse).catch(() => null);
    if (b && !rateLimited(`mt:${clientIp(req)}`, 300, 10 * 60 * 1000)) await mkt.doNavegador(req, b, { readResult, preco: r => oferta(r).por });
    res.writeHead(204, { 'Cache-Control': 'no-store' }); return res.end();
  }
  // O número do Pixel vem da variável de ambiente; vazio, o site fica sem Pixel.
  if (m === 'GET' && p === '/js/consent.js') {
    const js = await fsp.readFile(path.join(PUBLIC, 'js', 'consent.js'), 'utf8');
    return send(res, 200, js.replace('{{META_PIXEL_ID}}', mkt.pixel), { 'Content-Type': TYPES['.js'], 'Cache-Control': 'public, max-age=300' });
  }
  // Aviso de saída (página inicial e quiz): preço, desconto e prazo reais da oferta.
  if (m === 'GET' && p === '/api/oferta') return json(res, 200, { ...oferta(), pagamento: config.paymentMode, fotoIA: fotoIANoAr() });
  if (m === 'GET' && p === '/enviar') {
    if (!importarNoAr()) return redirect(res, '/quiz');
    return send(res, 200, await enviarHtml(), { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-cache' });
  }
  if (m === 'GET' && p === '/quiz') return send(res, 200, await quizHtml(), { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-cache' });
  if (m === 'GET' && p === '/privacidade') return serveFile(res, path.join(PUBLIC, 'privacidade.html'), 'no-cache');
  if (p === '/sair-email' && (m === 'GET' || m === 'POST')) {
    const t = url.searchParams.get('t') || '', H = { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex, nofollow', 'Referrer-Policy': 'no-referrer' };
    const valido = !!(correio && correio.lerToken(t));
    if (m === 'POST' && valido) await correio.sair(t);
    return send(res, valido ? 200 : 400, sairEmailHtml(!valido ? 'invalido' : m === 'POST' ? 'feito' : 'pergunta', valido ? t : ''), H);
  }
  if (m === 'GET' && p === '/reembolso') return send(res, 200, await reembolsoHtml(), { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-cache' });
  let mm;
  // "Mandar no meu WhatsApp": o número fica no servidor, fora da página (e do que Clarity e Meta leem).
  if (m === 'GET' && (mm = p.match(/^\/resultado\/([A-Za-z0-9_-]+)\/whatsapp$/))) {
    const r = await readResult(mm[1]);
    if (!r) return notFound(res);
    const d = String((r.pessoal && r.pessoal.whatsapp) || '').replace(/\D/g, '');
    const n = /^\d{10,11}$/.test(d) ? '55' + d : /^55\d{10,11}$/.test(d) ? d : '';
    const texto = `Meu currículo da Vaga Certa: ${siteBase() || 'https://' + req.headers.host}/resultado/${r.id}`;
    return redirect(res, `https://wa.me/${n}?text=${encodeURIComponent(texto)}`);
  }
  if (m === 'GET' && (mm = p.match(/^\/resultado\/([A-Za-z0-9_-]+)$/))) {
    // O endereço abre o currículo: não pode seguir como referência nem para as outras páginas do site.
    return send(res, 200, await fsp.readFile(path.join(PUBLIC, 'resultado.html')), { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-cache', 'Referrer-Policy': 'strict-origin' });
  }
  if (m === 'GET' && (mm = p.match(/^\/ebook\/([A-Za-z0-9_-]+)\/([1-3])\.pdf$/))) {
    const r = await readResult(mm[1]);
    if (!r) return notFound(res);
    if (!(r.upsell && r.upsell.pago)) return redirect(res, `/resultado/${r.id}#liberar`);
    const n = +mm[2], e = config.upsell.ebooks[n - 1] || {};
    let st; try { st = await fsp.stat(ebookFile(n)); } catch (_) { return notFound(res); }
    const name = (PDF.fileName(e.titulo || `ebook-${n}`, 'ebook'));
    res.writeHead(200, { ...SEC_HEADERS, 'Content-Type': 'application/pdf', 'Content-Length': st.size, 'Cache-Control': 'private, no-store',
      'Content-Disposition': pdfDisposition(req, url, name) });
    return fs.createReadStream(ebookFile(n)).pipe(res);
  }
  if (m === 'GET' && (mm = p.match(/^\/upsell\/arte\.(jpg|png|webp)$/))) {
    const im = capaPronta();
    if (!im || im.ext !== mm[1]) return notFound(res);
    const st = await fsp.stat(capaFile(im.ext));
    res.writeHead(200, { ...SEC_HEADERS, 'Content-Type': IMG_TIPOS[im.ext], 'Content-Length': st.size, 'Cache-Control': 'public, max-age=31536000, immutable' });
    return fs.createReadStream(capaFile(im.ext)).pipe(res);
  }
  if (m === 'GET' && (mm = p.match(/^\/depoimento\.(jpg|png|webp)$/))) {
    if (!depoimentoView() || config.depoimento.imagem.ext !== mm[1]) return notFound(res);
    const st = await fsp.stat(depoimentoFile(mm[1]));
    // Cache curto: se a pessoa pedir para tirar o print, ele sai do ar logo. E fica fora do Google Imagens.
    res.writeHead(200, { ...SEC_HEADERS, 'Content-Type': IMG_TIPOS[mm[1]], 'Content-Length': st.size, 'Cache-Control': 'public, max-age=3600', 'X-Robots-Tag': 'noindex' });
    return fs.createReadStream(depoimentoFile(mm[1])).pipe(res);
  }
  if (m === 'GET' && (mm = p.match(/^\/curriculo\/([A-Za-z0-9_-]+)\/carta\.pdf$/))) {
    let r = await readResult(mm[1]);
    if (!r) return notFound(res);
    if (!r.pago) return redirect(res, `/resultado/${r.id}#liberar`);
    if (!(r.carta && r.carta.paragrafos && r.carta.paragrafos.length)) r = await prepararCarta(r.id);
    const buf = await PDF.buildCarta(r.pessoal, r.analise.curriculo, r.carta);
    const name = PDF.fileName(r.pessoal.nome, 'carta');
    return send(res, 200, buf, {
      'Content-Type': 'application/pdf', 'Content-Length': buf.length, 'Cache-Control': 'private, no-store',
      'Content-Disposition': pdfDisposition(req, url, name)
    });
  }
  if (m === 'GET' && (mm = p.match(/^\/curriculo\/([A-Za-z0-9_-]+)\/(simples|foto|foto-ia)\.pdf$/))) {
    const r = await readResult(mm[1]);
    if (!r) return notFound(res);
    if (!r.pago) return redirect(res, `/resultado/${r.id}#liberar`);
    let pessoal = r.pessoal;
    if (mm[2] === 'foto-ia') {
      const foto = await fotoProDataUrl(r.id);
      if (!foto) return redirect(res, `/resultado/${r.id}`);
      pessoal = { ...r.pessoal, foto };
    }
    const buf = await PDF.buildPdf(pessoal, r.analise.curriculo, mm[2] === 'simples' ? 'simples' : 'foto');
    const name = PDF.fileName(r.pessoal.nome, mm[2]);
    return send(res, 200, buf, {
      'Content-Type': 'application/pdf', 'Content-Length': buf.length, 'Cache-Control': 'private, no-store',
      'Content-Disposition': pdfDisposition(req, url, name)
    });
  }
  if (m === 'GET' && (mm = p.match(/^\/curriculo\/([A-Za-z0-9_-]+)\/(simples|foto|foto-ia)$/))) {
    const r = await readResult(mm[1]);
    if (!r) return notFound(res);
    if (!r.pago) return redirect(res, `/resultado/${r.id}#liberar`);
    if (mm[2] === 'foto-ia' && !fotoProArquivo(r.id)) return redirect(res, `/resultado/${r.id}`);
    return send(res, 200, downloadPage(r, mm[2], isIOS(req)), { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'private, no-store' });
  }

  // API pública
  if (m === 'POST' && p === '/api/analisar') {
    if (rateLimited(`an:${clientIp(req)}`, 8, 10 * 60 * 1000)) return json(res, 429, { erro: 'Muitas tentativas. Espere alguns minutos e tente de novo.' });
    const body = await readJSON(req, 1.2 * 1024 * 1024);
    const { a, foto, erros } = cleanAnswers(body);
    if (erros.length) return json(res, 400, { erro: erros.join(' ') });
    const { result, meta } = await ai.analyze(a, effective());
    const id = crypto.randomBytes(12).toString('base64url');
    const rec = {
      id, criadoEm: new Date().toISOString(), pago: false,
      pessoal: { nome: a.nome, cidade: a.cidade, idade: a.idade, whatsapp: a.whatsapp, email: a.email, linkedin: a.linkedin, foto },
      respostas: a, analise: result, meta
    };
    const utmA = utmDoCookie(req); if (utmA) rec.utm = utmA;
    // Avisos sobre o resultado no WhatsApp (recuperação). "Parar avisos" no painel desliga para a pessoa.
    if (rec.pessoal.whatsapp) rec.contatoWhats = true;
    await writeResult(rec); totalCurriculos++;
    return json(res, 200, { id });
  }
  /* Currículo grande (até 5 MB) chega em pedaços de até 1,4 MB antes do /api/importar,
     porque o proxy do servidor aceita no máximo 2 MB por requisição. O arquivo vai como o
     mesmo texto "data:...;base64,..." do envio direto, e é apagado depois de lido (ou em 1 h). */
  const arqM = p.match(/^\/api\/arquivo(?:\/([A-Za-z0-9_-]{22}))?$/);
  if (m === 'POST' && arqM) {
    if (!importarNoAr()) return json(res, 503, { erro: 'Agora não conseguimos ler arquivos. Faça seu currículo pelo quiz.', usarQuiz: true, motivo: 'leitura' });
    const q = new URL(req.url, 'http://x').searchParams;
    const offset = +q.get('offset') || 0, total = +q.get('total') || 0;
    if (!(total > 0) || total > ARQ_MAX) return json(res, 413, { erro: 'Arquivo grande demais (máximo 5 MB). Envie um PDF menor ou uma foto do currículo.' });
    let token = arqM[1];
    if (!token) {
      if (offset !== 0) return json(res, 400, { erro: 'Envio fora de ordem. Tente de novo.' });
      if (rateLimited(`arq:${clientIp(req)}`, 12, 10 * 60 * 1000)) return json(res, 429, { erro: 'Muitas tentativas. Espere alguns minutos e tente de novo.' });
      token = crypto.randomBytes(16).toString('base64url');
      limparUploads();
    }
    let chunk;
    try { chunk = await readRaw(req, 1.5 * 1024 * 1024); } catch (_) { return json(res, 413, { erro: 'Pedaço grande demais.' }); }
    const part = path.join(UPLOADS, token + '.part');
    if (offset === 0) {
      if (!/^data:[\w.+/-]+;base64,/.test(chunk.slice(0, 120).toString('latin1'))) return json(res, 400, { erro: 'Arquivo inválido.' });
      await fsp.writeFile(part, chunk, { mode: 0o600 });
    } else {
      let size = -1; try { size = (await fsp.stat(part)).size; } catch (_) { /* expirou */ }
      if (size !== offset) return json(res, 409, { erro: 'Envio fora de ordem. Tente de novo.' });
      await fsp.appendFile(part, chunk);
    }
    const size = (await fsp.stat(part)).size;
    if (size > total) { await fsp.rm(part, { force: true }); return json(res, 400, { erro: 'Tamanho não confere. Tente de novo.' }); }
    return json(res, 200, { token, recebido: size, completo: size === total });
  }
  if (m === 'POST' && p === '/api/importar') {
    if (!importarNoAr()) return json(res, 503, { erro: 'Agora não conseguimos ler arquivos. Faça seu currículo pelo quiz: leva poucos minutos.', usarQuiz: true, motivo: 'leitura' });
    if (rateLimited(`an:${clientIp(req)}`, 8, 10 * 60 * 1000)) return json(res, 429, { erro: 'Muitas tentativas. Espere alguns minutos e tente de novo.' });
    let body;
    try { body = await readJSON(req, 1.95 * 1024 * 1024); } catch (_) { return json(res, 413, { erro: 'Arquivo grande demais. Envie um PDF menor ou uma foto do currículo.' }); }
    const { a: form, foto, erros } = cleanAnswers(body);
    if (erros.length) return json(res, 400, { erro: erros.join(' ') });
    let arquivo = body.arquivo;
    if (!arquivo && typeof body.arquivoToken === 'string' && /^[A-Za-z0-9_-]{22}$/.test(body.arquivoToken)) {
      const part = path.join(UPLOADS, body.arquivoToken + '.part');
      try { arquivo = await fsp.readFile(part, 'latin1'); } catch (_) { return json(res, 400, { erro: 'O arquivo expirou. Escolha o arquivo de novo e envie.' }); }
      fsp.rm(part, { force: true }).catch(() => {});
    }
    const entrada = await importador.extrair(arquivo);
    if (entrada.erro) return json(res, 400, { erro: entrada.erro, trocarArquivo: true, motivo: 'arquivo' });
    const contato = { vagas: form.vagas, vagaOutra: form.vagaOutra, nome: form.nome, cidade: form.cidade, idade: form.idade, whatsapp: form.whatsapp, email: form.email, linkedin: form.linkedin, consentimento: true };
    let out;
    try {
      out = await ai.importar(form, entrada, effective(), extraido => cleanAnswers({ ...extraido, ...contato }).a);
    } catch (err) {
      console.error('[importar]', err.code, err.status || '', err.message);
      const pausou = [401, 402, 403].includes(err.status);
      if (pausou) { importarPausaAte = Date.now() + 60 * 60 * 1000; const nome = ai.NOME_PROVEDOR[ai.provedor(config)]; importarPausaMotivo = err.status === 402 ? `sem crédito na ${nome}` : `chave da ${nome} recusada`; }
      if (err.code === 'nao_e_curriculo') return json(res, 422, { erro: 'Não encontramos um currículo nesse arquivo. Troque o arquivo ou faça pelo quiz.', trocarArquivo: true, usarQuiz: true, motivo: 'nao_curriculo' });
      // PDF escaneado que o provedor recusa (protegido, danificado): a foto resolve.
      if (entrada.pdf && [400, 413, 422].includes(err.status)) return json(res, 422, { erro: 'Não conseguimos ler esse PDF. Mande uma foto do currículo, com o papel inteiro e boa luz.', trocarArquivo: true, usarQuiz: true, motivo: 'arquivo' });
      return json(res, 502, { erro: 'Não conseguimos ler seu currículo agora. ' + (pausou ? '' : 'Toque de novo em “Gerar meu resultado” ou continue pelo quiz. ') + 'O que você já escreveu vai junto para o quiz.', usarQuiz: true, motivo: 'leitura' });
    }
    const id = crypto.randomBytes(12).toString('base64url');
    const rec = {
      id, criadoEm: new Date().toISOString(), pago: false, origem: 'importado',
      pessoal: { nome: form.nome, cidade: form.cidade, idade: form.idade, whatsapp: form.whatsapp, email: form.email, linkedin: form.linkedin, foto },
      respostas: out.a, analise: out.result, meta: out.meta
    };
    const utmI = utmDoCookie(req); if (utmI) rec.utm = utmI;
    if (rec.pessoal.whatsapp) rec.contatoWhats = true;
    const planoEnvio = cleanPlano(body);
    if (planoEnvio) rec.respostas.plano = planoEnvio;
    await writeResult(rec); totalCurriculos++;
    return json(res, 200, { id, escaneado: entrada.tipo === 'pdf_escaneado' });
  }
  if (m === 'GET' && (mm = p.match(/^\/api\/resultado\/([A-Za-z0-9_-]+)\/foto-pro$/))) {
    if (!ID_RE.test(mm[1])) return notFound(res);
    if (!(await readResult(mm[1]))?.pago) return notFound(res);
    const a = fotoProArquivo(mm[1]);
    if (!a) return notFound(res);
    const st = await fsp.stat(a.f);
    res.writeHead(200, { ...SEC_HEADERS, 'Content-Type': a.ext === 'jpg' ? 'image/jpeg' : 'image/png', 'Content-Length': st.size, 'Cache-Control': 'private, max-age=86400' });
    return fs.createReadStream(a.f).pipe(res);
  }
  // Aviso "Você já tem um resultado" (public/js/volta.js): só diz se existe, se foi pago e se o Pix ainda vale.
  if (m === 'GET' && (mm = p.match(/^\/api\/resultado\/([A-Za-z0-9_-]+)\/situacao$/))) {
    const r = await readResult(mm[1]);
    if (!r) return json(res, 404, { erro: 'Resultado não encontrado.' });
    return json(res, 200, { pago: !!r.pago, pix: !r.pago && r.cobranca?.status === 'PENDING' && !!pixValido(r.cobranca) });
  }
  if (m === 'GET' && (mm = p.match(/^\/api\/resultado\/([A-Za-z0-9_-]+)$/))) {
    const r = await readResult(mm[1]);
    return r ? json(res, 200, await publicView(r)) : json(res, 404, { erro: 'Resultado não encontrado.' });
  }
  if (m === 'POST' && (mm = p.match(/^\/api\/checkout\/([A-Za-z0-9_-]+)$/))) {
    return porPedido(mm[1], async () => {
      const r = await readResult(mm[1]);
      if (!r) return json(res, 404, { erro: 'Resultado não encontrado.' });
      if (r.pago) return json(res, 200, { pago: true });
      mkt.anotar(r, req);
      if (config.paymentMode === 'teste') {
        liberar(r, { modo: 'teste', valor: oferta(r).por });
        await writeResult(r);
        return json(res, 200, { pago: true, modo: 'teste' });
      }
      if (!online()) {
        return json(res, 200, { pago: false, pendente: true, mensagem: 'O pagamento online está sendo ativado. Tente de novo em breve.' });
      }
      const pixOut = c => ({ pago: false, pix: pixPublico(c) });
      if (r.cobranca && r.cobranca.status === 'PENDING' && pixValido(r.cobranca) && gatewayDe(r.cobranca) === config.paymentMode) return json(res, 200, pixOut(r.cobranca));
      if (config.paymentMode === 'abacatepay') {
        // A AbacatePay não exige CPF: o Pix sai direto, sem formulário.
        if (rateLimited(`pix:${clientIp(req)}`, 6, 10 * 60 * 1000)) return json(res, 429, { erro: 'Muitas tentativas. Espere alguns minutos.' });
        try {
          r.cobranca = await pixAbacate(r.id, oferta(r).por, 'Vaga Certa: 2 curriculos em PDF, carta de apresentacao e bonus', 'curriculo');
          await writeResult(r);
          return json(res, 200, pixOut(r.cobranca));
        } catch (err) {
          console.error('[abacatepay] checkout', r.id, err.message);
          anotarErro('abacatepay', err);
          return json(res, 502, { erro: 'Não conseguimos gerar o Pix agora. Tente de novo em instantes.' });
        }
      }

      const b = await readJSON(req, 4096);
      const cpf = String(b.cpf || '').replace(/\D/g, '');
      if (!asaas.validCpf(cpf)) return json(res, 400, { erro: 'Confira o CPF. Ele é exigido pelo banco para gerar o Pix.', precisaCpf: true });
      if (rateLimited(`pix:${clientIp(req)}`, 6, 10 * 60 * 1000)) return json(res, 429, { erro: 'Muitas tentativas. Espere alguns minutos.' });
      const cfg = asaasCfg();
      try {
        const fone = String(r.pessoal.whatsapp || '').replace(/\D/g, '');
        const customer = await asaas.ensureCustomer(cfg, { nome: r.pessoal.nome, cpf, email: r.pessoal.email, telefone: fone.length >= 10 ? fone : '', ref: r.id });
        const of = oferta(r);
        const c = await asaas.createPixCharge(cfg, { customer, valor: of.por, descricao: 'Vaga Certa: 2 currículos em PDF, carta de apresentação e bônus', ref: r.id });
        r.cobranca = { ...c, customer, gateway: 'asaas', criadaEm: new Date().toISOString(), ambiente: cfg.env };
        await writeResult(r);
        return json(res, 200, pixOut(r.cobranca));
      } catch (err) {
        console.error('[asaas] checkout', r.id, err.message);
        anotarErro('asaas', err);
        return json(res, 502, { erro: 'Não conseguimos gerar o Pix agora. Tente de novo em instantes.' });
      }
    });
  }
  if (m === 'GET' && (mm = p.match(/^\/api\/checkout\/([A-Za-z0-9_-]+)\/status$/))) {
    return porPedido(mm[1], async () => {
      const r = await readResult(mm[1]);
      if (!r) return json(res, 404, { erro: 'Resultado não encontrado.' });
      if (r.pago) return json(res, 200, { pago: true });
      if (!r.cobranca || !temChave(gatewayDe(r.cobranca))) return json(res, 200, { pago: false });
      // Consulta o gateway no máximo a cada 4 s por resultado (cobre quem roda sem webhook, como em localhost).
      if (Date.now() - (lastCheck.get(r.id) || 0) > 4000) {
        lastCheck.set(r.id, Date.now());
        mkt.anotar(r, req);
        const g = gatewayDe(r.cobranca);
        try {
          const pay = await buscarCobranca(r.cobranca);
          r.cobranca.status = pay.status;
          if (confere(r, pay)) liberar(r, { modo: g, id: pay.id, valor: valorPago(r.cobranca, pay), via: 'consulta' });
          await writeResult(r);
        } catch (err) { console.error(`[${g}] status`, r.id, err.message); }
      }
      return json(res, 200, { pago: !!r.pago, status: r.cobranca.status });
    });
  }
  if (m === 'POST' && p === '/api/pagamento/webhook/abacatepay') {
    const cfg = abacateCfg();
    // A AbacatePay manda o segredo no cabeçalho X-Webhook-Secret e também em ?webhookSecret=.
    const segredo = String(req.headers['x-webhook-secret'] || url.searchParams.get('webhookSecret') || '');
    if (!cfg.webhookSecret || !segredo || !safeEqual(segredo, cfg.webhookSecret)) return json(res, 401, { erro: 'Segredo inválido' });
    const ev = await readJSON(req, 512 * 1024);
    const t = ev && ev.data && ev.data.transparent;
    if (!t || typeof t.id !== 'string') return json(res, 200, { ok: true, ignorado: true });
    const meta = t.metadata && typeof t.metadata === 'object' ? t.metadata : {};
    const ref = typeof t.externalId === 'string' && t.externalId ? t.externalId : `${meta.pedido || ''}${meta.tipo === 'upsell' ? '.up' : ''}`;
    const [rid, tipo] = String(ref).split('.');
    if (!ID_RE.test(rid || '') || (tipo && tipo !== 'up')) return json(res, 200, { ok: true, ignorado: true });
    return porPedido(rid, async () => {
      const r = await readResult(rid);
      const c = r && (tipo === 'up' ? r.upsell && r.upsell.cobranca : r.cobranca);
      if (!c || c.id !== t.id || gatewayDe(c) !== 'abacatepay') return json(res, 200, { ok: true, ignorado: true });
      try {
        let atual = { id: t.id, status: t.status, amount: t.amount };
        try { atual = await abacate.getPayment(cfg, t.id); } catch (_) { /* usa o payload autenticado */ }
        c.status = atual.status;
        if (tipo === 'up') {
          if (confereUpsell(r, atual)) liberarUpsell(r, { modo: 'abacatepay', id: atual.id, valor: Number(c.valor), via: 'webhook', evento: ev.id || '' });
          if (abacate.LOST.has(atual.status) && r.upsell.pago) { r.upsell.pago = false; r.upsell.estorno = { status: atual.status, em: new Date().toISOString() }; }
        } else {
          if (confere(r, atual)) liberar(r, { modo: 'abacatepay', id: atual.id, valor: Number(c.valor), via: 'webhook', evento: ev.id || '' });
          if (abacate.LOST.has(atual.status) && r.pago && r.pagamento && r.pagamento.id === atual.id) {
            r.pago = false; r.pagamento.estorno = { status: atual.status, em: new Date().toISOString() };
          }
        }
        await writeResult(r);
      } catch (err) { console.error('[abacatepay] webhook', err.message); return json(res, 503, { ok: false }); }
      return json(res, 200, { ok: true });
    });
  }
  if (m === 'POST' && p === '/api/pagamento/webhook') {
    const cfg = asaasCfg();
    const token = req.headers['asaas-access-token'] || '';
    if (!cfg.webhookToken || !token || !safeEqual(token, cfg.webhookToken)) return json(res, 401, { erro: 'Token inválido' });
    const ev = await readJSON(req, 512 * 1024);
    const pay = ev && ev.payment;
    const ref = pay && typeof pay.externalReference === 'string' ? pay.externalReference : '';
    const [rid, tipo] = ref.split('.');
    if (!pay || !ID_RE.test(rid) || (tipo && tipo !== 'up')) return json(res, 200, { ok: true, ignorado: true });
    return porPedido(rid, async () => {
      const r = await readResult(rid);
      if (tipo === 'up') {
        const uc = r && r.upsell && r.upsell.cobranca;
        if (!uc || uc.id !== pay.id || gatewayDe(uc) !== 'asaas') return json(res, 200, { ok: true, ignorado: true });
        try {
          let atual = pay;
          if (cfg.apiKey) { try { atual = await asaas.getPayment(cfg, pay.id); } catch (_) { /* usa o payload autenticado */ } }
          uc.status = atual.status;
          if (['PAYMENT_RECEIVED', 'PAYMENT_CONFIRMED'].includes(ev.event) && confereUpsell(r, atual)) liberarUpsell(r, { modo: 'asaas', id: atual.id, valor: Number(atual.value), via: 'webhook' });
          if (asaas.LOST.has(atual.status) && r.upsell.pago) { r.upsell.pago = false; r.upsell.estorno = { status: atual.status, em: new Date().toISOString() }; }
          await writeResult(r);
        } catch (err) { console.error('[asaas] webhook upsell', err.message); return json(res, 503, { ok: false }); }
        return json(res, 200, { ok: true });
      }
      if (!r || !r.cobranca || r.cobranca.id !== pay.id || gatewayDe(r.cobranca) !== 'asaas') return json(res, 200, { ok: true, ignorado: true });
      try {
        let atual = pay;
        if (cfg.apiKey) { try { atual = await asaas.getPayment(cfg, pay.id); } catch (_) { /* usa o payload autenticado */ } }
        r.cobranca.status = atual.status;
        if (['PAYMENT_RECEIVED', 'PAYMENT_CONFIRMED'].includes(ev.event) && confere(r, atual)) {
          liberar(r, { modo: 'asaas', id: atual.id, valor: Number(atual.value), via: 'webhook', evento: ev.id || '' });
        }
        if (asaas.LOST.has(atual.status) && r.pago && r.pagamento && r.pagamento.id === atual.id) {
          r.pago = false; r.pagamento.estorno = { status: atual.status, em: new Date().toISOString() };
        }
        await writeResult(r);
      } catch (err) { console.error('[asaas] webhook', err.message); return json(res, 503, { ok: false }); }
      return json(res, 200, { ok: true });
    });
  }
  if (m === 'POST' && (mm = p.match(/^\/api\/upsell\/([A-Za-z0-9_-]+)$/))) {
    return porPedido(mm[1], async () => {
      const r = await readResult(mm[1]);
      if (!r) return json(res, 404, { erro: 'Resultado não encontrado.' });
      if (!r.pago) return json(res, 402, { erro: 'Libere o currículo primeiro.' });
      if (r.upsell && r.upsell.pago) return json(res, 200, { pago: true });
      mkt.anotar(r, req);
      const of = upsellOferta();
      if (!of) return json(res, 404, { erro: 'Oferta indisponível.' });
      if (config.paymentMode === 'teste') {
        liberarUpsell(r, { modo: 'teste', valor: of.preco });
        await writeResult(r);
        return json(res, 200, { pago: true, modo: 'teste' });
      }
      if (!online()) return json(res, 200, { pago: false, mensagem: 'O pagamento online está sendo ativado. Tente de novo em breve.' });
      const atual = r.upsell && r.upsell.cobranca;
      if (atual && atual.status === 'PENDING' && pixValido(atual) && gatewayDe(atual) === config.paymentMode) return json(res, 200, { pago: false, pix: pixPublico(atual) });
      if (config.paymentMode === 'abacatepay') {
        if (rateLimited(`pix:${clientIp(req)}`, 6, 10 * 60 * 1000)) return json(res, 429, { erro: 'Muitas tentativas. Espere alguns minutos.' });
        try {
          r.upsell = { ...(r.upsell || {}), cobranca: await pixAbacate(`${r.id}.up`, of.preco, `Vaga Certa: ${of.titulo}`, 'upsell') };
          await writeResult(r);
          return json(res, 200, { pago: false, pix: pixPublico(r.upsell.cobranca) });
        } catch (err) {
          console.error('[abacatepay] upsell', r.id, err.message);
          anotarErro('abacatepay', err);
          return json(res, 502, { erro: 'Não conseguimos gerar o Pix agora. Tente de novo em instantes.' });
        }
      }
      const b = await readJSON(req, 4096);
      const cfg = asaasCfg();
      let customer = r.cobranca && r.cobranca.customer;
      if (!customer) {
        const cpf = String(b.cpf || '').replace(/\D/g, '');
        if (!asaas.validCpf(cpf)) return json(res, 400, { erro: 'Confira o CPF. Ele é exigido pelo banco para gerar o Pix.', precisaCpf: true });
        const fone = String(r.pessoal.whatsapp || '').replace(/\D/g, '');
        try { customer = await asaas.ensureCustomer(cfg, { nome: r.pessoal.nome, cpf, email: r.pessoal.email, telefone: fone.length >= 10 ? fone : '', ref: r.id }); }
        catch (err) { anotarErro('asaas', err); return json(res, 502, { erro: 'Não conseguimos gerar o Pix agora. Tente de novo em instantes.' }); }
      }
      if (rateLimited(`pix:${clientIp(req)}`, 6, 10 * 60 * 1000)) return json(res, 429, { erro: 'Muitas tentativas. Espere alguns minutos.' });
      try {
        const c = await asaas.createPixCharge(cfg, { customer, valor: of.preco, descricao: `Vaga Certa: ${of.titulo}`.slice(0, 480), ref: `${r.id}.up` });
        r.upsell = { ...(r.upsell || {}), cobranca: { ...c, customer, gateway: 'asaas', criadaEm: new Date().toISOString(), ambiente: cfg.env } };
        await writeResult(r);
        return json(res, 200, { pago: false, pix: pixPublico(r.upsell.cobranca) });
      } catch (err) {
        console.error('[asaas] upsell', r.id, err.message);
        anotarErro('asaas', err);
        return json(res, 502, { erro: 'Não conseguimos gerar o Pix agora. Tente de novo em instantes.' });
      }
    });
  }
  if (m === 'GET' && (mm = p.match(/^\/api\/upsell\/([A-Za-z0-9_-]+)\/status$/))) {
    return porPedido(mm[1], async () => {
      const r = await readResult(mm[1]);
      if (!r) return json(res, 404, { erro: 'Resultado não encontrado.' });
      const u = r.upsell || {};
      if (u.pago) return json(res, 200, { pago: true });
      if (!u.cobranca || !temChave(gatewayDe(u.cobranca))) return json(res, 200, { pago: false });
      if (Date.now() - (lastCheck.get(r.id + '.up') || 0) > 4000) {
        lastCheck.set(r.id + '.up', Date.now());
        mkt.anotar(r, req);
        const g = gatewayDe(u.cobranca);
        try {
          const pay = await buscarCobranca(u.cobranca);
          u.cobranca.status = pay.status;
          if (confereUpsell(r, pay)) liberarUpsell(r, { modo: g, id: pay.id, valor: valorPago(u.cobranca, pay), via: 'consulta' });
          await writeResult(r);
        } catch (err) { console.error(`[${g}] status upsell`, r.id, err.message); }
      }
      return json(res, 200, { pago: !!(r.upsell && r.upsell.pago) });
    });
  }
  if (m === 'POST' && (mm = p.match(/^\/api\/resultado\/([A-Za-z0-9_-]+)\/email$/))) {
    if (rateLimited(`entrega:${clientIp(req)}`, 8, 10 * 60 * 1000)) return json(res, 429, { erro: 'Muitas tentativas. Espere alguns minutos.' });
    const b = await readJSON(req, 1024), novo = emailLib.limpo(b.email);
    if (b.email && !novo) return json(res, 400, { erro: 'Confira o e-mail.' });
    return porPedido(mm[1], async () => {
      const r = await readResult(mm[1]);
      if (!r) return json(res, 404, { erro: 'Resultado não encontrado.' });
      if (!(correio && correio.pronto())) return json(res, 503, { erro: 'O envio por e-mail está indisponível agora. Copie o link ou mande no WhatsApp.' });
      if (novo) r.entregaPara = novo;
      else if (!destinoEntrega(r)) return json(res, 400, { erro: 'Escreva o seu e-mail.' });
      if (r.pago) {
        if ((r.entregaPedidos || 0) >= 3) return json(res, 429, { erro: 'Já enviamos algumas vezes. Olhe o spam ou mande o link no WhatsApp.' });
        r.entregaPedidos = (r.entregaPedidos || 0) + 1;
        marcarEntrega(r);
      }
      await writeResult(r);
      if (r.pago) entregarLink(r.id);
      return json(res, 200, { ok: true, envio: envioView(r) });
    });
  }
  if (m === 'POST' && (mm = p.match(/^\/api\/resultado\/([A-Za-z0-9_-]+)\/vip$/))) {
    const r = await readResult(mm[1]);
    if (!r) return json(res, 404, { erro: 'Resultado não encontrado.' });
    if (!r.pago) return json(res, 402, { erro: 'Libere o currículo para ativar o VIP.' });
    const b = await readJSON(req);
    const ig = str(b.instagram, 40).replace(/^@+/, '');
    const li = linkedin.limpo(str(b.linkedin, 600)).slice(0, 200);
    if (ig && !/^[A-Za-z0-9._]{1,30}$/.test(ig)) return json(res, 400, { erro: 'Esse @ do Instagram não parece válido.' });
    if (li && !linkedin.abrir(li)) return json(res, 400, { erro: 'Cole o link do seu perfil do LinkedIn (linkedin.com/in/...).' });
    r.vip = { ...(r.vip || {}) };
    if (ig) r.vip.instagram = { usuario: ig, pedidoEm: new Date().toISOString() };
    if (li) r.vip.linkedin = { url: li, pedidoEm: new Date().toISOString() };
    await writeResult(r);
    return json(res, 200, { ok: true, vip: r.vip });
  }

  // Admin
  if (p === '/admin-secret' || p.startsWith('/admin-secret/')) return handleAdmin(req, res, p, m, url);
  if (p === '/parceiro' || p.startsWith('/parceiro/')) return handleParceiro(req, res, p, m, url);

  // Arquivos estáticos
  if (m === 'GET' || m === 'HEAD') {
    const file = path.normalize(path.join(PUBLIC, p));
    if (!file.startsWith(PUBLIC + path.sep)) return notFound(res);
    // Com ?v= no endereço, o arquivo muda de endereço quando muda: o celular guarda por 1 ano.
    return serveFile(res, file, url.searchParams.has('v') ? 'public, max-age=31536000, immutable' : undefined);
  }
  return notFound(res);
}

async function handleAdmin(req, res, p, m, url) {
  const noindex = { 'X-Robots-Tag': 'noindex, nofollow', 'Cache-Control': 'no-store' };
  const pass = process.env.ADMIN_PASSWORD || '';

  if (m === 'POST' && p === '/admin-secret/login') {
    const ip = clientIp(req);
    const f = loginFails.get(ip) || { n: 0, ate: 0 };
    if (f.ate > Date.now()) return redirect(res, '/admin-secret?erro=bloqueado');
    const form = new URLSearchParams(await readBody(req, 4096));
    if (pass && pass.length >= 8 && safeEqual(form.get('senha') || '', pass)) {
      loginFails.delete(ip);
      const t = crypto.randomBytes(24).toString('base64url');
      sessions.set(t, Date.now() + 8 * 3600e3);
      return send(res, 303, '', { Location: '/admin-secret', 'Set-Cookie': `${ADMIN_COOKIE}=${t}; HttpOnly; SameSite=Strict; Path=/admin-secret; Max-Age=28800${req.headers['x-forwarded-proto'] === 'https' ? '; Secure' : ''}` });
    }
    f.n += 1; if (f.n >= 5) { f.ate = Date.now() + 10 * 60e3; f.n = 0; }
    loginFails.set(ip, f);
    await new Promise(r => setTimeout(r, 600));
    return redirect(res, '/admin-secret?erro=senha');
  }
  if (m === 'POST' && p === '/admin-secret/logout') {
    sessions.delete(cookies(req)[ADMIN_COOKIE]);
    return send(res, 303, '', { Location: '/admin-secret', 'Set-Cookie': `${ADMIN_COOKIE}=; Path=/admin-secret; Max-Age=0` });
  }

  if (!isAdmin(req)) {
    if (m === 'GET' && p === '/admin-secret') {
      let html = await fsp.readFile(path.join(VIEWS, 'admin-login.html'), 'utf8');
      html = html.replace('{{AVISO}}', pass.length >= 8 ? '' : '<p class="err">Defina ADMIN_PASSWORD (mínimo 8 caracteres) no arquivo .env e reinicie o servidor.</p>');
      return send(res, 200, html, { 'Content-Type': 'text/html; charset=utf-8', ...noindex });
    }
    return json(res, 401, { erro: 'Não autorizado' });
  }

  if (m === 'GET' && p === '/admin-secret') return send(res, 200, await fsp.readFile(path.join(VIEWS, 'admin.html')), { 'Content-Type': 'text/html; charset=utf-8', ...noindex });
  if (m === 'GET' && p === '/admin-secret/admin-parceiros.js') return send(res, 200, await fsp.readFile(path.join(VIEWS, 'admin-parceiros.js')), { 'Content-Type': 'text/javascript; charset=utf-8', ...noindex });
  if (m === 'GET' && p === '/admin-secret/admin-metricas.js') return send(res, 200, await fsp.readFile(path.join(VIEWS, 'admin-metricas.js')), { 'Content-Type': 'text/javascript; charset=utf-8', ...noindex });
  if (m === 'GET' && p === '/admin-secret/admin-recuperacao.js') return send(res, 200, await fsp.readFile(path.join(VIEWS, 'admin-recuperacao.js')), { 'Content-Type': 'text/javascript; charset=utf-8', ...noindex });
  if (m === 'GET' && p === '/admin-secret/admin-email.js') return send(res, 200, await fsp.readFile(path.join(VIEWS, 'admin-email.js')), { 'Content-Type': 'text/javascript; charset=utf-8', ...noindex });
  if (m === 'GET' && p === '/admin-secret/admin.js') return send(res, 200, await fsp.readFile(path.join(VIEWS, 'admin.js')), { 'Content-Type': 'text/javascript; charset=utf-8', ...noindex });

  // API do painel: exige o cabeçalho próprio (proteção extra contra CSRF).
  if (p.startsWith('/admin-secret/api/') && req.headers['x-vc-admin'] !== '1') return json(res, 403, { erro: 'Cabeçalho ausente' });

  if (p.startsWith('/admin-secret/api/recuperacao')) return adminRecuperacao(req, res, p, m);
  if (p.startsWith('/admin-secret/api/email')) return adminEmail(req, res, p, m);

  /* Parceiros: cadastro, relatório por UTM, conversões manuais e repasses. */
  if (p.startsWith('/admin-secret/api/parceiros') || p.startsWith('/admin-secret/api/conversoes') || p.startsWith('/admin-secret/api/repasses')) return adminParceiros(req, res, p, m, url);

  if (m === 'GET' && p === '/admin-secret/api/config') {
    const e = effective();
    return json(res, 200, {
      model: config.model, temperature: config.temperature, maxTokens: config.maxTokens,
      systemPrompt: config.systemPrompt, aiEnabled: config.aiEnabled, paymentMode: config.paymentMode, siteUrl: config.siteUrl,
      apiKeyMasked: maskKey(e.apiKey), apiKeyFonte: config.apiKey ? 'painel' : (process.env.OPENROUTER_API_KEY ? '.env' : 'nenhuma'),
      chaves: chavesOpenRouter().map(k => ({ id: crypto.createHash('sha256').update(k).digest('hex').slice(0, 12), mask: maskKey(k), fonte: k === process.env.OPENROUTER_API_KEY && !(config.apiKeys || []).some(x => x.key === k) && k !== config.apiKey ? '.env' : 'painel', pausadaAte: ai.pausaDaChave(k) })),
      resultado: config.resultado || { numero: '', texto: '' },
      asaasEnv: asaasCfg().env, asaasKeyMasked: maskKey(asaasCfg().apiKey),
      asaasKeyFonte: config.asaasKey ? 'painel' : (process.env.ASAAS_API_KEY ? '.env' : 'nenhuma'),
      asaasUltimoErro: ultimoErro.asaas,
      gateways: GATEWAYS.map(g => ({ id: g, nome: NOME_GATEWAY[g], doNome: DO_GATEWAY[g], pronto: temChave(g) })),
      abacateKeyMasked: maskKey(abacateCfg().apiKey),
      abacateKeyFonte: config.abacateKey ? 'painel' : (process.env.ABACATEPAY_API_KEY ? '.env' : 'nenhuma'),
      abacateAmbiente: abacate.ambienteDaChave(abacateCfg().apiKey),
      abacateUltimoErro: ultimoErro.abacatepay,
      abacateWebhookSecret: abacateCfg().webhookSecret,
      abacateWebhookUrl: `${config.siteUrl.replace(/\/+$/, '')}/api/pagamento/webhook/abacatepay`,
      asaasKeyAmbiente: /^\$aact_prod_/.test(asaasCfg().apiKey) ? 'producao' : (/^\$aact_hmlg_/.test(asaasCfg().apiKey) ? 'sandbox' : ''),
      asaasWebhookToken: asaasCfg().webhookToken, webhookUrl: `${config.siteUrl.replace(/\/+$/, '')}/api/pagamento/webhook`,
      defaultPrompt: ai.DEFAULT_PROMPT, defaultModel: ai.DEFAULT_MODEL,
      oferta: oferta(), ofertaFim: config.ofertaFim || '', ofertaNome: config.ofertaNome || '', ofertaManter: !!config.ofertaManter, precoAntigo: config.precoAntigo || null, retencaoDias: config.retencaoDias || 90,
      preco: config.preco,
      upsell: { ...config.upsell, ebooks: config.upsell.ebooks.map((e, i) => ({ titulo: e.titulo || '', nome: e.nome || '', tamanho: e.tamanho || 0, enviadoEm: e.enviadoEm || null, ok: !!e.arquivo && fs.existsSync(ebookFile(i + 1)) })) },
      upsellNoAr: !!upsellOferta(),
      upsellImagem: capaUrl(),
      depoimento: config.depoimento, depoimentoNoAr: depoimentoView(),
      meta: mkt.status(),
      googleVerificacao: config.googleVerificacao || '', suporteWhatsapp: config.suporteWhatsapp || '', importarAtivo: config.importarAtivo !== false, importarNoAr: importarNoAr(),
      fotoIA: config.fotoIA !== false, fotoIAModelo: config.fotoIAModelo || ai.FOTO_MODEL, fotoIANoAr: fotoIANoAr(),
      provedorIA: ai.provedor(config), iaNoAr: iaNoAr(),
      anthropicKeyMasked: maskKey(chaveAnthropic()), anthropicKeyFonte: config.anthropicKey ? 'painel' : (process.env.ANTHROPIC_API_KEY ? '.env' : 'nenhuma'),
      anthropicPausadaAte: chaveAnthropic() ? ai.pausaDaChave(chaveAnthropic()) : null,
      anthropicModelo: config.anthropicModelo || ai.ANTHROPIC_MODEL, anthropicEsforco: config.anthropicEsforco || 'medium', defaultAnthropicModel: ai.ANTHROPIC_MODEL,
      importarPausa: Date.now() < importarPausaAte ? { ate: new Date(importarPausaAte).toISOString(), motivo: importarPausaMotivo } : null
    });
  }
  if (m === 'POST' && p === '/admin-secret/api/config') {
    const b = await readJSON(req, 64 * 1024);
    if (!Array.isArray(config.apiKeys)) config.apiKeys = [];
    if (config.apiKey && !config.apiKeys.some(k => k.key === config.apiKey)) { config.apiKeys.unshift({ key: config.apiKey, em: new Date().toISOString() }); config.apiKey = ''; }
    if (typeof b.apiKey === 'string' && b.apiKey.trim()) {
      const k = b.apiKey.trim().slice(0, 200);
      if (!/^sk-or-[\w-]{10,}$/.test(k)) return json(res, 400, { erro: 'Essa não parece uma chave da OpenRouter (começa com sk-or-).' });
      if (!config.apiKeys.some(x => x.key === k)) config.apiKeys.push({ key: k, em: new Date().toISOString() });
      ai.liberarChave(k); importarPausaAte = 0;
    }
    if (typeof b.removerChave === 'string') config.apiKeys = config.apiKeys.filter(x => crypto.createHash('sha256').update(x.key).digest('hex').slice(0, 12) !== b.removerChave);
    if (typeof b.subirChave === 'string') {
      const i = config.apiKeys.findIndex(x => crypto.createHash('sha256').update(x.key).digest('hex').slice(0, 12) === b.subirChave);
      if (i > 0) config.apiKeys.unshift(config.apiKeys.splice(i, 1)[0]);
    }
    if (b.clearKey === true) { config.apiKey = ''; config.apiKeys = []; }
    if (typeof b.anthropicKey === 'string' && b.anthropicKey.trim()) {
      const k = b.anthropicKey.trim().slice(0, 300);
      if (!/^sk-ant-[\w-]{20,}$/.test(k)) return json(res, 400, { erro: 'Essa não parece uma chave da Anthropic (começa com sk-ant-).' });
      config.anthropicKey = k; ai.liberarChave(k); importarPausaAte = 0;
    }
    if (b.clearAnthropicKey === true) {
      config.anthropicKey = '';
      if (config.provedorIA === 'anthropic' && !chaveAnthropic()) config.provedorIA = 'openrouter';
    }
    if (typeof b.anthropicModelo === 'string') config.anthropicModelo = b.anthropicModelo.trim().slice(0, 120) || ai.ANTHROPIC_MODEL;
    if (ai.ESFORCOS.includes(b.anthropicEsforco)) config.anthropicEsforco = b.anthropicEsforco;
    if (['openrouter', 'anthropic'].includes(b.provedorIA)) {
      // Trocar para um provedor sem chave deixaria o site sem IA: só troca depois de salvar a chave.
      if (b.provedorIA === 'anthropic' && !chaveAnthropic()) return json(res, 400, { erro: 'Salve a chave da Anthropic antes de usar esse provedor.' });
      if (b.provedorIA === 'openrouter' && !chavesOpenRouter().length) return json(res, 400, { erro: 'Adicione uma chave da OpenRouter antes de usar esse provedor.' });
      if (b.provedorIA !== config.provedorIA) importarPausaAte = 0;
      config.provedorIA = b.provedorIA;
    }
    if (b.resultado && typeof b.resultado === 'object') config.resultado = { numero: str(b.resultado.numero, 12), texto: str(b.resultado.texto, 140) };
    if (typeof b.model === 'string' && b.model.trim()) config.model = b.model.trim().slice(0, 120);
    if (b.temperature != null && isFinite(+b.temperature)) config.temperature = Math.max(0, Math.min(1.5, +b.temperature));
    if (b.maxTokens != null && isFinite(+b.maxTokens)) config.maxTokens = Math.max(500, Math.min(16000, Math.round(+b.maxTokens)));
    if (typeof b.systemPrompt === 'string') config.systemPrompt = b.systemPrompt.trim() ? b.systemPrompt.slice(0, 20000) : ai.DEFAULT_PROMPT;
    if (typeof b.aiEnabled === 'boolean') config.aiEnabled = b.aiEnabled;
    if (['sandbox', 'producao'].includes(b.asaasEnv)) config.asaasEnv = b.asaasEnv;
    if (typeof b.asaasKey === 'string' && b.asaasKey.trim()) config.asaasKey = b.asaasKey.trim();
    if (b.clearAsaasKey === true) config.asaasKey = '';
    if (typeof b.abacateKey === 'string' && b.abacateKey.trim()) {
      const k = b.abacateKey.trim().slice(0, 200);
      if (!/^abc_(dev|prod)_[\w-]{8,}$/.test(k)) return json(res, 400, { erro: 'Essa não parece uma chave da AbacatePay (começa com abc_prod_ ou abc_dev_).' });
      config.abacateKey = k; ultimoErro.abacatepay = null;
    }
    if (b.clearAbacateKey === true) config.abacateKey = '';
    if (b.gerarAbacateSecret === true) config.abacateWebhookSecret = crypto.randomBytes(32).toString('hex');
    if (['desligado', 'teste', ...GATEWAYS].includes(b.paymentMode)) {
      // Pix sem chave quebraria o checkout: só troca para um gateway que já tem chave.
      if (GATEWAYS.includes(b.paymentMode) && !temChave(b.paymentMode)) return json(res, 400, { erro: `Salve a chave ${DO_GATEWAY[b.paymentMode]} antes de usar esse gateway para cobrar.` });
      config.paymentMode = b.paymentMode;
    }
    if (b.gerarWebhookToken === true) config.asaasWebhookToken = crypto.randomBytes(24).toString('base64url');
    if (typeof b.siteUrl === 'string' && /^https?:\/\//.test(b.siteUrl)) config.siteUrl = b.siteUrl.trim().slice(0, 200);
    if (typeof b.googleVerificacao === 'string') {
      // Aceita a tag inteira que o Search Console mostra ou só o código de dentro de content="...".
      const v = b.googleVerificacao.trim();
      const cod = (v.match(/content=["']([^"']+)["']/) || [, v])[1].trim();
      if (cod && !/^[A-Za-z0-9_-]{10,100}$/.test(cod)) return json(res, 400, { erro: 'Esse não parece o código do Google Search Console. Cole a tag <meta name="google-site-verification" ...> inteira.' });
      config.googleVerificacao = cod;
    }
    if (b.depoimento && typeof b.depoimento.texto === 'string') config.depoimento.texto = str(b.depoimento.texto, 300);
    if (typeof b.suporteWhatsapp === 'string') {
      let d = b.suporteWhatsapp.replace(/\D/g, '');
      if (d && d.length <= 11) d = '55' + d;
      if (d && (d.length < 12 || d.length > 13)) return json(res, 400, { erro: 'Confira o WhatsApp do suporte: DDD e número, ex.: (67) 99123-4567.' });
      config.suporteWhatsapp = d;
    }
    if (typeof b.importarAtivo === 'boolean') { config.importarAtivo = b.importarAtivo; if (b.importarAtivo) importarPausaAte = 0; }
    if (typeof b.fotoIA === 'boolean') { config.fotoIA = b.fotoIA; if (b.fotoIA) fotoEspera.clear(); }
    if (typeof b.fotoIAModelo === 'string') config.fotoIAModelo = b.fotoIAModelo.trim().slice(0, 120) || ai.FOTO_MODEL;
    if (b.retencaoDias != null) {
      const d = Math.round(Number(b.retencaoDias));
      if (!(d >= 7 && d <= 3650)) return json(res, 400, { erro: 'Prazo de guarda entre 7 e 3650 dias.' });
      config.retencaoDias = d;
    }
    if (b.ofertaFim != null) {
      if (b.ofertaFim !== '' && !/^\d{4}-\d{2}-\d{2}$/.test(b.ofertaFim)) return json(res, 400, { erro: 'Data de fim da oferta inválida.' });
      config.ofertaFim = b.ofertaFim;
    }
    if (typeof b.ofertaManter === 'boolean') config.ofertaManter = b.ofertaManter;
    if (typeof b.ofertaNome === 'string') config.ofertaNome = b.ofertaNome.replace(/\s+/g, ' ').trim().slice(0, 40);
    if (b.preco && typeof b.preco === 'object') {
      const por = Math.round(+b.preco.por * 100) / 100, de = Math.round(+b.preco.de * 100) / 100;
      // O Asaas não aceita cobrança abaixo de R$ 5,00.
      if (!(por >= 5 && por <= 10000)) return json(res, 400, { erro: 'O valor precisa ficar entre R$ 5,00 e R$ 10.000,00 (o Asaas não cobra menos de R$ 5,00).' });
      if (!(de >= por && de <= 10000)) return json(res, 400, { erro: 'O preço de comparação precisa ser igual ou maior que o valor.' });
      config.preco = { por, de };
    }
    if (b.upsell && typeof b.upsell === 'object') {
      const u = b.upsell, cur = config.upsell;
      if (typeof u.ativo === 'boolean') cur.ativo = u.ativo;
      if (typeof u.titulo === 'string') cur.titulo = u.titulo.trim().slice(0, 120);
      if (typeof u.descricao === 'string') cur.descricao = u.descricao.trim().slice(0, 300);
      if (u.preco != null && isFinite(+u.preco)) cur.preco = Math.max(0, Math.min(10000, Math.round(+u.preco * 100) / 100));
      if (u.precoDe != null && isFinite(+u.precoDe)) cur.precoDe = Math.max(0, Math.min(10000, Math.round(+u.precoDe * 100) / 100));
      if (Array.isArray(u.titulos)) u.titulos.slice(0, 3).forEach((t, i) => { if (typeof t === 'string') cur.ebooks[i].titulo = t.trim().slice(0, 120); });
    }
    await saveConfig();
    return json(res, 200, { ok: true });
  }
  /* Upload em pedaços de até 1,5 MB (o proxy do servidor aceita no máximo 2 MB por requisição). */
  const upM = p.match(/^\/admin-secret\/api\/upsell\/ebook\/([1-3])$/);
  if (m === 'POST' && upM) {
    const n = +upM[1], q = new URL(req.url, "http://x").searchParams;
    const offset = +q.get('offset') || 0, total = +q.get('total') || 0;
    if (!(total > 0) || total > 80 * 1024 * 1024) return json(res, 400, { erro: 'Arquivo vazio ou maior que 80 MB.' });
    const part = ebookFile(n) + '.part';
    const chunk = await readRaw(req, 1.6 * 1024 * 1024);
    if (offset === 0) {
      if (chunk.slice(0, 5).toString('latin1') !== '%PDF-') return json(res, 400, { erro: 'Envie um arquivo PDF.' });
      await fsp.writeFile(part, chunk);
    } else {
      let size = 0; try { size = (await fsp.stat(part)).size; } catch (_) { /* sem início */ }
      if (size !== offset) return json(res, 409, { erro: 'Envio fora de ordem. Tente de novo.' });
      await fsp.appendFile(part, chunk);
    }
    const size = (await fsp.stat(part)).size;
    if (size < total) return json(res, 200, { recebido: size });
    if (size !== total) { await fsp.rm(part, { force: true }); return json(res, 400, { erro: 'Tamanho não confere. Tente de novo.' }); }
    await fsp.rename(part, ebookFile(n));
    const e = config.upsell.ebooks[n - 1];
    e.arquivo = path.basename(ebookFile(n)); e.tamanho = total; e.enviadoEm = new Date().toISOString();
    e.nome = String(q.get('nome') || '').slice(0, 160);
    if (!e.titulo) e.titulo = e.nome.replace(/\.pdf$/i, '').replace(/[-_]+/g, ' ').trim().slice(0, 120);
    await saveConfig();
    return json(res, 200, { ok: true, recebido: size });
  }
  if (m === 'DELETE' && upM) {
    const n = +upM[1];
    await fsp.rm(ebookFile(n), { force: true });
    config.upsell.ebooks[n - 1] = { titulo: config.upsell.ebooks[n - 1].titulo || '' };
    await saveConfig();
    return json(res, 200, { ok: true });
  }
  if (p === '/admin-secret/api/upsell/imagem') return imagemDoPainel(req, res, m, config.upsell, capaFile, capaUrl);
  if (p === '/admin-secret/api/depoimento/imagem') return imagemDoPainel(req, res, m, config.depoimento, depoimentoFile, () => (depoimentoView() || {}).url);
  if (m === 'POST' && p === '/admin-secret/api/abacatepay/testar') {
    try { const t = await abacate.testConnection(abacateCfg()); ultimoErro.abacatepay = null; return json(res, 200, t); } catch (err) { return json(res, 502, { erro: String(err.message || err) }); }
  }
  if (m === 'POST' && p === '/admin-secret/api/asaas/testar') {
    try { const t = await asaas.testConnection(asaasCfg()); ultimoErro.asaas = null; return json(res, 200, t); } catch (err) { return json(res, 502, { erro: String(err.message || err) }); }
  }
  if (m === 'GET' && p === '/admin-secret/api/chaves') {
    const out = await Promise.all(chavesOpenRouter().map(async k => {
      const id = crypto.createHash('sha256').update(k).digest('hex').slice(0, 12);
      try {
        const ctrl = new AbortController(); const t = setTimeout(() => ctrl.abort(), 8000);
        const r = await fetch(`${process.env.OPENROUTER_BASE_URL || 'https://openrouter.ai/api/v1'}/key`, { headers: { Authorization: `Bearer ${k}` }, signal: ctrl.signal });
        clearTimeout(t);
        const d = (await r.json().catch(() => ({}))).data;
        if (!r.ok || !d) return { id, ok: false, erro: r.status === 401 ? 'Chave inválida' : `Erro ${r.status}` };
        return { id, ok: true, limite: d.limit, restante: d.limit_remaining, usado: d.usage, reset: d.limit_reset || null };
      } catch (e) { return { id, ok: false, erro: 'Sem resposta da OpenRouter' }; }
    }));
    return json(res, 200, { chaves: out });
  }
  if (m === 'POST' && p === '/admin-secret/api/testar') {
    const e = effective();
    if (!ai.chaveIA(e)) return json(res, 400, { erro: `Nenhuma chave da ${ai.NOME_PROVEDOR[ai.provedor(e)]} configurada.` });
    try { return json(res, 200, await ai.testConnection(e)); } catch (err) { return json(res, 502, { erro: String(err.message || err) }); }
  }
  if (m === 'GET' && p === '/admin-secret/api/conferir-pix') {
    if (rateLimited('conferir-pix', 3, 60000)) return json(res, 429, { erro: 'Aguarde um minuto antes de consultar novamente.' });
    return json(res, 200, await conferirPix());
  }
  if (m === 'GET' && p === '/admin-secret/api/metricas') {
    const D = v => /^\d{4}-\d{2}-\d{2}$/.test(v || '') ? v : '';
    const src = String(url.searchParams.get('source') || '').slice(0, 60);
    return json(res, 200, { ...met.relatorio({ de: D(url.searchParams.get('de')), ate: D(url.searchParams.get('ate')), source: /^([a-z0-9._-]+|\(direto\))$/.test(src) ? src : '' }), hoje: parceirosLib.dia() });
  }
  if (m === 'GET' && p === '/admin-secret/api/resultados') {
    // Período (dias no horário de Campo Grande, inclusive) pela criação do resultado ou pela data da compra.
    const D = v => /^\d{4}-\d{2}-\d{2}$/.test(v || '') ? v : '';
    const de = D(url.searchParams.get('de')), ate = D(url.searchParams.get('ate')), porCompra = url.searchParams.get('data') === 'compra';
    const busca = String(url.searchParams.get('q') || '').trim().toLowerCase().slice(0, 80), buscaDig = busca.replace(/\D/g, '');
    const files = (await fsp.readdir(RESULTS)).filter(f => f.endsWith('.json'));
    const list = [];
    for (const f of files) {
      try {
        const r = JSON.parse(await fsp.readFile(path.join(RESULTS, f), 'utf8'));
        const quando = porCompra ? (r.pago && r.pagoEm) : r.criadoEm;
        if (porCompra && !quando) continue;
        if (de || ate) { const dia = parceirosLib.dia(quando); if ((de && dia < de) || (ate && dia > ate)) continue; }
        // LinkedIn de quem comprou: o do currículo e, se for outro, o enviado para a análise (bônus).
        const pedido = r.vip && r.vip.linkedin && r.vip.linkedin.url, perfis = [];
        if (r.pago) for (const [v, analise] of [[r.pessoal && r.pessoal.linkedin, false], [pedido, true]]) {
          const texto = linkedin.limpo(v), igual = perfis.find(x => x.texto.toLowerCase() === texto.toLowerCase());
          if (igual) igual.analise = igual.analise || analise; else if (texto) perfis.push({ texto, url: linkedin.abrir(texto), analise });
        }
        // Instagram de quem comprou e preencheu (era pedido no antigo bônus de Close Friends).
        const usuario = r.pago && r.vip && r.vip.instagram && String(r.vip.instagram.usuario || '').replace(/^@+/, ''), instagram = /^[A-Za-z0-9._]{1,30}$/.test(usuario || '') ? usuario : '';
        if (busca) {
          const pe = r.pessoal || {}, alvo = `${pe.nome || ''} ${pe.email || ''} ${perfis.map(x => x.texto).join(' ')} ${instagram && '@' + instagram} ${r.id}`.toLowerCase(), dig = String(pe.whatsapp || '').replace(/\D/g, '');
          if (!(alvo.includes(busca) || (buscaDig.length >= 4 && dig.includes(buscaDig)))) continue;
        }
        list.push({
          id: r.id, criadoEm: r.criadoEm, nome: r.apagado ? '(dados apagados)' : r.pessoal.nome, apagado: !!r.apagado, contatoWhats: !!r.contatoWhats, avisosEmail: !!emailLib.limpo(r.pessoal.email) && !correio.saiu(r.pessoal.email), whatsapp: r.pessoal.whatsapp, email: r.pessoal.email,
          linkedin: perfis, instagram, vagas: ai.vagaNomes(r.respostas || {}), pago: !!r.pago, pagoEm: r.pagoEm || null, vipAte: r.vipAte || null,
          fonte: r.meta && r.meta.fonte, modelo: r.meta && r.meta.modelo, erro: r.meta && r.meta.erro, vip: r.vip || null,
          cobranca: r.cobranca ? { id: r.cobranca.id, status: r.cobranca.status, ambiente: r.cobranca.ambiente } : null,
          pagamento: r.pagamento || null, utm: r.utm ? { source: r.utm.source || '', medium: r.utm.medium || '', campaign: r.utm.campaign || '' } : null,
          upsell: r.upsell ? { pago: !!r.upsell.pago, status: r.upsell.cobranca && r.upsell.cobranca.status } : null
        });
      } catch (_) { /* arquivo corrompido */ }
    }
    const ordem = porCompra ? 'pagoEm' : 'criadoEm';
    list.sort((a, b) => String(b[ordem]).localeCompare(String(a[ordem])));
    // Paginação (50 por página) e filtro "só pagos". Os números do topo contam todos os resultados da busca e do período.
    const status = url.searchParams.get('status');
    const filtrada = status === 'pagos' ? list.filter(x => x.pago) : status === 'linkedin' ? list.filter(x => x.linkedin.length) : status === 'instagram' ? list.filter(x => x.instagram) : list;
    const por = Math.min(200, Math.max(10, parseInt(url.searchParams.get('por'), 10) || 50));
    const paginas = Math.max(1, Math.ceil(filtrada.length / por));
    const pagina = Math.min(paginas, Math.max(1, parseInt(url.searchParams.get('pagina'), 10) || 1));
    return json(res, 200, {
      total: list.length, pagos: list.filter(x => x.pago).length, comLinkedin: list.filter(x => x.linkedin.length).length, comInstagram: list.filter(x => x.instagram).length, ia: list.filter(x => x.fonte === 'openrouter' || x.fonte === 'anthropic').length,
      filtrados: filtrada.length, pagina, paginas, por, itens: filtrada.slice((pagina - 1) * por, pagina * por)
    });
  }
  let mm;
  if (m === 'GET' && (mm = p.match(/^\/admin-secret\/api\/resultados\/([A-Za-z0-9_-]+)$/))) {
    const r = await readResult(mm[1]);
    if (!r) return json(res, 404, { erro: 'Não encontrado' });
    const { pessoal, ...rest } = r;
    return json(res, 200, { ...rest, pessoal: { ...pessoal, foto: pessoal.foto ? '(foto enviada)' : '' } });
  }
  if (m === 'POST' && p === '/admin-secret/api/privacidade/limpar') return json(res, 200, { apagados: await limparAntigos() });
  // LGPD: apagar os dados de uma pessoa (pedido de exclusão) e parar os avisos no WhatsApp e no e-mail.
  if (m === 'POST' && (mm = p.match(/^\/admin-secret\/api\/resultados\/([A-Za-z0-9_-]+)\/apagar$/))) {
    const feito = await apagarDados(mm[1]);
    return feito ? json(res, 200, { ok: true, feito }) : json(res, 404, { erro: 'Não encontrado' });
  }
  if (m === 'POST' && (mm = p.match(/^\/admin-secret\/api\/resultados\/([A-Za-z0-9_-]+)\/sem-whats$/))) {
    const r = await readResult(mm[1]);
    if (!r) return json(res, 404, { erro: 'Não encontrado' });
    r.contatoWhats = false; await correio.parar(r.pessoal.email); await writeResult(r);
    return json(res, 200, { ok: true });
  }
  if (m === 'POST' && (mm = p.match(/^\/admin-secret\/api\/resultados\/([A-Za-z0-9_-]+)\/pago$/))) {
    const r = await readResult(mm[1]);
    if (!r) return json(res, 404, { erro: 'Não encontrado' });
    const b = await readJSON(req);
    const jaPago = !!r.pago;
    r.pago = !!b.pago;
    if (r.pago && !jaPago) marcarEntrega(r);
    if (r.pago) { r.pagoEm = r.pagoEm || new Date().toISOString(); r.vipAte = r.vipAte || new Date(Date.now() + 30 * 864e5).toISOString(); r.pagamento = r.pagamento || { modo: 'manual', valor: oferta(r).por }; }
    await writeResult(r);
    if (r.pago && !jaPago && r.entregaEm) entregarLink(r.id);
    return json(res, 200, { ok: true, pago: r.pago });
  }
  return json(res, 404, { erro: 'Rota do painel não encontrada' });
}

/* Recuperação pelo WhatsApp: configuração, teste de conexão, envio de teste e relatório. */
function recuperacaoView() {
  const c = config.recuperacao;
  return { ativo: !!c.ativo, somentePix: c.somentePix, url: c.url, instancia: c.instancia, apiKeyMasked: maskKey(c.apiKey), minutos: c.minutos, lembrete: !!c.lembrete, horas: c.horas,
    horaIni: c.horaIni, horaFim: c.horaFim, desde: c.desde || '', msg: c.msg, padrao: recuperacaoLib.MSG_PADRAO };
}
// Regras iguais nos dois canais (público, prazos e horário). Devolve o erro, se houver.
const inteiro = (v, min, max) => { const x = Math.round(Number(v)); return Number.isFinite(x) ? Math.min(max, Math.max(min, x)) : null; };
function regrasRecuperacao(c, b) {
  if (b.somentePix != null) {
    if (typeof b.somentePix !== 'boolean') return 'Público inválido.';
    c.somentePix = b.somentePix;
  }
  for (const [k, min, max] of [['minutos', 5, 1440], ['horas', 1, 70], ['horaIni', 0, 23], ['horaFim', 1, 24]]) {
    if (b[k] != null && inteiro(b[k], min, max) != null) c[k] = inteiro(b[k], min, max);
  }
  if (c.horaFim <= c.horaIni) return 'O horário de fim precisa ser depois do início.';
  if (b.lembrete != null) c.lembrete = !!b.lembrete;
  return '';
}
function ligarRecuperacao(c, ativo) {
  // Ao ligar, vale para quem gerar o resultado a partir de agora (ninguém antigo recebe em massa).
  if (ativo && !c.ativo) c.desde = new Date().toISOString();
  c.ativo = !!ativo;
}
async function adminRecuperacao(req, res, p, m) {
  let c = config.recuperacao;
  if (m === 'GET' && p === '/admin-secret/api/recuperacao') return json(res, 200, { config: recuperacaoView(), relatorio: await recup.relatorio() });
  if (m === 'POST' && p === '/admin-secret/api/recuperacao') {
    const b = await readJSON(req, 64 * 1024);
    // Só trocar a configuração do motor depois de validar e gravar o formulário inteiro.
    c = { ...config.recuperacao, msg: { ...config.recuperacao.msg } };
    const invalido = regrasRecuperacao(c, b);
    if (invalido) return json(res, 400, { erro: invalido });
    if (b.url != null) {
      const u = String(b.url).trim().replace(/\/+$/, '');
      if (u && !/^https?:\/\/[^\s/]+/.test(u)) return json(res, 400, { erro: 'Endereço da Evolution inválido. Exemplo: https://evolution.seudominio.com' });
      c.url = u.slice(0, 200);
    }
    if (b.instancia != null) c.instancia = String(b.instancia).trim().slice(0, 100);
    if (typeof b.apiKey === 'string' && b.apiKey.trim()) c.apiKey = b.apiKey.trim().slice(0, 300);
    if (b.clearApiKey) { c.apiKey = ''; c.ativo = false; }
    if (b.msg && typeof b.msg === 'object') {
      for (const t of recuperacaoLib.TIPOS) if (typeof b.msg[t] === 'string') {
        const txt = b.msg[t].trim().slice(0, 1500);
        if (!txt) c.msg[t] = recuperacaoLib.MSG_PADRAO[t];
        else if (!txt.includes('{link}')) return json(res, 400, { erro: 'Cada mensagem precisa ter {link}, para a pessoa abrir o resultado dela.' });
        else c.msg[t] = txt;
      }
    }
    if (b.ativo != null) {
      if (b.ativo && !(c.url && c.instancia && c.apiKey)) return json(res, 400, { erro: 'Preencha o endereço, a instância e a chave da Evolution antes de ligar.' });
      ligarRecuperacao(c, b.ativo);
    }
    await saveConfig({ ...config, recuperacao: c });
    config.recuperacao = c;
    return json(res, 200, { ok: true, config: recuperacaoView(), relatorio: await recup.relatorio() });
  }
  if (m === 'POST' && p === '/admin-secret/api/recuperacao/testar') {
    if (!(c.url && c.instancia && c.apiKey)) return json(res, 400, { erro: 'Preencha o endereço, a instância e a chave da Evolution.' });
    return json(res, 200, await recup.testar());
  }
  if (m === 'POST' && p === '/admin-secret/api/recuperacao/enviar-teste') {
    if (!(c.url && c.instancia && c.apiKey)) return json(res, 400, { erro: 'Preencha o endereço, a instância e a chave da Evolution.' });
    const b = await readJSON(req, 4096);
    return json(res, 200, await recup.enviarTeste(b.numero));
  }
  return json(res, 404, { erro: 'Rota do painel não encontrada' });
}

/* E-mail: conta de envio, recuperação por e-mail e campanhas para quem usou o site. */
async function emailView() {
  const c = config.email, r = config.recuperacaoEmail;
  return {
    config: { host: c.host, port: c.port, usuario: c.usuario, temSenha: !!c.senha, deNome: c.deNome, deEmail: c.deEmail, responder: c.responder, porMinuto: c.porMinuto, porDia: c.porDia, pronto: correio.pronto(), siteLocal: /\/\/(localhost|127\.0\.0\.1)/.test(siteBase()) },
    recuperacao: { ativo: !!r.ativo, somentePix: r.somentePix, minutos: r.minutos, lembrete: !!r.lembrete, horas: r.horas, horaIni: r.horaIni, horaFim: r.horaFim, desde: r.desde || '', msg: r.msg, assunto: r.assunto },
    relatorioRecuperacao: await recupEmail.relatorio(), ...correio.relatorio()
  };
}
async function adminEmail(req, res, p, m) {
  const rota = p.slice('/admin-secret/api/email'.length);
  if (m === 'GET' && rota === '') return json(res, 200, await emailView());
  if (m !== 'POST') return json(res, 404, { erro: 'Rota do painel não encontrada' });
  const b = await readJSON(req, 64 * 1024);
  const erro = (msg, status = 400) => json(res, status, { erro: msg });

  if (rota === '') {
    const c = { ...config.email };
    if (b.host != null) {
      const h = String(b.host).trim().toLowerCase();
      if (h && !/^[a-z0-9.-]+$/.test(h)) return erro('Servidor SMTP inválido. Use só o endereço, por exemplo smtp-relay.brevo.com.');
      c.host = h.slice(0, 200);
    }
    if (b.port != null) { const n = inteiro(b.port, 1, 65535); if (n == null) return erro('Porta inválida.'); c.port = n; }
    if (b.usuario != null) c.usuario = String(b.usuario).trim().slice(0, 200);
    if (typeof b.senha === 'string' && b.senha) c.senha = b.senha.trim().slice(0, 500);
    if (b.deNome != null) c.deNome = str(String(b.deNome), 80).replace(/[\r\n]+/g, ' ') || 'Vaga Certa';
    for (const [k, nome] of [['deEmail', 'E-mail de quem envia'], ['responder', 'E-mail para respostas']]) if (b[k] != null) {
      const v = String(b[k]).trim();
      if (v && !emailLib.limpo(v)) return erro(`${nome} inválido.`);
      c[k] = emailLib.limpo(v);
    }
    if (b.porMinuto != null && inteiro(b.porMinuto, 1, 120) != null) c.porMinuto = inteiro(b.porMinuto, 1, 120);
    if (b.porDia != null && inteiro(b.porDia, 0, 100000) != null) c.porDia = inteiro(b.porDia, 0, 100000);
    // Trocar de servidor sem digitar a senha de novo não pode mandar a senha antiga para outro endereço.
    if (c.host !== config.email.host && !b.senha) c.senha = '';
    await saveConfig({ ...config, email: c });
    config.email = c;
    return json(res, 200, { ok: true, ...await emailView() });
  }
  if (rota === '/recuperacao') {
    const c = { ...config.recuperacaoEmail, msg: { ...config.recuperacaoEmail.msg }, assunto: { ...config.recuperacaoEmail.assunto } };
    const invalido = regrasRecuperacao(c, b);
    if (invalido) return erro(invalido);
    for (const t of recuperacaoLib.TIPOS) {
      if (b.msg && typeof b.msg[t] === 'string') c.msg[t] = b.msg[t].trim().slice(0, 5000) || emailLib.MSG_PADRAO[t];
      if (b.assunto && typeof b.assunto[t] === 'string') c.assunto[t] = b.assunto[t].replace(/[\r\n]+/g, ' ').trim().slice(0, 150) || emailLib.ASSUNTO_PADRAO[t];
    }
    if (b.ativo != null) {
      if (b.ativo && !correio.pronto()) return erro('Configure primeiro a conta de envio na aba E-mail.');
      ligarRecuperacao(c, b.ativo);
    }
    await saveConfig({ ...config, recuperacaoEmail: c });
    config.recuperacaoEmail = c;
    return json(res, 200, { ok: true, ...await emailView() });
  }
  if (rota === '/campanha/previa') {
    const c = correio.validar({ publico: 'todos', ...b });
    return c.erro ? erro(c.erro) : json(res, 200, correio.previa(c));
  }
  let mm;
  if ((mm = rota.match(/^\/campanhas\/([0-9a-f]{16})\/(pausar|continuar|cancelar)$/))) {
    if (!await correio.mudarStatus(mm[1], mm[2])) return erro('Essa campanha não pode mudar para esse estado.', 409);
    return json(res, 200, { ok: true, ...await emailView() });
  }

  // Daqui para baixo, tudo envia e-mail.
  if (!correio.pronto()) return erro('Preencha o servidor, o usuário, a senha e o e-mail de quem envia.');
  if (rota === '/testar') return json(res, 200, await correio.testar());
  if (rota === '/recuperacao/enviar-teste' || rota === '/campanha/enviar-teste') {
    if (!emailLib.limpo(b.para)) return erro('Informe um e-mail válido para receber o teste.');
    if (rota.startsWith('/recuperacao')) return json(res, 200, await correio.testeRecup(b.para, oferta()));
    const c = correio.validar({ publico: 'todos', ...b });
    return c.erro ? erro(c.erro) : json(res, 200, await correio.testeCampanha(c, b.para));
  }
  if (rota === '/campanhas') {
    const c = correio.validar(b);
    if (c.erro) return erro(c.erro);
    const total = correio.contagem()[c.publico];
    if (!total) return erro('Ninguém nesse público tem e-mail para receber.');
    // O painel confirma o número de pessoas; se mudou nesse meio-tempo, confirma de novo.
    if (b.total !== total) return json(res, 409, { erro: `Agora são ${total} pessoa(s) nesse público. Confira e envie de novo.`, total });
    if (correio.relatorio().campanhas.some(x => x.status === 'enviando' && x.assunto === c.assunto)) return erro('Já existe uma campanha com esse assunto sendo enviada.', 409);
    await correio.criarCampanha(c);
    return json(res, 200, { ok: true, ...await emailView() });
  }
  return erro('Rota do painel não encontrada', 404);
}

/* Filtros vindos da URL: período (de/ate em AAAA-MM-DD), utm_source e utm_medium. */
function filtrosDe(url) {
  const d = v => (/^\d{4}-\d{2}-\d{2}$/.test(v || '') ? v : '');
  const q = url.searchParams;
  return { de: d(q.get('de')), ate: d(q.get('ate')), source: String(q.get('source') || '').slice(0, 60), medium: String(q.get('medium') || '').slice(0, 60) };
}

async function adminParceiros(req, res, p, m, url) {
  let mm;
  if (m === 'GET' && p === '/admin-secret/api/parceiros') {
    return json(res, 200, { parceiros: parc.listar(), relatorio: parc.relatorioAdmin(filtrosDe(url)), manuais: parc.manuaisAdmin(), repasses: parc.repassesAdmin(), produtos: parceirosLib.PRODUTOS, hoje: parceirosLib.dia() });
  }
  if (m === 'POST' && p === '/admin-secret/api/parceiros') return json(res, 200, { parceiro: await parc.criarParceiro(await readJSON(req)) });
  if ((mm = p.match(/^\/admin-secret\/api\/parceiros\/([\w-]+)$/))) {
    if (m === 'POST') return json(res, 200, { parceiro: await parc.editarParceiro(mm[1], await readJSON(req)) });
    if (m === 'DELETE') { await parc.apagarParceiro(mm[1]); return json(res, 200, { ok: true }); }
  }
  if (m === 'POST' && p === '/admin-secret/api/conversoes') return json(res, 200, { conversao: await parc.addManual(await readJSON(req)) });
  if (m === 'DELETE' && (mm = p.match(/^\/admin-secret\/api\/conversoes\/([\w-]+)$/))) { await parc.removerManual(mm[1]); return json(res, 200, { ok: true }); }
  if (m === 'POST' && p === '/admin-secret/api/repasses') return json(res, 200, { repasse: await parc.addRepasse(await readJSON(req)) });
  if (m === 'DELETE' && (mm = p.match(/^\/admin-secret\/api\/repasses\/([\w-]+)$/))) { await parc.removerRepasse(mm[1]); return json(res, 200, { ok: true }); }
  return json(res, 404, { erro: 'Rota do painel não encontrada' });
}

/* ------------------------------------------------------------ parceiro --
   Painel do parceiro em /parceiro: login próprio (usuário e senha criados no
   superadmin) e só as conversões dos utm_source dele, sem dados de clientes. */
const PARC_COOKIE = 'vc_parc';
async function handleParceiro(req, res, p, m, url) {
  const noindex = { 'X-Robots-Tag': 'noindex, nofollow', 'Cache-Control': 'no-store' };
  const seguro = req.headers['x-forwarded-proto'] === 'https' ? '; Secure' : '';
  if (m === 'POST' && p === '/parceiro/entrar') {
    const ip = clientIp(req);
    const f = loginFails.get(`p:${ip}`) || { n: 0, ate: 0 };
    if (f.ate > Date.now()) return redirect(res, '/parceiro?erro=bloqueado');
    const form = new URLSearchParams(await readBody(req, 4096));
    const token = parc.entrar(form.get('usuario'), form.get('senha') || '');
    if (token) {
      loginFails.delete(`p:${ip}`);
      return send(res, 303, '', { Location: '/parceiro', 'Set-Cookie': `${PARC_COOKIE}=${token}; HttpOnly; SameSite=Strict; Path=/parceiro; Max-Age=${7 * 86400}${seguro}` });
    }
    f.n += 1; if (f.n >= 5) { f.ate = Date.now() + 10 * 60e3; f.n = 0; }
    loginFails.set(`p:${ip}`, f);
    await new Promise(r => setTimeout(r, 600));
    return redirect(res, '/parceiro?erro=senha');
  }
  if (m === 'POST' && p === '/parceiro/sair') return send(res, 303, '', { Location: '/parceiro', 'Set-Cookie': `${PARC_COOKIE}=; Path=/parceiro; Max-Age=0` });

  const parceiro = parc.daSessao(cookies(req)[PARC_COOKIE]);
  if (!parceiro) {
    if (m === 'GET' && p === '/parceiro') return send(res, 200, await fsp.readFile(path.join(VIEWS, 'parceiro-login.html')), { 'Content-Type': 'text/html; charset=utf-8', ...noindex });
    return json(res, 401, { erro: 'Entre de novo.' });
  }
  if (m === 'GET' && p === '/parceiro') return send(res, 200, await fsp.readFile(path.join(VIEWS, 'parceiro.html')), { 'Content-Type': 'text/html; charset=utf-8', ...noindex });
  if (m === 'GET' && p === '/parceiro/parceiro.js') return send(res, 200, await fsp.readFile(path.join(VIEWS, 'parceiro.js')), { 'Content-Type': 'text/javascript; charset=utf-8', ...noindex });
  if (m === 'GET' && p === '/parceiro/api/relatorio') {
    const rel = parc.relatorioParceiro(parceiro, filtrosDe(url));
    // Endereço dos links: o do painel; se for o local padrão, o domínio por onde o parceiro entrou.
    const site = config.siteUrl && !/\/\/(localhost|127\.0\.0\.1)/.test(config.siteUrl) ? config.siteUrl : `${req.headers['x-forwarded-proto'] === 'https' ? 'https' : 'http'}://${req.headers.host}`;
    return json(res, 200, { ...rel, site: site.replace(/\/$/, '') });
  }
  return notFound(res);
}

// Guarda a contagem de visitas antes de o contêiner parar.
for (const sinal of ['SIGTERM', 'SIGINT']) process.on(sinal, () => { parc.salvarVisitasAgora(); process.exit(0); });

http.createServer((req, res) => {
  handle(req, res).catch(err => {
    const status = err.status || 500;
    if (status === 500) console.error(err);
    if (!res.headersSent) json(res, status, { erro: status === 500 ? 'Erro interno. Tente de novo.' : err.message });
  });
}).listen(PORT, () => {
  console.log(`Vaga Certa rodando em http://localhost:${PORT}`);
  if (!process.env.ADMIN_PASSWORD) console.log('Aviso: defina ADMIN_PASSWORD no .env para usar /admin-secret');
});
