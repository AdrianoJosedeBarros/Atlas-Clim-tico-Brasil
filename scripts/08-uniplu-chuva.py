#!/usr/bin/env python3
"""Compara a chuva histórica do UNIPLU-BR com o CHIRPS (e com a base CMIP6) por município.

Objetivo: avaliar se vale corrigir a linha de base de chuva dos análogos
(data/perfis.json, base 1985–2014) usando as estações do UNIPLU-BR.

Fontes:
- UNIPLU-BR (Zenodo / HuggingFace, via biblioteca pyuniplu): séries diárias
  de chuva por estação (colunas gauge_code, datetime, rain_mm; metadados com
  city, state, network etc.);
- CHIRPS v3.0 mensal já amostrado nas células do modelo em
  data/raw/enso/chirps/AAAA-MM.json (mm/mês por célula, 1985–2014);
- base dos análogos: data/perfis.json (CMIP6 MRI-ESM2-0, 1985–2014).

Uso:
    pip install pyuniplu
    python scripts/08-uniplu-chuva.py --codigo 5217401
    python scripts/08-uniplu-chuva.py --uf SP --codigo 3550308 --ini 1985 --fim 2014

Saída: JSON com a comparação em data/raw/uniplu/avaliacao-<uf>-<codigo>.json
(obs.: a leitura do UNIPLU-BR baixa um arquivo ZIP por ano da UF; o primeiro
ano pode levar alguns segundos).
"""
import argparse
import calendar
import concurrent.futures
import json
import statistics
import sys
import unicodedata
import zipfile
from pathlib import Path

import numpy as np
import pandas as pd

ROOT = Path(__file__).resolve().parent.parent
CHIRPS_DIR = ROOT / "data" / "raw" / "enso" / "chirps"
OUT_DIR = ROOT / "data" / "raw" / "uniplu"
ZIP_DIR = OUT_DIR / "zips"
UNIPLU_URL = "https://huggingface.co/datasets/Filipeclemos/UNIPLU_BR/resolve/main/{uf}_{ano}.zip"


def norm(s):
    return (
        unicodedata.normalize("NFKD", str(s))
        .encode("ASCII", "ignore")
        .decode("utf-8")
        .upper()
        .strip()
    )


def carregar_referencias(codigo, ini, fim):
    """CHIRPS mensal da célula do município + base mensal do CMIP6 (perfis.json)."""
    municipios = json.loads((ROOT / "data" / "municipios.json").read_text(encoding="utf-8"))
    mun = next((m for m in municipios["municipios"] if m["codigo"] == codigo), None)
    if not mun:
        raise SystemExit(f"Município {codigo} não encontrado em data/municipios.json")
    mapa = json.loads((ROOT / "data" / "mapa-celulas.json").read_text(encoding="utf-8"))
    celula = mapa["celulas"].get(codigo)
    if not celula:
        raise SystemExit(f"Município {codigo} sem célula em data/mapa-celulas.json")
    perfis = json.loads((ROOT / "data" / "perfis.json").read_text(encoding="utf-8"))
    cmip6 = perfis["celulas"].get(celula, {}).get("base", {}).get("precip")

    chirps = {}
    faltando = []
    for ano in range(ini, fim + 1):
        for mes in range(1, 13):
            arq = CHIRPS_DIR / f"{ano}-{mes:02d}.json"
            if not arq.exists():
                faltando.append(arq.name)
                continue
            dado = json.loads(arq.read_text(encoding="utf-8"))
            valor = dado.get("celulas", {}).get(celula)
            if valor is not None:
                chirps[(ano, mes)] = float(valor)
    if faltando:
        print(
            f"Aviso: {len(faltando)} arquivo(s) de CHIRPS ausente(s) em {CHIRPS_DIR} "
            f"(ex.: {faltando[:3]}).",
            file=sys.stderr,
        )

    chirps_clim = {}
    for mes in range(1, 13):
        vals = [chirps[(a, mes)] for a in range(ini, fim + 1) if (a, mes) in chirps]
        if vals:
            chirps_clim[mes] = float(np.mean(vals))
    chirps_anos = {}
    for ano in range(ini, fim + 1):
        meses = [chirps[(ano, m)] for m in range(1, 13) if (ano, m) in chirps]
        if len(meses) == 12:
            chirps_anos[ano] = float(sum(meses))
    return mun, celula, chirps_clim, chirps_anos, cmip6


def _baixar_zip(uf, ano):
    """Baixa (com cache em data/raw/uniplu/zips) o ZIP UF_ano do UNIPLU-BR."""
    ZIP_DIR.mkdir(parents=True, exist_ok=True)
    arq = ZIP_DIR / f"{uf}_{ano}.zip"
    if arq.exists() and arq.stat().st_size > 0:
        return arq
    url = UNIPLU_URL.format(uf=uf, ano=ano)
    # curl costuma ser bem mais rápido que urllib/requests neste download; usa se existir.
    try:
        import subprocess
        r = subprocess.run(
            ["curl", "-sL", "--fail", "--max-time", "120", "-o", str(arq), url],
            check=False,
        )
        if r.returncode == 0 and arq.exists() and arq.stat().st_size > 0:
            return arq
    except FileNotFoundError:
        pass
    try:
        import requests
        r = requests.get(url, timeout=120)
        r.raise_for_status()
        arq.write_bytes(r.content)
    except ImportError:
        import urllib.request
        with urllib.request.urlopen(url, timeout=120) as resp:
            arq.write_bytes(resp.read())
    return arq


def _ler_zip_direto(uf, ano):
    """Lê as tabelas parquet de um ZIP UF_ano do UNIPLU-BR."""
    arq = _baixar_zip(uf, ano)
    with zipfile.ZipFile(arq) as z:
        with z.open("table_info.parquet") as f:
            info = pd.read_parquet(f)
        with z.open("table_data.parquet") as f:
            data = pd.read_parquet(f)
    return info, data


def ler_uniplu(uf, municipio, ini, fim, redes):
    """Lê o UNIPLU-BR pelo pyuniplu; se a biblioteca não estiver instalada, lê os ZIPs direto."""
    anos = list(range(ini, fim + 1))
    try:
        import pyuniplu
        res = pyuniplu.read_UNIPLU_BR([uf], anos)
        info, data = res.info, res.data
        filtrado = pyuniplu.filter_by_cities(info, data, [municipio])
        info, data = filtrado.info, filtrado.data
    except ImportError:
        print("pyuniplu não instalado; lendo os ZIPs UF_ano direto do UNIPLU-BR.", file=sys.stderr)
        # Baixa em paralelo (os ZIPs são pequenos: ~0,1–1 MB por ano).
        with concurrent.futures.ThreadPoolExecutor(max_workers=4) as ex:
            list(ex.map(lambda a: _baixar_zip(uf, a), anos))
        infos, dados = [], []
        for ano in anos:
            try:
                i_ano, d_ano = _ler_zip_direto(uf, ano)
            except Exception as e:
                print(f"  {uf}-{ano}: ignorado ({e})", file=sys.stderr)
                continue
            infos.append(i_ano)
            dados.append(d_ano)
        if not infos:
            return None, None
        info = pd.concat(infos, ignore_index=True)
        data = pd.concat(dados, ignore_index=True)
        alvo = norm(municipio)
        info = info[info["city"].map(norm) == alvo].reset_index(drop=True)

    if info is None or len(info) == 0:
        return info, data

    # filter_by_cities aceita nome parcial; restringe ao município exato.
    alvo = norm(municipio)
    info = info[info["city"].map(norm) == alvo].reset_index(drop=True)
    data = data[data["gauge_code"].isin(info["gauge_code"])].reset_index(drop=True)

    if redes and "network" in info.columns:
        alvo_redes = {norm(r) for r in redes}
        info = info[info["network"].map(norm).isin(alvo_redes)].reset_index(drop=True)
        data = data[data["gauge_code"].isin(info["gauge_code"])].reset_index(drop=True)

    info = info.drop_duplicates(subset=["gauge_code"]).reset_index(drop=True)
    return info, data


def resumo_estacao(data_estacao, chirps_clim, chirps_anos, cmip6, ini, fim, min_meses, cobertura):
    """Totais mensais e anuais válidos de uma estação.

    Mês válido: pelo menos `cobertura` (padrão 80%) dos dias do mês com registro.
    Ano válido: pelo menos `min_meses` meses válidos.
    """
    d = data_estacao.copy()
    d["datetime"] = pd.to_datetime(d["datetime"], errors="coerce")
    d["rain_mm"] = pd.to_numeric(d["rain_mm"], errors="coerce")
    d = d.dropna(subset=["datetime", "rain_mm"])
    d = d[(d["datetime"].dt.year >= ini) & (d["datetime"].dt.year <= fim)]
    if d.empty:
        return None

    d["ano"] = d["datetime"].dt.year
    d["mes"] = d["datetime"].dt.month
    # Dias esperados por (ano, mes).
    dim = {(a, m): calendar.monthrange(a, m)[1] for a in range(ini, fim + 1) for m in range(1, 13)}
    g = d.groupby(["ano", "mes"], as_index=False).agg(mm=("rain_mm", "sum"), dias=("rain_mm", "size"))
    g["esperado"] = [dim[(a, m)] for a, m in zip(g["ano"], g["mes"])]
    g["cobertura"] = g["dias"] / g["esperado"]
    mensal_valido = g[g["cobertura"] >= cobertura].copy()
    if mensal_valido.empty:
        return None

    anual = (
        mensal_valido.groupby("ano", as_index=False)
        .agg(mm=("mm", "sum"), meses=("mm", "size"))
    )
    anual = anual[anual["meses"] >= min_meses]
    if anual.empty:
        return None

    # Climatologia mensal da estação (média dos anos válidos; NaN se o mês não tem dado).
    clim = {}
    for mes in range(1, 13):
        vals = mensal_valido[mensal_valido["mes"] == mes]["mm"].tolist()
        clim[mes] = float(np.mean(vals)) if vals else None

    anos_ok = [int(a) for a in anual["ano"].tolist()]
    comuns = [a for a in anos_ok if a in chirps_anos]

    def pearson(xs, ys):
        if len(xs) < 3:
            return None
        x = np.asarray(xs, dtype=float)
        y = np.asarray(ys, dtype=float)
        if x.std() == 0 or y.std() == 0:
            return None
        return float(np.corrcoef(x, y)[0, 1])

    # Viés mensal (%) contra CHIRPS: meses com CHIRPS >= 5 mm.
    vies_mensal = []
    for mes in range(1, 13):
        ref = chirps_clim.get(mes)
        val = clim.get(mes)
        if ref is not None and val is not None and ref >= 5:
            vies_mensal.append(((val - ref) / ref) * 100.0)

    # Viés anual (%) nos anos comuns.
    vies_anual = []
    for a in comuns:
        ref = chirps_anos[a]
        val = float(anual.loc[anual["ano"] == a, "mm"].iloc[0])
        if ref > 0:
            vies_anual.append(((val - ref) / ref) * 100.0)

    # Correlação mensal (12 meses) e anual (anos comuns).
    pares_mes = [(clim[m], chirps_clim[m]) for m in range(1, 13) if clim.get(m) is not None and chirps_clim.get(m) is not None]
    r_mensal = pearson([p[0] for p in pares_mes], [p[1] for p in pares_mes])
    r_anual = pearson(
        [float(anual.loc[anual["ano"] == a, "mm"].iloc[0]) for a in comuns],
        [chirps_anos[a] for a in comuns],
    )

    media_anual_un = float(anual["mm"].mean())
    chirps_media_comuns = (
        float(np.mean([chirps_anos[a] for a in comuns])) if comuns else None
    )

    return {
        "climatologiaMensal": clim,
        "anosValidos": anos_ok,
        "mesesValidos": int(len(mensal_valido)),
        "mediaAnualUniplu": round(media_anual_un, 1),
        "mediaAnualChirps": None if chirps_media_comuns is None else round(chirps_media_comuns, 1),
        "viesAnualPct": None if not vies_anual else round(float(np.mean(vies_anual)), 1),
        "viesMensalMedioPct": None if not vies_mensal else round(float(np.mean(vies_mensal)), 1),
        "viesMensalAbsMedioPct": None if not vies_mensal else round(float(np.mean(np.abs(vies_mensal))), 1),
        "correlacaoMensal": None if r_mensal is None else round(r_mensal, 3),
        "correlacaoAnual": None if r_anual is None else round(r_anual, 3),
        "anosComunsChirps": comuns,
        "fatoresCorrecaoMes": {
            str(m): (
                round(chirps_clim[m] / clim[m], 3)
                if clim.get(m) is not None and clim[m] >= 1 and m in chirps_clim
                else None
            )
            for m in range(1, 13)
        },
    }


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--uf", default="GO", help="UF do município (padrão: GO)")
    ap.add_argument("--codigo", default="5217401", help="Código IBGE do município (padrão: 5217401, Pires do Rio-GO)")
    ap.add_argument("--ini", type=int, default=1985)
    ap.add_argument("--fim", type=int, default=2014)
    ap.add_argument("--min-anos", type=int, default=10, help="Mínimo de anos válidos por estação (padrão: 10)")
    ap.add_argument("--min-meses", type=int, default=10, help="Mínimo de meses válidos por ano (padrão: 10)")
    ap.add_argument("--cobertura", type=float, default=0.8, help="Fração mínima de dias do mês com registro (padrão: 0,8)")
    ap.add_argument("--redes", default="", help="Redes/operadores separados por vírgula (ex.: CEMADEN). Vazio = todas")
    ap.add_argument("--saida", default="", help="Arquivo JSON de saída")
    args = ap.parse_args()

    mun, celula, chirps_clim, chirps_anos, cmip6 = carregar_referencias(args.codigo, args.ini, args.fim)
    if not chirps_clim:
        raise SystemExit("Sem dados de CHIRPS em cache para o período. Rode antes o script 04-enso.mjs.")
    if args.uf.upper() != mun["uf"]:
        print(f"Aviso: UF informada ({args.uf}) difere da UF do município ({mun['uf']}).", file=sys.stderr)

    print(f"Município: {mun['nome']} — {mun['uf']} ({mun['codigo']}) · célula {celula}")
    print(f"Período: {args.ini}–{args.fim} · CHIRPS médio anual {sum(chirps_clim.values()):.1f} mm")
    if cmip6:
        print(f"Base dos análogos (CMIP6): médio anual {sum(cmip6):.1f} mm")

    redes = [r.strip() for r in args.redes.split(",") if r.strip()]
    info, data = ler_uniplu(args.uf.upper(), mun["nome"], args.ini, args.fim, redes)
    if info is None or len(info) == 0 or data is None or len(data) == 0:
        raise SystemExit(f"Nenhuma estação do UNIPLU-BR encontrada para {mun['nome']} ({mun['uf']}).")

    estacoes = []
    for _, row in info.iterrows():
        cod = row["gauge_code"]
        sub = data[data["gauge_code"] == cod]
        r = resumo_estacao(sub, chirps_clim, chirps_anos, cmip6, args.ini, args.fim, args.min_meses, args.cobertura)
        if not r:
            continue
        r.update({
            "gaugeCode": str(cod),
            "rede": None if "network" not in info.columns else row.get("network"),
            "responsavel": None if "responsible" not in info.columns else row.get("responsible"),
            "lat": None if "lat" not in info.columns else row.get("lat"),
            "long": None if "long" not in info.columns else row.get("long"),
        })
        if len(r["anosValidos"]) < args.min_anos:
            continue
        estacoes.append(r)

    estacoes.sort(key=lambda e: (-len(e["anosValidos"]), e["gaugeCode"]))

    def mediana(campo):
        vals = [e[campo] for e in estacoes if e.get(campo) is not None]
        return round(statistics.median(vals), 1) if vals else None

    resumo = {
        "estacoesEncontradas": int(len(info)),
        "estacoesComSerieValida": len(estacoes),
        "medianaViesAnualPct": mediana("viesAnualPct"),
        "medianaViesMensalAbsPct": mediana("viesMensalAbsMedioPct"),
        "medianaCorrelacaoMensal": mediana("correlacaoMensal"),
        "medianaCorrelacaoAnual": mediana("correlacaoAnual"),
        "chirpsMediaAnual": round(sum(chirps_clim.values()), 1),
        "cmip6MediaAnual": None if not cmip6 else round(sum(cmip6), 1),
    }

    # Critério de decisão (simples e explícito).
    vies_min = 10.0
    vies_mes_min = 15.0
    corr_min = 0.85
    motivos = []
    if resumo["medianaViesAnualPct"] is not None and abs(resumo["medianaViesAnualPct"]) >= vies_min:
        motivos.append(
            f"viés anual mediano das estações vs CHIRPS = {resumo['medianaViesAnualPct']:+.1f}% (|viés| ≥ {vies_min:.0f}%)"
        )
    if resumo["medianaViesMensalAbsPct"] is not None and resumo["medianaViesMensalAbsPct"] >= vies_mes_min:
        motivos.append(
            f"erro absoluto mensal mediano = {resumo['medianaViesMensalAbsPct']:.1f}% (≥ {vies_mes_min:.0f}%)"
        )
    if resumo["medianaCorrelacaoMensal"] is not None and resumo["medianaCorrelacaoMensal"] < corr_min:
        motivos.append(
            f"correlação mensal mediana = {resumo['medianaCorrelacaoMensal']:.2f} (< {corr_min:.2f})"
        )
    vale = len(estacoes) > 0 and bool(motivos)
    if len(estacoes) == 0:
        parecer = "sem estação com série suficiente no período; não dá para avaliar correção"
    elif vale:
        parecer = "há indício de viés relevante: vale testar correção sazonal da chuva observada (fatores por mês nas estações)"
    else:
        parecer = "viés baixo entre UNIPLU-BR e CHIRPS: correção da linha de base não se justifica pelos dados atuais"

    saida = {
        "geradoEm": pd.Timestamp.now("UTC").isoformat(),
        "municipio": {"codigo": mun["codigo"], "nome": mun["nome"], "uf": mun["uf"], "celula": celula},
        "periodo": {"ini": args.ini, "fim": args.fim},
        "fontes": [
            "UNIPLU-BR (estações pluviométricas; via pyuniplu / HuggingFace Filipeclemos/UNIPLU_BR)",
            "CHIRPS v3.0 mensal por célula (data/raw/enso/chirps)",
            "CMIP6 MRI-ESM2-0 base 1985–2014 (data/perfis.json)",
        ],
        "criterio": {
            "viesAnualMinPct": vies_min,
            "erroMensalMinPct": vies_mes_min,
            "correlacaoMensalMin": corr_min,
            "minAnosPorEstacao": args.min_anos,
            "minMesesPorAno": args.min_meses,
            "coberturaDiaMin": args.cobertura,
        },
        "chirpsClimatologiaMensal": {str(m): round(chirps_clim.get(m, 0), 1) for m in range(1, 13)},
        "cmip6BaseMensal": None if not cmip6 else {str(m + 1): round(v, 1) for m, v in enumerate(cmip6)},
        "resumo": resumo,
        "decisao": {"valeCorrigir": bool(vale), "motivos": motivos, "parecer": parecer},
        "estacoes": estacoes,
    }

    saida_path = Path(args.saida) if args.saida else OUT_DIR / f"avaliacao-{mun['uf']}-{mun['codigo']}.json"
    saida_path.parent.mkdir(parents=True, exist_ok=True)
    saida_path.write_text(json.dumps(saida, ensure_ascii=False, indent=2), encoding="utf-8")

    print(
        f"\nEstações: {resumo['estacoesEncontradas']} no município · {resumo['estacoesComSerieValida']} com série válida"
    )
    for e in estacoes[:10]:
        print(
            f"  {e['gaugeCode']} ({e['rede']}): {len(e['anosValidos'])} anos · "
            f"média {e['mediaAnualUniplu']} mm vs CHIRPS {e['mediaAnualChirps']} mm · "
            f"viés {e['viesAnualPct']}% · r mensal {e['correlacaoMensal']} · r anual {e['correlacaoAnual']}"
        )
    print(f"Resumo: {json.dumps(resumo, ensure_ascii=False)}")
    print(f"Decisão: {parecer}")
    print(f"Saída: {saida_path}")


if __name__ == "__main__":
    if hasattr(sys.stdout, "reconfigure"):
        try:
            sys.stdout.reconfigure(encoding="utf-8")
            sys.stderr.reconfigure(encoding="utf-8")
        except Exception:
            pass
    main()
