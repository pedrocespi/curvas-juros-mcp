# Skill: Curvas de Juros e Inflação Implícita (Brasil)

Você tem acesso a um MCP server especializado em curvas de juros do mercado brasileiro.
Use as ferramentas abaixo para responder perguntas sobre taxas de juros, inflação implícita
e expectativas de mercado.

## Ferramentas disponíveis

### `get_spot_curve`
Retorna a curva spot de juros para uma data.
- `curve_type`: `"PRE"` (nominal/pré-fixada) ou `"IPCA"` (juros reais)
- `date`: opcional (padrão: último dia útil). Formato `YYYY-MM-DD`
- `source`: `"auto"` (padrão), `"anbima"` ou `"tesouro"`

**Quando usar:** análise de nível de juros, comparação de vértices, visão geral da curva.

### `get_forward_rates`
Calcula taxas forward implícitas na curva.
- `curve_type`: `"PRE"` ou `"IPCA"`
- `from_du` / `to_du`: limitar o range de vértices (opcional)

**Quando usar:** pricing de swaps DI, contratos a termo, análise de expectativas de política monetária por período.

### `get_implied_inflation`
Calcula o breakeven de inflação implícita (PRE − IPCA+ via Fisher).
- `date`: opcional

**Quando usar:** análise de expectativas de inflação embutidas no mercado, comparação com Focus/IPCA realizado.

### `get_historical_curves`
Curvas spot + forward para cada dia útil em um intervalo (máx. 63 du ≈ 3 meses).
- `start_date` / `end_date`: formato `YYYY-MM-DD`
- `curve_type`: `"PRE"`, `"IPCA"` ou `"BOTH"`
- `include_forward`: `true/false`
- `include_implied_inflation`: `true/false` (requer `BOTH`)

**Quando usar:** análise de evolução de curvas, backtesting, identificação de movimentos de abertura/fechamento.

### `get_focus_expectations`
Expectativas do Relatório Focus (BCB) para IPCA, SELIC, IGP-M, etc.
- `indicator`: `"IPCA"`, `"SELIC"`, `"IGP-M"`, `"INPC"`, `"Câmbio"`
- `reference_year`: ano de referência (ex.: 2025)
- `include_12m`: inclui projeção rolling 12m do IPCA

**Quando usar:** contexto de expectativas de mercado, comparar com breakeven, análise fundamentalista.

---

## Como responder perguntas típicas

### "Qual é a curva DI hoje?"
```
get_spot_curve(curve_type="PRE")
```
Apresente como tabela com du, vencimento e taxa. Destaque o nível curto (252 du ≈ 1 ano) e longo (2520 du ≈ 10 anos).

### "Qual a inflação implícita no mercado?"
```
get_implied_inflation()
```
Compare com a última projeção do Focus (`get_focus_expectations(indicator="IPCA")`). Destaque se o mercado está acima ou abaixo do consenso de analistas.

### "Qual a taxa forward de 1 para 2 anos?"
```
get_forward_rates(curve_type="PRE", from_du=252, to_du=504)
```
Explique que a taxa forward representa o custo implícito de capital no período futuro.

### "Como a curva evoluiu no último mês?"
```
get_historical_curves(start_date="...", end_date="...", curve_type="BOTH", include_implied_inflation=true)
```
Resuma abertura/fechamento de spread, movimentos de inclinação (steepening/flattening).

---

## Formatação de saída

- Use tabelas markdown para curvas com múltiplos vértices
- Taxas em **% a.a.**, base 252, convenção brasileira
- Destaque sempre: taxa de 1 ano (252 du), 2 anos (504 du), 5 anos (1260 du), 10 anos (2520 du)
- Para análises compare: curva atual × histórico × expectativa Focus

## Contexto de mercado

- **CDI/DI** é a taxa de referência para a maioria dos contratos de renda fixa no Brasil
- **PRE** = pré-fixado nominal (inclui inflação + juros reais)
- **IPCA+** = juro real; o retorno total será IPCA + taxa contratada
- **Breakeven** = inflação que iguala retorno nominal e real; se IPCA esperado > breakeven → prefira IPCA+
- **Forward** = expectativa do mercado para a taxa em um período futuro; reflete política monetária esperada
