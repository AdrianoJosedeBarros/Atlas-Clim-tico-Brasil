// El Niño / La Niña na climatologia observada (1985–2014) por célula.
// Índice ONI (Oceanic Niño Index) da NOAA CPC/PSL: média móvel de 3 meses da
// anomalia de temperatura da superfície do mar em Niño 3.4.
// Classificação por evento forte/contínuo (em vez do DJF de todos os anos):
//   El Niño forte: ONI >= +1,0 °C em pelo menos 4 estações móveis consecutivas (~6 meses);
//   La Niña forte: ONI <= -1,0 °C em pelo menos 4 estações móveis consecutivas (~6 meses);
//   o ano do evento é o do DJF (dez–fev) em que o evento amadurece: o ano do pico
//   se o pico já é um DJF; senão o ano seguinte (ex.: pico em NDJ 1997 -> evento 1998).
//   Os demais anos (neutros ou de evento fraco/moderado) não entram na comparação.
//
// Dados climáticos observados, 1985–2014, por célula (grade do modelo, ~125 km):
// - Temperatura (média, máxima, mínima): NASA POWER (reanálise MERRA-2),
//   médias mensais T2M, T2M_MAX e T2M_MIN no ponto central da célula.
//   Respostas originais em data/raw/enso/power/.
// - Chuva: CHIRPS v3.0 (Climate Hazards Center, UCSB) — observação por satélite
//   e estações, 0,05°, recorte América Latina/Caribe, total mensal (mm).
//   Média dos pixels válidos dentro da caixa de 1,125° da célula (a célula do
//   modelo). Rasters GeoTIFF mensais LZW (Float32, 1720×1900) baixados de
//   https://data.chc.ucsb.edu/products/CHIRPS/v3.0/monthly/latam/tifs/
//   e amostrados na hora; a amostra por célula e mês fica em
//   data/raw/enso/chirps/AAAA-MM.json (os rasters não são guardados: ~1,5 GB).
// Saída: data/enso.json
import fs from 'node:fs/promises';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '..');
const RAW_ENSO = path.join(ROOT, 'data', 'raw', 'enso');
const RAW_POWER = path.join(RAW_ENSO, 'power');
const RAW_CHIRPS = path.join(RAW_ENSO, 'chirps');
const PERFIS = path.join(ROOT, 'data', 'perfis.json');
const MAPA = path.join(ROOT, 'data', 'mapa-celulas.json');
const OUT = path.join(ROOT, 'data', 'enso.json');

const ONI_URL = 'https://psl.noaa.gov/data/correlation/oni.data';
const POWER_URL = 'https://power.larc.nasa.gov/api/temporal/monthly/point';
const CHIRPS_BASE = 'https://data.chc.ucsb.edu/products/CHIRPS/v3.0/monthly/latam/tifs/';
const ANO0 = 1985;
const ANO1 = 2014;

await fs.mkdir(RAW_POWER, { recursive: true });
await fs.mkdir(RAW_CHIRPS, { recursive: true });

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
// Eventos fortes: sequências consecutivas da série de estações (DJF..NDJ de cada ano) com ONI
// >= +1,0 °C (El Niño) ou <= -1,0 °C (La Niña) por pelo menos 4 estações (~6 meses).
const limiarForte = 1.0;
const minEstacoes = 4;
const ESTACOES = ['DJF', 'JFM', 'FMA', 'MAM', 'AMJ', 'MJJ', 'JJA', 'JAS', 'ASO', 'SON', 'OND', 'NDJ'];
const serieOni = [];
for (const [ano, vals] of oniPorAno) {
  for (let k = 0; k < 12; k++) if (vals[k] > -9) serieOni.push({ ano, estacao: ESTACOES[k], v: vals[k] });
}
serieOni.sort((a, b) => a.ano - b.ano || ESTACOES.indexOf(a.estacao) - ESTACOES.indexOf(b.estacao));

function eventosFortes(sinal) {
  const out = [];
  let cur = null;
  for (const o of serieOni) {
    const dentro = sinal > 0 ? o.v >= limiarForte : o.v <= -limiarForte;
    if (!dentro) {
      if (cur && cur.len >= minEstacoes) out.push(cur);
      cur = null;
      continue;
    }
    if (!cur) cur = { inicio: o, fim: o, len: 0, pico: o };
    cur.len++;
    cur.fim = o;
    if (sinal > 0 ? o.v > cur.pico.v : o.v < cur.pico.v) cur.pico = o;
  }
  if (cur && cur.len >= minEstacoes) out.push(cur);
  // Só eventos cujo pico cai no período 1985–2014.
  return out.filter((e) => e.pico.ano >= ANO0 && e.pico.ano <= ANO1);
}

// Ano do evento: o do DJF (dez–fev) em que o evento atinge o pico/maturidade.
const anoDoEvento = (e) => (e.pico.estacao === 'DJF' ? e.pico.ano : e.pico.ano + 1);
const eventos = { elNino: eventosFortes(1), laNina: eventosFortes(-1) };
const descreverEvento = (e) => ({
  ano: anoDoEvento(e),
  picoC: e.pico.v,
  picoEstacao: `${e.pico.estacao} ${e.pico.ano}`,
  estacoesConsecutivas: e.len,
  mesesAproximados: e.len + 2,
  inicio: `${e.inicio.estacao} ${e.inicio.ano}`,
  fim: `${e.fim.estacao} ${e.fim.ano}`,
});
const eventosNoPeriodo = {
  elNino: eventos.elNino.map(descreverEvento).filter((e) => e.ano >= ANO0 && e.ano <= ANO1),
  laNina: eventos.laNina.map(descreverEvento).filter((e) => e.ano >= ANO0 && e.ano <= ANO1),
};
const anos = { elNino: [], laNina: [], neutro: [] };
for (const e of eventosNoPeriodo.elNino) if (!anos.elNino.includes(e.ano)) anos.elNino.push(e.ano);
for (const e of eventosNoPeriodo.laNina) if (!anos.laNina.includes(e.ano)) anos.laNina.push(e.ano);
for (const l of [anos.elNino, anos.laNina]) l.sort((a, b) => a - b);
for (let a = ANO0; a <= ANO1; a++) if (!anos.elNino.includes(a) && !anos.laNina.includes(a)) anos.neutro.push(a);
console.log(`ONI forte: El Niño ${anos.elNino.join(', ')} (${eventosNoPeriodo.elNino.length} evento(s))`);
console.log(`ONI forte: La Niña ${anos.laNina.join(', ')} (${eventosNoPeriodo.laNina.length} evento(s))`);
console.log(`ONI forte: ${anos.neutro.length} anos sem evento forte (neutros ou eventos fracos/moderados)`);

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

// 3) CHIRPS v3.0 (chuva observada): total mensal por célula.
// Leitor mínimo de GeoTIFF: little-endian, 1 strip por linha, LZW, Float32.
function lzwTiff(data, expected) {
  const out = new Uint8Array(expected);
  const prefix = new Int16Array(4096);
  const suffix = new Uint8Array(4096);
  const stack = new Uint8Array(4096);
  let op = 0, bitPos = 0, codeSize = 9, next = 258;
  const reset = () => {
    for (let i = 0; i < 256; i++) { prefix[i] = -1; suffix[i] = i; }
    next = 258; codeSize = 9;
  };
  reset();
  let old = -1, first = 0;
  const totalBits = data.length * 8;
  while (bitPos + codeSize <= totalBits) {
    let code = 0;
    for (let i = 0; i < codeSize; i++) {
      code = (code << 1) | ((data[bitPos >> 3] >> (7 - (bitPos & 7))) & 1);
      bitPos++;
    }
    if (code === 256) { reset(); old = -1; continue; }
    if (code === 257) break;
    let inCode = code;
    let sp = 0;
    if (code >= next) {
      if (old < 0) throw new Error('LZW inválido (início sem código)');
      stack[sp++] = first;
      inCode = old;
    }
    while (inCode >= 0) { stack[sp++] = suffix[inCode]; inCode = prefix[inCode]; }
    first = stack[sp - 1];
    while (sp > 0 && op < expected) out[op++] = stack[--sp];
    if (old >= 0 && next < 4096) { prefix[next] = old; suffix[next] = first; next++; }
    old = code;
    if (next === 511) codeSize = 10;
    else if (next === 1023) codeSize = 11;
    else if (next === 2047) codeSize = 12;
    if (op >= expected) break;
  }
  if (op < expected) throw new Error(`LZW incompleto: ${op}/${expected} bytes`);
  return out;
}

function lerTiff(buf) {
  const le = buf.toString('ascii', 0, 2) === 'II';
  if (!le) throw new Error('TIFF big-endian não suportado');
  const u16 = (o) => buf.readUInt16LE(o);
  const u32 = (o) => buf.readUInt32LE(o);
  const f64 = (o) => buf.readDoubleLE(o);
  const SIZES = { 1: 1, 2: 1, 3: 2, 4: 4, 5: 8, 12: 8 };
  const ifd = u32(4);
  const cnt = u16(ifd);
  const tags = new Map();
  for (let i = 0; i < cnt; i++) {
    const o = ifd + 2 + i * 12;
    const tag = u16(o), type = u16(o + 2), count = u32(o + 4);
    const size = (SIZES[type] || 1) * count;
    const vo = size <= 4 ? o + 8 : u32(o + 8);
    tags.set(tag, { type, count, vo });
  }
  const num = (tag, k = 0) => {
    const t = tags.get(tag);
    if (!t) return undefined;
    const p = t.vo + k * (SIZES[t.type] || 1);
    if (t.type === 3) return u16(p);
    if (t.type === 4) return u32(p);
    if (t.type === 12) return f64(p);
    return undefined;
  };
  const arr = (tag, type) => {
    const t = tags.get(tag);
    const out = new Array(t.count);
    for (let k = 0; k < t.count; k++) out[k] = type === 4 ? u32(t.vo + k * 4) : u16(t.vo + k * 2);
    return out;
  };
  const W = num(256), H = num(257);
  if (num(258) !== 32 || num(259) !== 5 || num(339) !== 3) throw new Error('TIFF fora do formato esperado (Float32/LZW)');
  if (num(278) !== 1) throw new Error('TIFF fora do formato esperado (1 linha por strip)');
  const offs = arr(273, 4), counts = arr(279, 4);
  const sx = num(33550, 0), sy = num(33550, 1);
  const lon0 = num(33922, 3), lat0 = num(33922, 4);
  return { W, H, sx, sy, lon0, lat0, offs, counts, buf };
}

function amostrarLinha(t, row) {
  const bytes = lzwTiff(t.buf.subarray(t.offs[row], t.offs[row] + t.counts[row]), t.W * 4);
  return new Float32Array(bytes.buffer, bytes.byteOffset, t.W);
}

// Caixa da célula (±0,5625°, grade de 1,125°) em pixels do CHIRPS (0,05°).
const MEIA_CELULA = 1.125 / 2;
const VALIDO_MIN = -900; // nodata do CHIRPS = -9999
const TEMPLATE = { W: 1720, H: 1900, sx: 0.05, lon0: -120, lat0: 35 };
const px = (lon) => Math.floor((lon - TEMPLATE.lon0) / TEMPLATE.sx);
const py = (lat) => Math.floor((TEMPLATE.lat0 - lat) / TEMPLATE.sx);
const caixas = new Map(); // id -> {x0,x1,y0,y1}
const porLinha = new Map(); // linha -> [{id,x0,x1}]
for (const id of ids) {
  const { lat, lon } = perfis[id];
  const x0 = Math.max(0, px(lon - MEIA_CELULA)), x1 = Math.min(TEMPLATE.W - 1, px(lon + MEIA_CELULA));
  const y0 = Math.max(0, py(lat + MEIA_CELULA)), y1 = Math.min(TEMPLATE.H - 1, py(lat - MEIA_CELULA));
  caixas.set(id, { x0, x1, y0, y1 });
  for (let y = y0; y <= y1; y++) {
    if (!porLinha.has(y)) porLinha.set(y, []);
    porLinha.get(y).push({ id, x0, x1 });
  }
}
const linhasNecessarias = [...porLinha.keys()].sort((a, b) => a - b);
console.log(`CHIRPS: ${ids.length} células, ${linhasNecessarias.length} linhas por mês. Baixando 1985–2014...`);

async function chirpsBaixar(ano, mes) {
  const url = `${CHIRPS_BASE}chirps-v3.0.${ano}.${String(mes).padStart(2, '0')}.tif`;
  for (let i = 1; i <= 5; i++) {
    try {
      const res = await fetch(url, { headers: { 'User-Agent': 'GeoClima-Analogos/0.1' }, signal: AbortSignal.timeout(120000) });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return Buffer.from(await res.arrayBuffer());
    } catch (err) {
      if (i === 5) throw new Error(`CHIRPS ${ano}-${mes}: ${err.message}`);
      await sleep(3000 * i);
    }
  }
}

async function chirpsMes(ano, mes) {
  const cache = path.join(RAW_CHIRPS, `${ano}-${String(mes).padStart(2, '0')}.json`);
  try {
    const j = JSON.parse(await fs.readFile(cache, 'utf8'));
    if (j && j.celulas && Object.keys(j.celulas).length === ids.length) return j.celulas;
  } catch { /* processa abaixo */ }
  const t = lerTiff(await chirpsBaixar(ano, mes));
  if (t.W !== TEMPLATE.W || t.H !== TEMPLATE.H) throw new Error(`CHIRPS ${ano}-${mes}: grade ${t.W}x${t.H} inesperada`);
  const soma = new Map(), n = new Map();
  for (const id of ids) { soma.set(id, 0); n.set(id, 0); }
  for (const row of linhasNecessarias) {
    const linha = amostrarLinha(t, row);
    for (const { id, x0, x1 } of porLinha.get(row)) {
      let s = 0, c = 0;
      for (let x = x0; x <= x1; x++) {
        const v = linha[x];
        if (Number.isFinite(v) && v > VALIDO_MIN && v < 5000) { s += v; c++; }
      }
      soma.set(id, soma.get(id) + s);
      n.set(id, n.get(id) + c);
    }
  }
  const celulas = {};
  for (const id of ids) celulas[id] = n.get(id) > 0 ? Math.round((soma.get(id) / n.get(id)) * 100) / 100 : null;
  await fs.writeFile(cache, JSON.stringify({ mes: `${ano}-${String(mes).padStart(2, '0')}`, unidade: 'mm/mês', celulas }));
  return celulas;
}

// Chuva mensal CHIRPS por célula -> anual (mm).
const chuvaMensal = new Map(ids.map((id) => [id, {}]));
let minValidos = ids.length;
for (let ano = ANO0; ano <= ANO1; ano++) {
  for (let mes = 1; mes <= 12; mes++) {
    const c = await chirpsMes(ano, mes);
    let validos = 0;
    for (const id of ids) {
      if (c[id] !== null && c[id] !== undefined) { chuvaMensal.get(id)[`${ano}-${String(mes).padStart(2, '0')}`] = c[id]; validos++; }
    }
    minValidos = Math.min(minValidos, validos);
    if (mes === 1) console.log(`  ${ano}-01: ${validos}/${ids.length} células com chuva`);
  }
  if ((ano - ANO0) % 5 === 4) console.log(`  CHIRPS ${ano} concluído`);
}
console.log(`CHIRPS: no pior mês, ${minValidos}/${ids.length} células com chuva (1985–2014).`);

// 4) Anuais por célula e anomalias por fase.
const diasNoMes = (ano, mes) => new Date(Date.UTC(ano, mes, 0)).getUTCDate();
const r1 = (x) => Math.round(x * 10) / 10;
const r0 = (x) => Math.round(x);

function tempAnual(j) {
  const p = j.properties.parameter;
  const porAno = new Map();
  for (let ano = ANO0; ano <= ANO1; ano++) {
    let t = 0, tx = 0, tn = 0, n = 0;
    for (let mes = 1; mes <= 12; mes++) {
      const k = `${ano}${String(mes).padStart(2, '0')}`;
      const v = p.T2M?.[k], vx = p.T2M_MAX?.[k], vn = p.T2M_MIN?.[k];
      if (![v, vx, vn].every((x) => Number.isFinite(x) && x > -900)) continue;
      t += v; tx += vx; tn += vn; n++;
    }
    if (n !== 12) continue;
    porAno.set(ano, { tmax: tx / 12, tmin: tn / 12, temp: t / 12 });
  }
  return porAno;
}

function chuvaAnual(mensal) {
  const porAno = new Map();
  for (let ano = ANO0; ano <= ANO1; ano++) {
    let s = 0, n = 0;
    for (let mes = 1; mes <= 12; mes++) {
      const v = mensal[`${ano}-${String(mes).padStart(2, '0')}`];
      if (Number.isFinite(v)) { s += v; n++; }
    }
    if (n === 12) porAno.set(ano, s);
  }
  return porAno;
}

function anomaliaTemp(idx, listaAnos) {
  let tmax = 0, tmin = 0, temp = 0, n = 0;
  for (const a of listaAnos) {
    const y = idx.get(a);
    if (!y) continue;
    tmax += y.tmax; tmin += y.tmin; temp += y.temp; n++;
  }
  if (!n) return null;
  return { tmax: tmax / n, tmin: tmin / n, temp: temp / n, n };
}

function anomaliaChuva(idx, listaAnos) {
  let s = 0, n = 0;
  for (const a of listaAnos) {
    const y = idx.get(a);
    if (y === undefined) continue;
    s += y; n++;
  }
  if (!n) return null;
  return { precip: s / n, n };
}

const TODOS_ANOS = [...Array(ANO1 - ANO0 + 1).keys()].map((i) => ANO0 + i);
const celulas = {};
let semDados = 0;
for (const id of ids) {
  const tAno = tempAnual(brutos.get(id));
  const cAno = chuvaAnual(chuvaMensal.get(id));
  // Temperatura é obrigatória; chuva pode faltar (ex.: célula sobre o oceano — sem dado, não se inventa).
  if (tAno.size < ANO1 - ANO0 + 1) {
    semDados++;
    celulas[id] = { base: null, elNino: null, laNina: null, neutro: null };
    continue;
  }
  const baseT = anomaliaTemp(tAno, TODOS_ANOS);
  const baseC = cAno.size === ANO1 - ANO0 + 1 ? anomaliaChuva(cAno, TODOS_ANOS) : null;
  const calc = (lista) => {
    const a = anomaliaTemp(tAno, lista);
    if (!a) return null;
    const c = baseC ? anomaliaChuva(cAno, lista) : null;
    return {
      tempMediaC: r1(a.temp - baseT.temp),
      tmaxC: r1(a.tmax - baseT.tmax),
      tminC: r1(a.tmin - baseT.tmin),
      precipPct: c ? r0((c.precip / baseC.precip - 1) * 100) : null,
    };
  };
  celulas[id] = {
    base: { tempMediaC: r1(baseT.temp), precipAnualMm: baseC ? r0(baseC.precip) : null, nAnos: baseT.n, nAnosChuva: baseC ? baseC.n : null },
    elNino: calc(anos.elNino),
    laNina: calc(anos.laNina),
    neutro: calc(anos.neutro),
  };
}
if (semDados) console.warn(`AVISO: ${semDados} células sem série completa de 1985–2014`);
const semChuva = ids.filter((id) => celulas[id].base && celulas[id].base.precipAnualMm === null);
if (semChuva.length) console.warn(`AVISO: ${semChuva.length} célula(s) sem chuva CHIRPS (ex.: célula sobre o oceano): ${semChuva.join(', ')}`);

await fs.writeFile(OUT, JSON.stringify({
  fonte: 'ONI (Oceanic Niño Index) — NOAA CPC/PSL (https://psl.noaa.gov/data/correlation/oni.data)',
  fonteClima: 'Temperatura: NASA POWER (reanálise MERRA-2): médias mensais observadas de T2M, T2M_MAX e T2M_MIN, 1985–2014, no ponto central de cada célula. Chuva: CHIRPS v3.0 (Climate Hazards Center, UCSB; observação por satélite e estações, resolução 0,05°): total mensal de 1985–2014, média dos pixels válidos da área da célula (grade de 1,125°, ~125 km).',
  fonteClimaTemperatura: 'NASA POWER (reanálise MERRA-2): T2M, T2M_MAX, T2M_MIN — médias mensais observadas 1985–2014, no ponto central da célula',
  fonteClimaChuva: 'CHIRPS v3.0 (Climate Hazards Center, UCSB) — observação por satélite e estações, resolução 0,05°, total mensal; média da área da célula (1,125°) — https://data.chc.ucsb.edu/products/CHIRPS/v3.0/monthly/latam/tifs/',
  indice: 'ONI: anomalia de TSM em Niño 3.4, média móvel de 3 meses (estações DJF a NDJ de cada ano).',
  metodo: 'Evento forte: ONI >= +1,0 °C (El Niño) ou <= -1,0 °C (La Niña) em pelo menos 4 estações móveis consecutivas (cerca de 6 meses). O ano do evento é o do DJF (dez–fev) em que ele amadurece: o ano do pico, se o pico já é um DJF; senão o ano seguinte (ex.: pico em NDJ 1997 -> evento 1998). Anos neutros ou de evento fraco/moderado (ONI entre -1,0 e +1,0 °C, ou por menos de 4 estações) não entram na comparação. Anomalias calculadas em relação à média de 1985–2014: temperatura com NASA POWER (MERRA-2) no ponto central da célula; chuva com CHIRPS v3.0, média dos pixels válidos da área da célula.',
  limiarForteC: limiarForte,
  minEstacoesConsecutivas: minEstacoes,
  minMesesAproximados: minEstacoes + 2,
  periodo: '1985–2014',
  anos: {
    elNino: anos.elNino,
    laNina: anos.laNina,
    neutro: anos.neutro,
    eventos: eventosNoPeriodo,
  },
  nota: 'As anomalias são históricas e observadas (1985–2014) e mostram como o clima local costuma responder a cada fase. O análogo futuro usa a climatologia média de longo prazo e NÃO inclui evento individual de El Niño ou La Niña.',
  geradoEm: new Date().toISOString(),
  celulas,
}));
console.log(`OK: ENOS gravado em ${path.relative(ROOT, OUT)} (${ids.length} células)`);
