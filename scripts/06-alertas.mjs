// Boletim e alerta climático por município, a partir dos indicadores de eventos extremos.
//
// Não baixa dados: lê data/extremos.json (gerado por scripts/05-extremos.mjs),
// data/municipios.json e data/mapa-celulas.json, aplica critérios simples e
// transparentes e grava data/alertas.json (por célula e horizonte).
//
// Critérios (cada um que é atendido gera um "motivo"):
// 1) Seca: meses em seca severa/extrema (SPI-12 <= -1,5) no horizonte >= 10% OU
//    aumento de >= 5 pontos percentuais em relação à base observada (1985–2014).
// 2) Chuva extrema: meses com chuva muito acima do normal (SPI-12 >= +1,5) no horizonte >= 15%
//    OU aumento de >= 5 pontos percentuais em relação à base.
// 3) Dias secos consecutivos: média anual da maior sequência seca do ano >= +10 dias em relação
//    ao próprio CMIP6 no período-base 1985–2014 (modeloBase), para retirar o viés de chuva do modelo.
// 4) Ondas de calor: dias por ano em ondas de calor >= +15 dias OU eventos por ano >= +3
//    em relação à base observada.
//
// Nível: 0 motivos = Sem alerta; 1 = Atenção; 2 = Alerta; 3 ou mais = Alerta severo.
//
// Saída: data/alertas.json
import fs from 'node:fs/promises';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '..');
const OUT = path.join(ROOT, 'data', 'alertas.json');

const ler = async (rel) => JSON.parse(await fs.readFile(path.join(ROOT, rel), 'utf8'));
const extremos = await ler('data/extremos.json');
const { municipios } = await ler('data/municipios.json');
const mapaCelulas = (await ler('data/mapa-celulas.json')).celulas ?? {};

const NIVEIS = [
  { nivel: 0, rotulo: 'Sem alerta' },
  { nivel: 1, rotulo: 'Atenção' },
  { nivel: 2, rotulo: 'Alerta' },
  { nivel: 3, rotulo: 'Alerta severo' },
];
const CRITERIOS = [
  { tipo: 'seca', texto: 'Seca: meses em seca severa ou extrema (SPI-12 ≤ −1,5) no horizonte ≥ 10%, ou aumento ≥ 5 p.p. em relação a 1985–2014.' },
  { tipo: 'chuva', texto: 'Chuva extrema: meses com chuva muito acima do normal (SPI-12 ≥ +1,5) no horizonte ≥ 15%, ou aumento ≥ 5 p.p. em relação a 1985–2014.' },
  { tipo: 'diasSecos', texto: 'Dias secos consecutivos: maior sequência seca do ano (média anual) ≥ 10 dias acima do próprio CMIP6 em 1985–2014.' },
  { tipo: 'calor', texto: 'Ondas de calor: ≥ 15 dias por ano em ondas de calor, ou ≥ 3 eventos por ano, acima de 1985–2014.' },
];
const HORIZONTES = [
  { key: 'h10', rotulo: '2026–2035' },
  { key: 'h20', rotulo: '2041–2060' },
  { key: 'h50', rotulo: '2071–2100' },
];

const n1 = (v) => (Number.isFinite(v) ? (Math.round(v * 10) / 10).toString().replace('.', ',') : '—');

function avaliar(celula, hKey) {
  const b = celula?.base;
  const f = celula?.[hKey];
  const mb = celula?.modeloBase;
  if (!b || !f) return null;
  const motivos = [];

  const sb = b.spi12, sf = f.spi12;
  if (sb && sf) {
    const dSeca = sf.secoPct - sb.secoPct;
    if (sf.secoPct >= 10 || dSeca >= 5) {
      motivos.push({
        tipo: 'seca',
        texto: `Seca: ${n1(sf.secoPct)}% dos meses em seca severa ou extrema no horizonte (${n1(sb.secoPct)}% em 1985–2014).`,
      });
    }
    const dChuva = sf.chuvaPct - sb.chuvaPct;
    if (sf.chuvaPct >= 15 || dChuva >= 5) {
      motivos.push({
        tipo: 'chuva',
        texto: `Chuva extrema: ${n1(sf.chuvaPct)}% dos meses com chuva muito acima do normal (${n1(sb.chuvaPct)}% em 1985–2014).`,
      });
    }
  }

  const cb = b.diasSecos, cf = f.diasSecos, cm = mb?.diasSecos;
  if (cf && cm && Number.isFinite(cf.mediaAnual) && Number.isFinite(cm.mediaAnual)) {
    const d = cf.mediaAnual - cm.mediaAnual;
    if (d >= 10) {
      motivos.push({
        tipo: 'diasSecos',
        texto: `Dias secos consecutivos: média anual de ${n1(cf.mediaAnual)} dias contra ${n1(cm.mediaAnual)} dias do CMIP6 em 1985–2014 (+${n1(d)} dias).`,
      });
    }
  }

  const hb = b.ondasCalor, hf = f.ondasCalor;
  if (hb && hf && Number.isFinite(hf.diasAno) && Number.isFinite(hb.diasAno)) {
    const dDias = hf.diasAno - hb.diasAno;
    const dEv = hf.eventosAno - hb.eventosAno;
    if (dDias >= 15 || dEv >= 3) {
      motivos.push({
        tipo: 'calor',
        texto: `Ondas de calor: ${n1(hf.eventosAno)} eventos e ${n1(hf.diasAno)} dias por ano no horizonte (${n1(hb.eventosAno)} eventos e ${n1(hb.diasAno)} dias em 1985–2014).`,
      });
    }
  }

  const nivel = Math.min(3, motivos.length);
  return { nivel, nivelTexto: NIVEIS[nivel].rotulo, motivos };
}

const celulas = extremos.celulas ?? {};
const horizontes = {};
for (const h of HORIZONTES) {
  const porCelula = {};
  const contagem = { 0: 0, 1: 0, 2: 0, 3: 0 };
  for (const [id, celula] of Object.entries(celulas)) {
    const r = avaliar(celula, h.key);
    if (!r) continue;
    porCelula[id] = { nivel: r.nivel, motivos: r.motivos };
    contagem[r.nivel]++;
  }
  // Contagem por município (vários municípios podem usar a mesma célula).
  const porMunicipio = { 0: 0, 1: 0, 2: 0, 3: 0 };
  let comDados = 0;
  for (const m of municipios) {
    const cell = mapaCelulas[m.codigo];
    const r = cell ? porCelula[cell] : null;
    if (!r) continue;
    comDados++;
    porMunicipio[r.nivel]++;
  }
  horizontes[h.key] = {
    rotulo: h.rotulo,
    celulas: porCelula,
    contagemCelulas: contagem,
    contagemMunicipios: porMunicipio,
    municipiosAvaliados: comDados,
  };
  console.log(`${h.rotulo}: células ${JSON.stringify(contagem)} · municípios ${JSON.stringify(porMunicipio)} de ${comDados}`);
}

const out = {
  titulo: 'Alerta e boletim climático municipal',
  geradoEm: new Date().toISOString(),
  fonte: 'Calculado a partir dos indicadores de eventos extremos (data/extremos.json), por célula de ~125 km e horizonte.',
  base: '1985–2014',
  criterios: CRITERIOS,
  niveis: NIVEIS,
  horizontes,
};
await fs.writeFile(OUT, JSON.stringify(out));
const kb = Math.round((Buffer.byteLength(JSON.stringify(out)) / 1024));
console.log(`OK: ${path.relative(ROOT, OUT)} (${kb} KB)`);
