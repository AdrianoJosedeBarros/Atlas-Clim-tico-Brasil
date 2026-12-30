// Índice de vulnerabilidade climática municipal (painel de governança, item 13).
//
// Junta a exposição climática já calculada pelo app (data/extremos.json,
// data/alertas.json, data/perfis.json) com dados oficiais de vulnerabilidade
// do IBGE, baixados da API pública de agregados:
//   - Censo Demográfico 2022 (Universo): população, envelhecimento,
//     alfabetização, cor/raça, água, esgoto, lixo, paredes e favelas;
//   - Pesquisa de Informações Básicas Municipais (MUNIC 2021): Plano Diretor,
//     instrumento de gestão de riscos e desastres, Conselho Municipal de Meio
//     Ambiente e legislação/instrumento de gestão ambiental.
//
// Método: cada indicador vira percentil nacional (0 a 100; 100 = pior).
// Dimensões:
//   exposição climática (30%)  - percentil de alerta, ΔT média, dias de calor,
//                                meses de seca severa e de chuva muito acima do normal;
//   social (25%)               - analfabetismo, envelhecimento, % preta+parda, favelas
//                                e rendimento domiciliar per capita (invertido:
//                                maior renda = menor vulnerabilidade);
//   habitação e saneamento (25%) - % sem água de rede, esgoto inadequado,
//                                lixo sem coleta, paredes precárias;
//   capacidade institucional (20%) - 100 × (1 − média de Plano Diretor,
//                                gestão de riscos, Conselho de Meio Ambiente e
//                                legislação ambiental).
// O índice final é a média ponderada (100 = mais vulnerável). Classes: Baixa
// (<40), Média (40–<60), Alta (60–<75) e Muito alta (>=75).
//
// Saída: data/vulnerabilidade.json
import fs from 'node:fs/promises';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '..');
const OUT = path.join(ROOT, 'data', 'vulnerabilidade.json');
const CACHE = path.join(ROOT, 'data', 'raw', 'ibge-vulnerabilidade.json');
const API = 'https://servicodados.ibge.gov.br/api/v3/agregados';
const FORCE = process.argv.includes('--force');

const ler = async (rel) => JSON.parse(await fs.readFile(path.join(ROOT, rel), 'utf8'));
const round1 = (v) => (Number.isFinite(v) ? Math.round(v * 10) / 10 : null);

const { municipios } = await ler('data/municipios.json');
const mapaCelulas = (await ler('data/mapa-celulas.json')).celulas ?? {};
const perfis = await ler('data/perfis.json');
const extremos = await ler('data/extremos.json');
const alertas = await ler('data/alertas.json');

// ---------- Coleta IBGE (com cache em data/raw) ----------
const FONTES = [
  {
    id: 'censo', nome: 'IBGE — Censo Demográfico 2022 (Universo)', ano: '2022',
    agregados: [
      { k: 'populacao', url: '/9514/periodos/2022/variaveis/93?localidades=N6[all]&classificacao=2[6794]|287[100362]|286[113635]' },
      { k: 'envelhecimento', url: '/9515/periodos/2022/variaveis/10612?localidades=N6[all]' },
      { k: 'alfabetizacao', url: '/9543/periodos/2022/variaveis/2513?localidades=N6[all]&classificacao=2[6794]|86[95251]|287[100362]' },
      { k: 'racaPP', url: '/9605/periodos/2022/variaveis/93?localidades=N6[all]&classificacao=86[2777,2779]' },
      { k: 'domicilios', url: '/9804/periodos/2022/variaveis/381?localidades=N6[all]&classificacao=1821[72129,72153]|2661[32776]' },
      { k: 'esgoto', url: '/9812/periodos/2022/variaveis/381?localidades=N6[all]&classificacao=458[72117]|11558[46290,46292]|2661[32776]' },
      { k: 'lixo', url: '/9814/periodos/2022/variaveis/381?localidades=N6[all]&classificacao=67[10972,72120,72121]|2661[32776]' },
      { k: 'paredes', url: '/9928/periodos/2022/variaveis/381?localidades=N6[all]&classificacao=137[13233,73074,73075,73076,2876,13226]|63[95826]|125[2932]' },
      { k: 'favela', url: '/9887/periodos/2022/variaveis/1009612?localidades=N6[all]&classificacao=3[59993]' },
      { k: 'renda', url: '/10295/periodos/2022/variaveis/13431?localidades=N6[all]&classificacao=2[6794]|86[95251]|58[95253]' },
    ],
  },
  {
    id: 'munic', nome: 'IBGE — Pesquisa de Informações Básicas Municipais (MUNIC 2020/2021)', ano: '2021',
    agregados: [
      { k: 'planoDiretor', url: '/5882/periodos/2021/variaveis/603?localidades=N6[all]&classificacao=12446[47692]|1480[58279]', ano: '2021' },
      { k: 'gestaoRisco', url: '/8540/periodos/2020/variaveis/603?localidades=N6[all]&classificacao=1235[51165]|12446[47692]', ano: '2020' },
      { k: 'conselhoMA', url: '/8436/periodos/2020/variaveis/11234?localidades=N6[all]&classificacao=1164[50632]|1165[50636]|12446[47692]', ano: '2020' },
      { k: 'legislacaoAmb', url: '/8487/periodos/2020/variaveis/603?localidades=N6[all]&classificacao=1169[50657]|12446[47692]|1170[57596]', ano: '2020' },
    ],
  },
];

async function baixarAgregado(url, tentativas = 3) {
  let ultimo;
  for (let i = 0; i < tentativas; i++) {
    try {
      const r = await fetch(API + url, { signal: AbortSignal.timeout(120000), headers: { Accept: 'application/json' } });
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      return await r.json();
    } catch (e) {
      ultimo = e;
      await new Promise((ok) => setTimeout(ok, 1500 * (i + 1)));
    }
  }
  throw ultimo;
}

// Converte a resposta da API em { codigo: { "classificacao_categoria": valor } }.
function extrair(json, ano) {
  const out = {};
  for (const bloco of json) {
    for (const res of bloco.resultados || []) {
      const cats = {};
      for (const c of res.classificacoes || []) {
        const id = Object.keys(c.categoria || {})[0];
        if (id) cats[c.id] = id;
      }
      for (const s of res.series || []) {
        const raw = s.serie?.[ano];
        if (raw == null || raw === '') continue;
        const cod = s.localidade.id;
        out[cod] ||= {};
        const chave = Object.values(cats).length ? Object.entries(cats).map(([k, v]) => `${k}_${v}`).join('|') : 'valor';
        // "..." = não existe/não se aplica (ex.: município sem favela) → conta como zero.
        const num = raw === '...' ? 0 : Number(String(raw).replace(',', '.'));
        if (!Number.isFinite(num)) continue;
        out[cod][chave] = num;
      }
    }
  }
  return out;
}

let cache = null;
try { cache = JSON.parse(await fs.readFile(CACHE, 'utf8')); } catch (e) {}
if (!cache || !cache.agregados || FORCE) {
  cache = { coletadoEm: new Date().toISOString(), agregados: {} };
}
const faltando = FONTES.flatMap((f) => f.agregados.filter((a) => !cache.agregados[a.k]).map((a) => ({ ...a, ano: a.ano || f.ano })));
if (faltando.length) {
  console.log('Baixando dados oficiais do IBGE (Censo 2022 e MUNIC 2021)...');
  for (const a of faltando) {
    process.stdout.write(`  ${a.k}... `);
    const json = await baixarAgregado(a.url);
    cache.agregados[a.k] = extrair(json, a.ano);
    console.log(`${Object.keys(cache.agregados[a.k]).length} municípios`);
  }
  cache.coletadoEm = new Date().toISOString();
  await fs.mkdir(path.dirname(CACHE), { recursive: true });
  await fs.writeFile(CACHE, JSON.stringify(cache));
  console.log(`Cache: ${path.relative(ROOT, CACHE)}`);
} else {
  console.log('Usando cache do IBGE em data/raw (use --force para baixar de novo).');
}
const A = cache.agregados;

const val = (k, cod) => A[k]?.[cod] ?? {};
const somaChaves = (obj, prefixo) => Object.entries(obj).filter(([k]) => k.includes(prefixo)).reduce((s, [, v]) => s + v, 0);
// As chaves guardam todas as classificações da linha (ex.: "1821_72129|2661_32776");
// pick procura a categoria dentro de qualquer segmento.
const pick = (obj, alvo) => {
  for (const [k, v] of Object.entries(obj)) {
    if (k === alvo || k.split('|').includes(alvo)) return v;
  }
  return undefined;
};
const temChave = (obj, chave) => pick(obj, chave) !== undefined;

// Indicadores por município (valores reais; null quando a fonte não informa).
function indicadoresDe(cod) {
  const pop = Object.values(val('populacao', cod))[0] ?? null;
  const envelhecimento = Object.values(val('envelhecimento', cod))[0] ?? null;
  const alfab = Object.values(val('alfabetizacao', cod))[0] ?? null;
  const analfabetismo = Number.isFinite(alfab) ? round1(100 - alfab) : null;

  const rp = val('racaPP', cod);
  const racaPP = pop > 0 && Object.keys(rp).length ? round1((somaChaves(rp, '86_') / pop) * 100) : null;

  const dom = val('domicilios', cod);
  const domTotal = pick(dom, '1821_72129') ?? null;
  const semLigacao = pick(dom, '1821_72153') ?? null;
  const semAgua = domTotal > 0 && Number.isFinite(semLigacao) ? round1((semLigacao / domTotal) * 100) : null;

  const esg = val('esgoto', cod);
  const esgTotal = pick(esg, '11558_46292') ?? null;
  const esgAdequado = pick(esg, '11558_46290') ?? null;
  const esgotoInad = esgTotal > 0 && Number.isFinite(esgAdequado) ? round1(((esgTotal - esgAdequado) / esgTotal) * 100) : null;

  const lx = val('lixo', cod);
  const lxTotal = pick(lx, '67_10972') ?? null;
  const lxColetado = (pick(lx, '67_72120') ?? 0) + (pick(lx, '67_72121') ?? 0);
  const lixoInad = lxTotal > 0 && temChave(lx, '67_72120') ? round1(((lxTotal - lxColetado) / lxTotal) * 100) : null;

  const par = val('paredes', cod);
  const parTotal = pick(par, '137_13233') ?? null;
  const parInad = ['137_73074', '137_73075', '137_73076', '137_2876', '137_13226'].reduce((s, k) => s + (pick(par, k) ?? 0), 0);
  const paredeInad = parTotal > 0 && temChave(par, '137_73074') ? round1((parInad / parTotal) * 100) : null;

  const fav = val('favela', cod);
  const favela = Object.keys(fav).length ? round1(pick(fav, '3_59993') ?? 0) : 0;

  const ren = val('renda', cod);
  const renda = Object.values(ren)[0] ?? null;

  const sim = (o, chave) => (Object.keys(o).length ? (Number(pick(o, chave)) === 1 ? 1 : 0) : null);
  const planoDiretor = sim(val('planoDiretor', cod), '1480_58279');
  const gestaoRisco = sim(val('gestaoRisco', cod), '1235_51165');
  const conselhoMA = sim(val('conselhoMA', cod), '1165_50636');
  const legislacaoAmb = sim(val('legislacaoAmb', cod), '1169_50657');

  return {
    populacao: pop, envelhecimento, analfabetismo, racaPP, favela, renda,
    semAgua, esgotoInad, lixoInad, paredeInad,
    planoDiretor, gestaoRisco, conselhoMA, legislacaoAmb,
  };
}

// ---------- Percentis nacionais ----------
function percentisDe(mapa) {
  const vals = [...mapa.values()].filter(Number.isFinite).sort((a, b) => a - b);
  const n = vals.length;
  const out = new Map();
  if (!n) return out;
  const lower = (v) => { let lo = 0, hi = n; while (lo < hi) { const m = (lo + hi) >> 1; if (vals[m] < v) lo = m + 1; else hi = m; } return lo; };
  const upper = (v) => { let lo = 0, hi = n; while (lo < hi) { const m = (lo + hi) >> 1; if (vals[m] <= v) lo = m + 1; else hi = m; } return lo; };
  for (const [k, v] of mapa) {
    if (!Number.isFinite(v)) continue;
    const lo = lower(v), hi = upper(v);
    const rank = (lo + hi - 1) / 2;
    out.set(k, n > 1 ? round1((rank / (n - 1)) * 100) : 50);
  }
  return out;
}
const media = (arr) => {
  const ok = arr.filter(Number.isFinite);
  return ok.length ? round1(ok.reduce((s, v) => s + v, 0) / ok.length) : null;
};

// Indicadores de todos os municípios.
const indPorMunicipio = {};
for (const m of municipios) indPorMunicipio[m.codigo] = indicadoresDe(m.codigo);

// Percentis fixos (Censo e MUNIC).
const mapasSociais = {
  analfabetismo: new Map(), envelhecimento: new Map(), racaPP: new Map(), favela: new Map(), renda: new Map(),
};
const mapasHab = { semAgua: new Map(), esgotoInad: new Map(), lixoInad: new Map(), paredeInad: new Map() };
for (const m of municipios) {
  const i = indPorMunicipio[m.codigo];
  mapasSociais.analfabetismo.set(m.codigo, i.analfabetismo);
  mapasSociais.envelhecimento.set(m.codigo, i.envelhecimento);
  mapasSociais.racaPP.set(m.codigo, i.racaPP);
  mapasSociais.favela.set(m.codigo, i.favela);
  mapasSociais.renda.set(m.codigo, i.renda);
  mapasHab.semAgua.set(m.codigo, i.semAgua);
  mapasHab.esgotoInad.set(m.codigo, i.esgotoInad);
  mapasHab.lixoInad.set(m.codigo, i.lixoInad);
  mapasHab.paredeInad.set(m.codigo, i.paredeInad);
}
const pSociais = Object.fromEntries(Object.entries(mapasSociais).map(([k, m]) => [k, percentisDe(m)]));
const pHab = Object.fromEntries(Object.entries(mapasHab).map(([k, m]) => [k, percentisDe(m)]));

const socialDe = {}, habitDe = {}, institDe = {};
for (const m of municipios) {
  const c = m.codigo;
  // Renda entra invertida: maior renda = menor vulnerabilidade.
  const pRenda = pSociais.renda.get(c);
  socialDe[c] = media([
    pSociais.analfabetismo.get(c), pSociais.envelhecimento.get(c),
    pSociais.racaPP.get(c), pSociais.favela.get(c),
    Number.isFinite(pRenda) ? 100 - pRenda : undefined,
  ]);
  habitDe[c] = media(['semAgua', 'esgotoInad', 'lixoInad', 'paredeInad'].map((k) => pHab[k].get(c)));
  const i = indPorMunicipio[c];
  const cap = media([i.planoDiretor, i.gestaoRisco, i.conselhoMA, i.legislacaoAmb]);
  institDe[c] = cap == null ? null : round1(100 * (1 - cap));
}

// ---------- Exposição climática por horizonte ----------
const HORIZONTES = [
  { key: 'h10', rotulo: '2026–2035', anos: 10 },
  { key: 'h20', rotulo: '2041–2060', anos: 20 },
  { key: 'h50', rotulo: '2071–2100', anos: 50 },
];
const tempMedia = (p) => (p.tmax.reduce((s, v, i) => s + (v + p.tmin[i]) / 2, 0)) / 12;

const expo = {}; // codigo -> { h10: {valor, componentes}, ... }
for (const m of municipios) expo[m.codigo] = {};

for (const h of HORIZONTES) {
  const mapas = { nivel: new Map(), dT: new Map(), calorDias: new Map(), secoPct: new Map(), chuvaPct: new Map() };
  for (const m of municipios) {
    const c = m.codigo;
    const cell = mapaCelulas[c];
    if (!cell) continue;
    const perfil = perfis.celulas?.[cell];
    const ext = extremos.celulas?.[cell];
    const al = alertas.horizontes?.[h.key]?.celulas?.[cell];
    // Mudança projetada: futuro do CMIP6 − CMIP6 1985–2014 (modeloBase), sem misturar o viés do modelo.
    const baseModelo = perfil?.modeloBase || perfil?.base;
    if (baseModelo && perfil?.[h.key]) mapas.dT.set(c, tempMedia(perfil[h.key]) - tempMedia(baseModelo));
    if (al) mapas.nivel.set(c, al.nivel);
    if (ext?.[h.key]) {
      const f = ext[h.key];
      if (Number.isFinite(f.ondasCalor?.diasAno)) mapas.calorDias.set(c, f.ondasCalor.diasAno);
      if (Number.isFinite(f.spi12?.secoPct)) mapas.secoPct.set(c, f.spi12.secoPct);
      if (Number.isFinite(f.spi12?.chuvaPct)) mapas.chuvaPct.set(c, f.spi12.chuvaPct);
    }
  }
  const p = Object.fromEntries(Object.entries(mapas).map(([k, mm]) => [k, percentisDe(mm)]));
  for (const m of municipios) {
    const c = m.codigo;
    const comp = {};
    for (const k of Object.keys(mapas)) {
      const v = p[k].get(c);
      if (Number.isFinite(v)) comp[k] = v;
    }
    expo[c][h.key] = {
      valor: media(Object.values(comp)),
      componentes: comp,
    };
  }
}

// ---------- Índice final, classes e posição ----------
const PESOS = { exposicao: 0.30, social: 0.25, habitacional: 0.25, institucional: 0.20 };
const CLASSES = [
  { id: 0, rotulo: 'Baixa' },
  { id: 1, rotulo: 'Média' },
  { id: 2, rotulo: 'Alta' },
  { id: 3, rotulo: 'Muito alta' },
];
const classeDe = (v, cortes) => (v < cortes[0] ? 0 : v < cortes[1] ? 1 : v < cortes[2] ? 2 : 3);
function quartisDe(vals) {
  const s = [...vals].sort((a, b) => a - b);
  const q = (p) => s[Math.min(s.length - 1, Math.floor((s.length - 1) * p))];
  return [q(0.25), q(0.5), q(0.75)];
}

const porHorizonte = {};
for (const h of HORIZONTES) {
  const mapa = new Map();
  for (const m of municipios) {
    const c = m.codigo;
    const partes = [
      [PESOS.exposicao, expo[c][h.key]?.valor],
      [PESOS.social, socialDe[c]],
      [PESOS.habitacional, habitDe[c]],
      [PESOS.institucional, institDe[c]],
    ].filter(([, v]) => Number.isFinite(v));
    const somaP = partes.reduce((s, [p]) => s + p, 0);
    const idx = somaP > 0 ? round1(partes.reduce((s, [p, v]) => s + p * v, 0) / somaP) : null;
    if (Number.isFinite(idx)) mapa.set(c, idx);
  }
  const ordenados = [...mapa.entries()].sort((a, b) => b[1] - a[1]);
  const posicao = new Map(ordenados.map(([c], i) => [c, i + 1]));
  const cortes = quartisDe([...mapa.values()]);
  porHorizonte[h.key] = { mapa, posicao, n: ordenados.length, cortes };
  const dist = [0, 0, 0, 0];
  for (const v of mapa.values()) dist[classeDe(v, cortes)]++;
  console.log(`${h.rotulo}: ${mapa.size} municípios · classes ${JSON.stringify(dist)} · cortes ${cortes.map((c) => c.toFixed(1)).join(' / ')}`);
}

const out = {
  titulo: 'Índice de vulnerabilidade climática municipal — painel de governança',
  geradoEm: new Date().toISOString(),
  fonte: 'IBGE — Censo Demográfico 2022 (Universo e rendimento domiciliar per capita) e Pesquisa de Informações Básicas Municipais (MUNIC 2021); exposição climática do próprio Geo Clima (CMIP6 MRI-ESM2-0, SSP5-8,5; NASA POWER e CHIRPS).',
  fontes: [
    { id: 'censo', nome: 'IBGE — Censo Demográfico 2022 (Universo)', url: 'https://sidra.ibge.gov.br/tabela/9514' },
    { id: 'renda', nome: 'IBGE — Censo Demográfico 2022 (Rendimento domiciliar per capita)', url: 'https://sidra.ibge.gov.br/tabela/10295' },
    { id: 'munic', nome: 'IBGE — Pesquisa de Informações Básicas Municipais (MUNIC 2021)', url: 'https://sidra.ibge.gov.br/pesquisa/munic/tabelas' },
    { id: 'clima', nome: 'Geo Clima — eventos extremos e alerta (CMIP6 MRI-ESM2-0, SSP5-8,5; NASA POWER; CHIRPS)', url: 'data/extremos.json' },
  ],
  metodo: 'Cada indicador é convertido em percentil nacional (0 a 100; 100 = pior). O rendimento domiciliar per capita usa o percentil invertido (maior renda = menor vulnerabilidade). As dimensões são a média dos seus indicadores. O índice final é a média ponderada: exposição climática 30%, social 25%, habitação e saneamento 25%, capacidade institucional 20%. Capacidade institucional = 100 × (1 − média de Plano Diretor, instrumento de gestão de riscos e desastres, Conselho Municipal de Meio Ambiente e legislação/instrumento de gestão ambiental). As classes (Baixa, Média, Alta e Muito alta) dividem os municípios em quatro grupos de tamanho semelhante (quartis do índice de cada horizonte). A posição é o lugar entre os municípios avaliados (1 = mais vulnerável).',
  dimensoes: [
    { id: 'exposicao', nome: 'Exposição climática', peso: PESOS.exposicao, descricao: 'Alerta, aquecimento, dias de calor, meses de seca severa e de chuva muito acima do normal no horizonte.' },
    { id: 'social', nome: 'Social', peso: PESOS.social, descricao: 'Rendimento domiciliar per capita, analfabetismo, envelhecimento, população preta e parda e população em favelas e comunidades urbanas.' },
    { id: 'habitacional', nome: 'Habitação e saneamento', peso: PESOS.habitacional, descricao: 'Domicílios sem água de rede, com esgoto inadequado, sem coleta de lixo e com paredes precárias.' },
    { id: 'institucional', nome: 'Capacidade institucional', peso: PESOS.institucional, descricao: 'Instrumentos de planejamento e gestão (quanto mais instrumentos, menor a vulnerabilidade).' },
  ],
  classes: CLASSES.map((k) => ({ id: k.id, rotulo: k.rotulo })),
  indicadores: [
    { id: 'nivelAlerta', nome: 'Nível de alerta climático', fonte: 'Geo Clima', unidade: 'nível 0–3' },
    { id: 'dT', nome: 'Δ temperatura média', fonte: 'CMIP6 MRI-ESM2-0', unidade: '°C' },
    { id: 'calorDias', nome: 'Dias por ano em ondas de calor', fonte: 'NASA POWER / CMIP6', unidade: 'dias/ano' },
    { id: 'secoPct', nome: 'Meses em seca severa ou extrema', fonte: 'CHIRPS / CMIP6', unidade: '% dos meses' },
    { id: 'chuvaPct', nome: 'Meses com chuva muito acima do normal', fonte: 'CHIRPS / CMIP6', unidade: '% dos meses' },
    { id: 'analfabetismo', nome: 'Pessoas de 15 anos ou mais não alfabetizadas', fonte: 'IBGE Censo 2022', unidade: '%' },
    { id: 'envelhecimento', nome: 'Índice de envelhecimento', fonte: 'IBGE Censo 2022', unidade: 'idosos por 100 jovens' },
    { id: 'racaPP', nome: 'População preta e parda', fonte: 'IBGE Censo 2022', unidade: '%' },
    { id: 'favela', nome: 'População em favelas e comunidades urbanas', fonte: 'IBGE Censo 2022', unidade: '%' },
    { id: 'renda', nome: 'Rendimento domiciliar nominal mensal per capita', fonte: 'IBGE Censo 2022', unidade: 'R$ por mês' },
    { id: 'semAgua', nome: 'Domicílios sem ligação à rede de água', fonte: 'IBGE Censo 2022', unidade: '%' },
    { id: 'esgotoInad', nome: 'Domicílios com esgotamento inadequado', fonte: 'IBGE Censo 2022', unidade: '%' },
    { id: 'lixoInad', nome: 'Domicílios sem coleta de lixo', fonte: 'IBGE Censo 2022', unidade: '%' },
    { id: 'paredeInad', nome: 'Domicílios com paredes precárias', fonte: 'IBGE Censo 2022', unidade: '%' },
    { id: 'planoDiretor', nome: 'Possui Plano Diretor', fonte: 'IBGE MUNIC 2021', unidade: 'sim/não' },
    { id: 'gestaoRisco', nome: 'Possui instrumento de gestão de riscos e desastres', fonte: 'IBGE MUNIC 2021', unidade: 'sim/não' },
    { id: 'conselhoMA', nome: 'Possui Conselho Municipal de Meio Ambiente', fonte: 'IBGE MUNIC 2021', unidade: 'sim/não' },
    { id: 'legislacaoAmb', nome: 'Possui legislação ou instrumento de gestão ambiental', fonte: 'IBGE MUNIC 2021', unidade: 'sim/não' },
  ],
  horizontes: Object.fromEntries(HORIZONTES.map((h) => [h.key, { rotulo: h.rotulo, anos: h.anos, avaliados: porHorizonte[h.key].n }])),
  municipios: {},
};

for (const m of municipios) {
  const c = m.codigo;
  const i = indPorMunicipio[c];
  const hOut = {};
  for (const h of HORIZONTES) {
    const idx = porHorizonte[h.key].mapa.get(c);
    if (!Number.isFinite(idx)) continue;
    const pos = porHorizonte[h.key].posicao.get(c);
    const n = porHorizonte[h.key].n;
    hOut[h.key] = {
      indice: idx,
      classe: classeDe(idx, porHorizonte[h.key].cortes),
      posicao: pos,
      avaliados: n,
      exp: expo[c][h.key]?.valor ?? null,
    };
  }
  out.municipios[c] = {
    ind: i,
    dim: { social: socialDe[c], habitacional: habitDe[c], institucional: institDe[c] },
    h: hOut,
  };
}

await fs.writeFile(OUT, JSON.stringify(out));
const kb = Math.round(Buffer.byteLength(JSON.stringify(out)) / 1024);
console.log(`OK: ${path.relative(ROOT, OUT)} (${kb} KB)`);
