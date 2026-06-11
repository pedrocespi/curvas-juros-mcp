# Skill: risk-metrics

Metodologia fixada para cálculo de métricas de risco. Toda métrica deve ser reproduzível via scripts/.

## Regra de ouro

**Número sem (janela, benchmark) é output inválido.**
Se for regressão: acrescentar R² obrigatoriamente.
Se R² < 0.10: suprimir o coeficiente e reportar "sensibilidade não é estatisticamente útil".

Exemplos de outputs válidos:
- "Beta 252d vs SPY: 1.43 (R²=0.61, 252 pregões)"
- "Vol 90d anualizada: 82%"
- "Beta de juros vs UST10Y: −0.82 (R²=0.23, 98 semanas)"
- "Sensibilidade a juros não é estatisticamente útil — R²=0.04 (UST10Y, 98 semanas)"

Exemplos de outputs INVÁLIDOS (proibidos):
- "Beta ≈ 1.3"
- "Correlação com juros é alta"
- "Vol elevada"

## Metodologias fixadas

### Beta 252d
- Método: OLS de retornos diários ajustados do ativo vs benchmark
- Janela: 252 pregões (1 ano útil) — usar exatamente os últimos 252 dias disponíveis
- Mínimo: 120 pregões; se menos → flag "JANELA CURTA — beta não confiável"
- Benchmark por moeda:
  - USD → SPY
  - BRL → BOVA11.SA
- Reportar: beta, R², janela efetiva em pregões
- Script: `python scripts/risk.py`

### Volatilidade 90d
- Método: desvio padrão dos retornos diários dos últimos 90 pregões, anualizado por ×√252
- Janela: 90 pregões
- Reportar: vol anualizada, janela efetiva
- Interpretar como vol realizada, não implícita

### Beta de juros (sensibilidade a juros)
- Método: OLS de retornos semanais do ativo vs variação semanal da taxa de referência
- Janela: ~104 semanas (~2 anos)
- Taxa de referência:
  - Ativos USD → ΔUST10Y (DGS10 do FRED)
  - Ativos BRL → ΔSelic Over (BCB série 432)
- Threshold R²: 0.10 — abaixo disto suprimir o coeficiente
- Reportar: beta_juros (se R² ≥ 0.10), R², n_weeks, taxa utilizada
- NÃO chamar de "duration" para equities — é beta de juros

### Correlação da carteira
- Método: matriz de correlação de Pearson dos retornos diários
- Usar todos os ativos líquidos simultaneamente (não somar pesos ingenuamente)
- Janela: interseção das datas disponíveis de todos os ativos
- Reportar: matriz completa + n_obs

### Drawdown
- Cálculo: (preço_atual − máximo_52s) / máximo_52s × 100
- Janela "52 semanas": últimos 252 pregões
- Reportar: preço atual, máximo 52s, drawdown percentual

## Exposição cambial líquida

Para posições USD:
- Exposição cambial = value_brl derivado de conversão USD→BRL
- Mostrar decomposição: retorno_ativo_USD vs retorno_câmbio_USD/BRL
- Retorno BRL = (1 + ret_ativo_usd) × (1 + ret_câmbio) − 1
- Ganho em BRL que é apenas apreciação do câmbio NÃO valida a tese do ativo

## Concentração por tese

- Somar value_brl de TODAS as posições da mesma tese (líquidas + ilíquidas)
- CMPS + ATAI + DM3 = 100% psicodelicos, não 3 posições independentes
- Posições privadas: marcar a custo, incluir na concentração, excluir de beta/momentum
- Reportar sempre: % por tese, % por moeda, % líquido vs ilíquido

## Capital humano — correlação proibida

Qualquer posição cujo payoff dependa do mesmo macro que o emprego (juros BR, setor elétrico BR) é "dobra de aposta", não diversificação. Deve ser destacada explicitamente no review.
- Exemplo: posição em IR de distribuidora elétrica BR → dobra (juro BR + risco setorial)
- Regra compliance: elétricas BR listadas → never analyze (ver restricted_tickers.txt)
