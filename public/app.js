/* Geo Clima — Análogos Climáticos (frontend)
   Funciona como site estático: lê data/*.json pelo api-local.js (sem servidor Node).
   Dados reais: IBGE + clima atual observado NASA POWER (1985–2014) + projeções CMIP6 MRI-ESM2-0
   (SSP5-8,5, ESGF/NCI, grade ~125 km). */
(() => {
  'use strict';

  const $ = (id) => document.getElementById(id);
  const norm = (s) => (s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
  const nf1 = new Intl.NumberFormat('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  const nf0 = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 0 });
  const fmtSigned = (v, unit = '') => `${v > 0 ? '+' : v < 0 ? '−' : ''}${nf1.format(Math.abs(v))}${unit ? ' ' + unit : ''}`;
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const MESES = ['J', 'F', 'M', 'A', 'M', 'J', 'J', 'A', 'S', 'O', 'N', 'D'];

  const state = {
    meta: null,
    municipios: [],
    porCodigo: new Map(),
    horizonte: 10,
    selecionado: null,
    mapaCache: {},
    vulnMapaCache: {},
    camada: 'analogos',
    ativosVisiveis: false,
    ativosReqId: 0,
    ativosCache: new Map(),
    comparacao: [],
    compSeq: 0,
    camadas: null,
    reqId: 0,
    ultimo: null,
  };

  const map = L.map('mapa', { center: [-14.5, -53], zoom: 4, minZoom: 3, zoomControl: true, preferCanvas: true });
  L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
    attribution: '&copy; OpenStreetMap contributors', maxZoom: 19,
  }).addTo(map);

  const dotsLayer = L.layerGroup().addTo(map);
  const hiLayer = L.layerGroup().addTo(map);
  const assetsLayer = L.layerGroup();

  // ---------- Visualização (automático / celular / tablet / desktop) ----------
  const DEVICE_KEY = 'geoclima-device';
  const DEVICES = ['auto', 'mobile', 'tablet', 'desktop'];

  function devicePref() {
    try {
      const q = new URLSearchParams(location.search).get('device');
      if (DEVICES.includes(q)) return q;
      const saved = localStorage.getItem(DEVICE_KEY);
      if (DEVICES.includes(saved)) return saved;
    } catch (e) {}
    return 'auto';
  }

  function deviceAuto() {
    const w = window.innerWidth;
    const coarse = window.matchMedia && window.matchMedia('(pointer: coarse)').matches;
    if (w < 768) return 'mobile';
    if (w < 1024) return 'tablet';
    // tablet grande em modo paisagem com toque continua como tablet
    if (coarse && w < 1200) return 'tablet';
    return 'desktop';
  }

  function applyDevice(pref = devicePref(), opts = {}) {
    const dev = pref === 'auto' ? deviceAuto() : pref;
    const html = document.documentElement;
    if (html.dataset.device !== dev) {
      html.dataset.device = dev;
      // o mapa precisa recalcular o tamanho depois da troca de layout
      setTimeout(() => map.invalidateSize(), 60);
    }
    const sel = $('device-select');
    if (sel && sel.value !== pref) sel.value = pref;
    // desenhos de celular / tablet / desktop: marcados quando escolhidos;
    // no modo automático, o desenho do dispositivo em uso fica realçado (is-current)
    document.querySelectorAll('.device-btn').forEach((b) => {
      const on = b.dataset.deviceOpt === pref && pref !== 'auto';
      b.setAttribute('aria-pressed', String(on));
      b.classList.toggle('is-current', b.dataset.deviceOpt === dev && !on);
    });
    if (opts.save) {
      try {
        if (pref === 'auto') localStorage.removeItem(DEVICE_KEY);
        else localStorage.setItem(DEVICE_KEY, pref);
      } catch (e) {}
    }
    return dev;
  }

  function setDevicePref(pref) {
    applyDevice(pref, { save: true });
    // mantém a visualização escolhida no endereço (para recarregar ou compartilhar)
    const params = new URLSearchParams(location.search);
    if (pref === 'auto') params.delete('device');
    else params.set('device', pref);
    const qs = params.toString();
    history.replaceState(null, '', qs ? `?${qs}` : location.pathname);
  }

  function setupDeviceSwitch() {
    const sel = $('device-select');
    if (sel) sel.addEventListener('change', () => setDevicePref(sel.value));
    document.querySelectorAll('.device-btn').forEach((b) => {
      b.addEventListener('click', () => setDevicePref(b.dataset.deviceOpt));
    });
    let raf = 0;
    window.addEventListener('resize', () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => {
        if (devicePref() === 'auto') applyDevice('auto');
        map.invalidateSize();
      });
    });
  }

  // Aviso sobre o mapa (ex.: horizonte sem dados)
  const mapNotice = document.createElement('div');
  mapNotice.className = 'pin-label';
  mapNotice.style.cssText = 'position:absolute;z-index:800;top:12px;left:50%;transform:translateX(-50%);max-width:90%;white-space:normal;text-align:center;display:none';
  map.getContainer().appendChild(mapNotice);

  // ---------- Mapa ----------
  async function carregarMapa(horizonte) {
    if (state.mapaCache[horizonte]) return state.mapaCache[horizonte];
    const data = await window.ApiLocal.get(`/api/mapa?horizonte=${horizonte}`);
    state.mapaCache[horizonte] = data;
    return data;
  }

  const VULN_CORES = ['#2e9e6b', '#d9a400', '#e5731f', '#c82828'];
  const VULN_ROTULOS = ['Baixa', 'Média', 'Alta', 'Muito alta'];

  async function carregarMapaVuln(horizonte) {
    if (state.vulnMapaCache[horizonte]) return state.vulnMapaCache[horizonte];
    const data = await window.ApiLocal.get(`/api/mapa-vulnerabilidade?horizonte=${horizonte}`);
    state.vulnMapaCache[horizonte] = data;
    return data;
  }

  async function renderMapa() {
    dotsLayer.clearLayers();
    const vuln = state.camada === 'vulnerabilidade';
    const data = vuln ? await carregarMapaVuln(state.horizonte) : await carregarMapa(state.horizonte);
    if (data.status !== 'ok' || !data.pontos?.length) {
      mapNotice.textContent = vuln ? 'Mapa de vulnerabilidade sem dados para este horizonte.' : 'Mapa sem dados para este horizonte.';
      mapNotice.style.display = 'block';
      return;
    }
    mapNotice.style.display = 'none';
    for (const p of data.pontos) {
      const marker = L.circleMarker([p.lat, p.lon], vuln ? {
        radius: 4.4, color: VULN_CORES[p.cl] || '#6b4a80', weight: 0.5, fillColor: VULN_CORES[p.cl] || '#6b4a80', fillOpacity: 0.8,
      } : {
        radius: 4.2, color: '#6b4a80', weight: 0.6, fillColor: '#8a5f9c', fillOpacity: 0.5,
      });
      if (vuln) marker.bindTooltip(`${esc(p.n)} — ${esc(p.uf)}: índice ${nf0.format(p.i)} (${VULN_ROTULOS[p.cl] || ''})`, { direction: 'top', offset: [0, -6] });
      marker.on('click', () => selecionar(p.c, { scroll: false }));
      dotsLayer.addLayer(marker);
    }
    atualizarCamadas();
  }

  function setupCamadas() {
    const ctrl = L.control({ position: 'topright' });
    ctrl.onAdd = () => {
      const div = L.DomUtil.create('div', 'mapa-camadas');
      div.innerHTML = '<button type="button" data-camada="analogos">Análogos</button><button type="button" data-camada="vulnerabilidade">Vulnerabilidade</button>';
      L.DomEvent.disableClickPropagation(div);
      L.DomEvent.disableScrollPropagation(div);
      div.querySelectorAll('button').forEach((b) => b.addEventListener('click', () => {
        if (state.camada === b.dataset.camada) return;
        state.camada = b.dataset.camada;
        atualizarCamadas();
        renderMapa();
      }));
      return div;
    };
    ctrl.addTo(map);
    const leg = L.control({ position: 'bottomleft' });
    leg.onAdd = () => {
      const div = L.DomUtil.create('div', 'mapa-legenda');
      div.id = 'mapa-legenda';
      div.hidden = true;
      div.innerHTML = '<b>Vulnerabilidade</b>' + VULN_ROTULOS.map((r, i) => `<span><i style="background:${VULN_CORES[i]}"></i>${r}</span>`).join('');
      return div;
    };
    leg.addTo(map);
    atualizarCamadas();
  }

  function atualizarCamadas() {
    document.querySelectorAll('.mapa-camadas button').forEach((b) => {
      const on = b.dataset.camada === state.camada;
      b.classList.toggle('active', on);
      b.setAttribute('aria-pressed', String(on));
    });
    const leg = $('mapa-legenda');
    if (leg) leg.hidden = state.camada !== 'vulnerabilidade';
  }

  function limparDestaques() {
    hiLayer.clearLayers();
  }

  function renderDestaques(res) {
    limparDestaques();
    const m = res.municipio;
    const a = res.analogo;
    const sel = L.circleMarker([m.lat, m.lon], { radius: 9, color: '#ffffff', weight: 2, fillColor: '#e5484d', fillOpacity: 0.95 }).addTo(hiLayer);
    const an = L.circleMarker([a.lat, a.lon], { radius: 9, color: '#ffffff', weight: 2, fillColor: '#0f9d76', fillOpacity: 0.95 }).addTo(hiLayer);
    L.polyline([[m.lat, m.lon], [a.lat, a.lon]], { color: '#e5484d', weight: 2.5, opacity: 0.85, dashArray: '6 6' }).addTo(hiLayer);
    sel.bindTooltip(`<b>${esc(m.nome)} (${esc(m.uf)})</b><br>Clima futuro ${esc(res.horizonte.futuro)}`, { direction: 'top', offset: [0, -8] });
    an.bindTooltip(`<b>Análogo: ${esc(a.nome)} (${esc(a.uf)})</b><br>Clima atual observado 1985–2014`, { direction: 'top', offset: [0, -8] });
    const bounds = L.latLngBounds([[m.lat, m.lon], [a.lat, a.lon]]).pad(0.35);
    map.fitBounds(bounds, { maxZoom: 6, animate: true });
  }

  // ---------- Gráficos ----------
  function lineChart(svg, series, { unit, decimals = 1, zeroBase = false }) {
    const W = 560, H = 240, padL = 46, padR = 16, padT = 16, padB = 30;
    const all = series.flatMap((s) => s.values).filter(Number.isFinite);
    if (!all.length) { svg.innerHTML = ''; return; }
    let min = Math.min(...all), max = Math.max(...all);
    if (zeroBase) min = 0;
    if (min === max) { min -= 1; max += 1; }
    const span = max - min;
    min = zeroBase ? 0 : min - span * 0.1;
    max = max + span * 0.1;
    const x = (i) => padL + (i * (W - padL - padR)) / 11;
    const y = (v) => padT + ((max - v) / (max - min)) * (H - padT - padB);
    let out = '';
    const ticks = 4;
    for (let t = 0; t <= ticks; t++) {
      const v = min + ((max - min) * t) / ticks;
      const yy = y(v);
      out += `<line x1="${padL}" y1="${yy}" x2="${W - padR}" y2="${yy}" stroke="#e8edf3" stroke-width="1"/>`;
      out += `<text x="${padL - 8}" y="${yy + 4}" text-anchor="end" font-size="11" fill="#7a889b">${v.toLocaleString('pt-BR', { maximumFractionDigits: zeroBase ? 0 : 1 })}</text>`;
    }
    MESES.forEach((lab, i) => {
      out += `<text x="${x(i)}" y="${H - 8}" text-anchor="middle" font-size="11" fill="#7a889b">${lab}</text>`;
    });
    for (const s of series) {
      const pts = s.values.map((v, i) => `${x(i)},${y(v)}`).join(' ');
      if (s.area && s.values.every(Number.isFinite)) {
        out += `<polygon points="${padL},${y(zeroBase ? 0 : min)} ${pts} ${x(11)},${y(zeroBase ? 0 : min)}" fill="${s.color}" opacity="0.06"/>`;
      }
      out += `<polyline points="${pts}" fill="none" stroke="${s.color}" stroke-width="2.5" stroke-linejoin="round" stroke-linecap="round"/>`;
      s.values.forEach((v, i) => {
        if (!Number.isFinite(v)) return;
        out += `<circle cx="${x(i)}" cy="${y(v)}" r="3.2" fill="#fff" stroke="${s.color}" stroke-width="2"><title>${esc(s.name)} · ${MESES[i]}: ${v.toLocaleString('pt-BR', { maximumFractionDigits: decimals })} ${unit}</title></circle>`;
      });
    }
    svg.innerHTML = out;
  }

  // ---------- Painel ----------
  function mostrarSemDados(res) {
    $('resultado').hidden = true;
    $('estado-inicial').hidden = true;
    $('sem-dados').hidden = false;
    $('sem-dados-msg').textContent = res.mensagem || 'Sem dados para este município/horizonte.';
    limparDestaques();
  }

  function renderResultado(res) {
    if (res.status !== 'ok') { mostrarSemDados(res); return; }
    state.ultimo = res;
    $('estado-inicial').hidden = true;
    $('sem-dados').hidden = true;
    $('resultado').hidden = false;

    const m = res.municipio, a = res.analogo, an = res.perfil.anomalia;
    $('cidade-nome').textContent = `${m.nome} — ${m.uf}`;
    const tendencia = an.tempMedia >= 0 ? 'mais quente' : 'mais frio';
    const chuvaTxt = an.precipAnualPct > 0 ? `${Math.abs(an.precipAnualPct)}% maior` : an.precipAnualPct < 0 ? `${Math.abs(an.precipAnualPct)}% menor` : 'estável';
    $('cidade-resumo').innerHTML =
      `Em cenário de altas emissões (SSP5-8,5), o clima projetado para ${esc(m.nome)} em <b>${esc(res.horizonte.futuro)}</b> tende a ser ` +
      `<b>${nf1.format(Math.abs(an.tempMedia))} °C ${tendencia}</b> na temperatura média e <b>${fmtSigned(an.tmaxMedia, '°C')}</b> na máxima média, com ` +
      `chuva anual <b>${esc(chuvaTxt)}</b> (mudança projetada pelo CMIP6). Clima atual observado (1985–2014, NASA POWER): ${nf0.format(an.precipAnualBase)} mm/ano.`;
    $('cidade-meta').textContent = `Perfil da célula de grade ${res.municipio.celula.replace('_', ' / ')} (${nf1.format(res.gradeGraus)}°) mais próxima do centroide municipal · código IBGE ${m.codigo}.`;

    $('analogo-nome').textContent = `${a.nome} — ${a.uf}`;
    $('analogo-resumo').innerHTML =
      `O clima futuro de ${esc(m.nome)} (${esc(res.horizonte.futuro)}) é mais parecido com o clima <b>atual</b> de ${esc(a.nome)} (${esc(a.uf)}). ` +
      `Similaridade de <b>${a.similaridade}%</b> entre perfis mensais de temperatura e chuva.`;
    $('analogo-meta').textContent = `Distância entre cidades: ${nf0.format(a.distanciaSelecionadoKm)} km · código IBGE ${a.codigo} · base observada 1985–2014 (NASA POWER).`;

    const setStat = (id, text, cls = '') => { const el = $(id); el.textContent = text; el.className = 'stat-value ' + cls; };
    setStat('st-tempmedia', fmtSigned(an.tempMedia, '°C'), an.tempMedia > 0 ? 'up' : 'down');
    setStat('st-tmax', fmtSigned(an.tmaxMedia, '°C'), an.tmaxMedia > 0 ? 'up' : 'down');
    setStat('st-precip', fmtSigned(an.precipAnualPct, '%'), an.precipAnualPct < 0 ? 'down' : '');
    setStat('st-sim', `${a.similaridade}%`, 'good');

    $('chart-fut-label').textContent = `Futuro ${res.horizonte.futuro}`;
    $('chart-fut-label2').textContent = `Futuro ${res.horizonte.futuro}`;
    lineChart($('chart-temp'), [
      { name: 'Clima atual observado 1985–2014', values: res.perfil.base.tmax, color: '#8b97a8' },
      { name: `Futuro ${res.horizonte.futuro}`, values: res.perfil.futuro.tmax, color: '#0f9d76', area: true },
    ], { unit: '°C', decimals: 1 });
    lineChart($('chart-precip'), [
      { name: 'Clima atual observado 1985–2014', values: res.perfil.base.precip, color: '#8b97a8' },
      { name: `Futuro ${res.horizonte.futuro}`, values: res.perfil.futuro.precip, color: '#0f9d76', area: true },
    ], { unit: 'mm', decimals: 0, zeroBase: true });

    const ol = $('top-analogos');
    ol.innerHTML = '';
    for (const t of res.top.slice(1)) {
      const li = document.createElement('li');
      li.innerHTML = `<b>${esc(t.nome)} — ${esc(t.uf)}</b> <span>· similaridade ${t.similaridade}% · ${nf0.format(t.distanciaKm)} km</span>`;
      li.addEventListener('click', () => selecionar(t.codigo, { scroll: true }));
      ol.appendChild(li);
    }
    if (!ol.children.length) ol.innerHTML = '<li style="cursor:default;border:0">Sem outros análogos disponíveis.</li>';

    renderEnso(res.enso);
    renderExtremos(res.extremos, res.horizonte);
    renderBoletim(res);
    renderPainel(res);
    renderPlano(res);
    renderGuia(res);
    if (state.comparacao[0] !== res.municipio.codigo) state.comparacao = [res.municipio.codigo];
    renderComparacao(res);
  }

  function renderEnso(e) {
    const card = $('enso-card');
    if (!e || (!e.elNino && !e.laNina)) { card.hidden = true; return; }
    card.hidden = false;
    const linha = (rotulo, valor, cls) => `<div class="enso-row"><span>${rotulo}</span><b class="${cls}">${valor}</b></div>`;
    const col = (fase, prefixo) => {
      const d = e[fase];
      if (!d) { $(prefixo).innerHTML = linha('Sem dados para esta fase', '—', ''); return; }
      const clsT = d.tempMediaC > 0 ? 'up' : d.tempMediaC < 0 ? 'down' : '';
      const clsP = d.precipPct < 0 ? 'down' : d.precipPct > 0 ? 'up' : '';
      const temChuva = Number.isFinite(d.precipPct);
      $(prefixo).innerHTML =
        linha('Temperatura média', fmtSigned(d.tempMediaC, '°C'), clsT) +
        linha('Temperatura máxima', fmtSigned(d.tmaxC, '°C'), '') +
        linha('Chuva anual (CHIRPS)', temChuva ? fmtSigned(d.precipPct, '%') : 'sem dados', temChuva ? clsP : '');
    };
    col('elNino', 'enso-el');
    col('laNina', 'enso-la');
    const eventosDe = (fase) => {
      const ev = e.anos.eventos?.[fase];
      if (ev?.length) return ev.map((x) => `${x.ano} (pico ${fmtSigned(x.picoC, '°C')} em ${x.picoEstacao})`).join(', ');
      return (e.anos[fase] || []).join(', ');
    };
    $('enso-el-n').textContent = `(${e.anos.elNino.length} ${e.anos.elNino.length === 1 ? 'ano' : 'anos'})`;
    $('enso-la-n').textContent = `(${e.anos.laNina.length} ${e.anos.laNina.length === 1 ? 'ano' : 'anos'})`;
    $('enso-anos').innerHTML =
      `<b>El Niño forte</b> (ONI ≥ +1,0 °C por pelo menos 4 estações seguidas, ~6 meses): ${esc(eventosDe('elNino'))}. ` +
      `<b>La Niña forte</b> (ONI ≤ −1,0 °C por pelo menos 4 estações seguidas): ${esc(eventosDe('laNina'))}. ` +
      `Ano do evento = ano do DJF (dez–fev) em que ele amadurece: o ano do pico, se o pico já é um DJF; senão o ano seguinte. Os demais ${e.anos.neutro.length} anos não tiveram evento forte (neutros ou fracos/moderados) e ficam fora da comparação. ` +
      `Anomalias em relação à média observada de 1985–2014: temperatura do NASA POWER / MERRA-2 no ponto da célula; chuva do CHIRPS v3.0 (satélite), média da área da célula.`;
    $('enso-nota').textContent = e.nota;
  }

  // Indicadores de eventos extremos: base observada (1985–2014) e horizonte projetado.
  function renderExtremos(x, horizonte) {
    const card = $('extremos-card');
    if (!x || !x.base) { card.hidden = true; return; }
    card.hidden = false;
    const b = x.base, f = x.futuro || {};
    const num = (v, dec = 1) => (Number.isFinite(v) ? v.toLocaleString('pt-BR', { minimumFractionDigits: dec, maximumFractionDigits: dec }).replace('-', '−') : 'sem dados');
    const pct = (v) => (Number.isFinite(v) ? `${num(v)}%` : 'sem dados');
    const dias = (v) => (Number.isFinite(v) ? `${num(v)} d` : 'sem dados');
    const diasInt = (v) => (Number.isFinite(v) ? `${nf0.format(v)} d` : 'sem dados');
    const deltaBox = (d, unit, piorPositivo) => {
      if (!Number.isFinite(d)) return '';
      const cls = Math.abs(d) < 0.05 || piorPositivo === null ? '' : (d > 0) === piorPositivo ? 'up' : 'down';
      const sinal = d > 0 ? '+' : d < 0 ? '−' : '';
      return ` <em class="${cls}">(${sinal}${nf1.format(Math.abs(d))}${unit})</em>`;
    };
    const row = (rotulo, bv, fv, { fmt = (v) => num(v), unit = '', piorPositivo = true } = {}) => {
      const ok = Number.isFinite(bv) && Number.isFinite(fv);
      const d = ok ? fv - bv : NaN;
      return `<div class="ext-row"><span>${rotulo}</span><b>${fmt(bv)} <i>→</i> ${fmt(fv)}${ok ? deltaBox(d, unit, piorPositivo) : ''}</b></div>`;
    };
    const semDados = '<div class="ext-row"><span>Sem dados para este indicador</span><b>—</b></div>';

    $('extremos-periodo').textContent =
      `Cada linha mostra: base ${x.periodoBase || '1985–2014'} (observado) → projetado ${horizonte?.futuro || ''} (CMIP6); entre parênteses, a mudança. ` +
      `Base: NASA POWER (temperatura diária) e CHIRPS (chuva mensal). Projeções: CMIP6 MRI-ESM2-0, SSP5-8,5 (o mesmo modelo e cenário dos análogos). Para dias secos, a mudança é medida contra o CMIP6 em 1985–2014 (a chuva diária do modelo tem viés em relação à observação).`;

    const sb = b.spi12, sf = f.spi12;
    $('ext-spi').innerHTML = (!sb || !sf) ? semDados :
      row('Meses em seca severa ou extrema (SPI-12 ≤ −1,5)', sb.secoPct, sf.secoPct, { fmt: pct, unit: ' p.p.' }) +
      row('Meses com chuva muito acima do normal (SPI-12 ≥ +1,5)', sb.chuvaPct, sf.chuvaPct, { fmt: pct, unit: ' p.p.', piorPositivo: null }) +
      row('Pior SPI-12 do período', sb.spiMin, sf.spiMin, { piorPositivo: false });

    const cb = b.diasSecos, cf = f.diasSecos;
    const mb = x.modeloBase?.diasSecos;
    const rowCdd = (rotulo, bv, mv, fv, fmt) => {
      const ok = [bv, fv, mv].every(Number.isFinite);
      const d = ok ? fv - mv : NaN;
      const cls = !Number.isFinite(d) ? '' : Math.abs(d) < 0.05 ? '' : d > 0 ? 'up' : 'down';
      const sinal = d > 0 ? '+' : d < 0 ? '−' : '';
      const dTxt = Number.isFinite(d) ? ` <em class="${cls}">(${sinal}${nf1.format(Math.abs(d))} d)</em>` : '';
      return `<div class="ext-row"><span>${rotulo}</span><b>${fmt(bv)} <i>→</i> ${fmt(fv)}${dTxt}</b>` +
        (ok ? `<small class="muted">Observado → projetado; a mudança é em relação ao CMIP6 no período-base (1985–2014: ${fmt(mv)}).</small>` : '') + '</div>';
    };
    $('ext-cdd').innerHTML = (!cb || !cf) ? semDados :
      rowCdd('Maior sequência seca do ano, média anual', cb.mediaAnual, mb?.mediaAnual, cf.mediaAnual, dias) +
      rowCdd('Maior sequência seca do período', cb.maior, mb?.maior, cf.maior, diasInt);

    const hb = b.ondasCalor, hf = f.ondasCalor;
    $('ext-calor').innerHTML = (!hb || !hf) ? semDados :
      row('Ondas de calor por ano (3 dias ou mais)', hb.eventosAno, hf.eventosAno, { fmt: (v) => num(v), unit: '/ano' }) +
      row('Dias por ano em ondas de calor', hb.diasAno, hf.diasAno, { fmt: dias, unit: ' d' }) +
      row('Maior onda de calor do período', hb.maior, hf.maior, { fmt: diasInt, unit: ' d' });

    $('extremos-nota').textContent =
      `SPI-12: somas móveis de 12 meses com gama ajustada por mês (referência 1986–2014). ` +
      `Dia seco: chuva < 1 mm. Onda de calor: 3 dias ou mais consecutivos com Tmax acima do percentil 90 de 1985–2014 ` +
      `(janela de ±7 dias em torno de cada dia do ano), com limiares do NASA POWER no observado e do próprio CMIP6 no projetado. ` +
      (x.nota || '');
  }

  // ---------- Alerta, relatório CSV e boletim em PDF ----------
  const ALERTA_CLASSES = ['nivel-0', 'nivel-1', 'nivel-2', 'nivel-3'];
  const RECOMENDACOES = {
    seca: 'Água: reservatórios, cisternas e captação de chuva; irrigação eficiente; plano de abastecimento e busca ativa de famílias em situação de seca.',
    chuva: 'Chuva extrema: drenagem urbana e limpeza de galerias; mapa de áreas de alagamento; alerta comunitário; revisão de pontes e travessias.',
    diasSecos: 'Solo e produção: cobertura vegetal e plantio direto; calendário agrícola adaptado; estoque de água para animais; segurança hídrica rural.',
    calor: 'Calor: sombra e arborização em escolas, UBS e praças; horários alternativos de aula e trabalho; abrigos climatizados; alerta de saúde para idosos.',
  };
  const recomendacoesDe = (alertas) => {
    const tipos = [...new Set((alertas?.alerta?.motivos || []).map((m) => m.tipo))];
    const lista = tipos.map((t) => RECOMENDACOES[t]).filter(Boolean);
    lista.push('Manter o monitoramento dos indicadores e revisar este boletim a cada novo horizonte ou nova versão dos dados.');
    return lista;
  };

  // Plano de adaptação: ações com metas, responsáveis e prazos editáveis.
  const PLANO_ACOES = {
    seca: {
      acao: 'Criar plano de segurança hídrica e ampliar reservação de água',
      meta: 'Reduzir em 20% os meses em seca severa ou extrema no horizonte',
      responsavel: 'Secretaria de Meio Ambiente e Defesa Civil',
      prazo: '12 meses',
    },
    chuva: {
      acao: 'Atualizar o plano de drenagem e o mapa de áreas de alagamento',
      meta: 'Mapear 100% das áreas de alagamento críticas e limpar a drenagem',
      responsavel: 'Secretaria de Obras e Defesa Civil',
      prazo: '12 meses',
    },
    diasSecos: {
      acao: 'Adotar solo conservado e estoque de água na zona rural',
      meta: 'Ampliar em 30% a área com cobertura vegetal ou plantio direto',
      responsavel: 'Secretaria de Agricultura e assistência técnica',
      prazo: '24 meses',
    },
    calor: {
      acao: 'Criar abrigos climáticos e plano de saúde para ondas de calor',
      meta: 'Ter abrigos climáticos em escolas, UBS e praças em todos os distritos',
      responsavel: 'Secretarias de Saúde e Educação',
      prazo: '12 meses',
    },
    monitoramento: {
      acao: 'Implantar monitoramento anual dos indicadores e revisar o plano',
      meta: 'Revisar o painel e o plano a cada 12 meses',
      responsavel: 'Prefeitura, Defesa Civil e conselho municipal',
      prazo: '48 meses',
    },
  };

  function acoesPlanoPadrao(res) {
    const tipos = [...new Set((res.alertas?.alerta?.motivos || []).map((m) => m.tipo))];
    const ids = tipos.filter((t) => PLANO_ACOES[t]);
    ids.push('monitoramento');
    return ids.map((id) => ({ id, ...PLANO_ACOES[id] }));
  }

  function planoChave(res) {
    return `geoclima-plano-v1:${res.municipio.codigo}:${res.horizonte.anos}`;
  }

  function lerPlanoSalvo(res) {
    try { return JSON.parse(localStorage.getItem(planoChave(res)) || '{}') || {}; }
    catch (e) { return {}; }
  }

  function salvarPlano(res, dados) {
    try { localStorage.setItem(planoChave(res), JSON.stringify(dados)); } catch (e) {}
  }

  function acoesPlanoComValores(res) {
    const salvo = lerPlanoSalvo(res);
    return acoesPlanoPadrao(res).map((a) => ({ ...a, ...(salvo[a.id] || {}) }));
  }

  function salvarPlanoDoDom(avisar = true) {
    const res = state.ultimo;
    const box = $('plano-acoes');
    if (!res || !box) return;
    const dados = {};
    box.querySelectorAll('.plano-item').forEach((item) => {
      const campo = (nome) => item.querySelector(`[data-campo="${nome}"]`)?.value?.trim() || '';
      dados[item.dataset.id] = { meta: campo('meta'), responsavel: campo('responsavel'), prazo: campo('prazo') };
    });
    salvarPlano(res, dados);
    const fb = $('plano-feedback');
    if (fb && avisar) fb.textContent = 'Plano salvo neste navegador.';
  }

  function renderPlano(res) {
    const box = $('plano-acoes');
    if (!box) return;
    const acoes = acoesPlanoComValores(res);
    box.innerHTML = acoes.map((a, i) =>
      `<div class="plano-item" data-id="${esc(a.id)}">` +
        `<p class="plano-acao"><b>${i + 1}.</b> ${esc(a.acao)}</p>` +
        `<div class="plano-fields">` +
          `<label><span>Meta</span><input data-campo="meta" type="text" value="${esc(a.meta)}" /></label>` +
          `<label><span>Responsável</span><input data-campo="responsavel" type="text" value="${esc(a.responsavel)}" /></label>` +
          `<label><span>Prazo</span><input data-campo="prazo" type="text" value="${esc(a.prazo)}" /></label>` +
        `</div>` +
      `</div>`
    ).join('');
    box.oninput = () => salvarPlanoDoDom(true);
    const fb = $('plano-feedback');
    if (fb) fb.textContent = '';
  }

  function renderBoletim(res) {
    const card = $('boletim-card');
    const a = res.alertas;
    if (!a || !a.alerta) { card.hidden = true; return; }
    card.hidden = false;
    const nivel = a.alerta.nivel;
    const rotulo = a.niveis?.find((n) => n.nivel === nivel)?.rotulo || a.alerta.nivelTexto || '—';
    const motivos = a.alerta.motivos || [];
    $('boletim-periodo').textContent =
      `Alerta calculado para ${res.horizonte.futuro} a partir dos indicadores de eventos extremos (base ${a.base || '1985–2014'}; projeção CMIP6 MRI-ESM2-0, SSP5-8,5). ` +
      `Critérios: seca ≤ −1,5 em ≥ 10% dos meses (ou +5 p.p.); chuva ≥ +1,5 em ≥ 15% (ou +5 p.p.); dias secos +10 dias; ondas de calor +15 dias ou +3 eventos por ano.`;
    $('alerta-box').innerHTML =
      `<div class="alerta-nivel ${ALERTA_CLASSES[nivel] || 'nivel-0'}"><span>Nível de alerta</span><strong>${esc(rotulo)}</strong></div>` +
      (motivos.length
        ? `<ul class="alerta-motivos">${motivos.map((m) => `<li>${esc(m.texto)}</li>`).join('')}</ul>`
        : '<p class="alerta-sem">Nenhum critério de alerta foi atendido neste horizonte.</p>');
    const ct = a.contagem || {};
    $('alerta-contagem').textContent =
      `No horizonte ${a.horizonte || res.horizonte.futuro}, dos ${nf0.format(a.municipiosAvaliados || 0)} municípios avaliados: ` +
      `${nf0.format(ct[3] || 0)} em alerta severo, ${nf0.format(ct[2] || 0)} em alerta, ${nf0.format(ct[1] || 0)} em atenção e ${nf0.format(ct[0] || 0)} sem alerta.`;
    $('boletim-nota').textContent = 'O botão abre a impressão do navegador para salvar o boletim em PDF, com alertas por célula de ~125 km e nível igual ao número de critérios atendidos.';
  }

  function csvEscape(v) {
    const s = String(v ?? '');
    return /[";\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  }

  function buildCsv(res) {
    const m = res.municipio, a = res.anomalia || res.perfil.anomalia, an = res.analogo;
    const x = res.extremos, al = res.alertas;
    const linhas = [];
    const numCsv = (v) => (typeof v === 'number' && Number.isFinite(v) ? String(v).replace('.', ',') : v);
    const add = (secao, indicador, mes, unidade, base, modeloBase, futuro, obs = '') =>
      linhas.push([secao, indicador, mes, unidade, numCsv(base), numCsv(modeloBase), numCsv(futuro), obs].map(csvEscape).join(';'));
    linhas.push('secao;indicador;mes;unidade;base;modelo_base;futuro;observacao');
    add('cabecalho', 'Município', '', '', m.nome, '', '', `UF ${m.uf} · código IBGE ${m.codigo}`);
    add('cabecalho', 'Horizonte', '', '', '1985–2014', '', res.horizonte.futuro, `Próximos ${res.horizonte.anos} anos`);
    add('cabecalho', 'Cenário', '', '', '', '', res.cenario, res.modelo || '');
    add('cabecalho', 'Gerado em', '', '', '', '', new Date().toISOString(), 'Geo Clima — Análogos Climáticos');
    add('cabecalho', 'Nível de alerta', '', '', '', '', al?.alerta ? (al.niveis?.find((n) => n.nivel === al.alerta.nivel)?.rotulo || al.alerta.nivelTexto || '') : 'sem dados', (al?.alerta?.motivos || []).map((k) => k.texto).join(' | '));
    add('cabecalho', 'Fonte base (clima atual)', '', '', '', '', '', res.perfil?.base?.fonte || res.fonteBase || 'NASA POWER / MERRA-2 (1985–2014)');
    add('cabecalho', 'Fonte projetada (perfil)', '', '', '', '', '', res.perfil?.futuro?.fonte || res.fonte || '');
    add('cabecalho', 'Fonte observada (extremos)', '', '', '', '', '', res.extremos?.fonteObservado || 'Base 1985–2014');
    add('cabecalho', 'Fonte projetada (extremos)', '', '', '', '', '', res.extremos?.fonteProjetado || res.fonte || '');

    const obsDelta = 'Mudança projetada: CMIP6 futuro − CMIP6 1985–2014 (modelo_base). O viés do modelo não entra aqui.';
    add('anomalia', 'Δ temperatura média', '', '°C', 0, '', a.tempMedia, obsDelta);
    add('anomalia', 'Δ temperatura máxima', '', '°C', 0, '', a.tmaxMedia, obsDelta);
    add('anomalia', 'Δ temperatura mínima', '', '°C', 0, '', a.tminMedia, obsDelta);
    add('anomalia', 'Chuva anual', '', 'mm/ano', a.precipAnualBase, a.precipAnualModeloBase, a.precipAnualFuturo, 'Base: NASA POWER observado; modelo_base e futuro: CMIP6');
    add('anomalia', 'Chuva anual', '', '%', 0, '', a.precipAnualPct, 'Mudança projetada: CMIP6 futuro − CMIP6 1985–2014 (modelo_base)');

    const meses = ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez'];
    for (let i = 0; i < 12; i++) {
      add('perfil_mensal', 'Tmax', meses[i], '°C', res.perfil.base.tmax[i], res.perfil.modeloBase?.tmax?.[i] ?? '', res.perfil.futuro.tmax[i]);
      add('perfil_mensal', 'Tmin', meses[i], '°C', res.perfil.base.tmin[i], res.perfil.modeloBase?.tmin?.[i] ?? '', res.perfil.futuro.tmin[i]);
      add('perfil_mensal', 'Chuva', meses[i], 'mm', res.perfil.base.precip[i], res.perfil.modeloBase?.precip?.[i] ?? '', res.perfil.futuro.precip[i]);
    }

    add('analogo', 'Melhor análogo', '', '', `${an.nome} — ${an.uf}`, '', '', `Código IBGE ${an.codigo}`);
    add('analogo', 'Similaridade', '', '%', an.similaridade, '', '');
    add('analogo', 'Distância entre cidades', '', 'km', an.distanciaSelecionadoKm, '', '');

    const eb = x?.base || {}, ef = x?.futuro || {}, em = x?.modeloBase || {};
    add('extremos', 'SPI-12: meses em seca severa/extrema (≤ −1,5)', '', '%', eb.spi12?.secoPct, '', ef.spi12?.secoPct);
    add('extremos', 'SPI-12: meses com chuva muito acima do normal (≥ +1,5)', '', '%', eb.spi12?.chuvaPct, '', ef.spi12?.chuvaPct);
    add('extremos', 'SPI-12: pior SPI do período', '', '', eb.spi12?.spiMin, '', ef.spi12?.spiMin);
    add('extremos', 'Dias secos consecutivos: maior sequência do ano (média anual)', '', 'dias', eb.diasSecos?.mediaAnual, em.diasSecos?.mediaAnual, ef.diasSecos?.mediaAnual, 'Mudança comparada ao CMIP6 em 1985–2014 (modelo_base)');
    add('extremos', 'Dias secos consecutivos: maior sequência do período', '', 'dias', eb.diasSecos?.maior, em.diasSecos?.maior, ef.diasSecos?.maior, 'Mudança comparada ao CMIP6 em 1985–2014 (modelo_base)');
    add('extremos', 'Ondas de calor: eventos por ano', '', 'eventos/ano', eb.ondasCalor?.eventosAno, '', ef.ondasCalor?.eventosAno);
    add('extremos', 'Ondas de calor: dias por ano', '', 'dias/ano', eb.ondasCalor?.diasAno, '', ef.ondasCalor?.diasAno);
    add('extremos', 'Ondas de calor: maior onda do período', '', 'dias', eb.ondasCalor?.maior, '', ef.ondasCalor?.maior);

    const e = res.enso;
    if (e) {
      add('enso', 'El Niño forte: anomalia de temperatura média', '', '°C', e.elNino?.tempMediaC, '', '', 'Anos: ' + (e.anos?.elNino || []).join(', '));
      add('enso', 'El Niño forte: anomalia de temperatura máxima', '', '°C', e.elNino?.tmaxC, '', '');
      add('enso', 'El Niño forte: chuva anual (CHIRPS)', '', '%', e.elNino?.precipPct, '', '');
      add('enso', 'La Niña forte: anomalia de temperatura média', '', '°C', e.laNina?.tempMediaC, '', '', 'Anos: ' + (e.anos?.laNina || []).join(', '));
      add('enso', 'La Niña forte: anomalia de temperatura máxima', '', '°C', e.laNina?.tmaxC, '', '');
      add('enso', 'La Niña forte: chuva anual (CHIRPS)', '', '%', e.laNina?.precipPct, '', '');
    }

    const v = res.vulnerabilidade;
    if (v) {
      const rot = v.classes?.find((c) => c.id === v.classe)?.rotulo || '';
      add('vulnerabilidade', 'Índice de vulnerabilidade climática', '', '0-100', '', '', v.indice, `Classe ${rot} · posição ${v.posicao} de ${v.avaliados} municípios`);
      add('vulnerabilidade', 'Exposição climática', '', '0-100', '', '', v.dimensoes?.exposicao, 'Percentil nacional (100 = mais vulnerável)');
      add('vulnerabilidade', 'Social', '', '0-100', '', '', v.dimensoes?.social);
      add('vulnerabilidade', 'Habitação e saneamento', '', '0-100', '', '', v.dimensoes?.habitacional);
      add('vulnerabilidade', 'Capacidade institucional', '', '0-100', '', '', v.dimensoes?.institucional);
      add('vulnerabilidade', 'Rendimento domiciliar nominal mensal per capita', '', 'R$/mês', '', '', v.indicadores?.renda, 'Censo 2022; maior renda = menor vulnerabilidade no índice');
      add('vulnerabilidade', 'Pessoas de 15 anos ou mais não alfabetizadas', '', '%', '', '', v.indicadores?.analfabetismo);
      add('vulnerabilidade', 'Domicílios sem ligação à rede de água', '', '%', '', '', v.indicadores?.semAgua);
      add('vulnerabilidade', 'Domicílios com esgotamento inadequado', '', '%', '', '', v.indicadores?.esgotoInad);
      add('vulnerabilidade', 'Domicílios sem coleta de lixo', '', '%', '', '', v.indicadores?.lixoInad);
      add('vulnerabilidade', 'Possui Plano Diretor', '', 'sim=1, não=0', '', '', v.indicadores?.planoDiretor);
    }
    return '\uFEFF' + linhas.join('\r\n') + '\r\n';
  }

  function baixarArquivo(nome, conteudo, tipo) {
    const blob = new Blob([conteudo], { type: tipo });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = nome;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
  }

  // ---------- XLSX (ZIP sem compressão, sem biblioteca externa) ----------
  function parseCsvRows(csv) {
    const text = String(csv || '').replace(/^\uFEFF/, '');
    const rows = [];
    let row = [], field = '', quoted = false;
    for (let i = 0; i < text.length; i++) {
      const c = text[i];
      if (quoted) {
        if (c === '"' && text[i + 1] === '"') { field += '"'; i++; }
        else if (c === '"') quoted = false;
        else field += c;
      } else if (c === '"') quoted = true;
      else if (c === ';') { row.push(field); field = ''; }
      else if (c === '\n') { row.push(field); rows.push(row); row = []; field = ''; }
      else if (c !== '\r') field += c;
    }
    if (field || row.length) { row.push(field); rows.push(row); }
    return rows.filter((r) => r.some((x) => String(x).trim() !== ''));
  }

  function crc32(bytes) {
    let crc = 0xFFFFFFFF;
    for (let i = 0; i < bytes.length; i++) {
      let c = (crc ^ bytes[i]) & 0xFF;
      for (let k = 0; k < 8; k++) c = (c & 1) ? (0xEDB88320 ^ (c >>> 1)) : (c >>> 1);
      crc = (crc >>> 8) ^ c;
    }
    return (crc ^ 0xFFFFFFFF) >>> 0;
  }

  function zipStore(entries) {
    const enc = new TextEncoder();
    const chunks = [], central = [];
    let offset = 0;
    for (const entry of entries) {
      const name = enc.encode(entry.name);
      const data = entry.data;
      const crc = crc32(data);
      const local = new Uint8Array(30 + name.length);
      const dv = new DataView(local.buffer);
      dv.setUint32(0, 0x04034b50, true);
      dv.setUint16(4, 20, true);
      dv.setUint16(6, 0x0800, true);
      dv.setUint16(8, 0, true);
      dv.setUint16(10, 0, true);
      dv.setUint16(12, 0x21, true);
      dv.setUint32(14, crc, true);
      dv.setUint32(18, data.length, true);
      dv.setUint32(22, data.length, true);
      dv.setUint16(26, name.length, true);
      dv.setUint16(28, 0, true);
      local.set(name, 30);
      chunks.push(local, data);
      const cen = new Uint8Array(46 + name.length);
      const cv = new DataView(cen.buffer);
      cv.setUint32(0, 0x02014b50, true);
      cv.setUint16(4, 20, true);
      cv.setUint16(6, 20, true);
      cv.setUint16(8, 0x0800, true);
      cv.setUint16(10, 0, true);
      cv.setUint16(12, 0, true);
      cv.setUint16(14, 0x21, true);
      cv.setUint32(16, crc, true);
      cv.setUint32(20, data.length, true);
      cv.setUint32(24, data.length, true);
      cv.setUint16(28, name.length, true);
      cv.setUint16(30, 0, true);
      cv.setUint16(32, 0, true);
      cv.setUint16(34, 0, true);
      cv.setUint16(36, 0, true);
      cv.setUint32(38, 0, true);
      cv.setUint32(42, offset, true);
      cen.set(name, 46);
      central.push(cen);
      offset += local.length + data.length;
    }
    const centralSize = central.reduce((s, c) => s + c.length, 0);
    const end = new Uint8Array(22);
    const ev = new DataView(end.buffer);
    ev.setUint32(0, 0x06054b50, true);
    ev.setUint16(8, entries.length, true);
    ev.setUint16(10, entries.length, true);
    ev.setUint32(12, centralSize, true);
    ev.setUint32(16, offset, true);
    const out = new Uint8Array(offset + centralSize + 22);
    let p = 0;
    for (const c of chunks) { out.set(c, p); p += c.length; }
    for (const c of central) { out.set(c, p); p += c.length; }
    out.set(end, p);
    return out;
  }

  function xlsxEsc(s) {
    return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' }[c]));
  }

  function colLetter(n) {
    let s = '';
    n++;
    while (n > 0) { const r = (n - 1) % 26; s = String.fromCharCode(65 + r) + s; n = Math.floor((n - 1) / 26); }
    return s;
  }

  function buildXlsx(res) {
    const rows = parseCsvRows(buildCsv(res));
    const xmlRows = rows.map((row, r) => '<row r="' + (r + 1) + '">' + row.map((value, c) => {
      const ref = colLetter(c) + (r + 1);
      const raw = String(value ?? '');
      const num = /^-?\d+(,\d+)?$/.test(raw) ? raw.replace(',', '.') : null;
      if (num !== null) return `<c r="${ref}"><v>${num}</v></c>`;
      return `<c r="${ref}" t="inlineStr"><is><t xml:space="preserve">${xlsxEsc(raw)}</t></is></c>`;
    }).join('') + '</row>').join('');
    const sheet = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><cols><col min="1" max="1" width="18" customWidth="1"/><col min="2" max="2" width="42" customWidth="1"/><col min="3" max="3" width="10" customWidth="1"/><col min="4" max="4" width="16" customWidth="1"/><col min="5" max="8" width="18" customWidth="1"/></cols><sheetData>${xmlRows}</sheetData></worksheet>`;
    const files = [
      ['[Content_Types].xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/></Types>`],
      ['_rels/.rels', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`],
      ['xl/workbook.xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="Dados" sheetId="1" r:id="rId1"/></sheets></workbook>`],
      ['xl/_rels/workbook.xml.rels', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/></Relationships>`],
      ['xl/worksheets/sheet1.xml', sheet],
    ];
    const enc = new TextEncoder();
    return zipStore(files.map(([name, text]) => ({ name, data: enc.encode(text) })));
  }

  function buildBoletimHtml(res) {
    const m = res.municipio, a = res.perfil.anomalia, an = res.analogo;
    const x = res.extremos, al = res.alertas, e = res.enso;
    const num = (v, dec = 1) => (Number.isFinite(v) ? v.toLocaleString('pt-BR', { minimumFractionDigits: dec, maximumFractionDigits: dec }).replace('-', '−') : '—');
    const sinal = (v, unit = '', dec = 1) => (Number.isFinite(v) ? `${v > 0 ? '+' : v < 0 ? '−' : ''}${num(Math.abs(v), dec)}${unit ? ' ' + unit : ''}` : '—');
    const nivel = al?.alerta ? al.alerta.nivel : null;
    const rotulo = nivel != null ? (al.niveis?.find((n) => n.nivel === nivel)?.rotulo || al.alerta.nivelTexto || '—') : 'Sem dados';
    const motivos = al?.alerta?.motivos || [];
    const eb = x?.base || {}, ef = x?.futuro || {}, em = x?.modeloBase || {};
    const linhasExt = x ? [
      ['SPI-12: meses em seca severa/extrema (≤ −1,5)', `${num(eb.spi12?.secoPct)}%`, `${num(ef.spi12?.secoPct)}%`, `${sinal(ef.spi12?.secoPct - eb.spi12?.secoPct, 'p.p.')}`],
      ['SPI-12: meses com chuva muito acima do normal (≥ +1,5)', `${num(eb.spi12?.chuvaPct)}%`, `${num(ef.spi12?.chuvaPct)}%`, `${sinal(ef.spi12?.chuvaPct - eb.spi12?.chuvaPct, 'p.p.')}`],
      ['Maior sequência seca do ano (média anual)', `${num(eb.diasSecos?.mediaAnual)} d`, `${num(ef.diasSecos?.mediaAnual)} d`, `${sinal(ef.diasSecos?.mediaAnual - em.diasSecos?.mediaAnual, 'd')} vs CMIP6 base`],
      ['Maior sequência seca do período', `${nf0.format(eb.diasSecos?.maior ?? NaN)} d`, `${nf0.format(ef.diasSecos?.maior ?? NaN)} d`, `${sinal(ef.diasSecos?.maior - em.diasSecos?.maior, 'd')} vs CMIP6 base`],
      ['Ondas de calor por ano', num(eb.ondasCalor?.eventosAno), num(ef.ondasCalor?.eventosAno), sinal(ef.ondasCalor?.eventosAno - eb.ondasCalor?.eventosAno, '/ano')],
      ['Dias por ano em ondas de calor', `${num(eb.ondasCalor?.diasAno)} d`, `${num(ef.ondasCalor?.diasAno)} d`, sinal(ef.ondasCalor?.diasAno - eb.ondasCalor?.diasAno, 'd')],
      ['Maior onda de calor do período', `${nf0.format(eb.ondasCalor?.maior ?? NaN)} d`, `${nf0.format(ef.ondasCalor?.maior ?? NaN)} d`, sinal(ef.ondasCalor?.maior - eb.ondasCalor?.maior, 'd')],
    ].map((r) => `<tr><td>${esc(r[0])}</td><td>${esc(r[1])}</td><td>${esc(r[2])}</td><td>${esc(r[3])}</td></tr>`).join('') : '';
    const linhasEnso = e ? `
      <h2>El Niño e La Niña fortes (1985–2014)</h2>
      <table><thead><tr><th>Fase</th><th>Δ temperatura média</th><th>Δ temperatura máxima</th><th>Chuva anual (CHIRPS)</th></tr></thead><tbody>
        <tr><td>El Niño forte (${esc((e.anos?.elNino || []).join(', ') || '—')})</td><td>${sinal(e.elNino?.tempMediaC, '°C')}</td><td>${sinal(e.elNino?.tmaxC, '°C')}</td><td>${Number.isFinite(e.elNino?.precipPct) ? sinal(e.elNino.precipPct, '%', 1) : '—'}</td></tr>
        <tr><td>La Niña forte (${esc((e.anos?.laNina || []).join(', ') || '—')})</td><td>${sinal(e.laNina?.tempMediaC, '°C')}</td><td>${sinal(e.laNina?.tmaxC, '°C')}</td><td>${Number.isFinite(e.laNina?.precipPct) ? sinal(e.laNina.precipPct, '%', 1) : '—'}</td></tr>
      </tbody></table>` : '';
    const recs = recomendacoesDe(al).map((r) => `<li>${esc(r)}</li>`).join('');
    const linhasGuia = montarGuiaItens(res).map((i) => `<h4>${esc(i.t)}</h4><p>${esc(i.p)}</p>`).join('');
    const v = res.vulnerabilidade;
    const linhasVuln = v ? `
      <h2>Vulnerabilidade climática (painel de governança)</h2>
      <table><tbody>
        <tr><th>Índice (0–100)</th><td>${nf0.format(v.indice)} (${esc(v.classes?.find((c) => c.id === v.classe)?.rotulo || '—')})</td><th>Posição</th><td>${nf0.format(v.posicao)}º de ${nf0.format(v.avaliados)} municípios</td></tr>
        <tr><th>Exposição climática</th><td>${Number.isFinite(v.dimensoes?.exposicao) ? nf0.format(v.dimensoes.exposicao) : '—'}</td><th>Social</th><td>${Number.isFinite(v.dimensoes?.social) ? nf0.format(v.dimensoes.social) : '—'}</td></tr>
        <tr><th>Habitação e saneamento</th><td>${Number.isFinite(v.dimensoes?.habitacional) ? nf0.format(v.dimensoes.habitacional) : '—'}</td><th>Capacidade institucional</th><td>${Number.isFinite(v.dimensoes?.institucional) ? nf0.format(v.dimensoes.institucional) : '—'}</td></tr>
        <tr><th>Renda domiciliar per capita</th><td>${Number.isFinite(v.indicadores?.renda) ? 'R$ ' + nf1.format(v.indicadores.renda) : '—'}</td><th>Pessoas de 15+ não alfabetizadas</th><td>${Number.isFinite(v.indicadores?.analfabetismo) ? nf1.format(v.indicadores.analfabetismo) + '%' : '—'}</td></tr>
      </tbody></table>` : '';
    const agora = new Date().toLocaleString('pt-BR');
    return `
      <header class="bd-head">
        <div class="bd-brand">GEO<span>CLIMA</span> · Boletim Climático Municipal</div>
        <div class="bd-date">Emitido em ${esc(agora)}</div>
      </header>
      <h1>${esc(m.nome)} — ${esc(m.uf)}</h1>
      <p class="bd-sub">Código IBGE ${esc(m.codigo)} · Horizonte ${esc(res.horizonte.futuro)} (próximos ${esc(res.horizonte.anos)} anos) · Base observada NASA POWER 1985–2014 · Cenário ${esc(res.cenario)}</p>
      <div class="bd-alert bd-nivel-${nivel ?? 0}"><b>Nível de alerta: ${esc(rotulo)}</b>${motivos.length ? `<ul>${motivos.map((k) => `<li>${esc(k.texto)}</li>`).join('')}</ul>` : '<span> Nenhum critério de alerta foi atendido.</span>'}</div>
      <h2>Mudanças projetadas pelo CMIP6</h2>
      <table><tbody>
        <tr><th>Clima atual observado (base)</th><td colspan="3">NASA POWER/MERRA-2, 1985–2014 · chuva ${nf0.format(a.precipAnualBase)} mm/ano</td></tr>
        <tr><th>Mudança projetada</th><td colspan="3">CMIP6 MRI-ESM2-0 (SSP5-8,5), ${esc(res.horizonte.futuro)} − CMIP6 1985–2014 (modeloBase)</td></tr>
        <tr><th>Δ temperatura média</th><td>${sinal(a.tempMedia, '°C')}</td><th>Δ temperatura máxima</th><td>${sinal(a.tmaxMedia, '°C')}</td></tr>
        <tr><th>Chuva anual</th><td>${nf0.format(a.precipAnualBase)} mm (observado) → ${nf0.format(a.precipAnualFuturo)} mm (projetado); mudança projetada ${sinal(a.precipAnualPct, '%', 0)}</td><th>Análogo climático</th><td>${esc(an.nome)} — ${esc(an.uf)} (${an.similaridade}% de similaridade)</td></tr>
      </tbody></table>
      <h2>Eventos extremos: observado → projetado</h2>
      <table><thead><tr><th>Indicador</th><th>Observado 1985–2014</th><th>Projetado ${esc(res.horizonte.futuro)}</th><th>Mudança</th></tr></thead><tbody>${linhasExt}</tbody></table>
      ${linhasEnso}
      ${linhasVuln}
      <h2>Guia rápido: entenda e se prepare</h2>
      ${linhasGuia}
      <h2>Recomendações</h2>
      <ul>${recs}</ul>
      <h2>Fontes e limitações</h2>
      <p class="bd-nota">Análogos e anomalias: clima atual observado no NASA POWER (MERRA-2, 1985–2014) comparado ao projetado pelo CMIP6 MRI-ESM2-0 (r1i1p1f1), SSP5-8,5, grade ~125 km (ESGF/NCI). Eventos extremos: observado com NASA POWER (série diária) e CHIRPS v3.0 (chuva mensal); projetado com CMIP6 (séries diárias e mensais). El Niño/La Niña: índice ONI da NOAA (só eventos fortes) com temperatura do NASA POWER e chuva do CHIRPS. A mudança projetada (Δ) é o CMIP6 futuro menos o CMIP6 em 1985–2014 (modeloBase), para não misturar o viés do modelo; o clima atual observado (NASA POWER) é a base dos análogos e do gráfico. São projeções de modelo climático e indicadores regionais: servem para orientar decisões e não preveem um ano específico. Alertas calculados por critérios simples: ${esc((al?.criterios || []).map((c) => c.texto).join(' '))}</p>
      <p class="bd-nota">Gerado pelo Geo Clima — Análogos Climáticos. Dados e método em /?m=${esc(m.codigo)}&h=${esc(res.horizonte.anos)}.</p>
    `;
  }

  function buildPlanoHtml(res) {
    const m = res.municipio, v = res.vulnerabilidade, al = res.alertas, an = res.perfil.anomalia, x = res.extremos;
    const nivel = al?.alerta ? al.alerta.nivel : null;
    const rotulo = nivel != null ? (al.niveis?.find((n) => n.nivel === nivel)?.rotulo || al.alerta.nivelTexto || '—') : 'Sem dados';
    const d = v?.dimensoes || {};
    const prioridades = [];
    if (Number.isFinite(d.social) && d.social >= 60) prioridades.push('Social: renda, alfabetização ou envelhecimento acima da média nacional. Priorizar renda, educação de jovens e adultos e cuidado de idosos.');
    if (Number.isFinite(d.habitacional) && d.habitacional >= 60) prioridades.push('Habitação e saneamento: déficit de água, esgoto, coleta de lixo ou moradia precária. Priorizar saneamento básico e moradia digna.');
    if (Number.isFinite(d.institucional) && d.institucional >= 60) prioridades.push('Capacidade institucional: falta de plano, conselho ou legislação ambiental. Priorizar plano de gestão de riscos e conselho municipal.');
    if (Number.isFinite(d.exposicao) && d.exposicao >= 60) prioridades.push('Exposição climática: alertas, ondas de calor ou secas acima da média. Priorizar monitoramento e alerta precoce.');
    if (!prioridades.length) prioridades.push('Vulnerabilidade geral baixa. Manter monitoramento e revisar periodicamente.');
    const acoes = acoesPlanoComValores(res);
    const linhasAcoes = acoes.map((a, i) => `<tr><td>${i + 1}</td><td>${esc(a.acao)}</td><td>${esc(a.meta)}</td><td>${esc(a.responsavel)}</td><td>${esc(a.prazo)}</td></tr>`).join('');
    const agora = new Date().toLocaleString('pt-BR');
    const ev = x?.futuro || {};
    const linhasIndicadores = [
      ['Clima atual observado (base)', `NASA POWER/MERRA-2, 1985–2014 · chuva ${nf0.format(an.precipAnualBase)} mm/ano`],
      ['Mudança projetada', `CMIP6 MRI-ESM2-0 (SSP5-8,5), ${res.horizonte.futuro} − CMIP6 1985–2014 (modeloBase)`],
      ['Nível de alerta climático', rotulo],
      ['Índice de vulnerabilidade (0–100)', v ? `${nf0.format(v.indice)} (${v.classes?.find((c) => c.id === v.classe)?.rotulo || '—'})` : '—'],
      ['Δ temperatura média', fmtSigned(an.tempMedia, '°C')],
      ['Chuva anual', `${fmtSigned(an.precipAnualPct, '%')}`],
      ['Dias por ano em ondas de calor', Number.isFinite(ev.ondasCalor?.diasAno) ? `${nf1.format(ev.ondasCalor.diasAno)} d` : '—'],
      ['Meses em seca severa ou extrema', Number.isFinite(ev.spi12?.secoPct) ? `${nf1.format(ev.spi12.secoPct)}%` : '—'],
      ['Dias secos consecutivos (média anual)', Number.isFinite(ev.diasSecos?.mediaAnual) ? `${nf1.format(ev.diasSecos.mediaAnual)} d` : '—'],
    ].map(([a, b]) => `<tr><th>${esc(a)}</th><td>${esc(b)}</td></tr>`).join('');
    return `
      <header class="bd-head">
        <div class="bd-brand">GEO<span>CLIMA</span> · Plano de Adaptação Municipal</div>
        <div class="bd-date">Emitido em ${esc(agora)}</div>
      </header>
      <h1>${esc(m.nome)} — ${esc(m.uf)}</h1>
      <p class="bd-sub">Código IBGE ${esc(m.codigo)} · Horizonte ${esc(res.horizonte.futuro)} (próximos ${esc(res.horizonte.anos)} anos) · Base observada NASA POWER 1985–2014 · Cenário ${esc(res.cenario)}</p>
      <div class="bd-alert bd-nivel-${nivel ?? 0}"><b>Nível de alerta: ${esc(rotulo)}</b>${(al?.alerta?.motivos || []).length ? `<ul>${al.alerta.motivos.map((k) => `<li>${esc(k.texto)}</li>`).join('')}</ul>` : '<span> Nenhum critério de alerta foi atendido.</span>'}</div>
      <h2>Prioridades sugeridas</h2>
      <ul>${prioridades.map((p) => `<li>${esc(p)}</li>`).join('')}</ul>
      <h2>Ações, metas, responsáveis e prazos</h2>
      <table><thead><tr><th>#</th><th>Ação</th><th>Meta</th><th>Responsável</th><th>Prazo</th></tr></thead><tbody>${linhasAcoes || '<tr><td colspan="5">Nenhuma ação sugerida para este horizonte.</td></tr>'}</tbody></table>
      <p class="bd-nota">Metas, responsáveis e prazos são sugestões editáveis no painel e ficam salvas apenas neste navegador. Ajuste conforme a realidade, o orçamento e as competências locais.</p>
      <h2>Indicadores para acompanhar</h2>
      <table><tbody>${linhasIndicadores}</tbody></table>
      <h2>Fontes e limitações</h2>
      <p class="bd-nota">Plano de adaptação gerado pelo Geo Clima a partir de projeções CMIP6 MRI-ESM2-0 (SSP5-8,5, grade ~125 km) comparadas ao clima atual observado no NASA POWER (1985–2014), eventos extremos (NASA POWER e CHIRPS v3.0), índice de vulnerabilidade (IBGE Censo 2022 e MUNIC 2020/2021) e alerta calculado por critérios públicos. As ações são sugestões para orientar o planejamento local e devem ser adaptadas à realidade do município. Projeções não preveem um ano específico.</p>
      <p class="bd-nota">Dados e método em /?m=${esc(m.codigo)}&h=${esc(res.horizonte.anos)}.</p>
    `;
  }

  function buildProfessorHtml(res) {
    const m = res.municipio, an = res.perfil.anomalia, a = res.analogo, al = res.alertas, v = res.vulnerabilidade;
    const nivel = al?.alerta ? al.alerta.nivel : null;
    const rotulo = nivel != null ? (al.niveis?.find((n) => n.nivel === nivel)?.rotulo || al.alerta.nivelTexto || '—') : 'Sem dados';
    const vuln = v ? `${nf0.format(v.indice)} (${v.classes?.find((c) => c.id === v.classe)?.rotulo || '—'})` : '—';
    const agora = new Date().toLocaleString('pt-BR');
    return `
      <header class="bd-head">
        <div class="bd-brand">GEO<span>CLIMA</span> · Guia do Professor</div>
        <div class="bd-date">Emitido em ${esc(agora)}</div>
      </header>
      <h1>Clima e vulnerabilidade em ${esc(m.nome)} — ${esc(m.uf)}</h1>
      <p class="bd-sub">Guia para professores do ensino fundamental II e médio · Horizonte ${esc(res.horizonte.futuro)} · Base observada NASA POWER 1985–2014 · Cenário ${esc(res.cenario)}</p>
      <h2>Objetivos de aprendizagem</h2>
      <ul>
        <li>Entender o que é um análogo climático e por que ele ajuda a imaginar o futuro do lugar.</li>
        <li>Ler um gráfico de temperatura e chuva e um nível de alerta climático.</li>
        <li>Relacionar o clima projetado com a vulnerabilidade e a vida das pessoas.</li>
        <li>Propor uma ação possível para a escola ou o bairro.</li>
      </ul>
      <h2>Dados do município para usar em aula</h2>
      <table><tbody>
        <tr><th>Horizonte projetado</th><td>${esc(res.horizonte.futuro)}</td><th>Nível de alerta</th><td>${esc(rotulo)}</td></tr>
        <tr><th>Clima atual observado (base)</th><td colspan="3">NASA POWER/MERRA-2, 1985–2014 · chuva ${nf0.format(an.precipAnualBase)} mm/ano</td></tr>
        <tr><th>Mudança projetada (CMIP6)</th><td colspan="3">Futuro ${esc(res.horizonte.futuro)} − CMIP6 1985–2014 (modeloBase)</td></tr>
        <tr><th>Δ temperatura média</th><td>${esc(fmtSigned(an.tempMedia, '°C'))}</td><th>Δ chuva anual</th><td>${esc(fmtSigned(an.precipAnualPct, '%'))}</td></tr>
        <tr><th>Análogo climático</th><td>${esc(a.nome)} — ${esc(a.uf)} (${a.similaridade}% de similaridade)</td><th>Índice de vulnerabilidade</th><td>${esc(vuln)}</td></tr>
      </tbody></table>
      <h2>Roteiro em 4 etapas (2 aulas de 50 min ou 1 oficina de 2h)</h2>
      <table><thead><tr><th>Etapa</th><th>Tempo</th><th>O que fazer</th></tr></thead><tbody>
        <tr><td>1. Acolhimento</td><td>10 min</td><td>Pergunte: como era o clima da cidade quando seus avós eram jovens? O que mudou?</td></tr>
        <tr><td>2. Explorar o app</td><td>20 min</td><td>Em duplas, abra o Geo Clima, leia o Resumo e veja o análogo climático e os gráficos.</td></tr>
        <tr><td>3. Atividade</td><td>15 min</td><td>Use o material escolar para registrar o que muda, quem é mais afetado e uma proposta de ação.</td></tr>
        <tr><td>4. Plenária</td><td>10 min</td><td>Cada dupla apresenta uma proposta. A turma escolhe uma prioridade para a escola.</td></tr>
      </tbody></table>
      <h2>Perguntas para discussão</h2>
      <ol>
        <li>O clima futuro de ${esc(m.nome)} será mais parecido com o clima atual de qual cidade? Por quê?</li>
        <li>O que significa o nível de alerta ${esc(rotulo)} neste horizonte?</li>
        <li>Quais grupos do município sofrem mais com calor, seca ou chuva forte?</li>
        <li>Qual ação está ao alcance da escola ou do bairro agora?</li>
      </ol>
      <h2>Avaliação sugerida</h2>
      <p>Observe a participação na leitura do gráfico, o uso correto das palavras do glossário, a relação entre clima e vulnerabilidade e a viabilidade da ação proposta. Não é necessário nota: o material funciona como avaliação formativa.</p>
      <h2>Se a escola tiver pouca conexão</h2>
      <p>Baixe o boletim ou o material escolar em PDF antes da aula. Imprima um exemplar por dupla e use os dados da tabela acima. O app pode ser explorado em um único aparelho pelo professor.</p>
      <h2>Fontes e limitações</h2>
      <p class="bd-nota">Projeções CMIP6 MRI-ESM2-0 (SSP5-8,5, grade ~125 km) comparadas ao clima atual observado no NASA POWER (1985–2014); eventos extremos com NASA POWER e CHIRPS v3.0; vulnerabilidade com IBGE Censo 2022 e MUNIC 2020/2021. São tendências de modelo climático, não previsão de um ano específico. A grade é regional: a escola pode ter diferenças locais.</p>
    `;
  }

  function buildMaterialEscolarHtml(res) {
    const m = res.municipio, an = res.perfil.anomalia, a = res.analogo, al = res.alertas;
    const nivel = al?.alerta ? al.alerta.nivel : null;
    const rotulo = nivel != null ? (al.niveis?.find((n) => n.nivel === nivel)?.rotulo || al.alerta.nivelTexto || '—') : 'Sem dados';
    const agora = new Date().toLocaleString('pt-BR');
    const linhas = (n = 3) => Array.from({ length: n }, () => '<div class="bd-lines"></div>').join('');
    return `
      <header class="bd-head">
        <div class="bd-brand">GEO<span>CLIMA</span> · Material Escolar</div>
        <div class="bd-date">Emitido em ${esc(agora)}</div>
      </header>
      <h1>O clima da minha cidade no futuro</h1>
      <p class="bd-sub">Atividade para ${esc(m.nome)} — ${esc(m.uf)} · Horizonte ${esc(res.horizonte.futuro)} · Base observada NASA POWER 1985–2014</p>
      <table><tbody><tr><th>Nome</th><td></td><th>Turma</th><td></td></tr><tr><th>Escola</th><td></td><th>Data</th><td></td></tr></tbody></table>
      <table><tbody>
        <tr><th>Clima atual observado (1985–2014)</th><td>NASA POWER: chuva de ${nf0.format(an.precipAnualBase)} mm por ano</td></tr>
        <tr><th>Mudança projetada pelo CMIP6 (${esc(res.horizonte.futuro)})</th><td>${an.tempMedia >= 0 ? '+' : '−'}${nf1.format(Math.abs(an.tempMedia))} °C na temperatura média e chuva ${an.precipAnualPct >= 0 ? '+' : '−'}${nf1.format(Math.abs(an.precipAnualPct))}% (CMIP6 futuro − CMIP6 1985–2014)</td></tr>
      </tbody></table>
      <div class="bd-box"><b>Você sabia?</b> O clima futuro de ${esc(m.nome)} em ${esc(res.horizonte.futuro)} deve ficar cerca de ${nf1.format(Math.abs(an.tempMedia))} °C mais quente na média e a chuva anual deve ${an.precipAnualPct >= 0 ? 'aumentar' : 'diminuir'} cerca de ${nf1.format(Math.abs(an.precipAnualPct))}% (mudança projetada pelo CMIP6 em relação a 1985–2014). O lugar mais parecido com esse futuro é ${esc(a.nome)} — ${esc(a.uf)}.</div>
      <h2>1. O que muda no clima?</h2>
      <p>Leia o gráfico com seu professor. Depois escreva duas mudanças que você entendeu.</p>
      ${linhas(2)}
      <h2>2. Quem sente mais?</h2>
      <p>O nível de alerta é <b>${esc(rotulo)}</b>. Escreva quem pode sofrer mais com calor, seca ou chuva forte no município.</p>
      ${linhas(2)}
      <h2>3. Um lugar parecido</h2>
      <p>O clima futuro da nossa cidade será mais parecido com o clima atual de <b>${esc(a.nome)} — ${esc(a.uf)}</b>. Escreva uma coisa que você gostaria de saber sobre essa cidade.</p>
      ${linhas(2)}
      <h2>4. Minha proposta</h2>
      <p>Pense em uma ação que a escola ou o bairro pode fazer para se preparar melhor.</p>
      ${linhas(2)}
      <div class="bd-draw"><span>Desenhe aqui a sua ideia.</span></div>
      <h2>Glossário</h2>
      <table><tbody>
        <tr><th>Análogo climático</th><td>Cidade de hoje que tem o clima parecido com o futuro da nossa cidade.</td></tr>
        <tr><th>Alerta climático</th><td>Sinal de que calor, seca ou chuva forte podem aumentar.</td></tr>
        <tr><th>Vulnerabilidade</th><td>O quanto as pessoas e a estrutura da cidade estão expostas e sem proteção.</td></tr>
      </tbody></table>
      <div class="bd-box"><b>Para levar para casa:</b> converse com sua família sobre o que pode ser feito para enfrentar mais calor, seca ou chuva forte. Anote uma ideia.</div>
    `;
  }

  function setupBoletim() {
    $('btn-csv').addEventListener('click', () => {
      const res = state.ultimo;
      if (!res) return;
      baixarArquivo(`geoclima-${res.municipio.codigo}-h${res.horizonte.anos}.csv`, buildCsv(res), 'text/csv;charset=utf-8');
    });
    const btnXlsx = $('btn-xlsx');
    if (btnXlsx) btnXlsx.addEventListener('click', () => {
      const res = state.ultimo;
      if (!res) return;
      baixarArquivo(
        `geoclima-${res.municipio.codigo}-h${res.horizonte.anos}.xlsx`,
        buildXlsx(res),
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
      );
    });
    $('btn-boletim').addEventListener('click', () => {
      const res = state.ultimo;
      if (!res) return;
      $('print-area').innerHTML = buildBoletimHtml(res);
      window.print();
    });
    const btnPlano = $('btn-plano');
    if (btnPlano) btnPlano.addEventListener('click', () => {
      const res = state.ultimo;
      if (!res) return;
      salvarPlanoDoDom(false);
      $('print-area').innerHTML = buildPlanoHtml(res);
      window.print();
    });
    const btnResetPlano = $('btn-plano-reset');
    if (btnResetPlano) btnResetPlano.addEventListener('click', () => {
      const res = state.ultimo;
      if (!res) return;
      try { localStorage.removeItem(planoChave(res)); } catch (e) {}
      renderPlano(res);
      const fb = $('plano-feedback');
      if (fb) fb.textContent = 'Sugestões restauradas.';
    });
    const btnProf = $('btn-guia-professor');
    if (btnProf) btnProf.addEventListener('click', () => {
      const res = state.ultimo;
      if (!res) { const fb = $('cap-feedback'); if (fb) fb.textContent = 'Escolha um município primeiro.'; return; }
      $('print-area').innerHTML = buildProfessorHtml(res);
      window.print();
    });
    const btnEscolar = $('btn-material-escolar');
    if (btnEscolar) btnEscolar.addEventListener('click', () => {
      const res = state.ultimo;
      if (!res) { const fb = $('cap-feedback'); if (fb) fb.textContent = 'Escolha um município primeiro.'; return; }
      $('print-area').innerHTML = buildMaterialEscolarHtml(res);
      window.print();
    });
  }

  // ---------- Guia rápido (linguagem simples) e compartilhar ----------
  function montarGuiaItens(res) {
    const m = res.municipio, an = res.perfil.anomalia, a = res.analogo, al = res.alertas;
    const x = res.extremos?.base && res.extremos?.futuro ? res.extremos : null;
    const nivel = al?.alerta?.nivel;
    const rotulo = nivel != null ? (al.niveis?.find((n) => n.nivel === nivel)?.rotulo || al.alerta.nivelTexto || '') : '';
    const tipos = [...new Set((al?.alerta?.motivos || []).map((k) => k.tipo))];
    const num1 = (v) => (Number.isFinite(v) ? v.toLocaleString('pt-BR', { maximumFractionDigits: 1 }) : '—');

    const subiu = an.tempMedia >= 0, subiuMax = an.tmaxMedia >= 0;
    const fraseTemp = subiu === subiuMax
      ? `A temperatura deve ${subiu ? 'subir' : 'cair'} cerca de ${nf1.format(Math.abs(an.tempMedia))} °C na média e ${nf1.format(Math.abs(an.tmaxMedia))} °C na máxima.`
      : `Na média, a temperatura deve ${subiu ? 'subir' : 'cair'} cerca de ${nf1.format(Math.abs(an.tempMedia))} °C; na máxima, ${subiuMax ? 'subir' : 'cair'} cerca de ${nf1.format(Math.abs(an.tmaxMedia))} °C.`;
    const fraseChuva = Math.abs(an.precipAnualPct) < 0.5
      ? 'A chuva anual deve ficar quase igual.'
      : `A chuva anual deve ${an.precipAnualPct > 0 ? 'aumentar' : 'diminuir'} cerca de ${num1(Math.abs(an.precipAnualPct))}%.`;

    const itens = [];
    itens.push({
      t: 'O que muda no clima',
      p: `Neste cenário de altas emissões, o clima de ${m.nome} em ${res.horizonte.futuro} tende a mudar. ${fraseTemp} ${fraseChuva} ` +
        `O lugar mais parecido com esse futuro é ${a.nome} — ${a.uf}.`,
    });

    if (rotulo) {
      let p;
      if (!nivel) {
        p = 'Nenhum critério de alerta foi atendido neste horizonte. Ainda assim, vale seguir as dicas abaixo.';
      } else {
        const razoes = [];
        if (tipos.includes('calor') && x) razoes.push(`mais ondas de calor: ${num1(x.futuro.ondasCalor?.eventosAno)} eventos por ano, contra ${num1(x.base.ondasCalor?.eventosAno)} em 1985–2014`);
        if (tipos.includes('chuva') && x) razoes.push(`mais meses com chuva muito forte: ${num1(x.futuro.spi12?.chuvaPct)}% do ano, contra ${num1(x.base.spi12?.chuvaPct)}%`);
        if (tipos.includes('seca') && x) razoes.push(`mais meses de seca severa ou extrema: ${num1(x.futuro.spi12?.secoPct)}% do ano, contra ${num1(x.base.spi12?.secoPct)}%`);
        if (tipos.includes('diasSecos') && x) razoes.push(`secas mais longas: ${num1(x.futuro.diasSecos?.mediaAnual)} dias seguidos sem chuva, contra ${num1(x.base.diasSecos?.mediaAnual)}`);
        p = `Nível de alerta: ${rotulo}.` +
          (razoes.length ? ` Motivo: ${razoes.join('; ')}.` : ' Veja os detalhes no cartão de alerta e boletim.');
      }
      itens.push({ t: 'Nível de alerta', p });
    }

    // Dicas só para o que está projetado ou alertado neste município.
    const maisCalor = subiu || subiuMax || tipos.includes('calor');
    const maisChuva = an.precipAnualPct > 0 || tipos.includes('chuva');
    const maisSeca = an.precipAnualPct < 0 || tipos.includes('seca') || tipos.includes('diasSecos');
    if (maisCalor) itens.push({ t: 'Calor: como se proteger', p: 'Beba água com frequência. Evite o sol entre 10h e 16h. Procure sombra e lugares frescos. Cuide de idosos, crianças e pessoas doentes.' });
    if (maisChuva) itens.push({ t: 'Chuva forte: como se proteger', p: 'Na chuva forte, não atravesse ruas alagadas. Evite encostas e áreas de risco. Limpe calhas e o quintal para evitar água parada.' });
    if (maisSeca) itens.push({ t: 'Seca: como economizar água', p: 'Use a água com cuidado. Junte água da chuva quando for possível. Evite queimadas. Avise vizinhos e familiares sobre o uso da água.' });
    if (!maisCalor && !maisChuva && !maisSeca) itens.push({ t: 'O que fazer', p: 'Acompanhe os avisos da Defesa Civil e da prefeitura. Revise este guia quando sair uma nova versão dos dados.' });
    itens.push({ t: 'Como ler estes números', p: 'Os valores são projeções de um modelo de clima e mostram uma tendência para o período. Eles não preveem um dia ou um ano específico. A grade é de cerca de 125 km, então a cidade pode ter diferenças locais.' });
    return itens;
  }

  function renderGuia(res) {
    const card = $('guia-card');
    if (!card) return;
    card.hidden = false;
    const m = res.municipio;
    $('guia-sub').textContent = `Explicação curta para ${m.nome} — ${m.uf}, horizonte ${res.horizonte.futuro}.`;
    const itens = montarGuiaItens(res);
    $('guia-conteudo').innerHTML = itens.map((i, k) => `<details class="guia-item"${k === 0 ? ' open' : ''}><summary>${esc(i.t)}</summary><p>${esc(i.p)}</p></details>`).join('');
    $('guia-feedback').textContent = '';
  }

  // ---------- Painel de governança municipal (vulnerabilidade climática) ----------
  const PAINEL_CLASSES = ['baixa', 'media', 'alta', 'muito-alta'];
  function renderPainel(res) {
    const card = $('painel-card');
    if (!card) return;
    const v = res.vulnerabilidade;
    if (!v) { card.hidden = true; return; }
    card.hidden = false;
    const d = v.dimensoes || {}, ind = v.indicadores || {}, ex = v.expo || {};
    const num0 = (x) => (Number.isFinite(x) ? nf0.format(x) : '—');
    const num1 = (x, unit = '') => (Number.isFinite(x) ? `${nf1.format(x)}${unit ? ' ' + unit : ''}` : '—');
    const pct = (x) => (Number.isFinite(x) ? `${nf1.format(x)}%` : '—');
    const sim = (x) => (x === 1 ? 'Sim' : x === 0 ? 'Não' : '—');
    $('painel-sub').textContent = `Índice de vulnerabilidade climática de ${res.municipio.nome} — ${res.municipio.uf} para ${res.horizonte.futuro}.`;
    $('painel-indice-valor').textContent = num0(v.indice);
    $('painel-indice-classe').textContent = v.classes?.find((c) => c.id === v.classe)?.rotulo || '—';
    $('painel-indice-classe').className = 'painel-classe ' + (PAINEL_CLASSES[v.classe] || '');
    const topPct = v.avaliados ? Math.max(1, Math.ceil((v.posicao / v.avaliados) * 100)) : null;
    $('painel-posicao').textContent = v.avaliados
      ? `${nf0.format(v.posicao)}º entre ${nf0.format(v.avaliados)} municípios; está entre os ${topPct}% mais vulneráveis do país (1º = mais vulnerável).`
      : '';
    const dims = [
      ['exposicao', 'Exposição climática', d.exposicao, '30%'],
      ['social', 'Social', d.social, '25%'],
      ['habitacional', 'Habitação e saneamento', d.habitacional, '25%'],
      ['institucional', 'Capacidade institucional', d.institucional, '20%'],
    ];
    $('painel-dims').innerHTML = dims.map(([id, rot, val, peso]) => {
      const p = Number.isFinite(val) ? Math.max(0, Math.min(100, val)) : null;
      return `<div class="dim-row"><span>${esc(rot)} <small class="muted">peso ${peso}</small></span>` +
        `<div class="dim-track"><i class="dim-fill dim-${id}" style="width:${p ?? 0}%"></i></div>` +
        `<b>${p == null ? '—' : nf0.format(p)}</b></div>`;
    }).join('');
    const linhas = [
      ['Exposição climática', [
        ['Nível de alerta climático', Number.isFinite(ex.nivelAlerta) ? `${ex.nivelAlerta} de 3` : '—'],
        ['Δ temperatura média', Number.isFinite(ex.dT) ? fmtSigned(ex.dT, '°C') : '—'],
        ['Dias por ano em ondas de calor', num1(ex.calorDias, 'd')],
        ['Meses em seca severa ou extrema', pct(ex.secoPct)],
        ['Meses com chuva muito acima do normal', pct(ex.chuvaPct)],
      ]],
      ['Social', [
        ['Rendimento domiciliar per capita (Censo 2022)', Number.isFinite(ind.renda) ? 'R$ ' + nf1.format(ind.renda) : '—'],
        ['Pessoas de 15+ não alfabetizadas', pct(ind.analfabetismo)],
        ['Índice de envelhecimento (idosos/100 jovens)', num1(ind.envelhecimento)],
        ['População preta e parda', pct(ind.racaPP)],
        ['População em favelas e comunidades urbanas', pct(ind.favela)],
      ]],
      ['Habitação e saneamento', [
        ['Domicílios sem ligação à rede de água', pct(ind.semAgua)],
        ['Domicílios com esgotamento inadequado', pct(ind.esgotoInad)],
        ['Domicílios sem coleta de lixo', pct(ind.lixoInad)],
        ['Domicílios com paredes precárias', pct(ind.paredeInad)],
      ]],
      ['Capacidade institucional', [
        ['Possui Plano Diretor', sim(ind.planoDiretor)],
        ['Possui instrumento de gestão de riscos e desastres', sim(ind.gestaoRisco)],
        ['Possui Conselho Municipal de Meio Ambiente', sim(ind.conselhoMA)],
        ['Possui legislação ou instrumento de gestão ambiental', sim(ind.legislacaoAmb)],
      ]],
    ];
    $('painel-indicadores').innerHTML = linhas.map(([titulo, itens]) =>
      `<div class="painel-grupo"><h3>${esc(titulo)}</h3>` +
      itens.map(([r, val]) => `<div class="ind-row"><span>${esc(r)}</span><b>${esc(val)}</b></div>`).join('') + '</div>'
    ).join('');
    $('painel-fontes').textContent = `Fontes: IBGE Censo 2022 e IBGE MUNIC 2020/2021 (dados oficiais por município); alerta, temperatura e eventos extremos do próprio Geo Clima. ${v.metodo || ''}`;
    renderGovernanca(res);
    renderSimulacao(res);
  }

  async function renderGovernanca(res) {
    const box = $('gov-detalhes');
    if (!box) return;
    const v = res.vulnerabilidade;
    const pos = $('gov-posicao'), pri = $('gov-prioridades'), rk = $('gov-ranking');
    if (pos) pos.textContent = `Posição do município: ${nf0.format(v.posicao)}º entre ${nf0.format(v.avaliados)} (1º = mais vulnerável).`;
    const d = v.dimensoes || {};
    const prioridades = [];
    if (Number.isFinite(d.social) && d.social >= 60) prioridades.push('Social: renda, alfabetização ou envelhecimento acima da média nacional. Priorizar renda, educação de jovens e adultos e cuidado de idosos.');
    if (Number.isFinite(d.habitacional) && d.habitacional >= 60) prioridades.push('Habitação e saneamento: déficit de água, esgoto, coleta de lixo ou moradia precária. Priorizar saneamento básico e moradia digna.');
    if (Number.isFinite(d.institucional) && d.institucional >= 60) prioridades.push('Capacidade institucional: falta de plano, conselho ou legislação ambiental. Priorizar plano de gestão de riscos e conselho municipal.');
    if (Number.isFinite(d.exposicao) && d.exposicao >= 60) prioridades.push('Exposição climática: alertas, ondas de calor ou secas acima da média. Priorizar monitoramento e alerta precoce.');
    if (!prioridades.length) prioridades.push('Vulnerabilidade geral baixa. Manter monitoramento e revisar periodicamente.');
    if (pri) pri.innerHTML = '<p class="meta"><strong>Prioridades sugeridas</strong></p><ul>' + prioridades.map((p) => `<li>${esc(p)}</li>`).join('') + '</ul>';
    let pontos = [];
    try {
      const r = await window.ApiLocal.get(`/api/mapa-vulnerabilidade?horizonte=${state.horizonte}`);
      pontos = (r && r.pontos) ? r.pontos : [];
    } catch (e) { pontos = []; }
    pontos.sort((a, b) => b.i - a.i);
    const top = pontos.slice(0, 10);
    if (rk) rk.innerHTML = top.map((p, i) => `<li>${i + 1}. ${esc(p.n)} — ${esc(p.uf)} · índice ${nf0.format(p.i)} · classe ${p.cl + 1}</li>`).join('');
    state.govRanking = pontos;
    const btnMapa = $('btn-ver-vuln-mapa');
    const btnAtivos = $('btn-ativos-mapa');
    if (btnAtivos) {
      btnAtivos.onclick = () => toggleAtivos(res);
    }
    if (btnMapa) {
      btnMapa.onclick = () => {
        if (state.camada !== 'vulnerabilidade') {
          state.camada = 'vulnerabilidade';
          atualizarCamadas();
          renderMapa();
        }
      };
    }
    const btn = $('btn-ranking-csv');
    if (btn) {
      btn.onclick = () => {
        const rows = [['posicao', 'codigo', 'municipio', 'uf', 'indice', 'classe']];
        state.govRanking.forEach((p, i) => rows.push([i + 1, p.c, p.n, p.uf, p.i, p.cl + 1]));
        const csv = '\uFEFF' + rows.map((r) => r.map((x) => `"${String(x).replace(/"/g, '""')}"`).join(';')).join('\n');
        const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
        const a = document.createElement('a');
        a.href = URL.createObjectURL(blob);
        a.download = `ranking-vulnerabilidade-h${state.horizonte}.csv`;
        document.body.appendChild(a); a.click(); document.body.removeChild(a);
        URL.revokeObjectURL(a.href);
      };
    }
  }

  async function toggleAtivos(res) {
    const nota = $('ativos-nota');
    const btn = $('btn-ativos-mapa');
    if (state.ativosVisiveis) {
      assetsLayer.clearLayers();
      if (map.hasLayer(assetsLayer)) map.removeLayer(assetsLayer);
      state.ativosVisiveis = false;
      if (btn) btn.textContent = 'Ativos no mapa';
      if (nota) nota.textContent = '';
      return;
    }
    const m = res.municipio;
    if (!Number.isFinite(m.lat) || !Number.isFinite(m.lon)) {
      if (nota) nota.textContent = 'Sem coordenadas para este município.';
      return;
    }
    if (btn) btn.textContent = 'Carregando ativos…';
    const codigo = m.codigo;
    const reqId = ++state.ativosReqId;
    const radius = 20000;
    const cacheKey = `${codigo}|${radius}`;
    const cached = state.ativosCache.get(cacheKey);
    const cacheValido = cached && (Date.now() - cached.ts < 10 * 60 * 1000);
    const q = `[out:json][timeout:25];
(
  node["amenity"="school"](around:${radius},${m.lat},${m.lon});
  way["amenity"="school"](around:${radius},${m.lat},${m.lon});
  node["amenity"="hospital"](around:${radius},${m.lat},${m.lon});
  way["amenity"="hospital"](around:${radius},${m.lat},${m.lon});
  node["amenity"="clinic"](around:${radius},${m.lat},${m.lon});
  way["amenity"="clinic"](around:${radius},${m.lat},${m.lon});
  node["healthcare"="health_post"](around:${radius},${m.lat},${m.lon});
  way["healthcare"="health_post"](around:${radius},${m.lat},${m.lon});
  way["highway"~"^(motorway|trunk)$"](around:${radius},${m.lat},${m.lon});
  way["waterway"~"^(river|canal)$"](around:${radius},${m.lat},${m.lon});
  way["natural"="water"](around:${radius},${m.lat},${m.lon});
  way["boundary"="protected_area"](around:${radius},${m.lat},${m.lon});
  way["leisure"="nature_reserve"](around:${radius},${m.lat},${m.lon});
);
out geom;`;
    let data = null;
    if (cacheValido) {
      data = cached.data;
    } else {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 15000);
      try {
        const resp = await fetch('https://overpass-api.de/api/interpreter', {
          method: 'POST',
          headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
          body: 'data=' + encodeURIComponent(q),
          signal: controller.signal,
        });
        clearTimeout(timer);
        if (!resp.ok) throw new Error('HTTP ' + resp.status);
        data = await resp.json();
        state.ativosCache.set(cacheKey, { ts: Date.now(), data });
      } catch (e) {
        clearTimeout(timer);
        if (reqId !== state.ativosReqId || state.selecionado !== codigo) return;
        if (btn) btn.textContent = 'Ativos no mapa';
        if (nota) nota.textContent = 'Não foi possível carregar os ativos agora. Tente novamente em instantes.';
        return;
      }
    }
    if (reqId !== state.ativosReqId || state.selecionado !== codigo) return;
    assetsLayer.clearLayers();
    const contagem = { escolas: 0, saude: 0, rodovias: 0, agua: 0, uc: 0 };
    const elementos = data?.elements || [];
    for (const el of elementos) {
      const tags = el.tags || {};
      const nome = tags.name || '';
      const linhas = Array.isArray(el.geometry) ? el.geometry.filter((p) => Number.isFinite(p.lat) && Number.isFinite(p.lon)) : [];
      const lat = Number.isFinite(el.lat) ? el.lat : el.center?.lat;
      const lon = Number.isFinite(el.lon) ? el.lon : el.center?.lon;
      const tooltip = nome ? `${esc(nome)}${tags.operator ? ' · ' + esc(tags.operator) : ''}` : '';
      if (tags.amenity === 'school' || tags.amenity === 'hospital' || tags.amenity === 'clinic' || tags.healthcare === 'health_post') {
        if (!Number.isFinite(lat) || !Number.isFinite(lon)) continue;
        const isSchool = tags.amenity === 'school';
        if (isSchool) contagem.escolas++; else contagem.saude++;
        const marker = L.circleMarker([lat, lon], {
          radius: 5, color: '#ffffff', weight: 1.5,
          fillColor: isSchool ? '#2b6cb0' : '#c0392b', fillOpacity: 0.85,
        });
        if (tooltip) marker.bindTooltip(tooltip, { direction: 'top', offset: [0, -6] });
        assetsLayer.addLayer(marker);
      } else if (tags.highway && linhas.length >= 2) {
        if (contagem.rodovias >= 300) continue;
        const line = L.polyline(linhas.map((p) => [p.lat, p.lon]), { color: '#d97706', weight: 2, opacity: 0.75 });
        if (tooltip) line.bindTooltip(tooltip, { sticky: true });
        assetsLayer.addLayer(line);
        contagem.rodovias++;
      } else if ((tags.waterway || tags.natural === 'water') && linhas.length >= 2) {
        if (tags.natural === 'water') {
          const poly = L.polygon(linhas.map((p) => [p.lat, p.lon]), { color: '#2563eb', weight: 1, fillColor: '#3b82f6', fillOpacity: 0.25 });
          if (tooltip) poly.bindTooltip(tooltip, { sticky: true });
          assetsLayer.addLayer(poly);
        } else {
          const line = L.polyline(linhas.map((p) => [p.lat, p.lon]), { color: '#2563eb', weight: 1.8, opacity: 0.8 });
          if (tooltip) line.bindTooltip(tooltip, { sticky: true });
          assetsLayer.addLayer(line);
        }
        contagem.agua++;
      } else if ((tags.boundary === 'protected_area' || tags.leisure === 'nature_reserve') && linhas.length >= 3) {
        const poly = L.polygon(linhas.map((p) => [p.lat, p.lon]), { color: '#15803d', weight: 1.5, fillColor: '#22c55e', fillOpacity: 0.16 });
        if (tooltip) poly.bindTooltip(tooltip, { sticky: true });
        assetsLayer.addLayer(poly);
        contagem.uc++;
      }
    }
    if (!map.hasLayer(assetsLayer)) assetsLayer.addTo(map);
    state.ativosVisiveis = true;
    if (btn) btn.textContent = 'Ocultar ativos';
    if (nota) {
      const total = Object.values(contagem).reduce((s, n) => s + n, 0);
      nota.textContent = total
        ? `Ativos em até 20 km: ${contagem.escolas} escola(s), ${contagem.saude} unidade(s) de saúde, ${contagem.rodovias} trecho(s) de rodovia (até 300 no mapa), ${contagem.agua} rio(s)/massa(s) d'água e ${contagem.uc} unidade(s) de conservação. Legenda no mapa: escolas (azul), saúde (vermelho), rodovias (laranja), água (azul-claro) e conservação (verde). Fonte: OpenStreetMap (dados da comunidade, podem estar incompletos).`
        : 'Nenhum ativo encontrado no OpenStreetMap em até 20 km. Os dados são da comunidade e podem estar incompletos.';
    }
  }

  function renderSimulacao(res) {
    const v = res.vulnerabilidade;
    if (!v) return;
    const d = v.dimensoes || {};
    const sliders = {
      exp: $('sim-exp'), soc: $('sim-soc'), hab: $('sim-hab'), ins: $('sim-ins'),
    };
    if (!sliders.exp) return;
    const init = {
      exp: Math.round(Number.isFinite(d.exposicao) ? d.exposicao : 0),
      soc: Math.round(Number.isFinite(d.social) ? d.social : 0),
      hab: Math.round(Number.isFinite(d.habitacional) ? d.habitacional : 0),
      ins: Math.round(Number.isFinite(d.institucional) ? d.institucional : 0),
    };
    const vals = { ...init };
    const labels = {
      exp: $('sim-exp-val'), soc: $('sim-soc-val'), hab: $('sim-hab-val'), ins: $('sim-ins-val'),
    };
    const classeDo = (idx) => (idx < 25 ? 'Baixa' : idx < 50 ? 'Média' : idx < 75 ? 'Alta' : 'Muito alta');
    const atualizar = () => {
      const idx = Math.round(vals.exp * 0.30 + vals.soc * 0.25 + vals.hab * 0.25 + vals.ins * 0.20);
      const delta = idx - Math.round(v.indice);
      const sinal = delta > 0 ? '+' : '';
      if ($('sim-resultado')) {
        $('sim-resultado').textContent = `Novo índice: ${idx} (${classeDo(idx)}) · mudança ${sinal}${delta} em relação a ${Math.round(v.indice)}.`;
      }
      Object.keys(labels).forEach((k) => { if (labels[k]) labels[k].textContent = vals[k]; });
    };
    Object.keys(sliders).forEach((k) => {
      if (sliders[k]) {
        sliders[k].value = init[k];
        sliders[k].oninput = (e) => { vals[k] = +e.target.value; if (labels[k]) labels[k].textContent = vals[k]; atualizar(); };
      }
    });
    Object.keys(labels).forEach((k) => { if (labels[k]) labels[k].textContent = init[k]; });
    const btn = $('btn-sim-reset');
    if (btn) {
      btn.onclick = () => {
        Object.keys(vals).forEach((k) => { vals[k] = init[k]; if (sliders[k]) sliders[k].value = init[k]; if (labels[k]) labels[k].textContent = init[k]; });
        atualizar();
      };
    }
    atualizar();
  }

  // ---------- Abas do resultado (menos poluição visual) ----------
  function setupTabs() {
    const box = $('resultado');
    if (!box) return;
    document.querySelectorAll('.result-tab').forEach((btn) => {
      btn.addEventListener('click', () => {
        box.dataset.tab = btn.dataset.resultTab;
        document.querySelectorAll('.result-tab').forEach((b) => {
          const on = b === btn;
          b.classList.toggle('active', on);
          b.setAttribute('aria-selected', String(on));
        });
        const p = $('painel');
        if (p) p.scrollTo({ top: 0, behavior: 'smooth' });
      });
    });
  }

  // ---------- Comparação de municípios ----------
  function renderComparacao(res) {
    const card = $('compare-card');
    if (!card) return;
    card.hidden = false;
    const btn = $('btn-comp-add');
    if (btn) btn.disabled = state.comparacao.length >= 3;
    const codes = [...state.comparacao];
    const seq = ++state.compSeq;
    const jobs = codes.map(async (codigo) => {
      if (codigo === res.municipio.codigo) return res;
      try { return await window.ApiLocal.get(`/api/analogos/${codigo}?horizonte=${state.horizonte}`); }
      catch (e) { return null; }
    });
    Promise.all(jobs).then((lista) => {
      if (seq !== state.compSeq) return;
      const ok = lista.filter((x) => x && x.status === 'ok');
      const wrap = $('comp-tabela');
      if (!wrap) return;
      if (!ok.length) { wrap.innerHTML = '<p class="meta">Sem dados para comparar.</p>'; return; }
      const cells = (fn) => ok.map((d, i) => `<td>${fn(d)}${i > 0 ? ` <button class="comp-remove" type="button" data-remove="${esc(d.municipio.codigo)}" aria-label="Remover ${esc(d.municipio.nome)}">✕</button>` : ''}</td>`).join('');
      const linha = (rotulo, fn) => `<tr><th>${esc(rotulo)}</th>${cells(fn)}</tr>`;
      const nivel = (d) => {
        const a = d.alertas?.alerta;
        if (!a) return '—';
        return esc(a.nivelTexto || d.alertas.niveis?.find((n) => n.nivel === a.nivel)?.rotulo || '—');
      };
      const vuln = (d) => {
        const v = d.vulnerabilidade;
        if (!v) return '—';
        return `${nf0.format(v.indice)} · ${esc(v.classes?.find((c) => c.id === v.classe)?.rotulo || '—')}`;
      };
      wrap.innerHTML = `<table class="compare-table"><thead><tr><th>Indicador</th>${ok.map((d) => `<th>${esc(d.municipio.nome)} — ${esc(d.municipio.uf)}</th>`).join('')}</tr></thead><tbody>` +
        linha('Δ temperatura média', (d) => fmtSigned(d.perfil.anomalia.tempMedia, '°C')) +
        linha('Δ temperatura máxima', (d) => fmtSigned(d.perfil.anomalia.tmaxMedia, '°C')) +
        linha('Chuva anual', (d) => fmtSigned(d.perfil.anomalia.precipAnualPct, '%')) +
        linha('Alerta', (d) => nivel(d)) +
        linha('Vulnerabilidade (0–100)', (d) => vuln(d)) +
        linha('Análogo climático', (d) => `${esc(d.analogo.nome)} — ${esc(d.analogo.uf)}`) +
        linha('Similaridade', (d) => `${d.analogo.similaridade}%`) +
        '</tbody></table>';
      wrap.querySelectorAll('.comp-remove').forEach((b) => b.addEventListener('click', () => {
        state.comparacao = state.comparacao.filter((c) => c !== b.dataset.remove);
        renderComparacao(state.ultimo);
      }));
    });
  }

  function setupComparacao() {
    const input = $('comp-busca');
    const btn = $('btn-comp-add');
    const fb = $('comp-feedback');
    if (!input || !btn) return;
    const aviso = (txt) => { if (fb) fb.textContent = txt || ''; };
    const adicionar = () => {
      const res = state.ultimo;
      if (!res) return;
      const raw = input.value.trim();
      const q = norm(raw);
      if (!q) return;
      const alvo = state.municipios.find((m) => m.codigo === raw || norm(`${m.nome} — ${m.uf}`) === q || norm(`${m.nome} — ${m.uf} · ${m.codigo}`) === q || norm(m.nome) === q);
      if (!alvo) { aviso('Município não encontrado. Escolha uma opção da lista.'); return; }
      if (state.comparacao.includes(alvo.codigo)) { aviso('Este município já está na comparação.'); return; }
      if (state.comparacao.length >= 3) { aviso('A comparação aceita até 3 municípios.'); return; }
      state.comparacao.push(alvo.codigo);
      input.value = '';
      aviso('');
      renderComparacao(res);
    };
    btn.addEventListener('click', adicionar);
    input.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); adicionar(); } });
  }

  // ---------- Imagem de divulgação (Canvas, sem biblioteca) ----------
  function baixarImagem(res) {
    const m = res.municipio, an = res.perfil.anomalia, a = res.analogo, al = res.alertas, v = res.vulnerabilidade;
    const canvas = document.createElement('canvas');
    canvas.width = 1080; canvas.height = 1350;
    const ctx = canvas.getContext('2d');
    const rr = (x, y, w, h, r) => { ctx.beginPath(); ctx.roundRect(x, y, w, h, r); };
    const grad = ctx.createLinearGradient(0, 0, 0, 1350);
    grad.addColorStop(0, '#0b7a5c'); grad.addColorStop(0.45, '#0f9d76'); grad.addColorStop(1, '#e9f5f0');
    ctx.fillStyle = grad; ctx.fillRect(0, 0, 1080, 1350);
    ctx.fillStyle = '#ffffff'; rr(56, 190, 968, 1070, 32); ctx.fill();
    ctx.fillStyle = '#ffffff'; ctx.font = '800 58px Segoe UI, Arial, sans-serif'; ctx.fillText('GEO', 70, 94);
    ctx.fillStyle = '#bfe8db'; ctx.fillText('CLIMA', 205, 94);
    ctx.font = '600 30px Segoe UI, Arial, sans-serif'; ctx.fillStyle = '#e9f5f0'; ctx.fillText('Análogos Climáticos do Brasil', 70, 144);
    ctx.fillStyle = '#ffffff'; ctx.font = '800 52px Segoe UI, Arial, sans-serif'; ctx.fillText(`${m.nome} — ${m.uf}`, 92, 270);
    ctx.fillStyle = '#0b7a5c'; ctx.font = '600 30px Segoe UI, Arial, sans-serif';
    ctx.fillText(`Horizonte ${res.horizonte.futuro} · base observada 1985–2014`, 92, 322);
    const nivel = al?.alerta ? (al.niveis?.find((n) => n.nivel === al.alerta.nivel)?.rotulo || al.alerta.nivelTexto || '') : '';
    const box = (x, y, w, h, rotulo, valor, cor) => {
      ctx.fillStyle = '#f2f7f5'; rr(x, y, w, h, 20); ctx.fill();
      ctx.fillStyle = '#64748b'; ctx.font = '600 26px Segoe UI, Arial, sans-serif'; ctx.fillText(rotulo, x + 24, y + 48);
      ctx.fillStyle = cor || '#132033'; ctx.font = '800 52px Segoe UI, Arial, sans-serif'; ctx.fillText(valor, x + 24, y + 116);
    };
    box(92, 370, 430, 150, 'Δ temperatura média', fmtSigned(an.tempMedia, '°C'), an.tempMedia >= 0 ? '#c0392b' : '#1f6fb2');
    box(556, 370, 430, 150, 'Δ chuva anual', fmtSigned(an.precipAnualPct, '%'), an.precipAnualPct < 0 ? '#b26b00' : '#1f6fb2');
    box(92, 544, 430, 150, 'Alerta climático', nivel || 'Sem dados', '#b42318');
    box(556, 544, 430, 150, 'Vulnerabilidade', v ? `${nf0.format(v.indice)} · ${v.classes?.find((c) => c.id === v.classe)?.rotulo || ''}` : '—', '#6b4a80');
    ctx.fillStyle = '#132033'; ctx.font = '700 32px Segoe UI, Arial, sans-serif'; ctx.fillText('Análogo climático', 92, 760);
    ctx.font = '600 38px Segoe UI, Arial, sans-serif'; ctx.fillText(`${a.nome} — ${a.uf}`, 92, 812);
    ctx.fillStyle = '#64748b'; ctx.font = '500 28px Segoe UI, Arial, sans-serif';
    ctx.fillText(`Similaridade ${a.similaridade}% · a ${nf0.format(a.distanciaSelecionadoKm)} km`, 92, 858);
    ctx.fillStyle = '#132033'; ctx.font = '700 30px Segoe UI, Arial, sans-serif'; ctx.fillText('O que fazer', 92, 940);
    const dicas = recomendacoesDe(al).slice(0, 3);
    ctx.fillStyle = '#334155'; ctx.font = '500 24px Segoe UI, Arial, sans-serif';
    let y = 982;
    for (const dica of dicas) {
      let linha = '';
      const linhas = [];
      for (const palavra of dica.split(' ')) {
        if ((linha + ' ' + palavra).trim().length > 76) { linhas.push(linha); linha = palavra; }
        else linha = (linha + ' ' + palavra).trim();
      }
      if (linha) linhas.push(linha);
      for (let i = 0; i < linhas.length; i++) { ctx.fillText((i === 0 ? '• ' : '  ') + linhas[i], 92, y); y += 30; }
      y += 6;
    }
    ctx.fillStyle = '#64748b'; ctx.font = '500 22px Segoe UI, Arial, sans-serif';
    ctx.fillText('Projeção CMIP6 (SSP5-8,5), grade ~125 km. Não é previsão de um ano específico.', 92, 1196);
    ctx.fillText('Fontes: IBGE, CMIP6/ESGF, NASA POWER, CHIRPS, NOAA, OpenStreetMap.', 92, 1230);
    canvas.toBlob((blob) => {
      if (blob) baixarArquivo(`geoclima-${m.codigo}-h${res.horizonte.anos}.png`, blob, 'image/png');
    }, 'image/png');
  }

  function urlAtual() {
    const qs = new URLSearchParams(location.search);
    if (state.selecionado) {
      qs.set('m', state.selecionado);
      qs.set('h', String(state.horizonte));
    }
    // sem "device": o link abre no formato do aparelho de quem recebe
    qs.delete('device');
    return `${location.origin}${location.pathname}?${qs.toString()}`;
  }

  function setupCompartilhar() {
    const fb = $('guia-feedback');
    let limpar = 0;
    const aviso = (txt, someEm = 8000) => {
      if (!fb) return;
      fb.textContent = txt;
      clearTimeout(limpar);
      if (txt) limpar = setTimeout(() => { fb.textContent = ''; }, someEm);
    };
    const copiarLink = async () => {
      try {
        await navigator.clipboard.writeText(urlAtual());
        aviso('Link copiado. Cole no WhatsApp, e-mail ou outro app.');
        return true;
      } catch (e) {
        aviso('Não foi possível copiar. Copie o endereço da barra do navegador.', 0);
        return false;
      }
    };
    $('btn-copiar-link').addEventListener('click', copiarLink);
    const btnImagem = $('btn-imagem');
    if (btnImagem) btnImagem.addEventListener('click', () => {
      if (!state.ultimo) return;
      baixarImagem(state.ultimo);
      aviso('Imagem gerada. Se o download não começar, verifique a permissão de downloads do navegador.');
    });
    $('btn-compartilhar').addEventListener('click', async () => {
      const res = state.ultimo;
      const url = urlAtual();
      const title = res ? `Geo Clima — ${res.municipio.nome} (${res.municipio.uf})` : 'Geo Clima — Análogos Climáticos';
      let text = 'Análogos climáticos do Brasil.';
      if (res) {
        const an = res.perfil.anomalia, a = res.analogo;
        text = `Clima futuro de ${res.municipio.nome} (${res.municipio.uf}) em ${res.horizonte.futuro}: ` +
          `${fmtSigned(an.tempMedia, '°C')} na temperatura média, chuva ${fmtSigned(an.precipAnualPct, '%')}. ` +
          `Análogo climático: ${a.nome} (${a.uf}).`;
      }
      if (!navigator.share) {
        if (await copiarLink()) aviso('Este navegador não tem botão de compartilhar. O link foi copiado. Cole no WhatsApp, e-mail ou outro app.');
        return;
      }
      try {
        await navigator.share({ title, text, url });
      } catch (err) {
        if (err?.name !== 'AbortError') aviso('Não foi possível compartilhar. Use o botão Copiar link.', 0);
      }
    });
  }

  // ---------- Seleção / busca ----------
  async function selecionar(codigo, opts = {}) {
    const m = state.porCodigo.get(String(codigo));
    if (!m) return;
    state.selecionado = m.codigo;
    if (state.ativosVisiveis) {
      assetsLayer.clearLayers();
      if (map.hasLayer(assetsLayer)) map.removeLayer(assetsLayer);
      state.ativosVisiveis = false;
      const b = $('btn-ativos-mapa'); if (b) b.textContent = 'Ativos no mapa';
      const n = $('ativos-nota'); if (n) n.textContent = '';
    }
    $('busca').value = `${m.nome} — ${m.uf}`;
    $('sugestoes').hidden = true;
    const qs = new URLSearchParams({ m: m.codigo, h: String(state.horizonte) });
    if (devicePref() !== 'auto') qs.set('device', devicePref());
    history.replaceState(null, '', `?${qs}`);
    const myReq = ++state.reqId;
    try {
      const data = await window.ApiLocal.get(`/api/analogos/${m.codigo}?horizonte=${state.horizonte}`);
      if (myReq !== state.reqId) return;
      renderResultado(data);
      if (data.status === 'ok') {
        if (opts.scroll) $('painel').scrollTo({ top: 0, behavior: 'smooth' });
        renderDestaques(data);
      }
    } catch (err) {
      if (myReq !== state.reqId) return;
      mostrarSemDados({ mensagem: 'Falha ao carregar os dados: ' + err.message });
    }
  }

  function setupBusca() {
    const input = $('busca');
    const list = $('sugestoes');
    let itens = [];
    let idx = -1;

    const render = () => {
      if (!itens.length) { list.hidden = true; return; }
      list.innerHTML = '';
      itens.forEach((m, i) => {
        const li = document.createElement('li');
        if (i === idx) li.className = 'active';
        li.innerHTML = `<b>${esc(m.nome)}</b><span>${esc(m.uf)} · ${m.codigo}</span>`;
        li.addEventListener('mousedown', (e) => { e.preventDefault(); selecionar(m.codigo, { scroll: true }); });
        list.appendChild(li);
      });
      list.hidden = false;
    };

    const buscar = () => {
      const q = norm(input.value);
      if (q.length < 2) { itens = []; idx = -1; render(); return; }
      const starts = [], contains = [];
      for (const m of state.municipios) {
        const n = norm(m.nome);
        if (m.codigo.startsWith(q) || n.startsWith(q)) starts.push(m);
        else if (n.includes(q)) contains.push(m);
        if (starts.length >= 10) break;
      }
      itens = [...starts, ...contains].slice(0, 12);
      idx = -1;
      render();
    };

    input.addEventListener('input', buscar);
    input.addEventListener('focus', buscar);
    input.addEventListener('blur', () => setTimeout(() => { list.hidden = true; }, 120));
    input.addEventListener('keydown', (e) => {
      if (list.hidden || !itens.length) return;
      if (e.key === 'ArrowDown') { e.preventDefault(); idx = (idx + 1) % itens.length; render(); }
      else if (e.key === 'ArrowUp') { e.preventDefault(); idx = (idx - 1 + itens.length) % itens.length; render(); }
      else if (e.key === 'Enter') { e.preventDefault(); const m = itens[idx >= 0 ? idx : 0]; if (m) selecionar(m.codigo, { scroll: true }); }
      else if (e.key === 'Escape') { list.hidden = true; }
    });
  }

  function setupHorizonte() {
    document.querySelectorAll('.tab').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const anos = Number(btn.dataset.anos);
        if (anos === state.horizonte) return;
        state.horizonte = anos;
        document.querySelectorAll('.tab').forEach((b) => b.classList.toggle('active', b === btn));
        const h = state.meta.horizontes.find((x) => x.anos === anos);
        $('periodo-label').textContent = h?.disponivel ? `Período projetado: ${h.futuro} · referência 1985–2014` : 'Sem dados para este horizonte';
        await renderMapa();
        if (state.selecionado) selecionar(state.selecionado);
      });
    });
  }

  function setupModal() {
    const modal = $('modal');
    $('sobre-btn').addEventListener('click', () => { modal.hidden = false; });
    $('modal-close').addEventListener('click', () => { modal.hidden = true; });
    modal.addEventListener('click', (e) => { if (e.target === modal) modal.hidden = true; });
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape') modal.hidden = true; });
  }

  function renderModal() {
    const meta = state.meta;
    const m = meta.metodologia;
    $('modal-body').innerHTML = `
      <h3>O que o mapa mostra</h3>
      <p>Para cada município, o sistema calcula o <b>perfil climático futuro</b> (12 meses de temperatura máxima, temperatura mínima e chuva mensal) em cenário de altas emissões e procura, entre os 5.570 municípios do Brasil, qual tem o <b>clima atual observado</b> (1985–2014, NASA POWER) mais parecido com esse futuro.</p>
      <h3>Fonte dos dados</h3>
      <ul>
        <li><b>Clima atual (base):</b> ${esc(meta.fonteBase || 'NASA POWER / MERRA-2 — 1985–2014')}</li>
        <li><b>Projeções:</b> ${esc(meta.fonteProjecoes || 'não disponível')} — modelo <code>${esc(meta.modelo || '—')}</code>, grade de ${esc(meta.gradeGraus)}° (célula de ~${meta.resolucaoAproxKm || Math.round(meta.gradeGraus * 111)} km).</li>
        <li><b>Cenário:</b> ${esc(meta.cenario)}.</li>
        <li><b>Municípios:</b> ${esc(meta.fonteMunicipios || 'IBGE')} — ${nf0.format(meta.municipios)} municípios, ${nf0.format(meta.municipiosComDados)} com perfil climático.</li>
        <li><b>Períodos:</b> base observada 1985–2014 (NASA POWER; o CMIP6 em 1985–2014 fica guardado como <code>modeloBase</code> para auditoria); 10 anos: 2026–2035; 20 anos: 2041–2060; 50 anos: 2071–2100.</li>
        <li><b>El Niño/La Niña:</b> índice ONI da NOAA (CPC/PSL). Só eventos fortes entram na comparação: ONI ≥ +1,0 °C (El Niño) ou ≤ −1,0 °C (La Niña) por pelo menos 4 estações móveis consecutivas (~6 meses); o ano do evento é o do DJF (dez–fev) em que ele amadurece (o ano do pico, se o pico já é um DJF; senão o ano seguinte). Anos neutros ou de evento fraco/moderado ficam de fora. Temperatura: NASA POWER (reanálise MERRA-2, T2M, T2M_MAX, T2M_MIN) no ponto da célula, 1985–2014. Chuva: CHIRPS v3.0 (Climate Hazards Center, UCSB; observação por satélite e estações, 0,05°, total mensal) — média dos pixels válidos da área da célula, 1985–2014.</li>
        <li><b>Alerta e boletim municipal:</b> o alerta usa os mesmos indicadores de eventos extremos, sem dado novo: seca (SPI-12 ≤ −1,5 ≥ 10% dos meses ou aumento ≥ 5 p.p.), chuva extrema (SPI-12 ≥ +1,5 ≥ 15% ou aumento ≥ 5 p.p.), dias secos consecutivos (média anual ≥ 10 dias acima do CMIP6 em 1985–2014) e ondas de calor (≥ 15 dias por ano ou ≥ 3 eventos por ano acima de 1985–2014). Nível = número de critérios atendidos: 1 atenção, 2 alerta, 3 ou mais alerta severo. O boletim em PDF sai pela impressão do navegador; o CSV traz cabeçalho, anomalias, perfil mensal, análogo, eventos extremos e El Niño/La Niña.</li>
        <li><b>Eventos extremos:</b> base observada 1985–2014 com NASA POWER (série diária de T2M_MAX e PRECTOTCORR, reanálise MERRA-2, no ponto da célula) e CHIRPS v3.0 (chuva mensal, média da área da célula). Projetado com CMIP6 MRI-ESM2-0 (r1i1p1f1), SSP5-8,5 — séries diárias de tasmax e pr e mensais de pr, via OPeNDAP do ESGF/NCI (mesmo modelo e cenário dos análogos). <b>SPI-12:</b> somas móveis de 12 meses; distribuição gama ajustada por mês calendário na referência 1986–2014 (CHIRPS no observado; CMIP6 no projetado); seca severa ou extrema = SPI-12 ≤ −1,5; chuva muito acima do normal = SPI-12 ≥ +1,5. <b>Dias secos consecutivos:</b> maior sequência anual de dias com chuva < 1 mm (média anual e maior do período). <b>Ondas de calor:</b> 3 dias ou mais consecutivos com Tmax acima do percentil 90 de 1985–2014 (janela de ±7 dias em torno de cada dia do ano), com limiares do NASA POWER no observado e do próprio CMIP6 no projetado. A API de projeção do NASA POWER não tem dados para o Brasil.</li>
      </ul>
      <h3>Painel de governança (vulnerabilidade)</h3>
      <p>Índice de 0 a 100 por município (100 = mais vulnerável), calculado com IBGE Censo 2022 (rendimento domiciliar per capita, analfabetismo, envelhecimento, população preta e parda, favelas, água, esgoto, lixo e paredes), IBGE MUNIC 2020/2021 (Plano Diretor, instrumento de gestão de riscos e desastres, Conselho Municipal de Meio Ambiente e legislação ambiental) e a exposição climática do próprio app (alerta, ΔT, ondas de calor, seca e chuva extrema). Cada indicador vira percentil nacional (100 = pior); a renda domiciliar per capita usa o percentil invertido (maior renda = menor vulnerabilidade). O índice é a média ponderada: exposição 30%, social 25%, habitação e saneamento 25%, capacidade institucional 20%. As classes (Baixa, Média, Alta e Muito alta) dividem os municípios em quatro grupos de tamanho semelhante (quartis do índice em cada horizonte). No mapa, a camada "Vulnerabilidade" colore os municípios por classe. A simulação "e se" permite ajustar as quatro dimensões para testar uma mudança e ver o índice mudar.</p>
      <h3>Ativos e territórios sensíveis</h3>
      <p>O painel busca no OpenStreetMap, em até 20 km do município selecionado, escolas, unidades de saúde, rodovias principais, hidrografia (rios, canais e massas d'água) e unidades de conservação. Os dados são da comunidade e podem estar incompletos. A busca tem limite de 15 segundos e fica em cache por 10 minutos. Áreas de risco (enchentes, deslizamentos) não estão disponíveis de forma padronizada no OpenStreetMap.</p>
      <h3>Comparar, exportar e agir</h3>
      <p>A aba Gestão permite comparar até 3 municípios, baixar o ranking de vulnerabilidade e montar um plano de adaptação com metas, responsáveis e prazos editáveis, salvo neste navegador e exportado em PDF. A aba Orientações traz o guia rápido, a trilha de capacitação, o guia do professor, o material escolar e a imagem PNG. O CSV e o XLSX trazem os mesmos dados.</p>
      <h3>Método</h3>
      <ul>
        <li>${esc(m.baseObservada || 'Clima atual observado (NASA POWER, 1985–2014) e futuro projetado (CMIP6, SSP5-8,5).')}</li>
        <li>${esc(m.anomalia || 'A mudança projetada (Δ) é o futuro do CMIP6 menos o CMIP6 em 1985–2014 (modeloBase).')}</li>
        <li>${esc(m.distancia)}</li>
        <li>${esc(m.similaridade)}</li>
        <li>O próprio município (sua célula) é excluído da busca de análogos.</li>
      </ul>
      <h3>Limitações importantes</h3>
      <ul>
        <li>${esc(m.aviso)}</li>
        <li>Os resultados mudam conforme as emissões futuras; o cenário aqui é o de altas emissões (SSP5-8,5), o mais severo.</li>
        <li>O horizonte de 50 anos usa 30 anos de projeção (2071–2100); os de 10 e 20 anos usam 10 e 20 anos (2026–2035 e 2041–2060).</li>
        <li>O cartão de El Niño/La Niña é histórico: o análogo futuro usa a climatologia média de longo prazo e não inclui evento individual de El Niño ou La Niña.</li>
        <li>Os indicadores de eventos extremos comparam observado (NASA POWER/CHIRPS) com projetado (CMIP6 MRI-ESM2-0, SSP5-8,5): fontes diferentes, grade de ~125 km e um único modelo. Servem para indicar direção e ordem de grandeza das mudanças, não para prever um ano específico.</li>
      </ul>
      <h3>Reproduzir os dados</h3>
      <p><code>npm run data:municipios</code> → <code>npm run data:perfis</code> → <code>npm run data:analogos</code> → <code>node scripts/04-enso.mjs</code> → <code>node scripts/05-extremos.mjs</code> → <code>node scripts/06-alertas.mjs</code> → <code>npm start</code></p>
    `;
  }

  function setupPwa() {
    if (!('serviceWorker' in navigator)) return;
    const ok = location.protocol === 'https:' || ['localhost', '127.0.0.1'].includes(location.hostname);
    if (!ok) return;
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('/sw.js').catch(() => {});
    });
  }

  async function init() {
    setupPwa();
    applyDevice();
    setupDeviceSwitch();
    setupBusca();
    setupHorizonte();
    setupModal();
    setupCamadas();
    setupTabs();
    setupComparacao();
    setupBoletim();
    setupCompartilhar();
    try {
      const [meta, mun] = await Promise.all([
        window.ApiLocal.get('/api/meta'),
        window.ApiLocal.get('/api/municipios'),
      ]);
      state.meta = meta;
      state.municipios = mun.municipios || [];
      state.porCodigo = new Map(state.municipios.map((m) => [m.codigo, m]));
      renderModal();

      const dl = $('lista-municipios');
      if (dl) {
        dl.innerHTML = state.municipios.map((m) => `<option value="${esc(m.nome)} — ${esc(m.uf)} · ${esc(m.codigo)}"></option>`).join('');
      }
      const fontes = [
        ['IBGE Censo 2022 e MUNIC', 'https://sidra.ibge.gov.br/'],
        ['CMIP6 MRI-ESM2-0 (ESGF/NCI)', 'https://esgf.nci.org.au/'],
        ['NASA POWER', 'https://power.larc.nasa.gov/'],
        ['CHIRPS v3.0', 'https://www.chc.ucsb.edu/data/chirps'],
        ['NOAA ONI', 'https://psl.noaa.gov/data/correlation/oni.data'],
        ['OpenStreetMap', 'https://www.openstreetmap.org/copyright'],
      ];
      $('foot-info').innerHTML =
        `<p class="foot-line">${nf0.format(meta.municipios)} municípios (IBGE) · ${nf0.format(meta.municipiosComDados)} com perfil climático · ` +
        `${nf0.format(meta.celulas)} células de grade · ${esc(meta.fonteProjecoes || '')} · gerado em ${meta.geradoEm ? esc(new Date(meta.geradoEm).toLocaleString('pt-BR')) : '—'}</p>` +
        `<p class="foot-sources"><b>Fontes:</b> ${fontes.map(([nome, url]) => `<a href="${url}" target="_blank" rel="noopener">${esc(nome)}</a>`).join(' · ')}. Projeções climáticas não são previsão de um ano específico.</p>` +
        `<p class="foot-sources"><a href="jogo.html">Geo Clima em Jogo (PDF para imprimir)</a> · <a href="governanca.html">Governança, LGPD e API pública</a></p>`;

      await renderMapa();

      const params = new URLSearchParams(location.search);
      const hParam = Number(params.get('h')) || 10;
      if (hParam !== state.horizonte && state.meta.horizontes.some((x) => x.anos === hParam)) {
        const btn = document.querySelector(`.tab[data-anos="${hParam}"]`);
        if (btn) btn.click();
      }
      const alvo = params.get('m') || '3106200';
      if (state.porCodigo.has(alvo)) selecionar(alvo);
    } catch (err) {
      $('estado-inicial').innerHTML = `<h2>Erro ao carregar</h2><p>${esc(err.message)}</p><p class="muted">Verifique se os arquivos data/*.json foram publicados junto com a página e recarregue.</p>`;
    }
  }

  init();
})();
