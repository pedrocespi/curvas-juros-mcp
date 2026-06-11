#!/usr/bin/env python3
"""
PreToolUse hook (Write|Edit|Bash): bloqueia se tool_input mencionar tickers restritos.
Elétricas BR listadas: conflito com desk de energia — não analisar no book pessoal.
Exit 0 = permitir. Exit 2 = bloquear.
"""

import json
import os
import re
import sys

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
REPO_ROOT = os.path.dirname(os.path.dirname(SCRIPT_DIR))
RESTRICTED_FILE = os.path.join(REPO_ROOT, "restricted_tickers.txt")


def load_restricted() -> list[str]:
    if not os.path.exists(RESTRICTED_FILE):
        return []
    with open(RESTRICTED_FILE) as f:
        return [line.strip().upper() for line in f if line.strip() and not line.startswith("#")]


def main():
    try:
        data = json.load(sys.stdin)
    except Exception:
        sys.exit(0)

    restricted = load_restricted()
    if not restricted:
        sys.exit(0)

    tool_input_str = json.dumps(data.get("tool_input", {})).upper()

    for ticker in restricted:
        # Match ticker as whole word (not substring of longer word)
        pattern = r'\b' + re.escape(ticker) + r'\b'
        if re.search(pattern, tool_input_str):
            print(f"BLOQUEADO: ticker '{ticker}' está em restricted_tickers.txt.")
            print("Conflito com desk de energia BR — não analisar este ativo no book pessoal.")
            print(f"(Arquivo: {RESTRICTED_FILE})")
            sys.exit(2)

    sys.exit(0)


if __name__ == "__main__":
    main()
