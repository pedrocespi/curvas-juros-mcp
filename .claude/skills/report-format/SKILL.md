# Skill: report-format

Templates literais dos 4 relatórios. Usar exatamente estes formatos para garantir diff-abilidade entre semanas.

---

## Template: /review → journal/YYYY-MM-DD-review.md

```
# Review YYYY-MM-DD

## 1. Snapshot

| Posição | Classe    | Moeda | Qtd       | Preço atual | Valor BRL | Peso% | P&L%   | Δ vs review anterior |
|---------|-----------|-------|-----------|-------------|-----------|-------|--------|----------------------|
| CMPS    | equity    | USD   | 547.10    | $XX.XX      | R$ XX.XXX | XX.X% | +XX.X% | +X.X%                |
| ATAI    | equity    | USD   | 793.50    | $XX.XX      | R$ XX.XXX | XX.X% | +XX.X% | +X.X%                |
| DM3     | private   | BRL   | —         | (custo)     | R$ 50.000 | XX.X% | —      | —                    |
| **TOTAL** |         |       |           |             | R$ XX.XXX | 100%  |        |                      |

Câmbio usado: 1 USD = X.XXXX BRL (yfinance BRL=X, fechamento DD/MM/AAAA)

## 2. Exposições

| Dimensão        | Valor BRL   | % carteira |
|-----------------|-------------|------------|
| Tese: psicodelicos | R$ XX.XXX | XX.X%   |
| Moeda USD       | R$ XX.XXX   | XX.X%      |
| Moeda BRL       | R$ XX.XXX   | XX.X%      |
| Líquido         | R$ XX.XXX   | XX.X%      |
| Ilíquido        | R$ XX.XXX   | XX.X%      |

Capital humano: [mencionar se alguma posição cria dobra de aposta com risco do emprego]

## 3. Risco

| Posição | Beta 252d vs bench      | Vol 90d anual | Beta juros               | DD atual vs 52w máx |
|---------|-------------------------|---------------|--------------------------|---------------------|
| CMPS    | X.XX vs SPY (R²=0.XX, NNN d) | XX.X%    | X.XX vs UST10Y (R²=0.XX) | -XX.X% vs $XX.XX   |
| ATAI    | X.XX vs SPY (R²=0.XX, NNN d) | XX.X%    | X.XX vs UST10Y (R²=0.XX) | -XX.X% vs $XX.XX   |
| DM3     | — (ilíquido)            | —             | —                        | —                   |

Correlação CMPS/ATAI: X.XX (NNN pregões comuns)

## 4. Bear case — psicodelicos

[Saída do thesis-attacker, sem edição. ≤300 palavras.]
[Evidência observável que provaria o PM errado mais cedo: ...]

## 5. Hedges disponíveis (menu — não recomendação)

| Instrumento              | O que protege                   | O que NÃO protege          | Custo carrego estimado |
|--------------------------|---------------------------------|----------------------------|------------------------|
| Puts CMPS OTM 3m         | Queda abrupta CMPS              | Queda lenta/ATAI           | ~X% ao trimestre       |
| Short PSYK ETF           | Setor psicodélico amplo         | Risco específico por empresa | X% rebate + borrow   |
| Reduzir exposição USD    | Risco cambial (USD/BRL)         | Risco FDA, risco ativo     | Zero (custo de oportunidade) |
| Caixa BRL (CDI)          | Tudo que for sistêmico          | Nada específico            | Custo = CDI perdido na posição |

## 6. Δ vs review anterior

[Máx 5 linhas comparando este snapshot com o snapshot anterior em portfolio/data/snapshots/]
- Carteira: R$ XX.XXX → R$ XX.XXX (+X.X%)
- CMPS: $XX.XX → $XX.XX (+X.X% USD, +X.X% BRL)
- ATAI: $XX.XX → $XX.XX (+X.X%)
- Câmbio: X.XXXX → X.XXXX BRL/USD (+X.X%)
- Sem mudança de tese.
```

---

## Template: /monitor → journal/YYYY-MM-DD-monitor.md (apenas se mudança de status)

```
# Monitor YYYY-MM-DD

| Ticker | Preço    | Δ% (dd dias) | Vol anormal | Status tese  | Fonte              |
|--------|----------|--------------|-------------|--------------|--------------------|
| CMPS   | $XX.XX   | +X.X%        | Não         | INTACTA      | —                  |
| ATAI   | $XX.XX   | -X.X%        | SIM (2.3x)  | SOB PRESSÃO  | [fonte + data]     |

Itens materiais:
1. [Ticker] — [evento] — Fonte: [URL] (DD/MM/AAAA)
   Confronto com invalidação: [análise em 1-2 frases]
   Status psicodelicos: SOB PRESSÃO — [justificativa]

Silêncio sobre itens imateriais é intencional.
```

Se não há mudança de status, output de uma linha:
```
Nada material em YYYY-MM-DD. Silêncio registrado.
```

---

## Template: /ideas → journal/YYYY-MM-DD-ideas-TESE.md

```
# Ideas — [nome da tese] — YYYY-MM-DD

Tese: [afirmação central]
Universo: [declarar explicitamente — ETFs, holdings, busca SEC/ClinicalTrials]
Biases declarados: sobrevivência | SEO/pump | look-ahead

## Candidatos aprovados (N/5)

### TICKER — Nome completo
- Mecanismo causal (≤2 frases):
- O que o mercado já precifica: [crowded S/N + explicação]
- Fundamentais: [solvência] | [diluição 3y] | [múltiplo vs pares]
- Técnico: mom 12-1=X% | RS 6m=X% vs SPY | MM200: acima | ADV $Xm
- Invalidação proposta:
- Melhor argumento CONTRA:

## Candidatos reprovados (anti-viés de sobrevivência)

| Ticker | Motivo de rejeição |
|--------|--------------------|
| XXXX   | Momentum negativo (-X.X%) |
| YYYY   | Preço abaixo MM200 |
| ZZZZ   | Histórico insuficiente (<252 pregões) |
```

---

## Template: /stress → journal/YYYY-MM-DD-stress-SLUG.md

```
# Stress — [cenário] — YYYY-MM-DD

Cenário: [descrição literal do cenário passado como argumento]
Fonte das métricas: portfolio/data/risk_metrics.json (gerado em YYYY-MM-DD)

## Tradução em choques de fatores

| Fator          | Choque aplicado | Base: beta utilizado                        |
|----------------|-----------------|---------------------------------------------|
| Juros US       | UST10Y +200bps  | Beta juros CMPS: -0.82 (R²=0.23, 98w)      |
| Mercado US     | SPY -20%        | Beta CMPS: 1.43 (252d) / Beta ATAI: 1.61   |

## Impacto estimado por posição

| Posição | Choque principal        | Impacto USD | Impacto BRL  | Premissa frágil                              |
|---------|-------------------------|-------------|--------------|----------------------------------------------|
| CMPS    | SPY -20% + UST +200bps  | -$X.XXX     | -R$ X.XXX    | Beta de juros tem R²=0.23; impacto incerto   |
| ATAI    | SPY -20%                | -$X.XXX     | -R$ X.XXX    | Beta calculado com N pregões; pode não refletir tese |
| DM3     | —                       | —           | -R$ 50.000?  | Ilíquido; marcado a custo; valor real desconhecido |

Impacto total estimado: -R$ XX.XXX (XX.X% da carteira)
Premissas mais frágeis: [listar 2-3]

Tese que morre primeiro: psicodelicos — [justificativa em 1 frase]
```
