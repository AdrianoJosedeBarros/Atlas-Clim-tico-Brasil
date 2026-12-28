// El Niño / La Niña na climatologia histórica (1985–2014) por célula do modelo.
// Índice ONI (Oceanic Niño Index) da NOAA CPC/PSL: média móvel de 3 meses da
// anomalia de temperatura da superfície do mar em Niño 3.4.
// Classificação do ano pelo ONI de DJF (dez-fev, ano do mês de janeiro/fevereiro):
//   El Niño: DJF >= +0,5 °C | La Niña: DJF <= -0,5 °C | senão neutro.
// Dados climáticos: mesmo CMIP6 MRI-ESM2-0 histórico (1985–2014) já baixado por 02-perfis.mjs
// (cache em data/raw/cmip6). Resposta original do ONI em data/raw/enso/.
// Saída: data/enso.json
import fs from 'node:fs/promises';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '..');
const RAW_CMIP = path.join(ROOT, 'data', 'raw', 'cmip6');
const RAW_ENSO = path.join(ROOT, 'data', 'raw', 'enso');
const PERFIS = path.join(ROOT, 'data', 'perfis.json');
const MAPA = path.join(ROOT, 'data', 'mapa-celulas.json');
const OUT = path.join(ROOT, 'data', 'enso.json');

const ONI_URL = 'https://psl.noaa.gov/data/correlation/oni.data';
const ANO0 = 1985;
const ANO1 = 2014;
const LAT_IDX = [48, 85];
const LON_IDX = [253, 291];

await fs.mkdir(RAW_ENSO, { recursive: true });

// 1) ONI (com cache).
const oniCache = path.join(RAW_ENSO, 'oni.data');
let oniTxt;
try { oniTxt = await fs.readFile(oniCache, 'utf8'); }
catch {
  const res = await fetch(ONI_URL, { headers: { 'User-Agent': 'GeoClima-Analogos/0.1' }, signal: AbortSignal.timeout(60000) });
  if (!res.ok) throw new Error(`ONI HTTP ${res.status}`);
  oniTxt = await res.text();
  if (!/^\s*1950\s+20\d\d/m.test(oniTxt)) throw new Error('Formato inesperado do arquivo oni.data');
  await fs.writeFile(oniCache, oniTxt);
}
// Linha do ano: 12 valores (DJF, JFM, FMA, ..., OND). Valor -9.9 = ausente.
const oniPorAno = new Map();
for (const line of oniTxt.split(/\r?\n/)) {
  const m = line.trim().match(/^(\d{4})\s+(.+)$/);
  if (!m) continue;
  const vals = m[2].trim().split(/\s+/).map(Number);
  if (vals.length >= 12 && Number.isFinite(vals[0]) && vals[0] > -9) oniPorAno.set(Number(m[1]), vals);
}
const limiar = 0.5;
const anos = { elNino: [], laNina: [], neutro: [] };
for (let a = ANO0; a <= ANO1; a++) {
  const djf = oniPorAno.get(a)?.[0];
  if (djf === undefined) throw new Error(`ONI ausente para DJF ${a}`);
  if (djf >= limiar) anos.elNino.push(a);
  else if (djf <= -limiar) anos.laNina.push(a);
  else anos.neutro.push(a);
}
console.log(`ONI DJF: El Niño ${anos.elNino.join(', ')}`);
console.log(`ONI DJF: La Niña ${anos.laNina.join(', ')}`);
console.log(`ONI DJF: neutros ${anos.neutro.length} anos`);

// 2) Dados mensais históricos do CMIP6 (cache de 02-perfis.mjs).
const grade = JSON.parse(await fs.readFile(path.join(RAW_CMIP, 'latlon.json'), 'utf8'));
const nLat = grade.lat.length, nLon = grade.lon.length;
async function carregar(v) {
  const p = path.join(RAW_CMIP, `${v}_historical_${ANO0}-${ANO1}.txt`);
  const txt = await fs.readFile(p, 'utf8');
  const nT = (ANO1 - ANO0 + 1) * 12;
  const data = new Float32Array(nT * nLat * nLon);
  let n = 0;
  for (const line of txt.split(/\r?\n/)) {
    if (!line.startsWith('[')) continue;
    const vals = line.slice(line.indexOf(',') + 1).split(',');
    for (const s of vals) { const t = s.trim(); if (t !== '') data[n++] = Number(t); }
  }
  if (n !== data.length) throw new Error(`${v}: esperado ${data.length}, lido ${n}`);
  return data;
}
const raw = { tasmax: await carregar('tasmax'), tasmin: await carregar('tasmin'), pr: await carregar('pr') };

// 3) Anuais por célula e anomalias por fase.
const diasNoMes = (ano, mes) => new Date(Date.UTC(ano, mes, 0)).getUTCDate();
const media = (a) => a.reduce((s, v) => s + v, 0) / a.length;
const perfis = JSON.parse(await fs.readFile(PERFIS, 'utf8')).celulas;
const mapa = JSON.parse(await fs.readFile(MAPA, 'utf8')).celulas;
const ids = [...new Set(Object.values(mapa))].filter((id) => perfis[id]);

const r1 = (x) => Math.round(x * 10) / 10;
const r0 = (x) => Math.round(x);

function anomalia(idx, listaAnos) {
  // idx: Map ano -> { tmax, tmin, temp, precip }
  let tmax = 0, tmin = 0, temp = 0, precip = 0, n = 0;
  for (const a of listaAnos) {
    const y = idx.get(a);
    if (!y) continue;
    tmax += y.tmax; tmin += y.tmin; temp += y.temp; precip += y.precip; n++;
  }
  if (!n) return null;
  return { tmax: tmax / n, tmin: tmin / n, temp: temp / n, precip: precip / n, n };
}

const celulas = {};
for (const id of ids) {
  const [bi, bj] = id.split('_').map(Number);
  const off = bi * nLon + bj;
  const porAno = new Map();
  let base = { tmax: 0, tmin: 0, temp: 0, precip: 0, n: 0 };
  for (let ano = ANO0; ano <= ANO1; ano++) {
    let tmax = 0, tmin = 0, precip = 0, n = 0;
    for (let mes = 1; mes <= 12; mes++) {
      const t = (ano - ANO0) * 12 + (mes - 1);
      const k = t * nLat * nLon + off;
      const vx = raw.tasmax[k], vn = raw.tasmin[k], vp = raw.pr[k];
      if (!Number.isFinite(vx) || !Number.isFinite(vn) || !Number.isFinite(vp) || vx < -900 || vn < -900) continue;
      tmax += vx - 273.15; tmin += vn - 273.15;
      precip += vp * 86400 * diasNoMes(ano, mes);
      n++;
    }
    if (n !== 12) continue;
    const y = { tmax: tmax / 12, tmin: tmin / 12, temp: (tmax + tmin) / 24, precip };
    porAno.set(ano, y);
    base.tmax += y.tmax; base.tmin += y.tmin; base.temp += y.temp; base.precip += y.precip; base.n++;
  }
  const b = { tmax: base.tmax / base.n, tmin: base.tmin / base.n, temp: base.temp / base.n, precip: base.precip / base.n };
  const calc = (lista) => {
    const a = anomalia(porAno, lista);
    if (!a) return null;
    return {
      tempMediaC: r1(a.temp - b.temp),
      tmaxC: r1(a.tmax - b.tmax),
      tminC: r1(a.tmin - b.tmin),
      precipPct: r0((a.precip / b.precip - 1) * 100),
    };
  };
  celulas[id] = {
    base: { tempMediaC: r1(b.temp), precipAnualMm: r0(b.precip) },
    elNino: calc(anos.elNino),
    laNina: calc(anos.laNina),
    neutro: calc(anos.neutro),
  };
}

await fs.writeFile(OUT, JSON.stringify({
  fonte: 'ONI (Oceanic Niño Index) — NOAA CPC/PSL (https://psl.noaa.gov/data/correlation/oni.data)',
  fonteClima: 'CMIP6 MRI-ESM2-0 histórico (Amon, r1i1p1f1), mesmo modelo e célula dos perfis',
  indice: 'ONI: anomalia de TSM em Niño 3.4, média móvel de 3 meses.',
  metodo: 'Ano classificado pelo ONI de DJF (dez–fev, ano de jan/fev): El Niño se >= +0,5 °C; La Niña se <= -0,5 °C; senão neutro.',
  limiarC: limiar,
  periodo: '1985–2014',
  anos,
  nota: 'As anomalias de El Niño e La Niña são históricas (1985–2014) e mostram como o clima da célula costuma responder a cada fase. O análogo futuro usa a climatologia média de longo prazo e NÃO inclui evento individual de El Niño ou La Niña.',
  geradoEm: new Date().toISOString(),
  celulas,
}));
console.log(`OK: ENOS gravado em ${path.relative(ROOT, OUT)} (${ids.length} células)`);
