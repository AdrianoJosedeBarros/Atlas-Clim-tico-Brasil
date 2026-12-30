# Geo Clima — Análogos Climáticos

Módulo novo (criado nesta pasta, sem app anterior) que faz **mapeamento de análogos climáticos** para todos os municípios brasileiros: compara o clima futuro projetado de uma cidade (cenário de altas emissões, SSP5-8,5) com o clima **atual observado** (1985–2014, NASA POWER) de outro município do país.

## Como rodar

```bash
npm run data:municipios   # IBGE: lista oficial + centroide/área de cada município
npm run data:perfis       # NASA POWER (clima atual observado) + CMIP6 MRI-ESM2-0 (ESGF/NCI) -> climatologias mensais por célula
npm run data:analogos     # calcula similaridade e melhores análogos
node scripts/04-enso.mjs  # ONI (NOAA) + NASA POWER (temperatura) + CHIRPS (chuva) -> anomalias de El Niño/La Niña
node scripts/05-extremos.mjs  # SPI-12, dias secos consecutivos e ondas de calor (NASA POWER/CHIRPS observado + CMIP6)
node scripts/06-alertas.mjs  # alerta e boletim por município e horizonte (lê data/extremos.json; não baixa dados)
npm start                 # http://127.0.0.1:5180
```

Não há dependências externas: só Node 24 (fetch nativo) e arquivos JSON em `data/`.

## Dados (fontes reais, sem valores simulados)

| O quê | Fonte | Detalhes |
|---|---|---|
| Municípios, UF, centroide, área | IBGE — localidades + malhas/metadados (`servicodados.ibge.gov.br`) | Lista oficial retornou **5.571** municípios; **5.570 com centroide**. `Boa Esperança do Norte (MT, 5101837)` está na lista, mas o IBGE devolve HTTP 500 no metadado — fica sem coordenada e sem perfil (não inventamos coordenada). |
| Clima atual (linha de base dos perfis e análogos) | **NASA POWER** (reanálise MERRA-2): médias mensais observadas de `T2M_MAX`, `T2M_MIN` e `PRECTOTCORR`, 1985–2014, no ponto central da célula (`power.larc.nasa.gov/api/temporal/monthly/point`) | Base **observada**, separada do modelo. Chuva mensal = `PRECTOTCORR` (mm/dia) × dias do mês. Respostas em `data/raw/power-mensal/`. |
| Projeções (futuro) | CMIP6 **MRI-ESM2-0** (mensal, Amon, r1i1p1f1): histórico 1850–2014 + cenário **SSP5-8,5** 2015–2100, via OPeNDAP do nó ESGF/NCI (`esgf.nci.org.au`) | Acesso aberto, sem chave. Variáveis: `tasmax`, `tasmin`, `pr`. O CMIP6 em 1985–2014 fica em `modeloBase` (auditoria); o futuro vem dos horizontes. |
| Períodos | Base observada **1985–2014**; **2026–2035** (10 anos); **2041–2060** (20 anos); **2071–2100** (50 anos) | Todos disponíveis na fonte. |
| Grade espacial | Grade nativa do modelo, **1,125°** (~125 km) | 503 células cobrem os municípios. 1 perfil por célula; cada município usa a célula mais próxima do centroide (o app avisa que é estimativa em grade, não estação). |

Respostas originais ficam em `data/raw/ibge/`, `data/raw/cmip6/` e `data/raw/power-mensal/` para auditoria e reprocessamento. A coleta via OPeNDAP levou alguns minutos e ~60 MB.

## Método

1. Perfil climático = 36 números: temperatura máxima e mínima médias de cada mês + chuva total mensal (12 meses cada). Clima atual observado no NASA POWER; futuro projetado no CMIP6 (SSP5-8,5).
2. Padronização (z-score) por variável usando todos os municípios no clima atual observado (1985–2014).
3. Distância euclidiana entre o perfil futuro projetado (z) da célula e o perfil atual observado (z) de cada outra célula; a própria célula é excluída.
4. Similaridade = `100 × (1 − distância / maior distância do Brasil)`. 100% = clima idêntico; 0% = mais distante.
5. Análogo = município representativo da célula mais próxima (o município da célula mais perto do centro da célula).
6. **Mudança projetada (Δ):** `anomalia = futuro (CMIP6) − modeloBase (CMIP6 em 1985–2014)`. O viés do modelo em relação à observação não entra no Δ. O clima atual observado (NASA POWER) é a base dos análogos e do perfil atual exibido. O CMIP6 tem viés grande no Brasil (Tmax do modelo ~3 °C abaixo do observado e Tmin ~3 °C acima); por isso o Δ não é calculado contra o observado.

## API local

- `GET /api/meta` — fonte, modelo, cenário, contagens, metodologia.
- `GET /api/municipios` — os 5.571 municípios do IBGE.
- `GET /api/analogos/:codigoIBGE?horizonte=10|20|50` — perfis, anomalias, melhor análogo, top 5, El Niño/La Niña, eventos extremos e alerta/boletim.
- `GET /api/mapa?horizonte=10|20` — pontos do município e do seu análogo para o mapa.

## El Niño e La Niña (ONI)

- Índice **ONI** (Oceanic Niño Index) da NOAA CPC/PSL (`psl.noaa.gov/data/correlation/oni.data`), resposta original em `data/raw/enso/`.
- **Só eventos fortes entram na comparação** (item 6 do backlog): El Niño forte = ONI ≥ +1,0 °C em pelo menos 4 estações móveis consecutivas (~6 meses); La Niña forte = ONI ≤ −1,0 °C pelo mesmo critério. O ano do evento é o do DJF (dez–fev) em que ele amadurece: o ano do pico, se o pico já é um DJF; senão o ano seguinte (ex.: pico em NDJ 1997 → evento 1998). Anos neutros ou de evento fraco/moderado ficam de fora. No período de 1985–2014: El Niño forte em 1987, 1988, 1992, 1998 e 2010 (picos de +1,2 a +2,4 °C); La Niña forte em 1989, 1999, 2000, 2008 e 2011 (picos de −1,5 a −1,9 °C). `data/enso.json` guarda os anos, os eventos (pico, estações consecutivas, início e fim) e as anomalias por célula.
- Para cada célula, compara-se a média anual de temperatura e chuva nos anos de El Niño (e de La Niña) com a média de 1985–2014, usando dados observados:
  - **Temperatura:** **NASA POWER** (reanálise MERRA-2: T2M, T2M_MAX, T2M_MIN mensais) no ponto central da célula. Respostas originais em `data/raw/enso/power/`.
  - **Chuva:** **CHIRPS v3.0** (Climate Hazards Center, UCSB; observação por satélite e estações, 0,05°), total mensal de 1985–2014, como média dos pixels válidos da área da célula (caixa de 1,125°, ~125 km). Os GeoTIFF mensais (`data.chc.ucsb.edu/products/CHIRPS/v3.0/monthly/latam/tifs/`) são baixados e amostrados na hora; a amostra por célula e mês fica em `data/raw/enso/chirps/AAAA-MM.json` (os rasters não são guardados: ~1,5 GB).
- `data/enso.json` guarda os anos classificados e as anomalias por célula; o app mostra o cartão "El Niño e La Niña".
- O análogo futuro usa a climatologia média de longo prazo e **não** inclui evento individual de El Niño ou La Niña.

## Eventos extremos (SPI-12, dias secos consecutivos, ondas de calor)

Gerado por `node scripts/05-extremos.mjs` em `data/extremos.json`, por célula da grade e por horizonte (10, 20 e 50 anos). O cartão "Eventos extremos" mostra base observada (1985–2014) e horizonte projetado, lado a lado.

- **Base observada (1985–2014):** temperatura no **NASA POWER** (reanálise MERRA-2, série diária de `T2M_MAX` e `PRECTOTCORR` no ponto central da célula; respostas em `data/raw/extremos/power/`); chuva no **CHIRPS v3.0** mensal (o mesmo cache de `data/raw/enso/chirps/` usado pelo cartão de El Niño/La Niña).
- **Projetado (2026–2035, 2041–2060, 2071–2100):** **CMIP6 MRI-ESM2-0** (r1i1p1f1), cenário **SSP5-8,5**, séries **diárias** (`day`) de `tasmax` e `pr` e mensais (`Amon`) de `pr`, via OPeNDAP do ESGF/NCI — o mesmo modelo e cenário dos análogos. Respostas diárias em cache em `data/raw/extremos/cmip6/`. A API de projeção do NASA POWER não tem dados para o Brasil (retorna ausentes), por isso o futuro usa o CMIP6.
- **SPI-12:** índice de precipitação padronizada em 12 meses (somas móveis de 12 meses; distribuição gama ajustada por mês calendário na referência 1986–2014; transformação para normal padrão). Seca severa ou extrema: SPI-12 ≤ −1,5; chuva muito acima do normal: SPI-12 ≥ +1,5. Observado com CHIRPS; projetado com CMIP6 e referência do próprio modelo em 1986–2014.
- **Dias secos consecutivos:** maior sequência do ano com chuva < 1 mm; média anual e maior sequência do período. Observado com NASA POWER; projetado com CMIP6.
- **Ondas de calor:** 3 dias ou mais consecutivos com Tmax acima do percentil 90 de 1985–2014 (janela circular de ±7 dias em torno de cada dia do ano). Observado com limiares do NASA POWER; projetado com limiares do próprio CMIP6 em 1985–2014. O cartão mostra eventos por ano, dias por ano em ondas de calor e a maior onda do período.
- A comparação observado x projetado usa fontes diferentes (NASA POWER/CHIRPS x CMIP6) e grade de ~125 km; os valores indicam direção e ordem de grandeza, não previsão de um ano específico.

## Alerta e boletim municipal (PDF e CSV)

Gerado por `node scripts/06-alertas.mjs` em `data/alertas.json` (sem download novo: lê `data/extremos.json`, `data/municipios.json` e `data/mapa-celulas.json`). O cartão "Alerta e boletim municipal" mostra, para o município e horizonte escolhidos:

- **Nível de alerta** (Sem alerta, Atenção, Alerta, Alerta severo) e os motivos, com critérios simples e públicos:
  1. Seca: meses em seca severa ou extrema (SPI-12 ≤ −1,5) ≥ 10%, ou aumento ≥ 5 p.p. em relação a 1985–2014.
  2. Chuva extrema: meses com chuva muito acima do normal (SPI-12 ≥ +1,5) ≥ 15%, ou aumento ≥ 5 p.p.
  3. Dias secos consecutivos: média anual da maior sequência seca do ano ≥ 10 dias acima do próprio CMIP6 em 1985–2014.
  4. Ondas de calor: ≥ 15 dias por ano, ou ≥ 3 eventos por ano, acima de 1985–2014.

  O nível é o número de critérios atendidos (1 = atenção, 2 = alerta, 3 ou mais = alerta severo). Também aparece a contagem de municípios por nível no horizonte.
- **Boletim em PDF:** o botão abre a janela de impressão do navegador; escolha "Salvar como PDF". O boletim traz município, horizonte, alerta, mudanças projetadas, análogo, tabela de eventos extremos, El Niño/La Niña fortes, recomendações por tipo de risco e fontes.
- **CSV:** `geoclima-<código IBGE>-h<horizonte>.csv`, com separador `;` e BOM para Excel em português, com cabeçalho, anomalias, perfil mensal (Tmax, Tmin, chuva), análogo, eventos extremos (base, modelo-base e futuro) e El Niño/La Niña.

## Governança, LGPD, API e capacitação

- **Página de governança:** `/governanca.html` descreve papéis, rotina de manutenção, LGPD e privacidade, endpoints da API pública e fontes/licenças. O rodapé do app tem um link direto.
- **Plano de adaptação:** a aba Gestão permite editar metas, responsáveis e prazos das ações sugeridas. Os campos ficam no `localStorage` por município e horizonte e entram no PDF.
- **Capacitação:** a aba Orientações traz uma trilha curta e gera dois PDFs pela impressão do navegador: **Guia do professor** e **Material escolar**.
- **API:** no Render, os endpoints `GET /api/health`, `/api/meta`, `/api/municipios`, `/api/mapa`, `/api/mapa-vulnerabilidade` e `/api/analogos/{codigoIBGE}` respondem em JSON. No site estático, `api-local.js` reproduz as mesmas rotas no navegador.

## Comparar, exportar, plano de adaptação e ativos

O resultado agora é dividido em quatro abas para reduzir a poluição visual: **Resumo** (cidade, análogo, alerta, gráficos e lista), **Clima** (El Niño/La Niña e eventos extremos), **Gestão** (vulnerabilidade, simulação, comparação e plano de adaptação) e **Orientações** (guia, capacitação, compartilhamento e ativos no mapa). Detalhes técnicos ficam em blocos recolhíveis.

- **Comparar municípios:** até 3 municípios no mesmo horizonte e cenário, com temperatura, chuva, alerta, vulnerabilidade e análogo. O município selecionado entra primeiro.
- **XLSX:** o botão "Baixar XLSX" gera um arquivo `.xlsx` com as mesmas linhas do CSV, sem biblioteca externa.
- **Imagem PNG:** o botão "Baixar imagem" desenha um cartão-resumo em Canvas (1080×1350) para divulgação.
- **Plano de adaptação em PDF:** gerado pela impressão do navegador, com prioridades, ações, metas, responsáveis, prazos e indicadores para acompanhar. Os campos são editáveis e ficam salvos no navegador.
- **Guia no boletim:** o guia rápido em linguagem simples agora também entra no boletim em PDF.
- **Ativos no mapa:** escolas, UBS, rodovias (trechos motorway/trunk, até 300 no mapa), hidrografia e unidades de conservação do OpenStreetMap em até 20 km, com legenda e contagem. As áreas de risco (enchentes e deslizamentos) continuam sem cobertura padronizada no OpenStreetMap.
- **Fontes no rodapé:** links diretos para IBGE, ESGF/NCI, NASA POWER, CHIRPS, NOAA ONI e OpenStreetMap.

## Avaliar a chuva histórica com o UNIPLU-BR

`scripts/08-uniplu-chuva.py` (Python 3.9+) compara as séries diárias das estações do **UNIPLU-BR** (`pip install pyuniplu`; se a biblioteca não estiver instalada, o script lê os ZIPs `UF_ano` direto do HuggingFace) com o **CHIRPS v3.0** mensal da célula do município (cache em `data/raw/enso/chirps/`) e com o `modeloBase` do CMIP6 em `data/perfis.json`, no período 1985–2014.

```bash
python scripts/08-uniplu-chuva.py --codigo 5217401              # Pires do Rio (GO), padrão
python scripts/08-uniplu-chuva.py --uf SP --codigo 3550308      # outro município
```

O script calcula, por estação: média anual, viés anual e mensal contra o CHIRPS, correlação mensal e anual, anos válidos e fatores de correção por mês (CHIRPS ÷ UNIPLU). Considera mês válido com pelo menos 80% dos dias com registro e ano válido com pelo menos 10 meses; descarta estações com menos de 10 anos válidos. A saída fica em `data/raw/uniplu/avaliacao-<UF>-<codigo>.json` (fora do Git) e traz um parecer (`decisao.valeCorrigir`): viés anual mediano ≥ 10%, erro mensal mediano ≥ 15% ou correlação mensal mediana < 0,85 indicam que vale testar a correção sazonal.

## Publicar como site estático (sem Node)

A pasta `site/` contém a cópia estática (`public/` + `data/*.json` + `worker.mjs`) e `deploy.json` é o manifesto do Freebuff Sites. O `public/api-local.js` faz no navegador os mesmos cálculos da API, lendo `data/*.json`.

Site público: https://geo-clima-analogos-climaticos-9nru2v.freebuff.site

## Layout adaptativo

O CSS é mobile-first e a visualização fica em `<html data-device="mobile|tablet|desktop">`. No seletor **Visualização** do cabeçalho o usuário escolhe Automático, Celular, Tablet ou Desktop — pelo menu ou pelos desenhos de celular (verde), tablet (âmbar) e desktop (azul), que mostram qual layout está em uso; a escolha fica salva no navegador e no endereço (`?device=mobile|tablet|desktop`).

- Mobile (até 767 px no automático): coluna única, área de toque de 48 px, safe-area (notch), abas do resultado com rolagem lateral e lista de análogos em cards.
- Tablet (768–1023 px): duas colunas (mapa + painel).
- Desktop (a partir de 1024 px): painel lateral fixo, gráficos lado a lado e lista compacta; a partir de 1440 px (wide) ganha mais espaçamento.

## Instalar como aplicativo (PWA)

O site é instalável no celular (Chrome/Android e Safari/iOS) e no computador:

- `public/manifest.webmanifest`: nome, cores, `display: standalone` e ícones 192, 512 e maskable 512.
- `public/icons/`: ícones PNG gerados por `node scripts/make-icons.mjs` (sem dependências).
- `public/sw.js`: service worker que guarda a página e os ícones em cache e usa rede primeiro para `data/*.json` (offline mostra o último download).
- `public/index.html`: `theme-color`, `viewport-fit=cover`, manifest, ícone e `apple-touch-icon`.
- O registro do service worker fica em `public/app.js` (`setupPwa`) e só roda em HTTPS ou localhost.

Os arquivos do PWA precisam ser copiados também para `site/` (a pasta publicada no Freebuff Sites), como os demais.

## Publicar no Render (via GitHub)

1. Crie um repositório **público** no GitHub (ex.: `geo-clima-analogos`) na conta `AdrianoJosedeBarros`.
2. Envie este projeto:
   ```bash
   git remote add origin https://github.com/AdrianoJosedeBarros/geo-clima-analogos.git
   git push -u origin main
   ```
3. No Render: **New → Blueprint**, escolha o repositório. O Render lê `render.yaml` e cria o serviço web `geo-clima-analogos` (plano free, `node server.mjs`, health check `/api/health`).
   Alternativa sem Blueprint: **New → Web Service**, runtime Node, build `npm install`, start `node server.mjs`.
4. Os dados já vão versionados em `data/*.json` (≈2,6 MB). `data/raw/` fica fora do Git. O servidor escuta em `0.0.0.0:$PORT` quando a variável `RENDER` existe.

O plano free do Render hiberna após inatividade; a primeira visita depois disso demora alguns segundos.

## Limitações e avisos

- É **projeção climática de modelo**, não previsão meteorológica de um ano específico.
- Um único modelo (MRI-ESM2-0) e grade de ~125 km; resultados são indicativos em escala regional. Nada é extrapolado.
- Os indicadores de eventos extremos comparam observado (NASA POWER/CHIRPS) com projetado (CMIP6); diferenças entre fontes e a grade grossa entram no resultado.
- Os análogos mudam com o cenário de emissões; aqui só o cenário de altas emissões é mostrado.
