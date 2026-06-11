Execute um review completo da carteira. Pipeline obrigatório:

1. **Baixar preços e macro**:
   - Rodar `python scripts/fetch_prices.py` (adicione `--force` se o argumento `--full` foi passado)
   - Rodar `python scripts/fetch_macro.py`
   - Se algum download falhar: registrar no relatório como "[TICKER]: dado não disponível" — nunca interpolar

2. **Consolidar**:
   - Rodar `python scripts/consolidate.py`
   - Capturar o snapshot gerado em `portfolio/data/snapshots/`

3. **Calcular risco** (via subagente `risk-analyst`):
   - Rodar `python scripts/risk.py`
   - O subagente deve interpretar o JSON, reportando cada número com janela + benchmark + R²
   - Se flag "JANELA CURTA": reproduzir integralmente

4. **Bear case** (via subagente `thesis-attacker`):
   - Passar APENAS: ticker + afirmação central da tese + critério de invalidação
   - NÃO passar: preço médio, P&L, tamanho da posição, histórico de decisões
   - Bear case em ≤300 palavras por tese

5. **Formatar e salvar**:
   - Usar o template da skill `report-format` (seção /review)
   - Salvar em `portfolio/journal/YYYY-MM-DD-review.md`

**Ordem de apresentação em tela**: seção 4 (bear case) ANTES da seção 1 (P&L). O arquivo salvo segue o template sequencial.

**Regras absolutas**:
- Todo número vem dos scripts — nunca estimado pelo agente
- Hedges: apresentar como menu com trade-offs, NUNCA como recomendação de compra/venda
- Posições ilíquidas (DM3): incluir na concentração por tese, excluir de beta/momentum
- Câmbio: mostrar decomposição retorno_ativo vs retorno_câmbio para posições USD
