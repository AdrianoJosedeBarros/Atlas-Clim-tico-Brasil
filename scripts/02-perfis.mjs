// Coleta projeções climáticas mensais reais do CMIP6 (MRI-ESM2-0, cenário SSP5-8,5, r1i1p1f1)
// via OPeNDAP do nó ESGF/NCI (Austrália). Sem chave de API, dados de acesso aberto.
//
// Fonte:
//   histórico 1850-2014:  .../CMIP/MRI/MRI-ESM2-0/historical/r1i1p1f1/Amon/{var}/gn/v20190222/...
//   projeção  2015-2100:  .../ScenarioMIP/MRI/MRI-ESM2-0/ssp585/r1i1p1f1/Amon/{var}/gn/v20191108/...
// Variáveis: tasmax, tasmin (K -> °C), pr (kg m-2 s-1 -> mm/mês).
//
// Saída: climatologias mensais por célula do modelo, para
//   base: 1985-2014 | h10: 2026-2035 | h20: 2041-2060 | h50: 2071-2100
// Respostas originais (texto OPeNDAP) ficam em data/raw/cmip6/ para auditoria.
import fs from 'node:fs/promises';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '..');
const RAW = path.join(ROOT, 'data', 'raw', 'cmip6');
const MUNI = path.join(ROOT, 'data', 'municipios.json');
const OUT = path.join(ROOT, 'data', 'perfis.json');
const OUT_MAPA = path.join(ROOT, 'data', 'mapa-celulas.json');

const NCI = 'https://esgf.nci.org.au/thredds/dodsC/esgcet/replica/CMIP6';
const FILES = {
  historical: { dir: `${NCI}/CMIP/MRI/MRI-ESM2-0/historical/r1i1p1f1/Amon`, ver: 'v20190222', span: '185001-201412', ano0: 1850 },
  ssp585: { dir: `${NCI}/ScenarioMIP/MRI/MRI-ESM2-0/ssp585/r1i1p1f1/Amon`, ver: 'v20191108', span: '201501-210012', ano0: 2015 },
};
const VARS = ['tasmax', 'tasmin', 'pr'];
const MODELO = 'MRI-ESM2-0';
const CENARIO = 'SSP5-8,5 (altas emissões)';
const GRADE = 1.125;
const LAT_IDX = [48, 85]; // lat -35,33 a +6,17 (cobre o Brasil)
const LON_IDX = [253, 291]; // lon 284,625 a 327,375 (0-360 = -75,4 a -32,6)
const PERIODOS = {
  base: { exp: 'historical', ini: 1985, fim: 2014 },
  h10: { exp: 'ssp585', ini: 2026, fim: 2035 },
  h20: { exp: 'ssp585', ini: 2041, fim: 2060 },
  h50: { exp: 'ssp585', ini: 2071, fim: 2100 },
};

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const monthIdx = (exp, ano, mes) => (ano - FILES[exp].ano0) * 12 + (mes - 1);
const diasNoMes = (ano, mes) => new Date(Date.UTC(ano, mes, 0)).getUTCDate();

async function getText(url, tries = 4) {
  for (let i = 1; i <= tries; i++) {
    try {
      const res = await fetch(url, { headers: { 'User-Agent': 'GeoClima-Analogos/0.1' }, signal: AbortSignal.timeout(180000) });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return await res.text();
    } catch (err) {
      if (i === tries) throw err;
      console.warn(`  retry ${i}: ${err.message}`);
      await sleep(3000 * i);
    }
  }
}

function fileUrl(exp, v) {
  const f = FILES[exp];
  return `${f.dir}/${v}/gn/${f.ver}/${v}_Amon_${MODELO}_${exp}_r1i1p1f1_gn_${f.span}.nc`;
}

await fs.mkdir(RAW, { recursive: true });

// 1) Grade de latitudes/longitudes do modelo (recorte do Brasil).
const latlonCache = path.join(RAW, 'latlon.json');
let grade;
try {
  grade = JSON.parse(await fs.readFile(latlonCache, 'utf8'));
} catch {
  const txt = await getText(`${fileUrl('ssp585', 'tasmax')}.ascii?lat%5B${LAT_IDX[0]}:1:${LAT_IDX[1]}%5D,lon%5B${LON_IDX[0]}:1:${LON_IDX[1]}%5D`);
  const flat = txt.split(/\r?\n/).filter((l) => l.includes(',') && !l.startsWith('[') && !l.startsWith('lat') && !l.startsWith('lon'));
  const nums = [];
  for (const l of flat) for (const x of l.split(',')) if (x.trim() !== '') nums.push(Number(x));
  const nLat = LAT_IDX[1] - LAT_IDX[0] + 1;
  const nLon = LON_IDX[1] - LON_IDX[0] + 1;
  if (nums.length !== nLat + nLon) throw new Error(`grade inesperada: ${nums.length} valores`);
  grade = { lat: nums.slice(0, nLat), lon: nums.slice(nLat).map((v) => (v > 180 ? v - 360 : v)) };
  await fs.writeFile(latlonCache, JSON.stringify(grade));
}
const nLat = grade.lat.length, nLon = grade.lon.length;

// 2) Baixa (com cache) os blocos mensais por variável/período e devolve os valores organizados.
async function bloco(v, chave) {
  const p = PERIODOS[chave];
  const t0 = monthIdx(p.exp, p.ini, 1);
  const t1 = monthIdx(p.exp, p.fim, 12);
  const cache = path.join(RAW, `${v}_${p.exp}_${p.ini}-${p.fim}.txt`);
  let txt;
  try { txt = await fs.readFile(cache, 'utf8'); }
  catch {
    const url = `${fileUrl(p.exp, v)}.ascii?${v}%5B${t0}:1:${t1}%5D%5B${LAT_IDX[0]}:1:${LAT_IDX[1]}%5D%5B${LON_IDX[0]}:1:${LON_IDX[1]}%5D`;
    console.log(`  baixando ${v} ${p.exp} ${p.ini}-${p.fim}...`);
    txt = await getText(url);
    if (!txt.includes(`${v}.${v}[`)) throw new Error(`resposta OPeNDAP inesperada para ${v} ${chave}: ${txt.slice(0, 200)}`);
    await fs.writeFile(cache, txt);
  }
  const nT = (p.fim - p.ini + 1) * 12;
  const data = new Float32Array(nT * nLat * nLon);
  let n = 0;
  for (const line of txt.split(/\r?\n/)) {
    if (!line.startsWith('[')) continue;
    // formato: [t][lat], v1, v2, ...  -> corta tudo até a primeira vírgula
    const vals = line.slice(line.indexOf(',') + 1).split(',');
    for (const s of vals) {
      const t = s.trim();
      if (t === '') continue;
      data[n++] = Number(t);
    }
  }
  if (n !== data.length) throw new Error(`${v} ${chave}: esperado ${data.length} valores, lido ${n}`);
  return data;
}

// 3) Todas as combinações variável × período.
console.log('Baixando CMIP6 MRI-ESM2-0 (SSP5-8,5) via OPeNDAP...');
const raw = {};
for (const chave of Object.keys(PERIODOS)) {
  raw[chave] = {};
  for (const v of VARS) raw[chave][v] = await bloco(v, chave);
}

// 4) Células usadas pelos municípios (mais próxima do centroide).
const { municipios } = JSON.parse(await fs.readFile(MUNI, 'utf8'));
const mapa = {};
const usados = new Map();
for (const m of municipios) {
  if (!Number.isFinite(m.lat) || !Number.isFinite(m.lon)) continue;
  let bi = 0, bj = 0, bd = Infinity;
  for (let i = 0; i < nLat; i++) {
    for (let j = 0; j < nLon; j++) {
      const dLat = grade.lat[i] - m.lat;
      let dLon = grade.lon[j] - m.lon;
      if (dLon > 180) dLon -= 360;
      if (dLon < -180) dLon += 360;
      const d = dLat * dLat + dLon * dLon * Math.cos((m.lat * Math.PI) / 180) ** 2;
      if (d < bd) { bd = d; bi = i; bj = j; }
    }
  }
  const id = `${bi}_${bj}`;
  mapa[m.codigo] = id;
  if (!usados.has(id)) usados.set(id, { i: bi, j: bj, lat: grade.lat[bi], lon: grade.lon[bj] });
}
console.log(`  ${usados.size} células do modelo cobrem os municípios`);

// 5) Climatologia mensal por célula.
const r4 = (x) => Math.round(x * 100) / 100;
const r2 = (x) => Math.round(x * 100) / 100;
const celulas = {};
for (const [id, c] of usados) {
  const cel = { lat: c.lat, lon: c.lon };
  for (const chave of Object.keys(PERIODOS)) {
    const p = PERIODOS[chave];
    const nAnos = p.fim - p.ini + 1;
    const nT = nAnos * 12;
    const off = (c.i * nLon + c.j);
    const tmax = Array(12).fill(0), tmin = Array(12).fill(0), prec = Array(12).fill(0);
    const cnt = Array(12).fill(0);
    let faltou = false;
    for (let t = 0; t < nT; t++) {
      const ano = p.ini + Math.floor(t / 12), mes = t % 12;
      const k = t * nLat * nLon + off;
      const vx = raw[chave].tasmax[k], vn = raw[chave].tasmin[k], vp = raw[chave].pr[k];
      if (!Number.isFinite(vx) || !Number.isFinite(vn) || !Number.isFinite(vp) || vx < -900 || vn < -900) { faltou = true; continue; }
      tmax[mes] += vx - 273.15;
      tmin[mes] += vn - 273.15;
      prec[mes] += vp * 86400 * diasNoMes(ano, mes + 1); // kg m-2 s-1 -> mm no mês
      cnt[mes]++;
    }
    if (faltou) console.warn(`  AVISO: valores ausentes em ${id} ${chave}`);
    cel[chave] = {
      tmax: tmax.map((v, m) => (cnt[m] ? r4(v / cnt[m]) : null)),
      tmin: tmin.map((v, m) => (cnt[m] ? r4(v / cnt[m]) : null)),
      precip: prec.map((v, m) => (cnt[m] ? r2(v / cnt[m]) : null)),
    };
  }
  celulas[id] = cel;
}

await fs.writeFile(OUT, JSON.stringify({
  fonte: 'CMIP6 — MRI-ESM2-0 (Amon, r1i1p1f1), histórico + SSP5-8,5, acessado via OPeNDAP do ESGF/NCI',
  endpoint: `${NCI}/ScenarioMIP/MRI/MRI-ESM2-0/ssp585/r1i1p1f1/Amon`,
  modelo: MODELO,
  cenario: CENARIO,
  gradeGraus: GRADE,
  resolucaoAproxKm: 125,
  periodos: Object.fromEntries(Object.entries(PERIODOS).map(([k, p]) => [k, [p.ini, p.fim]])),
  geradoEm: new Date().toISOString(),
  celulas,
}));
await fs.writeFile(OUT_MAPA, JSON.stringify({ modelo: MODELO, celulas: mapa }));
console.log(`OK: ${usados.size} células gravadas em ${path.relative(ROOT, OUT)}; mapa de células em ${path.relative(ROOT, OUT_MAPA)}`);
