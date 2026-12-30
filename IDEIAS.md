# Ideias para o Geo Clima (backlog)

Status: itens 2, 5, 6, 8, 9, 10, 11, 12 (parcial), 13 e 14 (parcial) feitos, além de XLSX, comparação de municípios, plano de adaptação editável em PDF (metas, responsáveis e prazos), imagem PNG, abas no resultado, página de governança/LGPD/API e trilha de capacitação com guia do professor e material escolar. Os demais apenas registrados. Ordem: da que mais muda o resultado para a que só melhora a apresentação.

## Dados (maior impacto)

1. **Vários modelos do CMIP6, não só um.** Hoje o análogo vem só do MRI-ESM2-0. Uma média de 5 a 10 modelos reduz o erro e mostra o quanto eles concordam. As projeções de chuva mudam bastante de modelo para modelo.
2. **Separar a linha de base observada da projetada.** FEITO: o "clima atual" dos perfis e análogos agora vem do **NASA POWER** (reanálise MERRA-2): médias mensais observadas de T2M_MAX, T2M_MIN e PRECTOTCORR, 1985–2014, no ponto central da célula (chuva mensal = mm/dia × dias do mês). O futuro continua no CMIP6 MRI-ESM2-0 (SSP5-8,5); o CMIP6 em 1985–2014 fica em `modeloBase` para auditoria. Foram recalculados `data/perfis.json`, `data/analogos.json` e `data/vulnerabilidade.json` (ΔT de exposição). A mudança projetada (Δ) é o CMIP6 futuro menos o CMIP6 em 1985–2014 (`modeloBase`), para não misturar o viés do modelo com o sinal da mudança. Ver `scripts/02-perfis.mjs`, `scripts/03-analogos.mjs` e o README.
3. **Trabalhar em resolução menor.** A grade de ~125 km é grossa para cidades perto de serra ou litoral. Redução de escala (por exemplo, corrigir pelo relevo) melhora municípios pequenos, mas é mais trabalho.
4. **Mostrar a incerteza.** Um intervalo entre modelos (ex.: "a similaridade varia de 80% a 95%") ajuda mais do que um número único.

## Cartão de El Niño/La Niña

5. **Comparar com observações de chuva (CHIRPS).** FEITO: o cartão ENOS usa CHIRPS v3.0 (média da área da célula) para a chuva; a temperatura continua no MERRA-2 (NASA POWER). Ver `scripts/04-enso.mjs` e o README.
6. **Trocar o ONI de DJF por uma janela ou fase mais adequada.** FEITO: só eventos fortes entram na comparação — ONI ≥ +1,0 °C (El Niño) ou ≤ −1,0 °C (La Niña) por pelo menos 4 estações móveis consecutivas (~6 meses), com ano = ano do DJF em que o evento amadurece (o ano do pico, se o pico já é um DJF; senão o ano seguinte); anos neutros ou fracos ficam de fora. Ver `scripts/04-enso.mjs` e o README.

10. **Indicadores de eventos extremos (SPI-12, dias secos consecutivos, ondas de calor).** FEITO: cartão "Eventos extremos" por município e horizonte; base observada 1985–2014 com NASA POWER (série diária) e CHIRPS (SPI-12, chuva mensal), projetado com CMIP6 MRI-ESM2-0 SSP5-8,5 (séries diárias e mensais via ESGF/NCI). Ver `scripts/05-extremos.mjs`, `data/extremos.json` e o README.

## Site e uso

7. **Mapa com cor por anomalia** (ex.: quanto o análogo se desloca), não só pontos iguais.
8. **Botão "copiar link" e imagem para download.** FEITO: "Compartilhar link", "Copiar link" e "Baixar imagem" (PNG 1080×1350 gerado em Canvas, sem biblioteca externa). Ver `public/app.js` e a aba Orientações.
9. **Exportar os dados da cidade em CSV** e citar as fontes de forma mais visível no rodapé. FEITO (CSV): cartão "Alerta e boletim municipal" com botão "Baixar CSV" (cabeçalho, anomalias, perfil mensal, análogo, eventos extremos e El Niño/La Niña) e boletim em PDF pela impressão do navegador; alerta calculado por `scripts/06-alertas.mjs` em `data/alertas.json`. Copiar link, baixar imagem e fontes no rodapé também foram feitos.
11. **Alerta e boletim periódico por município.** FEITO: níveis Sem alerta, Atenção, Alerta e Alerta severo com critérios públicos sobre os indicadores extremos; ver `scripts/06-alertas.mjs`, `data/alertas.json` e o README. Próximo: envio periódico (e-mail/WhatsApp) com agendador externo.

## Itens de aplicação (a fazer)

12. **Capacitação e comunicação de risco dentro do app.** FEITO (parcial): cartão "Guia rápido: entenda e se prepare" com explicações em linguagem simples (o que muda no clima, nível de alerta com o motivo, dicas de calor, chuva forte e seca só conforme o risco projetado, como ler os números). Botões "Compartilhar link" (Web Share API, com texto-resumo e cópia como reserva), "Copiar link" e "Baixar imagem"; o guia também entra no boletim em PDF. Falta material escolar. Ver `public/index.html`, `public/app.js` e `public/style.css`.
13. **Índice de vulnerabilidade climática municipal.** FEITO: painel "Painel de governança municipal" no app, com índice de 0 a 100 (quanto maior, mais vulnerável), posição nacional, quatro dimensões (exposição climática 30%, social 25%, habitação e saneamento 25%, capacidade institucional 20%) e indicadores oficiais do IBGE Censo 2022 (rendimento domiciliar per capita, analfabetismo, envelhecimento, cor/raça, favelas, água, esgoto, lixo, paredes) e da MUNIC 2020/2021 (Plano Diretor, gestão de riscos e desastres, Conselho de Meio Ambiente, legislação ambiental). Cada indicador vira percentil nacional (a renda domiciliar per capita entra invertida: maior renda = menor vulnerabilidade); as classes Baixa, Média, Alta e Muito alta usam quartis do índice em cada horizonte. No mapa, a camada "Vulnerabilidade" colore os municípios por classe e mostra o índice no tooltip. O índice entra também no CSV, no boletim em PDF e no modal "Sobre os dados". Script: `scripts/07-vulnerabilidade.mjs`; dados: `data/vulnerabilidade.json`. Renda: IBGE Censo 2022, tabela 10295 (rendimento domiciliar nominal mensal per capita, média municipal; 5.570 de 5.571 municípios; Boa Esperança do Norte-MT sem dado no Censo). Pendências: CadÚnico e S2ID/CEMADEN por município (o portal do CadÚnico não tem download público por município e o CEMADEN/S2ID não publica tabela por município com URL estável).
14. **Mapa de ativos e territórios sensíveis.** FEITO (parcial): escolas, UBS, rodovias principais (até 300 trechos), hidrografia e unidades de conservação do OpenStreetMap em até 20 km, com legenda e contagem. Faltam áreas de risco padronizadas (enchentes e deslizamentos) e uma camada de ecossistemas/produção.
15. **Coleta comunitária no PWA.** Registro geolocalizado e offline de relatos de alagamento, seca e calor, para validar a vulnerabilidade. Atende "aplicativos para coleta de dados comunitários" e engajamento social.
16. **Painel de governança do consórcio.** Indicadores de monitoramento contínuo para os gestores acompanharem a redução de vulnerabilidade ao longo dos 48 meses (exigência de "monitoramento e avaliação de impacto").

## Próximo passo sugerido

Itens 2, 5, 6, 9 (CSV), 10, 11, 12 e 13 concluídos. Próximo: item 1 (vários modelos do CMIP6) com o item 4 (incerteza entre modelos), item 14 (camada de ecossistemas/produção) ou item 16 (painel de governança do consórcio, que pode usar este índice como linha de base).
