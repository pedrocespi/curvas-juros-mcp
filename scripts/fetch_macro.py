#!/usr/bin/env python3
"""
Baixa dados macro: BCB SGS (Selic, CDI, IPCA, USD) e FRED (UST10Y).
Cache de 1h — não rebaixa se recente.
"""

import os
import sys
from datetime import datetime, date, timedelta
from io import StringIO

try:
    import requests
    import pandas as pd
except ImportError:
    print("Instalar: pip install requests pandas pyarrow --break-system-packages")
    sys.exit(1)

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
REPO_ROOT = os.path.dirname(SCRIPT_DIR)
MACRO_DIR = os.path.join(REPO_ROOT, "portfolio", "data", "macro")

CACHE_MAX_AGE_HOURS = 1.0

# BCB SGS series codes
BCB_SERIES = {
    "selic": 432,
    "cdi": 12,
    "ipca_mensal": 433,
    "usd_brl": 1,
    "ipca_12m": 13522,
    "ipca_index": 1625,
}

# FRED series IDs
FRED_SERIES = {
    "ust10y": "DGS10",
}


def cache_is_fresh(path: str) -> bool:
    if not os.path.exists(path):
        return False
    age_h = (datetime.now() - datetime.fromtimestamp(os.path.getmtime(path))).total_seconds() / 3600
    return age_h < CACHE_MAX_AGE_HOURS


def fetch_bcb(name: str, serie_id: int, years: int = 3) -> bool:
    out_path = os.path.join(MACRO_DIR, f"{name}.parquet")
    if cache_is_fresh(out_path):
        print(f"  BCB/{name} (série {serie_id}): cache fresco — pulando")
        return True

    end = date.today()
    start = end - timedelta(days=years * 365)
    url = (
        f"https://api.bcb.gov.br/dados/serie/bcdata.sgs.{serie_id}/dados"
        f"?formato=json"
        f"&dataInicial={start.strftime('%d/%m/%Y')}"
        f"&dataFinal={end.strftime('%d/%m/%Y')}"
    )

    try:
        print(f"  BCB/{name} (série {serie_id}):", end=" ", flush=True)
        resp = requests.get(url, timeout=20)
        resp.raise_for_status()
        data = resp.json()

        df = pd.DataFrame(data)
        df["date"] = pd.to_datetime(df["data"], format="%d/%m/%Y")
        df["value"] = pd.to_numeric(df["valor"], errors="coerce")
        df = df[["date", "value"]].dropna().set_index("date").sort_index()

        os.makedirs(MACRO_DIR, exist_ok=True)
        df.to_parquet(out_path)
        print(f"OK ({len(df)} obs, último: {df.index[-1].date()})")
        return True

    except Exception as e:
        print(f"FALHA — {e}")
        return False


def fetch_fred(name: str, series_id: str, years: int = 3) -> bool:
    out_path = os.path.join(MACRO_DIR, f"{name}.parquet")
    if cache_is_fresh(out_path):
        print(f"  FRED/{name} ({series_id}): cache fresco — pulando")
        return True

    end = date.today()
    start = end - timedelta(days=years * 365)

    url = (
        f"https://fred.stlouisfed.org/graph/fredgraph.csv"
        f"?id={series_id}"
        f"&cosd={start.isoformat()}"
        f"&coed={end.isoformat()}"
    )

    try:
        print(f"  FRED/{name} ({series_id}):", end=" ", flush=True)
        headers = {"User-Agent": "portfolio-analytics/1.0 (personal research)"}
        resp = requests.get(url, headers=headers, timeout=20)
        resp.raise_for_status()

        df = pd.read_csv(StringIO(resp.text))
        df.columns = ["date", "value"]
        df["date"] = pd.to_datetime(df["date"])
        df["value"] = pd.to_numeric(df["value"], errors="coerce")
        df = df.dropna().set_index("date").sort_index()

        os.makedirs(MACRO_DIR, exist_ok=True)
        df.to_parquet(out_path)
        print(f"OK ({len(df)} obs, último: {df.index[-1].date()})")
        return True

    except Exception as e:
        print(f"FALHA — {e}")
        return False


def main():
    print("Baixando dados macro:")
    failures = []

    for name, serie_id in BCB_SERIES.items():
        if not fetch_bcb(name, serie_id):
            failures.append(f"BCB/{name}")

    for name, series_id in FRED_SERIES.items():
        if not fetch_fred(name, series_id):
            failures.append(f"FRED/{name}")

    print()
    if failures:
        print(f"FALHAS: {', '.join(failures)}")
        sys.exit(1)
    else:
        print("Sucesso: todos os dados macro baixados.")


if __name__ == "__main__":
    main()
