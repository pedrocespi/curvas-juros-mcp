#!/usr/bin/env python3
"""
Filtros técnicos para /ideas. Recebe lista de tickers como argumento.
Ordem de filtros: liquidez → técnico.
Solvência/valuation/mecanismo causal = análise manual obrigatória (não automatizável).
Output: JSON com aprovados/reprovados e motivo de rejeição.
"""

import json
import os
import sys
import argparse
from datetime import date

try:
    import pandas as pd
    import numpy as np
    import yfinance as yf
except ImportError:
    print("Instalar: pip install yfinance pandas numpy pyarrow --break-system-packages")
    sys.exit(1)

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
REPO_ROOT = os.path.dirname(SCRIPT_DIR)
PRICES_DIR = os.path.join(REPO_ROOT, "portfolio", "data", "prices")

DAYS_6M = 126
DAYS_12M = 252
DAYS_1M = 21


def get_series(ticker: str) -> pd.Series | None:
    safe = ticker.replace("=", "_").replace("/", "_")
    path = os.path.join(PRICES_DIR, f"{safe}.parquet")
    if os.path.exists(path):
        return pd.read_parquet(path)["close"]

    try:
        df = yf.download(ticker, period="2y", auto_adjust=True, progress=False)
        if df.empty:
            return None
        if isinstance(df.columns, pd.MultiIndex):
            df.columns = df.columns.get_level_values(0)
        s = df["Close"].dropna()
        s.index = pd.to_datetime(s.index)
        return s
    except Exception:
        return None


def momentum_12_1(prices: pd.Series) -> float | None:
    """P(t-21) / P(t-252) − 1. Retorna None se histórico insuficiente."""
    if len(prices) < DAYS_12M + 5:
        return None
    p1m = float(prices.iloc[-DAYS_1M])
    p12m = float(prices.iloc[-DAYS_12M])
    if p12m == 0:
        return None
    return p1m / p12m - 1


def rs_6m(asset: pd.Series, bench: pd.Series) -> float | None:
    """Retorno 6m ativo − retorno 6m benchmark."""
    if len(asset) < DAYS_6M or (bench is not None and len(bench) < DAYS_6M):
        return None
    ret_a = float(asset.iloc[-1]) / float(asset.iloc[-DAYS_6M]) - 1
    if bench is None:
        return ret_a
    ret_b = float(bench.iloc[-1]) / float(bench.iloc[-DAYS_6M]) - 1
    return ret_a - ret_b


def trend_state(prices: pd.Series) -> dict:
    """Estado de tendência: preço vs MM200, MM50 vs MM200. Estado, não gatilho."""
    if len(prices) < 200:
        return {
            "above_mm200": None,
            "mm50_above_mm200": None,
            "current": None,
            "mm200": None,
            "mm50": None,
            "flag": f"Menos de 200 pregões ({len(prices)} disponíveis)",
        }
    mm50 = float(prices.tail(50).mean())
    mm200 = float(prices.tail(200).mean())
    current = float(prices.iloc[-1])
    return {
        "above_mm200": current > mm200,
        "mm50_above_mm200": mm50 > mm200,
        "current": round(current, 4),
        "mm200": round(mm200, 4),
        "mm50": round(mm50, 4),
        "flag": None,
    }


def screen_one(ticker: str, bench: pd.Series | None) -> dict:
    prices = get_series(ticker)
    if prices is None:
        return {
            "ticker": ticker,
            "passed": False,
            "rejection_reason": "Dados não disponíveis",
            "metrics": {},
        }

    rejections: list[str] = []
    metrics: dict = {}

    # --- Momentum 12-1 ---
    mom = momentum_12_1(prices)
    metrics["momentum_12_1_pct"] = round(mom * 100, 2) if mom is not None else None
    if mom is None:
        rejections.append(f"Histórico insuficiente para momentum 12-1 (precisa ≥252 pregões, tem {len(prices)})")
    elif mom < 0:
        rejections.append(f"Momentum 12-1 negativo ({mom*100:.1f}%)")

    # --- RS 6m ---
    rs = rs_6m(prices, bench)
    metrics["rs_6m_vs_bench_pct"] = round(rs * 100, 2) if rs is not None else None

    # --- Trend (preço vs MM200) ---
    trend = trend_state(prices)
    metrics["trend"] = trend
    if trend["above_mm200"] is False:
        rejections.append(
            f"Preço abaixo da MM200 ({trend['current']:.2f} < {trend['mm200']:.2f})"
        )
    elif trend["above_mm200"] is None:
        rejections.append(trend.get("flag", "MM200 não calculável"))

    passed = len(rejections) == 0
    return {
        "ticker": ticker,
        "passed": passed,
        "rejection_reason": "; ".join(rejections) if rejections else None,
        "metrics": metrics,
    }


BIASES = [
    "Sobrevivência: screening em dados de tickers vivos ignora os mortos da mesma tese",
    "SEO/pump: tickers oriundos de busca web têm viés de seleção — priorizar filings sobre artigos",
    "Look-ahead: filtros calculados com dados disponíveis até hoje",
]


def main():
    parser = argparse.ArgumentParser(description="Filtros técnicos para candidatos de /ideas")
    parser.add_argument("tickers", nargs="+", help="Tickers a filtrar")
    parser.add_argument("--benchmark", default="SPY", help="Benchmark para RS 6m (padrão: SPY)")
    args = parser.parse_args()

    bench = get_series(args.benchmark)
    if bench is None:
        print(f"[AVISO] Benchmark {args.benchmark} não disponível; RS 6m calculado sem benchmark", file=sys.stderr)

    results = [screen_one(t, bench) for t in args.tickers]

    approved = [r for r in results if r["passed"]]
    rejected = [r for r in results if not r["passed"]]

    output = {
        "asof": date.today().isoformat(),
        "benchmark_used": args.benchmark,
        "universe_size": len(results),
        "passed": len(approved),
        "failed": len(rejected),
        "approved": approved,
        "rejected": rejected,
        "biases_declared": BIASES,
        "note": (
            "Filtros técnicos eliminam candidatos — não rankeiam. "
            "Solvência, valuation e coerência causal são análise manual obrigatória."
        ),
    }

    print(json.dumps(output, indent=2, default=str))


if __name__ == "__main__":
    main()
