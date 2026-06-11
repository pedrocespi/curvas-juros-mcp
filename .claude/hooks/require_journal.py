#!/usr/bin/env python3
"""
Stop hook: se positions.json ou watchlist.json foi modificado hoje e não há journal,
bloqueia o stop e pede registro.
Exit 0 = permitir. Exit 2 = bloquear.
"""

import os
import glob
import sys
from datetime import date, datetime

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
REPO_ROOT = os.path.dirname(os.path.dirname(SCRIPT_DIR))

PORTFOLIO_FILES = [
    os.path.join(REPO_ROOT, "portfolio", "positions.json"),
    os.path.join(REPO_ROOT, "portfolio", "watchlist.json"),
]
JOURNAL_DIR = os.path.join(REPO_ROOT, "portfolio", "journal")


def was_modified_today(path: str) -> bool:
    if not os.path.exists(path):
        return False
    mtime = datetime.fromtimestamp(os.path.getmtime(path)).date()
    return mtime == date.today()


def journal_exists_today() -> bool:
    today = date.today().isoformat()
    pattern = os.path.join(JOURNAL_DIR, f"{today}-*.md")
    matches = [j for j in glob.glob(pattern) if not j.endswith(".gitkeep")]
    return len(matches) > 0


def main():
    modified = [f for f in PORTFOLIO_FILES if was_modified_today(f)]

    if not modified:
        sys.exit(0)

    if journal_exists_today():
        sys.exit(0)

    modified_names = [os.path.basename(f) for f in modified]
    today = date.today().isoformat()

    print("BLOQUEADO: sessão com decisão sem journal registrado.")
    print(f"  Arquivos modificados hoje: {', '.join(modified_names)}")
    print(f"  Journal esperado: portfolio/journal/{today}-<slug>.md")
    print()
    print("Registre a decisão antes de encerrar. Exemplo:")
    print(f"  portfolio/journal/{today}-entrada-cmps.md")
    print()
    print("O journal deve conter: contexto, tese, tamanho, critério de saída.")
    sys.exit(2)


if __name__ == "__main__":
    main()
