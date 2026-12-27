// Coleta a lista oficial de municípios (IBGE) e o centroide/área de cada um.
// Mantém as respostas originais em data/raw/ibge para auditoria e reprocessamento.
import fs from 'node:fs/promises';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '..');
const RAW = path.join(ROOT, 'data', 'raw', 'ibge');
const OUT = path.join(ROOT, 'data', 'municipios.json');
const LOCALIDADES = 'https://servicodados.ibge.gov.br/api/v1/localidades/municipios?view=nivelado';
const META = (id) => `https://servicodados.ibge.gov.br/api/v3/malhas/municipios/${id}/metadados`;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function getJson(url, tries = 4) {
  for (let i = 1; i <= tries; i++) {
    try {
      const res = await fetch(url, { headers: { 'User-Agent': 'GeoClima-Analogos/0.1' } });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return await res.json();
    } catch (err) {
      if (i === tries) throw err;
      await sleep(400 * 2 ** i);
    }
  }
}

async function mapLimit(items, limit, fn) {
  let next = 0;
  let done = 0;
  const total = items.length;
  async function worker() {
    while (true) {
      const i = next++;
      if (i >= total) return;
      await fn(items[i], i);
      done++;
      if (done % 250 === 0) console.log(`  ${done}/${total}`);
    }
  }
  await Promise.all(Array.from({ length: limit }, worker));
}

await fs.mkdir(RAW, { recursive: true });

console.log('Baixando lista de municípios do IBGE...');
const rawList = await getJson(LOCALIDADES);
await fs.writeFile(path.join(RAW, 'localidades-municipios.json'), JSON.stringify(rawList));
console.log(`  ${rawList.length} municípios recebidos`);

const base = rawList.map((m) => ({
  codigo: String(m['municipio-id']),
  nome: m['municipio-nome'],
  uf: m['UF-sigla'],
  ufNome: m['UF-nome'],
  regiao: m['regiao-nome'],
}));
console.log(`${base.length} municípios na lista oficial do IBGE (a base oficial historicamente tem 5.570; municípios novos podem aparecer antes da malha)`);

console.log('Baixando centroide e área de cada município...');
const problemas = [];
await mapLimit(base, 12, async (m) => {
  const file = path.join(RAW, `meta-${m.codigo}.json`);
  let meta;
  try {
    meta = JSON.parse(await fs.readFile(file, 'utf8'));
  } catch {
    try {
      const data = await getJson(META(m.codigo), 3);
      meta = Array.isArray(data) ? data[0] : data;
      await fs.writeFile(file, JSON.stringify(meta));
    } catch (err) {
      problemas.push({ codigo: m.codigo, nome: m.nome, uf: m.uf, erro: err.message });
      return;
    }
  }
  const c = meta?.centroide;
  if (c && Number.isFinite(c.latitude) && Number.isFinite(c.longitude)) {
    m.lat = c.latitude;
    m.lon = c.longitude;
    m.areaKm2 = meta.area?.dimensao ? Number(meta.area.dimensao) : null;
  } else {
    problemas.push({ codigo: m.codigo, nome: m.nome, uf: m.uf, erro: 'sem centroide no metadado' });
  }
});

// Municípios sem centroide ficam registrados sem lat/lon (não inventamos coordenadas).
await fs.writeFile(OUT, JSON.stringify({
  fonte: 'IBGE — localidades e malhas (metadados)',
  coletadoEm: new Date().toISOString(),
  semCentroide: problemas,
  municipios: base,
}));
const ok = base.filter((m) => Number.isFinite(m.lat) && Number.isFinite(m.lon));
if (problemas.length) console.warn(`AVISO: ${problemas.length} município(s) sem centroide: ${problemas.map((p) => `${p.codigo} ${p.nome}/${p.uf} (${p.erro})`).join('; ')}`);
console.log(`OK: ${base.length} municípios gravados (${ok.length} com coordenadas) em ${path.relative(ROOT, OUT)}`);
