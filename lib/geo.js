/* Cidade aproximada do visitante pelo IP, sem serviço externo.
   Dados: IP to City Lite da DB-IP (CC BY 4.0, https://db-ip.com), só faixas do Brasil
   (gerado por scripts/geo-br.mjs). Em internet móvel a cidade pode sair errada:
   por isso a página só usa como sugestão, e a cidade que a pessoa digita no quiz vale mais. */
'use strict';
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

let D = null;
function load() {
  if (D) return D;
  try {
    const buf = zlib.gunzipSync(fs.readFileSync(path.join(__dirname, 'geo-br.bin.gz')));
    const nl = buf.readUInt32LE(0), n4 = buf.readUInt32LE(4), n6 = buf.readUInt32LE(8);
    const cidades = JSON.parse(buf.subarray(12, 12 + nl).toString());
    const o4 = 12 + nl, o6 = o4 + n4 * 10;
    D = { buf, cidades, n4, n6, o4, o6 };
  } catch (_) { D = { cidades: [], n4: 0, n6: 0 }; }
  return D;
}
function v4num(ip) {
  const p = ip.split('.'); if (p.length !== 4) return null;
  let n = 0; for (const x of p) { const v = +x; if (!(v >= 0 && v <= 255)) return null; n = n * 256 + v; }
  return n;
}
function v6hi(ip) {
  if (!/^[0-9a-f:]+$/i.test(ip)) return null;
  const [h, t] = ip.split('::'); const hs = h ? h.split(':') : [], ts = t != null ? (t ? t.split(':') : []) : null;
  const full = ts ? [...hs, ...Array(Math.max(0, 8 - hs.length - ts.length)).fill('0'), ...ts] : hs;
  if (full.length !== 8) return null;
  return full.slice(0, 4).reduce((a, g) => (a << 16n) | BigInt(parseInt(g || '0', 16)), 0n);
}
function cidade(ipRaw) {
  const d = load();
  let ip = String(ipRaw || '').trim().replace(/^::ffff:/i, '');
  if (!ip) return '';
  let id = -1;
  if (ip.includes('.')) {
    const n = v4num(ip); if (n == null) return '';
    let lo = 0, hi = d.n4 - 1;
    while (lo <= hi) {
      const m = (lo + hi) >> 1, off = d.o4 + m * 10, a = d.buf.readUInt32LE(off), b = d.buf.readUInt32LE(off + 4);
      if (n < a) hi = m - 1; else if (n > b) lo = m + 1; else { id = d.buf.readUInt16LE(off + 8); break; }
    }
  } else {
    const n = v6hi(ip); if (n == null) return '';
    let lo = 0, hi = d.n6 - 1;
    while (lo <= hi) {
      const m = (lo + hi) >> 1, off = d.o6 + m * 18, a = d.buf.readBigUInt64LE(off), b = d.buf.readBigUInt64LE(off + 8);
      if (n < a) hi = m - 1; else if (n > b) lo = m + 1; else { id = d.buf.readUInt16LE(off + 16); break; }
    }
  }
  return id >= 0 ? (d.cidades[id] || '') : '';
}
module.exports = { cidade };
