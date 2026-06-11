Geração filtrada de candidatos para uma tese. OBRIGATÓRIO: receber a tese como argumento.

**Se chamado sem argumento** (`/ideas` sem texto):
Responder: "Forneça a tese como argumento. Uso: `/ideas <nome-tese>` (tese existente em theses.md) ou `/ideas inline: <afirmação falsificável> | Invalidação: <condições objetivas>`"

**Pipeline**:

1. **Validar tese**:
   - Buscar nome da tese em `portfolio/theses.md`
   - Se não encontrar: usar tese inline fornecida (deve ter afirmação + invalidação)
   - Se não tiver critério de Invalidação: PARAR e solicitar antes de continuar
   - Toda tese sem invalidação é uma crença, não uma tese

2. **Screener** (via subagente `screener`):
   a. Definir e declarar o universo explicitamente (ex: ETFs setoriais + holdings + busca SEC)
   b. Rodar `python scripts/screen.py <lista_de_tickers> --benchmark SPY` nos candidatos do universo
   c. Aplicar filtros fundamentalistas nos sobreviventes técnicos:
      - Coerência causal com a tese (≤2 frases; mais → link fraco)
      - Solvência (dívida/EBITDA ou queima vs caixa disponível)
      - Diluição histórica 3 anos
      - Valuation vs pares (declarar qual múltiplo e por quê)

3. **Bear case** (via subagente `thesis-attacker`):
   - Passar aos sobreviventes: ticker + tese + invalidação
   - NÃO passar: preços, PM, tamanho, se já existe posição
   - Bear case ≤300 palavras por candidato

4. **Output final**:
   - Máximo 5 candidatos no formato da skill `report-format` (seção /ideas)
   - Incluir os reprovados com motivo — anti-viés de sobrevivência

5. **Salvar**:
   - Salvar run completo (aprovados + reprovados + motivos) em `portfolio/journal/YYYY-MM-DD-ideas-<tese>.md`
   - Candidatos aprovados pelo usuário: ele atualiza `portfolio/watchlist.json` manualmente

**Vieses a declarar SEMPRE no output**:
- Universo declarado (qual e por quê)
- Sobrevivência: screening em vivos ignora mortos da mesma tese
- SEO/pump: busca web favorece pump newsletters — priorizar filings e ClinicalTrials
