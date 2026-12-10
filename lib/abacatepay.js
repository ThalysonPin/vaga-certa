'use strict';
/* Cliente mínimo da API v2 da AbacatePay para cobrança via Pix (checkout transparente).
   Docs: https://docs.abacatepay.com  ·  Autenticação: "Authorization: Bearer <chave>".
   O ambiente vem da chave: abc_dev_... é teste (sandbox), abc_prod_... é produção. Mesma URL. */

const BASE = 'https://api.abacatepay.com/v2';
const PAID = new Set(['PAID']);
const LOST = new Set(['REFUNDED', 'UNDER_DISPUTE']);

// ABACATEPAY_BASE_URL serve só para testes locais contra um servidor simulado.
const host = () => (process.env.ABACATEPAY_BASE_URL || BASE).replace(/\/+$/, '');
const ambienteDaChave = k => /^abc_prod_/.test(k || '') ? 'producao' : (/^abc_dev_/.test(k || '') ? 'sandbox' : '');

async function call(cfg, method, path, body) {
  if (!cfg.apiKey) throw new Error('Chave da AbacatePay não configurada.');
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 20000);
  try {
    const res = await fetch(host() + path, {
      method,
      signal: ctrl.signal,
      headers: { Authorization: `Bearer ${cfg.apiKey}`, 'Content-Type': 'application/json', 'User-Agent': 'VagaCerta/1.0' },
      body: body ? JSON.stringify(body) : undefined
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || data.success === false || (data.error && !data.data)) {
      const msg = typeof data.error === 'string' ? data.error : (data.error && data.error.message) || data.message || 'erro desconhecido';
      const err = new Error(`AbacatePay ${res.status}: ${msg}`);
      err.status = res.status;
      throw err;
    }
    return data.data;
  } catch (err) {
    if (err.name === 'AbortError') throw new Error('AbacatePay não respondeu a tempo.');
    throw err;
  } finally {
    clearTimeout(timer);
  }
}

/* Pix sem dados do cliente: a AbacatePay não exige CPF, então ninguém precisa digitar nada.
   externalId garante que a mesma referência pendente devolve o mesmo Pix (sem duplicar). */
async function createPixCharge(cfg, { valor, descricao, ref, tipo }) {
  const d = await call(cfg, 'POST', '/transparents/create', {
    method: 'PIX',
    data: {
      amount: Math.round(Number(valor) * 100),
      description: String(descricao || '').replace(/[^\p{L}\p{N}\s.,:;()\-+%/]/gu, '').slice(0, 140),
      expiresIn: 20 * 3600,
      externalId: ref,
      metadata: { pedido: ref.split('.')[0], tipo: tipo || 'curriculo' }
    }
  });
  return {
    id: d.id, status: d.status || 'PENDING', valor: Number(d.amount) / 100,
    qr: d.brCodeBase64 || '', copiaECola: d.brCode || '', expira: d.expiresAt || '',
    ambiente: d.devMode ? 'sandbox' : 'producao'
  };
}

/* { id, status, expiresAt } */
async function getPayment(cfg, id) {
  return call(cfg, 'GET', `/transparents/check?id=${encodeURIComponent(id)}`);
}

async function testConnection(cfg) {
  const t = Date.now();
  let loja = null;
  try {
    const s = await call(cfg, 'GET', '/stores/get');
    loja = s && s.name ? s.name : null;
  } catch (err) {
    // Chave sem a permissão STORE:READ ainda é uma chave válida.
    if (!/Insufficient permissions/i.test(err.message)) throw err;
  }
  return { ok: true, ms: Date.now() - t, ambiente: ambienteDaChave(cfg.apiKey), loja };
}

/* Só em chaves de teste: marca o Pix como pago (dispara o webhook transparent.completed). */
async function simulatePayment(cfg, id) {
  return call(cfg, 'POST', `/transparents/simulate-payment?id=${encodeURIComponent(id)}`);
}

module.exports = { createPixCharge, getPayment, testConnection, simulatePayment, ambienteDaChave, PAID, LOST };
