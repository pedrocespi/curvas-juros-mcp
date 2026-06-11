#!/usr/bin/env python3
"""
SessionStart hook: imprime contexto da carteira ao abrir a sessão.
Nunca falha silenciosamente — erros são impressos como avisos.
"""

import json
import os
import glob
import sys
from datetime import date, datetime

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
REPO_ROOT = os.path.dirname(os.path.dirname(SCRIPT_DIR))

POSITIONS_FILE = os.path.join(REPO_ROOT, "portfolio", "positions.json")
SNAPSHOTS_DIR = os.path.join(REPO_ROOT, "portfolio", "data", "snapshots")
PRICES_DIR = os.path.join(REPO_ROOT, "portfolio", "data", "prices")
JOURNAL_DIR = os.path.join(REPO_ROOT, "portfolio", "journal")
THESES_FILE = os.path.join(REPO_ROOT, "portfolio", "theses.md")


def main():
    today = date.today().isoformat()
    print(f"\n{'='*50}")
    print(f"CARTEIRA — {today}")
    print('='*50)

    # Posições
    try:
        with open(POSITIONS_FILE) as f:
            portfolio = json.load(f)
        positions = portfolio.get("positions", [])
        liquid = [p for p in positions if p.get("liquid", True) and p.get("class") != "private"]
        illiquid = [p for p in positions if not p.get("liquid", True) or p.get("class") == "private"]
        tickers_liquid = [p["ticker"] for p in liquid]
        print(f"Posições líquidas : {len(liquid)} ({', '.join(tickers_liquid)})")
        print(f"Posições ilíquidas: {len(illiquid)} ({', '.join(p['ticker'] for p in illiquid)})")
    except Exception as e:
        print(f"[AVISO] Não foi possível ler positions.json: {e}")

    # Último snapshot
    snapshots = sorted(glob.glob(os.path.join(SNAPSHOTS_DIR, "*.json")))
    if snapshots:
        last_snap_date = os.path.basename(snapshots[-1])[:10]
        delta_days = (date.today() - date.fromisoformat(last_snap_date)).days
        try:
            with open(snapshots[-1]) as f:
                snap = json.load(f)
            total_brl = snap.get("totals", {}).get("total_brl", 0)
            age_str = "hoje" if delta_days == 0 else f"{delta_days}d atrás"
            stale_warn = " ⚠ DESATUALIZADO" if delta_days > 1 else ""
            print(f"Snapshot          : {last_snap_date} ({age_str}) — R$ {total_brl:,.0f}{stale_warn}")
        except Exception:
            print(f"Snapshot          : {last_snap_date} (erro ao ler valor)")
    else:
        print("Snapshot          : NENHUM — rode: python scripts/consolidate.py")

    # Cache de preços
    if os.path.exists(PRICES_DIR):
        parquets = glob.glob(os.path.join(PRICES_DIR, "*.parquet"))
        if parquets:
            oldest_mtime = min(os.path.getmtime(p) for p in parquets)
            age_h = (datetime.now() - datetime.fromtimestamp(oldest_mtime)).total_seconds() / 3600
            if age_h > 25:
                print(f"Cache preços      : ⚠ {age_h:.0f}h — rode: python scripts/fetch_prices.py")
            else:
                print(f"Cache preços      : OK ({age_h:.0f}h)")
        else:
            print("Cache preços      : ⚠ VAZIO — rode: python scripts/fetch_prices.py")
    else:
        print("Cache preços      : ⚠ VAZIO — rode: python scripts/fetch_prices.py")

    # Último journal
    journals = sorted(glob.glob(os.path.join(JOURNAL_DIR, "*.md")))
    journals = [j for j in journals if not j.endswith(".gitkeep")]
    if journals:
        last_j = os.path.basename(journals[-1])
        print(f"Último journal    : {last_j}")
    else:
        print("Último journal    : NENHUM")

    # Teses ativas
    if os.path.exists(THESES_FILE):
        with open(THESES_FILE) as f:
            content = f.read()
        teses = [line[3:].strip() for line in content.splitlines() if line.startswith("## ")]
        if teses:
            print(f"Teses ativas      : {', '.join(teses)}")

    print('='*50)
    print("Comandos: /review | /monitor | /ideas <tese> | /stress <cenário>")
    print()


if __name__ == "__main__":
    main()
