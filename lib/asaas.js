'use strict';
/* Cliente mínimo da API v3 do Asaas para cobrança via Pix.
   Docs: https://docs.asaas.com  ·  Cabeçalho de autenticação: access_token (sem "Bearer"). */

const HOSTS = { sandbox: 'https://api-sandbox.asaas.com', producao: 'https://api.asaas.com' };
const PAID = new Set(['RECEIVED', 'CONFIRMED', 'RECEIVED_IN_CASH']);
const LOST = new Set(['REFUNDED', 'REFUND_REQUESTED', 'REFUND_IN_PROGRESS', 'CHARGEBACK_REQUESTED', 'CHARGEBACK_DISPUTE', 'AWAITING_CHARGEBACK_REVERSAL']);

function host(cfg) {
  // ASAAS_BASE_URL serve só para testes locais contra um servidor simulado.
  return (process.env.ASAAS_BASE_URL || HOSTS[cfg.env] || HOSTS.sandbox).replace(/\/+$/, '');
}

async function call(cfg, method, path, body) {
  if (!cfg.apiKey) throw new Error('Chave do Asaas não configurada.');
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 20000);
  try {
    const res = await fetch(host(cfg) + path, {
      method,
      signal: ctrl.signal,
      headers: {
        'access_token': cfg.apiKey,
        'Content-Type': 'application/json',
        'User-Agent': 'VagaCerta/1.0'
      },
      body: body ? JSON.stringify(body) : undefined
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      const e = (data.errors && data.errors[0]) || {};
      const err = new Error(`Asaas ${res.status}: ${e.description || e.code || 'erro desconhecido'}`);
      err.status = res.status; err.code = e.code;
      throw err;
    }
    return data;
  } catch (err) {
    if (err.name === 'AbortError') throw new Error('Asaas não respondeu a tempo.');
    throw err;
  } finally {
    clearTimeout(timer);
  }
}

/* Reaproveita o cliente pelo CPF (o Asaas aceita duplicados, então procuramos antes). */
async function ensureCustomer(cfg, { nome, cpf, email, telefone, ref }) {
  const found = await call(cfg, 'GET', `/v3/customers?cpfCnpj=${encodeURIComponent(cpf)}&limit=1`);
  if (found && Array.isArray(found.data) && found.data[0]) return found.data[0].id;
  const body = { name: nome, cpfCnpj: cpf, externalReference: ref, notificationDisabled: true };
  if (email) body.email = email;
  if (telefone) body.mobilePhone = telefone;
  const c = await call(cfg, 'POST', '/v3/customers', body);
  return c.id;
}

function today(offsetDays = 0) {
  // Data no fuso de Brasília, formato YYYY-MM-DD.
  const d = new Date(Date.now() + offsetDays * 864e5);
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);
}

async function createPixCharge(cfg, { customer, valor, descricao, ref }) {
  const p = await call(cfg, 'POST', '/v3/payments', {
    customer, billingType: 'PIX', value: valor, dueDate: today(1), description: descricao, externalReference: ref
  });
  const qr = await call(cfg, 'GET', `/v3/payments/${encodeURIComponent(p.id)}/pixQrCode`);
  return {
    id: p.id, status: p.status, valor: p.value, invoiceUrl: p.invoiceUrl || '',
    qr: qr.encodedImage || '', copiaECola: qr.payload || '', expira: qr.expirationDate || ''
  };
}

async function getPayment(cfg, id) {
  return call(cfg, 'GET', `/v3/payments/${encodeURIComponent(id)}`);
}

async function testConnection(cfg) {
  const t = Date.now();
  await call(cfg, 'GET', '/v3/customers?limit=1');
  const ms = Date.now() - t;
  // Sem chave Pix ativa o Asaas recusa cobranças Pix; avisa já no teste.
  let chavesPix = null;
  try {
    const k = await call(cfg, 'GET', '/v3/pix/addressKeys?status=ACTIVE&limit=10');
    chavesPix = Array.isArray(k.data) ? k.data.length : null;
  } catch (_) { /* endpoint indisponível para a chave: não bloqueia o teste */ }
  return { ok: true, ms, ambiente: cfg.env, chavesPix };
}

/* CPF com dígitos verificadores válidos. */
function validCpf(raw) {
  const c = String(raw || '').replace(/\D/g, '');
  if (c.length !== 11 || /^(\d)\1{10}$/.test(c)) return false;
  const dv = n => {
    let s = 0;
    for (let i = 0; i < n; i++) s += +c[i] * (n + 1 - i);
    const r = (s * 10) % 11;
    return r === 10 ? 0 : r;
  };
  return dv(9) === +c[9] && dv(10) === +c[10];
}

module.exports = { ensureCustomer, createPixCharge, getPayment, testConnection, validCpf, PAID, LOST };
