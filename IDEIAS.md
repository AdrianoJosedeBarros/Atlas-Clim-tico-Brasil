# Ideias para o Geo Clima (backlog)

Status: itens 5, 6, 9 (exportar CSV), 10 (eventos extremos), 11 (alerta/boletim), 12 (capacitação e comunicação de risco) e 13 (painel de governança com índice de vulnerabilidade) feitos. Os demais apenas registrados. Ordem: da que mais muda o resultado para a que só melhora a apresentação.

## Dados (maior impacto)

1. **Vários modelos do CMIP6, não só um.** Hoje o análogo vem só do MRI-ESM2-0. Uma média de 5 a 10 modelos reduz o erro e mostra o quanto eles concordam. As projeções de chuva mudam bastante de modelo para modelo.
2. **Separar a linha de base observada da projetada.** Hoje o "clima atual" também vem do modelo. Usar observado (ERA5 ou NASA POWER) como base deixa a comparação com o futuro mais honesta. Muda os análogos; precisa recalcular tudo.
3. **Trabalhar em resolução menor.** A grade de ~125 km é grossa para cidades perto de serra ou litoral. Redução de escala (por exemplo, corrigir pelo relevo) melhora municípios pequenos, mas é mais trabalho.
4. **Mostrar a incerteza.** Um intervalo entre modelos (ex.: "a similaridade varia de 80% a 95%") ajuda mais do que um número único.

## Cartão de El Niño/La Niña

5. **Comparar com observações de chuva (CHIRPS).** FEITO: o cartão ENOS usa CHIRPS v3.0 (média da área da célula) para a chuva; a temperatura continua no MERRA-2 (NASA POWER). Ver `scripts/04-enso.mjs` e o README.
6. **Trocar o ONI de DJF por uma janela ou fase mais adequada.** FEITO: só eventos fortes entram na comparação — ONI ≥ +1,0 °C (El Niño) ou ≤ −1,0 °C (La Niña) por pelo menos 4 estações móveis consecutivas (~6 meses), com ano = ano do DJF em que o evento amadurece (o ano do pico, se o pico já é um DJF; senão o ano seguinte); anos neutros ou fracos ficam de fora. Ver `scripts/04-enso.mjs` e o README.

10. **Indicadores de eventos extremos (SPI-12, dias secos consecutivos, ondas de calor).** FEITO: cartão "Eventos extremos" por município e horizonte; base observada 1985–2014 com NASA POWER (série diária) e CHIRPS (SPI-12, chuva mensal), projetado com CMIP6 MRI-ESM2-0 SSP5-8,5 (séries diárias e mensais via ESGF/NCI). Ver `scripts/05-extremos.mjs`, `data/extremos.json` e o README.

## Site e uso

7. **Mapa com cor por anomalia** (ex.: quanto o análogo se desloca), não só pontos iguais.
8. **Botão "copiar link" e imagem para download.** O link de compartilhar já existe (`?m=...&h=...`); o botão e a imagem ajudam a divulgar.
9. **Exportar os dados da cidade em CSV** e citar as fontes de forma mais visível no rodapé. FEITO (CSV): cartão "Alerta e boletim municipal" com botão "Baixar CSV" (cabeçalho, anomalias, perfil mensal, análogo, eventos extremos e El Niño/La Niña) e boletim em PDF pela impressão do navegador; alerta calculado por `scripts/06-alertas.mjs` em `data/alertas.json`. Falta o botão de copiar link/imagem e destacar fontes no rodapé.
11. **Alerta e boletim periódico por município.** FEITO: níveis Sem alerta, Atenção, Alerta e Alerta severo com critérios públicos sobre os indicadores extremos; ver `scripts/06-alertas.mjs`, `data/alertas.json` e o README. Próximo: envio periódico (e-mail/WhatsApp) com agendador externo.

## Itens de aplicação (a fazer)

12. **Capacitação e comunicação de risco dentro do app.** FEITO (parcial): cartão "Guia rápido: entenda e se prepare" com explicações em linguagem simples (o que muda no clima, nível de alerta com o motivo, dicas de calor, chuva forte e seca só conforme o risco projetado, como ler os números). Botões "Compartilhar link" (Web Share API, com texto-resumo e cópia como reserva) e "Copiar link"; o link compartilhado leva município e horizonte e não força a visualização do aparelho. Falta imagem para download, material escolar e incluir o guia no boletim impresso. Ver `public/index.html`, `public/app.js` e `public/style.css`.
13. **Índice de vulnerabilidade climática municipal.** FEITO: painel "Painel de governança municipal" no app, com índice de 0 a 100 (quanto maior, mais vulnerável), posição nacional, quatro dimensões (exposição climática 30%, social 25%, habitação e saneamento 25%, capacidade institucional 20%) e indicadores oficiais do IBGE Censo 2022 (rendimento domiciliar per capita, analfabetismo, envelhecimento, cor/raça, favelas, água, esgoto, lixo, paredes) e da MUNIC 2020/2021 (Plano Diretor, gestão de riscos e desastres, Conselho de Meio Ambiente, legislação ambiental). Cada indicador vira percentil nacional (a renda domiciliar per capita entra invertida: maior renda = menor vulnerabilidade); as classes Baixa, Média, Alta e Muito alta usam quartis do índice em cada horizonte. No mapa, a camada "Vulnerabilidade" colore os municípios por classe e mostra o índice no tooltip. O índice entra também no CSV, no boletim em PDF e no modal "Sobre os dados". Script: `scripts/07-vulnerabilidade.mjs`; dados: `data/vulnerabilidade.json`. Renda: IBGE Censo 2022, tabela 10295 (rendimento domiciliar nominal mensal per capita, média municipal; 5.570 de 5.571 municípios; Boa Esperança do Norte-MT sem dado no Censo). Pendências: CadÚnico e S2ID/CEMADEN por município (o portal do CadÚnico não tem download público por município e o CEMADEN/S2ID não publica tabela por município com URL estável).
14. **Mapa de ativos e territórios sensíveis.** Escolas, UBS, rodovias, unidades de conservação, áreas de risco e rede hidrológica (dados públicos), cruzados com as anomalias. Atende "infraestruturas críticas, sistemas produtivos, ecossistemas e comunidades".
15. **Coleta comunitária no PWA.** Registro geolocalizado e offline de relatos de alagamento, seca e calor, para validar a vulnerabilidade. Atende "aplicativos para coleta de dados comunitários" e engajamento social.
16. **Painel de governança do consórcio.** Indicadores de monitoramento contínuo para os gestores acompanharem a redução de vulnerabilidade ao longo dos 48 meses (exigência de "monitoramento e avaliação de impacto").

## Próximo passo sugerido

Itens 5, 6, 9 (CSV), 10, 11, 12 e 13 concluídos. Próximo: item 14 (mapa de ativos e territórios sensíveis) ou item 16 (painel de governança do consórcio, que pode usar este índice como linha de base).
