Acompanhamento rápido de posições e teses. Argumento opcional: `/monitor CMPS` restringe a um ticker.

**Pipeline**:

1. **Preços do dia**:
   - Rodar `python scripts/fetch_prices.py [ticker específico se passado]`
   - Para cada posição líquida: calcular variação percentual desde o último journal em `portfolio/journal/`
   - Verificar volume anormal: volume hoje > 2× ADV 30d → sinalizar "SIM"

2. **Notícias** (via subagente `news-monitor`):
   - Input ao subagente: lista de tickers + conteúdo de `portfolio/theses.md` + data do último journal
   - Janela de busca: últimos 14 dias (ou desde o último monitor/review registrado em journal/)
   - Para CMPS e ATAI: verificar sempre ClinicalTrials.gov, FDA PDUFA calendar, SEC filings recentes
   - Hierarquia de fontes: filing/IR > regulador > newswire > mídia > agregador
   - Retornar APENAS itens que (a) mudam status de tese ou (b) explicam movimento de preço >3%

3. **Confronto com teses**:
   - Para cada item material: confrontar com o critério de Invalidação em `portfolio/theses.md`
   - Classificar cada tese: INTACTA / SOB PRESSÃO / INVALIDADA
   - Justificativa obrigatória em 1 frase por classificação

**Output em tela** (sempre):
```
| Ticker | Preço | Δ% (N dias) | Vol anormal | Status tese | Fonte |
```

**Output em disco**:
- Salvar `portfolio/journal/YYYY-MM-DD-monitor.md` SOMENTE se houver mudança de status de tese
- Sem mudança → imprimir apenas: "Nada material em YYYY-MM-DD. Silêncio registrado."

**Regras**:
- Notícia de fonte apenas agregador/blog sem confirmação primária: não incluir
- Não resumir notícia que não muda tese nem explica preço
- Watchlist: para cada candidato em `portfolio/watchlist.json`, verificar se ainda passa filtros técnicos (rodar `python scripts/screen.py <tickers_watchlist>`); candidato que falhou nos filtros → nota no journal
