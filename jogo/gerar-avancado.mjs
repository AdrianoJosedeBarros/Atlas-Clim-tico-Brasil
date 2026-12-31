import path from 'node:path';
import fs from 'node:fs/promises';
import { URL, pathToFileURL } from 'node:url';
import { spawn } from 'node:child_process';
import os from 'node:os';
import { existsSync, readFileSync } from 'node:fs';
import { ICONES as SVG_IC, mapaEstilizado } from './svg.mjs';

const ROOT = process.cwd();
const ARGS = new Map();
{
  const av = process.argv.slice(2);
  for (let i = 0; i < av.length; i++) {
    const a = av[i];
    if (!a.startsWith('--')) continue;
    const idx = a.indexOf('=');
    if (idx >= 0) ARGS.set(a.slice(2, idx), a.slice(idx + 1));
    else if (i + 1 < av.length && !av[i + 1].startsWith('--')) ARGS.set(a.slice(2), av[++i]);
    else ARGS.set(a.slice(2), '1');
  }
}
const MUNIC  = ARGS.get('m') || '3106200';
const QUAD   = ARGS.get('h') || '10';
const OUTDIR = ARGS.get('o') || path.join(ROOT, 'pdfs');
const NO_PDF = !!ARGS.get('no-pdf');
const SO_TAB = !!ARGS.get('so-tabuleiro');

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

// ---------------------------------------------------------------------------
const PRaw = await loadJSON(path.join(ROOT, 'jogo/perguntas-avancado.json'));
const E = await loadJSON(path.join(ROOT, 'jogo/extras-avancado.json'));
const P = (PRaw.perguntas ?? []).map(q => ({ ...q, resposta: String(q.resposta ?? '').trim().toUpperCase().charAt(0) }));
const CAT = Object.keys(E.categorias).sort((a, b) => +a - +b).map(k => ({ k, c: E.categorias[k] }));

const ICONES = { '1': 'thermometer', '2': 'delta', '3': 'wave', '4': 'building', '5': 'compass', '6': 'leaf' };
const IC = {
  thermometer: `<g fill="none" stroke="currentColor" stroke-width="2.0" stroke-linecap="round" stroke-linejoin="round"><path d="M10 14.5V6a2 2 0 0 1 4 0v8.5"/><circle cx="12" cy="17.6" r="3.3" fill="currentColor" stroke="none"/></g>`,
  compass: `<g fill="none" stroke="currentColor" stroke-width="2.0" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><path d="M15.9 8.1 13.4 13.4 8.1 15.9 10.6 10.6Z" fill="currentColor" stroke="none"/></g>`,
  delta: `<g fill="none" stroke="currentColor" stroke-width="2.0" stroke-linecap="round" stroke-linejoin="round"><circle cx="8" cy="16.5" r="3.2" fill="currentColor" stroke="none"/><path d="M11.6 12.4 19 5" fill="currentColor" stroke="none"/><path d="M13.8 5H19v5.2" fill="currentColor" stroke="none"/></g>`,
  wave: `<g fill="none" stroke="currentColor" stroke-width="2.0" stroke-linecap="round" stroke-linejoin="round"><path d="M3 8.5c3-3 6 3 9 0s6 3 9 0"/><path d="M3 15.5c3-3 6 3 9 0s6 3 9 0"/></g>`,
  building: `<g fill="none" stroke="currentColor" stroke-width="2.0" stroke-linecap="round" stroke-linejoin="round"><path d="M4 20V9h6v11M10 20V4h10v16M13 8h4M13 12h4M13 16h4"/></g>`,
  leaf: `<g fill="none" stroke="currentColor" stroke-width="2.0" stroke-linecap="round" stroke-linejoin="round"><path d="M5 19c0-9 5-14 14-15 1 9-4 15-13 15Z"/><path d="M5 19c3-5 6-8 10-10"/></g>`,
  alerta: `<g fill="none" stroke="currentColor" stroke-width="2.0" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3 22 20H2Z"/><path d="M12 9.5V14"/><circle cx="12" cy="16.8" r=".9" fill="currentColor"/></g>`,
};
const NIV = { avancado: ['Avançado', '★★★'], especialista: ['Especialista', '★★★★'] };
function cor(k) { return CAT[+k - 1]?.c.cor ?? '#1e3a8a'; }
function tinta(k) { return CAT[+k - 1]?.c.tinta ?? '#ffffff'; }
function nomeCurto(k) { const c = CAT[+k - 1]?.c; return c?.curto ?? c?.nome ?? 'Categoria'; }
function icone(n, c, tam = 4) {
  const p = IC[n] ?? IC.thermometer;
  return `<svg viewBox="0 0 24 24" width="${tam}mm" height="${tam}mm" style="color:${c};overflow:hidden">${p}</svg>`;
}
function esc(s) { return String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c] ?? c)); }
const num = (n, d = 1) => Number(n).toFixed(d).replace('.', ',');

// ---------------------------------------------------------------------------
// cartas de perguntas
function cartaHtml(tipo, q) {
  const k = String(q.cat);
  const col = cor(k), tin = tinta(k);
  const [niv, est] = NIV[q.nivel] ?? [q.nivel ?? '', ''];
  if (tipo === 'frente') {
    const i = q.opcoes.map((o, ii) => `<li><span class="ini">${String.fromCharCode(65 + ii)}</span><span class="txt">${esc(o)}</span></li>`).join('');
    return `
      <div class="card" style="--cc:${col};--ct:${tin}">
        <header class="card-head"><span class="ic">${icone(ICONES[k], tin)}</span><span class="lbl">${esc(nomeCurto(k))}</span><span class="id">${q.id}</span></header>
        <div class="card-body">
          <div class="nivel">${esc(niv)} · ${est}</div>
          <p class="enunciado">${esc(q.pergunta)}</p>
          <ol class="opcoes">${i}</ol>
        </div>
        <footer class="card-foot"><span>Geo Clima em Jogo · Avançado</span><span>${esc(nomeCurto(k))}</span></footer>
      </div>`;
  }
  const idxR = Math.max(1, Math.min(4, (String(q.resposta ?? 'A').charCodeAt(0) - 64) || 1));
  return `
    <div class="card verso" style="--cc:${col};--ct:${tin}">
      <header class="card-head verso"><span class="ic"><svg viewBox="0 0 24 24" fill="#fff" stroke="none" width="4mm" height="4mm"><path d="M5 14l4 4 9-10"/></svg></span><span class="lbl">Resposta</span><span class="id">${q.id}</span></header>
      <div class="card-body">
        <p class="resp"><b>${String.fromCharCode(64 + idxR)})</b> ${esc(q.opcoes[idxR - 1] ?? '?')}</p>
        <p class="cor">${esc(q.explicacao)}</p>
        ${q.conceito ? `<p class="conceito"><b>Conceito:</b> ${esc(q.conceito)}</p>` : ''}
      </div>
      <footer class="card-foot"><span>Geo Clima em Jogo · Avançado</span><span>${esc(nomeCurto(k))}</span></footer>
    </div>`;
}
const ROWS = 3, COLS = 3;
function gradeCards(cards) {
  const slots = [];
  for (let row = 0; row < ROWS; row++) for (let col = 0; col < COLS; col++) {
    const c = cards[row * COLS + col] ?? '';
    slots.push(`<div class="slot" data-col="${col}" data-row="${row}">${c}<span class="corte tl"></span><span class="corte tr"></span><span class="corte bl"></span><span class="corte br"></span></div>`);
  }
  return `<div class="grade-cards">${slots.join('')}</div>`;
}
function paginaCartas(manchete, sub, cards, extra = '') {
  return `<div class="page"><div class="sheet-head"><span class="title">${esc(manchete)}</span><span class="sub">${esc(sub)}</span></div>${extra}${gradeCards(cards)}</div>`;
}
function espelharFrentes(frente) {
  const out = [];
  for (let row = 0; row < ROWS; row++) for (let col = 0; col < COLS; col++) {
    const c = frente[row * COLS + col] ?? null;
    if (!c) { out[row * COLS + (COLS - 1 - col)] = ''; continue; }
    out[row * COLS + (COLS - 1 - col)] = cartaHtml('verso', c);
  }
  return out;
}
function paginasDePerguntas(colorido) {
  const chunks = [];
  for (let i = 0; i < P.length; i += ROWS * COLS) chunks.push(P.slice(i, i + ROWS * COLS));
  const out = [];
  chunks.forEach((frente, idx) => {
    const verso = espelharFrentes(frente);
    out.push(paginaCartas(`Cartas avançadas — Frentes ${idx + 1}/${chunks.length}`, `6 categorias · 60 perguntas · imprima frente e verso · vire na borda longa · ${colorido ? '🟢' : '⚫'}`, frente.map(c => cartaHtml('frente', c))));
    out.push(paginaCartas(`Cartas avançadas — Versos ${idx + 1}/${chunks.length}`, `Resposta, explicação e conceito · ${colorido ? '🟢' : '⚫'}`, Array.from(verso, c => c || '')));
  });
  return out.join('\n');
}
function paginaCarta(q, i) { return 8 + 2 * Math.floor(i / 9); }

// ---------------------------------------------------------------------------
// cartas "Seu município" com dados reais
function mc(correta, erradas, pos) {
  const arr = [String(correta), ...erradas.map(String)].slice(0, 4);
  const tmp = arr[pos]; arr[pos] = arr[0]; arr[0] = tmp;
  return { opcoes: arr, resposta: 'ABCD'[pos] };
}
function criarPerguntasMunAv(res) {
  const m = res.municipio;
  const an = res.perfil.anomalia;
  const al = res.analogo;
  const top = (res.top ?? []).slice(0, 4);
  const vul = res.vulnerabilidade ?? {};
  const mm = (n) => String(Math.round(n));
  const pct = Math.round(an.precipAnualPct);
  const sinal = (v) => `${v > 0 ? '+' : v < 0 ? '−' : ''}${Math.abs(v)}%`;
  const pctCor = sinal(pct);
  const erradasPct = [sinal(-pct), sinal(pct + (pct >= 0 ? -9 : 9)), sinal(pct + (pct >= 0 ? 7 : -7))];
  const q1 = mc(`${mm(an.precipAnualBase)} mm/ano`, [`${mm(an.precipAnualModeloBase)} mm/ano`, `${mm(an.precipAnualFuturo)} mm/ano`, `${mm(an.precipAnualBase * 1.35)} mm/ano`], 2);
  const q2 = mc(pctCor, erradasPct.filter(v => v !== pctCor), 1);
  const outroA = top[1] ? `${top[1].nome} (${top[1].uf}) — ${top[1].similaridade}%` : 'Manaus (AM) — 62%';
  const outroB = top[2] ? `${top[2].nome} (${top[2].uf}) — ${top[2].similaridade}%` : 'Salvador (BA) — 58%';
  const q3 = mc(`${al.nome} (${al.uf}) — ${al.similaridade}%`, [outroA, outroB, `${al.nome} (${al.uf}) — ${Math.max(0, al.similaridade - 18)}%`], 3);
  const pos = vul.posicao ?? 0, aval = vul.avaliados ?? 0;
  const q4 = mc(`${pos}º de ${aval}`, [`${Math.floor(aval * 0.25)}º de ${aval}`, `${Math.floor(aval * 0.75)}º de ${aval}`, `${Math.max(1, aval - pos)}º de ${aval}`], 0);
  const q5 = mc(`+${num(an.tmaxMedia)} °C`, [`+${num(an.tminMedia)} °C`, `+${num(an.tempMedia)} °C`, `+${num(an.tmaxMedia * 3)} °C`], 1);
  const seco = pct < 0;
  const q6 = mc(
    seco ? 'Captar água da chuva, reduzir perdas na rede e ampliar o reúso' : 'Ampliar drenagem permeável, áreas de retenção e alerta de cheias',
    seco
      ? ['Ampliar a pavimentação com asfalto e retirar a vegetação', 'Aumentar a irrigação sem controle e sem reúso', 'Esperar a chuva voltar ao normal antes de agir']
      : ['Canalizar rios sem área de extravasamento e impermeabilizar tudo', 'Retirar a vegetação das margens dos córregos', 'Instalar mais bombas sem plano de alerta e sem manutenção'],
    3,
  );
  const classeCor = (vul.classes ?? []).find(c => c.id === vul.classe)?.rotulo ?? '—';
  return [
    { id: 'S-MUN-01', cat: 3, nivel: 'especialista', conceito: 'Observado × modelo',
      ...q1,
      pergunta: `Qual foi a chuva média anual observada em ${m.nome} no período 1985–2014 (NASA POWER)?`,
      explicacao: `A NASA POWER (reanálise MERRA-2) registra ${mm(an.precipAnualBase)} mm/ano nesse período. O CMIP6 tem valor próprio no período base (${mm(an.precipAnualModeloBase)} mm/ano) e um valor futuro (${mm(an.precipAnualFuturo)} mm/ano); por isso o Geo Clima mostra a observação e a projeção separadas.` },
    { id: 'S-MUN-02', cat: 2, nivel: 'avancado', conceito: 'Mudança projetada (Δ)',
      ...q2,
      pergunta: `Qual é a mudança projetada (Δ) na chuva anual de ${m.nome} até ${QUAD} anos?`,
      explicacao: `Δ = CMIP6 futuro (${mm(an.precipAnualFuturo)} mm/ano) menos CMIP6 no período base (${mm(an.precipAnualModeloBase)} mm/ano), o que dá ${pctCor}. É uma projeção do modelo SSP5-8,5, não uma previsão para um ano.` },
    { id: 'S-MUN-03', cat: 2, nivel: 'avancado', conceito: 'Análogo climático',
      ...q3,
      pergunta: `Qual é o melhor análogo climático de ${m.nome} em ${QUAD} anos e qual é a similaridade?`,
      explicacao: `${al.nome} (${al.uf}) tem o clima observado de hoje mais parecido com o clima projetado para ${m.nome}. A similaridade de ${al.similaridade}% vem da comparação de 36 variáveis mensais de temperatura e chuva.` },
    { id: 'S-MUN-04', cat: 4, nivel: 'especialista', conceito: 'Vulnerabilidade',
      ...q4,
      pergunta: `Qual é a posição de ${m.nome} no ranking de vulnerabilidade climática (${QUAD} anos, 1 = mais vulnerável), entre ${aval} municípios?`,
      explicacao: `Índice ${num(vul.indice ?? 0)} de 100 (100 = pior) e classe ${classeCor}; posição ${pos} de ${aval}. Menor índice significa menos vulnerável no ranking do site.` },
    { id: 'S-MUN-05', cat: 1, nivel: 'especialista', conceito: 'ΔT máximo × médio × mínimo',
      ...q5,
      pergunta: `Qual é a mudança projetada na temperatura máxima (ΔTmax) de ${m.nome} em ${QUAD} anos?`,
      explicacao: `A máxima sobe +${num(an.tmaxMedia)} °C, a mínima +${num(an.tminMedia)} °C e a média +${num(an.tempMedia)} °C no CMIP6 (SSP5-8,5). Não confunda a ΔTmax com a ΔT média, que costuma ser menor.` },
    { id: 'S-MUN-06', cat: 6, nivel: 'avancado', conceito: 'Decisão com dados',
      ...q6,
      pergunta: `Com a chuva anual projetada em ${pctCor} até ${QUAD} anos em ${m.nome}, qual conjunto de ações é mais coerente com os dados?`,
      explicacao: seco
        ? `A chuva projetada cai ${pctCor} (${mm(an.precipAnualModeloBase)} → ${mm(an.precipAnualFuturo)} mm/ano no CMIP6). A oferta de água tende a diminuir, então captar chuva, reduzir perdas e reusar água ataca o problema.`
        : `A chuva projetada sobe ${pctCor} (${mm(an.precipAnualModeloBase)} → ${mm(an.precipAnualFuturo)} mm/ano no CMIP6). O risco de cheias aumenta, então drenagem permeável, retenção e alerta são prioridade.` },
  ];
}
function paginaMunicipioAv(res, colorido, munP) {
  const frente = munP.map(q => cartaHtml('frente', q));
  const verso = espelharFrentes(munP.map(q => q));
  return paginaCartas(`Seu município — ${res.municipio.nome}, ${res.municipio.uf}`, `${QUAD} anos · dados reais do site · CMIP6 MRI-ESM2-0 (SSP5-8,5) · ${colorido ? '🟢' : '⚫'}`, frente)
    + paginaCartas(`Seu município — Versos`, `Resposta, conta e conceito · ${colorido ? '🟢' : '⚫'}`, Array.from(verso, c => c || ''));
}

// ---------------------------------------------------------------------------
// cartas especiais (crise, financiamento, parecer)
function especialHtml(kind, item, i) {
  const sp = E.especiais[kind];
  const tin = sp.tinta ?? '#fff';
  return `
    <div class="card esp" style="--cc:${sp.cor};--ct:${tin}">
      <header class="card-head"><span class="ic">${icone(sp.icone, tin)}</span><span class="lbl">${esc(sp.nome)}</span><span class="id">${kind === 'crise' ? 'C' : kind === 'financiamento' ? 'F' : 'P'}${i + 1}</span></header>
      <div class="card-body">
        <p class="titulo">${esc(item.titulo)}</p>
        <p class="texto">${esc(item.texto)}</p>
        ${item.efeito ? `<p class="efeito"><b>Efeito:</b> ${esc(item.efeito)}</p>` : ''}
        ${kind === 'parecer' ? '<p class="texto" style="font-size:6.6pt;color:#475569">Responda em equipe em até 1 minuto. A banca avalia com a rubrica do guia do mediador.</p>' : ''}
      </div>
      <footer class="card-foot"><span>Geo Clima em Jogo · Avançado</span><span>${esc(sp.nome)}</span></footer>
    </div>`;
}
function paginasEspeciais(colorido) {
  const c = E.especiais.crise.itens.map((it, i) => especialHtml('crise', it, i));
  const f = E.especiais.financiamento.itens.map((it, i) => especialHtml('financiamento', it, i));
  const p = E.especiais.parecer.itens.map((it, i) => especialHtml('parecer', it, i));
  const sub = `Cartas especiais · ${colorido ? '🟢' : '⚫'} · recorte`;
  return [
    paginaCartas('Cartas especiais — Crise climática (1/2)', sub, c.slice(0, 9)),
    paginaCartas('Cartas especiais — Crise (2/2) e financiamento (1/2)', sub, [...c.slice(9), ...f.slice(0, 6)]),
    paginaCartas('Cartas especiais — Financiamento (2/2) e parecer técnico', sub, [...f.slice(6), ...p]),
  ].join('\n');
}

// ---------------------------------------------------------------------------
// capa
function capaAv(res, colorido) {
  const m = res.municipio;
  return `
    <div class="page capa">
      <div class="cover">
        <div class="brand">GEO CLIMA · JOGO · EDIÇÃO AVANÇADA</div>
        <div class="title">Conselho Climático</div>
        <div class="sub">Geo Clima em Jogo — ensino médio e universidade</div>
        <div class="pills"><span>3 a 6 equipes</span><span>50 a 70 min</span><span>60 cartas avançadas</span><span>6 papéis</span></div>
        <div class="stamp">Edição ${esc(m.nome)} — ${esc(m.uf)} · Horizonte ${esc(QUAD)} anos<br>Base observada NASA POWER 1985–2014 · CMIP6 MRI-ESM2-0 (SSP5-8,5)<br>${colorido ? 'Versão colorida 🟢' : 'Versão preto e branco ⚫'}</div>
        <p class="cover-txt">Você é uma equipe técnica do conselho municipal. Escolha um papel, responda pareceres, enfrente crises e invista em adaptação para chegar a 2050 com mais resiliência.</p>
      </div>
    </div>`;
}

// ---------------------------------------------------------------------------
// regras
function regrasAv(colorido) {
  const papeis = E.papeis.map(p => `<li><b>${esc(p.nome)}</b> — ${esc(p.poder)}</li>`).join('');
  return `
    <div class="page page-regras">
      <div class="sheet-head"><span class="title">Como jogar — Conselho Climático</span><span class="sub">3 a 6 equipes · 50 a 70 min · ensino médio e universidade · mediador · ${colorido ? '🟢' : '⚫'}</span></div>
      <div class="rules-grid">
        <div class="rules-col">
          <h2 class="s">Objetivo</h2>
          <p>Levar sua equipe da casa 1 (2025, Hoje) até a casa 36 (2050, Meta), respondendo pareceres técnicos e investindo em adaptação. Vence a equipe com mais <b>Resiliência</b> no fim do jogo.</p>
          <h2 class="s">Preparação</h2>
          <ul>
            <li>Imprima as cartas em frente e verso (virar na borda longa) e recorte. Recorte as cartas especiais, os peões, o dado e as fichas da equipe.</li>
            <li>Separe as cartas especiais em 3 pilhas: Crise climática, Financiamento climático e Parecer técnico.</li>
            <li>Cada equipe escolhe um papel, pega a ficha correspondente, um peão e 6 fichas de Orçamento e 3 de Confiança (Planejamento começa com 4 de Confiança). Resiliência começa em 0.</li>
            <li>Coloque os peões na casa 1. Sorteie a ordem das equipes.</li>
          </ul>
          <h2 class="s">Turno da equipe</h2>
          <ol>
            <li>Role o dado e ande o número de casas. A trilha segue em zigue-zague.</li>
            <li>Resolva a casa em que parar (veja abaixo).</li>
            <li>Passe o dado para a próxima equipe. A banca da rodada é a equipe seguinte.</li>
          </ol>
          <h2 class="s">Tipos de casas</h2>
          <ul>
            <li><b>Parecer técnico</b> — a banca tira a carta indicada, lê a pergunta e as alternativas. A equipe escolhe uma letra e explica em 1 frase. <b>Acertou:</b> +1 Resiliência. <b>Explicação consistente:</b> +1 Resiliência extra (avaliação da banca e do mediador). <b>Errou:</b> −1 Confiança (mínimo 0) e leia a explicação do verso.</li>
            <li><b>Crise climática</b> — tire uma carta da pilha e aplique o efeito.</li>
            <li><b>Financiamento climático</b> — tire uma carta da pilha e receba o recurso.</li>
            <li><b>Adaptação</b> — se a casa tem um projeto, pague 2 de Orçamento para receber 2 de Resiliência. A Infraestrutura paga 1 de Orçamento a menos. Se não quiser ou não puder, não faz nada.</li>
            <li><b>Auditoria pública</b> — mostre sua Confiança: com 3 ou mais, +1 Resiliência; com 2 ou menos, −1 Resiliência (mínimo 0).</li>
          </ul>
        </div>
        <div class="rules-col">
          <h2 class="s">Papéis e poderes</h2>
          <ul>${papeis}</ul>
          <h2 class="s">Fim do jogo e pontuação</h2>
          <ul>
            <li>O jogo termina quando uma equipe chega à casa 36 (2050). Todas as outras equipes jogam uma última vez.</li>
            <li>Vence a equipe com mais Resiliência. Empate: mais Confiança. Persistindo: mais Orçamento.</li>
            <li>Equipe que terminar com 0 de Confiança perde 2 de Resiliência.</li>
            <li>Confiança e Orçamento nunca ficam negativos.</li>
          </ul>
          <h2 class="s">Modo banca (parecer técnico em equipe)</h2>
          <p>Uma vez por jogo, cada equipe pode trocar um Parecer técnico por uma carta da pilha de Parecer técnico (casos abertos). A equipe apresenta a resposta em 1 minuto e a banca pontua com a rubrica do guia do mediador: 0, 1 ou 2 de Resiliência.</p>
          <h2 class="s">Para o mediador</h2>
          <p>Leia o guia do mediador (páginas 29–30): objetivos, roteiro de 50 a 70 minutos, rubrica, respostas esperadas e perguntas de discussão. O verso das cartas traz a resposta, a explicação e o conceito.</p>
        </div>
      </div>
    </div>`;
}

// ---------------------------------------------------------------------------
// tabuleiro (36 casas em anel 10 x 10, estilo tabuleiro de mercado / War)
function posicaoAnel(n) {
  if (n <= 10) return { row: 11 - n, col: 1, lado: n === 1 || n === 10 ? 'canto' : 'esq' };
  if (n <= 19) return { row: 1, col: n - 9, lado: n === 19 ? 'canto' : 'cima' };
  if (n <= 28) return { row: n - 18, col: 10, lado: n === 28 ? 'canto' : 'dir' };
  return { row: 10, col: 38 - n, lado: 'baixo' };
}
function tabuleiroAv(res, colorido) {
  const parecerCells = [2, 4, 6, 8, 10, 12, 14, 16, 18, 20, 22, 24, 26, 28, 30, 32, 34];
  const tipos = {};
  for (const n of [5, 11, 17, 23, 29, 35]) tipos[n] = ['crise'];
  for (const n of [7, 19, 31]) tipos[n] = ['financ'];
  for (const n of [3, 9, 15, 21, 27, 33]) tipos[n] = ['adapt'];
  for (const n of [13, 25]) tipos[n] = ['audit'];
  parecerCells.forEach((n, k) => {
    const id = `A${(k % 6) + 1}-0${Math.floor(k / 6) + 1}`;
    tipos[n] = ['parecer', id];
  });
  const adaptIdx = { 3: 0, 9: 1, 15: 2, 21: 3, 27: 4, 33: 5 };
  const tintaTipo = (c) => (colorido ? c : '#111827');
  const ouro = colorido ? '#d8b25a' : '#e5e7eb';
  const cells = [];
  for (let n = 1; n <= 36; n++) {
    const { row, col, lado } = posicaoAnel(n);
    let inner = '', cls = lado;
    const tipo = n === 1 ? 'inicio' : n === 36 ? 'meta' : tipos[n]?.[0];
    if (tipo === 'inicio') {
      cls = 'canto ini-meta';
      inner = `<span class="num">1</span><span class="tt">2025 · HOJE</span><span class="ts">INÍCIO</span>`;
    } else if (tipo === 'meta') {
      cls = 'baixo meta';
      inner = `<span class="num">36</span><span class="tt">2050 · META</span><span class="ts">FIM DO JOGO</span>`;
    } else if (tipo === 'parecer') {
      const id = tipos[n][1]; const qi = P.findIndex(q => q.id === id);
      cls += ' parecer';
      inner = `<span class="band"></span><span class="num">${n}</span><span class="ic">${icone('delta', lado === 'canto' ? ouro : tintaTipo('#3730a3'), 5.4)}</span><span class="tt">PARECER TÉCNICO</span><span class="ts">Carta ${id}<br>pág. ${qi >= 0 ? paginaCarta(P[qi], qi) : '—'}</span>`;
    } else if (tipo === 'crise') {
      cls += ' crise';
      inner = `<span class="band"></span><span class="num">${n}</span><span class="ic">${icone('alerta', tintaTipo('#991b1b'), 5.4)}</span><span class="tt">CRISE CLIMÁTICA</span><span class="ts">Carta<br>pág. 24–25</span>`;
    } else if (tipo === 'financ') {
      cls += ' financ';
      inner = `<span class="band"></span><span class="num">${n}</span><span class="ic">${icone('leaf', lado === 'canto' ? ouro : tintaTipo('#0f766e'), 5.4)}</span><span class="tt">FINANCIA&shy;MENTO</span><span class="ts">Carta<br>pág. 25–26</span>`;
    } else if (tipo === 'adapt') {
      const pr = E.adaptacao[adaptIdx[n]];
      cls += ' adapt';
      inner = `<span class="band"></span><span class="num">${n}</span><span class="tt">${esc(pr.titulo).replace('COMUNITÁRIO', 'COMUNITÁ&shy;RIO')}</span><span class="ts">−2 Orçamento<br>+2 Resiliência</span>`;
    } else if (tipo === 'audit') {
      cls += ' audit';
      inner = `<span class="band"></span><span class="num">${n}</span><span class="tt">AUDITORIA PÚBLICA</span><span class="ts">Confiança ≥ 3:<br>+1 Resiliência<br>≤ 2: −1 Resiliência</span>`;
    }
    cells.push(`<div class="casa ${cls}" style="grid-row:${row};grid-column:${col}">${inner}</div>`);
  }
  const leg = [
    ['parecer', '#3730a3', 'PARECER TÉCNICO', 'Pergunta avançada: resposta e justificativa.'],
    ['crise', '#991b1b', 'CRISE CLIMÁTICA', 'Tire uma carta e aplique o efeito.'],
    ['financ', '#0f766e', 'FINANCIAMENTO', 'Tire uma carta e receba o recurso.'],
    ['adapt', '#3f6212', 'ADAPTAÇÃO', 'Pague 2 de Orçamento: +2 Resiliência.'],
    ['audit', '#b45309', 'AUDITORIA PÚBLICA', 'Confiança ≥ 3: +1 Resiliência; ≤ 2: −1.'],
    ['inicio', '#0f172a', 'INÍCIO E META', 'Casa 1: 2025. Casa 36: 2050, fim do jogo.'],
  ];
  const centro = `
    <div class="centro">
      <div class="c-top">
        <div class="c-brand">GEO CLIMA EM JOGO</div>
        <div class="c-title">CONSELHO CLIMÁTICO</div>
        <div class="c-sub">EDIÇÃO AVANÇADA · ENSINO MÉDIO E UNIVERSIDADE</div>
        <div class="c-years"><i></i><b>2025</b><span>→</span><b>2050</b><i></i></div>
      </div>
      <div class="c-map">
        <svg viewBox="40 4 340 292" xmlns="http://www.w3.org/2000/svg">
          <g stroke="${colorido ? '#e6e0d2' : '#e5e7eb'}" stroke-width="0.7" fill="none">${[80, 120, 160, 200, 240, 280, 320, 360].map(x => `<path d="M${x} 4V296"/>`).join('')}${[40, 80, 120, 160, 200, 240, 280].map(y => `<path d="M40 ${y}H380"/>`).join('')}</g>
          ${mapaEstilizado(!colorido)}
          <g transform="translate(334 258)"><circle r="23" fill="${colorido ? '#f7f5ee' : '#ffffff'}" stroke="${colorido ? '#c9a24d' : '#6b7280'}" stroke-width="1.2"/><path d="M0 -24 L5 -7 L22 0 L5 7 L0 24 L-5 7 L-22 0 L-5 -7 Z" fill="${colorido ? '#0f172a' : '#374151'}"/><path d="M0 -24 L5 -7 L0 0 Z" fill="${colorido ? '#c9a24d' : '#9ca3af'}"/><text x="0" y="-27" text-anchor="middle" font-family="Fredoka" font-weight="700" font-size="11" fill="${colorido ? '#0f172a' : '#374151'}">N</text></g>
        </svg>
        <div class="c-map-lbl">BRASIL · CINCO REGIÕES · UM CONSELHO CLIMÁTICO</div>
      </div>
      <div class="c-leg">${leg.map(([c, col, t, s]) => `<div class="lt" style="--bc:${colorido ? col : '#374151'}"><span><b>${t}</b>${s}</span></div>`).join('')}</div>
      <div class="c-foot">Vence a equipe com mais Resiliência em 2050 · empate: Confiança, depois Orçamento · 6 secretarias</div>
    </div>`;
  return `
    <div class="page">
      <div class="sheet-head"><span class="title">Tabuleiro — Conselho Climático (2025 → 2050)</span><span class="sub">36 casas em anel · siga a ordem numérica a partir da casa 1 · ${colorido ? '🟢 cor' : '⚫ preto e branco'}</span></div>
      <div class="board10">${cells.join('')}${centro}</div>
      <div class="board-rodape"><b>Sentido do jogo:</b> comece na casa 1 (canto inferior esquerdo), suba pela coluna da esquerda, siga pelo topo, desça pela direita e volte pela base até a casa 36 (2050). A faixa de cor de cada casa indica o tipo: use a legenda do centro.</div>
    </div>`;
}

// ---------------------------------------------------------------------------
// fichas da equipe
function fichasAv(colorido) {
  const track = (label, max, ini, corT) => {
    let boxes = '';
    for (let i = 0; i <= max; i++) boxes += `<span class="bx${i <= ini ? ' on' : ''}" style="--tc:${corT}">${i}</span>`;
    return `<div class="trk-lbl">${label}</div><div class="trk">${boxes}</div>`;
  };
  const cards = E.papeis.map((p, i) => {
    const conf = i === 5 ? 4 : 3;
    const c = colorido ? p.cor : '#111827';
    return `
      <div class="ficha" style="--fc:${c}">
        <div class="ficha-head"><span class="fi">${esc(String(i + 1))}</span><span class="fn">${esc(p.nome)}</span></div>
        <div class="ficha-poder"><b>Poder</b>${esc(p.poder)}</div>
        ${track('ORÇAMENTO', 9, 6, c)}
        ${track('CONFIANÇA', 7, conf, c)}
        ${track('RESILIÊNCIA', 14, 0, c)}
        <div class="ficha-obs">Equipe: ______________________</div>
      </div>`;
  }).join('');
  return `
    <div class="page">
      <div class="sheet-head"><span class="title">Fichas da equipe — papéis e marcadores</span><span class="sub">6 fichas · ${colorido ? '🟢 cor' : '⚫ preto e branco'} · recorte pelas linhas pontilhadas · marque os recursos com fichas ou lápis</span></div>
      <div class="nota">Os quadrados cheios mostram os valores iniciais: Orçamento 6, Confiança 3 (Planejamento começa com 4) e Resiliência 0. Use lápis, clipes ou fichas para acompanhar as mudanças.</div>
      <div class="fichas-grid">${cards}</div>
    </div>`;
}

// ---------------------------------------------------------------------------
// peões
function mascoteWithColor(corLine, w = '46mm') {
  return `
    <svg viewBox="0 0 140 160" width="${w}" height="auto" aria-hidden="true">
      <ellipse cx="70" cy="150" rx="40" ry="6" fill="${corLine}" opacity=".15"/>
      <path d="M70 8C92 40 116 70 116 98a46 46 0 0 1-92 0C24 70 48 40 70 8Z" fill="${corLine}" stroke="${corLine}" stroke-width="4" stroke-linejoin="round"/>
      <path d="M70 22C64 36 52 54 48 66" fill="none" stroke="#fff" stroke-width="6" stroke-linecap="round" opacity=".7"/>
      <circle cx="53" cy="92" r="12" fill="#fff" stroke="${corLine}" stroke-width="3"/>
      <circle cx="88" cy="92" r="12" fill="#fff" stroke="${corLine}" stroke-width="3"/>
      <circle cx="57.5" cy="92" r="1.8" fill="${corLine}"/>
      <circle cx="92.5" cy="92" r="1.8" fill="${corLine}"/>
      <path d="M60 112c6 7 14 7 20 0" fill="none" stroke="${corLine}" stroke-width="4" stroke-linecap="round"/>
      <circle cx="70" cy="126" r="10" fill="#fff" stroke="${corLine}" stroke-width="3"/>
      <path d="M70 119l3 5-3 1.5-3-1.5Z" fill="${corLine}"/>
      <path d="M70 124.5 68 132h4Z" fill="${corLine}"/>
      <path d="M30 118c-8 2-12 8-12 14M110 118c8 2 12 8 12 14" fill="none" stroke="${corLine}" stroke-width="4" stroke-linecap="round"/>
      <path d="M22 146h10M112 146h10" stroke="${corLine}" stroke-width="4" stroke-linecap="round"/>
    </svg>`;
}
function peoesAv(colorido) {
  const cards = E.papeis.map(p => `
    <div class="slot">
      <div class="peao-nome" style="color:${colorido ? p.cor : '#111827'}">${esc(p.nome)}</div>
      <div class="peao-svg">${mascoteWithColor(colorido ? p.cor : '#111827', '40mm')}</div>
      <div class="peao-sub">recorte e dobre a base</div>
    </div>`).join('');
  return `
    <div class="page">
      <div class="sheet-head"><span class="title">Peões — 6 secretarias</span><span class="sub">6 peões · ${colorido ? '🟢 cor' : '⚫ preto e branco'} · recorte, dobre as abas e cole na base</span></div>
      <div class="nota">Cada equipe usa o peão do seu papel. Dobre as abas da base para trás e cole em um suporte de papel dobrado, ou use um clipe de papel como base.</div>
      <div class="peoes-grid">${cards}</div>
    </div>`;
}

// ---------------------------------------------------------------------------
// dado de papel (faces 1 a 6)
function dadoPipSvg() {
  const faces = [
    { col: 1, row: 0, n: 5 }, { col: 0, row: 1, n: 1 }, { col: 1, row: 1, n: 2 },
    { col: 2, row: 1, n: 3 }, { col: 3, row: 1, n: 4 }, { col: 1, row: 2, n: 6 },
  ];
  const S = 30, TAB = 6, STROKE = '#1f2937';
  const px = (f) => 6 + f.col * S, py = (f) => 6 + f.row * S;
  const ocup = new Set(faces.map(f => f.col + ',' + f.row));
  const abas = [], dobras = [];
  for (const f of faces) {
    const x = px(f), y = py(f);
    if (!ocup.has(f.col + ',' + (f.row - 1))) abas.push(`M${x} ${y} L${x + 1.5} ${y - TAB} H${x + S - 1.5} L${x + S} ${y} Z`);
    if (!ocup.has(f.col + ',' + (f.row + 1))) abas.push(`M${x} ${y + S} L${x + 1.5} ${y + S + TAB} H${x + S - 1.5} L${x + S} ${y + S} Z`);
    if (!ocup.has((f.col - 1) + ',' + f.row)) abas.push(`M${x} ${y} L${x - TAB} ${y + 1.5} V${y + S - 1.5} L${x} ${y + S} Z`);
    if (!ocup.has((f.col + 1) + ',' + f.row)) abas.push(`M${x + S} ${y} L${x + S + TAB} ${y + 1.5} V${y + S - 1.5} L${x + S} ${y + S} Z`);
    dobras.push(`M${x} ${y}H${x + S}M${x} ${y + S}H${x + S}M${x} ${y}V${y + S}M${x + S} ${y}V${y + S}`);
  }
  const pips = {
    1: [[15, 15]],
    2: [[8.5, 8.5], [21.5, 21.5]],
    3: [[8.5, 8.5], [15, 15], [21.5, 21.5]],
    4: [[8.5, 8.5], [21.5, 8.5], [8.5, 21.5], [21.5, 21.5]],
    5: [[8.5, 8.5], [21.5, 8.5], [15, 15], [8.5, 21.5], [21.5, 21.5]],
    6: [[8.5, 8], [21.5, 8], [8.5, 15], [21.5, 15], [8.5, 22], [21.5, 22]],
  };
  return `<svg viewBox="0 0 132 102" width="126mm" height="97mm" xmlns="http://www.w3.org/2000/svg">
    <g fill="#ffffff" stroke="${STROKE}" stroke-width="0.5" stroke-linejoin="round">${abas.map(d => `<path d="${d}"/>`).join('')}</g>
    ${faces.map(f => {
      const x = px(f), y = py(f);
      return `<g transform="translate(${x} ${y})"><rect width="${S}" height="${S}" rx="1.2" fill="#ffffff" stroke="${STROKE}" stroke-width="0.6"/>${pips[f.n].map(([cx, cy]) => `<circle cx="${cx}" cy="${cy}" r="2.1" fill="${STROKE}"/>`).join('')}<text x="26.5" y="28" text-anchor="end" font-family="Fredoka" font-weight="700" font-size="4.4" fill="${STROKE}">${f.n}</text></g>`;
    }).join('')}
    <g fill="none" stroke="${STROKE}" stroke-width="0.4" stroke-dasharray="1.8 1.4">${dobras.map(d => `<path d="${d}"/>`).join('')}</g>
  </svg>`;
}
function dadoAv(colorido) {
  return `
    <div class="page">
      <div class="sheet-head"><span class="title">Dado de papel — faces 1 a 6</span><span class="sub">6 faces de 3 cm · recorte e monte · ${colorido ? '🟢 cor' : '⚫ preto e branco'}</span></div>
      <div class="dado-wrap">
        <div class="dado-svg">${dadoPipSvg()}</div>
        <div class="dado-txt">
          <div class="dt">Como montar</div>
          <ol>
            <li>Recorte a peça pela linha continua.</li>
            <li>Dobre nas linhas pontilhadas.</li>
            <li>Cole as abas por dentro.</li>
          </ol>
          <div class="dt" style="margin-top:3mm">Como usar</div>
          <p>No Conselho Climático, o dado comum de 1 a 6 serve para andar na trilha. Se quiser, use um dado de mesa ou a roleta do jogo básico.</p>
          <p>Jogue o dado uma vez por turno e mova o peão o número de casas indicado.</p>
        </div>
      </div>
      <div class="nota">Alternativa: use um dado comum de seis faces ou um aplicativo de dados. O jogo não depende de acessórios.</div>
    </div>`;
}

// ---------------------------------------------------------------------------
// glossário
function glossarioAv(colorido) {
  const itens = (E.glossario ?? []).map(g => `<div class="gloss"><div class="termo">${esc(g.termo)}</div><div class="texto">${esc(g.texto)}</div></div>`).join('');
  return `
    <div class="page">
      <div class="sheet-head"><span class="title">Glossário avançado</span><span class="sub">conceitos do jogo · ${colorido ? '🟢' : '⚫'}</span></div>
      <div class="gloss-grid">${itens}</div>
    </div>`;
}

// ---------------------------------------------------------------------------
// chave de respostas rápida
function chaveAv(colorido, munP) {
  const todas = [...P, ...munP];
  const porPagina = 33;
  const pages = [];
  for (let i = 0; i < todas.length; i += porPagina) {
    const parte = todas.slice(i, i + porPagina);
    const cells = parte.map(q => `<div class="key-cell"><span class="ka">${q.id}</span><span class="kb">${q.resposta}</span><span class="kc">${esc(nomeCurto(q.cat))}</span><span class="kd">${esc(q.conceito ?? '')}</span></div>`).join('');
    const n = Math.floor(i / porPagina) + 1;
    pages.push(`
      <div class="page">
        <div class="sheet-head"><span class="title">Chave de respostas rápido ${n}/${Math.ceil(todas.length / porPagina)}</span><span class="sub">${todas.length} perguntas (${P.length} avançadas + ${munP.length} do município) · resposta em letra maiúscula · ${colorido ? '🟢 cor' : '⚫ preto e branco'}</span></div>
        <div class="key-grid">${cells}</div>
        <div class="nota">A explicação completa e o conceito estão no verso de cada carta. Use esta chave para conferência rápida durante a mediação.</div>
      </div>`);
  }
  return pages.join('');
}

// ---------------------------------------------------------------------------
// guia do mediador
function guiaAv(colorido, res) {
  const pareceres = E.especiais.parecer.itens.map((it, i) => `<li><b>P${i + 1} · ${esc(it.titulo)}</b> — ${esc(it.resposta)}</li>`).join('');
  return `
    <div class="page">
      <div class="sheet-head"><span class="title">Guia do mediador 1/2 — ensino médio e universidade</span><span class="sub">objetivos · roteiro · BNCC do ensino médio · rubrica · ${colorido ? '🟢' : '⚫'}</span></div>
      <div class="rules-grid">
        <div class="rules-col">
          <h2 class="s">Objetivos de aprendizagem</h2>
          <ul>
            <li>Distinguir forçamento e feedback, clima e tempo, média e extremos, observação e projeção.</li>
            <li>Interpretar incerteza, viés de modelo, cenários SSP e o papel da resolução espacial.</li>
            <li>Relacionar eventos extremos, vulnerabilidade e capacidade adaptativa.</li>
            <li>Argumentar com dados sobre mitigação, adaptação, maladaptação e justiça climática.</li>
            <li>Tomar decisão sob incerteza e comunicar risco com clareza.</li>
          </ul>
          <h2 class="s">Roteiro de 50 a 70 minutos</h2>
          <ol>
            <li><b>10 min</b> — apresente o Geo Clima para ${esc(res.municipio.nome)} (${esc(res.municipio.uf)}, horizonte de ${esc(QUAD)} anos): análogo, ΔT, chuva e vulnerabilidade.</li>
            <li><b>10 min</b> — explique papéis, recursos e casas; monte equipes e cartas.</li>
            <li><b>35 a 45 min</b> — jogue até uma equipe chegar a 2050 (casa 36) e as demais terem a última jogada.</li>
            <li><b>10 min</b> — plenária: quem ganhou, quais cartas mudaram a decisão e o que faria diferente.</li>
          </ol>
          <h2 class="s">Rubrica de parecer técnico (0 a 2)</h2>
          <ul>
            <li><b>2</b> — responde ao caso, cita pelo menos duas medidas ou critérios e diz como medir ou verificar.</li>
            <li><b>1</b> — responde em parte, com uma medida ou sem forma de verificar.</li>
            <li><b>0</b> — foge do caso ou não apresenta proposta.</li>
          </ul>
          <p>Na pergunta de múltipla escolha: +1 Resiliência pela alternativa correta e +1 pela explicação consistente em 1 frase.</p>
        </div>
        <div class="rules-col">
          <h2 class="s">BNCC do Ensino Médio — referências</h2>
          <ul>
            <li><b>Ciências da Natureza e suas Tecnologias:</b> analisar fenômenos naturais e processos tecnológicos; interpretar a dinâmica da Terra e do clima; investigar situações-problema e comunicar resultados.</li>
            <li><b>Ciências Humanas e Sociais Aplicadas:</b> analisar processos sociais, econômicos e ambientais; avaliar decisões públicas e seus efeitos sobre territórios e populações.</li>
            <li><b>Itinerários Formativos:</b> projeto de vida, ciência aplicada e protagonismo estudantil em problemas da comunidade.</li>
          </ul>
          <h2 class="s">Universidade — conexões</h2>
          <ul>
            <li>Método científico e incerteza: CMIP6, ensemble, viés, delta, downscaling e atribuição.</li>
            <li>Gestão pública e políticas públicas: indicadores, orçamento, plano municipal, participação e justiça climática.</li>
            <li>Saúde, engenharia, arquitetura e geografia: conforto térmico, drenagem, bulbo úmido, risco geológico e território.</li>
          </ul>
          <h2 class="s">Como adaptar o jogo</h2>
          <ul>
            <li><b>Turma de ensino médio:</b> use as cartas de nível Avançado (★★★) primeiro; deixe as Especialistas (★★★★) para a segunda rodada.</li>
            <li><b>Turma de universidade:</b> inclua o modo banca com os pareceres técnicos e peça justificativa escrita.</li>
            <li><b>Sem tempo:</b> comece na casa 13 ou 19 e jogue só a metade final da trilha.</li>
          </ul>
          <h2 class="s">O que não fazer</h2>
          <p>Não apresente projeções como previsão de um ano específico, não trate o análogo como futuro observado e não use um único modelo como verdade absoluta.</p>
        </div>
      </div>
    </div>
    <div class="page">
      <div class="sheet-head"><span class="title">Guia do mediador 2/2 — respostas e discussão</span><span class="sub">pareceres técnicos · perguntas de plenária · município do aluno · ${colorido ? '🟢' : '⚫'}</span></div>
      <div class="rules-grid">
        <div class="rules-col">
          <h2 class="s">Respostas esperadas dos pareceres técnicos</h2>
          <ul>${pareceres}</ul>
          <p>As respostas são exemplos, não uma lista única. Aceite propostas coerentes com o caso, com justificativa e forma de acompanhamento.</p>
        </div>
        <div class="rules-col">
          <h2 class="s">Perguntas para a plenária</h2>
          <ol>
            <li>Qual decisão do jogo teria mudado se o horizonte fosse 50 anos em vez de ${esc(QUAD)} anos?</li>
            <li>Onde aparece o risco de maladaptação nas escolhas das equipes?</li>
            <li>Quem mais perde quando falta Orçamento? Como isso se liga à justiça climática?</li>
            <li>Que dado do Geo Clima faltou para decidir melhor?</li>
            <li>Qual medida é sem arrependimento e poderia começar nesta semana?</li>
            <li>Como comunicar à comunidade uma projeção com incerteza sem gerar pânico nem descrença?</li>
          </ol>
          <h2 class="s">Adaptação para o município do aluno</h2>
          <p>Para gerar as cartas do município e a capa com outro município ou horizonte, rode no repositório:</p>
          <div class="caixa">node jogo/gerar-avancado.mjs --m &lt;código IBGE&gt; --h &lt;horizonte&gt; --o pdfs<br><br>Exemplos:<br>  Belo Horizonte — MG, 10 anos: --m 3106200 --h 10<br>  Rio de Janeiro — RJ, 10 anos: --m 3312805 --h 10<br>  Salvador — BA, 10 anos: --m 2927408 --h 10</div>
          <p>Os dados vêm dos mesmos arquivos do site (perfis, análogos, vulnerabilidade e alertas). As 60 cartas conceituais não mudam de município.</p>
          <h2 class="s">Ciência — pontos para reforçar</h2>
          <ul>
            <li>O Geo Clima usa o CMIP6 MRI-ESM2-0, cenário SSP5-8,5, grade de ~125 km.</li>
            <li>Clima atual = observado (NASA POWER, 1985–2014). Futuro = projeção do modelo.</li>
            <li>Δ = CMIP6 futuro menos CMIP6 no período base, para não misturar viés com mudança.</li>
            <li>O análogo é uma cidade de hoje com o clima parecido com o futuro projetado.</li>
          </ul>
        </div>
      </div>
    </div>`;
}

// ---------------------------------------------------------------------------
// fontes e créditos
function fontesAv(colorido) {
  return `
    <div class="page">
      <div class="sheet-head"><span class="title">Fontes e créditos — Edição Avançada</span><span class="sub">dados · referências · licenças · ${colorido ? '🟢' : '⚫'}</span></div>
      <div class="rules-grid">
        <div class="rules-col">
          <h2 class="s">Fontes de dados</h2>
          <ul>
            <li>NASA POWER / MERRA-2: totais e médias observadas de temperatura e chuva, 1985–2014, no ponto central da célula (power.larc.nasa.gov).</li>
            <li>CMIP6 MRI-ESM2-0 (r1i1p1f1), cenário SSP5-8,5: projeções de temperatura e chuva via ESGF/NCI.</li>
            <li>CHIRPS v3.0 (UCSB): chuva mensal observada de 0,05° para eventos extremos.</li>
            <li>NOAA CPC/PSL: Oceanic Niño Index (ONI), eventos fortes de El Niño e La Niña.</li>
            <li>IBGE: municípios, Censo 2022 e MUNIC 2021, usados no índice de vulnerabilidade.</li>
            <li>Geo Clima — Análogos Climáticos: dados e método do site do projeto.</li>
          </ul>
          <h2 class="s">Referências conceituais</h2>
          <ul>
            <li>IPCC — AR6 WG1 (2021) e Synthesis Report (2023): bases físicas, cenários e atribuição.</li>
            <li>Acordo de Paris (2015) e ODS 13 — Ação contra a mudança global do clima.</li>
            <li>BNCC do Ensino Médio (MEC, 2018): Ciências da Natureza e Ciências Humanas e Sociais Aplicadas.</li>
            <li>Textos, casos e perguntas escritos com palavras próprias, sem cópia de fontes.</li>
          </ul>
        </div>
        <div class="rules-col">
          <h2 class="s">Créditos</h2>
          <ul>
            <li><b>Nome:</b> Geo Clima em Jogo — Edição Avançada: Conselho Climático.</li>
            <li><b>Arte:</b> SVG original (personagens e dado de papel) feita pela equipe do Geo Clima.</li>
            <li><b>Geração:</b> código em node.js e Chrome headless (PDF), com fontes embutidas.</li>
            <li><b>Fontes:</b> Fredoka e Nunito, licença SIL Open Font License (OFL).</li>
            <li><b>Uso:</b> livre para escolas, universidades e comunidades, sem fins comerciais.</li>
          </ul>
          <h2 class="s">Aviso</h2>
          <p>Projeções climáticas são cenários de modelo, não previsões de um ano específico. A grade de ~125 km é regional e pode diferir da realidade local. Use os dados junto com informações locais, estações, Defesa Civil e comunidades.</p>
          <h2 class="s">Acessibilidade</h2>
          <p>O jogo usa texto, números e cores com legenda escrita; a versão preto e branco funciona sem depender de cor. Para leitura em voz alta, peça que a banca leia pergunta e alternativas devagar.</p>
        </div>
      </div>
    </div>`;
}

// ---------------------------------------------------------------------------
// CSS
const CSS = `
*, *::before, *::after { box-sizing:border-box; }
html, body { margin:0; padding:0; }
body { font-family:'Nunito', sans-serif; color:#1f2937; -webkit-print-color-adjust:exact; print-color-adjust:exact; }
@page { size:210mm 297mm; margin:0; }
.page { width:210mm; height:297mm; padding:10mm; position:relative; overflow:hidden; break-after:page; background:#fff; display:block; }
.page:last-child { break-after:auto; }
.page .sheet-head { height:6.5mm; display:flex; justify-content:space-between; align-items:center; font-size:6.2pt; color:#475569; border-bottom:0.25mm solid #cbd5e1; margin-bottom:2.5mm; }
.page .sheet-head .title { font-weight:700; color:#1f2937; font-family:'Fredoka'; font-size:7.6pt; }
.page .sheet-head .sub { color:#6b7280; }
.page h2.s { font-family:'Fredoka'; font-size:12pt; font-weight:700; color:#1e3a8a; margin:0 0 2mm; }
.page .caixa { background:#eef2ff; border:0.3mm solid #94a3b8; border-radius:1.6mm; padding:1.4mm 2mm; font-size:6.3pt; margin:1mm 0; color:#1f2937; }
.page .nota { font-size:6pt; color:#6b7280; margin:2mm 0; }
.grade-cards { display:grid; grid-template-columns:61mm 61mm 61mm; grid-auto-rows:85mm; gap:2mm; }
.grade-cards > .slot { display:block; position:relative; height:85mm; }
.card { width:100%; height:85mm; display:flex; flex-direction:column; border:0.35mm solid #1f2937; border-radius:2mm; overflow:hidden; position:relative; background:#fff; }
.card .card-head { display:flex; align-items:center; gap:1.5mm; padding:1.6mm 1.8mm; background:var(--cc,#1e3a8a); color:var(--ct,#fff); font-family:'Fredoka'; font-weight:700; font-size:7.2pt; }
.card .card-head .ic { width:4mm; height:4mm; }
.card .card-head .ic svg { width:4mm; height:4mm; overflow:hidden; }
.card .card-head .lbl { flex:1; }
.card .card-head .id { font-size:5.8pt; opacity:0.85; }
.card .card-body { padding:1.7mm 1.8mm .8mm; flex:1; min-height:0; display:flex; flex-direction:column; gap:.9mm; overflow:hidden; }
.card .nivel { font-size:6pt; font-weight:800; text-transform:uppercase; letter-spacing:.03em; color:#475569; }
.card .enunciado { font-family:'Fredoka'; font-size:8.0pt; font-weight:700; line-height:1.16; margin:0; }
.card .titulo { font-family:'Fredoka'; font-size:9.4pt; font-weight:700; line-height:1.2; margin:0; color:#1f2937; }
.card .texto { font-size:7.8pt; line-height:1.34; margin:0; color:#1f2937; }
.card .efeito { font-size:7.6pt; line-height:1.3; margin:0; color:#1f2937; background:#f3f4f6; border-left:1.4mm solid var(--cc,#1e3a8a); padding:1.4mm 1.8mm; }
.card .resp { font-size:7.0pt; line-height:1.22; margin:0; color:#1f2937; background:#f3f4f6; border-left:1.4mm solid var(--cc,#1e3a8a); padding:1.2mm 1.6mm; }
.card .cor { font-size:6.9pt; line-height:1.24; margin:0; color:#1f2937; }
.card .conceito { font-size:5.9pt; line-height:1.2; margin:0; color:#475569; }
.card .opcoes { list-style:none; margin:0; padding:0; display:flex; flex-direction:column; gap:.75mm; font-size:6.7pt; line-height:1.17; }
.card .opcoes li { display:flex; gap:1mm; align-items:baseline; }
.card .opcoes li .ini { font-weight:800; color:var(--cc,#1e3a8a); min-width:5.4mm; }
.card .opcoes li .txt { color:#1f2937; }
.card .card-foot { display:flex; justify-content:space-between; padding:0.9mm 1.8mm; border-top:0.2mm solid #cbd5e1; font-size:5.4pt; color:#6b7280; }
.card.verso .card-head { flex-direction:column; align-items:flex-start; }
.card.verso .card-head .ic svg { width:5mm; height:5mm; }
.page .rules-grid { display:grid; grid-template-columns:1fr 1fr; gap:2mm; }
.page .rules-col { background:#fff; padding:1mm 2mm; }
.page .rules-col ul, .page .rules-col ol { padding-left:3mm; margin:1mm 0; font-size:6.4pt; line-height:1.32; }
.page .rules-col li { margin-bottom:0.8mm; }
.page .rules-col p { font-size:6.4pt; line-height:1.32; margin:0.8mm 0; }
.page-regras .rules-col ul, .page-regras .rules-col p { font-size:7pt; line-height:1.34; }
.page-regras .rules-col h2.s { font-size:11.5pt; margin-top:2mm; }
.page .cover { display:flex; flex-direction:column; align-items:center; justify-content:center; height:100%; text-align:center; }
.page .cover .brand { font-family:'Fredoka'; font-size:9.5pt; font-weight:700; color:#1e3a8a; letter-spacing:.4mm; margin-bottom:9mm; }
.page .cover .title { font-family:'Fredoka'; font-size:34pt; font-weight:700; color:#0f172a; margin-bottom:3mm; line-height:1; }
.page .cover .sub { font-size:12pt; color:#334155; margin-bottom:6mm; }
.page .cover .pills { display:flex; gap:2mm; flex-wrap:wrap; justify-content:center; margin-bottom:7mm; }
.page .cover .pills span { font-size:7.5pt; font-weight:800; padding:1.2mm 3mm; border-radius:999px; background:#eef2ff; color:#1e3a8a; border:0.3mm solid #c7d2fe; }
.page .cover .stamp { font-size:7.5pt; color:#1e3a8a; border:0.3mm solid #1e3a8a; border-radius:2mm; padding:1.6mm 3.5mm; display:inline-block; line-height:1.45; }
.page .cover .cover-txt { font-size:8.4pt; color:#475569; max-width:118mm; margin:7mm auto 0; line-height:1.45; }
/* tabuleiro em anel 10 x 10 */
.board10 { display:grid; grid-template-columns:repeat(10,1fr); grid-template-rows:repeat(10,1fr); gap:1.2mm; width:184mm; height:236mm; margin:0 auto; }
.casa { --bc:#334155; --bg:#fbfaf6; --ink:#0f172a; position:relative; border:0.4mm solid #0f172a; background:var(--bg); color:var(--ink); overflow:hidden; font-family:'Nunito'; display:flex; flex-direction:column; align-items:center; justify-content:center; text-align:center; padding:1.2mm 1mm; }
.casa .band { position:absolute; background:var(--bc); }
.casa.esq { padding-right:3.2mm; } .casa.esq .band { top:0; right:0; bottom:0; width:2.2mm; }
.casa.dir { padding-left:3.2mm; } .casa.dir .band { top:0; left:0; bottom:0; width:2.2mm; }
.casa.cima { padding-bottom:3.2mm; } .casa.cima .band { left:0; right:0; bottom:0; height:2.2mm; }
.casa.baixo { padding-top:3.2mm; } .casa.baixo .band { left:0; right:0; top:0; height:2.2mm; }
.casa .num { position:absolute; top:0; left:0; width:4.8mm; height:4.8mm; background:#0f172a; color:#fff; font-family:'Fredoka'; font-weight:700; font-size:7.2pt; line-height:1; display:flex; align-items:center; justify-content:center; z-index:2; }
.casa.dir .num { left:auto; right:0; }
.casa.baixo .num { top:auto; bottom:0; }
.casa .ic { line-height:0; margin-bottom:.5mm; }
.casa .tt { font-family:'Fredoka'; font-weight:700; font-size:5.8pt; line-height:1.08; hyphens:auto; overflow-wrap:break-word; }
.casa .ts { font-size:5.1pt; line-height:1.12; margin-top:.5mm; }
.casa.parecer { --bc:#3730a3; --bg:#f2f3fb; --ink:#1e1b4b; }
.casa.crise { --bc:#991b1b; --bg:#fdf1ef; --ink:#7f1d1d; }
.casa.financ { --bc:#0f766e; --bg:#eef9f7; --ink:#134e4a; }
.casa.adapt { --bc:#3f6212; --bg:#f4f9ec; --ink:#1a2e05; }
.casa.audit { --bc:#b45309; --bg:#fdf6e6; --ink:#78350f; }
.casa.canto .band { display:none; }
.casa.canto { background:#0f172a; color:#f8fafc; padding:2mm 1.2mm; justify-content:center; }
.casa.canto::after { content:''; position:absolute; inset:1mm; border:0.35mm solid #c9a24d; pointer-events:none; }
.casa.canto .num { position:static; width:auto; height:auto; background:none; color:#d8b25a; font-size:8pt; margin-bottom:.6mm; }
.casa.canto .tt { color:#f8fafc; font-size:5.8pt; }
.casa.canto .ts { color:#cbd5e1; font-size:5pt; }
.casa.meta { background:#0f172a; color:#f8fafc; border-color:#0f172a; box-shadow:inset 0 0 0 0.7mm #0f172a, inset 0 0 0 1mm #d8b25a; }
.casa.meta .band { display:none; }
.casa.meta .tt { color:#d8b25a; font-size:6.4pt; }
.casa.meta .ts { color:#cbd5e1; font-size:5pt; }
.centro { grid-row:2 / 10; grid-column:2 / 10; position:relative; background:#0f172a; color:#f8fafc; border:0.5mm solid #0f172a; overflow:hidden; display:flex; flex-direction:column; align-items:center; justify-content:space-between; padding:5.5mm 6mm 4.5mm; text-align:center; font-family:'Nunito'; }
.centro::before { content:''; position:absolute; inset:1.5mm; border:0.35mm solid #c9a24d; pointer-events:none; }
.centro > * { position:relative; z-index:1; }
.c-brand { font-family:'Fredoka'; font-weight:700; font-size:8pt; letter-spacing:.9mm; color:#d8b25a; }
.c-title { font-family:'Fredoka'; font-weight:700; font-size:27pt; line-height:1.05; color:#f8fafc; margin:2mm 0 1.6mm; }
.c-sub { font-family:'Fredoka'; font-weight:700; font-size:7.2pt; letter-spacing:.3mm; color:#e2e8f0; }
.c-years { display:flex; align-items:center; justify-content:center; gap:2.2mm; margin-top:2.2mm; color:#d8b25a; font-family:'Fredoka'; font-weight:700; font-size:9pt; }
.c-years i { display:block; height:0.3mm; width:17mm; background:#c9a24d; }
.c-map { width:122mm; padding:2mm 3mm 1.4mm; background:#f7f5ee; border-radius:1.4mm; box-shadow:0 0 0 0.4mm #c9a24d; color:#0f172a; }
.c-map svg { display:block; width:100%; height:auto; }
.c-map-lbl { font-family:'Fredoka'; font-weight:700; font-size:5.8pt; letter-spacing:.45mm; color:#334155; margin-top:.5mm; }
.c-leg { display:grid; grid-template-columns:1fr 1fr; gap:1.5mm 2.2mm; width:100%; }
.c-leg .lt { display:flex; align-items:center; text-align:left; background:#f8fafc; color:#0f172a; border-left:2.2mm solid var(--bc,#334155); border-radius:.7mm; padding:1.1mm 1.8mm; font-size:5.5pt; line-height:1.14; }
.c-leg .lt b { font-family:'Fredoka'; font-size:6.1pt; display:block; margin-bottom:.2mm; }
.c-foot { font-size:5.8pt; color:#cbd5e1; }
.board-rodape { width:184mm; margin:2mm auto 0; font-size:6.3pt; line-height:1.35; color:#334155; }
.board-rodape b { color:#0f172a; }
/* fichas da equipe */
.fichas-grid { display:grid; grid-template-columns:repeat(3,1fr); grid-template-rows:repeat(2,126mm); gap:3mm; padding-top:1mm; }
.ficha { border:0.35mm dashed #475569; border-radius:2.5mm; padding:2.4mm; display:flex; flex-direction:column; gap:1.6mm; background:#fff; overflow:hidden; }
.ficha-head { display:flex; align-items:center; gap:1.6mm; background:var(--fc,#111827); color:#fff; border-radius:1.8mm; padding:1.6mm 2mm; }
.ficha-head .fi { font-family:'Fredoka'; font-weight:700; font-size:11pt; line-height:1; }
.ficha-head .fn { font-family:'Fredoka'; font-weight:700; font-size:9.4pt; line-height:1.05; }
.ficha-poder { font-size:6.5pt; line-height:1.28; color:#1f2937; background:#f8fafc; border:0.25mm solid #cbd5e1; border-radius:1.6mm; padding:1.4mm 1.8mm; }
.ficha-poder b { display:block; font-family:'Fredoka'; font-size:6.8pt; color:#1e3a8a; margin-bottom:.3mm; }
.trk-lbl { font-family:'Fredoka'; font-weight:700; font-size:6.8pt; color:#334155; margin-top:.6mm; }
.trk { display:flex; flex-wrap:wrap; gap:.8mm; }
.trk .bx { width:5.4mm; height:5.4mm; border:0.25mm solid #64748b; border-radius:1mm; display:flex; align-items:center; justify-content:center; font-size:5.4pt; font-weight:800; color:#334155; background:#fff; }
.trk .bx.on { background:var(--tc,#1e3a8a); color:#fff; border-color:var(--tc,#1e3a8a); }
.ficha-obs { font-size:6.2pt; color:#475569; margin-top:auto; border-top:0.25mm solid #cbd5e1; padding-top:1.2mm; }
/* peões */
.peoes-grid { display:grid; grid-template-columns:repeat(3,1fr); gap:3mm; padding-top:2mm; }
.peoes-grid .slot { display:flex; flex-direction:column; align-items:center; justify-content:center; }
.peao-nome { font-family:'Fredoka'; font-size:9.2pt; font-weight:700; margin-bottom:1.2mm; }
.peao-svg { line-height:0; }
.peao-sub { font-size:6pt; color:#475569; margin-top:1mm; }
/* dado */
.dado-wrap { display:grid; grid-template-columns:126mm 1fr; gap:5mm; align-items:start; padding-top:4mm; }
.dado-svg { line-height:0; }
.dado-txt { font-size:7.4pt; line-height:1.4; color:#334155; }
.dado-txt ol { padding-left:4mm; margin:1mm 0; }
.dado-txt .dt { font-family:'Fredoka'; font-weight:700; font-size:8.6pt; color:#1e3a8a; }
/* glossário */
.gloss-grid { display:grid; grid-template-columns:1fr 1fr; gap:2.4mm; padding-top:1.5mm; }
.gloss { border:0.3mm solid #cbd5e1; border-radius:2mm; padding:2mm 2.6mm; background:#fff; }
.gloss .termo { font-family:'Fredoka'; font-size:8pt; font-weight:700; color:#1e3a8a; margin-bottom:.8mm; }
.gloss .texto { font-size:6.4pt; line-height:1.28; color:#1f2937; }
/* chave de respostas */
.key-grid { display:grid; grid-template-columns:repeat(3,1fr); gap:1.6mm; }
.key-cell { border:0.25mm solid #cbd5e1; border-radius:1.4mm; padding:1.4mm 1.8mm; font-size:6.2pt; line-height:1.25; }
.key-cell .ka { font-weight:800; color:#1e3a8a; }
.key-cell .kb { font-weight:800; color:#b91c1c; margin:0 1.4mm; }
.key-cell .kc { color:#475569; }
.key-cell .kd { display:block; color:#334155; margin-top:.4mm; }
/* preto e branco */
.pb .page h2.s { color:#111827; }
.pb .card { border-color:#111827; box-shadow:0 0 0 0.1mm #5b6470; }
.pb .card .card-head { background:#111827 !important; color:#fff !important; }
.pb .card .nivel, .pb .card .conceito { color:#374151; }
.pb .card .resp, .pb .card .efeito { background:#e5e7eb; border-left-color:#111827; color:#111827; }
.pb .card .opcoes li .ini { color:#111827; }
.pb .card .card-foot { color:#111827; }
.pb .casa { border-color:#111827; }
.pb .casa.parecer { --bc:#1f2937; --bg:#eef2ff; --ink:#111827; }
.pb .casa.crise { --bc:#111827; --bg:#e5e7eb; --ink:#111827; }
.pb .casa.financ { --bc:#4b5563; --bg:#f3f4f6; --ink:#111827; }
.pb .casa.adapt { --bc:#6b7280; --bg:#ffffff; --ink:#111827; }
.pb .casa.audit { --bc:#9ca3af; --bg:#f9fafb; --ink:#111827; }
.pb .casa.ini-meta, .pb .casa.meta, .pb .casa.canto { background:#111827; color:#fff; }
.pb .casa.canto::after { border-color:#e5e7eb; }
.pb .casa.canto .num, .pb .casa.meta .tt { color:#fff; }
.pb .casa.meta { box-shadow:inset 0 0 0 0.7mm #111827, inset 0 0 0 1mm #e5e7eb; }
.pb .centro { background:#111827; }
.pb .centro::before { border-color:#e5e7eb; }
.pb .c-brand, .pb .c-years { color:#e5e7eb; }
.pb .c-years i { background:#e5e7eb; }
.pb .ficha-head { background:#111827 !important; color:#fff !important; }
.pb .ficha-poder b { color:#111827; }
.pb .trk .bx.on { background:#111827; border-color:#111827; color:#fff; }
.pb .peao-nome { color:#111827 !important; }
.pb .gloss .termo { color:#111827; }
.pb .key-cell .ka, .pb .key-cell .kb { color:#111827; }
.pb .dado-txt .dt { color:#111827; }
.pb .page .cover .brand, .pb .page .cover .stamp { color:#111827; border-color:#111827; }
.pb .page .cover .pills span { background:#fff; color:#111827; border-color:#111827; }
`;

// ---------------------------------------------------------------------------
// montagem
function paginasAv(colorido, res, munP) {
  return [
    capaAv(res, colorido),
    regrasAv(colorido),
    tabuleiroAv(res, colorido),
    fichasAv(colorido),
    peoesAv(colorido),
    dadoAv(colorido),
    glossarioAv(colorido),
    paginasDePerguntas(colorido),
    paginaMunicipioAv(res, colorido, munP),
    paginasEspeciais(colorido),
    chaveAv(colorido, munP),
    guiaAv(colorido, res),
    fontesAv(colorido),
  ].join('');
}
function documentoPaginaAv(colorido, res, fontes, paginas) {
  return [
    `<!doctype html><html lang="pt-BR" class="${colorido ? '' : 'pb'}"><head><meta charset="utf-8"/><title>Geo Clima em Jogo — Edição Avançada (${esc(res.municipio.nome)}, ${esc(res.municipio.uf)})</title>`,
    `<style>${fontes}${CSS}</style>`,
    `</head><body>`,
    paginas,
    `</body></html>`,
  ].join('');
}
function documentoAv(colorido, res, fontes, munP) {
  return documentoPaginaAv(colorido, res, fontes, paginasAv(colorido, res, munP));
}

// ---------------------------------------------------------------------------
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

// ---------------------------------------------------------------------------
// geração de PDF via Chrome headless (CDP)
async function gerarPdf(htmlPath, outputPath) {
  const chromePath = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
  const userDir = path.join(os.tmpdir(), 'geoclima-avpdf-' + Math.random().toString(36).slice(2, 10));
  await fs.mkdir(userDir, { recursive: true });
  const port = 9300 + Math.floor(Math.random() * 500);
  const chrome = spawn(chromePath, [
    '--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
    '--remote-allow-origins=*', `--remote-debugging-port=${port}`, `--user-data-dir=${userDir}`,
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
    const pdfBlob = await wsSend(ws, { id: 5, method: 'Page.printToPDF', params: {
      printBackground: true, preferCSSPageSize: false, paperWidth: 8.27, paperHeight: 11.69,
      marginTop: 0, marginBottom: 0, marginLeft: 0, marginRight: 0,
    } }, 300000);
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

// ---------------------------------------------------------------------------
// main
async function gerarTudo() {
  const res = await loadResponse(MUNIC, QUAD);
  if (!res || res.status !== 'ok') throw new Error('API local: ' + (res?.status ?? 'sem resposta') + ' ' + (res?.mensagem ?? ''));
  const fontes = await fontFaces();
  const munP = criarPerguntasMunAv(res);
  await fs.mkdir(OUTDIR, { recursive: true });
  const tmpCor  = path.join(os.tmpdir(), 'geoclima-av-cor.html');
  const tmpPb   = path.join(os.tmpdir(), 'geoclima-av-pb.html');
  const countPages = (pdfPath) => {
    if (!existsSync(pdfPath)) return 0;
    const latin = readFileSync(pdfPath).toString('latin1');
    const nums = [...latin.matchAll(/\/Count\s+(\d+)/g)].map(m => Number(m[1]));
    return nums.length ? Math.max(...nums) : 0;
  };
  if (SO_TAB) {
    const id = 'geo-clima-em-jogo-avancado-tabuleiro-A4';
    const tCor = path.join(OUTDIR, id + '.pdf');
    const tPb  = path.join(OUTDIR, id + '-preto-branco.pdf');
    await fs.writeFile(tmpCor, documentoPaginaAv(true, res, fontes, tabuleiroAv(res, true)), 'utf8');
    await fs.writeFile(tmpPb, documentoPaginaAv(false, res, fontes, tabuleiroAv(res, false)), 'utf8');
    if (!NO_PDF) {
      await gerarPdf(tmpCor, tCor);
      await gerarPdf(tmpPb, tPb);
    }
    if (!ARGS.has('keep-html')) { try { await fs.rm(tmpCor, { force: true }); } catch {} try { await fs.rm(tmpPb, { force: true }); } catch {} }
    console.log('tabuleiro avancado cor: ' + tCor + ' -> ' + countPages(tCor) + ' pagina(s)');
    console.log('tabuleiro avancado pb : ' + tPb + ' -> ' + countPages(tPb) + ' pagina(s)');
    console.log('OK');
    return;
  }
  const corHtml = documentoAv(true, res, fontes, munP);
  const pbHtml  = documentoAv(false, res, fontes, munP);
  const corPdf  = path.join(OUTDIR, 'geo-clima-em-jogo-avancado-A4-colorido.pdf');
  const pbPdf   = path.join(OUTDIR, 'geo-clima-em-jogo-avancado-A4-preto-branco.pdf');
  await fs.writeFile(tmpCor, corHtml, 'utf8');
  await fs.writeFile(tmpPb, pbHtml, 'utf8');
  if (!NO_PDF) {
    await gerarPdf(tmpCor, corPdf);
    await gerarPdf(tmpPb, pbPdf);
  }
  if (!ARGS.has('keep-html')) { try { await fs.rm(tmpCor, { force: true }); } catch {} try { await fs.rm(tmpPb, { force: true }); } catch {} }
  console.log('avancado cor: ' + corPdf + ' -> ' + countPages(corPdf) + ' pagina(s)');
  console.log('avancado pb : ' + pbPdf + ' -> ' + countPages(pbPdf) + ' pagina(s)');
  console.log('OK');
}

(async () => { try { await gerarTudo(); } catch (e) { console.error(e); process.exit(1); } })();

