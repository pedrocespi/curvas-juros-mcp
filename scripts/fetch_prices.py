#!/usr/bin/env python3
"""
Baixa preços ajustados via yfinance e salva em parquet.
Nunca interpola dados faltantes — falha é reportada e o script retorna exit 1.
"""

import json
import os
import sys
import argparse
from datetime import datetime, timedelta
import warnings

warnings.filterwarnings("ignore")

try:
    import yfinance as yf
    import pandas as pd
except ImportError:
    print("Instalar: pip install yfinance pandas pyarrow --break-system-packages")
    sys.exit(1)

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
REPO_ROOT = os.path.dirname(SCRIPT_DIR)
PRICES_DIR = os.path.join(REPO_ROOT, "portfolio", "data", "prices")
POSITIONS_FILE = os.path.join(REPO_ROOT, "portfolio", "positions.json")

# Benchmarks e câmbio sempre baixados
ALWAYS_DOWNLOAD = ["SPY", "BOVA11.SA", "BRL=X"]


def load_liquid_tickers() -> list[str]:
    with open(POSITIONS_FILE) as f:
        portfolio = json.load(f)
    tickers = []
    for pos in portfolio["positions"]:
        if not pos.get("liquid", False):
            continue
        ticker = pos["ticker"]
        currency = pos.get("currency", "USD")
        if currency == "BRL" and not ticker.endswith(".SA"):
            ticker = ticker + ".SA"
        tickers.append(ticker)
    return tickers


def download_ticker(ticker: str, period_years: int = 2, force: bool = False) -> bool:
    safe_name = ticker.replace("=", "_").replace("/", "_")
    out_path = os.path.join(PRICES_DIR, f"{safe_name}.parquet")

    if not force and os.path.exists(out_path):
        age_h = (datetime.now() - datetime.fromtimestamp(os.path.getmtime(out_path))).total_seconds() / 3600
        if age_h < 4:
            print(f"  {ticker}: cache com {age_h:.1f}h — pulando (use --force para redownload)")
            return True

    end = datetime.now()
    start = end - timedelta(days=period_years * 365 + 60)

    try:
        print(f"  {ticker}: baixando {start.date()} → {end.date()} ...", end=" ", flush=True)
        df = yf.download(
            ticker,
            start=start.strftime("%Y-%m-%d"),
            end=end.strftime("%Y-%m-%d"),
            auto_adjust=True,
            progress=False,
        )

        if df.empty:
            print("FALHA — DataFrame vazio")
            return False

        if isinstance(df.columns, pd.MultiIndex):
            df.columns = df.columns.get_level_values(0)

        df = df[["Close"]].dropna()
        df.index = pd.to_datetime(df.index)
        df.index.name = "date"
        df.columns = ["close"]

        os.makedirs(PRICES_DIR, exist_ok=True)
        df.to_parquet(out_path)
        print(f"OK ({len(df)} pregões, último: {df.index[-1].date()})")
        return True

    except Exception as e:
        print(f"FALHA — {e}")
        return False


def main():
    parser = argparse.ArgumentParser(description="Baixa preços via yfinance")
    parser.add_argument("--force", action="store_true", help="Força redownload mesmo com cache recente")
    parser.add_argument("--years", type=int, default=2, help="Anos de histórico (padrão: 2)")
    parser.add_argument("tickers", nargs="*", help="Tickers específicos (padrão: todos do positions.json)")
    args = parser.parse_args()

    if args.tickers:
        tickers = args.tickers
    else:
        tickers = load_liquid_tickers()
        tickers = list(dict.fromkeys(tickers + ALWAYS_DOWNLOAD))

    print(f"Baixando {len(tickers)} tickers (force={args.force}, years={args.years}):")
    failures = []
    for ticker in tickers:
        ok = download_ticker(ticker, period_years=args.years, force=args.force)
        if not ok:
            failures.append(ticker)

    print()
    if failures:
        print(f"FALHAS ({len(failures)}): {', '.join(failures)}")
        print("Dados faltantes NÃO foram interpolados.")
        sys.exit(1)
    else:
        print(f"Sucesso: {len(tickers)} tickers baixados.")


if __name__ == "__main__":
    main()
