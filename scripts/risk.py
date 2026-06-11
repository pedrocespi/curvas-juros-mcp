#!/usr/bin/env python3
"""
Calcula métricas de risco: beta 252d, vol 90d, beta de juros, correlação, drawdown.
Todo número reportado inclui janela, benchmark e R² (quando regressão).
Nunca interpola dados — falha limpa se parquet não existe.
Output: JSON em stdout + salva portfolio/data/risk_metrics.json
"""

import json
import os
import sys
from datetime import date

try:
    import pandas as pd
    import numpy as np
    import statsmodels.api as sm
except ImportError:
    print("Instalar: pip install pandas numpy statsmodels pyarrow --break-system-packages")
    sys.exit(1)

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
REPO_ROOT = os.path.dirname(SCRIPT_DIR)
PRICES_DIR = os.path.join(REPO_ROOT, "portfolio", "data", "prices")
MACRO_DIR = os.path.join(REPO_ROOT, "portfolio", "data", "macro")
POSITIONS_FILE = os.path.join(REPO_ROOT, "portfolio", "positions.json")
OUTPUT_FILE = os.path.join(REPO_ROOT, "portfolio", "data", "risk_metrics.json")

MIN_BETA_DAYS = 120
VOL_WINDOW = 90
R2_THRESHOLD = 0.10
RATE_WEEKS = 104  # ~2 anos semanais


def load_price_series(ticker: str) -> pd.Series | None:
    safe = ticker.replace("=", "_").replace("/", "_")
    path = os.path.join(PRICES_DIR, f"{safe}.parquet")
    if not os.path.exists(path):
        print(f"[AVISO] Parquet não encontrado: {path}", file=sys.stderr)
        return None
    return pd.read_parquet(path)["close"]


def load_macro_series(name: str) -> pd.Series | None:
    path = os.path.join(MACRO_DIR, f"{name}.parquet")
    if not os.path.exists(path):
        print(f"[AVISO] Macro não encontrado: {name}.parquet", file=sys.stderr)
        return None
    return pd.read_parquet(path)["value"]


def daily_returns(prices: pd.Series) -> pd.Series:
    return prices.pct_change().dropna()


def compute_beta(asset_ret: pd.Series, bench_ret: pd.Series, window: int = 252) -> dict:
    combined = pd.concat([asset_ret, bench_ret], axis=1).dropna()
    combined.columns = ["asset", "bench"]
    combined = combined.tail(window)
    n = len(combined)

    if n < MIN_BETA_DAYS:
        return {
            "beta": None,
            "r2": None,
            "window_days": n,
            "flag": f"JANELA CURTA — {n} pregões (mínimo {MIN_BETA_DAYS}). Beta não confiável.",
        }

    X = sm.add_constant(combined["bench"])
    model = sm.OLS(combined["asset"], X).fit()

    return {
        "beta": round(float(model.params["bench"]), 4),
        "r2": round(float(model.rsquared), 4),
        "window_days": n,
        "flag": None,
    }


def compute_vol(returns: pd.Series, window: int = VOL_WINDOW) -> dict:
    recent = returns.tail(window)
    n = len(recent)
    if n < 20:
        return {"vol_annualized": None, "window_days": n, "flag": f"Dados insuficientes ({n} dias)"}
    vol = float(recent.std() * np.sqrt(252))
    return {"vol_annualized": round(vol, 4), "window_days": n, "flag": None}


def compute_drawdown(prices: pd.Series) -> dict:
    recent = prices.tail(252)
    if len(recent) < 20:
        return {"current_dd_pct": None, "max_52w": None, "flag": "Dados insuficientes"}

    max_52w = float(recent.max())
    current = float(recent.iloc[-1])
    dd = (current - max_52w) / max_52w * 100

    return {
        "current_price": round(current, 4),
        "max_52w": round(max_52w, 4),
        "current_dd_pct": round(dd, 2),
        "flag": None,
    }


def compute_rate_sensitivity(asset_ret: pd.Series, rate_series: pd.Series,
                              ticker: str, rate_name: str) -> dict:
    asset_weekly = asset_ret.resample("W").sum()
    rate_weekly_delta = rate_series.resample("W").last().diff().dropna()

    combined = pd.concat([asset_weekly, rate_weekly_delta], axis=1).dropna()
    combined.columns = ["asset", "rate_delta"]
    combined = combined.tail(RATE_WEEKS)
    n = len(combined)

    if n < 40:
        return {
            "beta_juros": None,
            "r2": None,
            "n_weeks": n,
            "rate_used": rate_name,
            "flag": f"Dados insuficientes ({n} semanas; mínimo 40)",
        }

    X = sm.add_constant(combined["rate_delta"])
    model = sm.OLS(combined["asset"], X).fit()
    r2 = float(model.rsquared)

    if r2 < R2_THRESHOLD:
        return {
            "beta_juros": None,
            "r2": round(r2, 4),
            "n_weeks": n,
            "rate_used": rate_name,
            "flag": (
                f"R²={r2:.3f} < {R2_THRESHOLD} — sensibilidade a juros não é "
                f"estatisticamente útil para {ticker}"
            ),
        }

    return {
        "beta_juros": round(float(model.params["rate_delta"]), 4),
        "r2": round(r2, 4),
        "n_weeks": n,
        "rate_used": rate_name,
        "flag": None,
    }


def compute_portfolio_correlation(returns_dict: dict[str, pd.Series]) -> dict:
    df = pd.DataFrame(returns_dict).dropna()
    if len(df) < 20:
        return {"matrix": None, "n_obs": len(df), "flag": "Dados insuficientes"}

    corr = df.corr().round(4)
    return {"matrix": corr.to_dict(), "n_obs": len(df), "flag": None}


def main():
    with open(POSITIONS_FILE) as f:
        portfolio = json.load(f)

    liquid_positions = [p for p in portfolio["positions"] if p.get("liquid", False)]

    spy = load_price_series("SPY")
    bova11 = load_price_series("BOVA11.SA")
    ust10y = load_macro_series("ust10y")
    selic = load_macro_series("selic")

    metrics = {}
    returns_for_corr: dict[str, pd.Series] = {}

    for pos in liquid_positions:
        ticker = pos["ticker"]
        currency = pos.get("currency", "USD")

        prices = load_price_series(ticker)
        if prices is None:
            metrics[ticker] = {"error": f"Parquet não encontrado para {ticker}"}
            continue

        ret = daily_returns(prices)

        if currency == "USD" and spy is not None:
            bench_ret = daily_returns(spy)
            bench_name = "SPY"
        elif bova11 is not None:
            bench_ret = daily_returns(bova11)
            bench_name = "BOVA11.SA"
        else:
            bench_ret = None
            bench_name = None

        beta = (
            compute_beta(ret, bench_ret)
            if bench_ret is not None
            else {"beta": None, "flag": "Benchmark não disponível"}
        )

        vol = compute_vol(ret)
        dd = compute_drawdown(prices)

        if currency == "USD" and ust10y is not None:
            rate_sens = compute_rate_sensitivity(ret, ust10y, ticker, "UST10Y (DGS10)")
        elif selic is not None:
            rate_sens = compute_rate_sensitivity(ret, selic, ticker, "Selic (BCB série 432)")
        else:
            rate_sens = {"beta_juros": None, "flag": "Série de juros não disponível"}

        metrics[ticker] = {
            "benchmark": bench_name,
            "beta_252d": beta,
            "vol_90d": vol,
            "beta_juros": rate_sens,
            "drawdown_52w": dd,
        }

        returns_for_corr[ticker] = ret

    corr = compute_portfolio_correlation(returns_for_corr)

    output = {
        "asof": date.today().isoformat(),
        "methodology": {
            "beta": f"OLS {MIN_BETA_DAYS}-252d retornos diários vs benchmark",
            "vol": f"{VOL_WINDOW}d retornos diários, anualizado ×√252",
            "beta_juros": f"OLS semanal ~{RATE_WEEKS}w vs Δtaxa; suprimido se R²<{R2_THRESHOLD}",
            "drawdown": "Drawdown corrente vs máxima 52 semanas (252 pregões)",
        },
        "positions": metrics,
        "portfolio_correlation": corr,
    }

    print(json.dumps(output, indent=2, default=str))

    os.makedirs(os.path.dirname(OUTPUT_FILE), exist_ok=True)
    with open(OUTPUT_FILE, "w") as f:
        json.dump(output, f, indent=2, default=str)

    print(f"\n[risk.py] Métricas salvas em {OUTPUT_FILE}", file=sys.stderr)


if __name__ == "__main__":
    main()
