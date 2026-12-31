import path from 'node:path';
import fs from 'node:fs/promises';
import { URL, pathToFileURL } from 'node:url';
import { spawn } from 'node:child_process';
import os from 'node:os';
import { existsSync, readFileSync } from 'node:fs';
import { ICONES as SVG_IC, mascote as mascoteSvg } from './svg.mjs';

const ROOT = process.cwd();

// -- args -----------------------------------------------------------------
const ARGS = new Map();
{
  const av = process.argv.slice(2);
  for (let i = 0; i < av.length; i++) {
    const a = av[i];
    if (!a.startsWith('--')) continue;
    const idx = a.indexOf('=');
    if (idx >= 0) { ARGS.set(a.slice(2, idx), a.slice(idx + 1)); }
    else if (i + 1 < av.length && !av[i + 1].startsWith('--')) { ARGS.set(a.slice(2), av[++i]); }
    else { ARGS.set(a.slice(2), '1'); }
  }
}
const MUNIC   = ARGS.get('m') || '3106200';
const QUAD    = ARGS.get('h') || '10';
const OUTDIR  = ARGS.get('o') || path.join(ROOT, 'pdfs');
const NO_PDF  = !!ARGS.get('no-pdf');
const SO_TAB  = !!ARGS.get('so-tabuleiro');
const PREVIEW = ARGS.get('preview');

// -------------------------------------------------------------------------
async function loadJSON(p) { return JSON.parse(await fs.readFile(p, 'utf8')); }

async function loadResponse(codigo, horizonte) {
  const code = await fs.readFile(path.join(ROOT, 'public/api-local.js'), 'utf8');
  const win = {};
  const fetchLocal = (u) => {
    const bad = decodeURIComponent(String(u ?? ''))
      .replace(/^https?:\/\//, '')
      .replace(/^\/[^\/]*/, '').replace(/^\/+/, '').split('?')[0];
    const p = path.join(ROOT, bad);
    return fs.readFile(p, 'utf8').then(
      (raw) => ({ ok: true, status: 200, json() { return JSON.parse(raw); } }),
      () => ({ ok: false, status: 404, json() { return {}; } }),
    );
  };
  new Function('window', 'location', 'fetch', 'URL', code)(win, { href: 'http://local/' }, fetchLocal, URL);
  return await win.ApiLocal.get(`/api/analogos/${codigo}?horizonte=${horizonte}`);
}

// -------------------------------------------------------------------------
const PRaw = await loadJSON(path.join(ROOT, 'jogo/perguntas.json'));
const E = await loadJSON(path.join(ROOT, 'jogo/extras.json'));
const P = (Array.isArray(PRaw) ? PRaw : (PRaw.perguntas ?? [])).map(q => ({
  ...q,
  cat: q.cat ?? q.categoria,
  resposta: String(q.resposta ?? '').trim().toUpperCase().charAt(0),
}));

// -- cat -----------------------------------------------------------------
const CAT = Object.keys(E.categorias).sort((a,b)=>+a - +b).map(k=>({k, c:E.categorias[k]}));

const ICONES = {
  '1': 'thermometer',
  '2': 'compass',
  '3': 'delta',
  '4': 'wave',
  '5': 'building',
  '6': 'leaf',
};
const IC = {
  thermometer: `<g fill="none" stroke="currentColor" stroke-width="2.0" stroke-linecap="round" stroke-linejoin="round"><path d="M10 14.5V6a2 2 0 0 1 4 0v8.5"/><circle cx="12" cy="17.6" r="3.3" fill="currentColor" stroke="none"/></g>`,
  compass: `<g fill="none" stroke="currentColor" stroke-width="2.0" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><path d="M15.9 8.1 13.4 13.4 8.1 15.9 10.6 10.6Z" fill="currentColor" stroke="none"/></g>`,
  delta: `<g fill="none" stroke="currentColor" stroke-width="2.0" stroke-linecap="round" stroke-linejoin="round"><circle cx="8" cy="16.5" r="3.2" fill="currentColor" stroke="none"/><path d="M11.6 12.4 19 5" fill="currentColor" stroke="none"/><path d="M13.8 5H19v5.2" fill="currentColor" stroke="none"/></g>`,
  wave: `<g fill="none" stroke="currentColor" stroke-width="2.0" stroke-linecap="round" stroke-linejoin="round"><path d="M3 8.5c3-3 6 3 9 0s6 3 9 0"/><path d="M3 15.5c3-3 6 3 9 0s6 3 9 0"/></g>`,
  building: `<g fill="none" stroke="currentColor" stroke-width="2.0" stroke-linecap="round" stroke-linejoin="round"><path d="M4 20V9h6v11M10 20V4h10v16M13 8h4M13 12h4M13 16h4"/></g>`,
  leaf: `<g fill="none" stroke="currentColor" stroke-width="2.0" stroke-linecap="round" stroke-linejoin="round"><path d="M5 19c0-9 5-14 14-15 1 9-4 15-13 15Z"/><path d="M5 19c3-5 6-8 10-10"/></g>`,
};

const NI_V = { facil:'★', medio:'★★', dificil:'★★★' };
const SEMI = { facil: 'Fácil', medio:'Médio', dificil:'Difícil' };

function cor(k) { return CAT[+k-1]?.c.cor ?? '#0f9d76'; }
function tinta(k) { return CAT[+k-1]?.c.tinta ?? '#ffffff'; }
function nomeCurto(k) { const c = CAT[+k-1]?.c; return c?.curto ?? c?.nomeCurto ?? c?.nome ?? 'Categoria'; }
function icone(n, c, tam=4) {
  const p = IC[n] ?? IC['thermometer'];
  return `<svg viewBox="0 0 24 24" width="${tam}mm" height="${tam}mm" style="color:${c};overflow:hidden">${p}</svg>`;
}

// -------------------------------------------------------------------------
// carta
function cartaHtml(tipo, q, opts={}) {
  const k = String(q.cat);
  const col = cor(k), tin = tinta(k);
  const cls = ctClasse(k);
  const niv = SEMI[q.nivel] ?? q.nivel;
  const nivEst = NI_V[q.nivel] ?? '★';
  const ic = icone(ICONES[k], tin);
  const i = q.opcoes.map((o, ii) => `<li><span class="ini">${String.fromCharCode(65+ii)}</span><span class="txt">${esc(o)}</span></li>`).join('');
  if (tipo === 'frente') {
    return `
      <div class="card ${cls}" style="--cc:${col};--ct:${tin}">
        <header class="card-head"><span class="ic">${ic}</span><span class="lbl">${esc(nomeCurto(k))}</span><span class="id">${q.id}</span></header>
        <div class="card-body">
          <div class="nivel">${niv} · ${nivEst}</div>
          <p class="enunciado">${esc(q.pergunta)}</p>
          <ol class="opcoes">${i}</ol>
        </div>
        <footer class="card-foot"><span>Geo Clima em Jogo</span><span>${esc(nomeCurto(k))}</span></footer>
      </div>`;
  }
  const idxR = Math.max(1, Math.min(4, (String(q.resposta ?? 'A').charCodeAt(0) - 64) || 1));
  return `
    <div class="card ${cls} verso" style="--cc:${col};--ct:${tin}">
      <header class="card-head verso">
        <span class="ic"><svg viewBox="0 0 24 24" fill="#fff" stroke="none" width="4mm" height="4mm"><path d="M5 14l4 4 9-10"/></svg></span>
        <span class="lbl">Resposta</span>
        <span class="id">${q.id}</span>
      </header>
      <div class="card-body">
        <p class="resp"><b>${String.fromCharCode(64 + idxR)})</b> ${esc(q.opcoes[idxR - 1] ?? '?')}</p>
        <p class="cor">${esc(q.explicacao)}</p>
      </div>
      <footer class="card-foot"><span>Geo Clima em Jogo</span><span>${esc(nomeCurto(k))}</span></footer>
    </div>`;
}

function ctClasse(k) { return 'cat-'+String(k); }

// -------------------------------------------------------------------------
// grade 3x3
const ROWS = 3, COLS = 3;
function gradeCard(cards) {
  const slots = [];
  for (let row = 0; row < ROWS; row++) {
    for (let col = 0; col < COLS; col++) {
      const idx = row * COLS + col;
      const c = cards[idx] ?? '';
      slots.push(`
        <div class="slot" data-col="${col}" data-row="${row}">
          ${c}
          <span class="corte tl"></span>
          <span class="corte tr"></span>
          <span class="corte bl"></span>
          <span class="corte br"></span>
        </div>`);
    }
  }
  return `<div class="grade-cards">${slots.join('')}</div>`;
}

// -------------------------------------------------------------------------
// cartas do município (dados reais do site)
function mc(correta, erradas, pos) {
  const arr = [String(correta), ...erradas.map(String)].slice(0, 4);
  const tmp = arr[pos]; arr[pos] = arr[0]; arr[0] = tmp;
  return { opcoes: arr, resposta: 'ABCD'[pos] };
}

function criarPerguntasMun(res) {
  const m = res.municipio;
  const an = res.perfil.anomalia;
  const al = res.analogo;
  const num = (n, d = 1) => Number(n).toFixed(d).replace('.', ',');
  const mm = (n) => String(Math.round(n));
  const outros = (res.top ?? []).slice(1, 4).map(t => `${t.nome} (${t.uf})`);
  for (const c of ['Manaus (AM)', 'Porto Alegre (RS)', 'Salvador (BA)', 'Cuiabá (MT)']) {
    if (outros.length >= 3) break;
    if (!outros.includes(c)) outros.push(c);
  }
  const base = an.precipAnualBase;
  const q1 = mc(`${mm(base)} mm`, [`${mm(base * 1.4)} mm`, `${mm(base * 0.65)} mm`, `${mm(base * 2.2)} mm`], 1);
  const q2 = mc(`${al.nome} (${al.uf})`, outros.slice(0, 3), 2);
  const t = an.tempMedia;
  const q3 = mc(`${num(t)} °C`, [`${num(t + 1.1)} °C`, `${num(t + 2.3)} °C`, `${num(Math.max(0.1, t - 0.8))} °C`], 0);
  const q4 = mc('ONI (Oceanic Niño Index)', ['IQA (Índice de Qualidade do Ar)', 'SPI-12 (Índice de Seca)', 'INMET (Estações)'], 3);
  const vul = res.vulnerabilidade;
  const classeCor = (vul?.classes ?? []).find(c => c.id === vul?.classe)?.rotulo ?? 'Média';
  const outrasC = (vul?.classes ?? []).map(c => c.rotulo).filter(r => r !== classeCor).slice(0, 3);
  while (outrasC.length < 3) outrasC.push('Sem dados');
  const q5 = mc(classeCor, outrasC, 1);
  const q6 = mc('Plantar árvores e criar praças com sombra', ['Aumentar o asfalto e retirar árvores', 'Jogar lixo nos bueiros da rua', 'Fechar praças e parques'], 0);
  return [
    {
      id: 'MUN-01', cat: 1, nivel: 'facil', ...q1,
      pergunta: `Qual é a chuva média anual observada em ${m.nome} (1985–2014)?`,
      explicacao: `Dados observados da NASA POWER: ${mm(base)} mm por ano, em média, no período de 1985 a 2014.`,
    },
    {
      id: 'MUN-02', cat: 2, nivel: 'facil', ...q2,
      pergunta: `Com qual cidade o clima de ${m.nome} deve se parecer em ${QUAD} anos?`,
      explicacao: `O análogo climático é a cidade cujo clima de hoje mais se parece com o futuro projetado para ${m.nome}.`,
    },
    {
      id: 'MUN-03', cat: 3, nivel: 'medio', ...q3,
      pergunta: `Quanto a temperatura média de ${m.nome} deve subir em ${QUAD} anos?`,
      explicacao: `Mudança projetada pelo CMIP6 (SSP5-8,5): ${num(t)} °C na temperatura média até ${QUAD} anos.`,
    },
    {
      id: 'MUN-04', cat: 4, nivel: 'medio', ...q4,
      pergunta: `Qual índice da NOAA mede as fases El Niño e La Niña?`,
      explicacao: `O ONI é a anomalia de temperatura do Pacífico equatorial (região Niño 3.4). Positivo indica El Niño; negativo indica La Niña.`,
    },
    {
      id: 'MUN-05', cat: 5, nivel: 'medio', ...q5,
      pergunta: `Qual é a classe de vulnerabilidade de ${m.nome} em ${QUAD} anos?`,
      explicacao: vul ? `Índice ${num(vul.indice)} de 100. Posição ${vul.posicao} de ${vul.avaliados} municípios avaliados.` : 'Classe calculada pelo índice de vulnerabilidade do site.',
    },
    {
      id: 'MUN-06', cat: 6, nivel: 'facil', ...q6,
      pergunta: `Qual ação ajuda ${m.nome} a enfrentar calor e chuva forte?`,
      explicacao: 'Sombra e vegetação reduzem o calor. Bueiros limpos e chuva guardada reduzem o risco de alagamento.',
    },
  ];
}

function paginaSeuMunicipio(res, colorido, perguntas) {
  const cards = perguntas.map(q => cartaHtml('frente', q, { nivel: q.nivel }));
  return `
    <div class="page">
      <div class="sheet-head">
        <span class="title">Seu município — ${res.municipio.nome}, ${res.municipio.uf}</span>
        <span class="sub">${QUAD} anos · base observada NASA POWER 1985–2014 · CMIP6 MRI-ESM2-0 (SSP5-8,5) · ${colorido ? '🟢' : '⚫'}</span>
      </div>
      <div class="nota" style="margin-bottom:2mm">As 6 cartas abaixo usam os dados reais do site para este município (dados reais, não simulados). As demais 60 cartas são conceituais e servem para todos.</div>
      ${gradeCard(cards)}
    </div>`;
}

// -------------------------------------------------------------------------
// pagina de perguntas gerais
function paginaCartas(tipo, manchete, sub, cards, extraLines='') {
  return `
    <div class="page">
      <div class="sheet-head"><span class="title">${esc(manchete)}</span><span class="sub">${esc(sub)}</span></div>
      ${extraLines}
      ${gradeCard(cards)}
    </div>`;
}

function paginasDePerguntas(colorido) {
  const chunks = [];
  for (let i = 0; i < P.length; i += ROWS * COLS) chunks.push(P.slice(i, i + ROWS * COLS));
  const out = [];
  for (let idx = 0; idx < chunks.length; idx++) {
    const frente = chunks[idx];
    const verso = espelharFrentes(frente);
    out.push(paginaCartas('frente',
      `Cartas de perguntas — Frentes ${idx+1}/${chunks.length}`,
      `6 categorias · Imprima frente e verso · virar na borda longa · ${colorido ? '🟢' : '⚫'}`,
      frente.map(c => cartaHtml('frente', c, { nivel: c.nivel })),
      ''));
    out.push(paginaCartas('verso',
      `Cartas de perguntas — Versos ${idx+1}/${chunks.length}`,
      `Resposta em letra maiúscula · explicação 1–2 frases · ${colorido ? '🟢' : '⚫'}`,
      Array.from(verso, c => c || ''),
      ''));
  }
  return out.join('\n');
}

function espelharFrentes(frente) {
  const versoHtml = [];
  for (let row = 0; row < ROWS; row++) {
    for (let col = 0; col < COLS; col++) {
      const idx = row * COLS + col;
      const c = frente[idx] ?? null;
      if (!c) { versoHtml.push(''); continue; }
      const posCol = COLS - 1 - col;
      const posIdx = row * COLS + posCol;
      versoHtml[posIdx] = cartaHtml('verso', c, { nivel: c.nivel });
    }
  }
  return versoHtml;
}

// -------------------------------------------------------------------------
// especiais
function especialHtml(k, item, i) {
  const sp = E.especiais[k];
  const n = sp.nome;
  const corS = sp.cor;
  const tintaS = sp.tinta;
  const icS = sp.ic;
  const ic = icone(icS, tintaS, 4.6);
  return `
    <div class="card" style="--cc:${corS};--ct:${tintaS}">
      <header class="card-head">
        <span class="ic">${ic}</span>
        <span class="lbl">${esc(n)}</span>
        <span class="id">${k}${i+1}</span>
      </header>
      <div class="card-body">
        <p class="titulo">${esc(item.titulo)}</p>
        <p class="texto">${esc(item.texto)}</p>
        ${item.resposta ? `<p class="resp"><b>Resposta possível:</b> ${esc(item.resposta)}</p>` : ''}
      </div>
      <footer class="card-foot"><span>Geo Clima em Jogo</span><span>${esc(n)}</span></footer>
    </div>`;
}

function todasEspeciais(colorido) {
  let html = '';
  for (const [k, espec] of Object.entries(E.especiais)) {
    let i = 0;
    const htmlPerK = [];
    for (const item of espec.itens) {
      htmlPerK.push(especialHtml(k, item, i));
      i++;
    }
    html += htmlPerK.join(' ');
  }
  return html;
}

// -------------------------------------------------------------------------
// capa
function capa(colorido, res) {
  const visivel = colorido ? '🟢' : '⚫';
  const stamp = colorido ? 'Versão colorida' : 'Versão preto e branco';
  return `
    <div class="page capa">
      <div class="cover">
        <div class="brand">GEO CLIMA · Jogo</div>
        <div class="masc">${mascote(colorido ? '70mm' : '60mm')}</div>
        <div class="title">Geo Clima em Jogo</div>
        <div class="sub">Um tabuleiro sobre o clima do Brasil</div>
        <div class="stamp">Edição ${res.municipio.nome} — ${res.municipio.uf} · Horizonte ${QUAD} anos<br>Base observada NASA POWER 1985–2014 · CMIP6 MRI-ESM2-0 (SSP5-8,5)<br>${stamp} — ${visivel}</div>
        <div class="how">
          <span><svg viewBox="0 0 24 24" fill="none" stroke="${colorido ? '#0f9d76' : '#fff'}" stroke-width="2" stroke-linecap="round"><path d="M9 12l2 2 4-4"/></svg> Imprimir</span>
          <span><svg viewBox="0 0 24 24" fill="none" stroke="${colorido ? '#0f9d76' : '#fff'}" stroke-width="2" stroke-linecap="round"><path d="M7 9l-4 4 4 4M16 7l4 4-4 4"/></svg> Recortar</span>
          <span><svg viewBox="0 0 24 24" fill="none" stroke="${colorido ? '#0f9d76' : '#fff'}" stroke-width="2" stroke-linecap="round"><path d="M9 3l3 10 5-13"/></svg> Montar</span>
          <span><svg viewBox="0 0 24 24" fill="none" stroke="${colorido ? '#0f9d76' : '#fff'}" stroke-width="2" stroke-linecap="round"><path d="M13 10l-2 2 2 5M11 20l-4-6 6-3"/></svg> Jogar</span>
        </div>
      </div>
    </div>`;
}

// -------------------------------------------------------------------------
// regras
function regras(colorido) {
  return `
    <div class="page page-regras">
      <div class="sheet-head"><span class="title">Como jogar</span><span class="sub">Regras · 2 a 6 jogadores · 20 a 30 min · 6º ao 9º ano · professor mediador · ${colorido ? '🟢' : '⚫'}</span></div>
      <div class="rules-grid">
        <div class="rules-col">
          <h2 class="s">Objetivo</h2>
          <p>Levar seu peão da casa 1 (Hoje, 1985–2014) até a casa 40 (Futuro), descobrindo com qual cidade o clima do seu município vai se parecer e o que muda.</p>
          <h2 class="s">Preparação</h2>
          <ul>
            <li>Imprima o tabuleiro nas duas folhas e cole uma na otra, alinhando as marcas de centro.</li>
            <li>Imprima as cartas em frente e verso (virar na borda longa) e recorte.</li>
            <li>Monte o dado ou a roleta. Recorte peões e fichas de gotas.</li>
            <li>Separe as cartas de perguntas em 6 pilhas por categoria.</li>
            <li>Cada jogador escolhe um peão, coloca na casa 1 e sorteia quem começa.</li>
          </ul>
          <h2 class="s">Como jogar</h2>
          <ol>
            <li>Jogue o dado: sol=1, nuvem=2, chuva=3, raio=4, vento=5, gota=6.</li>
            <li>Ande o número de casas. A trilha segue em zigue-zague.</li>
            <li>Casa colorida: tire a carta da categoria (cor e ícone mostram qual) e leia em voz alta. A resposta é o jogador da vez, com ajuda dos colegas se o grupo combinar.</li>
            <li>Acertou: escolh giữa avançar 1 casa extra ou ganhar 1 gota.</li>
            <li>Errou: fique na casa e leia o verso da carta (explicação).</li>
          </ol>
        </div>
        <div class="rules-col">
          <h2 class="s">Casas especiais</h2>
          <div class="mini"><svg viewBox="0 0 24 24" width="5mm" height="5mm" style="color:#0d7a8a"><path d="M12 22s7-6.3 7-12a7 7 0 1 0-14 0c0 5.7 7 12 7 12Z" fill="currentColor" stroke="none"/><circle cx="12" cy="10" r="2.6" fill="#fff" stroke="none"/></svg><span>Cidade análoga! — diga o que duas cidades têm em comum.</span></div>
          <div class="mini"><svg viewBox="0 0 24 24" width="5mm" height="5mm" style="color:#c0392b"><path d="M12 3 22 20H2Z" fill="currentColor" stroke="none"/><path d="M12 9.6V14" fill="none" stroke="currentColor"/><circle cx="12" cy="16.9" r=".9" fill="currentColor"/></svg><span>Alerta! — siga a mensagem (avance, volte ou perca gota).</span></div>
          <div class="mini"><svg viewBox="0 0 24 24" width="5mm" height="5mm" style="color:#2563eb"><path d="M12 20s-7.5-4.6-7.5-10.2A4.3 4.3 0 0 1 12 7.2a4.3 4.3 0 0 1 7.5 2.6C19.5 15.4 12 20 12 20Z" fill="currentColor" stroke="none"/></svg><span>Ajude um colega — faça a tarefa com ele.</span></div>
          <div class="mini"><svg viewBox="0 0 24 24" width="5mm" height="5mm" style="color:#2e8b3d"><path d="M5 19c0-9 5-14 14-15 1 9-4 15-13 15Z" fill="currentColor" stroke="#1f2937" stroke-width="1"/></svg><span>Atalho de adaptação — uma ação de prevenção dá um atalho.</span></div>
          <div class="mini"><svg viewBox="0 0 24 24" width="5mm" height="5mm" style="color:#d64500"><circle cx="12" cy="12" r="4" fill="currentColor" stroke="none"/><path d="M12 2v2.6M12 19.4V22M2 12h2.6M19.4 12H22M4.9 4.9l1.8 1.8"/></svg><span>Onda de calor — volte 2 casas.</span></div>
          <h2 class="s">Variante cooperativa: todos contra a Tempestade</h2>
          <p>Todos jogam juntos para levar os peões ao Futuro. Separem 8 cartas de “Alerta!” viradas para baixo. Sempre que um jogador erra uma pergunta ou cai em “Onda de calor”, voltem 1 carta de Alerta. Ganham todos se os peões chegarem à casa 40 antes das 8 cartas acabarem.</p>
          <h2 class="s">Mini-desafio: Plano de adaptação</h2>
          <p>Em equipes, uma ação de adaptação para a escola ou bairro. Ficha na página seguinte.</p>
        </div>
      </div>
    </div>`;
}

// -------------------------------------------------------------------------
// fichas de gotas
function fichasGota(colorido) {
  const shp = colorido ? '#0f9d76' : '#111827';
  const gotas = [];
  for (let n = 1; n <= 24; n++) {
    const x = (n - 1) % 4;
    const y = Math.floor((n - 1) / 4);
    gotas.push(`
      <div class="slot" style="grid-row:${y+1};grid-column:${x+1}">
        <div class="get" style="width:26mm;height:26mm;border:0.35mm dashed #1f2937;border-radius:50%;display:flex;align-items:center;justify-content:center;background:${colorido ? '#eef2f7' : '#fff'}">
          <svg viewBox="0 0 24 24" width="14mm" height="14mm" style="color:${shp}">
            <path d="M12 3c3 4 6.5 7.5 6.5 11.5a6.5 6.5 0 0 1-13 0C5.5 10.5 9 7 12 3Z" fill="currentColor" stroke="#fff" stroke-width="1.5"/>
          </svg>
        </div>
      </div>`);
  }
  return `
    <div class="page">
      <div class="sheet-head"><span class="title">Fichas de gotas</span><span class="sub">24 fichas · ${colorido ? '🟢 cor' : '⚫ preto e branco'} · valor: 1 gota cada · recorte pelas linhas pontilhadas</span></div>
      <div class="nota">Valem 1 gota cada. Use-as para pontuar o jogo.</div>
      <div style="display:grid;grid-template-columns:repeat(6,28mm);grid-template-rows:repeat(4,28mm);gap:3mm;padding-top:3mm">${gotas.join('')}</div>
    </div>`;
}

// -------------------------------------------------------------------------
// peões
function peoes(colorido) {
  const ps = [
    { nome:'AZUL', cor:'#0f7fb5' },
    { nome:'VERD', cor:'#2e8b3d' },
    { nome:'VERM', cor:'#e0620d' },
    { nome:'ROSE', cor:'#fb7185' },
    { nome:'AMAR', cor:'#f2b705' },
    { nome:'CIAN', cor:'#38bdf8' },
  ];
  const peoesCards = ps.map(p => `
    <div class="slot">
      <div style="font-family:'Fredoka';font-size:9.5pt;font-weight:700;color:${colorido ? p.cor : '#111827'};text-align:center;margin-bottom:1.5mm">${p.nome}</div>
      <div style="width:46mm;height:53mm;margin:0 auto">
        ${mascoteWithColor(colorido ? p.cor : '#111827', '46mm')}
      </div>
      <div style="font-size:6pt;color:#475569;text-align:center;margin-top:1mm">recorte e dobre a base</div>
    </div>`);
  return `
    <div class="page">
      <div class="sheet-head"><span class="title">Peões — 6 personagens originais</span><span class="sub">6 peões · ${colorido ? '🟢 cor' : '⚫ preto e branco'} · recorte, dobra as abas e cole na base</span></div>
      <div class="nota">Recorte cada peão pela borda. Dobre as abas da base para trás e cole em um suporte de papel dobrado, ou use um clipe de papel como base. Cada jogador escolhe um peão.</div>
      <div style="display:grid;grid-template-columns:repeat(3,1fr);gap:3mm;padding-top:3mm">${peoesCards.join('')}</div>
    </div>`;
}

function mascoteWithColor(corLine, w='48mm') {
  return `
    <svg viewBox="0 0 140 160" width="${w}" height="auto" aria-hidden="true">
      <ellipse cx="70" cy="150" rx="40" ry="6" fill="${corLine}" opacity=".15"/>
      <path d="M70 8C92 40 116 70 116 98a46 46 0 0 1-92 0C24 70 48 40 70 8Z" fill="${corLine}" stroke="${corLine}" stroke-width="4" stroke-linejoin="round"/>
      <path d="M70 22C64 36 52 54 48 66" fill="none" stroke="#fff" stroke-width="6" stroke-linecap="round" opacity=".7"/>
      <circle cx="53" cy="92" r="12" fill="#fff" stroke="${corLine}" stroke-width="3"/>
      <circle cx="88" cy="92" r="12" fill="#fff" stroke="${corLine}" stroke-width="3"/>
      <circle cx="56" cy="94" r="5.5" fill="#fff"/>
      <circle cx="91" cy="94" r="5.5" fill="#fff"/>
      <circle cx="57.5" cy="92" r="1.8" fill="${corLine}"/>
      <circle cx="92.5" cy="92" r="1.8" fill="${corLine}"/>
      <path d="M60 112c6 7 14 7 20 0" fill="none" stroke="${corLine}" stroke-width="4" stroke-linecap="round"/>
      <circle cx="40" cy="108" r="6" fill="${corLine}" opacity=".55"/>
      <circle cx="100" cy="108" r="6" fill="${corLine}" opacity=".55"/>
      <circle cx="70" cy="126" r="10" fill="#fff" stroke="${corLine}" stroke-width="3"/>
      <path d="M70 119l3 5-3 1.5-3-1.5Z" fill="${corLine}"/>
      <path d="M70 124.5 68 132h4Z" fill="${corLine}"/>
      <path d="M30 118c-8 2-12 8-12 14M110 118c8 2 12 8 12 14" fill="none" stroke="${corLine}" stroke-width="4" stroke-linecap="round"/>
      <path d="M22 146h10M112 146h10" stroke="${corLine}" stroke-width="4" stroke-linecap="round"/>
    </svg>`;
}

// -------------------------------------------------------------------------
// dado
function dadoSvg(colorido, branco=false) {
  const faces = [
    { col: 1, row: 0, n: 5, ic: 'vento', cor: branco ? '#ffffff' : '#0f9d76', tinta: branco ? '#111827' : '#ffffff' },
    { col: 0, row: 1, n: 1, ic: 'sol',   cor: branco ? '#ffffff' : '#f2b705', tinta: branco ? '#111827' : '#7a5200' },
    { col: 1, row: 1, n: 2, ic: 'nuvem', cor: branco ? '#ffffff' : '#94a3b8', tinta: branco ? '#111827' : '#1f2937' },
    { col: 2, row: 1, n: 3, ic: 'chuva', cor: branco ? '#ffffff' : '#0f7fb5', tinta: branco ? '#111827' : '#ffffff' },
    { col: 3, row: 1, n: 4, ic: 'raio',  cor: branco ? '#ffffff' : '#7c3aed', tinta: branco ? '#111827' : '#ffffff' },
    { col: 1, row: 2, n: 6, ic: 'gota',  cor: branco ? '#ffffff' : '#38bdf8', tinta: branco ? '#111827' : '#ffffff' },
  ];
  const IC2 = {
    sol:   `<g fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="3.6"/><path d="M12 2v3.6M12 18.4V22M2 12h3.6M18.4 12H22M4.9 4.9l2.4 2.4M16.7 16.7l2.4 2.4M4.9 19.1l2.4-2.4M16.7 7.3l2.4-2.4"/></g>`,
    nuvem: `<g fill="none" stroke="currentColor" stroke-width="2.0" stroke-linecap="round" stroke-linejoin="round"><path d="M7 17h10a3.5 3.5 0 0 0 0-7 5 5 0 0 0-9.6-1.3A4 4 0 0 0 7 17Z"/></g>`,
    chuva: `<g fill="none" stroke="currentColor" stroke-width="2.0" stroke-linecap="round" stroke-linejoin="round"><path d="M7 14h10a3.5 3.5 0 0 0 0-7 5 5 0 0 0-9.6-1.3A4 4 0 0 0 7 14ZM8 17.5V20M12 17.5V21M16 17.5V20"/></g>`,
    raio:  `<g fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M13 2 5 14h5l-1 8 8-12h-5l1-8Z"/></g>`,
    vento: `<g fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 8h10a2.5 2.5 0 1 0-2.5-2.5M3 12h13a2.5 2.5 0 1 1-2.5 2.5M3 16h8"/></g>`,
    gota:  `<g fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3c3 4 6.5 7.5 6.5 11.5a6.5 6.5 0 0 1-13 0C5.5 10.5 9 7 12 3Z"/></g>`,
  };
  const S = 30, TAB = 6;
  const px = (f) => 6 + f.col * S, py = (f) => 6 + f.row * S;
  const ocup = new Set(faces.map(f => f.col + ',' + f.row));
  const abas = [];
  const dobras = [];
  for (const f of faces) {
    const x = px(f), y = py(f);
    if (!ocup.has(f.col + ',' + (f.row - 1))) abas.push(`M${x} ${y} L${x + 1.5} ${y - TAB} H${x + S - 1.5} L${x + S} ${y} Z`);
    if (!ocup.has(f.col + ',' + (f.row + 1))) abas.push(`M${x} ${y + S} L${x + 1.5} ${y + S + TAB} H${x + S - 1.5} L${x + S} ${y + S} Z`);
    if (!ocup.has((f.col - 1) + ',' + f.row)) abas.push(`M${x} ${y} L${x - TAB} ${y + 1.5} V${y + S - 1.5} L${x} ${y + S} Z`);
    if (!ocup.has((f.col + 1) + ',' + f.row)) abas.push(`M${x + S} ${y} L${x + S + TAB} ${y + 1.5} V${y + S - 1.5} L${x + S} ${y + S} Z`);
    dobras.push(`M${x} ${y}H${x + S}M${x} ${y + S}H${x + S}M${x} ${y}V${y + S}M${x + S} ${y}V${y + S}`);
  }
  const core = branco ? '#ffffff' : '#f8fafc';
  const strokeB = branco ? '#111827' : '#334155';
  const vSvg = `<svg viewBox="0 0 132 102" width="132mm" height="102mm" xmlns="http://www.w3.org/2000/svg">
    <g fill="${core}" stroke="${strokeB}" stroke-width="0.5" stroke-linejoin="round">
      ${abas.map(d => `<path d="${d}"/>`).join('')}
    </g>
    ${faces.map(f => {
      const x = px(f), y = py(f);
      return `<g transform="translate(${x} ${y})">
      <rect width="${S}" height="${S}" rx="1.2" fill="${f.cor}" stroke="${f.tinta}" stroke-width="0.6"/>
      <g transform="translate(7 5) scale(0.667)">${IC2[f.ic].replace(/currentColor/g, f.tinta)}</g>
      <text x="26.5" y="27.5" text-anchor="end" font-family="Fredoka" font-weight="700" font-size="5.5" fill="${f.tinta}">${f.n}</text>
    </g>`;
    }).join('')}
    <g fill="none" stroke="${strokeB}" stroke-width="0.4" stroke-dasharray="1.8 1.4">
      ${dobras.map(d => `<path d="${d}"/>`).join('')}
    </g>
  </svg>`;
  return vSvg;
}

function dadoGerado(colorido) {
  return `
    <div class="page">
      <div class="sheet-head"><span class="title">Dado — faces coloridas</span><span class="sub">6 faces · cada face 3 cm · recorte e monte</span></div>
      <div style="display:grid;grid-template-columns:132mm 56mm;gap:2mm;align-items:start;font-size:6pt;color:#475569;line-height:1.3">
        <div style="overflow:hidden;line-height:0">${dadoSvg(colorido, false)}</div>
        <div class="dado-info">
          <div style="font-weight:700;color:#1f2937;margin-bottom:2mm">Como jogar com o dado</div>
          <div>Sorteie o dado. Cada face vale um número:</div>
          <ul>
            <li><b>1</b> — Sol</li>
            <li><b>2</b> — Nuvem</li>
            <li><b>3</b> — Chuva</li>
            <li><b>4</b> — Raio</li>
            <li><b>5</b> — Vento</li>
            <li><b>6</b> — Gota</li>
          </ul>
          <div style="margin-top:2mm">Se quiser, anote a letra da face visível em cada rodada.</div>
        </div>
      </div>
      <div class="nota">Recorte pela linha cheia. Dobre nas linhas pontilhadas e cole as abas.</div>
    </div>`;
}

function dadoBrancoPagina(colorido) {
  return `
    <div class="page">
      <div class="sheet-head"><span class="title">Dado — versão para preencher</span><span class="sub">6 faces em branco · desenhe os símbolos · ${colorido ? '🟢 cor' : '⚫ preto e branco'}</span></div>
      <div style="display:grid;grid-template-columns:132mm 56mm;gap:2mm;align-items:start;font-size:6pt;color:#475569;line-height:1.3">
        <div style="overflow:hidden;line-height:0">${dadoSvg(colorido, true)}</div>
        <div class="dado-info">
          <div style="font-weight:700;color:#1f2937;margin-bottom:2mm">Como preencher</div>
          <div>Desenhe, dentro de cada quadrado, o símbolo correspondente ao número:</div>
          <ul>
            <li><b>1</b> — Sol</li>
            <li><b>2</b> — Nuvem</li>
            <li><b>3</b> — Chuva</li>
            <li><b>4</b> — Raio</li>
            <li><b>5</b> — Vento</li>
            <li><b>6</b> — Gota</li>
          </ul>
          <div style="margin-top:2mm">Ou deixe as faces em branco e escreva só os números 1–6.</div>
        </div>
      </div>
      <div class="nota">Recorte pela linha cheia. Dobre nas linhas pontilhadas e cole as abas.</div>
    </div>`;
}

// -------------------------------------------------------------------------
// roleta
function roletaSvg(colorido) {
  const c = 65;
  const setores = [
    { n:1, ic:'sol',   cor: colorido ? '#f2b705' : '#6b7280', tinta: colorido ? '#7a5200' : '#111827' },
    { n:2, ic:'nuvem', cor: colorido ? '#94a3b8' : '#6b7280', tinta: colorido ? '#1f2937' : '#111827' },
    { n:3, ic:'chuva', cor: colorido ? '#0f7fb5' : '#6b7280', tinta: colorido ? '#ffffff' : '#111827' },
    { n:4, ic:'raio',  cor: colorido ? '#7c3aed' : '#6b7280', tinta: colorido ? '#ffffff' : '#111827' },
    { n:5, ic:'vento', cor: colorido ? '#0f9d76' : '#6b7280', tinta: colorido ? '#ffffff' : '#111827' },
    { n:6, ic:'gota',  cor: colorido ? '#38bdf8' : '#6b7280', tinta: colorido ? '#ffffff' : '#111827' },
  ];
  const IC2 = {
    sol:   `<g stroke="currentColor" stroke-width="2.2" stroke-linecap="round" fill="none"><circle cx="12" cy="12" r="3.6"/><path d="M12 2v3.6M12 18.4V22M2 12h3.6M18.4 12H22M4.9 4.9l2.4 2.4M16.7 16.7l2.4 2.4M4.9 19.1l2.4-2.4M16.7 7.3l2.4-2.4"/></g>`,
    nuvem: `<g stroke="currentColor" stroke-width="2.0" stroke-linecap="round" fill="none"><path d="M7 17h10a3.5 3.5 0 0 0 0-7 5 5 0 0 0-9.6-1.3A4 4 0 0 0 7 17Z"/></g>`,
    chuva: `<g stroke="currentColor" stroke-width="2.0" stroke-linecap="round" fill="none"><path d="M7 14h10a3.5 3.5 0 0 0 0-7 5 5 0 0 0-9.6-1.3A4 4 0 0 0 7 14ZM8 17.5V20M12 17.5V21M16 17.5V20"/></g>`,
    raio:  `<g stroke="currentColor" stroke-width="2.2" stroke-linecap="round" fill="none"><path d="M13 2 5 14h5l-1 8 8-12h-5l1-8Z"/></g>`,
    vento: `<g stroke="currentColor" stroke-width="2.2" stroke-linecap="round" fill="none"><path d="M3 8h10a2.5 2.5 0 1 0-2.5-2.5M3 12h13a2.5 2.5 0 1 1-2.5 2.5M3 16h8"/></g>`,
    gota:  `<g stroke="currentColor" stroke-width="2.2" stroke-linecap="round" fill="none"><path d="M12 3c3 4 6.5 7.5 6.5 11.5a6.5 6.5 0 0 1-13 0C5.5 10.5 9 7 12 3Z"/></g>`,
  };
  let out = '';
  for (let i = 0; i < 6; i++) {
    const a0 = (-90 + i * 60) * Math.PI / 180;
    const a1 = (-90 + (i + 1) * 60) * Math.PI / 180;
    const x0 = c + 58 * Math.cos(a0), y0 = c + 58 * Math.sin(a0);
    const x1 = c + 58 * Math.cos(a1), y1 = c + 58 * Math.sin(a1);
    const am = (a0 + a1) / 2;
    const ix = c + 34 * Math.cos(am), iy = c + 34 * Math.sin(am);
    const angDeg = (am * 180 / Math.PI + 90).toFixed(1);
    out += `<path d="M${c} ${c} L${x0.toFixed(1)} ${y0.toFixed(1)}A58 58 0 0 1 ${x1.toFixed(1)} ${y1.toFixed(1)}Z" fill="${setores[i].cor}"/>
      <g transform="translate(${(ix - 12).toFixed(1)} ${(iy - 12).toFixed(1)}) rotate(${angDeg} 12 12)">${IC2[setores[i].ic].replace(/currentColor/g, setores[i].tinta)}</g>`;
  }
  return `<svg viewBox="0 0 130 130" width="128mm" height="128mm" xmlns="http://www.w3.org/2000/svg" style="width:128mm;height:128mm">
    ${out}
    <circle cx="65" cy="65" r="60" fill="none" stroke="#1f2937" stroke-width="1.4"/>
    <circle cx="65" cy="65" r="6.5" fill="${colorido ? '#fff' : '#111827'}" stroke="#1f2937" stroke-width="1.2"/>
    <circle cx="65" cy="65" r="1.8" fill="#1f2937"/>
  </svg>`;
}

function roletaPagina(colorido) {
  return `
    <div class="page">
      <div class="sheet-head"><span class="title">Roleta de papel</span><span class="sub">6 setores · recorte a roleta e a seta · prenda a seta no centro com uma picotá ou agulha</span></div>
      <div style="display:grid;grid-template-columns:128mm 42mm;gap:2mm;align-items:start;font-size:6pt;color:#475569;line-height:1.3">
        <div style="overflow:hidden">${roletaSvg(colorido)}</div>
        <div>
          <div style="font-weight:700;color:#1f2937;margin-bottom:2mm">Como usar</div>
          <div>Recorte a roleta e a seta. Abra uma picotá ou habilite um clipe de papel e prenda a seta no centro da roleta. Segure o clipe firme, coloque o lápis no centro da seta e gire. O lado para onde a seta aponta é o número sorteado.</div>
          <div style="margin-top:2mm">Alternativa: coloque a roleta em um prato e use uma borracha ou um ponteiro de caneta.</div>
        </div>
      </div>
    </div>`;
}

// -------------------------------------------------------------------------
// minidesafio
function miniDesafio(colorido) {
  return `
    <div class="page">
      <div class="sheet-head"><span class="title">Mini-desafio — Plano de adaptação em equipe (opcional)</span><span class="sub">escola ou bairro · ${colorido ? '🟢' : '⚫'} escolha uma prioridade, uma meta, um responsável e um prazo</span></div>
      <div class="nota">Forme equipes de 2 a 4 alunos. Cada equipe preenche uma ficha para um problema do jogo (calor, seca, chuva forte, deslizamento, saúde). Em 10 minutos, apresenta a ficha à turma.</div>
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:3mm;padding-top:2mm">
        ${[1, 2, 3, 4].map(n => `
        <div style="background:#fff;border:0.3mm solid #cbd5e1;border-radius:2mm;padding:2.5mm">
          <div style="font-size:6pt;color:#6b7280;margin-bottom:2mm">Equipe ${n}: _______________________________</div>
          <div style="font-size:7.2pt;font-weight:700;color:#0f172a;margin-bottom:1mm">Problema escolhido: _______________</div>
          <div style="margin-bottom:1.5mm;font-size:7.4pt"><b style="color:${colorido ? '#0f9d76' : '#111827'}">Prioridade</b></div>
          <div style="border-bottom:0.3mm solid #cbd5e1;height:11mm"></div>
          <div style="margin-bottom:1.5mm;font-size:7.4pt"><b style="color:${colorido ? '#0f9d76' : '#111827'}">Meta</b></div>
          <div style="border-bottom:0.3mm solid #cbd5e1;height:11mm"></div>
          <div style="margin-bottom:1.5mm;font-size:7.4pt"><b style="color:${colorido ? '#0f9d76' : '#111827'}">Responsável</b></div>
          <div style="border-bottom:0.3mm solid #cbd5e1;height:11mm"></div>
          <div style="margin-bottom:1.5mm;font-size:7.4pt"><b style="color:${colorido ? '#0f9d76' : '#111827'}">Prazo</b></div>
          <div style="border-bottom:0.3mm solid #cbd5e1;height:11mm"></div>
          <div style="margin-bottom:1.5mm;font-size:7.4pt"><b style="color:${colorido ? '#0f9d76' : '#111827'}">Como vamos comunicar?</b></div>
          <div style="border-bottom:0.3mm solid #cbd5e1;height:11mm"></div>
        </div>`).join('')}
      </div>
    </div>`;
}

// -------------------------------------------------------------------------
// gabarito
function gabaritoPaginas(colorido, munPerguntas) {
  const todas = munPerguntas ? [...P, ...munPerguntas] : [...P];
  const porPagina = 18; // 3 colunas x 6 linhas
  const totalPag = Math.ceil(todas.length / porPagina);
  const pages = [];
  for (let i = 0; i < todas.length; i += porPagina) {
    const parte = todas.slice(i, i + porPagina);
    const cells = parte.map(q => `<div class="g-cell">
      <span class="a">${q.id}</span>
      <span class="b">${esc(nomeCurto(q.cat))}</span>
      <span class="c">${q.nivel === 'facil' ? '★○○○○' : q.nivel === 'medio' ? '●●○○' : '●●●●○'}</span>
      <span class="d">${q.resposta})</span>
      <br/><span class="e">${esc(q.explicacao)}</span>
    </div>`).join('');
    const n = Math.floor(i / porPagina) + 1;
    pages.push(`
      <div class="page gabarito">
        <div class="sheet-head"><span class="title">Gabarito ${n}/${totalPag}</span><span class="sub">${todas.length} perguntas · resposta em letra maiúscula · explicação 1–2 frases · ${colorido ? '🟢 cor' : '⚫ preto e branco'}</span></div>
        <div style="display:grid;grid-template-columns:repeat(3,1fr);gap:2mm;padding-top:2mm">${cells}</div>
      </div>`);
  }
  return pages.join('');
}

// -------------------------------------------------------------------------
// manual do professor
function manualDoProfessor(colorido) {
  return `
    <div class="page">
      <div class="sheet-head"><span class="title">Manual do professor</span><span class="sub">objetivos · BNCC · como usar · ciência · discussão pós-jogo · município do aluno · ${colorido ? '🟢' : '⚫'}</span></div>
      <div class="rules-grid">
        <div class="rules-col">
          <h2 class="s">Objetivos de aprendizagem</h2>
          <ul>
            <li>Leitura do clima atual (observado) e do clima futuro (projetado) de um município.</li>
            <li>Conceito de análogo climático: cidade de hoje com o clima parecido com o futuro da nossa.</li>
            <li>Interpretação de temperatura, chuva, ondas de calor e alertas.</li>
            <li>Relação entre clima, vulnerabilidade e vida das pessoas.</li>
            <li>Proposta de ação local de adaptação.</li>
          </ul>
          <h2 class="s">BNCC — Anos Finais (Geografia e Ciências), trechos selecionados</h2>
          <ul>
            <li><b>EF06GE03</b> (Geografia) — Descrever os movimentos do planeta e sua relação com a circulação geral da atmosfera, o tempo atmosférico e os padrões climáticos.</li>
            <li><b>EF06GE04</b> (Geografia) — Descrever o ciclo da água, comparando o escoamento superficial no ambiente urbano e rural.</li>
            <li><b>EF06GE13</b> (Geografia) — Analisar consequências, vantagens e desvantagens das práticas humanas na dinâmica climática (ilha de calor etc.).</li>
            <li><b>EF07GE06</b> (Geografia) — Discutir em que medida a produção, a circulação e o consumo de mercadorias provocam impactos ambientais.</li>
            <li><b>EF07GE11</b> (Geografia) — Caracterizar dinâmicas dos componentes físico-naturais no território nacional e sua distribuição.</li>
            <li><b>EF07GE12</b> (Geografia) — Comparar unidades de conservação existentes no Município e no Brasil, com base no SNUC.</li>
            <li><b>EF07CI07</b> (Ciências) — Caracterizar os principais ecossistemas brasileiros quanto à quantidade de água, tipo de solo, luz solar, temperatura, etc.</li>
            <li><b>EF07CI08</b> (Ciências) — Avaliar como os impactos provocados por catástrofes naturais ou mudanças nos componentes físicos, biológicos ou sociais afetam as populações.</li>
            <li><b>EF08CI14</b> (Ciências) — Relacionar climas regionais aos padrões de circulação atmosférica e oceânica e ao aquecimento desigual causado pela forma e pelos movimentos da Terra.</li>
            <li><b>EF08CI15</b> (Ciências) — Identificar as principais variáveis envolvidas na previsão do tempo.</li>
            <li><b>EF08CI16</b> (Ciências) — Discutir iniciativas que contribuam para restabelecer o equilíbrio ambiental a partir da identificação de alterações climáticas regionais e globais provocadas pela intervenção humana.</li>
            <li><b>EF09CI12</b> (Ciências) — Justificar a importância das unidades de conservação para a preservação da biodiversidade.</li>
            <li><b>EF09CI13</b> (Ciências) — Propor iniciativas individuais e coletivas para a solução de problemas ambientais da cidade ou da comunidade.</li>
          </ul>
        </div>
        <div class="rules-col">
          <h2 class="s">Como usar em 20 a 30 minutos</h2>
          <ol>
            <li>Entenda o clima local (5 min): leia o Resumo e veja o análogo climático e os gráficos.</li>
            <li>Leia o alerta (5 min): entenda o nível de alerta, os motivos e quem está mais exposto.</li>
            <li>Planeje a ação (10 min): escolha uma prioridade, uma meta, um responsável e um prazo.</li>
            <li>Comunique e reveja (5 min): compartilhe o boletim e faça a atividade com a turma.</li>
          </ol>
          <h2 class="s">Ciência — o que usar ao falar do jogo</h2>
          <ul>
            <li>O site usa um único modelo climático (CMIP6 MRI-ESM2-0) e o cenário SSP5-8,5 (altas emissões).</li>
            <li>A grade é de ~125 km (≈1,125°). Cada município usa a célula mais próxima do centroide, não uma estação.</li>
            <li>Clima atual = observado (NASA POWER/MERRA-2, 1985–2014). Futuro = projeção (CMIP6).</li>
            <li>A mudança projetada (Δ) é o CMIP6 futuro menos o CMIP6 de 1985–2014 (modeloBase). Isto evita misturar o viés do modelo com o sinal da mudança.</li>
            <li>São projeções de modelo climático, não previsões meteorológicas. Não preveem o tempo de um ano específico.</li>
            <li>No jogo, o análogo é só uma cidade de hoje; o futuro nunca é observado atualmente.</li>
          </ul>
          <h2 class="s">Adaptação para o município do aluno</h2>
          <p>Para gerar a variante personalizada do jogo para outro município (cartas “Seu município”), rode:</p>
          <div class="caixa">node jogo/gerar.mjs --m <código IBGE> --h <horizonte> --o pdfs<br><br>Exemplos:<br>  Belo Horizonte — MG, 10 anos: --m 3106200 --h 10<br>  Rio de Janeiro — RJ, 10 anos: --m 3312805 --h 10<br>  Salvador — BA, 10 anos: --m 2927408 --h 10</div>
          <p style="margin-top:1.5mm">Os dados vêm dos mesmos arquivos do site (perfis, analogos, alertas, extremos). Os 60 cartas gerais são conceituais e não mudam de município.</p>
        </div>
      </div>
    </div>`;
}

// -------------------------------------------------------------------------
// fontes e créditos
function fontesECreditos(colorido) {
  return `
    <div class="page">
      <div class="sheet-head"><span class="title">Fontes e créditos</span><span class="sub">fontes de dados · fontes de conteúdo · créditos do jogo · licenças · ${colorido ? '🟢' : '⚫'}</span></div>
      <div class="rules-grid">
        <div class="rules-col">
          <h2 class="s">Fontes de dados</h2>
          <ul>
            <li>NASA POWER / MERRA-2 (reanálise): dados observados de T2M_MAX, T2M_MIN e PRECTOTCORR, 1985–2014, no ponto central da célula (power.larc.nasa.gov).</li>
            <li>CMIP6 MRI-ESM2-0 (Amon, r1i1p1f1): cenário SSP5-8,5, 2015–2100, ESGF/NCI (esgf.nci.org.au).</li>
            <li>NOAA — Oceanic Niño Index (ONI): psl.noaa.gov/data/correlation/oni.data (El Niño/La Niña fortes).</li>
            <li>CHIRPS v3.0 (Climate Hazards Center, UCSB): chuva mensal, 0,05°, para eventos extremos.</li>
            <li>IBGE: localidades, centroides e malha (servicodados.ibge.gov.br); Censo 2022; MUNIC 2020/2021; população e saneamento.</li>
            <li>INMET (portal.inmet.gov.br), CEMADEN (gov.br/cemaden), INPE (gov.br/inpe) — referências educacionais para tempo, seca e espaço.</li>
            <li>IPCC — AR6 WG1 (2021) e AR6 Synthesis Report (2023): ipcc.ch.</li>
          </ul>
          <h2 class="s">Fontes de conteúdo</h2>
          <ul>
            <li>Geo Clima — Análogos Climáticos: geo-clima-analogos-climaticos-9nru2v.freebuff.site (dados v26).</li>
            <li>BNCC (MEC, 2018): basenacionalcomum.mec.gov.br (habilidades EF06GE03, EF06GE04, EF06GE13, EF07GE06, EF07GE11, EF07GE12, EF07CI07, EF07CI08, EF08CI14, EF08CI15, EF08CI16, EF09CI12, EF09CI13).</li>
            <li>Perguntas e textos: escritos com palavras próprias, não copiados de fontes.</li>
          </ul>
        </div>
        <div class="rules-col">
          <h2 class="s">Créditos do jogo</h2>
          <ul>
            <li>Nome: Geo Clima em Jogo.</li>
            <li>Arte vetorial: 100% original, feita em SVG pela equipe do Geo Clima (mascote e 6 personagens originais).</li>
            <li>Tabuleiro, dado, roleta, cartas e peões: desenhos originais em SVG, sem obras copiadas ou imitadas.</li>
            <li>Versão gerada por código: node.js + Chrome headless (CDP) para impressão em PDF.</li>
            <li>Fonte do modelo: Geo Clima — Análogos Climáticos (projeto de código aberto).</li>
          </ul>
          <h2 class="s">Licenças</h2>
          <ul>
            <li><b>Arte própria</b>: SVG de Geo Clima em Jogo — uso livre para escolas e comunidades (seja educativo ou não comercial).</li>
            <li><b>Fredoka</b> (font): SIL Open Font License (OFL). Arquivo original reproduzido em jogo/fontes, com OFL.txt.</li>
            <li><b>Nunito</b> (font): SIL Open Font License (OFL). Arquivo original reproduzido em jogo/fontes, com OFL.txt.</li>
            <li><b>Geometrias de clima</b>: USAGE factual (projeções CMIP6/NASA POWER) — uso educacional conforme fontes indicadas.</li>
          </ul>
        </div>
      </div>
    </div>`;
}

// -------------------------------------------------------------------------
// cartaz-tabuleiro de uma pagina (trilha em zigue-zague, estilo cartaz)
function svgIco(nome, cor, mm) {
  return `<svg viewBox="0 0 24 24" width="${mm}mm" height="${mm}mm" style="color:${cor};display:block" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${SVG_IC[nome] ?? SVG_IC.estrela}</svg>`;
}

function estrelasFundo() {
  let s = 7;
  const rnd = () => (s = (s * 1103515245 + 12345) % 2147483648) / 2147483648;
  const parts = [];
  for (let i = 0; i < 95; i++) {
    const x = (rnd() * 210).toFixed(1), y = (rnd() * 297).toFixed(1);
    const r = (0.25 + rnd() * 0.45).toFixed(2), o = (0.35 + rnd() * 0.55).toFixed(2);
    parts.push(`<circle cx="${x}" cy="${y}" r="${r}" fill="#fff" opacity="${o}"/>`);
  }
  for (let i = 0; i < 9; i++) {
    const x = 6 + rnd() * 198, y = 6 + rnd() * 285, sz = 1.6 + rnd() * 1.9;
    const cor = rnd() > 0.5 ? '#ffe066' : '#ffffff';
    parts.push(`<path d="M${x} ${y - sz}L${x + sz * 0.3} ${y - sz * 0.3}L${x + sz} ${y}L${x + sz * 0.3} ${y + sz * 0.3}L${x} ${y + sz}L${x - sz * 0.3} ${y + sz * 0.3}L${x - sz} ${y}L${x - sz * 0.3} ${y - sz * 0.3}Z" fill="${cor}" opacity=".9"/>`);
  }
  return `<svg viewBox="0 0 210 297" style="position:absolute;left:0;top:0;width:210mm;height:297mm" aria-hidden="true">${parts.join('')}</svg>`;
}

function raiosMeta(fill = '#ffc93c', stroke = 'none') {
  const out = [];
  for (let i = 0; i < 12; i++) {
    const a = (i * 30) * Math.PI / 180;
    const da = 8 * Math.PI / 180;
    const p = (r, ang) => `${(50 + r * Math.cos(ang)).toFixed(2)} ${(50 + r * Math.sin(ang)).toFixed(2)}`;
    out.push(`<path d="M${p(44, a - da)}L${p(52, a)}L${p(44, a + da)}Z" fill="${fill}" stroke="${stroke}" stroke-width="${stroke === 'none' ? 0 : 1.2}" stroke-linejoin="round"/>`);
  }
  return `<svg class="burn" viewBox="0 0 100 100" aria-hidden="true">${out.join('')}</svg>`;
}

function dadoDecor(pb = false) {
  const ink = pb ? '#111827' : '#13235b';
  const pip = (x, y) => `<circle cx="${x}" cy="${y}" r="4.2" fill="${ink}"/>`;
  return `<svg viewBox="0 0 60 60" width="17mm" height="17mm" aria-hidden="true"><g transform="rotate(-8 30 30)"><rect x="6" y="6" width="48" height="48" rx="9" fill="#fff" stroke="${ink}" stroke-width="2.6"/>${pip(19, 19)}${pip(41, 19)}${pip(30, 30)}${pip(19, 41)}${pip(41, 41)}</g></svg>`;
}

function cartazTabuleiro(res, pb = false) {
  const m = res.municipio;
  const k = (c) => (pb ? '#111827' : c);
  const num = (n, d = 1) => Number(n).toFixed(d).replace('.', ',');
  const an1 = res.analogo ?? {};
  const an2 = (res.top ?? [])[1] ?? null;
  const defs = {
    1: ['comum'],
    2: ['adapta', 'PLANTE ÁRVORES!', 'Avance 2 casas.'],
    3: ['comum'],
    4: ['desafio'],
    5: ['chuva'],
    6: ['comum'],
    7: ['analogo', `${an1.nome ?? ''} (${an1.uf ?? ''})`.trim(), `Em ${QUAD} anos, o clima de ${m.nome} deve lembrar esta cidade. Jogue outra vez.`],
    8: ['comum'],
    9: ['comum'],
    10: ['chuva'],
    11: ['comum'],
    12: ['desafio'],
    13: ['comum'],
    14: ['adapta', 'CISTERNA NA ESCOLA!', 'Avance 2 casas.'],
    15: ['comum'],
    16: ['comum'],
    17: ['calor'],
    18: ['desafio'],
    19: ['comum'],
    20: an2 ? ['analogo', `${an2.nome} (${an2.uf})`, `2ª cidade mais parecida com o futuro de ${m.nome}. Jogue outra vez.`] : ['comum'],
    21: ['comum'],
    22: ['desafio'],
    23: ['comum'],
    24: ['chuva'],
    25: ['comum'],
    26: ['adapta', 'BUEIRO LIMPO!', 'Avance 2 casas.'],
    27: ['comum'],
    28: ['desafio'],
    29: ['calor'],
    30: ['comum'],
    31: ['adapta', 'HORTA COM CHUVA!', 'Avance 2 casas.'],
    32: ['desafio'],
    33: ['comum'],
    34: ['comum'],
  };
  const cartasDesafio = { 4: 'C1-01', 12: 'C2-01', 18: 'C3-01', 22: 'C4-01', 28: 'C5-01', 32: 'C6-01' };
  const paginaCarta = (id) => {
    const i = P.findIndex(q => q.id === id);
    return i >= 0 ? 11 + 2 * Math.floor(i / 9) : null;
  };
  const celula = (n) => {
    const d = defs[n];
    const tipo = d[0];
    if (tipo === 'comum') return `<div class="c comum"><span class="n">${n}</span><span class="ic">${svgIco('estrela', k('#f6b91f'), 8.5)}</span></div>`;
    if (tipo === 'desafio') {
      const id = cartasDesafio[n];
      const pg = paginaCarta(id);
      const ref = id ? `Carta ${id}${pg ? ` · pág. ${pg}` : ''}` : 'Pergunta rápida';
      return `<div class="c desafio"><span class="n">${n}</span><span class="q">?</span><span class="t">DESAFIO CLIMA!<small>${esc(ref)}</small></span></div>`;
    }
    if (tipo === 'chuva') return `<div class="c chuva"><span class="n">${n}</span><span class="ic">${svgIco('chuva', k('#c2255c'), 9)}</span><span class="t">CHUVA FORTE!<small>Volte 2 casas.</small></span></div>`;
    if (tipo === 'calor') return `<div class="c calor"><span class="n">${n}</span><span class="ic">${svgIco('sol', k('#d9480f'), 9)}</span><span class="t">ONDA DE CALOR!<small>Perca 1 turno.</small></span></div>`;
    const info = tipo === 'adapta' ? { cls: 'adapta', ic: 'folha', cor: k('#2b8a3e') } : { cls: 'analogo', ic: 'pin', cor: k('#0b7285') };
    return `<div class="c ${info.cls}"><span class="n">${n}</span><span class="ic">${svgIco(info.ic, info.cor, 8.5)}</span><span class="t">${esc(d[1])}<small>${esc(d[2])}</small></span></div>`;
  };
  const linha = (ns, cls) => `<div class="strip ${cls}">${ns.map(celula).join('')}</div>`;
  const legenda = [
    ['estrela', '#f6b91f', 'Casa comum', 'Siga o jogo.'],
    ['q', '#b197fc', 'Desafio clima', 'Use a carta indicada ou uma pergunta rápida. Acerte: avance 1. Errou: perca 1 turno.'],
    ['chuva', '#ff8fab', 'Chuva forte', 'Volte 2 casas.'],
    ['sol', '#ffb020', 'Onda de calor', 'Perca 1 turno.'],
    ['pin', '#4dd4ac', 'Cidade análoga', 'O clima do futuro do seu município. Jogue outra vez.'],
    ['folha', '#7bdc6a', 'Adaptação', 'Avance 2 casas.'],
  ];
  const itemLeg = ([ic, cor, nome, txt]) => {
    const c2 = k(cor);
    const ico = ic === 'q' ? `<span class="lq" style="color:${c2}">?</span>` : svgIco(ic, c2, 5.8);
    return `<div class="li"><span class="lic">${ico}</span><span class="lt"><b>${nome}</b>${esc(txt)}</span></div>`;
  };
  const deco = pb
    ? `<svg class="deco" viewBox="0 0 60 50" width="30mm" height="25mm" aria-hidden="true">
      <g stroke="#111827" stroke-width="1.8" stroke-linecap="round" fill="none"><path d="M26 4v6M26 36v6M8 23h6M38 23h6M13 10l4 4M35 32l4 4M39 10l-4 4M17 32l-4 4"/></g>
      <circle cx="26" cy="23" r="11" fill="#fff" stroke="#111827" stroke-width="1.8"/><circle cx="26" cy="23" r="6" fill="none" stroke="#111827" stroke-width="1.4"/>
      <path d="M36 40h14a5 5 0 0 0 .8-9.9A7.5 7.5 0 0 0 36.5 28 5.6 5.6 0 0 0 36 40Z" fill="#fff" stroke="#111827" stroke-width="1.8" stroke-linejoin="round"/>
    </svg>`
    : `<svg class="deco" viewBox="0 0 60 50" width="30mm" height="25mm" aria-hidden="true">
      <g stroke="#ffd43b" stroke-width="2.2" stroke-linecap="round"><path d="M26 4v6M26 36v6M8 23h6M38 23h6M13 10l4 4M35 32l4 4M39 10l-4 4M17 32l-4 4"/></g>
      <circle cx="26" cy="23" r="11" fill="#ffd43b"/><circle cx="26" cy="23" r="7" fill="#ffe066"/>
      <path d="M36 40h14a5 5 0 0 0 .8-9.9A7.5 7.5 0 0 0 36.5 28 5.6 5.6 0 0 0 36 40Z" fill="#e8f1ff"/>
    </svg>`;
  return `<div class="qr${pb ? ' pb' : ''}">
    ${pb ? '' : estrelasFundo()}
    <div class="masc">${mascoteSvg('34mm')}</div>
    ${deco}
    <div class="head">
      <div class="t1">GEO CLIMA</div>
      <div class="t2">EM JOGO</div>
      <div class="pill">JOGUE O DADO, AVANCE E CUIDE DO CLIMA</div>
    </div>
    <div class="trilha">
      <div class="row row1">
        <div class="inicio"><div class="ttl">INÍCIO</div><div class="sub">comece aqui</div><span class="gota">${svgIco('gota', k('#ffffff'), 5.4)}</span></div>
        ${linha([1, 2, 3, 4, 5, 6, 7, 8], 's1')}
      </div>
      ${[['row2', [15, 14, 13, 12, 11, 10, 9]], ['row3', [16, 17, 18, 19, 20, 21, 22]], ['row4', [29, 28, 27, 26, 25, 24, 23]]]
        .map(([cls, ns]) => `<div class="row ${cls}">${linha(ns, '')}</div>`).join('\n      ')}
      <div class="row row5">
        ${linha([30, 31, 32, 33, 34], 's5')}
        <div class="meta">${raiosMeta(pb ? '#ffffff' : '#ffc93c', pb ? '#111827' : 'none')}<div class="mcirc"><div class="mt">META</div><div class="mt2">CLIMA!</div><div class="ms">fim de jogo</div></div></div>
      </div>
    </div>
    <div class="paineis">
      <div class="painel">
        <div class="ph">COMO JOGAR?</div>
        <div class="como-wrap">
          <ol class="passos">
            <li><span class="pn" style="background:#f59f00">1</span><span>Cada jogador lança o dado.</span></li>
            <li><span class="pn" style="background:#3b82f6">2</span><span>Ande o número de casas que o dado mostrar.</span></li>
            <li><span class="pn" style="background:#ef4444">3</span><span>Siga a instrução da casa em que cair.</span></li>
            <li><span class="pn" style="background:#8b5cf6">4</span><span>Ganha quem chegar primeiro à META CLIMA!</span></li>
          </ol>
          <div class="dado">${dadoDecor(pb)}<span>dado de 1 a 6</span></div>
        </div>
        <div class="pnota">2 a 6 jogadores · 20 minutos · 6º ao 9º ano</div>
      </div>
      <div class="painel">
        <div class="ph">TIPOS DE CASAS</div>
        <div class="leg">${legenda.map(itemLeg).join('')}</div>
        <div class="rapidas">
          <div class="rh">PERGUNTAS RÁPIDAS <small>(para jogar sem as cartas)</small></div>
          <ol>${['C1-01', 'C1-03', 'C6-02'].map(id => P.find(q => q.id === id)).filter(Boolean).map(q => `<li>${esc(q.pergunta)} <b>${esc(q.opcoes[q.resposta.charCodeAt(0) - 65] ?? '')}.</b></li>`).join('')}</ol>
        </div>
      </div>
    </div>
    <div class="foot"><span>Geo Clima em Jogo · Edição ${esc(m.nome)} — ${esc(m.uf)} · horizonte de ${esc(QUAD)} anos</span><span>Dados: NASA POWER 1985–2014 · CMIP6 MRI-ESM2-0 (SSP5-8,5) · chuva ${Math.round(res.perfil.anomalia.precipAnualBase)} mm/ano · ΔT ${num(res.perfil.anomalia.tempMedia)} °C</span></div>
  </div>`;
}

const QCSS = `
@page { size:210mm 297mm; margin:0; }
html, body { margin:0; padding:0; }
.qr, .qr * { box-sizing:border-box; }
.qr { width:210mm; height:297mm; position:relative; overflow:hidden; background:radial-gradient(120% 80% at 50% 0%, #1d3a86 0%, #14275f 45%, #0f1d4c 100%); color:#fff; font-family:'Nunito', sans-serif; break-after:page; -webkit-print-color-adjust:exact; print-color-adjust:exact; }
.qr .masc { position:absolute; left:3mm; top:2mm; z-index:3; line-height:0; }
.qr .deco { position:absolute; right:3mm; top:4mm; z-index:1; }
.qr .head { position:absolute; left:36mm; right:34mm; top:6mm; text-align:center; z-index:2; }
.qr .t1 { font-family:'Fredoka'; font-weight:700; font-size:30pt; line-height:1; color:#fff; letter-spacing:.2mm; text-shadow:0 .6mm 0 rgba(0,0,0,.28); }
.qr .t2 { font-family:'Fredoka'; font-weight:700; font-size:37pt; line-height:.98; color:#ffd43b; letter-spacing:.3mm; text-shadow:0 .6mm 0 rgba(0,0,0,.28); }
.qr .pill { display:inline-block; margin-top:2.2mm; background:#fff; color:#13235b; font-family:'Fredoka'; font-weight:700; font-size:9pt; letter-spacing:.15mm; padding:1.1mm 4mm 1.2mm; border-radius:999px; }
.qr .trilha { position:absolute; left:5mm; top:53mm; width:200mm; display:flex; flex-direction:column; gap:3mm; }
.qr .row { display:flex; align-items:center; height:31mm; }
.qr .strip { flex:1; height:31mm; display:flex; background:#fff8ea; border-radius:9mm; overflow:hidden; }
.qr .row1 .strip { margin-left:-5mm; padding-left:5mm; }
.qr .row5 .strip { margin-right:-5mm; }
.qr .c { flex:1; min-width:0; height:31mm; position:relative; display:flex; flex-direction:column; align-items:center; justify-content:center; text-align:center; padding:1mm .8mm .6mm; border-left:.3mm solid rgba(19,35,91,.12); color:#1f2a5a; }
.qr .c:first-child { border-left:none; }
.qr .c .n { position:absolute; top:.9mm; left:1.7mm; font-family:'Fredoka'; font-weight:700; font-size:8.6pt; line-height:1; color:#1f2a5a; }
.qr .row:not(.row1) .strip .c:first-child .n, .qr .row5 .c:first-child .n { left:4.6mm; }
.qr .c .ic { line-height:0; }
.qr .c .t { font-family:'Fredoka'; font-weight:700; font-size:6.5pt; line-height:1.1; margin-top:.5mm; }
.qr .c .t small { display:block; font-weight:500; font-size:5.8pt; line-height:1.08; margin-top:.25mm; }
.qr .c.comum { background:#fdf6df; }
.qr .c.desafio { background:#ecdcfb; }
.qr .c.desafio .q { font-family:'Fredoka'; font-weight:700; font-size:22pt; line-height:.9; color:#5f3dc4; }
.qr .c.chuva { background:#fbd6de; }
.qr .c.calor { background:#fde4b8; }
.qr .c.adapta { background:#d8f2c6; }
.qr .c.analogo { background:#cff0e6; }
.qr .s1 .c .ic svg { width:7.4mm; height:7.4mm; }
.qr .s1 .c .t { font-size:6.1pt; }
.qr .s1 .c .t small { font-size:5.1pt; }
.qr .s1 .c.desafio .q { font-size:17pt; }
.qr .inicio { flex:none; width:34mm; height:34mm; border-radius:50%; position:relative; z-index:2; background:radial-gradient(circle at 35% 28%, #a7e86a, #3fae55 62%, #1f7a40); border:.8mm solid #fff; display:flex; flex-direction:column; align-items:center; justify-content:center; box-shadow:0 .8mm 2mm rgba(0,0,0,.35); }
.qr .inicio .ttl { font-family:'Fredoka'; font-weight:700; font-size:11.5pt; line-height:1; color:#fff; text-shadow:0 .4mm 0 rgba(0,40,15,.45); }
.qr .inicio .sub { font-family:'Fredoka'; font-weight:500; font-size:5.6pt; color:#eaffea; margin-top:.8mm; }
.qr .inicio .gota { line-height:0; margin-top:1mm; opacity:.95; }
.qr .meta { flex:none; margin-left:-5mm; width:34mm; height:34mm; position:relative; z-index:3; }
.qr .meta .burn { position:absolute; left:-3mm; top:-3mm; width:40mm; height:40mm; z-index:1; }
.qr .mcirc { position:absolute; left:0; top:0; width:34mm; height:34mm; border-radius:50%; background:radial-gradient(circle at 38% 30%, #fff3bf, #ffd43b 58%, #f59f00); display:flex; flex-direction:column; align-items:center; justify-content:center; box-shadow:0 .8mm 2mm rgba(0,0,0,.35); z-index:2; }
.qr .mcirc .mt, .qr .mcirc .mt2 { font-family:'Fredoka'; font-weight:700; line-height:.96; color:#fff; text-shadow:0 0 .5mm #a34a00, .35mm .35mm 0 #a34a00, -.35mm .35mm 0 #a34a00, .35mm -.35mm 0 #a34a00, -.35mm -.35mm 0 #a34a00, 0 .5mm 0 #a34a00; }
.qr .mcirc .mt { font-size:10.5pt; }
.qr .mcirc .mt2 { font-size:11pt; }
.qr .mcirc .ms { font-family:'Fredoka'; font-weight:700; font-size:5.4pt; color:#6b3a00; margin-top:.8mm; }
.qr .paineis { position:absolute; left:5mm; top:224mm; width:200mm; display:flex; gap:3mm; }
.qr .painel { flex:1; height:64mm; background:#1c3d80; border:.5mm solid #7fb2ff; border-radius:4mm; padding:2.4mm 3mm 2mm; position:relative; overflow:hidden; }
.qr .ph { width:fit-content; margin:0 auto 1.8mm; background:#2f7bd6; color:#fff; font-family:'Fredoka'; font-weight:700; font-size:9.2pt; letter-spacing:.2mm; padding:.7mm 5mm .9mm; border-radius:999px; }
.qr .como-wrap { display:flex; gap:2mm; align-items:flex-start; }
.qr .passos { flex:1; list-style:none; margin:0; padding:0; }
.qr .passos li { display:flex; align-items:flex-start; gap:2mm; font-family:'Nunito'; font-weight:800; font-size:8.4pt; line-height:1.18; margin-bottom:1.9mm; color:#fff; }
.qr .pn { flex:none; width:5.2mm; height:5.2mm; border-radius:50%; color:#fff; font-family:'Fredoka'; font-weight:700; font-size:8pt; display:flex; align-items:center; justify-content:center; margin-top:-.2mm; }
.qr .dado { flex:none; width:20mm; display:flex; flex-direction:column; align-items:center; gap:1mm; padding-top:1mm; }
.qr .dado span { font-family:'Fredoka'; font-weight:700; font-size:5.4pt; color:#cfe0ff; text-align:center; line-height:1.1; }
.qr .pnota { position:absolute; left:3mm; right:3mm; bottom:2mm; text-align:center; font-size:6.4pt; font-weight:700; color:#ffe066; }
.qr .leg { display:grid; grid-template-columns:1fr 1fr; column-gap:3mm; row-gap:2mm; }
.qr .rapidas { margin-top:1.8mm; border-top:.3mm solid rgba(255,255,255,.35); padding-top:1.2mm; }
.qr .rapidas .rh { font-family:'Fredoka'; font-weight:700; font-size:6.6pt; color:#ffe066; line-height:1.1; margin-bottom:.7mm; }
.qr .rapidas .rh small { font-family:'Nunito'; font-weight:700; font-size:5.2pt; color:#cfe0ff; }
.qr .rapidas ol { margin:0; padding-left:3.4mm; font-family:'Nunito'; font-size:5.7pt; line-height:1.2; color:#fff; font-weight:700; }
.qr .rapidas li { margin-bottom:.5mm; }
.qr .rapidas b { color:#ffe066; font-weight:800; }
.qr .li { display:flex; gap:1.8mm; align-items:flex-start; }
.qr .lic { flex:none; width:6mm; height:6mm; display:flex; align-items:center; justify-content:center; line-height:0; }
.qr .lq { font-family:'Fredoka'; font-weight:700; font-size:15pt; line-height:.8; }
.qr .lt { font-family:'Nunito'; font-size:6pt; line-height:1.16; color:#cfe0ff; font-weight:600; }
.qr .lt b { display:block; font-family:'Fredoka'; font-weight:700; font-size:7pt; color:#fff; line-height:1.1; margin-bottom:.3mm; }
.qr .foot { position:absolute; left:5mm; right:5mm; bottom:3.5mm; display:flex; justify-content:space-between; font-size:5.7pt; color:rgba(255,255,255,.78); font-weight:600; }
.qr.pb .rapidas { border-top-color:#111827; }
.qr.pb .rapidas .rh { color:#111827; }
.qr.pb .rapidas .rh small { color:#374151; }
.qr.pb .rapidas ol { color:#111827; }
.qr.pb .rapidas b { color:#111827; }
/* versao preto e branco (economia de tinta): fundo branco, contornos escuros, cinzas claros */
.qr.pb { background:#fff; color:#111827; }
.qr.pb .masc { filter:grayscale(1) contrast(1.08); }
.qr.pb .t1 { color:#111827; text-shadow:none; }
.qr.pb .t2 { color:#111827; text-shadow:none; }
.qr.pb .pill { background:#fff; color:#111827; border:.4mm solid #111827; }
.qr.pb .strip { background:#fff; border:.45mm solid #111827; }
.qr.pb .c { border-left:.3mm solid #9ca3af; color:#111827; }
.qr.pb .c .n { color:#111827; }
.qr.pb .c.comum { background:#fff; }
.qr.pb .c.desafio { background:#e9e9e9; }
.qr.pb .c.chuva { background:#d4d4d4; }
.qr.pb .c.calor { background:#f1f1f1; }
.qr.pb .c.adapta { background:#fff; }
.qr.pb .c.analogo { background:#e0e0e0; }
.qr.pb .c.desafio .q { color:#111827; }
.qr.pb .inicio { background:#fff; border:.8mm solid #111827; box-shadow:none; }
.qr.pb .inicio .ttl { color:#111827; text-shadow:none; }
.qr.pb .inicio .sub { color:#374151; }
.qr.pb .mcirc { background:#fff; border:.8mm solid #111827; box-shadow:none; }
.qr.pb .mcirc .mt, .qr.pb .mcirc .mt2 { color:#111827; text-shadow:none; }
.qr.pb .mcirc .ms { color:#374151; }
.qr.pb .painel { background:#fff; border:.5mm solid #111827; }
.qr.pb .ph { background:#111827; color:#fff; }
.qr.pb .passos li { color:#111827; }
.qr.pb .pn { background:#111827 !important; }
.qr.pb .dado span { color:#374151; }
.qr.pb .pnota { color:#111827; }
.qr.pb .lt { color:#374151; }
.qr.pb .lt b { color:#111827; }
.qr.pb .foot { color:#374151; }
`;

function quadroDocumento(res, fontes, pb = false) {
  return [
    `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"/><title>Geo Clima em Jogo — Tabuleiro${pb ? ' (preto e branco)' : ''} (${esc(res.municipio.nome)}, ${esc(res.municipio.uf)})</title>`,
    `<style>${fontes}${QCSS}</style>`,
    `</head><body>`,
    cartazTabuleiro(res, pb),
    `</body></html>`,
  ].join('');
}

// -------------------------------------------------------------------------
// CSS
const CSS = `
*, *::before, *::after { box-sizing:border-box; }
html, body { margin:0; padding:0; }
body { font-family:'Nunito', sans-serif; color:#1f2937; -webkit-print-color-adjust:exact; print-color-adjust:exact; }
@page { size:210mm 297mm; margin:0; }
.page { width:210mm; height:297mm; padding:10mm; position:relative; overflow:hidden; break-after:page; background:#fff; display:block; }
.page:last-child { break-after:auto; }
.pb .page { background:#fff; }
.page .sheet-head { height:6mm; display:flex; justify-content:space-between; align-items:center; font-family:'Nunito'; font-size:6.2pt; color:#475569; border-bottom:0.25mm solid #cbd5e1; margin-bottom:2.5mm; }
.page .sheet-head .title { font-weight:700; color:#1f2937; font-family:'Fredoka'; font-size:7.6pt; }
.page .sheet-head .sub { color:#6b7280; }
.pb .sheet-head, .pb .sheet-head { background:#111827; color:#fff; border-bottom-color:#5b6470 !important; }
.page h2.s { font-family:'Fredoka'; font-size:13pt; font-weight:700; color:#0f9d76; margin:0 0 2mm; }
.page h3.s { font-family:'Fredoka'; font-size:8.5pt; font-weight:700; color:#1f2937; margin:2mm 0 1mm; }
.page .caixa { background:#fef3c7; border:0.3mm solid #e0a800; border-radius:1.6mm; padding:1.4mm 2mm; font-size:6.3pt; margin:1mm 0; color:#1f2937; }
.pb .caixa { background:#111827 !important; color:#fff !important; border-color:#5b6470 !important; }
.pb h2.s, .pb h3.s { color:#fff; }
.page .nota { font-size:6pt; color:#6b7280; margin:2mm 0; }

.grade-cards { display:grid; grid-template-columns:61mm 61mm 61mm; grid-auto-rows:85mm; gap:2mm; }
.grade-cards > .slot { display:block; position:relative; height:85mm; }
.card { width:100%; height:85mm; display:flex; flex-direction:column; border:0.35mm solid #1f2937; border-radius:2mm; overflow:hidden; position:relative; background:#fff; }
.card .card-head { display:flex; align-items:center; gap:1.5mm; padding:1.6mm 1.8mm; background:var(--cc,#0f9d76); color:var(--ct,#fff); font-family:'Fredoka'; font-weight:700; font-size:7.2pt; }
.card .card-head .ic { width:4mm; height:4mm; }
.card .card-head .ic svg { width:4mm; height:4mm; min-height:2.2mm; overflow:hidden; }
.card .card-head .lbl { flex:1; }
.card .card-head .id { font-size:5.8pt; opacity:0.85; }
.card .card-body { padding:2mm 2mm 1mm; flex:1; min-height:0; display:flex; flex-direction:column; gap:1.2mm; }
.card .nivel { font-family:'Nunito'; font-size:6pt; font-weight:800; text-transform:uppercase; letter-spacing:.03em; color:#475569; }
.pb .card .nivel { color:#374151; }
.card .enunciado { font-family:'Fredoka'; font-size:9.2pt; font-weight:700; line-height:1.2; margin:0; }
.card .titulo { font-family:'Fredoka'; font-size:9.6pt; font-weight:700; line-height:1.2; margin:0; color:#1f2937; }
.card .texto { font-family:'Nunito'; font-size:7.8pt; line-height:1.34; margin:0; color:#1f2937; }
.card .resp { font-family:'Nunito'; font-size:7.4pt; line-height:1.3; margin:0; color:#1f2937; }
.pb .card .enunciado { color:#111827; }
.card .opcoes { list-style:none; margin:0; padding:0; display:flex; flex-direction:column; gap:1.2mm; font-family:'Nunito'; font-size:8pt; line-height:1.24; }
.card .opcoes li { display:flex; gap:1mm; align-items:baseline; }
.card .opcoes li .ini { font-weight:800; color:var(--ct,#fff); min-width:6.2mm; }
.pb .card .opcoes li .ini { color:#fff; }
.card .opcoes li .txt { color:#1f2937; }
.pb .card .opcoes li .txt { color:#111827; }
.card .card-foot { display:flex; justify-content:space-between; padding:0.9mm 1.8mm; border-top:0.2mm solid #cbd5e1; font-size:5.4pt; color:#6b7280; font-family:'Nunito'; }
.pb .card .card-foot span { color:#111827; }
.pb .card { border-color:#111827; background:#fff; box-shadow:0 0 0 0.1mm #5b6470; }
.pb .card .card-head { background:#111827; color:#fff; }
.pb .card .id { color:#fff; }
.pb .card .lbl { color:#fff; }
.pb .card .opcoes li .ini { color:#111827; }
.card .card-head .ic svg { width:4mm; height:4mm; }
.card.verso .card-head { flex-direction:column; align-items:flex-start; }
.card.verso .card-head .ic svg { width:5mm; height:5mm; }
.card.verso .resp { font-size:8.6pt; background:#f3f4f6; border-left:1.4mm solid var(--cc,#0f9d76); padding:1.6mm 2mm; margin:0 0 1.5mm; color:#1f2937; }
.pb .card.verso .resp { background:#e5e7eb; border-left-color:#111827; color:#111827 !important; }
.card.verso .cor { font-family:'Nunito'; font-size:7.8pt; line-height:1.34; margin:0; color:#1f2937; }
.pb .card.verso .cor { color:#111827; }
.card.slot { position:relative; }
.card.slot::before,.card.slot::after{ content:""; position:absolute; width:2mm;height:2mm; border:0.2mm solid #1f2937; }
.card.slot::before{ top:-1.5mm;left:-1.5mm; border-right:none;border-bottom:none; }
.card.slot::after{ bottom:-1.5mm;right:-1.5mm; border-left:none;border-top:none; }
.pb .card.slot::before,.pb .card.slot::after{ border-color:#111827; }

.page .rules-grid { display:grid; grid-template-columns:1fr 1fr; gap:2mm; }
.page .rules-col { background:#fff; padding:1mm 2mm; }
.page .rules-col ul { padding-left:2.8mm; margin:1mm 0; font-size:6pt; }
.page .rules-col li { margin-bottom:0.8mm; }
.page .rules-col p { font-size:6pt; margin:0.8mm 0; }
.page .mini { display:flex; align-items:flex-start; gap:2mm; margin-bottom:1.5mm; font-size:6pt; }
.page .mini svg { width:4mm; height:4mm; fill:none; stroke:#0f9d76; stroke-width:1.5; margin-right:0.2mm; }
.page .mini b { color:#0f172a; }
.page-regras .rules-col ul, .page-regras .rules-col p { font-size:7.1pt; line-height:1.35; }
.page-regras .rules-col li { margin-bottom:1mm; }
.page-regras .mini { font-size:7pt; }
.page-regras .rules-col h2.s { font-size:12pt; }
.page .cover { display:flex; flex-direction:column; align-items:center; justify-content:center; height:100%; text-align:center; }
.page .rules-col .mini svg { margin-right:0.2mm; }

.page .cover .brand { font-family:'Fredoka'; font-size:10pt; font-weight:700; color:#0f9d76; letter-spacing:0.3mm; margin-bottom:10mm; }
.page .cover .masc { width:70mm; margin:0 auto 8mm; }
.page .cover .title { font-family:'Fredoka'; font-size:22pt; font-weight:700; color:#0f172a; margin-bottom:3mm; }
.page .cover .sub { font-family:'Nunito'; font-size:9.5pt; color:#475569; margin-bottom:6mm; }
.page .cover .stamp { font-family:'Nunito'; font-size:7.5pt; color:#0f7fb5; border:0.3mm solid #0f7fb5; border-radius:2mm; padding:1.4mm 3mm; display:inline-block; }
.page .cover .how { display:inline-flex; gap:6mm; font-family:'Nunito'; font-size:7pt; color:#64748b; margin-top:3mm; }
.page .cover .how span { line-height:0.9; display:inline-flex; flex-direction:column; align-items:center; text-align:center; }
.page .cover .how svg { width:6mm; height:6mm; margin-bottom:1.5mm; }

.page .gabarito .g-cell { border:0.25mm solid #cbd5e1; border-radius:1.5mm; padding:1.6mm 2mm; font-size:6pt; background:#fff; }
.page .gabarito .g-cell .a { font-weight:700; color:#0f9d76; display:inline-block; width:11mm; }
.page .gabarito .g-cell .b { color:#475569; display:inline-block; width:22mm; }
.page .gabarito .g-cell .c { color:#e0620d; }
.page .gabarito .g-cell .d { color:#c0392b; font-weight:700; }
.page .gabarito .g-cell .e { display:block; margin-top:0.8mm; color:#1f2937; }
.pb .page.gabarito .g-cell { border-color:#5b6470; background:#fff; }
.pb .page.gabarito .g-cell .a { color:#fff; }
.pb .page.gabarito .g-cell .b { color:#9ca3af; }
.pb .page.gabarito .g-cell .c { color:#fff; }
.pb .page.gabarito .g-cell .d { color:#fff; }
.pb .page.gabarito .g-cell .e { color:#fff; }
.page .nivel.estrelas::before { content:"★ ♪ ♪ ♪ ♪"; font-family:'Nunito'; }

.page .slot { display:flex; flex-direction:column; align-items:center; justify-content:center; }
.page .slot svg._pec { width:30mm; height:30mm; }
.page .slot svg._cone { width:26mm; height:26mm; }
.page .slot svg._dado { width:132mm; height:102mm; }
.page .slot svg._dado-branco { width:132mm; height:102mm; }
.page .slot svg._roleta { width:128mm; height:128mm; }
.page .slot svg._seta { width:13mm; height:60mm; }
.page .slot._slot .get { width:26mm;height:26mm;border:0.35mm dashed #1f2937;border-radius:50%;display:flex;align-items:center;justify-content:center;background:#eef2f7; }
.pb .page .slot._slot .get { background:#fff; }
.pb .page .slot._slot .get svg { color:#111827; }

/* fichas de gotas */
.page .fichas { display:grid;grid-template-columns:repeat(6,28mm);grid-template-rows:repeat(4,28mm);gap:3mm;padding-top:3mm; }
.page .ficha { width:26mm;height:26mm;border:0.35mm dashed #1f2937;border-radius:50%;display:flex;align-items:center;justify-content:center;background:#eef2f7; }
.pb .page .ficha { background:#fff; }
.pb .page .ficha svg { color:#111827; }

.page .peao-card { width:100%; text-align:center; }
.page .peao-card svg._pec { width:46mm; height:56mm; }
.page .dado-info ul { margin:0.6mm 0 0 4mm; padding:0; }
.page .dado-info li { margin-bottom:0.4mm; }

/* tabuleiro */
.page .board { display:grid; grid-template-columns:repeat(8,1fr); grid-template-rows:repeat(5,1fr); gap:1.2mm; height:250mm; }
.page .casa { border:0.35mm solid #1f2937; border-radius:1.8mm; padding:1mm; display:flex; flex-direction:column; align-items:center; justify-content:center; text-align:center; font-family:'Fredoka'; position:relative; overflow:hidden; }
.page .casa .num { position:absolute; top:0.8mm; left:1.2mm; font-size:7.5pt; font-weight:700; }
.page .casa .ico { line-height:0; margin-bottom:1mm; }
.page .casa .lbl { font-size:5.4pt; line-height:1.1; font-weight:700; }
.page .board-legend { margin-top:2mm; font-size:5.8pt; color:#475569; line-height:1.25; }
.pb .page .board-legend { color:#111827; }

/* glossário */
.page .gloss-grid { display:grid; grid-template-columns:1fr 1fr; gap:2.5mm; padding-top:2mm; }
.page .gloss { border:0.3mm solid #cbd5e1; border-radius:2mm; padding:2.5mm 3mm; background:#fff; }
.page .gloss .termo { font-family:'Fredoka'; font-size:8pt; font-weight:700; color:#0f9d76; margin-bottom:1mm; }
.page .gloss .texto { font-size:6.6pt; line-height:1.3; color:#1f2937; }
.pb .page .gloss { border-color:#5b6470; }
.pb .page .gloss .termo { color:#111827; }
`;

// -------------------------------------------------------------------------
// mascote (função já usada no topo da capa SVG)
function mascote(w='48mm') {
  return `<svg viewBox="0 0 140 160" width="${w}" height="auto" aria-hidden="true">
    <ellipse cx="70" cy="150" rx="40" ry="6" fill="#0f9d76" opacity=".15"/>
    <path d="M70 8C92 40 116 70 116 98a46 46 0 0 1-92 0C24 70 48 40 70 8Z" fill="#38bdf8" stroke="#0e7490" stroke-width="4" stroke-linejoin="round"/>
    <path d="M70 22C64 36 52 54 48 66" fill="none" stroke="#fff" stroke-width="6" stroke-linecap="round" opacity=".7"/>
    <circle cx="53" cy="92" r="12" fill="#fff" stroke="#0e7490" stroke-width="3"/>
    <circle cx="88" cy="92" r="12" fill="#fff" stroke="#0e7490" stroke-width="3"/>
    <circle cx="56" cy="94" r="5.5" fill="#0f172a"/>
    <circle cx="91" cy="94" r="5.5" fill="#0f172a"/>
    <circle cx="57.5" cy="92" r="1.8" fill="#fff"/>
    <circle cx="92.5" cy="92" r="1.8" fill="#fff"/>
    <path d="M60 112c6 7 14 7 20 0" fill="none" stroke="#0e7490" stroke-width="4" stroke-linecap="round"/>
    <circle cx="40" cy="108" r="6" fill="#fb7185" opacity=".55"/>
    <circle cx="100" cy="108" r="6" fill="#fb7185" opacity=".55"/>
    <circle cx="70" cy="126" r="10" fill="#fff" stroke="#0f9d76" stroke-width="3"/>
    <path d="M70 119l3 5-3 1.5-3-1.5Z" fill="#e0620d"/>
    <path d="M70 124.5 68 132h4Z" fill="#0f7fb5"/>
    <path d="M30 118c-8 2-12 8-12 14M110 118c8 2 12 8 12 14" fill="none" stroke="#0e7490" stroke-width="4" stroke-linecap="round"/>
    <path d="M22 146h10M112 146h10" stroke="#0e7490" stroke-width="4" stroke-linecap="round"/>
  </svg>`;
}

// -------------------------------------------------------------------------
// tabuleiro (40 casas em zigue-zague)
function tabuleiroPagina(colorido) {
  const espCycle = ['cidadeAnáloga', 'alerta', 'ajude', 'atalho', 'ondaCalor'];
  const iEsp = { cidadeAnáloga: 'compass', alerta: 'delta', ajude: 'wave', atalho: 'leaf', ondaCalor: 'thermometer' };
  const cells = [];
  for (let n = 1; n <= 40; n++) {
    let fill, label, ic = 'compass', fg = '#ffffff';
    if (n === 1) { fill = '#0f172a'; label = 'Hoje (1985–2014)'; ic = 'compass'; }
    else if (n === 40) { fill = '#0f172a'; label = 'Futuro'; ic = 'thermometer'; }
    else if (n % 4 === 0) {
      const k = espCycle[((n / 4) - 1) % espCycle.length];
      const sp = E.especiais[k];
      fill = colorido ? sp.cor : '#374151';
      label = sp.nome;
      ic = iEsp[k] ?? 'compass';
    } else {
      const k = ((n - 2) % 6) + 1;
      const c = E.categorias[String(k)];
      fill = colorido ? c.cor : '#6b7280';
      fg = colorido ? (c.tinta ?? '#ffffff') : '#ffffff';
      label = c.curto ?? c.nome;
      ic = ICONES[String(k)];
    }
    const idx = n - 1, row = Math.floor(idx / 8), col = (row % 2 === 0) ? (idx % 8) : (7 - (idx % 8));
    cells.push(`<div class="casa" style="grid-row:${row + 1};grid-column:${col + 1};background:${fill};color:${fg}"><span class="num">${n}</span><span class="ico">${icone(ic, fg, 7)}</span><span class="lbl">${esc(label)}</span></div>`);
  }
  return `
    <div class="page">
      <div class="sheet-head"><span class="title">Tabuleiro — Geo Clima em Jogo</span><span class="sub">Hoje → Futuro · 40 casas · zigue-zague · siga a ordem numérica · ${colorido ? '🟢 cor' : '⚫ preto e branco'}</span></div>
      <div class="board">${cells.join('')}</div>
      <div class="board-legend">Casa colorida: tire a carta da categoria (cor e ícone). Casa escura: carta especial (cidade análoga, alerta, ajude um colega, atalho de adaptação ou onda de calor). Casa 1: início. Casa 40: futuro.</div>
    </div>`;
}

// -------------------------------------------------------------------------
// cartas especiais e glossario
function paginasEspeciais(colorido) {
  let out = '';
  for (const [k, espec] of Object.entries(E.especiais)) {
    const cards = espec.itens.map((item, i) => especialHtml(k, item, i));
    const chunks = [];
    for (let i = 0; i < cards.length; i += ROWS * COLS) chunks.push(cards.slice(i, i + ROWS * COLS));
    chunks.forEach((ch, idx) => {
      out += paginaCartas('especial',
        `Cartas especiais — ${espec.nome}${chunks.length > 1 ? ` (${idx + 1}/${chunks.length})` : ''}`,
        `${espec.itens.length} cartas · recorte · ${colorido ? '🟢' : '⚫'}`,
        ch, '');
    });
  }
  return out;
}

function glossarioPagina(colorido) {
  const itens = (E.glossario ?? []).map(g => `
    <div class="gloss">
      <div class="termo">${esc(g.termo)}</div>
      <div class="texto">${esc(g.texto)}</div>
    </div>`).join('');
  return `
    <div class="page">
      <div class="sheet-head"><span class="title">Glossário</span><span class="sub">palavras do jogo · leia em voz alta na rodada · ${colorido ? '🟢' : '⚫'}</span></div>
      <div class="gloss-grid">${itens}</div>
    </div>`;
}

// -------------------------------------------------------------------------
// montagem de páginas
function paginasBase(colorido, res, munPerguntas) {
  return [
    capa(colorido, res),
    regras(colorido),
    tabuleiroPagina(colorido),
    fichasGota(colorido),
    peoes(colorido),
    dadoGerado(colorido),
    dadoBrancoPagina(colorido),
    roletaPagina(colorido),
    miniDesafio(colorido),
    glossarioPagina(colorido),
    paginasDePerguntas(colorido),
    paginasEspeciais(colorido),
    paginaSeuMunicipio(res, colorido, munPerguntas),
    gabaritoPaginas(colorido, munPerguntas),
    manualDoProfessor(colorido),
    fontesECreditos(colorido),
  ];
}

function escapeHtml(s) {
  return String(s ?? '').replace(/[&<>"]/g, c => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;' }[c] ?? c));
}
const esc = escapeHtml;

function documentoTodo(colorido, res, fontes, munPerguntas) {
  const corBody = colorido ? '' : 'pb';
  const html = [
    `<!doctype html><html lang="pt-BR" class="${corBody}"><head><meta charset="utf-8"/><title>Geo Clima em Jogo — ${res.municipio.nome}, ${res.municipio.uf}</title>`,
    `<style>${fontes}${CSS}</style>`,
    `</head><body>`,
    paginasBase(colorido, res, munPerguntas).join(''),
    `</body></html>`,
  ].join('');
  return html;
}

// -------------------------------------------------------------------------
// fontes embutidas (base64, OFL)
const FONT_CACHE = { data: null };
async function fontFaces() {
  if (FONT_CACHE.data) return FONT_CACHE.data;
  const b64 = async (f) => (await fs.readFile(path.join(ROOT, 'jogo/fontes', f))).toString('base64');
  const fred = await b64('Fredoka-700.woff2');
  const nun = await b64('Nunito-400.woff2');
  FONT_CACHE.data =
    `@font-face{font-family:'Fredoka';font-weight:100 900;font-style:normal;src:url(data:font/woff2;base64,${fred}) format('woff2');}\n` +
    `@font-face{font-family:'Nunito';font-weight:100 900;font-style:normal;src:url(data:font/woff2;base64,${nun}) format('woff2');}\n`;
  return FONT_CACHE.data;
}

// -------------------------------------------------------------------------
// geração de PDF via Chrome headless (CDP)
async function gerarPdf(htmlPath, outputPath) {
  const chromePath = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
  const userDir = path.join(os.tmpdir(), 'geoclima-pdf-' + Math.random().toString(36).slice(2, 10));
  await fs.mkdir(userDir, { recursive: true });
  const port = 9300 + Math.floor(Math.random() * 500);
  const chrome = spawn(chromePath, [
    '--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
    '--remote-allow-origins=*',
    `--remote-debugging-port=${port}`, `--user-data-dir=${userDir}`,
    '--window-size=1200,900', 'about:blank',
  ], { stdio: 'ignore' });
  let ws;
  try {
    let alvo = null;
    for (let i = 0; i < 40 && !alvo?.webSocketDebuggerUrl; i++) {
      await new Promise(r => setTimeout(r, 500));
      const lista = await fetch(`http://127.0.0.1:${port}/json/list`).then(r => r.json()).catch(() => null);
      alvo = Array.isArray(lista) ? lista.find(t => t.type === 'page' && t.webSocketDebuggerUrl) : null;
    }
    if (!alvo?.webSocketDebuggerUrl) throw new Error('Chrome debug not available');
    ws = new WebSocket(alvo.webSocketDebuggerUrl);
    await new Promise((res2, rej) => { ws.onopen = res2; ws.onerror = rej; });
    await wsSend(ws, { id: 1, method: 'Page.enable' });
    await wsSend(ws, { id: 2, method: 'Runtime.enable' });
    await wsSend(ws, { id: 3, method: 'Page.navigate', params: { url: pathToFileURL(htmlPath).href } });
    let pronto = false;
    for (let i = 0; i < 80 && !pronto; i++) {
      await new Promise(r => setTimeout(r, 250));
      const r = await wsSend(ws, { id: 10 + i, method: 'Runtime.evaluate', params: { expression: 'document.readyState', returnByValue: true } });
      pronto = r?.result?.value === 'complete';
    }
    if (!pronto) throw new Error('timeout page.load');
    await wsSend(ws, { id: 4, method: 'Runtime.evaluate', params: { expression: 'document.fonts.ready', awaitPromise: true, returnByValue: true } });
    await new Promise(r => setTimeout(r, 300));
    const pdfBlob = await wsSend(ws, {
      id: 5, method: 'Page.printToPDF', params: {
        printBackground: true, preferCSSPageSize: false,
        paperWidth: 8.27, paperHeight: 11.69,
        marginTop: 0, marginBottom: 0, marginLeft: 0, marginRight: 0,
      },
    }, 180000);
    if (!pdfBlob?.data) throw new Error('Chrome não retornou o PDF');
    await fs.writeFile(outputPath, Buffer.from(pdfBlob.data, 'base64'));
  } finally {
    if (ws) { try { ws.close(); } catch {} }
    try { chrome.kill('SIGKILL'); } catch {}
    await new Promise(r => setTimeout(r, 1200));
    try { await fs.rm(userDir, { recursive: true, force: true }); } catch {}
  }
}

async function wsSend(ws, msg, timeoutMs = 30000) {
  return new Promise((resolve) => {
    const t = setTimeout(() => { ws.onmessage = null; resolve(null); }, timeoutMs);
    ws.onmessage = (ev) => {
      try {
        const m = JSON.parse(ev.data);
        if (m.id === msg.id && !m.error) { clearTimeout(t); ws.onmessage = null; resolve(m.result ?? m); }
        else if (m.error) { clearTimeout(t); ws.onmessage = null; resolve(null); }
      } catch {}
    };
    ws.send(JSON.stringify(msg));
  });
}

// -------------------------------------------------------------------------
// main
async function gerarTudo() {
  const res = await loadResponse(MUNIC, QUAD);
  if (!res || res.status !== 'ok') throw new Error('API local: ' + (res?.status ?? 'sem resposta') + ' ' + (res?.mensagem ?? ''));
  const fontes = await fontFaces();
  const munPerguntas = criarPerguntasMun(res);
  await fs.mkdir(OUTDIR, { recursive: true });
  const corHtml = documentoTodo(true, res, fontes, munPerguntas);
  const pbHtml  = documentoTodo(false, res, fontes, munPerguntas);
  const qHtml   = quadroDocumento(res, fontes, false);
  const qPbHtml = quadroDocumento(res, fontes, true);
  const corPdf  = path.join(OUTDIR, 'geo-clima-em-jogo-A4-colorido.pdf');
  const pbPdf   = path.join(OUTDIR, 'geo-clima-em-jogo-A4-preto-branco.pdf');
  const qPdf    = path.join(OUTDIR, 'geo-clima-em-jogo-tabuleiro-A4.pdf');
  const qPbPdf  = path.join(OUTDIR, 'geo-clima-em-jogo-tabuleiro-A4-preto-branco.pdf');
  const tmpCor  = path.join(os.tmpdir(), 'geoclima-cor.html');
  const tmpPb   = path.join(os.tmpdir(), 'geoclima-pb.html');
  const tmpQ    = path.join(os.tmpdir(), 'geoclima-tabuleiro.html');
  const tmpQpb  = path.join(os.tmpdir(), 'geoclima-tabuleiro-pb.html');
  await fs.writeFile(tmpQ, qHtml, 'utf8');
  await fs.writeFile(tmpQpb, qPbHtml, 'utf8');
  if (!SO_TAB) {
    await fs.writeFile(tmpCor, corHtml, 'utf8');
    await fs.writeFile(tmpPb, pbHtml, 'utf8');
  }
  if (!NO_PDF) {
    await gerarPdf(tmpQ, qPdf);
    await gerarPdf(tmpQpb, qPbPdf);
    if (!SO_TAB) {
      await gerarPdf(tmpCor, corPdf);
      await gerarPdf(tmpPb, pbPdf);
    }
  }
  if (!ARGS.has('keep-html')) { try { await fs.rm(tmpCor, { force: true }); } catch {} try { await fs.rm(tmpPb, { force: true }); } catch {} try { await fs.rm(tmpQ, { force: true }); } catch {} try { await fs.rm(tmpQpb, { force: true }); } catch {} }
  const countPages = (pdfPath) => {
    if (!existsSync(pdfPath)) return 0;
    const latin = readFileSync(pdfPath).toString('latin1');
    const nums = [...latin.matchAll(/\/Count\s+(\d+)/g)].map(m => Number(m[1]));
    return nums.length ? Math.max(...nums) : 0;
  };
  console.log('tabuleiro cor: ' + qPdf + ' -> ' + countPages(qPdf) + ' pagina(s)');
  console.log('tabuleiro pb : ' + qPbPdf + ' -> ' + countPages(qPbPdf) + ' pagina(s)');
  if (!SO_TAB) {
    console.log('cor : ' + corPdf + ' -> ' + countPages(corPdf) + ' pagina(s)');
    console.log('pb  : ' + pbPdf  + ' -> ' + countPages(pbPdf)  + ' pagina(s)');
  }
  console.log('OK');
}

(async () => { try { await gerarTudo(); } catch (e) { console.error(e); process.exit(1); } })();
