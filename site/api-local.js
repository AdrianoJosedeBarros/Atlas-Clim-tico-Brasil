/* Geo Clima — Análogos Climáticos: API no navegador (site estático).
   Carrega data/*.json e reproduz as mesmas respostas do server.mjs. */
(() => {
  'use strict';

  const HORIZONTES = {
    10: { key: 'h10', futuro: '2026–2035', rotulo: 'Próximos 10 anos', disponivel: true },
    20: { key: 'h20', futuro: '2041–2060', rotulo: 'Próximos 20 anos', disponivel: true },
    50: { key: 'h50', futuro: '2071–2100', rotulo: 'Próximos 50 anos', disponivel: true },
  };

  const haversine = (a, b) => {
    const R = 6371;
    const dLat = ((b.lat - a.lat) * Math.PI) / 180;
    const dLon = ((b.lon - a.lon) * Math.PI) / 180;
    const s = Math.sin(dLat / 2) ** 2 + Math.cos((a.lat * Math.PI) / 180) * Math.cos((b.lat * Math.PI) / 180) * Math.sin(dLon / 2) ** 2;
    return 2 * R * Math.asin(Math.sqrt(s));
  };
  const mean = (a) => a.reduce((s, v) => s + v, 0) / a.length;
  const sum = (a) => a.reduce((s, v) => s + v, 0);

  let ctxPromise = null;
  let vulnPromise = null;
  async function carregarVuln(ctx) {
    if (ctx.vulnerabilidadeData) return ctx.vulnerabilidadeData;
    if (!vulnPromise) {
      vulnPromise = fetch('data/vulnerabilidade.json?v=39')
        .then((r) => (r.ok ? r.json() : null))
        .catch(() => null);
    }
    ctx.vulnerabilidadeData = await vulnPromise;
    return ctx.vulnerabilidadeData;
  }

  async function loadCtx() {
    if (ctxPromise) return ctxPromise;
    ctxPromise = (async () => {
      const j = (u) => fetch(u).then((r) => {
        if (!r.ok) throw new Error(`HTTP ${r.status} em ${u}`);
        return r.json();
      });
      const [munisData, perfisData, analogosData, mapaRaw, ensoData, extremosData, alertasData] = await Promise.all([
        j('data/municipios.json?v=39'),
        j('data/perfis.json?v=39'),
        j('data/analogos.json?v=39'),
        j('data/mapa-celulas.json?v=39'),
        j('data/enso.json?v=39'),
        j('data/extremos.json?v=39'),
        j('data/alertas.json?v=39'),
      ]);
      const municipios = munisData?.municipios ?? [];
      const mapaCelulas = mapaRaw?.celulas ?? {};
      const porCodigo = new Map(municipios.map((m) => [m.codigo, m]));
      return {
        munisData, perfisData, analogosData, mapaCelulas, ensoData, extremosData, alertasData, municipios, porCodigo,
        cenario: perfisData?.cenario ?? 'SSP5-8,5 (altas emissões)',
        celulaDe: (codigo) => mapaCelulas[codigo] ?? null,
      };
    })();
    return ctxPromise;
  }

  function metodologia() {
    return {
      perfil: 'Climatologia mensal (12 meses) de temperatura máxima, temperatura mínima e precipitação total mensal. Clima atual observado (NASA POWER) e futuro projetado (CMIP6).',
      distancia: 'Distância euclidiana entre z-scores de 36 dimensões (padronizados no clima atual observado de todo o Brasil).',
      similaridade: '100 × (1 − distância / maior distância observada no Brasil). 100% = clima idêntico; 0% = mais distante do país.',
      base: '1985–2014',
      baseObservada: 'Clima atual: NASA POWER (reanálise MERRA-2), médias mensais observadas de T2M_MAX, T2M_MIN e PRECTOTCORR, 1985–2014, no ponto central da célula. Futuro: CMIP6 MRI-ESM2-0 (SSP5-8,5), mesmo ponto.',
      anomalia: 'A mudança projetada (ΔTmax, ΔTmin, ΔT média e Δchuva) é o futuro do CMIP6 menos o CMIP6 em 1985–2014 (modeloBase). Assim o viés do modelo não se mistura com o sinal da mudança. O clima atual observado (NASA POWER) é a base dos análogos e do perfil atual exibido.',
      aviso: 'São projeções de modelos climáticos (CMIP6, cenário SSP5-8,5), não previsões meteorológicas. O clima atual observado vem do NASA POWER (reanálise MERRA-2) e o futuro do CMIP6, no ponto central da célula de ~125 km mais próxima do centroide municipal, não de uma estação.',
    };
  }

  function meta(ctx) {
    const { munisData, perfisData, analogosData, municipios, celulaDe } = ctx;
    const cells = perfisData ? Object.values(perfisData.celulas) : [];
    return {
      titulo: 'Geo Clima — Análogos Climáticos',
      fonteProjecoes: perfisData?.fonte ?? null,
      fonteBase: perfisData?.fonteBase ?? null,
      fonteMunicipios: munisData?.fonte ?? null,
      endpoint: perfisData?.endpoint ?? null,
      modelo: perfisData?.modelo ?? null,
      cenario: ctx.cenario,
      gradeGraus: perfisData?.gradeGraus ?? null,
      resolucaoAproxKm: perfisData?.resolucaoAproxKm ?? null,
      periodos: perfisData?.periodos ?? null,
      municipios: municipios.length,
      municipiosSemCentroide: (munisData?.semCentroide ?? []).length,
      celulas: cells.length,
      municipiosComDados: perfisData
        ? municipios.filter((m) => { const c = celulaDe(m.codigo); return !!(c && perfisData.celulas[c]); }).length
        : 0,
      geradoEm: perfisData?.geradoEm ?? null,
      metodologia: metodologia(),
      horizontes: Object.entries(HORIZONTES).map(([k, v]) => ({ anos: +k, ...v })),
      gerador: analogosData?.geradoEm ?? null,
    };
  }

  function respostaMapa(ctx, anos) {
    const { perfisData, analogosData, municipios, celulaDe } = ctx;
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
    return { status: 'ok', horizonte: { anos, ...h }, cenario: ctx.cenario, pontos };
  }

  function respostaAnalogos(ctx, codigo, anos) {
    const { munisData, perfisData, analogosData, porCodigo, celulaDe } = ctx;
    const m = porCodigo.get(codigo);
    if (!m) return { status: 'erro', mensagem: 'Município não encontrado (código IBGE).' };
    const h = HORIZONTES[anos];
    if (!h) return { status: 'erro', mensagem: 'Horizonte inválido. Use 10, 20 ou 50.' };
    const municipio = { codigo: m.codigo, nome: m.nome, uf: m.uf, lat: m.lat, lon: m.lon, areaKm2: m.areaKm2 ?? null };
    const baseInfo = {
      fonte: perfisData?.fonte ?? null, fonteBase: perfisData?.fonteBase ?? null, modelo: perfisData?.modelo ?? null,
      cenario: ctx.cenario, gradeGraus: perfisData?.gradeGraus ?? null, resolucaoAproxKm: perfisData?.resolucaoAproxKm ?? null,
    };

    if (!Number.isFinite(m.lat) || !Number.isFinite(m.lon)) {
      return {
        status: 'sem_dados', horizonte: { anos, ...h }, cenario: ctx.cenario, ...baseInfo,
        municipio: { ...municipio, estimativaEmGrade: true },
        mensagem: 'O IBGE ainda não publica centroide/malha para este município (retorno de erro no serviço de malhas). Sem coordenada oficial, não há perfil climático. Nenhuma coordenada foi inventada.',
      };
    }
    const cell = celulaDe(m.codigo);
    const celula = cell ? perfisData.celulas[cell] : null;
    const lista = cell ? analogosData.analogos?.[h.key]?.[cell] : null;
    if (!celula || !lista?.length) {
      return {
        status: 'sem_dados', horizonte: { anos, ...h }, cenario: ctx.cenario, ...baseInfo, municipio,
        mensagem: 'Não há perfil climático/análogo calculado para a célula deste município.',
      };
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

    const ensoCel = cell ? ctx.ensoData?.celulas?.[cell] : null;
    const enso = ensoCel ? {
      fonte: ctx.ensoData.fonte, fonteClima: ctx.ensoData.fonteClima, indice: ctx.ensoData.indice,
      metodo: ctx.ensoData.metodo, periodo: ctx.ensoData.periodo, anos: ctx.ensoData.anos, nota: ctx.ensoData.nota,
      base: ensoCel.base, elNino: ensoCel.elNino, laNina: ensoCel.laNina,
    } : null;

    const extCel = cell ? ctx.extremosData?.celulas?.[cell] : null;
    const extremos = extCel ? {
      fonteObservado: ctx.extremosData.fonteObservado, fonteProjetado: ctx.extremosData.fonteProjetado,
      periodoBase: ctx.extremosData.periodoBase, definicoes: ctx.extremosData.definicoes, nota: ctx.extremosData.nota,
      base: extCel.base, modeloBase: extCel.modeloBase ?? null, futuro: extCel[h.key],
    } : null;

    const alH = ctx.alertasData?.horizontes?.[h.key];
    const alCel = cell ? alH?.celulas?.[cell] : null;
    const alertas = alCel ? {
      geradoEm: ctx.alertasData.geradoEm, fonte: ctx.alertasData.fonte, base: ctx.alertasData.base,
      criterios: ctx.alertasData.criterios, niveis: ctx.alertasData.niveis,
      horizonte: alH.rotulo, contagem: alH.contagemMunicipios, municipiosAvaliados: alH.municipiosAvaliados,
      alerta: alCel,
    } : null;

    return {
      status: 'ok',
      horizonte: { anos, ...h },
      cenario: ctx.cenario,
      ...baseInfo,
      fonteMunicipios: munisData?.fonte ?? null,
      geradoEm: perfisData.geradoEm,
      metodologia: metodologia(),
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
      enso,
      extremos,
      alertas,
      vulnerabilidade: vulnerabilidadePara(ctx, codigo, h.key),
    };
  }

  const tmeanP = (p) => p.tmax.reduce((s, v, i) => s + (v + p.tmin[i]) / 2, 0) / 12;

  function vulnerabilidadePara(ctx, codigo, hKey) {
    const vd = ctx.vulnerabilidadeData;
    const v = vd?.municipios?.[codigo];
    const h = v?.h?.[hKey];
    if (!v || !h) return null;
    const cell = ctx.celulaDe(codigo);
    const al = ctx.alertasData?.horizontes?.[hKey]?.celulas?.[cell];
    const ext = ctx.extremosData?.celulas?.[cell]?.[hKey];
    const perfil = ctx.perfisData?.celulas?.[cell];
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

  function respostaMapaVulnerabilidade(ctx, anos) {
    const h = HORIZONTES[anos];
    const vd = ctx.vulnerabilidadeData;
    if (!h || !vd) return { status: 'sem_dados', pontos: [] };
    const pontos = [];
    for (const m of ctx.municipios) {
      if (!Number.isFinite(m.lat) || !Number.isFinite(m.lon)) continue;
      const hh = vd.municipios?.[m.codigo]?.h?.[h.key];
      if (!hh) continue;
      pontos.push({ c: m.codigo, n: m.nome, uf: m.uf, lat: +m.lat.toFixed(3), lon: +m.lon.toFixed(3), i: hh.indice, cl: hh.classe });
    }
    return { status: 'ok', horizonte: { anos, ...h }, classes: vd.classes, pontos };
  }

  async function get(path) {
    const ctx = await loadCtx();
    const url = new URL(path, location.href);
    const p = url.pathname;
    if (p === '/api/meta') return meta(ctx);
    if (p === '/api/health') return { status: 'ok' };
    if (p === '/api/municipios') return { status: 'ok', fonte: ctx.munisData?.fonte ?? null, municipios: ctx.municipios };
    if (p === '/api/mapa') {
      const anos = Number(url.searchParams.get('horizonte') || 10);
      return respostaMapa(ctx, anos);
    }
    if (p === '/api/mapa-vulnerabilidade') {
      const anos = Number(url.searchParams.get('horizonte') || 10);
      await carregarVuln(ctx);
      return respostaMapaVulnerabilidade(ctx, anos);
    }
    if (p.startsWith('/api/analogos/')) {
      const codigo = decodeURIComponent(p.slice('/api/analogos/'.length));
      const anos = Number(url.searchParams.get('horizonte') || 10);
      await carregarVuln(ctx);
      return respostaAnalogos(ctx, codigo, anos);
    }
    return { status: 'erro', mensagem: 'Rota não encontrada.' };
  }

  window.ApiLocal = { get };
})();
