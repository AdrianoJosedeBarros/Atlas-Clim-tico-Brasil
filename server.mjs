// Servidor do módulo de Análogos Climáticos (Geo Clima).
// Dados reais coletados por scripts/01..03 (IBGE + CMIP6 MRI-ESM2-0 via ESGF/OPeNDAP).
// Nenhuma chamada a APIs externas é feita no navegador.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

const ROOT = path.resolve(import.meta.dirname);
const PUB = path.join(ROOT, 'public');
const PORT = Number(process.env.PORT) > 0 ? Number(process.env.PORT) : 5180;
const HOST = process.env.HOST || (process.env.RENDER ? '0.0.0.0' : '127.0.0.1');

const readJson = (rel) => {
  try { return JSON.parse(fs.readFileSync(path.join(ROOT, rel), 'utf8')); } catch { return null; }
};
const munisData = readJson('data/municipios.json');
const perfisData = readJson('data/perfis.json');
const analogosData = readJson('data/analogos.json');
const mapaCelulas = readJson('data/mapa-celulas.json')?.celulas ?? {};
const ensoData = readJson('data/enso.json');
const extremosData = readJson('data/extremos.json');
const alertasData = readJson('data/alertas.json');
const vulnerabilidadeData = readJson('data/vulnerabilidade.json');
const tmeanP = (p) => p.tmax.reduce((s, v, i) => s + (v + p.tmin[i]) / 2, 0) / 12;
function vulnerabilidadePara(codigo, hKey) {
  const vd = vulnerabilidadeData;
  const v = vd?.municipios?.[codigo];
  const h = v?.h?.[hKey];
  if (!v || !h) return null;
  const cell = celulaDe(codigo);
  const al = alertasData?.horizontes?.[hKey]?.celulas?.[cell];
  const ext = extremosData?.celulas?.[cell]?.[hKey];
  const perfil = perfisData?.celulas?.[cell];
  return {
    geradoEm: vd.geradoEm,
    metodo: vd.metodo,
    fontes: vd.fontes,
    dimensoesInfo: vd.dimensoes,
    classes: vd.classes,
    indice: h.indice,
    classe: h.classe,
    posicao: h.posicao,
    avaliados: h.avaliados,
    dimensoes: { exposicao: h.exp, social: v.dim.social, habitacional: v.dim.habitacional, institucional: v.dim.institucional },
    indicadores: v.ind,
    expo: {
      nivelAlerta: al ? al.nivel : null,
      dT: perfil?.modeloBase && perfil?.[hKey] ? +(tmeanP(perfil[hKey]) - tmeanP(perfil.modeloBase)).toFixed(1) : null,
      calorDias: Number.isFinite(ext?.ondasCalor?.diasAno) ? ext.ondasCalor.diasAno : null,
      secoPct: Number.isFinite(ext?.spi12?.secoPct) ? ext.spi12.secoPct : null,
      chuvaPct: Number.isFinite(ext?.spi12?.chuvaPct) ? ext.spi12.chuvaPct : null,
    },
  };
}
function respostaMapaVulnerabilidade(anos) {
  const h = HORIZONTES[anos];
  if (!h || !vulnerabilidadeData) return { status: 'sem_dados', pontos: [] };
  const pontos = [];
  for (const m of municipios) {
    if (!Number.isFinite(m.lat) || !Number.isFinite(m.lon)) continue;
    const hh = vulnerabilidadeData.municipios?.[m.codigo]?.h?.[h.key];
    if (!hh) continue;
    pontos.push({ c: m.codigo, n: m.nome, uf: m.uf, lat: +m.lat.toFixed(3), lon: +m.lon.toFixed(3), i: hh.indice, cl: hh.classe });
  }
  return { status: 'ok', horizonte: { anos, ...h }, classes: vulnerabilidadeData.classes, pontos };
}
const alertasParaCelula = (cell, hKey) => {
  const alH = alertasData?.horizontes?.[hKey];
  const c = cell ? alH?.celulas?.[cell] : null;
  if (!c) return null;
  return {
    geradoEm: alertasData.geradoEm, fonte: alertasData.fonte, base: alertasData.base,
    criterios: alertasData.criterios, niveis: alertasData.niveis,
    horizonte: alH.rotulo, contagem: alH.contagemMunicipios, municipiosAvaliados: alH.municipiosAvaliados,
    alerta: c,
  };
};
const extremosParaCelula = (cell, hKey) => {
  const c = cell ? extremosData?.celulas?.[cell] : null;
  if (!c) return null;
  return {
    fonteObservado: extremosData.fonteObservado, fonteProjetado: extremosData.fonteProjetado,
    periodoBase: extremosData.periodoBase, definicoes: extremosData.definicoes, nota: extremosData.nota,
    base: c.base, modeloBase: c.modeloBase ?? null, futuro: c[hKey],
  };
};
const ensoParaCelula = (cell) => {
  const c = cell ? ensoData?.celulas?.[cell] : null;
  if (!c) return null;
  return { fonte: ensoData.fonte, fonteClima: ensoData.fonteClima, indice: ensoData.indice, metodo: ensoData.metodo, periodo: ensoData.periodo, anos: ensoData.anos, nota: ensoData.nota, base: c.base, elNino: c.elNino, laNina: c.laNina };
};

const municipios = munisData?.municipios ?? [];
const porCodigo = new Map(municipios.map((m) => [m.codigo, m]));
const celulaDe = (codigo) => mapaCelulas[codigo] ?? null;
const haversine = (a, b) => {
  const R = 6371;
  const dLat = ((b.lat - a.lat) * Math.PI) / 180;
  const dLon = ((b.lon - a.lon) * Math.PI) / 180;
  const s = Math.sin(dLat / 2) ** 2 + Math.cos((a.lat * Math.PI) / 180) * Math.cos((b.lat * Math.PI) / 180) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(s));
};
const mean = (a) => a.reduce((s, v) => s + v, 0) / a.length;
const sum = (a) => a.reduce((s, v) => s + v, 0);

const HORIZONTES = {
  10: { key: 'h10', futuro: '2026–2035', rotulo: 'Próximos 10 anos', disponivel: true },
  20: { key: 'h20', futuro: '2041–2060', rotulo: 'Próximos 20 anos', disponivel: true },
  50: { key: 'h50', futuro: '2071–2100', rotulo: 'Próximos 50 anos', disponivel: true },
};
const CENARIO = perfisData?.cenario ?? 'SSP5-8,5 (altas emissões)';

function ok(res, body, status = 200, gzip = true) {
  const json = JSON.stringify(body);
  const headers = { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-cache' };
  if (gzip && /\bgzip\b/.test(res.req.headers['accept-encoding'] || '')) {
    headers['Content-Encoding'] = 'gzip';
    res.writeHead(status, headers);
    res.end(zlib.gzipSync(json));
  } else {
    res.writeHead(status, headers);
    res.end(json);
  }
}

const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.svg': 'image/svg+xml', '.png': 'image/png' };

function serveStatic(res, pathname) {
  const isData = pathname.startsWith('/data/');
  const baseDir = isData ? path.join(ROOT, 'data') : PUB;
  const rel = isData ? pathname.slice('/data'.length) : pathname === '/' ? '/index.html' : pathname;
  const file = path.join(baseDir, rel);
  if (!file.startsWith(baseDir)) { res.writeHead(403); res.end(); return; }
  fs.readFile(file, (err, data) => {
    if (err) { res.writeHead(404); res.end('Not found'); return; }
    res.writeHead(200, { 'Content-Type': MIME[path.extname(file)] || 'application/octet-stream' });
    res.end(data);
  });
}

function meta() {
  const cells = perfisData ? Object.values(perfisData.celulas) : [];
  return {
    titulo: 'Geo Clima — Análogos Climáticos',
    fonteProjecoes: perfisData?.fonte ?? null,
    fonteBase: perfisData?.fonteBase ?? null,
    fonteMunicipios: munisData?.fonte ?? null,
    endpoint: perfisData?.endpoint ?? null,
    modelo: perfisData?.modelo ?? null,
    cenario: CENARIO,
    gradeGraus: perfisData?.gradeGraus ?? null,
    resolucaoAproxKm: perfisData?.resolucaoAproxKm ?? null,
    periodos: perfisData?.periodos ?? null,
    municipios: municipios.length,
    municipiosSemCentroide: (munisData?.semCentroide ?? []).length,
    celulas: cells.length,
    municipiosComDados: perfisData ? municipios.filter((m) => { const c = celulaDe(m.codigo); return !!(c && perfisData.celulas[c]); }).length : 0,
    geradoEm: perfisData?.geradoEm ?? null,
    metodologia: {
      perfil: 'Climatologia mensal (12 meses) de temperatura máxima, temperatura mínima e precipitação total mensal. Clima atual observado (NASA POWER) e futuro projetado (CMIP6).',
      distancia: 'Distância euclidiana entre z-scores de 36 dimensões (padronizados no clima atual observado de todo o Brasil).',
      similaridade: '100 × (1 − distância / maior distância observada no Brasil). 100% = clima idêntico; 0% = mais distante do país.',
      base: '1985–2014',
      baseObservada: 'Clima atual: NASA POWER (reanálise MERRA-2), médias mensais observadas de T2M_MAX, T2M_MIN e PRECTOTCORR, 1985–2014, no ponto central da célula. Futuro: CMIP6 MRI-ESM2-0 (SSP5-8,5), mesmo ponto.',
      anomalia: 'A mudança projetada (ΔTmax, ΔTmin, ΔT média e Δchuva) é o futuro do CMIP6 menos o CMIP6 em 1985–2014 (modeloBase). Assim o viés do modelo não se mistura com o sinal da mudança. O clima atual observado (NASA POWER) é a base dos análogos e do perfil atual exibido.',
      aviso: 'São projeções de modelos climáticos (CMIP6, cenário SSP5-8,5), não previsões meteorológicas. O clima atual observado vem do NASA POWER (reanálise MERRA-2) e o futuro do CMIP6, no ponto central da célula de ~125 km mais próxima do centroide municipal, não de uma estação.',
    },
    horizontes: Object.entries(HORIZONTES).map(([k, v]) => ({ anos: +k, ...v })),
    gerador: analogosData?.geradoEm ?? null,
  };
}

function respostaAnalogos(codigo, anos) {
  const m = porCodigo.get(codigo);
  if (!m) return { status: 404, body: { status: 'erro', mensagem: 'Município não encontrado (código IBGE).' } };
  const h = HORIZONTES[anos];
  if (!h) return { status: 400, body: { status: 'erro', mensagem: 'Horizonte inválido. Use 10, 20 ou 50.' } };
  const municipio = { codigo: m.codigo, nome: m.nome, uf: m.uf, lat: m.lat, lon: m.lon, areaKm2: m.areaKm2 ?? null };
  const baseInfo = { fonte: perfisData?.fonte ?? null, fonteBase: perfisData?.fonteBase ?? null, modelo: perfisData?.modelo ?? null, cenario: CENARIO, gradeGraus: perfisData?.gradeGraus ?? null, resolucaoAproxKm: perfisData?.resolucaoAproxKm ?? null };

  if (!Number.isFinite(m.lat) || !Number.isFinite(m.lon)) {
    return {
      status: 200,
      body: {
        status: 'sem_dados', horizonte: { anos, ...h }, cenario: CENARIO, ...baseInfo,
        municipio: { ...municipio, estimativaEmGrade: true },
        mensagem: 'O IBGE ainda não publica centroide/malha para este município (retorno de erro no serviço de malhas). Sem coordenada oficial, não há perfil climático. Nenhuma coordenada foi inventada.',
      },
    };
  }
  if (!perfisData || !analogosData || !mapaCelulas) {
    return { status: 503, body: { status: 'sem_dados', mensagem: 'Perfis climáticos ainda não foram processados. Rode npm run data:perfis e npm run data:analogos.' } };
  }
  const cell = celulaDe(m.codigo);
  const celula = cell ? perfisData.celulas[cell] : null;
  const lista = cell ? analogosData.analogos?.[h.key]?.[cell] : null;
  if (!celula || !lista?.length) {
    return { status: 200, body: { status: 'sem_dados', horizonte: { anos, ...h }, cenario: CENARIO, ...baseInfo, municipio, mensagem: 'Não há perfil climático/análogo calculado para a célula deste município.' } };
  }

  const base = celula.base;
  const modBase = celula.modeloBase || base;
  const fut = celula[h.key];
  const best = lista[0];
  const bestBase = perfisData.celulas[best.cell]?.base ?? null;

  const tempMedia = (p) => mean(p.tmax.map((v, i) => (v + p.tmin[i]) / 2));
  const anomalia = {
    tmaxMedia: +(mean(fut.tmax) - mean(modBase.tmax)).toFixed(1),
    tminMedia: +(mean(fut.tmin) - mean(modBase.tmin)).toFixed(1),
    tempMedia: +(tempMedia(fut) - tempMedia(modBase)).toFixed(1),
    precipAnualBase: Math.round(sum(base.precip)),
    precipAnualModeloBase: Math.round(sum(modBase.precip)),
    precipAnualFuturo: Math.round(sum(fut.precip)),
    precipAnualPct: Math.round((sum(fut.precip) / sum(modBase.precip) - 1) * 100),
    tmaxMensal: fut.tmax.map((v, i) => +(v - modBase.tmax[i]).toFixed(1)),
    precipMensalPct: fut.precip.map((v, i) => Math.round((v / modBase.precip[i] - 1) * 100)),
  };

  return {
    status: 'ok',
    horizonte: { anos, ...h },
    cenario: CENARIO,
    ...baseInfo,
    fonteMunicipios: munisData?.fonte ?? null,
    geradoEm: perfisData.geradoEm,
    metodologia: meta().metodologia,
    municipio: { ...municipio, celula: cell, centroCelula: { lat: celula.lat, lon: celula.lon }, estimativaEmGrade: true },
    perfil: {
      base: { periodo: '1985–2014', fonte: perfisData?.fonteBase ?? null, tmax: base.tmax, tmin: base.tmin, precip: base.precip },
      modeloBase: { periodo: '1985–2014', fonte: perfisData?.fonte ?? null, tmax: modBase.tmax, tmin: modBase.tmin, precip: modBase.precip },
      futuro: { periodo: h.futuro, fonte: perfisData?.fonte ?? null, tmax: fut.tmax, tmin: fut.tmin, precip: fut.precip },
      anomalia,
    },
    analogo: {
      codigo: best.codigo, nome: best.nome, uf: best.uf, lat: best.lat, lon: best.lon,
      similaridade: best.similaridade, distanciaKm: best.distanciaKm,
      distanciaSelecionadoKm: Math.round(haversine(m, best)),
      perfilBase: bestBase ? { periodo: '1985–2014', fonte: perfisData?.fonteBase ?? null, tmax: bestBase.tmax, tmin: bestBase.tmin, precip: bestBase.precip } : null,
    },
    top: lista.slice(0, 5),
    enso: ensoParaCelula(cell),
    extremos: extremosParaCelula(cell, h.key),
    alertas: alertasParaCelula(cell, h.key),
    vulnerabilidade: vulnerabilidadePara(m.codigo, h.key),
  };
}

function respostaMapa(anos) {
  const h = HORIZONTES[anos];
  if (!h?.disponivel || !perfisData || !analogosData) return { status: 'sem_dados', pontos: [] };
  const pontos = [];
  for (const m of municipios) {
    if (!Number.isFinite(m.lat) || !Number.isFinite(m.lon)) continue;
    const cell = celulaDe(m.codigo);
    const best = cell ? analogosData.analogos?.[h.key]?.[cell]?.[0] : null;
    if (!best) continue;
    pontos.push({
      c: m.codigo, n: m.nome, uf: m.uf, lat: +m.lat.toFixed(3), lon: +m.lon.toFixed(3),
      an: best.nome, auf: best.uf, ac: best.codigo, alat: +best.lat.toFixed(3), alon: +best.lon.toFixed(3),
      sim: best.similaridade, km: best.distanciaKm,
    });
  }
  return { status: 'ok', horizonte: { anos, ...h }, cenario: CENARIO, pontos };
}

const server = http.createServer((req, res) => {
  const url = new URL(req.url, 'http://localhost');
  const p = url.pathname;
  try {
    if (p === '/api/meta') return ok(res, meta());
    if (p === '/api/health') return ok(res, { status: 'ok' });
    if (p === '/api/municipios') return ok(res, { status: 'ok', fonte: munisData?.fonte ?? null, municipios });
    if (p === '/api/mapa') {
      const anos = Number(url.searchParams.get('horizonte') || 10);
      return ok(res, respostaMapa(anos));
    }
    if (p === '/api/mapa-vulnerabilidade') {
      const anos = Number(url.searchParams.get('horizonte') || 10);
      return ok(res, respostaMapaVulnerabilidade(anos));
    }
    if (p.startsWith('/api/analogos/')) {
      const codigo = decodeURIComponent(p.slice('/api/analogos/'.length));
      const anos = Number(url.searchParams.get('horizonte') || 10);
      const r = respostaAnalogos(codigo, anos);
      if (r.body) return ok(res, r.body, typeof r.status === 'number' ? r.status : 200);
      return ok(res, r);
    }
    if (p.startsWith('/api/')) return ok(res, { status: 'erro', mensagem: 'Rota não encontrada.' }, 404);
    return serveStatic(res, p);
  } catch (err) {
    console.error(err);
    if (res.headersSent) { res.destroy(); return; }
    return ok(res, { status: 'erro', mensagem: String(err?.message || err) }, 500);
  }
});

server.listen(PORT, HOST, () => {
  console.log(`Geo Clima — Análogos Climáticos em http://${HOST}:${PORT}`);
  console.log(`Municípios: ${municipios.length} | Células: ${perfisData ? Object.keys(perfisData.celulas).length : 0} | Análogos: ${analogosData ? 'sim' : 'não'}`);
});
