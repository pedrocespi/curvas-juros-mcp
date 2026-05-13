/**
 * Tool: get_ipca_index
 * Retorna o Número Índice IPCA (NI) para um mês específico ou série histórica.
 *
 * Fonte: BCB SGS
 *   - Série 1625: Número Índice IPCA (base ago/1994=100)
 *   - Série 433:  Variação mensal IPCA (%)
 *   - Série 13522: IPCA acumulado 12 meses (%)
 */

import { getIpcaIndex } from "../lib/bcb.js";
import { z } from "zod";

export const IpcaIndexSchema = z.object({
  year_month: z
    .string()
    .regex(/^\d{4}-\d{2}$/, "Formato deve ser YYYY-MM (ex.: 2025-03)")
    .optional()
    .describe("Mês de referência no formato YYYY-MM. Se omitido, retorna os últimos meses."),
  last_n_months: z
    .number()
    .int()
    .min(1)
    .max(120)
    .default(12)
    .optional()
    .describe("Quantos meses retornar quando year_month não é informado (padrão: 12)"),
});

export type IpcaIndexInput = z.infer<typeof IpcaIndexSchema>;

export async function getIpcaIndexTool(input: IpcaIndexInput): Promise<string> {
  const observations = await getIpcaIndex(input.year_month, input.last_n_months ?? 12);

  if (observations.length === 0) {
    const msg = input.year_month
      ? `Número Índice IPCA não disponível para ${input.year_month}. ` +
        `Verifique se o mês já foi divulgado pelo IBGE.`
      : `Nenhum dado IPCA encontrado.`;
    return msg;
  }

  const lines = [
    `## Número Índice IPCA (NI)`,
    `**Fonte:** Banco Central do Brasil — SGS Série 1625 (NI) e 433 (variação mensal)`,
    `**Base:** dezembro/1993 = 100 (início do Plano Real)`,
    ``,
    `| Mês | NI IPCA | Var. Mensal (%) | IPCA 12m (%) |`,
    `|:---:|---:|---:|---:|`,
  ];

  for (const obs of observations) {
    const acum12m = obs.accumulated12m != null ? `${obs.accumulated12m.toFixed(2)}%` : "—";
    lines.push(
      `| ${obs.yearMonth} | ${obs.indexLevel.toFixed(4)} | ${obs.monthlyChange.toFixed(2)}% | ${acum12m} |`,
    );
  }

  if (input.year_month && observations.length === 1) {
    const obs = observations[0];
    lines.push(
      ``,
      `### Resumo — ${obs.yearMonth}`,
      `- **Número Índice:** ${obs.indexLevel.toFixed(4)} (base ago/1994 = 100)`,
      `- **Variação mensal:** ${obs.monthlyChange.toFixed(2)}%`,
      obs.accumulated12m != null
        ? `- **Acumulado 12m:** ${obs.accumulated12m.toFixed(2)}%`
        : "",
      ``,
      `**Como usar o NI:** Para calcular a variação IPCA entre dois meses:`,
      `\`variação = (NI_final / NI_inicial) - 1\``,
    );
  }

  return lines.filter((l) => l !== undefined).join("\n");
}
