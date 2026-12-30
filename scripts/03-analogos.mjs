// Calcula, para cada célula, o município com clima atual observado mais parecido com o clima futuro projetado da célula.
// Perfil = 36 variáveis: tmax(12), tmin(12), precipitação mensal(12).
// Clima atual (base) = NASA POWER observado 1985-2014; futuro = CMIP6 (SSP5-8,5).
// Distância = euclidiana sobre z-scores (média/desvio de todo o Brasil no clima atual observado).
// Similaridade = 100 * (1 - distância / maior distância observada no Brasil).
import fs from 'node:fs/promises';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '..');
const MUNI = path.join(ROOT, 'data', 'municipios.json');
const PERFIS = path.join(ROOT, 'data', 'perfis.json');
const MAPA = path.join(ROOT, 'data', 'mapa-celulas.json');
const OUT = path.join(ROOT, 'data', 'analogos.json');

const { municipios } = JSON.parse(await fs.readFile(MUNI, 'utf8'));
const perfisJson = JSON.parse(await fs.readFile(PERFIS, 'utf8'));
const mapaCelulas = JSON.parse(await fs.readFile(MAPA, 'utf8')).celulas;
const celulas = perfisJson.celulas;

function haversine(a, b) {
  const R = 6371;
  const dLat = ((b.lat - a.lat) * Math.PI) / 180;
  const dLon = ((b.lon - a.lon) * Math.PI) / 180;
  const s = Math.sin(dLat / 2) ** 2 + Math.cos((a.lat * Math.PI) / 180) * Math.cos((b.lat * Math.PI) / 180) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(s));
}

// Município representativo de cada célula: o mais próximo do centro da célula.
const repPorCelula = new Map();
for (const m of municipios) {
  const id = mapaCelulas[m.codigo];
  if (!id || !celulas[id]) continue;
  const d = haversine(m, celulas[id]);
  const atual = repPorCelula.get(id);
  if (!atual || d < atual.d) repPorCelula.set(id, { codigo: m.codigo, nome: m.nome, uf: m.uf, lat: m.lat, lon: m.lon, d });
}

const ids = Object.keys(celulas).filter((id) => repPorCelula.has(id));
const vetor = (p) => [...p.tmax, ...p.tmin, ...p.precip].map((v) => (Number.isFinite(v) ? v : 0));

const baseVets = new Map(ids.map((id) => [id, vetor(celulas[id].base)]));
const dim = 36;
const media = Array(dim).fill(0);
const desvio = Array(dim).fill(0);
for (const v of baseVets.values()) for (let k = 0; k < dim; k++) media[k] += v[k] / ids.length;
for (const v of baseVets.values()) for (let k = 0; k < dim; k++) desvio[k] += (v[k] - media[k]) ** 2 / ids.length;
for (let k = 0; k < dim; k++) desvio[k] = Math.sqrt(desvio[k]) || 1;
const z = (v) => v.map((x, k) => (x - media[k]) / desvio[k]);
const zBase = new Map(ids.map((id) => [id, z(baseVets.get(id))]));

function distancia(a, b) {
  let s = 0;
  for (let k = 0; k < dim; k++) s += (a[k] - b[k]) ** 2;
  return Math.sqrt(s / dim);
}

const horizontes = ['h10', 'h20', 'h50'];
const resultado = {};
for (const h of horizontes) {
  const brutos = {};
  let maxD = 0;
  for (const id of ids) {
    const zf = z(vetor(celulas[id][h]));
    const alvo = repPorCelula.get(id);
    const lista = [];
    for (const cid of ids) {
      if (cid === id) continue; // nunca o próprio local
      const d = distancia(zf, zBase.get(cid));
      if (d > maxD) maxD = d;
      const rep = repPorCelula.get(cid);
      lista.push({ cell: cid, d, codigo: rep.codigo, nome: rep.nome, uf: rep.uf, lat: rep.lat, lon: rep.lon, distanciaKm: Math.round(haversine(alvo, rep)) });
    }
    lista.sort((x, y) => x.d - y.d);
    brutos[id] = lista;
  }
  resultado[h] = {};
  for (const id of ids) {
    resultado[h][id] = brutos[id].slice(0, 6).map((c) => ({
      cell: c.cell, codigo: c.codigo, nome: c.nome, uf: c.uf, lat: c.lat, lon: c.lon,
      distanciaKm: c.distanciaKm,
      similaridade: Math.max(0, Math.round(100 * (1 - c.d / maxD))),
    }));
  }
  console.log(`${h}: calculado para ${ids.length} células`);
}

await fs.writeFile(OUT, JSON.stringify({
  metodo: 'Distância euclidiana de z-scores de 36 dimensões (tmax, tmin, precipitação mensal); similaridade = 100*(1 - d/dmax). Clima atual observado (NASA POWER) comparado ao clima futuro projetado (CMIP6).',
  periodoBase: '1985-2014',
  fonteBase: perfisJson.fonteBase ?? null,
  fonteProjetado: perfisJson.fonte ?? null,
  horizontes: { h10: '2026-2035', h20: '2041-2060', h50: '2071-2100' },
  cenario: perfisJson.cenario,
  geradoEm: new Date().toISOString(),
  analogos: resultado,
}));
console.log(`OK: análogos gravados em ${path.relative(ROOT, OUT)}`);
