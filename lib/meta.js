'use strict';
/* Meta: API de Conversões (a parte do Pixel fica em public/js/consent.js).
   - Configuração só por variável de ambiente: META_PIXEL_ID, META_CAPI_ACCESS_TOKEN e, para a aba
     "Testar eventos" da Meta, META_TEST_EVENT_CODE. O token nunca sai do servidor.
   - Só para quem aceitou os cookies de anúncios: o navegador grava vc_mkt=1 (aceitou) ou 0 (recusou).
   - Pixel e API mandam o mesmo event_id, e a Meta conta uma vez. Nos eventos do pedido ele vem de um
     hash do código: o código em si abre o currículo e nunca vai para a Meta.
   - E-mail e telefone vão com SHA-256. Nada do currículo, das respostas ou da vaga é enviado.
   - Pedido de menor de 18 anos não gera evento.
   - Compra: sai quando o gateway confirma o Pix, mesmo com a página fechada. Por isso r.mkt guarda
     IP, navegador e _fbp/_fbc desde o checkout, e é apagado depois do envio. */
const crypto = require('node:crypto');
const net = require('node:net');

const VERSAO = 'v25.0';
const DO_NAVEGADOR = new Set(['PageView', 'ViewContent', 'Lead', 'InitiateCheckout']);
const PAGINAS = new Set(['/', '/quiz', '/enviar', '/privacidade', '/reembolso', '/resultado']);
const sha = s => crypto.createHash('sha256').update(s).digest('hex');
const email = v => { const s = String(v || '').trim().toLowerCase(); return s.includes('@') ? sha(s) : ''; };
function telefone(v) {
  let d = String(v || '').replace(/\D/g, '').replace(/^0+/, '');
  if (d.length === 10 || d.length === 11) d = '55' + d;
  return d.length >= 12 && d.length <= 15 ? sha(d) : '';
}
const codigo = id => sha('vaga-certa:' + id).slice(0, 24);
const menor = r => { const i = parseInt(r?.pessoal?.idade, 10); return i > 0 && i < 18; };
const fb = v => (/^fb\.\d\.\d{10,16}\.[\w.-]{1,500}$/.test(v || '') ? v : undefined);

function criar({ cookies, clientIp, siteUrl, robo, env = process.env, esperas = [5e3, 60e3, 10 * 60e3] }) {
  const pixel = /^\d{5,20}$/.test((env.META_PIXEL_ID || '').trim()) ? env.META_PIXEL_ID.trim() : '';
  const token = pixel ? (env.META_CAPI_ACCESS_TOKEN || '').trim() : '';
  const teste = (env.META_TEST_EVENT_CODE || '').trim();
  const base = (env.META_BASE_URL || 'https://graph.facebook.com').replace(/\/+$/, ''); // só os testes mudam
  const st = { enviados: 0, falhas: 0, ultimo: '', erro: '' };

  const pessoa = req => {
    const c = cookies(req), ip = clientIp(req);
    return { ip: net.isIP(ip) ? ip : undefined, ua: String(req.headers['user-agent'] || '').slice(0, 400), fbp: fb(c._fbp), fbc: fb(c._fbc) };
  };

  // As novas tentativas ficam só na memória: um reinício no meio delas perde o evento da API.
  async function mandar(ev, vez = 0) {
    try {
      const res = await fetch(`${base}/${VERSAO}/${pixel}/events`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, signal: AbortSignal.timeout(10e3),
        body: JSON.stringify({ data: [ev], access_token: token, ...(teste ? { test_event_code: teste } : {}) })
      });
      if (res.ok) { st.enviados++; st.ultimo = new Date().toISOString(); st.erro = ''; return; }
      const j = await res.json().catch(() => null);
      const e = new Error(String(j?.error?.error_user_msg || j?.error?.message || `HTTP ${res.status}`).replaceAll(token, '***').slice(0, 300));
      e.definitivo = res.status < 500 && res.status !== 429;
      throw e;
    } catch (e) {
      st.erro = e.message;
      if (!e.definitivo && vez < esperas.length) { const t = setTimeout(mandar, esperas[vez], ev, vez + 1); t.unref && t.unref(); return; }
      st.falhas++; console.error('[meta]', ev.event_name, e.message);
    }
  }
  function evento(nome, id, pagina, p, r, dados) {
    if (!token) return;
    const em = r && email(r.pessoal?.email), ph = r && telefone(r.pessoal?.whatsapp);
    mandar({
      event_name: nome, event_id: id, event_time: Math.floor(Date.now() / 1000), action_source: 'website', event_source_url: siteUrl() + pagina,
      user_data: { client_ip_address: p.ip, client_user_agent: p.ua, fbp: p.fbp, fbc: p.fbc, em: em ? [em] : undefined, ph: ph ? [ph] : undefined },
      custom_data: dados
    });
  }
  const valor = (v, item) => ({ currency: 'BRL', value: Number(v) || 0, content_type: 'product', content_ids: [item] });

  /* Evento que o navegador acabou de mandar pelo Pixel (POST /api/meta). O preço vem do servidor. */
  async function doNavegador(req, b, { readResult, preco }) {
    if (!token || !b || !DO_NAVEGADOR.has(b.ev) || !PAGINAS.has(b.pg) || cookies(req).vc_mkt !== '1' || robo(req)) return false;
    let id = /^[\w.-]{8,80}$/.test(b.id || '') ? b.id : '', r = null;
    if (b.ped) {
      r = await readResult(b.ped);
      if (!r || menor(r)) return false;
    }
    if (b.ev === 'Lead') {
      if (!r || Date.now() - Date.parse(r.criadoEm) > 864e5) return false;
      id = 'lead.' + codigo(r.id);
    }
    if (!id) return false;
    evento(b.ev, id, b.pg, pessoa(req), r, ['ViewContent', 'InitiateCheckout'].includes(b.ev) ? valor(preco(), 'curriculo') : undefined);
    return true;
  }

  /* No checkout e na consulta do Pix: guarda (ou apaga, se a pessoa recusou) o que a compra vai precisar. */
  function anotar(r, req) {
    if (!token) return;
    const c = cookies(req).vc_mkt, { compra, extra } = r.mkt || {};
    if (c === '1' && !menor(r) && !robo(req)) r.mkt = { ...pessoa(req), compra, extra };
    else if (c === '0' || menor(r)) r.mkt = compra || extra ? { compra, extra } : undefined;
  }

  /* Antes de gravar o pedido, depois das métricas: r.met.v e r.met.uv marcam venda real, conferida no gateway. */
  function pedido(r) {
    if (!token || !r.mkt || !r.mkt.ua) return;
    const p = r.mkt, feitos = { compra: p.compra, extra: p.extra };
    let mandou = false;
    for (const [marca, nome, v, item] of [['v', 'compra', r, 'curriculo'], ['uv', 'extra', r.upsell, 'extra']]) {
      // Só venda de agora: quem comprou antes desta integração (ou antes de aceitar) não vira compra nova.
      if (!v?.pago || !r.met?.[marca] || feitos[nome] || Date.now() - Date.parse(v.pagoEm) > 5 * 60e3) continue;
      evento('Purchase', `${nome}.${codigo(r.id)}`, '/resultado', p, r, valor(v.pagamento?.valor, item));
      feitos[nome] = 1; mandou = true;
    }
    if (mandou) r.mkt = feitos;
  }

  /* O que a página do resultado precisa para o Pixel usar o mesmo event_id. */
  function view(r) {
    if (!pixel || menor(r)) return undefined;
    return {
      h: codigo(r.id),
      compra: r.pago && r.met?.v ? Number(r.pagamento?.valor) || 0 : undefined,
      extra: r.upsell?.pago && r.met?.uv ? Number(r.upsell.pagamento?.valor) || 0 : undefined
    };
  }

  const status = () => ({ pixel, api: !!token, teste: !!teste, ...st });
  return { pixel, doNavegador, anotar, pedido, view, status };
}

module.exports = { criar, codigo, email, telefone };
