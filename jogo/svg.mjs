/* Geo Clima em Jogo — arte vetorial original (SVG). Sem imagens externas. */

const S24 = (inner, attrs = '') =>
  `<svg class="ico art" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" ${attrs}>${inner}</svg>`;

export const ICONES = {
  termometro: `<path d="M10 14.5V6a2 2 0 0 1 4 0v8.5"/><circle cx="12" cy="17.6" r="3.3" fill="currentColor" stroke="none"/><path d="M12 9v6.5"/>`,
  bussola: `<circle cx="12" cy="12" r="9"/><path d="M15.9 8.1 13.4 13.4 8.1 15.9 10.6 10.6Z" fill="currentColor" stroke="none"/>`,
  delta: `<circle cx="8" cy="16.5" r="3.2"/><path d="M11.6 12.4 19 5"/><path d="M13.8 5H19v5.2"/>`,
  onda: `<path d="M3 8.5c3-3 6 3 9 0s6 3 9 0"/><path d="M3 15.5c3-3 6 3 9 0s6 3 9 0"/>`,
  predio: `<path d="M4 20V9h6v11"/><path d="M10 20V4h10v16"/><path d="M13 8h4M13 12h4M13 16h4M6.6 12h1M6.6 16h1"/>`,
  folha: `<path d="M5 19c0-9 5-14 14-15 1 9-4 15-13 15Z"/><path d="M5 19c3-5 6-8 10-10"/>`,
  gota: `<path d="M12 3c3 4 6.5 7.5 6.5 11.5a6.5 6.5 0 0 1-13 0C5.5 10.5 9 7 12 3Z"/>`,
  sol: `<circle cx="12" cy="12" r="4" fill="currentColor" stroke="none"/><path d="M12 2v2.6M12 19.4V22M2 12h2.6M19.4 12H22M4.9 4.9l1.8 1.8M17.3 17.3l1.8 1.8M19.1 4.9l-1.8 1.8M6.7 17.3l-1.8 1.8"/>`,
  nuvem: `<path d="M7 18h10.5a4 4 0 0 0 .7-7.94A6 6 0 0 0 6.3 9.2 4.4 4.4 0 0 0 7 18Z"/>`,
  chuva: `<path d="M7 15h10.5a3.6 3.6 0 0 0 .6-7.15A5.5 5.5 0 0 0 6.5 7.1 4 4 0 0 0 7 15Z"/><path d="M8 18.4l-1 2.6M12 18.4l-1 2.6M16 18.4l-1 2.6"/>`,
  raio: `<path d="M13 2 5.5 13H11l-1 9 8-12h-5.2Z" fill="currentColor" stroke="none"/>`,
  vento: `<path d="M3 8h10a2.5 2.5 0 1 0-2.5-2.5"/><path d="M3 12h15a2.5 2.5 0 1 1-2.5 2.5"/><path d="M3 16h7.5a2 2 0 1 1-2 2"/>`,
  pin: `<path d="M12 22s7-6.3 7-12a7 7 0 1 0-14 0c0 5.7 7 12 7 12Z"/><circle cx="12" cy="10" r="2.6" fill="currentColor" stroke="none"/>`,
  alerta: `<path d="M12 3 22 20H2Z"/><path d="M12 9.6V14"/><circle cx="12" cy="16.9" r=".9" fill="currentColor" stroke="none"/>`,
  coracao: `<path d="M12 20s-7.5-4.6-7.5-10.2A4.3 4.3 0 0 1 12 7.2a4.3 4.3 0 0 1 7.5 2.6C19.5 15.4 12 20 12 20Z" fill="currentColor" stroke="none"/>`,
  estrela: `<path d="M12 2.6l2.9 6 6.6.9-4.8 4.6 1.2 6.5L12 17.5 6.1 20.6l1.2-6.5L2.5 9.5l6.6-.9Z" fill="currentColor" stroke="none"/>`,
  seta: `<path d="M4 12h15"/><path d="M13 6l6 6-6 6"/>`,
  check: `<path d="M4 12.5l5 5L20 6.5"/>`,
  globo: `<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c3 3 3 15 0 18M12 3c-3 3-3 15 0 18"/>`,
  escola: `<path d="M3 21h18"/><path d="M5 21V10l7-4 7 4v11"/><path d="M10 21v-5h4v5"/><path d="M12 3v3"/>`,
  ubs: `<path d="M4 21V8h16v13"/><path d="M12 11v6M9 14h6"/>`,
  casa: `<path d="M3 11 12 4l9 7"/><path d="M5 10v10h14V10"/><path d="M10 20v-6h4v6"/>`,
  arvore: `<path d="M12 22v-7"/><path d="M12 3a6 6 0 0 1 5 9.5 5 5 0 0 1-2.5 4h-5A5 5 0 0 1 7 12.5 6 6 0 0 1 12 3Z"/>`,
  dado: `<rect x="4" y="4" width="16" height="16" rx="3"/><circle cx="8.6" cy="8.6" r="1.1" fill="currentColor" stroke="none"/><circle cx="15.4" cy="15.4" r="1.1" fill="currentColor" stroke="none"/><circle cx="12" cy="12" r="1.1" fill="currentColor" stroke="none"/>`,
  pessoas: `<circle cx="9" cy="8" r="3.2"/><path d="M3 20a6 6 0 0 1 12 0"/><circle cx="17" cy="9.5" r="2.4"/><path d="M15.5 14.6A5 5 0 0 1 21 19.5"/>`,
  escudo: `<path d="M12 3 20 6v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6Z"/>`,
  relogio: `<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3.2 2"/>`,
  tesoura: `<circle cx="6" cy="7" r="2.4"/><circle cx="6" cy="17" r="2.4"/><path d="M8 8.6 20 18M8 15.4 20 6"/>`,
  lampada: `<path d="M9 18h6M10 21h4"/><path d="M12 3a6 6 0 0 0-3.5 10.9c.6.5 1 1.2 1 2.1h5c0-.9.4-1.6 1-2.1A6 6 0 0 0 12 3Z"/>`,
};

export function icone(nome, cor = 'currentColor', tamanho = '5mm', cls = '') {
  return S24(ICONES[nome] || ICONES.estrela, `width="${tamanho}" height="${tamanho}" style="color:${cor}" class="ico ${cls}"`);
}

/* ---------- Mascote original: Gotinha, a gota exploradora ---------- */
export function mascote(w = '48mm') {
  return `<svg class="art mascote" viewBox="0 0 140 160" width="${w}" style="height:auto" aria-hidden="true">
    <ellipse cx="70" cy="150" rx="40" ry="6" fill="#0f9d76" opacity=".15"/>
    <path d="M70 8C92 40 116 70 116 98a46 46 0 0 1-92 0C24 70 48 40 70 8Z" fill="#38bdf8" stroke="#0e7490" stroke-width="4" stroke-linejoin="round"/>
    <path d="M70 22C64 36 52 54 48 66" fill="none" stroke="#ffffff" stroke-width="6" stroke-linecap="round" opacity=".7"/>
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

/* ---------- 6 personagens originais (peões) ---------- */
function olhos(cx1, cx2, cy, r = 7) {
  return `<circle cx="${cx1}" cy="${cy}" r="${r}" fill="#fff" stroke="#1f2937" stroke-width="2.5"/><circle cx="${cx2}" cy="${cy}" r="${r}" fill="#fff" stroke="#1f2937" stroke-width="2.5"/><circle cx="${cx1 + 1}" cy="${cy + 1}" r="3.2" fill="#111827"/><circle cx="${cx2 + 1}" cy="${cy + 1}" r="3.2" fill="#111827"/>`;
}
const sorriso = (cx, cy, w = 9) => `<path d="M${cx - w} ${cy}c${w * 0.45} ${w * 0.75} ${w * 1.55} ${w * 0.75} ${w * 2} 0" fill="none" stroke="#1f2937" stroke-width="3" stroke-linecap="round"/>`;

export const PERSONAGENS = [
  {
    id: 'gotinha', nome: 'Gotinha', cor: '#38bdf8', svg: `<path d="M50 6C66 30 84 52 84 70a34 34 0 0 1-68 0C16 52 34 30 50 6Z" fill="#38bdf8" stroke="#0e7490" stroke-width="3.5" stroke-linejoin="round"/>${olhos(39, 61, 66, 8)}${sorriso(50, 82, 8)}<path d="M22 84c-8 3-11 9-11 15M78 84c8 3 11 9 11 15" fill="none" stroke="#0e7490" stroke-width="3.5" stroke-linecap="round"/><circle cx="24" cy="54" r="4" fill="#fb7185" opacity=".6"/><circle cx="76" cy="54" r="4" fill="#fb7185" opacity=".6"/>`,
  },
  {
    id: 'solzinho', nome: 'Solzinho', cor: '#f2b705', svg: `<g stroke="#f2b705" stroke-width="5" stroke-linecap="round"><path d="M50 5v13M50 82v13M5 50h13M82 50h13M18 18l9 9M73 73l9 9M82 18l-9 9M27 73l-9 9"/></g><circle cx="50" cy="50" r="30" fill="#fde047" stroke="#d99a00" stroke-width="3.5"/>${olhos(39, 61, 46, 7)}${sorriso(50, 60, 8)}`,
  },
  {
    id: 'nuvem', nome: 'Nuvem', cor: '#94a3b8', svg: `<path d="M22 72h56a17 17 0 0 0 3-33.7A25 25 0 0 0 31 32 19 19 0 0 0 22 72Z" fill="#e2e8f0" stroke="#64748b" stroke-width="3.5" stroke-linejoin="round"/>${olhos(39, 61, 48, 7)}${sorriso(50, 61, 8)}<path d="M34 84l-3 12M50 84l-3 12M66 84l-3 12" stroke="#0f7fb5" stroke-width="4" stroke-linecap="round"/>`,
  },
  {
    id: 'ventinho', nome: 'Ventinho', cor: '#0f9d76', svg: `<path d="M14 40h52a12 12 0 1 0-11-17" fill="none" stroke="#0f9d76" stroke-width="6" stroke-linecap="round"/><path d="M10 58h70a12 12 0 1 1-11 17" fill="none" stroke="#0f9d76" stroke-width="6" stroke-linecap="round"/><path d="M22 76h34a10 10 0 1 1-9 14" fill="none" stroke="#0f9d76" stroke-width="6" stroke-linecap="round"/><circle cx="36" cy="46" r="3.4" fill="#fff"/><circle cx="36" cy="46" r="1.6" fill="#1f2937"/><circle cx="50" cy="46" r="3.4" fill="#fff"/><circle cx="50" cy="46" r="1.6" fill="#1f2937"/>`,
  },
  {
    id: 'tico', nome: 'Tico', cor: '#e0620d', svg: `<rect x="34" y="6" width="30" height="66" rx="15" fill="#fff" stroke="#e0620d" stroke-width="3.5"/><rect x="42" y="30" width="14" height="34" rx="7" fill="#fb923c"/><circle cx="49" cy="78" r="20" fill="#f97316" stroke="#c2410c" stroke-width="3.5"/>${olhos(42, 57, 26, 5.5)}${sorriso(49.5, 36, 6)}<path d="M42 96l-8 10M58 96l8 10" stroke="#c2410c" stroke-width="3.5" stroke-linecap="round"/>`,
  },
  {
    id: 'bia', nome: 'Bia', cor: '#7c3aed', svg: `<circle cx="50" cy="52" r="38" fill="#ede9fe" stroke="#7c3aed" stroke-width="3.5"/><circle cx="50" cy="52" r="30" fill="#fff" stroke="#7c3aed" stroke-width="2.5" stroke-dasharray="4 4"/><path d="M50 26l8 20-8 6-8-6Z" fill="#e0620d"/><path d="M50 78l-8-20 8-6 8 6Z" fill="#0f7fb5"/>${olhos(40, 61, 44, 6)}${sorriso(50, 57, 7)}<circle cx="50" cy="52" r="4" fill="#1f2937"/>`,
  },
];

/* ---------- Mapa estilizado do Brasil (fundo do tabuleiro, 420 x 297 mm) ---------- */
export function mapaEstilizado(pb) {
  const regioes = [
    { n: 'Norte', d: 'M58 44C96 14 186 10 234 28c30 12 34 42 14 62-20 20-60 30-90 40-40 10-80-2-98-30-14-24-14-42-2-56Z', fill: pb ? '#f3f3f3' : '#d7f2e6', t: '#0b6b52' },
    { n: 'Nordeste', d: 'M250 60c38-18 98-10 126 22 14 18 2 46-26 56-32 10-62-2-84-22-18-16-26-38-16-56Z', fill: pb ? '#f3f3f3' : '#fde8d3', t: '#8a3a05' },
    { n: 'Centro-Oeste', d: 'M130 136c28-16 78-12 100 10 18 20 14 50-8 64-28 14-66 10-84-12-16-20-20-46-8-62Z', fill: pb ? '#f3f3f3' : '#fef3c7', t: '#7a5b00' },
    { n: 'Sudeste', d: 'M226 158c28-10 68-2 88 22 14 18 6 44-20 54-30 10-58-2-72-24-10-18-8-42 4-52Z', fill: pb ? '#f3f3f3' : '#e0e7ff', t: '#3730a3' },
    { n: 'Sul', d: 'M212 226c22-6 44 4 48 26 4 18-10 32-28 34-20 0-34-14-34-32 0-14 4-22 14-28Z', fill: pb ? '#f3f3f3' : '#dbeafe', t: '#1e40af' },
  ];
  const stroke = pb ? '#9ca3af' : '#ffffff';
  return `<g class="mapa-brasil">
    ${regioes.map((r) => `<path d="${r.d}" fill="${r.fill}" stroke="${stroke}" stroke-width="2"/>`).join('')}
    ${regioes.map((r) => {
      const pos = { Norte: [120, 48], Nordeste: [300, 92], 'Centro-Oeste': [176, 166], Sudeste: [268, 188], Sul: [232, 262] }[r.n];
      return `<text x="${pos[0]}" y="${pos[1]}" text-anchor="middle" font-family="Fredoka" font-weight="700" font-size="7" fill="${pb ? '#374151' : r.t}" opacity=".7">${r.n}</text>`;
    }).join('')}
  </g>`;
}

/* ---------- Dado cúbico (planificação, face de 3 cm, abas de colagem) ---------- */
const DADO_ABAS = [
  // [x, y, w, h, ladoBase]  ladoBase: 'top' | 'bottom' | 'left' | 'right' (lado colado à face)
  [6.5, 30.5, 29, 5.5, 'bottom'],   // A topo
  [66.5, 30.5, 29, 5.5, 'bottom'],  // C topo
  [96.5, 30.5, 29, 5.5, 'bottom'],  // D topo
  [6.5, 66, 29, 5.5, 'top'],        // A base
  [66.5, 66, 29, 5.5, 'top'],       // C base
  [96.5, 66, 29, 5.5, 'top'],       // D base
  [126, 36.5, 5.5, 29, 'left'],     // D direita
];
const DADO_FACES = [
  { x: 6, y: 36, s: 'sol', n: 1, cor: '#f2b705', tinta: '#3b2f00' },
  { x: 36, y: 36, s: 'nuvem', n: 2, cor: '#94a3b8', tinta: '#ffffff' },
  { x: 66, y: 36, s: 'chuva', n: 3, cor: '#0f7fb5', tinta: '#ffffff' },
  { x: 96, y: 36, s: 'raio', n: 4, cor: '#7c3aed', tinta: '#ffffff' },
  { x: 36, y: 6, s: 'vento', n: 5, cor: '#0f9d76', tinta: '#ffffff' },
  { x: 36, y: 66, s: 'gota', n: 6, cor: '#38bdf8', tinta: '#ffffff' },
];

function dadoAbaLinha([x, y, w, h, lado]) {
  // contorno externo da aba (3 lados; o lado da base é dobra)
  if (lado === 'bottom') return `M${x} ${y}H${x + w}V${y + h}H${x}`;
  if (lado === 'top') return `M${x} ${y + h}H${x + w}V${y}H${x}`;
  if (lado === 'left') return `M${x} ${y}V${y + h}H${x + w}V${y}`;
  return `M${x + w} ${y}V${y + h}H${x}V${y}`;
}
function dadoBaseLinha([x, y, w, h, lado]) {
  if (lado === 'bottom') return `M${x} ${y}H${x + w}`;
  if (lado === 'top') return `M${x} ${y + h}H${x + w}`;
  if (lado === 'left') return `M${x} ${y}V${y + h}`;
  return `M${x + w} ${y}V${y + h}`;
}

export function dadoSvg({ modo = 'colorido', w = '132mm', label = true } = {}) {
  const branco = modo === 'branco';
  const pb = modo === 'pb';
  const faces = DADO_FACES.map((f) => {
    const fill = branco ? '#ffffff' : pb ? '#ffffff' : f.cor;
    const tinta = branco ? '#6b7280' : pb ? '#111111' : f.tinta;
    const cx = f.x + 15, cy = f.y + 15;
    const ico = branco
      ? `<rect x="${f.x + 8}" y="${f.y + 6}" width="14" height="14" rx="3" fill="none" stroke="#9ca3af" stroke-width="0.6" stroke-dasharray="1.6 1.4"/><text x="${cx}" y="${f.y + 26}" text-anchor="middle" font-family="Nunito" font-weight="800" font-size="3" fill="#9ca3af">desenhe</text>`
      : `<g transform="translate(${cx - 8} ${cy - 9})" color="${tinta}"><svg width="16mm" height="16mm" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${ICONES[f.s]}</svg></g>`;
    const num = branco
      ? ''
      : `<text x="${f.x + 4.2}" y="${f.y + 7}" font-family="Fredoka" font-weight="700" font-size="5" fill="${tinta}">${f.n}</text>`;
    const bg = branco || pb ? '#ffffff' : fill;
    return `<rect x="${f.x}" y="${f.y}" width="30" height="30" fill="${bg}"/>${ico}${num}`;
  }).join('');

  // faces coloridas: leve borda interna visual? não (a dobra é a linha tracejada)
  const abasFill = branco || pb ? '#ffffff' : '#f8fafc';
  const abas = DADO_ABAS.map((a) => `<rect x="${a[0]}" y="${a[1]}" width="${a[2]}" height="${a[3]}" fill="${abasFill}"/><path d="${dadoAbaLinha(a)}" fill="none" stroke="#111827" stroke-width="0.5"/>`).join('');
  const dobrasAbas = DADO_ABAS.map((a) => `<path d="${dadoBaseLinha(a)}" fill="none" stroke="#111827" stroke-width="0.45" stroke-dasharray="1.8 1.4"/>`).join('');
  // arestas externas da cruz que NÃO têm aba (corte) + arestas internas (dobra)
  const corteCruz = [
    'M6 36V66',       // A esquerda
    'M36 6H66',       // E topo? (E topo NÃO tem aba? sim tem: E? não; abas: A,C,D topos; E topo é corte)
    'M30 36H36M66 36H72', //? ajustar abaixo
  ];
  const cortes = ['M6 36V66', 'M36 6H66', 'M30 36V6', 'M72 6V36', 'M30 66V96', 'M72 66V96', 'M36 96H66'];
  const dobrasCruz = ['M36 36V66', 'M66 36V66', 'M96 36V66', 'M36 36H66', 'M36 66H66'];
  const cut = cortes.map((d) => `<path d="${d}" fill="none" stroke="#111827" stroke-width="0.5"/>`).join('');
  const fold = dobrasCruz.map((d) => `<path d="${d}" fill="none" stroke="#111827" stroke-width="0.45" stroke-dasharray="1.8 1.4"/>`).join('');
  const tintaTxt = pb ? '#111827' : '#374151';
  return `<svg class="art" viewBox="0 0 132 102" width="${w}" style="height:auto" aria-label="Molde de dado cúbico com face de 3 cm">
    <rect x="0" y="0" width="132" height="102" fill="none"/>
    ${faces}
    ${abas}
    ${cut}
    ${fold}
    ${dobrasAbas}
    ${label ? `<text x="0" y="100.4" font-family="Nunito" font-weight="700" font-size="3.1" fill="${tintaTxt}" opacity="0">.</text>` : ''}
  </svg>`;
}

export const DADO_FACES_INFO = DADO_FACES.map((f) => ({ n: f.n, s: f.s, cor: f.cor, nome: { sol: 'Sol', nuvem: 'Nuvem', chuva: 'Chuva', raio: 'Raio', vento: 'Vento', gota: 'Gota' }[f.s] }));

/* ---------- Roleta (6 setores) e seta ---------- */
export function roletaSvg(w = '128mm') {
  const c = 65, r = 60;
  const setores = DADO_FACES.map((f, i) => {
    const a0 = (-90 + i * 60) * Math.PI / 180, a1 = (-90 + (i + 1) * 60) * Math.PI / 180;
    const x0 = c + r * Math.cos(a0), y0 = c + r * Math.sin(a0), x1 = c + r * Math.cos(a1), y1 = c + r * Math.sin(a1);
    const am = (a0 + a1) / 2, ix = c + 36 * Math.cos(am), iy = c + 36 * Math.sin(am);
    const tinta = f.tinta;
    const x2 = c + 11 * Math.cos(a1 - 0.02), y2 = c + 11 * Math.sin(a1 - 0.02);
    const x3 = c + 11 * Math.cos(a0 + 0.02), y3 = c + 11 * Math.sin(a0 + 0.02);
    return `<path d="M${c} ${c}L${x0.toFixed(2)} ${y0.toFixed(2)}A${r} ${r} 0 0 1 ${x1.toFixed(2)} ${y1.toFixed(2)}Z" fill="${f.cor}" stroke="#ffffff" stroke-width="1.2"/>
      <g transform="translate(${(ix - 9).toFixed(2)} ${(iy - 9).toFixed(2)})" color="${tinta}"><svg width="18mm" height="18mm" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${ICONES[f.s]}</svg></g>
      <text x="${((ix + 24 * Math.cos(am))).toFixed(2)}" y="${((iy + 24 * Math.sin(am)) + 3).toFixed(2)}" text-anchor="middle" font-family="Fredoka" font-weight="700" font-size="7" fill="${tinta}">${f.n}</text>
      <path d="M${x3.toFixed(2)} ${y3.toFixed(2)}L${x2.toFixed(2)} ${y2.toFixed(2)}" stroke="#ffffff" stroke-width="1.2"/>`;
  }).join('');
  return `<svg class="art" viewBox="0 0 130 130" width="${w}" style="height:auto" aria-label="Roleta com seis símbolos de clima">
    ${setores}
    <circle cx="65" cy="65" r="60" fill="none" stroke="#1f2937" stroke-width="1.4"/>
    <circle cx="65" cy="65" r="6.5" fill="#ffffff" stroke="#1f2937" stroke-width="1.2"/>
    <circle cx="65" cy="65" r="1.8" fill="#1f2937"/>
  </svg>`;
}

export function setaSvg(w = '13mm') {
  return `<svg class="art" viewBox="0 0 26 120" width="${w}" style="height:auto" aria-label="Seta da roleta">
    <path d="M13 2 24 24H17V80H9V24H2Z" fill="#e0620d" stroke="#1f2937" stroke-width="1.4" stroke-linejoin="round"/>
    <circle cx="13" cy="56" r="3.6" fill="#ffffff" stroke="#1f2937" stroke-width="1.2"/>
    <text x="13" y="76" text-anchor="middle" font-family="Fredoka" font-weight="700" font-size="9" fill="#ffffff">SPIN</text>
  </svg>`;
}
