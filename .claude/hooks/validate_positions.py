#!/usr/bin/env python3
"""
PostToolUse hook (Write|Edit): valida schema de positions.json, watchlist.json e theses.md.
Exit 0 = ok. Exit 2 = erro (Claude vê a mensagem e deve corrigir).
"""

import json
import os
import sys

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
REPO_ROOT = os.path.dirname(os.path.dirname(SCRIPT_DIR))

WATCHED = {
    "portfolio/positions.json",
    "portfolio/watchlist.json",
    "portfolio/theses.md",
}

REQUIRED_EQUITY_FIELDS = ["ticker", "class", "currency", "thesis_ref", "liquid"]
REQUIRED_PRIVATE_FIELDS = ["ticker", "class", "currency", "thesis_ref", "liquid"]


def rel_path(abs_path: str) -> str | None:
    abs_repo = os.path.abspath(REPO_ROOT)
    abs_file = os.path.abspath(abs_path)
    try:
        return os.path.relpath(abs_file, abs_repo)
    except ValueError:
        return None


def validate_positions_json(path: str) -> list[str]:
    errors = []
    try:
        with open(path) as f:
            data = json.load(f)
    except json.JSONDecodeError as e:
        return [f"JSON inválido: {e}"]

    if "positions" not in data:
        errors.append("Campo 'positions' ausente")
        return errors

    for i, pos in enumerate(data["positions"]):
        cls = pos.get("class", "")
        required = REQUIRED_EQUITY_FIELDS if cls != "private" else REQUIRED_PRIVATE_FIELDS
        missing = [k for k in required if k not in pos]
        if missing:
            ticker = pos.get("ticker", f"índice {i}")
            errors.append(f"Posição '{ticker}': campos obrigatórios ausentes — {missing}")

    if "asof" not in data:
        errors.append("Campo 'asof' ausente (data de referência)")

    return errors


def validate_watchlist_json(path: str) -> list[str]:
    errors = []
    try:
        with open(path) as f:
            data = json.load(f)
    except json.JSONDecodeError as e:
        return [f"JSON inválido: {e}"]

    if "candidates" not in data:
        errors.append("Campo 'candidates' ausente")
    elif not isinstance(data["candidates"], list):
        errors.append("Campo 'candidates' deve ser um array")

    return errors


def validate_theses_md(path: str) -> list[str]:
    errors = []
    try:
        with open(path) as f:
            content = f.read()
    except Exception as e:
        return [f"Erro ao ler theses.md: {e}"]

    lines = content.splitlines()
    current_tese = None
    tese_lines: dict[str, list[str]] = {}

    for line in lines:
        if line.startswith("## ") and not line.startswith("### "):
            current_tese = line[3:].strip()
            tese_lines[current_tese] = []
        elif current_tese:
            tese_lines[current_tese].append(line)

    for tese, body in tese_lines.items():
        has_invalidation = any("- Invalidação:" in ln or "- invalidacao:" in ln.lower() for ln in body)
        if not has_invalidation:
            errors.append(
                f"Tese '{tese}' não tem '- Invalidação:'. "
                "Toda tese sem critério de invalidação é uma crença, não uma tese."
            )

    return errors


def main():
    try:
        data = json.load(sys.stdin)
    except Exception:
        sys.exit(0)

    tool_input = data.get("tool_input", {})
    file_path = tool_input.get("file_path", "")

    if not file_path:
        sys.exit(0)

    # Normalize to relative path
    rp = rel_path(file_path) or file_path
    rp_normalized = rp.replace("\\", "/")

    # Check if it's a watched file
    matched = None
    for w in WATCHED:
        if rp_normalized.endswith(w) or rp_normalized == w:
            matched = w
            break

    if not matched:
        sys.exit(0)

    abs_path = os.path.join(REPO_ROOT, matched)
    if not os.path.exists(abs_path):
        sys.exit(0)

    # Validate
    if matched.endswith("positions.json"):
        errors = validate_positions_json(abs_path)
    elif matched.endswith("watchlist.json"):
        errors = validate_watchlist_json(abs_path)
    elif matched.endswith("theses.md"):
        errors = validate_theses_md(abs_path)
    else:
        sys.exit(0)

    if errors:
        print(f"ERRO DE SCHEMA em {matched}:")
        for e in errors:
            print(f"  - {e}")
        sys.exit(2)

    # Success — silent (don't print to avoid noise on every edit)
    sys.exit(0)


if __name__ == "__main__":
    main()
