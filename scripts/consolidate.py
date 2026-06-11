#!/usr/bin/env python3
"""
Consolida posições × preços × câmbio → snapshot em BRL.
Mostra decomposição retorno_ativo vs retorno_câmbio para posições USD.
Salva portfolio/data/snapshots/YYYY-MM-DD-snapshot.json
"""

import json
import os
import sys
from datetime import date

try:
    import pandas as pd
    import numpy as np
except ImportError:
    print("Instalar: pip install pandas numpy pyarrow --break-system-packages")
    sys.exit(1)

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
REPO_ROOT = os.path.dirname(SCRIPT_DIR)
PRICES_DIR = os.path.join(REPO_ROOT, "portfolio", "data", "prices")
SNAPSHOTS_DIR = os.path.join(REPO_ROOT, "portfolio", "data", "snapshots")
POSITIONS_FILE = os.path.join(REPO_ROOT, "portfolio", "positions.json")


def load_series(ticker: str) -> pd.Series | None:
    safe = ticker.replace("=", "_").replace("/", "_")
    path = os.path.join(PRICES_DIR, f"{safe}.parquet")
    if not os.path.exists(path):
        return None
    return pd.read_parquet(path)["close"]


def fx_decomposition(asset: pd.Series, fx_usd_brl: pd.Series, avg_cost_usd: float) -> dict:
    """
    Decompõe o retorno BRL em:
      ret_ativo (em USD) e ret_câmbio (USD/BRL).
    Retorno total BRL = (1 + ret_ativo) × (1 + ret_câmbio) − 1
    Ganho em BRL que é só câmbio não valida a tese.
    """
    combined = pd.concat([asset, fx_usd_brl], axis=1).dropna()
    combined.columns = ["asset_usd", "usd_brl"]
    if len(combined) < 5:
        return {"error": "Série muito curta para decomposição FX"}

    # Desde o início do histórico disponível (proxy para desde a compra — usa data mais antiga)
    p0_usd = float(combined["asset_usd"].iloc[0])
    p1_usd = float(combined["asset_usd"].iloc[-1])
    fx0 = float(combined["usd_brl"].iloc[0])
    fx1 = float(combined["usd_brl"].iloc[-1])

    ret_asset = p1_usd / p0_usd - 1
    ret_fx = fx1 / fx0 - 1
    ret_brl = (1 + ret_asset) * (1 + ret_fx) - 1

    return {
        "ret_asset_usd_pct": round(ret_asset * 100, 2),
        "ret_fx_usd_brl_pct": round(ret_fx * 100, 2),
        "ret_total_brl_pct": round(ret_brl * 100, 2),
        "window_start": str(combined.index[0].date()),
        "window_end": str(combined.index[-1].date()),
        "note": "ret_brl = (1+ret_ativo_usd)×(1+ret_câmbio)−1. Ganho de câmbio não valida tese.",
    }


def main():
    with open(POSITIONS_FILE) as f:
        portfolio = json.load(f)

    today = date.today().isoformat()

    fx_series = load_series("BRL_X")
    if fx_series is None:
        print("ERRO: BRL=X não encontrado. Rode: python scripts/fetch_prices.py", file=sys.stderr)
        sys.exit(1)

    fx_rate = float(fx_series.iloc[-1])  # BRL por 1 USD
    print(f"Consolidando carteira — {today}")
    print(f"Câmbio: 1 USD = {fx_rate:.4f} BRL  (fonte: yfinance BRL=X, último fechamento)\n")

    positions_snap = []
    thesis_totals: dict[str, float] = {}
    total_brl = 0.0

    for pos in portfolio["positions"]:
        ticker = pos["ticker"]
        cls = pos.get("class", "equity")
        currency = pos.get("currency", "USD")
        thesis = pos.get("thesis_ref") or "sem_tese"
        liquid = pos.get("liquid", True)
        snap: dict = {
            "ticker": ticker,
            "class": cls,
            "currency": currency,
            "thesis_ref": thesis,
            "liquid": liquid,
        }

        if cls == "private":
            cost_brl = float(pos.get("cost", 0))
            snap["value_brl"] = cost_brl
            snap["mark"] = pos.get("mark", "cost")
            snap["note"] = "Marcado a custo — excluído de beta/momentum"
            total_brl += cost_brl

        elif liquid and cls in ("equity", "etf"):
            quantity = float(pos.get("quantity", 0))
            avg_price = float(pos.get("avg_price", 0))
            prices = load_series(ticker)

            if prices is None:
                snap["error"] = f"Preço não encontrado — rode fetch_prices.py"
                snap["value_brl"] = 0.0
            else:
                current_price = float(prices.iloc[-1])

                if currency == "USD":
                    value_usd = current_price * quantity
                    value_brl = value_usd * fx_rate
                    cost_usd = avg_price * quantity
                    pnl_usd = value_usd - cost_usd
                    pnl_pct = (current_price / avg_price - 1) * 100 if avg_price > 0 else 0.0

                    snap["current_price_usd"] = round(current_price, 4)
                    snap["quantity"] = quantity
                    snap["avg_price_usd"] = avg_price
                    snap["cost_usd"] = round(cost_usd, 2)
                    snap["value_usd"] = round(value_usd, 2)
                    snap["value_brl"] = round(value_brl, 2)
                    snap["pnl_usd"] = round(pnl_usd, 2)
                    snap["pnl_pct"] = round(pnl_pct, 2)

                    if fx_series is not None:
                        snap["fx_decomposition"] = fx_decomposition(prices, fx_series, avg_price)

                else:
                    value_brl = current_price * quantity
                    cost_brl = avg_price * quantity
                    pnl_brl = value_brl - cost_brl
                    pnl_pct = (current_price / avg_price - 1) * 100 if avg_price > 0 else 0.0

                    snap["current_price_brl"] = round(current_price, 4)
                    snap["quantity"] = quantity
                    snap["avg_price_brl"] = avg_price
                    snap["value_brl"] = round(value_brl, 2)
                    snap["pnl_brl"] = round(pnl_brl, 2)
                    snap["pnl_pct"] = round(pnl_pct, 2)

                total_brl += snap.get("value_brl", 0.0)

        positions_snap.append(snap)
        thesis_totals[thesis] = thesis_totals.get(thesis, 0.0) + snap.get("value_brl", 0.0)

    # Summary table
    print(f"{'TICKER':<8} {'VALOR BRL':>12} {'PESO%':>7} {'P&L%':>8}")
    print("─" * 40)
    for s in positions_snap:
        w = (s.get("value_brl", 0) / total_brl * 100) if total_brl > 0 else 0
        pnl = s.get("pnl_pct")
        pnl_str = f"{pnl:+.1f}%" if pnl is not None else "custo"
        print(f"{s['ticker']:<8} {s.get('value_brl', 0):>12,.0f} {w:>6.1f}% {pnl_str:>8}")
    print("─" * 40)
    print(f"{'TOTAL':<8} {total_brl:>12,.0f}")

    print("\nPor tese:")
    by_thesis = {}
    for tese, val in thesis_totals.items():
        pct = (val / total_brl * 100) if total_brl > 0 else 0
        by_thesis[tese] = {"value_brl": round(val, 2), "pct": round(pct, 2)}
        print(f"  {tese}: R$ {val:,.0f} ({pct:.1f}%)")

    snapshot = {
        "asof": today,
        "base_currency": "BRL",
        "usd_brl": round(fx_rate, 4),
        "positions": positions_snap,
        "by_thesis": by_thesis,
        "totals": {"total_brl": round(total_brl, 2)},
    }

    os.makedirs(SNAPSHOTS_DIR, exist_ok=True)
    out_path = os.path.join(SNAPSHOTS_DIR, f"{today}-snapshot.json")
    with open(out_path, "w") as f:
        json.dump(snapshot, f, indent=2, default=str)

    print(f"\nSnapshot salvo: {out_path}")


if __name__ == "__main__":
    main()
