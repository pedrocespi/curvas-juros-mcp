# Skill: screening

Definições exatas dos filtros técnicos e procedimento do /ideas.

## Definições de filtros (exatas, não interpretáveis)

### Momentum 12-1
    mom = P(t−21) / P(t−252) − 1

- t = hoje (último pregão disponível)
- t−21 = aproximadamente 1 mês atrás (21 pregões)
- t−252 = aproximadamente 12 meses atrás (252 pregões)
- Eliminado se: mom < 0 ou histórico insuficiente (<252 pregões)
- Implementado em: `scripts/screen.py` (função `momentum_12_1`)

### Força Relativa 6m (RS)
    rs = ret_ativo_6m − ret_benchmark_6m
    ret_6m = P(t) / P(t−126) − 1

- Janela: 126 pregões (~6 meses)
- Benchmark: SPY (ativos USD) ou BOVA11.SA (ativos BRL)
- Uso: comparar RS dos candidatos entre si — eliminar os abaixo da mediana do universo
- Implementado em: `scripts/screen.py` (função `rs_6m`)

### Estado de tendência
    MM50 = média simples dos últimos 50 fechamentos
    MM200 = média simples dos últimos 200 fechamentos

- Estado "positivo": preço > MM200 E MM50 > MM200
- Eliminado se: preço < MM200
- MM50 vs MM200 é estado (contexto), não gatilho de entrada/saída
- Histórico mínimo: 200 pregões; se menos → flag e eliminar
- Implementado em: `scripts/screen.py` (função `trend_state`)

### Liquidez
    dias_para_sair = posição_alvo_USD / (ADV_30d × 10%)
    Passa se: dias_para_sair ≤ 5

- ADV_30d: volume médio diário em USD dos últimos 30 pregões
- 10% do volume = participação máxima por pregão sem impacto de mercado
- Filtro mais barato computacionalmente — aplicar primeiro
- Nota: volume nem sempre disponível em cache; baixar separado via yfinance se necessário

## Ordem dos filtros (barato elimina primeiro)

1. **Liquidez** — ADV vs posição alvo
2. **Momentum 12-1** — elimina ativos em tendência descendente 12m
3. **Trend** — elimina abaixo da MM200
4. **RS 6m** — elimina abaixo da mediana do universo
5. **Fundamentalista** (manual, não automatizável):
   - Solvência: dívida líquida/EBITDA < 3x para empresas maduras; queima < caixa disponível × 3 para pre-revenue
   - Diluição 3y: shares outstanding hoje vs 3 anos atrás (via SEC 10-K ou CVM)
   - Valuation: múltiplo declarado (P/S para biotech pre-revenue, EV/EBITDA para maduras)
6. **Coerência causal** — mecanismo em ≤2 frases; se precisar de mais, o link é fraco

Filtros eliminam — nunca rankeiam. Dois candidatos que passam todos os filtros são equivalentes tecnicamente; a decisão é do PM.

## Definição do universo

O universo DEVE ser declarado explicitamente no output. Exemplo:

    Universo: 4 ETFs psicodélicos (PSYK, TRIP, MMED, PSIL) + top-10 holdings de cada
    + busca SEC EDGAR SIC 2836 (pharma) por "psilocibina" e "psylocibin" últimos 12m
    + ClinicalTrials.gov trials Phase 2+ com psilocibina ou MDMA em curso

Ideia boa fora do universo declarado = sorte, não processo.

## Vieses a declarar SEMPRE no output de /ideas

1. **Sobrevivência**: screening em dados históricos ignora tickers que foram delisted ou adquiridos com a mesma tese — a amostra sobrevivente é sistematicamente melhor que o universo real
2. **SEO/pump**: busca web por small caps retorna conteúdo de pump newsletters e artigos patrocinados — priorizar SEC filings e ClinicalTrials.gov sobre artigos
3. **Look-ahead**: filtros calculados com dados disponíveis até hoje; backtest informal com esses filtros seria look-ahead bias

## Formato de output por candidato

    ### TICKER — Nome completo
    - Mecanismo causal (≤2 frases):
    - O que o mercado já precifica: [consenso/posicionamento; indicar se crowded S/N]
    - Fundamentais: [solvência] | [diluição 3y] | [múltiplo vs pares — declarar qual múltiplo]
    - Técnico: mom 12-1=X% | RS 6m=X% vs SPY | preço vs MM200: acima/abaixo | ADV $Xm
    - Invalidação proposta:
    - Melhor argumento CONTRA: [output do thesis-attacker, sem edição]

Máximo 5 candidatos. Output deve incluir também os reprovados e motivo — material anti-viés de sobrevivência.
