# Setup Inicial — 2026-06-11

## Contexto

Primeiro setup do sistema de gestão analítica de carteira pessoal. Formalização das posições existentes e criação de toda a infraestrutura de análise.

## Posições formalizadas

Posições extraídas do extrato BTG Pactual (maio/2026, conta BTGP-001-BPVF000002):

| Ativo | Qtd | Preço médio | Valor (mai/26) | Tese |
|-------|-----|-------------|----------------|------|
| ATAI  | 793.49622997 ações | $4.40 USD | $3,594.54 | psicodelicos |
| CMPS  | 547.10177567 ações | $5.49 USD | $7,145.15 | psicodelicos |
| DM3   | (privado) | BRL 50.000 custo | BRL 50.000 (a custo) | psicodelicos |
| Cash  | $5.22 | — | $5.22 | — |

Total líquido BTG: $10,744.91 USD

## Tese formalizada

**psicodelicos**: compostos psicodélicos (psilocibina, MDMA) → aprovação regulatória EUA até 2029 → mercado farmacêutico estrutural → IP de early stage captura prêmio de escassez.

Invalidação documentada em portfolio/theses.md com 3 critérios objetivos.

## Infraestrutura criada

- scripts/: fetch_prices.py, fetch_macro.py, risk.py, consolidate.py, screen.py
- .claude/commands/: review.md, monitor.md, ideas.md, stress.md
- .claude/agents/: fetcher, risk-analyst, news-monitor, thesis-attacker, screener
- .claude/skills/: market-data, risk-metrics, screening, report-format
- .claude/hooks/: session_context, validate_positions, block_restricted, require_journal
- restricted_tickers.txt: elétricas BR listadas (compliance)

## Próximos passos

1. Quando houver acesso de rede: rodar `python scripts/fetch_prices.py` e `python scripts/fetch_macro.py`
2. Rodar `/review` completo com preços reais
3. Revisar e ajustar tese conforme estado atual do pipeline FDA de psilocibina
