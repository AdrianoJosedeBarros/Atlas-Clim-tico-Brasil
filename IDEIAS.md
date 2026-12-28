# Ideias para o Geo Clima (backlog)

Status: item 5 feito; os demais apenas registrados. Ordem: da que mais muda o resultado para a que só melhora a apresentação.

## Dados (maior impacto)

1. **Vários modelos do CMIP6, não só um.** Hoje o análogo vem só do MRI-ESM2-0. Uma média de 5 a 10 modelos reduz o erro e mostra o quanto eles concordam. As projeções de chuva mudam bastante de modelo para modelo.
2. **Separar a linha de base observada da projetada.** Hoje o "clima atual" também vem do modelo. Usar observado (ERA5 ou NASA POWER) como base deixa a comparação com o futuro mais honesta. Muda os análogos; precisa recalcular tudo.
3. **Trabalhar em resolução menor.** A grade de ~125 km é grossa para cidades perto de serra ou litoral. Redução de escala (por exemplo, corrigir pelo relevo) melhora municípios pequenos, mas é mais trabalho.
4. **Mostrar a incerteza.** Um intervalo entre modelos (ex.: "a similaridade varia de 80% a 95%") ajuda mais do que um número único.

## Cartão de El Niño/La Niña

5. **Comparar com observações de chuva (CHIRPS).** FEITO: o cartão ENOS usa CHIRPS v3.0 (média da área da célula) para a chuva; a temperatura continua no MERRA-2 (NASA POWER). Ver `scripts/04-enso.mjs` e o README.
6. **Trocar o ONI de DJF por uma janela ou fase mais adequada.** Classificar o ano inteiro por DJF mistura anos de transição. Usar só anos de evento forte ou contínuo (ex.: ONI ≥ 1,0 °C por vários meses) mostraria um sinal mais claro.

## Site e uso

7. **Mapa com cor por anomalia** (ex.: quanto o análogo se desloca), não só pontos iguais.
8. **Botão "copiar link" e imagem para download.** O link de compartilhar já existe (`?m=...&h=...`); o botão e a imagem ajudam a divulgar.
9. **Exportar os dados da cidade em CSV** e citar as fontes de forma mais visível no rodapé.

## Próximo passo sugerido

Item 5 concluído. Próximo: item 1 (vários modelos do CMIP6); o item 6 (janela do ONI) é barato e pode ir junto.
