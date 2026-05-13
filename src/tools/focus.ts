/**
 * Tool: get_focus_expectations
 * Expectativas de mercado (Relatório Focus/BCB) para IPCA, SELIC e outros indicadores.
 */

import { getFocusExpectations, getFocusInflation12m, type FocusIndicator } from "../lib/bcb.js";
import type { FocusExpectationsInput } from "../types/schemas.js";

export async function getFocusExpectationsTool(input: FocusExpectationsInput): Promise<string> {
  const expectations = await getFocusExpectations(
    input.indicator as FocusIndicator,
    input.reference_year,
    input.last_n_days ?? 7,
  );

  const lines = [
    `## Expectativas Focus — ${input.indicator}`,
    `**Fonte:** Banco Central do Brasil (Relatório Focus / Olinda API)`,
    `**Referência:** Últimos ${input.last_n_days ?? 7} dias úteis`,
    "",
  ];

  if (expectations.length === 0) {
    lines.push("Nenhuma expectativa encontrada para o período solicitado.");
    return lines.join("\n");
  }

  const unit = input.indicator === "Câmbio" ? "R$/USD" : "% a.a.";

  lines.push(
    `| Ano Ref. | Média | Mediana | Mín | Máx | Respondentes | Data do Focus |`,
    `|:---:|---:|---:|---:|---:|:---:|:---:|`,
  );

  for (const e of expectations) {
    lines.push(
      `| ${e.referenceYear} | ${e.mean.toFixed(2)}${unit === "% a.a." ? "%" : ""} | ${e.median.toFixed(2)}${unit === "% a.a." ? "%" : ""} | ${e.min.toFixed(2)} | ${e.max.toFixed(2)} | ${e.respondents} | ${e.referenceDate} |`,
    );
  }

  // Inflação rolling 12 meses (opcional)
  if (input.include_12m && input.indicator === "IPCA") {
    const ipca12m = await getFocusInflation12m();
    if (ipca12m.length > 0) {
      const latest = ipca12m[0];
      lines.push(
        "",
        `### IPCA — Projeção Rolling 12 Meses`,
        `**Data:** ${latest.referenceDate}`,
        `- Média: **${latest.mean.toFixed(2)}%**`,
        `- Mediana: ${latest.median.toFixed(2)}%`,
        `- Intervalo: ${latest.min.toFixed(2)}% – ${latest.max.toFixed(2)}%`,
        `- Respondentes: ${latest.respondents}`,
      );
    }
  }

  lines.push(
    "",
    `> Dados do Relatório Focus publicado semanalmente às sextas-feiras.`,
    `> A expectativa é a mediana das projeções dos analistas de mercado.`,
  );

  return lines.join("\n");
}
