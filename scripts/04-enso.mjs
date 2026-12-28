// El Niño / La Niña na climatologia observada (1985–2014) por célula.
// Índice ONI (Oceanic Niño Index) da NOAA CPC/PSL: média móvel de 3 meses da
// anomalia de temperatura da superfície do mar em Niño 3.4.
// Classificação do ano pelo ONI de DJF (dez-fev, ano do mês de janeiro/fevereiro):
//   El Niño: DJF >= +0,5 °C | La Niña: DJF <= -0,5 °C | senão neutro.
// Dados climáticos: NASA POWER (reanálise MERRA-2), médias mensais observadas
// de T2M, T2M_MAX, T2M_MIN e PRECTOTCORR no ponto (lat, lon) de cada célula,
// 1985–2014. Acesso aberto, sem chave. Respostas originais em data/raw/enso/power/.
// Saída: data/enso.json
import fs from 'node:fs/promises';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '..');
const RAW_ENSO = path.join(ROOT, 'data', 'raw', 'enso');
const RAW_POWER = path.join(RAW_ENSO, 'power');
const PERFIS = path.join(ROOT, 'data', 'perfis.json');
const MAPA = path.join(ROOT, 'data', 'mapa-celulas.json');
const OUT = path.join(ROOT, 'data', 'enso.json');

const ONI_URL = 'https://psl.noaa.gov/data/correlation/oni.data';
const POWER_URL = 'https://power.larc.nasa.gov/api/temporal/monthly/point';
const ANO0 = 1985;
const ANO1 = 2014;

await fs.mkdir(RAW_POWER, { recursive: true });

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

// 2) Pontos: coordenada central de cada célula usada pelos municípios.
const perfis = JSON.parse(await fs.readFile(PERFIS, 'utf8')).celulas;
const mapa = JSON.parse(await fs.readFile(MAPA, 'utf8')).celulas;
const ids = [...new Set(Object.values(mapa))].filter((id) => perfis[id]);
console.log(`Células: ${ids.length}. Baixando NASA POWER 1985–2014...`);

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function powerPonto(id, lat, lon) {
  const cache = path.join(RAW_POWER, `${id}.json`);
  try { return JSON.parse(await fs.readFile(cache, 'utf8')); }
  catch { /* baixa abaixo */ }
  const qs = new URLSearchParams({
    parameters: 'T2M,T2M_MAX,T2M_MIN,PRECTOTCORR',
    community: 'RE',
    longitude: String(lon),
    latitude: String(lat),
    start: String(ANO0),
    end: String(ANO1),
    format: 'JSON',
  });
  const url = `${POWER_URL}?${qs}`;
  for (let i = 1; i <= 5; i++) {
    try {
      const res = await fetch(url, { headers: { 'User-Agent': 'GeoClima-Analogos/0.1' }, signal: AbortSignal.timeout(90000) });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const j = await res.json();
      if (!j?.properties?.parameter?.T2M) throw new Error('resposta sem T2M');
      await fs.writeFile(cache, JSON.stringify(j));
      return j;
    } catch (err) {
      if (i === 5) throw new Error(`POWER ${id} (${lat}, ${lon}): ${err.message}`);
      await sleep(2000 * i);
    }
  }
}

// Concorrência limitada.
const brutos = new Map();
let feito = 0;
async function worker(fila) {
  while (fila.length) {
    const { id, lat, lon } = fila.shift();
    brutos.set(id, await powerPonto(id, lat, lon));
    feito++;
    if (feito % 50 === 0) console.log(`  ${feito}/${ids.length} pontos baixados`);
  }
}
const fila = ids.map((id) => ({ id, lat: perfis[id].lat, lon: perfis[id].lon }));
await Promise.all(Array.from({ length: 4 }, () => worker(fila)));

// 3) Anuais por célula e anomalias por fase.
const diasNoMes = (ano, mes) => new Date(Date.UTC(ano, mes, 0)).getUTCDate();
const media = (a) => a.reduce((s, v) => s + v, 0) / a.length;
const r1 = (x) => Math.round(x * 10) / 10;
const r0 = (x) => Math.round(x);

function anual(j) {
  const p = j.properties.parameter;
  const porAno = new Map();
  for (let ano = ANO0; ano <= ANO1; ano++) {
    let t = 0, tx = 0, tn = 0, prec = 0, n = 0;
    for (let mes = 1; mes <= 12; mes++) {
      const k = `${ano}${String(mes).padStart(2, '0')}`;
      const v = p.T2M?.[k], vx = p.T2M_MAX?.[k], vn = p.T2M_MIN?.[k], vp = p.PRECTOTCORR?.[k];
      if (![v, vx, vn, vp].every((x) => Number.isFinite(x) && x > -900)) continue;
      t += v; tx += vx; tn += vn;
      prec += vp * diasNoMes(ano, mes); // mm/dia -> mm no mês
      n++;
    }
    if (n !== 12) continue;
    porAno.set(ano, { tmax: tx / 12, tmin: tn / 12, temp: t / 12, precip: prec });
  }
  return porAno;
}

function anomalia(idx, listaAnos) {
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
let semDados = 0;
for (const id of ids) {
  const porAno = anual(brutos.get(id));
  if (porAno.size < ANO1 - ANO0 + 1) {
    semDados++;
    celulas[id] = { base: null, elNino: null, laNina: null, neutro: null };
    continue;
  }
  const base = anomalia(porAno, [...Array(ANO1 - ANO0 + 1).keys()].map((i) => ANO0 + i));
  const calc = (lista) => {
    const a = anomalia(porAno, lista);
    if (!a) return null;
    return {
      tempMediaC: r1(a.temp - base.temp),
      tmaxC: r1(a.tmax - base.tmax),
      tminC: r1(a.tmin - base.tmin),
      precipPct: r0((a.precip / base.precip - 1) * 100),
    };
  };
  celulas[id] = {
    base: { tempMediaC: r1(base.temp), precipAnualMm: r0(base.precip), nAnos: base.n },
    elNino: calc(anos.elNino),
    laNina: calc(anos.laNina),
    neutro: calc(anos.neutro),
  };
}
if (semDados) console.warn(`AVISO: ${semDados} células sem série completa de 1985–2014`);

await fs.writeFile(OUT, JSON.stringify({
  fonte: 'ONI (Oceanic Niño Index) — NOAA CPC/PSL (https://psl.noaa.gov/data/correlation/oni.data)',
  fonteClima: 'NASA POWER (reanálise MERRA-2): médias mensais observadas de temperatura (T2M, T2M_MAX, T2M_MIN) e chuva (PRECTOTCORR), 1985–2014, no ponto central de cada célula',
  indice: 'ONI: anomalia de TSM em Niño 3.4, média móvel de 3 meses.',
  metodo: 'Ano classificado pelo ONI de DJF (dez–fev, ano de jan/fev): El Niño se >= +0,5 °C; La Niña se <= -0,5 °C; senão neutro. Anomalias calculadas com dados observados do NASA POWER no ponto da célula, em relação à média de 1985–2014.',
  limiarC: limiar,
  periodo: '1985–2014',
  anos,
  nota: 'As anomalias de El Niño e La Niña são históricas e observadas (1985–2014) e mostram como o clima local costuma responder a cada fase. O análogo futuro usa a climatologia média de longo prazo e NÃO inclui evento individual de El Niño ou La Niña.',
  geradoEm: new Date().toISOString(),
  celulas,
}));
console.log(`OK: ENOS gravado em ${path.relative(ROOT, OUT)} (${ids.length} células)`);
