// Indicadores de eventos extremos por célula do modelo (~125 km) e por horizonte.
//
// Observado (1985–2014):
// - Temperatura: NASA POWER (reanálise MERRA-2), série DIÁRIA de T2M_MAX (máxima) e
//   PRECTOTCORR (chuva), no ponto central da célula. Respostas em data/raw/extremos/power/.
// - Chuva: CHIRPS v3.0 mensal (já amostrada por célula em data/raw/enso/chirps/).
//
// Projetado (2026–2035, 2041–2060, 2071–2100):
// - CMIP6 MRI-ESM2-0 (r1i1p1f1), cenário SSP5-8,5, o mesmo modelo e cenário dos análogos:
//   tasmax e pr DIÁRIOS (day) e pr MENSAL (Amon, já baixado em data/raw/cmip6/),
//   via OPeNDAP do ESGF/NCI. (A API de projeção do NASA POWER não tem dados para o Brasil.)
//
// Indicadores:
// 1) SPI-12 (Standardized Precipitation Index, 12 meses): ajuste gama por mês calendário no
//    período de referência 1986–2014; seca severa/extrema = SPI-12 <= -1,5; chuva muito
//    acima do normal = SPI-12 >= +1,5. Observado: CHIRPS. Projetado: CMIP6 (referência do
//    próprio modelo em 1986–2014).
// 2) Dias secos consecutivos (CDD): maior sequência anual de dias com chuva < 1 mm;
//    média anual e maior sequência do período. Observado: NASA POWER. Projetado: CMIP6.
// 3) Ondas de calor: 3 dias ou mais consecutivos com Tmax acima do percentil 90 do período
//    1985–2014 (janela de +/-7 dias em torno de cada dia do ano). Observado: NASA POWER
//    (limiares do NASA POWER). Projetado: CMIP6 (limiares do próprio CMIP6 em 1985–2014).
//
// Saída: data/extremos.json
import fs from 'node:fs/promises';
import path from 'node:path';
import zlib from 'node:zlib';

const ROOT = path.resolve(import.meta.dirname, '..');
const RAW = path.join(ROOT, 'data', 'raw', 'extremos');
const RAW_POWER = path.join(RAW, 'power');
const RAW_CMIP = path.join(RAW, 'cmip6');
const RAW_CHIRPS = path.join(ROOT, 'data', 'raw', 'enso', 'chirps');
const RAW_CMIP6_MONTH = path.join(ROOT, 'data', 'raw', 'cmip6');
const PERFIS = path.join(ROOT, 'data', 'perfis.json');
const MAPA = path.join(ROOT, 'data', 'mapa-celulas.json');
const OUT = path.join(ROOT, 'data', 'extremos.json');

const POWER_URL = 'https://power.larc.nasa.gov/api/temporal/daily/point';
const NCI = 'https://esgf.nci.org.au/thredds/dodsC/esgcet/replica/CMIP6';
const LAT0 = 48; // índice global da grade do modelo (mesmo de scripts/02-perfis.mjs)
const LON0 = 253;

const BASE = [1985, 2014];
const PERIODOS = {
  base: { ini: 1985, fim: 2014, rotulo: '1985–2014', segments: ['hist_1985-1999', 'hist_2000-2014'] },
  h10: { ini: 2026, fim: 2035, rotulo: '2026–2035', segments: ['ssp_2026-2035'] },
  h20: { ini: 2041, fim: 2060, rotulo: '2041–2060', segments: ['ssp_2041-2060'] },
  h50: { ini: 2071, fim: 2100, rotulo: '2071–2100', segments: ['ssp_2071-2100'] },
};

// Segmentos dos arquivos diários do CMIP6 MRI-ESM2-0 (ESGF/NCI).
const SEGMENTOS = {
  'hist_1985-1999': {
    ini: 1985, fim: 1999, fileIni: 1950,
    arq: (v) => `CMIP/MRI/MRI-ESM2-0/historical/r1i1p1f1/day/${v}/gn/v20190603/${v}_day_MRI-ESM2-0_historical_r1i1p1f1_gn_19500101-19991231.nc`,
  },
  'hist_2000-2014': {
    ini: 2000, fim: 2014, fileIni: 2000,
    arq: (v) => `CMIP/MRI/MRI-ESM2-0/historical/r1i1p1f1/day/${v}/gn/v20190603/${v}_day_MRI-ESM2-0_historical_r1i1p1f1_gn_20000101-20141231.nc`,
  },
  'ssp_2026-2035': {
    ini: 2026, fim: 2035, fileIni: 2015,
    arq: (v) => `ScenarioMIP/MRI/MRI-ESM2-0/ssp585/r1i1p1f1/day/${v}/gn/v20191108/${v}_day_MRI-ESM2-0_ssp585_r1i1p1f1_gn_20150101-20641231.nc`,
  },
  'ssp_2041-2060': {
    ini: 2041, fim: 2060, fileIni: 2015,
    arq: (v) => `ScenarioMIP/MRI/MRI-ESM2-0/ssp585/r1i1p1f1/day/${v}/gn/v20191108/${v}_day_MRI-ESM2-0_ssp585_r1i1p1f1_gn_20150101-20641231.nc`,
  },
  'ssp_2071-2100': {
    ini: 2071, fim: 2100, fileIni: 2065,
    arq: (v) => `ScenarioMIP/MRI/MRI-ESM2-0/ssp585/r1i1p1f1/day/${v}/gn/v20191108/${v}_day_MRI-ESM2-0_ssp585_r1i1p1f1_gn_20650101-21001231.nc`,
  },
};
const CMIP_FILES_MONTH = {
  base: 'pr_historical_1985-2014.txt',
  h10: 'pr_ssp585_2026-2035.txt',
  h20: 'pr_ssp585_2041-2060.txt',
  h50: 'pr_ssp585_2071-2100.txt',
};

await fs.mkdir(RAW_POWER, { recursive: true });
await fs.mkdir(RAW_CMIP, { recursive: true });

const perfis = JSON.parse(await fs.readFile(PERFIS, 'utf8')).celulas;
const mapa = JSON.parse(await fs.readFile(MAPA, 'utf8')).celulas;
const ids = [...new Set(Object.values(mapa))].filter((id) => perfis[id]);
const idSet = new Set(ids);
console.log(`Células: ${ids.length}`);

// Linhas da grade usadas e colunas (bi, bj) de cada célula.
const rows = new Map(); // bi -> { jMin, jMax, cells: [{ id, bj, off }] }
for (const id of ids) {
  const [bi, bj] = id.split('_').map(Number);
  if (!rows.has(bi)) rows.set(bi, { bi, js: [] });
  rows.get(bi).js.push({ id, bj });
}
for (const r of rows.values()) {
  r.jMin = Math.min(...r.js.map((x) => x.bj));
  r.jMax = Math.max(...r.js.map((x) => x.bj));
  r.nCols = r.jMax - r.jMin + 1;
  r.cells = r.js.map((x) => ({ id: x.id, off: x.bj - r.jMin }));
  delete r.js;
}
const linhas = [...rows.values()].sort((a, b) => a.bi - b.bi);
console.log(`Linhas da grade: ${linhas.length}; colunas somadas: ${linhas.reduce((s, r) => s + r.nCols, 0)}`);

// ---------- utilidades de datas ----------
const utc = (y, m, d) => Date.UTC(y, m - 1, d);
const diasNoMes = (ano, mes) => new Date(Date.UTC(ano, mes, 0)).getUTCDate();
const pad2 = (n) => String(n).padStart(2, '0');
function buildDays(ini, fim) {
  const out = [];
  for (let y = ini; y <= fim; y++) {
    for (let m = 1; m <= 12; m++) {
      const nd = diasNoMes(y, m);
      for (let d = 1; d <= nd; d++) out.push({ y, m, d, key: `${y}${pad2(m)}${pad2(d)}`, iso: `${y}-${pad2(m)}-${pad2(d)}` });
    }
  }
  return out;
}
function buildMonths(ini, fim) {
  const out = [];
  for (let y = ini; y <= fim; y++) for (let m = 1; m <= 12; m++) out.push({ y, m, key: `${y}${pad2(m)}` });
  return out;
}
// Dia do ano no calendário de referência com 366 dias (fev = 29).
const CUM = [0, 31, 60, 91, 121, 152, 182, 213, 244, 274, 305, 335];
const refDoy = (m, d) => CUM[m - 1] + d; // 1..366

const diasPorPeriodo = {};
for (const k of Object.keys(PERIODOS)) diasPorPeriodo[k] = buildDays(PERIODOS[k].ini, PERIODOS[k].fim);
const baseDays = diasPorPeriodo.base;

// ---------- download com retry ----------
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function baixar(url, { tries = 6, timeout = 180000, gzip = false } = {}) {
  for (let i = 1; i <= tries; i++) {
    try {
      const res = await fetch(url, {
        headers: { 'User-Agent': 'GeoClima-Analogos/0.1', 'Accept-Encoding': gzip ? 'gzip' : 'identity' },
        signal: AbortSignal.timeout(timeout),
      });
      if (res.status === 429 || res.status === 503) throw new Error(`HTTP ${res.status}`);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      let buf = Buffer.from(await res.arrayBuffer());
      if (gzip && /gzip/.test(res.headers.get('content-encoding') || '')) {
        // o fetch do Node pode já ter descompactado; tenta descompactar e mantém como está se falhar
        try { buf = zlib.gunzipSync(buf); } catch { /* já em texto */ }
      }
      return buf;
    } catch (err) {
      if (i === tries) throw new Error(`${url}\n  ${err.message}`);
      console.warn(`  retry ${i} (${err.message})`);
      await sleep(2500 * i + (err.message.includes('429') ? 20000 : 0));
    }
  }
}
async function emPool(itens, n, fn) {
  let idx = 0, feito = 0;
  const total = itens.length;
  async function worker() {
    while (idx < total) {
      const i = idx++;
      await fn(itens[i], i);
      feito++;
      if (feito % 25 === 0 || feito === total) console.log(`  ${feito}/${total}`);
    }
  }
  await Promise.all(Array.from({ length: n }, () => worker()));
}

// ============================================================
// 1) NASA POWER diário 1985–2014 (T2M_MAX, PRECTOTCORR)
// ============================================================
console.log('NASA POWER diário 1985–2014 (T2M_MAX, PRECTOTCORR)...');
const powerBase = new Map(); // id -> { tmax: Float32Array(baseDays), precip: Float32Array(baseDays) }
await emPool(ids, 4, async (id) => {
  const cache = path.join(RAW_POWER, `${id}.json`);
  let j = null;
  try { j = JSON.parse(await fs.readFile(cache, 'utf8')); } catch { /* baixa */ }
  if (!j?.properties?.parameter?.T2M_MAX || !j?.properties?.parameter?.PRECTOTCORR) {
    const qs = new URLSearchParams({
      parameters: 'T2M_MAX,PRECTOTCORR', community: 'RE',
      longitude: String(perfis[id].lon), latitude: String(perfis[id].lat),
      start: '19850101', end: '20141231', format: 'JSON',
    });
    const buf = await baixar(`${POWER_URL}?${qs}`);
    j = JSON.parse(buf.toString('utf8'));
    if (!j?.properties?.parameter?.T2M_MAX || !j?.properties?.parameter?.PRECTOTCORR) throw new Error(`POWER sem dados: ${id}`);
    await fs.writeFile(cache, JSON.stringify(j));
  }
  const p = j.properties.parameter;
  const tmax = new Float32Array(baseDays.length);
  const precip = new Float32Array(baseDays.length);
  baseDays.forEach((dt, k) => {
    const vx = p.T2M_MAX[dt.key];
    const vp = p.PRECTOTCORR[dt.key];
    tmax[k] = Number.isFinite(vx) && vx > -900 ? vx : NaN;
    precip[k] = Number.isFinite(vp) && vp > -900 ? vp : NaN;
  });
  powerBase.set(id, { tmax, precip });
});

// ============================================================
// 2) CMIP6 diário (tasmax e pr) — subset por linha da grade
// ============================================================
// Índice de tempo no arquivo diário: dias desde 1850-01-01 menos o início do arquivo.
const diasDesde1850 = (iso) => Math.round((utc(...iso.split('-').map(Number)) - utc(1850, 1, 1)) / 86400000);
function urlDiario(segKey, varName, r, iniIso, fimIso) {
  const seg = SEGMENTOS[segKey];
  const t0 = diasDesde1850(iniIso) - diasDesde1850(`${seg.fileIni}-01-01`);
  const t1 = diasDesde1850(fimIso) - diasDesde1850(`${seg.fileIni}-01-01`);
  const lat = LAT0 + r.bi;
  const lonA = LON0 + r.jMin, lonB = LON0 + r.jMax;
  const url = `${NCI}/${seg.arq(varName)}.ascii?${varName}%5B${t0}:1:${t1}%5D%5B${lat}:1:${lat}%5D%5B${lonA}:1:${lonB}%5D`;
  return { url, nDays: t1 - t0 + 1 };
}
function parseAsciiLinhas(txt, nCols) {
  const linhasTxt = txt.split(/\r?\n/);
  const vals = [];
  for (const line of linhasTxt) {
    if (!line.startsWith('[')) continue;
    const c = line.indexOf(',');
    if (c < 0) continue;
    const arr = line.slice(c + 1).split(',');
    // valores ausentes vêm como "_" no ASCII do THREDDS
    const row = new Float32Array(nCols);
    for (let k = 0; k < nCols; k++) {
      const s = arr[k]?.trim();
      row[k] = s === '' || s === '_' || s === 'NaN' ? NaN : Number(s);
    }
    vals.push(row);
  }
  return vals;
}

async function carregarSegmentoDiario(segKey, varName) {
  // Devolve Map id -> Float32Array(dias do segmento) com valores já convertidos.
  const seg = SEGMENTOS[segKey];
  const dias = buildDays(seg.ini, seg.fim);
  const out = new Map(ids.map((id) => [id, new Float32Array(dias.length).fill(NaN)]));
  const tarefas = [];
  for (const r of linhas) tarefas.push(r);
  console.log(`CMIP6 diário ${varName} ${segKey} (${dias.length} dias, ${linhas.length} linhas)...`);
  let feito = 0;
  const total = tarefas.length;
  let idx = 0;
  async function worker() {
    while (idx < total) {
      const r = tarefas[idx++];
      const cache = path.join(RAW_CMIP, `${varName}_${segKey}_${r.bi}.txt`);
      // 1º e último dia do segmento, no formato do arquivo
      const iniIso = dias[0].iso, fimIso = dias[dias.length - 1].iso;
      const { nDays } = urlDiario(segKey, varName, r, iniIso, fimIso);
      let rows;
      try {
        rows = parseAsciiLinhas(await fs.readFile(cache, 'utf8'), r.nCols);
        if (rows.length !== nDays) throw new Error('cache incompleto');
      } catch {
        const { url } = urlDiario(segKey, varName, r, iniIso, fimIso);
        const buf = await baixar(url, { timeout: 600000, gzip: true });
        const txt = buf.toString('utf8');
        if (!txt.includes(`${varName}.${varName}[`)) throw new Error(`Resposta OPeNDAP inesperada ${varName} ${segKey} linha ${r.bi}: ${txt.slice(0, 200)}`);
        rows = parseAsciiLinhas(txt, r.nCols);
        if (rows.length !== nDays) throw new Error(`${varName} ${segKey} linha ${r.bi}: ${rows.length} dias, esperado ${nDays}`);
        await fs.writeFile(cache, txt);
      }
      for (let t = 0; t < nDays; t++) {
        const row = rows[t];
        for (const c of r.cells) {
          let v = row[c.off];
          if (!Number.isFinite(v) || v < -900) v = NaN;
          else if (varName === 'tasmax') v = v - 273.15; // K -> °C
          else v = v * 86400; // kg m-2 s-1 -> mm/dia
          out.get(c.id)[t] = v;
        }
      }
      feito++;
      if (feito % 12 === 0 || feito === total) console.log(`  ${varName} ${segKey}: ${feito}/${total} linhas`);
    }
  }
  await Promise.all(Array.from({ length: 3 }, () => worker()));
  return out;
}

// ============================================================
// 3) Funções estatísticas dos indicadores
// ============================================================
// -- SPI (gama por mês calendário) --
function lgamma(x) {
  // Lanczos
  const c = [0.99999999999980993, 676.5203681218851, -1259.1392167224028, 771.32342877765313,
    -176.61502916214059, 12.507343278686905, -0.13857109526572012, 9.9843695780195716e-6, 1.5056327351493116e-7];
  if (x < 0.5) return Math.log(Math.PI / Math.sin(Math.PI * x)) - lgamma(1 - x);
  x -= 1;
  let a = c[0];
  const t = x + 7.5;
  for (let i = 1; i < 9; i++) a += c[i] / (x + i);
  return 0.5 * Math.log(2 * Math.PI) + (x + 0.5) * Math.log(t) - t + Math.log(a);
}
// P(a, x) regularizada (série + fração continuada)
function gammaP(a, x) {
  if (!(x > 0)) return 0;
  if (x < a + 1) {
    let ap = a, sum = 1 / a, del = sum;
    for (let n = 1; n <= 300; n++) {
      ap += 1; del *= x / ap; sum += del;
      if (Math.abs(del) < Math.abs(sum) * 1e-12) break;
    }
    return sum * Math.exp(-x + a * Math.log(x) - lgamma(a));
  }
  // fração continuada de Lentz
  let b = x + 1 - a, c = 1e300, d = 1 / b, h = d;
  for (let i = 1; i <= 300; i++) {
    const an = -i * (i - a);
    b += 2; d = an * d + b; if (Math.abs(d) < 1e-300) d = 1e-300;
    c = b + an / c; if (Math.abs(c) < 1e-300) c = 1e-300;
    d = 1 / d; const del = d * c; h *= del;
    if (Math.abs(del - 1) < 1e-12) break;
  }
  return 1 - Math.exp(-x + a * Math.log(x) - lgamma(a)) * h;
}
// inversa da normal padrão (Acklam)
function invNorm(p) {
  if (!(p > 0)) p = 1e-12;
  if (p >= 1) p = 1 - 1e-12;
  const a = [-3.969683028665376e1, 2.209460984245205e2, -2.759285104469687e2, 1.38357751867269e2, -3.066479806614716e1, 2.506628277459239];
  const b = [-5.447609879822406e1, 1.615858368580409e2, -1.556989798598866e2, 6.680131188771972e1, -1.328068155288572e1];
  const c = [-7.784894002430293e-3, -3.223964580411365e-1, -2.400758277161838, -2.549732539343734, 4.374664141464968, 2.938163982698783];
  const d = [7.784695709041462e-3, 3.224671290700398e-1, 2.445134137142996, 3.754408661907416];
  const pl = 0.02425, ph = 1 - pl;
  let q, r;
  if (p < pl) {
    q = Math.sqrt(-2 * Math.log(p));
    return (((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5]) / ((((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1);
  }
  if (p > ph) {
    q = Math.sqrt(-2 * Math.log(1 - p));
    return -(((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5]) / ((((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1);
  }
  q = p - 0.5; r = q * q;
  return (((((a[0] * r + a[1]) * r + a[2]) * r + a[3]) * r + a[4]) * r + a[5]) * q / (((((b[0] * r + b[1]) * r + b[2]) * r + b[3]) * r + b[4]) * r + 1);
}
// Somas móveis de 12 meses: devolve, para cada mês final t>=11, o total dos 12 meses.
function somas12(mensal) {
  const n = mensal.length;
  const out = new Array(n).fill(null);
  for (let t = 11; t < n; t++) {
    let s = 0, ok = true;
    for (let k = t - 11; k <= t; k++) {
      const v = mensal[k];
      if (!Number.isFinite(v)) { ok = false; break; }
      s += v;
    }
    if (ok) out[t] = s;
  }
  return out;
}
// Ajusta gama por mês calendário aos valores de referência e transforma em SPI.
function ajustarGammaPorMes(mensalRef, anoIni) {
  const n = mensalRef.length;
  const rs = somas12(mensalRef);
  const porMes = Array.from({ length: 12 }, () => []);
  for (let t = 11; t < n; t++) {
    if (rs[t] === null) continue;
    const ano = anoIni + Math.floor(t / 12);
    if (ano < anoIni + 1) continue; // só anos completos após o início (1986–2014)
    porMes[t % 12].push(rs[t]);
  }
  const params = Array.from({ length: 12 }, () => null);
  for (let m = 0; m < 12; m++) {
    const v = porMes[m];
    if (v.length < 10) continue;
    const p0 = v.filter((x) => x <= 0).length / v.length;
    const pos = v.filter((x) => x > 0);
    if (pos.length < 10) continue;
    const media = pos.reduce((s, x) => s + x, 0) / pos.length;
    const lnMedia = pos.reduce((s, x) => s + Math.log(x), 0) / pos.length;
    const A = Math.log(media) - lnMedia;
    if (!(A > 0)) continue;
    const alpha = (1 + Math.sqrt(1 + (4 * A) / 3)) / (4 * A);
    const beta = media / alpha;
    if (!(alpha > 0) || !(beta > 0)) continue;
    params[m] = { alpha, beta, p0, n: v.length };
  }
  return params;
}
function transformarSpi(mensal, anoIni, params) {
  const rs = somas12(mensal);
  const out = [];
  for (let t = 11; t < mensal.length; t++) {
    if (rs[t] === null) continue;
    const p = params[t % 12];
    if (!p) continue;
    let H;
    if (rs[t] <= 0) H = p.p0 * 0.5;
    else H = p.p0 + (1 - p.p0) * gammaP(p.alpha, rs[t] / p.beta);
    H = Math.min(1 - 1e-9, Math.max(1e-9, H));
    out.push(Math.max(-3.09, Math.min(3.09, invNorm(H))));
  }
  return out;
}
function resumoSpi(spis) {
  if (!spis.length) return null;
  const n = spis.length;
  const seco = spis.filter((x) => x <= -1.5).length;
  const chuva = spis.filter((x) => x >= 1.5).length;
  return {
    nMeses: n,
    secoPct: Math.round((100 * seco / n) * 10) / 10,
    chuvaPct: Math.round((100 * chuva / n) * 10) / 10,
    spiMin: Math.round(Math.min(...spis) * 100) / 100,
    spiMax: Math.round(Math.max(...spis) * 100) / 100,
  };
}
function spiDePeriodo(mensal, anoIni, paramsRef) {
  return resumoSpi(transformarSpi(mensal, anoIni, paramsRef));
}

// -- percentil 90 por dia do ano (janela circular de +/-7 dias) --
function calcularLimiares(tmax, dias) {
  const baldes = Array.from({ length: 366 }, () => []);
  for (let k = 0; k < dias.length; k++) {
    const v = tmax[k];
    if (!Number.isFinite(v)) continue;
    baldes[refDoy(dias[k].m, dias[k].d) - 1].push(v);
  }
  const lim = new Float32Array(366).fill(NaN);
  for (let d = 0; d < 366; d++) {
    const vals = [];
    for (let o = -7; o <= 7; o++) {
      const b = baldes[(d + o + 366) % 366];
      for (const v of b) vals.push(v);
    }
    if (vals.length < 30) continue;
    vals.sort((a, b) => a - b);
    const pos = 0.9 * (vals.length - 1);
    const i0 = Math.floor(pos), f = pos - i0;
    lim[d] = vals[i0] + (vals[Math.min(vals.length - 1, i0 + 1)] - vals[i0]) * f;
  }
  return lim;
}

// -- dias secos consecutivos (chuva < 1 mm) e ondas de calor --
function estatDiasSecos(precip, dias) {
  const porAno = new Map();
  const contagem = new Map();
  let run = 0, curAno = null, anoRun = 0;
  for (let k = 0; k < dias.length; k++) {
    const y = dias[k].y;
    if (y !== curAno) { curAno = y; anoRun = 0; }
    contagem.set(y, (contagem.get(y) || 0) + 1);
    const v = precip[k];
    if (Number.isFinite(v) && v < 1) { run++; anoRun = Math.max(anoRun, run); }
    else run = 0;
    if (k === dias.length - 1 || dias[k + 1].y !== y) porAno.set(y, anoRun);
  }
  if (!porAno.size) return null;
  // só anos completos (365/366 dias)
  const completos = [...porAno.entries()].filter(([y]) => contagem.get(y) === (diasNoMes(y, 2) === 29 ? 366 : 365));
  if (!completos.length) return null;
  const maxima = completos.map(([, v]) => v);
  return {
    nAnos: completos.length,
    mediaAnual: Math.round((maxima.reduce((s, v) => s + v, 0) / maxima.length) * 10) / 10,
    maior: Math.max(...maxima),
  };
}
function estatOndasCalor(tmax, dias, limiares) {
  const porAno = new Map();
  const contagem = new Map();
  let run = 0, curAno = null, estado = null;
  const fecharAno = (y) => {
    if (estado) porAno.set(y, { eventos: estado.eventos, dias: estado.dias, maior: estado.maior });
  };
  const fecharRun = () => {
    if (run >= 3 && estado) { estado.eventos++; estado.dias += run; estado.maior = Math.max(estado.maior, run); }
    run = 0;
  };
  for (let k = 0; k < dias.length; k++) {
    const y = dias[k].y;
    if (y !== curAno) { fecharRun(); if (estado) fecharAno(curAno); curAno = y; estado = { eventos: 0, dias: 0, maior: 0 }; }
    contagem.set(y, (contagem.get(y) || 0) + 1);
    const v = tmax[k];
    const th = limiares ? limiares[refDoy(dias[k].m, dias[k].d) - 1] : NaN;
    const acima = Number.isFinite(v) && Number.isFinite(th) && v > th;
    if (acima) run++;
    else fecharRun();
  }
  fecharRun();
  if (estado) fecharAno(curAno);
  if (!porAno.size) return null;
  const completos = [...porAno.entries()].filter(([y]) => contagem.get(y) === (diasNoMes(y, 2) === 29 ? 366 : 365));
  if (!completos.length) return null;
  const n = completos.length;
  return {
    nAnos: n,
    eventosAno: Math.round((completos.reduce((s, [, v]) => s + v.eventos, 0) / n) * 10) / 10,
    diasAno: Math.round((completos.reduce((s, [, v]) => s + v.dias, 0) / n) * 10) / 10,
    maior: Math.max(...completos.map(([, v]) => v.maior)),
  };
}

// ============================================================
// 4) Chuva mensal: CHIRPS (base) e CMIP6 (base e futuros) -> SPI
// ============================================================
console.log('Lendo CHIRPS mensal (cache 1985–2014)...');
const mesesBase = buildMonths(BASE[0], BASE[1]);
const chirpsMensal = new Map(ids.map((id) => [id, new Float64Array(360).fill(NaN)]));
for (let t = 0; t < 360; t++) {
  const mm = `${mesesBase[t].y}-${pad2(mesesBase[t].m)}`;
  const j = JSON.parse(await fs.readFile(path.join(RAW_CHIRPS, `${mm}.json`), 'utf8'));
  for (const id of ids) {
    const v = j.celulas?.[id];
    if (Number.isFinite(v)) chirpsMensal.get(id)[t] = v;
  }
}

function carregarCmipMonthlyPr(periodKey, txt) {
  const p = PERIODOS[periodKey];
  const nLat = 38, nLon = 39;
  const nMonths = (p.fim - p.ini + 1) * 12;
  const meses = buildMonths(p.ini, p.fim);
  const out = new Map(ids.map((id) => [id, new Float64Array(nMonths).fill(NaN)]));
  const porLinha = new Map(linhas.map((r) => [r.bi, r]));
  let t = 0;
  for (const line of txt.split(/\r?\n/)) {
    if (!line.startsWith('[')) continue;
    const bi = t % nLat;
    const tm = Math.floor(t / nLat);
    const r = porLinha.get(bi);
    if (r && tm < nMonths) {
      const vals = line.slice(line.indexOf(',') + 1).split(',');
      const dt = meses[tm];
      const nd = diasNoMes(dt.y, dt.m);
      for (const c of r.cells) {
        const v = Number(vals[c.off + r.jMin]?.trim());
        if (Number.isFinite(v) && v >= 0) out.get(c.id)[tm] = v * 86400 * nd;
      }
    }
    t++;
  }
  return out;
}

console.log('Lendo CMIP6 mensal (pr) para SPI...');
const cmipMensal = {};
for (const pk of ['base', 'h10', 'h20', 'h50']) {
  const txt = await fs.readFile(path.join(RAW_CMIP6_MONTH, CMIP_FILES_MONTH[pk]), 'utf8');
  cmipMensal[pk] = carregarCmipMonthlyPr(pk, txt);
}
// Ajuste de referência do CMIP6 (1986–2014) por célula, para o SPI futuro.
const paramsCmipBase = new Map();
const spiCmipBase = new Map();
for (const id of ids) {
  const params = ajustarGammaPorMes(cmipMensal.base.get(id), PERIODOS.base.ini);
  paramsCmipBase.set(id, params);
  spiCmipBase.set(id, spiDePeriodo(cmipMensal.base.get(id), PERIODOS.base.ini, params));
}
const spiChirpsBase = new Map();
for (const id of ids) {
  const m = chirpsMensal.get(id);
  if (!m.some(Number.isFinite)) { spiChirpsBase.set(id, null); continue; }
  const params = ajustarGammaPorMes(m, PERIODOS.base.ini);
  spiChirpsBase.set(id, spiDePeriodo(m, PERIODOS.base.ini, params));
}

// ============================================================
// 5) Indicadores observados (NASA POWER) por célula
// ============================================================
console.log('Calculando indicadores observados (NASA POWER, 1985–2014)...');
const baseObs = new Map();
for (const id of ids) {
  const { tmax, precip } = powerBase.get(id);
  const lim = calcularLimiares(tmax, baseDays);
  baseObs.set(id, {
    spi12: spiChirpsBase.get(id) ?? null,
    diasSecos: estatDiasSecos(precip, baseDays),
    ondasCalor: estatOndasCalor(tmax, baseDays, lim),
    _limiaresCalor: lim,
  });
}

// ============================================================
// 6) CMIP6 diário: base (limiares + referência) e futuros
// ============================================================
const celulas = {};
for (const id of ids) celulas[id] = { base: null, modeloBase: null, h10: null, h20: null, h50: null };
for (const id of ids) {
  const b = baseObs.get(id);
  celulas[id].base = { spi12: b.spi12, diasSecos: b.diasSecos, ondasCalor: b.ondasCalor };
}

// limiares de calor e linha de base do próprio CMIP6 (1985–2014)
const limiaresCmipBase = new Map();
const modeloBase = new Map();
{
  console.log('CMIP6 diário base (1985–2014): limiares de calor e referência do modelo...');
  const tmaxBaseCmip = new Map(ids.map((id) => [id, new Float32Array(baseDays.length).fill(NaN)]));
  const prBaseCmip = new Map(ids.map((id) => [id, new Float32Array(baseDays.length).fill(NaN)]));
  for (const segKey of PERIODOS.base.segments) {
    const diasSeg = buildDays(SEGMENTOS[segKey].ini, SEGMENTOS[segKey].fim);
    const [t, p] = await Promise.all([carregarSegmentoDiario(segKey, 'tasmax'), carregarSegmentoDiario(segKey, 'pr')]);
    // offset do segmento dentro do período-base
    const off = baseDays.findIndex((d) => d.iso === diasSeg[0].iso);
    for (const id of ids) {
      tmaxBaseCmip.get(id).set(t.get(id), off);
      prBaseCmip.get(id).set(p.get(id), off);
    }
  }
  for (const id of ids) {
    const lim = calcularLimiares(tmaxBaseCmip.get(id), baseDays);
    limiaresCmipBase.set(id, lim);
    modeloBase.set(id, {
      diasSecos: estatDiasSecos(prBaseCmip.get(id), baseDays),
      ondasCalor: estatOndasCalor(tmaxBaseCmip.get(id), baseDays, lim),
    });
  }
}
for (const id of ids) celulas[id].modeloBase = modeloBase.get(id);

for (const pk of ['h10', 'h20', 'h50']) {
  const p = PERIODOS[pk];
  const dias = diasPorPeriodo[pk];
  console.log(`CMIP6 diário futuro ${p.rotulo}...`);
  const tmax = new Map(ids.map((id) => [id, new Float32Array(dias.length).fill(NaN)]));
  const precip = new Map(ids.map((id) => [id, new Float32Array(dias.length).fill(NaN)]));
  for (const segKey of p.segments) {
    const diasSeg = buildDays(SEGMENTOS[segKey].ini, SEGMENTOS[segKey].fim);
    const off = dias.findIndex((d) => d.iso === diasSeg[0].iso);
    const [t, pr] = await Promise.all([carregarSegmentoDiario(segKey, 'tasmax'), carregarSegmentoDiario(segKey, 'pr')]);
    for (const id of ids) {
      tmax.get(id).set(t.get(id), off);
      precip.get(id).set(pr.get(id), off);
    }
  }
  for (const id of ids) {
    const spi = spiDePeriodo(cmipMensal[pk].get(id), p.ini, paramsCmipBase.get(id));
    celulas[id][pk] = {
      spi12: spi,
      diasSecos: estatDiasSecos(precip.get(id), dias),
      ondasCalor: estatOndasCalor(tmax.get(id), dias, limiaresCmipBase.get(id)),
    };
  }
  console.log(`  ${p.rotulo}: indicadores calculados para ${ids.length} células`);
}

// ============================================================
// 7) Gravação
// ============================================================
const out = {
  titulo: 'Eventos extremos por célula e horizonte',
  fonteObservado: 'Temperatura: NASA POWER (reanálise MERRA-2), série diária de T2M_MAX e PRECTOTCORR, 1985–2014, no ponto central da célula (https://power.larc.nasa.gov/api/temporal/daily/point). Chuva: CHIRPS v3.0 mensal (Climate Hazards Center, UCSB), 1985–2014, média dos pixels válidos da área da célula (grade ~125 km).',
  fonteProjetado: 'CMIP6 MRI-ESM2-0 (r1i1p1f1), cenário SSP5-8,5, séries diárias (day) de tasmax e pr e mensais (Amon) de pr, via OPeNDAP do ESGF/NCI — mesmo modelo e cenário dos análogos. A API de projeção do NASA POWER não tem dados para o Brasil.',
  periodoBase: '1985–2014',
  horizontes: { h10: '2026–2035', h20: '2041–2060', h50: '2071–2100' },
  definicoes: {
    spi12: 'SPI-12: índice de precipitação padronizada em 12 meses (somas móveis de 12 meses; distribuição gama ajustada por mês calendário no período de referência 1986–2014). Seca severa ou extrema: SPI-12 ≤ −1,5. Chuva muito acima do normal: SPI-12 ≥ +1,5. Observado com CHIRPS (referência 1986–2014). Projetado com CMIP6, referência do próprio modelo em 1986–2014.',
    diasSecos: 'Maior sequência de dias consecutivos com chuva < 1 mm em cada ano (média anual e maior sequência do período). Observado com NASA POWER; projetado com CMIP6. A mudança projetada é medida em relação ao próprio CMIP6 no período-base 1985–2014 (modeloBase), porque a chuva diária do modelo tem viés em relação à observação.',
    ondasCalor: 'Onda de calor: 3 dias ou mais consecutivos com temperatura máxima acima do percentil 90 do período-base 1985–2014 (janela de ±7 dias em torno de cada dia do ano). Observado com NASA POWER (limiares do NASA POWER); projetado com CMIP6 (limiares do próprio CMIP6 em 1985–2014).',
  },
  nota: 'Indicadores observados (1985–2014) e projetados para o horizonte escolhido. As projeções são de modelo climático (SSP5-8,5) e a grade é de ~125 km; não são previsões de um ano específico. Observado e projetado vêm de fontes diferentes (NASA POWER/CHIRPS x CMIP6 MRI-ESM2-0) e servem para indicar a direção e a ordem de grandeza das mudanças. No caso dos dias secos consecutivos (valor absoluto em dias), a chuva diária do modelo tem viés: por isso a mudança é comparada com o CMIP6 em 1985–2014 (modeloBase).',
  geradoEm: new Date().toISOString(),
  celulas,
};
await fs.writeFile(OUT, JSON.stringify(out));
console.log(`OK: indicadores extremos gravados em ${path.relative(ROOT, OUT)} (${ids.length} células)`);
