/* Geo Clima — Análogos Climáticos (frontend)
   Funciona como site estático: lê data/*.json pelo api-local.js (sem servidor Node).
   Dados reais: IBGE + CMIP6 MRI-ESM2-0 (SSP5-8,5, ESGF/NCI, grade ~125 km). */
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
    camadas: null,
    reqId: 0,
  };

  const map = L.map('mapa', { center: [-14.5, -53], zoom: 4, minZoom: 3, zoomControl: true, preferCanvas: true });
  L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
    attribution: '&copy; OpenStreetMap contributors', maxZoom: 19,
  }).addTo(map);

  const dotsLayer = L.layerGroup().addTo(map);
  const hiLayer = L.layerGroup().addTo(map);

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

  async function renderMapa() {
    const data = await carregarMapa(state.horizonte);
    dotsLayer.clearLayers();
    if (data.status !== 'ok' || !data.pontos?.length) {
      mapNotice.textContent = 'Mapa sem dados para este horizonte.';
      mapNotice.style.display = 'block';
      return;
    }
    mapNotice.style.display = 'none';
    for (const p of data.pontos) {
      const marker = L.circleMarker([p.lat, p.lon], {
        radius: 4.2, color: '#6b4a80', weight: 0.6, fillColor: '#8a5f9c', fillOpacity: 0.5,
      });
      marker.on('click', () => selecionar(p.c, { scroll: false }));
      dotsLayer.addLayer(marker);
    }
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
    an.bindTooltip(`<b>Análogo: ${esc(a.nome)} (${esc(a.uf)})</b><br>Clima atual 1985–2014`, { direction: 'top', offset: [0, -8] });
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
    $('estado-inicial').hidden = true;
    $('sem-dados').hidden = true;
    $('resultado').hidden = false;

    const m = res.municipio, a = res.analogo, an = res.perfil.anomalia;
    $('cidade-nome').textContent = `${m.nome} — ${m.uf}`;
    const tendencia = an.tempMedia >= 0 ? 'mais quente' : 'mais frio';
    const chuvaTxt = an.precipAnualPct > 0 ? `${Math.abs(an.precipAnualPct)}% mais chuvoso` : an.precipAnualPct < 0 ? `${Math.abs(an.precipAnualPct)}% mais seco` : 'chuva anual estável';
    $('cidade-resumo').innerHTML =
      `Em cenário de altas emissões (SSP5-8,5), o clima projetado para ${esc(m.nome)} em <b>${esc(res.horizonte.futuro)}</b> tende a ser ` +
      `<b>${nf1.format(Math.abs(an.tempMedia))} °C ${tendencia}</b> na temperatura média, com <b>${nf1.format(an.tmaxMedia)} °C</b> de aquecimento na máxima média e ` +
      `chuva anual <b>${esc(chuvaTxt)}</b> (${nf0.format(an.precipAnualBase)} → ${nf0.format(an.precipAnualFuturo)} mm).`;
    $('cidade-meta').textContent = `Perfil da célula de grade ${res.municipio.celula.replace('_', ' / ')} (${nf1.format(res.gradeGraus)}°) mais próxima do centroide municipal · código IBGE ${m.codigo}.`;

    $('analogo-nome').textContent = `${a.nome} — ${a.uf}`;
    $('analogo-resumo').innerHTML =
      `O clima futuro de ${esc(m.nome)} (${esc(res.horizonte.futuro)}) é mais parecido com o clima <b>atual</b> de ${esc(a.nome)} (${esc(a.uf)}). ` +
      `Similaridade de <b>${a.similaridade}%</b> entre perfis mensais de temperatura e chuva.`;
    $('analogo-meta').textContent = `Distância entre cidades: ${nf0.format(a.distanciaSelecionadoKm)} km · código IBGE ${a.codigo} · base 1985–2014.`;

    const setStat = (id, text, cls = '') => { const el = $(id); el.textContent = text; el.className = 'stat-value ' + cls; };
    setStat('st-tempmedia', fmtSigned(an.tempMedia, '°C'), an.tempMedia > 0 ? 'up' : 'down');
    setStat('st-tmax', fmtSigned(an.tmaxMedia, '°C'), an.tmaxMedia > 0 ? 'up' : 'down');
    setStat('st-precip', fmtSigned(an.precipAnualPct, '%'), an.precipAnualPct < 0 ? 'down' : '');
    setStat('st-sim', `${a.similaridade}%`, 'good');

    $('chart-fut-label').textContent = `Futuro ${res.horizonte.futuro}`;
    $('chart-fut-label2').textContent = `Futuro ${res.horizonte.futuro}`;
    lineChart($('chart-temp'), [
      { name: 'Clima atual 1985–2014', values: res.perfil.base.tmax, color: '#8b97a8' },
      { name: `Futuro ${res.horizonte.futuro}`, values: res.perfil.futuro.tmax, color: '#0f9d76', area: true },
    ], { unit: '°C', decimals: 1 });
    lineChart($('chart-precip'), [
      { name: 'Clima atual 1985–2014', values: res.perfil.base.precip, color: '#8b97a8' },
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

  // ---------- Seleção / busca ----------
  async function selecionar(codigo, opts = {}) {
    const m = state.porCodigo.get(String(codigo));
    if (!m) return;
    state.selecionado = m.codigo;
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
      <p>Para cada município, o sistema calcula o <b>perfil climático futuro</b> (12 meses de temperatura máxima, temperatura mínima e chuva mensal) em cenário de altas emissões e procura, entre os 5.570 municípios do Brasil, qual tem o <b>clima atual</b> (1985–2014) mais parecido com esse futuro.</p>
      <h3>Fonte dos dados</h3>
      <ul>
        <li><b>Projeções:</b> ${esc(meta.fonteProjecoes || 'não disponível')} — modelo <code>${esc(meta.modelo || '—')}</code>, grade de ${esc(meta.gradeGraus)}° (célula de ~${meta.resolucaoAproxKm || Math.round(meta.gradeGraus * 111)} km).</li>
        <li><b>Cenário:</b> ${esc(meta.cenario)}.</li>
        <li><b>Municípios:</b> ${esc(meta.fonteMunicipios || 'IBGE')} — ${nf0.format(meta.municipios)} municípios, ${nf0.format(meta.municipiosComDados)} com perfil climático.</li>
        <li><b>Períodos:</b> base 1985–2014; 10 anos: 2026–2035; 20 anos: 2041–2060; 50 anos: 2071–2100.</li>
        <li><b>El Niño/La Niña:</b> índice ONI da NOAA (CPC/PSL). Só eventos fortes entram na comparação: ONI ≥ +1,0 °C (El Niño) ou ≤ −1,0 °C (La Niña) por pelo menos 4 estações móveis consecutivas (~6 meses); o ano do evento é o do DJF (dez–fev) em que ele amadurece (o ano do pico, se o pico já é um DJF; senão o ano seguinte). Anos neutros ou de evento fraco/moderado ficam de fora. Temperatura: NASA POWER (reanálise MERRA-2, T2M, T2M_MAX, T2M_MIN) no ponto da célula, 1985–2014. Chuva: CHIRPS v3.0 (Climate Hazards Center, UCSB; observação por satélite e estações, 0,05°, total mensal) — média dos pixels válidos da área da célula, 1985–2014.</li>
        <li><b>Eventos extremos:</b> base observada 1985–2014 com NASA POWER (série diária de T2M_MAX e PRECTOTCORR, reanálise MERRA-2, no ponto da célula) e CHIRPS v3.0 (chuva mensal, média da área da célula). Projetado com CMIP6 MRI-ESM2-0 (r1i1p1f1), SSP5-8,5 — séries diárias de tasmax e pr e mensais de pr, via OPeNDAP do ESGF/NCI (mesmo modelo e cenário dos análogos). <b>SPI-12:</b> somas móveis de 12 meses; distribuição gama ajustada por mês calendário na referência 1986–2014 (CHIRPS no observado; CMIP6 no projetado); seca severa ou extrema = SPI-12 ≤ −1,5; chuva muito acima do normal = SPI-12 ≥ +1,5. <b>Dias secos consecutivos:</b> maior sequência anual de dias com chuva < 1 mm (média anual e maior do período). <b>Ondas de calor:</b> 3 dias ou mais consecutivos com Tmax acima do percentil 90 de 1985–2014 (janela de ±7 dias em torno de cada dia do ano), com limiares do NASA POWER no observado e do próprio CMIP6 no projetado. A API de projeção do NASA POWER não tem dados para o Brasil.</li>
      </ul>
      <h3>Método</h3>
      <ul>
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
      <p><code>npm run data:municipios</code> → <code>npm run data:perfis</code> → <code>npm run data:analogos</code> → <code>node scripts/04-enso.mjs</code> → <code>node scripts/05-extremos.mjs</code> → <code>npm start</code></p>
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
    try {
      const [meta, mun] = await Promise.all([
        window.ApiLocal.get('/api/meta'),
        window.ApiLocal.get('/api/municipios'),
      ]);
      state.meta = meta;
      state.municipios = mun.municipios || [];
      state.porCodigo = new Map(state.municipios.map((m) => [m.codigo, m]));
      renderModal();

      $('foot-info').textContent =
        `${nf0.format(meta.municipios)} municípios (IBGE) · ${nf0.format(meta.municipiosComDados)} com perfil climático · ` +
        `${nf0.format(meta.celulas)} células de grade · ${meta.fonteProjecoes || ''} · gerado em ${meta.geradoEm ? new Date(meta.geradoEm).toLocaleString('pt-BR') : '—'}`;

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
