// Gera lib/geo-br.bin.gz: faixas de IP do Brasil -> "Cidade, UF", a partir do
// IP to City Lite da DB-IP (CC BY 4.0, https://db-ip.com). Só o Brasil, para ficar leve.
// Uso: node scripts/geo-br.mjs dbip-city-ipv4.csv.gz dbip-city-ipv6.csv.gz
import fs from 'node:fs';
import zlib from 'node:zlib';
import readline from 'node:readline';

const UF = { 'Acre': 'AC', 'Alagoas': 'AL', 'Amapá': 'AP', 'Amazonas': 'AM', 'Bahia': 'BA', 'Ceará': 'CE', 'Federal District': 'DF', 'Distrito Federal': 'DF',
  'Espírito Santo': 'ES', 'Goiás': 'GO', 'Maranhão': 'MA', 'Mato Grosso': 'MT', 'Mato Grosso do Sul': 'MS', 'Minas Gerais': 'MG', 'Pará': 'PA', 'Paraíba': 'PB',
  'Paraná': 'PR', 'Pernambuco': 'PE', 'Piauí': 'PI', 'Rio de Janeiro': 'RJ', 'Rio Grande do Norte': 'RN', 'Rio Grande do Sul': 'RS', 'Rondônia': 'RO',
  'Roraima': 'RR', 'Santa Catarina': 'SC', 'São Paulo': 'SP', 'Sergipe': 'SE', 'Tocantins': 'TO' };
const cidades = [], idx = new Map();
const cityId = (city, state) => {
  const c = city.replace(/\s*\(.*\)\s*$/, '').trim(), uf = UF[state] || '';
  if (!c || !uf) return 0xFFFF;
  const k = `${c}, ${uf}`;
  if (!idx.has(k)) { idx.set(k, cidades.length); cidades.push(k); }
  return idx.get(k);
};
const v4 = s => s.split('.').reduce((a, b) => a * 256 + +b, 0);
const v6hi = s => { // primeiros 64 bits
  let [h, t] = s.split('::'); const hs = h ? h.split(':') : [], ts = t != null ? (t ? t.split(':') : []) : null;
  const full = ts ? [...hs, ...Array(8 - hs.length - ts.length).fill('0'), ...ts] : hs;
  return full.slice(0, 4).reduce((a, g) => (a << 16n) | BigInt(parseInt(g || '0', 16)), 0n);
};
async function ler(file, parse) {
  const out = [];
  const rl = readline.createInterface({ input: fs.createReadStream(file).pipe(zlib.createGunzip()) });
  for await (const line of rl) {
    const f = line.split(',');
    if (f[2] !== 'BR') continue;
    const id = cityId(f[5] || '', f[3] || '');
    if (id === 0xFFFF) continue;
    const a = parse(f[0]), b = parse(f[1]);
    const last = out[out.length - 1];
    if (last && last[2] === id && (typeof a === 'bigint' ? last[1] + 1n >= a : last[1] + 1 >= a)) { if (b > last[1]) last[1] = b; continue; }
    out.push([a, b, id]);
  }
  return out;
}
const r4 = await ler(process.argv[2], v4);
const r6 = await ler(process.argv[3], v6hi);
const nomes = Buffer.from(JSON.stringify(cidades));
const head = Buffer.alloc(12); head.writeUInt32LE(nomes.length, 0); head.writeUInt32LE(r4.length, 4); head.writeUInt32LE(r6.length, 8);
const b4 = Buffer.alloc(r4.length * 10); r4.forEach(([a, b, id], i) => { b4.writeUInt32LE(a, i * 10); b4.writeUInt32LE(b, i * 10 + 4); b4.writeUInt16LE(id, i * 10 + 8); });
const b6 = Buffer.alloc(r6.length * 18); r6.forEach(([a, b, id], i) => { b6.writeBigUInt64LE(a, i * 18); b6.writeBigUInt64LE(b, i * 18 + 8); b6.writeUInt16LE(id, i * 18 + 16); });
const gz = zlib.gzipSync(Buffer.concat([head, nomes, b4, b6]), { level: 9 });
fs.writeFileSync(new URL('../lib/geo-br.bin.gz', import.meta.url), gz);
console.log({ cidades: cidades.length, faixasV4: r4.length, faixasV6: r6.length, kb: Math.round(gz.length / 1024) });
