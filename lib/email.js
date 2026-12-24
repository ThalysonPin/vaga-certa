'use strict';
/* E-mail: envio por SMTP (qualquer provedor), recuperação de quem não pagou e campanhas de marketing.

   - Todo e-mail sai com link de descadastro (rodapé e cabeçalho List-Unsubscribe). Quem sai não recebe
     mais nada, nem recuperação nem campanha.
   - DATA_DIR/email.json guarda só códigos: o descadastro é um HMAC do endereço (dá para saber que a
     pessoa saiu mesmo depois de apagar os dados dela) e a campanha guarda os ids dos pedidos. O endereço
     é lido do pedido na hora do envio, então quem pediu exclusão some das campanhas sozinho.
   - Um e-mail por vez, no ritmo por minuto e no limite de 24 h configurados. Falha de conexão, senha ou
     remetente pausa a campanha em vez de queimar a lista. */
const fs = require('node:fs');
const fsp = require('node:fs/promises');
const path = require('node:path');
const crypto = require('node:crypto');
const nodemailer = require('nodemailer');
const recuperacaoLib = require('./recuperacao');

const { MIN, EXEMPLO, primeiroNome, preencher } = recuperacaoLib;
const DIA = 864e5;
const PUBLICOS = ['todos', 'compraram', 'nao-compraram'];
const MAX_REJEICOES = 5; // endereços recusados em seguida: pausa, porque o problema costuma ser o remetente

const PADRAO = { host: '', port: 587, usuario: '', senha: '', deNome: 'Vaga Certa', deEmail: '', responder: '', porMinuto: 10, porDia: 300 };
/* {botao} sozinho numa linha marca o lugar do botão; sem ele, o botão fica no fim. *Asteriscos* viram negrito.
   {promo} e {prazo} vêm da oferta do painel e somem sozinhos quando ela acaba (lib/recuperacao.js). */
const MSG_PADRAO = {
  resultado: `Oi, {nome}!

Seu currículo novo ficou pronto e {nota}. Ele foi escrito para {vagas}, mas ainda está parado na sua página.

Enquanto isso, as vagas abrem e fecham, e outras pessoas se candidatam primeiro.

{promo}

*Você recebe agora:*
• Currículo simples em PDF, para sites de emprego
• Currículo personalizado em PDF, para WhatsApp e e-mail
• Carta de apresentação pronta
• Bônus: análise do seu LinkedIn pelo WhatsApp

São {preco}, uma vez só, no Pix. Sem assinatura e com acesso vitalício.

{botao}

*Garantia de 100% do seu dinheiro de volta.* Se você se candidatar com os nossos currículos e não passar em nenhuma oportunidade, devolvemos todo o valor. Veja as condições: {garantia}

Ficou alguma dúvida? Responda este e-mail que a gente te ajuda.`,
  pix: `Oi, {nome}!

Seu currículo está pronto e o seu Pix de {preco} já foi gerado. *Só falta pagar para começar a se candidatar.*

{promo}

1. Toque no botão abaixo e copie o código Pix.
2. No aplicativo do seu banco, escolha Pix copia e cola.
3. Cole o código, confira o valor e o recebedor, e pague.

{botao}

Assim que o pagamento for confirmado, os 2 currículos em PDF e a carta de apresentação ficam liberados nessa mesma página. Se o código tiver vencido, é só gerar outro ali.

*Garantia de 100% do seu dinheiro de volta.* Se você se candidatar com os nossos currículos e não passar em nenhuma oportunidade, devolvemos todo o valor. Veja as condições: {garantia}

Já pagou? Abra a página para baixar seus arquivos. Teve algum problema com o Pix? Responda este e-mail que a gente te ajuda.`,
  lembrete: `Oi, {nome}!

Seu currículo para {vagas} está pronto, mas você ainda não baixou. E a próxima oportunidade pode aparecer hoje.

Quem está com o PDF no celular se candidata na hora. Quem precisa montar o currículo primeiro pode chegar tarde.

{promo}

São {preco}, uma vez só, no Pix. Você baixa os 2 currículos e a carta de apresentação, sem assinatura e com acesso vitalício.

{botao}

*Garantia de 100% do seu dinheiro de volta.* Se você se candidatar com os nossos currículos e não passar em nenhuma oportunidade, devolvemos todo o valor. Veja as condições: {garantia}

Este é o último lembrete sobre este currículo. Ficou alguma dúvida? Responda este e-mail.`
};
const ASSUNTO_PADRAO = { resultado: '{nome}, seu currículo ficou pronto{prazo}', pix: '{nome}, falta só o Pix do seu currículo{prazo}', lembrete: '{nome}, seu currículo ainda está parado{prazo}' };
/* Textos padrão de antes de 22/12/2026. O painel salva os textos junto com o resto da configuração, então
   quem estava com um deles passa para o novo quando o servidor sobe. Texto escrito no painel não muda. */
const ANTIGOS = {
  msg: {
    resultado: ['PDFs', 'seus currículos'].map(x => `Oi, {nome}!\n\nSeu currículo novo ficou pronto e {nota}.\n\nPara baixar os ${x} e a carta de apresentação, abra o seu resultado e pague com Pix: {preco}, uma vez só.\n\nFicou alguma dúvida? É só responder este e-mail.`),
    pix: ['Oi, {nome}!\n\nVocê gerou o Pix de {preco} para liberar seu currículo, mas o pagamento ainda não apareceu por aqui.\n\nO código Pix continua na sua página: é só copiar e colar no app do banco, em Pix copia e cola. Assim que o pagamento cair, os PDFs são liberados.\n\nFicou alguma dúvida? É só responder este e-mail.'],
    lembrete: ['Oi, {nome}!\n\nSeu currículo continua guardado na Vaga Certa, pronto para as vagas que você escolheu.\n\nPara baixar, é um Pix único de {preco}.']
  },
  assunto: { resultado: ['{nome}, seu currículo novo está pronto'], pix: [], lembrete: ['{nome}, seu currículo continua guardado'] }
};
function textosAtuais(c = {}) {
  const novo = (campo, padrao) => Object.fromEntries(Object.keys(padrao).map(t => {
    const v = c[campo] && c[campo][t];
    return [t, !v || ANTIGOS[campo][t].includes(String(v).replace(/\r\n/g, '\n').trim()) ? padrao[t] : v];
  }));
  return { ...RECUP_PADRAO, ...c, msg: novo('msg', MSG_PADRAO), assunto: novo('assunto', ASSUNTO_PADRAO) };
}
/* Entrega: o link do currículo, assim que o pagamento é confirmado. */
const ENTREGA = {
  assunto: '{nome}, seu currículo está liberado',
  botao: 'Baixar meu currículo',
  texto: `Oi, {nome}!

Pagamento confirmado: seu currículo está liberado. Toque no botão para baixar os 2 currículos em PDF e a carta de apresentação.

{botao}

*Guarde este e-mail.* O acesso é vitalício, e o botão abre a sua página sempre que você precisar.

Se o download não começar dentro do Instagram ou do Facebook, abra este endereço no Chrome ou no Safari: {link}

Precisa de ajuda? Responda este e-mail.`
};
// Minutos até a próxima tentativa quando o servidor de e-mail falha; depois da última, desiste.
const ESPERA_ENTREGA = [1, 5, 30, 120];
// Recuperação por e-mail: mesmas opções da do WhatsApp (lib/recuperacao.js), sem os dados da Evolution.
const RECUP_PADRAO = { ativo: false, somentePix: true, minutos: 60, lembrete: false, horas: 24, horaIni: 8, horaFim: 21, desde: '', msg: { ...MSG_PADRAO }, assunto: { ...ASSUNTO_PADRAO } };

const EMAIL_RE = /^[^\s@<>()",;:\\[\]]+@[^\s@<>()",;:\\[\]]+\.[a-z0-9-]{2,}$/i;
const limpo = s => { const e = String(s || '').trim().toLowerCase(); return e.length <= 120 && EMAIL_RE.test(e) ? e : ''; };
const linha = (s, max = 200) => String(s || '').replace(/[\r\n\t]+/g, ' ').trim().slice(0, max);
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

/* ------------------------------------------------------------ modelo -- */
/* Tabelas e estilo em linha: é o que Gmail, Outlook e os apps de celular mostram igual. */
const NEGRITO = /\*([^*\n]+)\*/g;
function montar({ assunto, texto, botao, sair, site }) {
  const link = u => `<a href="${esc(u)}" style="color:#1F4FD8">${esc(u)}</a>`;
  const comLinks = t => t.split(/(https?:\/\/[^\s<>"]+[^\s<>".,;:!?)])/).map((x, i) => (i % 2 ? link(x) : esc(x).replace(NEGRITO, '<b>$1</b>'))).join('');
  const bt = botao && botao.texto && botao.url
    ? `<p style="margin:24px 0"><a href="${esc(botao.url)}" style="display:inline-block;background:#1F4FD8;color:#ffffff;text-decoration:none;font-weight:600;padding:14px 26px;border-radius:999px">${esc(botao.texto)}</a></p>` : '';
  // O botão entra onde o texto diz {botao}; sem a marca, no fim.
  const partes = String(texto).trim().split(/\n{2,}/), marca = p => p.trim() === '{botao}';
  if (!partes.some(marca)) partes.push('{botao}');
  const corpo = partes.map(p => (marca(p) ? bt : `<p style="margin:0 0 16px">${p.split('\n').map(comLinks).join('<br>')}</p>`)).join('');
  // Trecho que aparece ao lado do assunto na caixa de entrada: o primeiro parágrafo depois do "Oi".
  const resumo = linha(partes.find(p => !marca(p) && p.trim().length > 25) || '', 140).replace(NEGRITO, '$1');
  const html = `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>${esc(assunto)}</title></head>
<body style="margin:0;padding:0;background:#F4F7FC">
<div style="display:none;max-height:0;overflow:hidden;font-size:1px;line-height:1px;color:#F4F7FC">${esc(resumo)}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#F4F7FC"><tr><td align="center" style="padding:28px 14px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;font-family:Arial,Helvetica,sans-serif;color:#0B1B34;font-size:16px;line-height:1.55">
<tr><td style="padding:0 6px 18px;font-size:20px;font-weight:bold"><a href="${esc(site)}" style="color:#0B1B34;text-decoration:none">Vaga <span style="color:#1F4FD8">Certa</span></a></td></tr>
<tr><td style="background:#ffffff;border:1px solid #E1E8F3;border-radius:16px;padding:28px 26px">${corpo}</td></tr>
<tr><td style="padding:18px 6px 0;font-size:13px;line-height:1.5;color:#5B6577">Você recebeu este e-mail porque fez seu currículo na Vaga Certa.<br><a href="${esc(sair)}" style="color:#5B6577">Não quero mais receber e-mails</a> · <a href="${esc(site)}/privacidade" style="color:#5B6577">Privacidade</a></td></tr>
</table></td></tr></table></body></html>`;
  const text = `${partes.map(p => (marca(p) ? (bt ? `${botao.texto}: ${botao.url}` : '') : p.replace(NEGRITO, '$1'))).filter(Boolean).join('\n\n')}\n\n--\nVocê recebeu este e-mail porque fez seu currículo na Vaga Certa.\nPara não receber mais: ${sair}\n`;
  return { html, text };
}

/* -------------------------------------------------------------- SMTP -- */
const local = h => /^(localhost|127\.0\.0\.1)$/.test(h);
function transporte(c) {
  const port = Number(c.port) || 587;
  return nodemailer.createTransport({
    host: c.host, port, secure: port === 465, requireTLS: port !== 465 && !local(c.host),
    auth: c.usuario ? { user: c.usuario, pass: c.senha } : undefined,
    connectionTimeout: 15e3, greetingTimeout: 15e3, socketTimeout: 30e3, disableFileAccess: true, disableUrlAccess: true
  });
}
/* Separa o que é culpa do endereço (não insiste) do que é do servidor ou do remetente (pausa e tenta depois). */
function explicar(e, c) {
  const cod = Number(e.responseCode) || 0, resposta = linha(e.response || e.message, 220);
  if (e.code === 'EAUTH') return { temporario: true, erro: `O servidor recusou o usuário ou a senha (${resposta}).` };
  if (e.code === 'EENVELOPE' && Array.isArray(e.rejected) && e.rejected.length) {
    return cod >= 400 && cod < 500 ? { depois: true, erro: `O servidor pediu para tentar mais tarde (${resposta}).` } : { erro: `Endereço recusado (${resposta}).` };
  }
  if (cod) return { temporario: true, erro: `O servidor recusou o envio (${resposta}).` };
  return { temporario: true, erro: `Não foi possível falar com ${c.host}:${c.port} (${resposta}).` };
}

/* ------------------------------------------------------------- motor -- */
function criar({ DATA, RESULTS, config, readResult, siteUrl }) {
  const ARQ = path.join(DATA, 'email.json');
  let st = {};
  try { st = JSON.parse(fs.readFileSync(ARQ, 'utf8')); }
  catch (e) { if (e.code !== 'ENOENT') { console.error('[email] email.json ilegível, guardado como email.json.corrompido'); try { fs.renameSync(ARQ, ARQ + '.corrompido'); } catch (_) { /* segue */ } } }
  st = { segredo: '', saidas: {}, envios: [], campanhas: [], entregas: [], ...st };
  if (!st.segredo) st.segredo = crypto.randomBytes(32).toString('hex');
  // O servidor parou no meio de um envio: não dá para saber se chegou, então não repete.
  for (const c of st.campanhas) for (const d of c.dest) if (d.s === 'indo') { d.s = 'falha'; d.erro = 'O servidor reiniciou durante o envio.'; }

  // Gravação atômica e em fila: descadastro e campanha podem gravar ao mesmo tempo.
  let fila = Promise.resolve();
  const salvar = () => {
    const p = fila.then(async () => { await fsp.writeFile(ARQ + '.tmp', JSON.stringify(st), { mode: 0o600 }); await fsp.rename(ARQ + '.tmp', ARQ); });
    fila = p.catch(e => console.error('[email] não gravou email.json:', e.message));
    return p;
  };
  fs.writeFileSync(ARQ, JSON.stringify(st), { mode: 0o600 });

  /* Descadastro: código do endereço + assinatura, sem o e-mail no link. */
  const hmac = s => crypto.createHmac('sha256', st.segredo).update(s).digest('hex');
  const codigo = email => hmac('email:' + limpo(email)).slice(0, 40);
  const assinatura = cod => hmac('sair:' + cod).slice(0, 24);
  const linkSair = email => { const c = codigo(email); return `${siteUrl()}/sair-email?t=${c}${assinatura(c)}`; };
  const saiu = email => !!st.saidas[codigo(email)];
  function lerToken(t) {
    const m = /^([0-9a-f]{40})([0-9a-f]{24})$/.exec(String(t || ''));
    return m && crypto.timingSafeEqual(Buffer.from(m[2]), Buffer.from(assinatura(m[1]))) ? m[1] : null;
  }
  async function marcarSaida(cod) { if (!st.saidas[cod]) { st.saidas[cod] = new Date().toISOString(); await salvar(); } }
  async function sair(token) { const cod = lerToken(token); if (!cod) return false; await marcarSaida(cod); return true; }
  const parar = email => (limpo(email) ? marcarSaida(codigo(email)) : Promise.resolve());

  /* Contatos: quem informou e-mail. Uma pessoa com vários pedidos conta uma vez (o mais recente). */
  const indice = new Map(); // id -> { email, pago, em }
  function acompanhar(r) {
    if (!r || !r.id) return;
    const email = r.apagado ? '' : limpo(r.pessoal && r.pessoal.email);
    if (email) indice.set(r.id, { email, pago: !!r.pago, em: String(r.criadoEm || '') }); else indice.delete(r.id);
  }
  try {
    for (const f of fs.readdirSync(RESULTS)) {
      if (!f.endsWith('.json')) continue;
      try { acompanhar(JSON.parse(fs.readFileSync(path.join(RESULTS, f), 'utf8'))); } catch (_) { /* ignora */ }
    }
  } catch (_) { /* sem pedidos */ }
  const comprou = email => { for (const x of indice.values()) if (x.pago && x.email === email) return true; return false; };
  function contatos(publico) {
    const por = new Map();
    for (const [id, x] of indice) {
      const a = por.get(x.email);
      if (!a) por.set(x.email, { id, em: x.em, pago: x.pago });
      else { a.pago = a.pago || x.pago; if (x.em > a.em) { a.id = id; a.em = x.em; } }
    }
    const lista = [];
    for (const [email, a] of por) {
      if (saiu(email) || (publico === 'compraram' && !a.pago) || (publico === 'nao-compraram' && a.pago)) continue;
      lista.push(a.id);
    }
    return lista;
  }
  const contagem = () => Object.fromEntries(PUBLICOS.map(p => [p, contatos(p).length]));

  /* Envio de um e-mail. O limite de 24 h vale para tudo (recuperação e campanhas). */
  const cfg = () => config.email;
  const pronto = (c = cfg()) => !!(c.host && limpo(c.deEmail) && (!c.usuario || c.senha));
  let ultimoErro = null, ultimoEnvio = 0;
  const enviados24h = () => { const lim = Date.now() - DIA; st.envios = st.envios.filter(t => t > lim); return st.envios.length; };
  const noLimite = () => cfg().porDia > 0 && enviados24h() >= cfg().porDia;
  async function mandar(para, { assunto, texto, botao }) {
    const c = cfg(), sairUrl = linkSair(para), t = transporte(c);
    assunto = linha(assunto);
    try {
      await t.sendMail({
        from: { name: linha(c.deNome, 80) || 'Vaga Certa', address: c.deEmail }, to: { name: '', address: para }, replyTo: c.responder || undefined, subject: assunto,
        ...montar({ assunto, texto, botao, sair: sairUrl, site: siteUrl() }),
        headers: { 'List-Unsubscribe': `<${sairUrl}>`, 'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click' }
      });
      ultimoErro = null; st.envios.push(Date.now());
      return { ok: true };
    } catch (e) {
      const x = explicar(e, c);
      if (x.temporario) ultimoErro = { em: new Date().toISOString(), erro: x.erro };
      return { ok: false, ...x };
    } finally { t.close(); }
  }
  async function testar() {
    const c = cfg(), t = transporte(c);
    try { await t.verify(); ultimoErro = null; return { ok: true }; }
    catch (e) { return { ok: false, erro: explicar(e, c).erro }; }
    finally { t.close(); }
  }

  /* Canal da recuperação (o motor e as regras são de lib/recuperacao.js). */
  const BOTAO = { resultado: 'Liberar meu currículo', pix: 'Copiar meu código Pix', lembrete: 'Liberar meu currículo' };
  function conteudoRecup(c, r, tipo, extra) {
    return { assunto: preencher(c.assunto[tipo] || ASSUNTO_PADRAO[tipo], r, extra), texto: preencher(c.msg[tipo] || MSG_PADRAO[tipo], r, extra), botao: { texto: BOTAO[tipo], url: extra.link } };
  }
  const canal = {
    config: 'recuperacaoEmail', arquivo: 'recuperacao-email.json',
    pronta: () => pronto(),
    autorizado: r => { const e = limpo(r.pessoal && r.pessoal.email); return !!e && !saiu(e); },
    parou: r => { const e = limpo(r.pessoal && r.pessoal.email); return !!e && saiu(e); },
    async enviar(c, r, tipo, extra) {
      if (noLimite()) return { ok: false, temporario: true, erro: 'Limite de e-mails em 24 h atingido.' };
      const res = await mandar(limpo(r.pessoal.email), conteudoRecup(c, r, tipo, extra));
      if (res.ok) await salvar().catch(() => {});
      return res;
    }
  };
  async function testeRecup(para, oferta) {
    // Manda todos os e-mails que estão em uso, iguais aos de verdade, para mostrar se caem no spam.
    const c = config.recuperacaoEmail, tipos = c.somentePix ? ['pix'] : ['resultado', 'pix', ...(c.lembrete ? ['lembrete'] : [])];
    for (const tipo of tipos) {
      const res = await mandar(limpo(para), conteudoRecup(c, EXEMPLO, tipo, { link: `${siteUrl()}/resultado/exemplo`, preco: oferta.por, oferta }));
      if (!res.ok) return res;
    }
    return { ok: true, enviados: tipos.length };
  }

  /* Campanhas */
  function conteudoCampanha(c, r) {
    const link = `${siteUrl()}/resultado/${r.id}`, v = { nome: primeiroNome(r.pessoal && r.pessoal.nome), link };
    const trocar = s => String(s || '').replace(/\{(nome|link)\}/g, (_, k) => v[k]);
    return { assunto: trocar(c.assunto), texto: trocar(c.texto), botao: c.botao ? { texto: c.botao.texto, url: trocar(c.botao.url) } : null };
  }
  /* Confere o formulário da campanha. Devolve { erro } ou os dados limpos. */
  function validar(b) {
    const assunto = linha(b.assunto, 150), texto = String(b.texto || '').replace(/\r\n/g, '\n').trim();
    const bt = b.botao || {}, botao = { texto: linha(bt.texto, 60), url: linha(bt.url, 500) };
    if (!assunto) return { erro: 'Escreva o assunto do e-mail.' };
    if (!texto) return { erro: 'Escreva a mensagem do e-mail.' };
    if (texto.length > 10000) return { erro: 'A mensagem passou de 10.000 caracteres.' };
    if (!!botao.texto !== !!botao.url) return { erro: 'O botão precisa do texto e do link. Para mandar sem botão, deixe os dois vazios.' };
    if (botao.url && botao.url !== '{link}' && !/^https?:\/\/[^\s/]+\.[^\s]+$/.test(botao.url)) return { erro: 'O link do botão precisa começar com https:// ou ser {link} (o resultado de cada pessoa).' };
    if (!PUBLICOS.includes(b.publico)) return { erro: 'Escolha quem vai receber.' };
    return { assunto, texto, botao: botao.url ? botao : null, publico: b.publico };
  }
  const previa = c => { const e = conteudoCampanha(c, EXEMPLO); return { assunto: e.assunto, html: montar({ ...e, sair: `${siteUrl()}/sair-email`, site: siteUrl() }).html }; };
  const testeCampanha = (c, para) => mandar(limpo(para), conteudoCampanha(c, EXEMPLO));
  async function criarCampanha(c) {
    const nova = { id: crypto.randomBytes(8).toString('hex'), criadaEm: new Date().toISOString(), ...c, status: 'enviando', erro: '', dest: contatos(c.publico).map(id => ({ id, s: 'fila' })) };
    st.campanhas.push(nova);
    await salvar();
    return nova;
  }
  const RESUMO = { fila: 'naFila', indo: 'naFila', ok: 'enviados', falha: 'falhas', pulou: 'pulados' };
  function resumo(c) {
    const n = { naFila: 0, enviados: 0, falhas: 0, pulados: 0 };
    for (const d of c.dest) n[RESUMO[d.s]]++;
    const falha = c.dest.find(d => d.s === 'falha');
    return { id: c.id, criadaEm: c.criadaEm, fimEm: c.fimEm || '', assunto: c.assunto, publico: c.publico, status: c.status, erro: c.erro, total: c.dest.length, ...n, exemploFalha: falha ? falha.erro : '' };
  }
  async function mudarStatus(id, acao) {
    const c = st.campanhas.find(x => x.id === id);
    if (!c) return null;
    if (acao === 'pausar' && c.status === 'enviando') c.status = 'pausada';
    else if (acao === 'continuar' && c.status === 'pausada') { c.status = 'enviando'; c.erro = ''; c.seguidas = 0; }
    else if (acao === 'cancelar' && ['enviando', 'pausada'].includes(c.status)) { c.status = 'cancelada'; c.fimEm = new Date().toISOString(); for (const d of c.dest) if (d.s === 'fila') d.s = 'pulou'; }
    else return null;
    await salvar();
    return c;
  }

  /* Entrega do link. A fila fica em email.json (só os códigos), para um reinício não perder o envio.
     Não conta no limite de 24 h daqui: é o que a pessoa comprou. */
  let entregando = false;
  async function entregas() {
    if (entregando || !pronto()) return;
    const item = st.entregas.find(x => x.quando <= Date.now());
    if (!item) return;
    entregando = true;
    try {
      const r = await readResult(item.id), para = r && r.pago && limpo(r.entregaPara || (r.pessoal && r.pessoal.email));
      let res = { ok: true };
      if (para) {
        const link = `${siteUrl()}/resultado/${r.id}`;
        res = await mandar(para, { assunto: preencher(ENTREGA.assunto, r, { link }), texto: preencher(ENTREGA.texto, r, { link }), botao: { texto: ENTREGA.botao, url: link } });
      }
      if (res.ok || !(res.temporario || res.depois) || item.n >= ESPERA_ENTREGA.length) {
        if (!res.ok) console.error('[entrega]', item.id, res.erro);
        st.entregas = st.entregas.filter(x => x !== item);
      } else item.quando = Date.now() + ESPERA_ENTREGA[item.n++] * MIN;
      await salvar();
    } catch (e) { item.quando = Date.now() + MIN; console.error('[entrega]', e.message); } finally { entregando = false; }
  }
  async function entregar(id) {
    if (!pronto()) return;
    st.entregas = st.entregas.filter(x => x.id !== id);
    st.entregas.push({ id, n: 0, quando: 0 });
    await salvar();
    entregas();
  }

  let ocupado = false;
  async function tick() {
    if (ocupado || !pronto()) return;
    const c = st.campanhas.find(x => x.status === 'enviando');
    if (!c || Date.now() - ultimoEnvio < MIN / Math.max(1, cfg().porMinuto) || noLimite()) return;
    ocupado = true;
    try {
      let d;
      while ((d = c.dest.find(x => x.s === 'fila'))) {
        const r = await readResult(d.id), email = limpo(r && r.pessoal && r.pessoal.email);
        // Confere de novo na hora: dados apagados, descadastro ou mudança de público depois de criar a campanha.
        const vale = email && !saiu(email) && !(c.publico === 'nao-compraram' && comprou(email)) && !(c.publico === 'compraram' && !comprou(email));
        if (c.status !== 'enviando') return;
        if (!vale) { d.s = 'pulou'; continue; }
        d.s = 'indo';
        try { await salvar(); } catch (e) { d.s = 'fila'; throw e; } // sem registro, não envia
        ultimoEnvio = Date.now();
        const res = await mandar(email, conteudoCampanha(c, r));
        if (res.ok) { d.s = 'ok'; c.seguidas = 0; }
        else if (res.temporario) { d.s = 'fila'; if (c.status === 'enviando') { c.status = 'pausada'; c.erro = res.erro; } }
        else if (res.depois && (d.n = (d.n || 0) + 1) < 3) { d.s = 'fila'; c.dest.push(c.dest.splice(c.dest.indexOf(d), 1)[0]); }
        else {
          d.s = 'falha'; d.erro = res.erro; c.seguidas = (c.seguidas || 0) + 1;
          if (c.seguidas >= MAX_REJEICOES && c.status === 'enviando') { c.status = 'pausada'; c.erro = `${MAX_REJEICOES} endereços recusados em seguida. ${res.erro}`; }
        }
        // Cancelada durante o envio: quem voltou para a fila não recebe mais.
        if (c.status === 'cancelada' && d.s === 'fila') d.s = 'pulou';
        break; // um por vez
      }
      if (c.status === 'enviando' && !c.dest.some(x => x.s === 'fila')) { c.status = 'concluida'; c.fimEm = new Date().toISOString(); }
      await salvar();
    } catch (e) { console.error('[email]', e.message); } finally { ocupado = false; }
  }
  setInterval(() => { tick(); entregas(); }, Number(process.env.RECUPERACAO_TICK_MS) || 1000).unref();

  const relatorio = () => ({
    contagem: contagem(), saidas: Object.keys(st.saidas).length, enviados24h: enviados24h(), noLimite: noLimite(), ultimoErro,
    campanhas: st.campanhas.slice(-50).reverse().map(resumo)
  });
  return { acompanhar, entregar, canal, pronto, testar, testeRecup, validar, previa, testeCampanha, contagem, criarCampanha, mudarStatus, relatorio, tick, saiu, parar, sair, lerToken, linkSair };
}

module.exports = { criar, montar, limpo, textosAtuais, PADRAO, MSG_PADRAO, ASSUNTO_PADRAO, RECUP_PADRAO, PUBLICOS };
