# ARQUITETURA.md — Estrutura do projeto de carteira no Claude Code

Princípio de design: **código determinístico calcula, agente julga, hook garante**. Nenhum número sai de "cabeça de LLM" — agentes chamam scripts; hooks validam schemas e bloqueiam violações independentemente do que o modelo "decida".

## 1. Desenho geral

```
                         ┌─────────────────────────────────────┐
                         │  VOCÊ  →  /review /monitor /ideas   │
                         │           /stress                   │
                         └──────────────┬──────────────────────┘
                                        │
              SessionStart hook ────────┤  injeta: resumo posições,
              (contexto automático)     │  staleness do cache, teses abertas
                                        ▼
                         ┌─────────────────────────────────────┐
                         │   ORQUESTRADOR (sessão principal)    │
                         │   CLAUDE.md = regras de conduta      │
                         └───┬────────┬────────┬────────┬──────┘
                             │        │        │        │
                   Task tool ▼        ▼        ▼        ▼
                      ┌──────────┐ ┌────────┐ ┌─────────┐ ┌──────────┐
                      │ fetcher  │ │ risk-  │ │ news-   │ │ thesis-  │
                      │ (haiku)  │ │ analyst│ │ monitor │ │ attacker │
                      └────┬─────┘ └───┬────┘ └────┬────┘ │ (BLIND)  │
                           │           │           │      └────┬─────┘
                           ▼           ▼           ▼           │
                      scripts/    scripts/     web_search      │ não recebe
                   fetch_prices  risk.py      + fontes da      │ PM nem P&L
                        │            │        skill            │
                        ▼            ▼                         ▼
                   portfolio/data/ (cache parquet/json)   journal/
                                        │
              PostToolUse hook ─────────┤  valida schema de positions.json
              PreToolUse hook ──────────┤  bloqueia tickers restritos
              Stop hook ────────────────┘  exige journal em sessão com decisão
```

## 2. Árvore de diretórios completa

```
curvas-juros-mcp/            ← repo existente (MCP server de juros — não tocar em src/)
├── CLAUDE.md                # regras de conduta e metodologia (carregado em toda sessão)
├── ARQUITETURA.md           # este arquivo
├── restricted_tickers.txt   # compliance: elétricas BR, 1 ticker por linha
├── .claude/
│   ├── settings.json        # hooks
│   ├── commands/            # slash commands
│   │   ├── review.md
│   │   ├── monitor.md
│   │   ├── ideas.md
│   │   └── stress.md
│   ├── agents/              # subagentes
│   │   ├── fetcher.md
│   │   ├── risk-analyst.md
│   │   ├── news-monitor.md
│   │   ├── thesis-attacker.md
│   │   └── screener.md
│   ├── skills/              # conhecimento procedural
│   │   ├── market-data/SKILL.md
│   │   ├── risk-metrics/SKILL.md
│   │   ├── screening/SKILL.md
│   │   └── report-format/SKILL.md
│   └── hooks/               # scripts dos hooks
│       ├── session_context.py
│       ├── validate_positions.py
│       ├── block_restricted.py
│       └── require_journal.py
├── scripts/                 # determinístico — agentes só chamam
│   ├── fetch_prices.py      # yfinance → data/prices/*.parquet
│   ├── fetch_macro.py       # BCB SGS + FRED → data/macro/
│   ├── risk.py              # betas, vol, correlações, beta de juros
│   ├── screen.py            # filtros técnicos (momentum, RS, MMs)
│   └── consolidate.py       # posições × preços × câmbio → snapshot
├── portfolio/
│   ├── positions.json       # fonte de verdade
│   ├── theses.md
│   ├── watchlist.json
│   ├── journal/             # YYYY-MM-DD-<tipo>.md
│   └── data/                # cache (gitignore)
│       ├── prices/          # 1 parquet por ticker
│       ├── macro/           # selic.parquet, ust10y.parquet, etc.
│       └── snapshots/       # YYYY-MM-DD-snapshot.json
└── src/                     # MCP server TypeScript (não tocar)
```

## 3. Commands — inputs, outputs e formato

Cada arquivo em `.claude/commands/` vira `/nome`. O command define input, sequência de agentes e formato de saída.

### /review

| | |
|---|---|
|**Input**|nenhum. Opcional: `/review --full` força redownload do cache|
|**Pipeline**|fetcher → consolidate.py → risk-analyst → thesis-attacker → relatório|
|**Output em tela**|relatório no formato da skill `report-format`|
|**Output em disco**|`journal/YYYY-MM-DD-review.md` + `data/snapshots/YYYY-MM-DD-snapshot.json`|
|**Frequência sugerida**|semanal ou após movimento >5% em posição|

Formato do relatório:

```markdown
# Review YYYY-MM-DD
## 1. Snapshot        → tabela: posição | peso | P&L | Δ desde último review
## 2. Exposições      → por tese, por moeda, por fator (juros, FDA, macro BR)
## 3. Risco           → beta carteira, vol 90d, beta de juros (com R²), DD atual
## 4. Bear case       → seção escrita pelo thesis-attacker, sem edição
## 5. Hedges          → menu: instrumento | custo carrego | o que protege | o que NÃO protege
## 6. Δ vs review anterior → diff do snapshot, 5 linhas máx
```

### /monitor

| | |
|---|---|
|**Input**|nenhum. Opcional: `/monitor CMPS` restringe a um ticker|
|**Pipeline**|fetcher (preços do dia) → news-monitor → confronto com theses.md|
|**Output em tela**|tabela: ticker / preço / Δ / volume anormal S-N / tese: INTACTA/SOB PRESSÃO/INVALIDADA / fonte|
|**Output em disco**|`journal/YYYY-MM-DD-monitor.md` SOMENTE se houver mudança de status de tese|
|**Frequência**|diário|

### /ideas <tese>

| | |
|---|---|
|**Input**|obrigatório: nome de tese existente em theses.md OU tese inline|
|**Pipeline**|screener define universo → screen.py (filtros técnicos) → screener aplica filtros fundamentalistas → thesis-attacker ataca sobreviventes|
|**Output em tela**|máx 5 candidatos, formato fixo por candidato|
|**Output em disco**|aprovados → watchlist.json; run completo → `journal/YYYY-MM-DD-ideas-<tese>.md`|

### /stress <cenário>

| | |
|---|---|
|**Input**|cenário em linguagem natural|
|**Pipeline**|risk-analyst traduz → aplica betas do último snapshot → ordena impacto|
|**Output**|tabela: posição / choque / impacto estimado / premissa frágil. Última linha: "tese que morre primeiro: ___"|
|**Disco**|`journal/YYYY-MM-DD-stress-<slug>.md`|

## 4. Agentes — `.claude/agents/*.md`

Cada agente tem UM trabalho e ferramentas mínimas.

| Agente | Modelo | Ferramentas | Trabalho |
|---|---|---|---|
| fetcher | haiku | Bash, Read | Download mecânico. Nunca comenta dados. |
| risk-analyst | sonnet | Bash, Read | Chama scripts/risk.py. Reporta com janela+benchmark+R². |
| news-monitor | sonnet | WebSearch, WebFetch, Read | Filtra por materialidade. Hierarquia de fontes. |
| thesis-attacker | sonnet | WebSearch, WebFetch, Read | Bear case cego (sem PM/P&L). ≤300 palavras. |
| screener | sonnet | Bash, WebSearch, WebFetch, Read | Define universo. Filtros eliminam, não rankeiam. |

## 5. Hooks — `.claude/settings.json`

| Hook | Evento | O que faz | Output |
|---|---|---|---|
| session_context.py | SessionStart | Imprime: nº posições, data último review, staleness do cache, teses ativas | stdout vira contexto |
| validate_positions.py | PostToolUse (Write/Edit) | Valida schema JSON; theses.md sem Invalidação → falha | exit 2 + motivo |
| block_restricted.py | PreToolUse | Varre tool_input por tickers de restricted_tickers.txt | exit 2 se match |
| require_journal.py | Stop | Se sessão tocou positions.json/watchlist.json e não há journal hoje → bloqueia | exit 2 |

## 6. Skills — `.claude/skills/*/SKILL.md`

Skills carregam o COMO (procedimento + referências), fora do CLAUDE.md para não inflar contexto de toda sessão.

| Skill | Conteúdo |
|---|---|
| market-data | Convenções yfinance, schemas parquet, referências de APIs (BCB SGS, FRED, EDGAR, CVM, ClinicalTrials) |
| risk-metrics | Metodologia OLS, √252, R² threshold, regra de output válido |
| screening | Definições exatas dos filtros, ordem de aplicação, vieses a declarar |
| report-format | Templates literais dos 4 relatórios com placeholders |

## 7. Contrato de operação

1. **Todo dia** (2 min): abrir terminal → SessionStart já diz o estado → `/monitor`
2. **Toda semana** (15 min): `/review` — ler bear case (seção 4) ANTES do P&L (seção 1)
3. **Quando tiver hipótese**: escrever tese em theses.md → `/ideas <tese>` → aprovados entram na watchlist

Tudo o mais (validação, compliance, journal, formato, cache) acontece sem você pedir.

## 8. Ordem de construção (referência)

1. `scripts/` + positions.json → testar `python scripts/risk.py` na mão
2. Skills (market-data e risk-metrics primeiro)
3. Commands /review e /monitor
4. Hooks (session_context e validate primeiro)
5. Agentes
6. /ideas e /stress quando o resto estiver estável há 2 semanas
