Teste de cenário sobre a carteira. Recebe cenário em linguagem natural como argumento.

**Exemplos**:
- `/stress Selic 10% em 2027`
- `/stress FDA rejeita psilocibina`
- `/stress USD/BRL 4.50`
- `/stress SPY cai 30% em correção`

**Pipeline** (via subagente `risk-analyst`):

1. **Verificar métricas**:
   - Checar se `portfolio/data/risk_metrics.json` existe e é recente (gerado hoje ou no último review)
   - Se não existir: rodar `python scripts/risk.py` antes de continuar

2. **Traduzir cenário em choques**:
   - Converter o cenário em choques quantitativos de fatores (ex: "Selic 10%" → ΔSelic = +X bps)
   - Declarar as premissas de tradução explicitamente

3. **Aplicar betas**:
   - Usar EXCLUSIVAMENTE os betas do `risk_metrics.json` — nunca estimar de cabeça
   - Para posições com beta de juros suprimido por R²<0.10: declarar "sensibilidade a juros não mensurável — R²={valor}"
   - Para posições ilíquidas (DM3): não aplicar betas; declarar "valor desconhecido; marcado a custo BRL 50.000"
   - Incluir impacto cambial para posições USD (choque no USD/BRL se especificado)

4. **Ordenar e identificar**:
   - Ordenar posições por impacto absoluto em BRL (maior para menor)
   - Identificar qual tese morre primeiro no cenário

**Output obrigatório**:

| Posição | Choque aplicado | Impacto estimado BRL | Premissa frágil |
|---------|-----------------|----------------------|-----------------|
| ...     | ...             | ...                  | ...             |

Última linha OBRIGATÓRIA: "Tese que morre primeiro: ___"

**Salvar**: `portfolio/journal/YYYY-MM-DD-stress-<slug>.md`

**Regras absolutas**:
- Usar apenas betas calculados — número sem fonte de script é inválido
- Declarar as premissas frágeis de cada estimativa (R² baixo, janela curta, etc.)
- Se R² < 0.10 para beta de juros: "sensibilidade não mensurável" — não reportar o número
