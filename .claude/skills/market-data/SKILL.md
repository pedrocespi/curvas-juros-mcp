# Skill: market-data

Convenções, schemas e referências de APIs para obtenção de dados de mercado.

## Convenções yfinance

- Tickers BR: sempre com sufixo `.SA` (ex: BOVA11.SA, PETR4.SA)
- Câmbio BRL/USD: ticker `BRL=X` (yfinance retorna BRL por 1 USD)
- Fechamento ajustado: `auto_adjust=True` no yfinance — padrão do fetch_prices.py
- Splits: yfinance ajusta automaticamente no adjusted close
- Tickers BR ilíquidos: podem ter gaps de pregões — reportar, nunca interpolar

## Schema dos parquets de preço

    portfolio/data/prices/<TICKER>.parquet
      Índice : date (DatetimeIndex, freq irregular)
      close  : float64 (fechamento ajustado)

Arquivos com "=" no nome são salvos com "_" (ex: BRL=X → BRL_X.parquet).

## Schema do snapshot (consolidate.py)

    portfolio/data/snapshots/YYYY-MM-DD-snapshot.json
      asof           : string ISO date
      base_currency  : "BRL"
      usd_brl        : float (BRL por 1 USD, último fechamento)
      positions[]    : array — cada posição inclui value_brl, pnl_pct,
                       fx_decomposition (se USD)
      by_thesis{}    : { nome_tese: { value_brl, pct } }
      totals         : { total_brl }

## Schema de risk_metrics.json (risk.py)

    portfolio/data/risk_metrics.json
      asof           : string ISO date
      methodology    : dict com descrições dos métodos
      positions{}    : { ticker: { benchmark, beta_252d, vol_90d,
                         beta_juros, drawdown_52w } }
      portfolio_correlation : { matrix, n_obs }

## APIs de referência

### Preços e histórico
- **yfinance** (gratuito): único ponto de entrada para equities
- Não usar `period=` para histórico longo — usar `start=` e `end=` explícitos

### Macro BR — BCB SGS
    https://api.bcb.gov.br/dados/serie/bcdata.sgs.{codigo}/dados?formato=json&dataInicial=DD/MM/AAAA&dataFinal=DD/MM/AAAA

Séries principais:
- Selic Over: 432
- CDI: 12
- IPCA mensal: 433
- IPCA 12 meses: 13522
- IPCA Número Índice: 1625
- USD/BRL (PTAX): 1

### Macro US — FRED
    https://fred.stlouisfed.org/graph/fredgraph.csv?id={SERIES_ID}&cosd=YYYY-MM-DD&coed=YYYY-MM-DD
    Header obrigatório: User-Agent: portfolio-analytics/1.0 (personal research)

Séries principais:
- UST10Y: DGS10
- Fed Funds Rate: FEDFUNDS
- US CPI: CPIAUCSL

### Curva DI / ANBIMA
- ANBIMA ETTJ pré-fixada e IPCA+: disponível via site ANBIMA (~14h dias úteis)
- Para análise de spreads e sensibilidade: usar o MCP server local (curvas-juros-mcp)

### Filings US — SEC EDGAR
    Full-text search: https://efts.sec.gov/LATEST/search-index?q=QUERY&dateRange=custom&startdt=YYYY-MM-DD&enddt=YYYY-MM-DD
    API dados: https://data.sec.gov/
    Exige User-Agent identificado: "App Nome email@dominio.com"

### Filings BR — CVM
    https://dados.cvm.gov.br
    Disponibiliza: FRE, ITR, DFP, fatos relevantes

### Biotech / Psicodélicos
- ClinicalTrials.gov API v2:
  `https://clinicaltrials.gov/api/v2/studies?query.term=COMPOUND&fields=NCTId,BriefTitle,OverallStatus,Phase&pageSize=20`
- FDA PDUFA calendar: fda.gov (buscar "PDUFA dates")
- IR Compass Pathways: ir.compasspathways.com
- IR ATAI Life Sciences: atai.life (seção Investors)

## Hierarquia de fontes (da mais para menos confiável)

1. Filing/IR direto (SEC 10-K/10-Q/8-K, IR da empresa)
2. Regulador (FDA, CVM, ANVISA)
3. Newswire (Reuters, Bloomberg, AP)
4. Mídia financeira (FT, WSJ, Barron's)
5. Agregador/blog — NÃO usar como fonte primária isolada; confirmar com fonte acima
