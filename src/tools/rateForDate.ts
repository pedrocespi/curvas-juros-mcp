/**
 * Tool: get_rate_for_date
 * Retorna a taxa spot interpolada para uma data futura específica.
 *
 * Converte a data alvo em du (dias úteis a partir da data de referência da curva)
 * e interpola linearmente entre os vértices ANBIMA.
 */

import { getAnbimaCurve, toVertices } from "../lib/anbima.js";
import { getTesouroCurveVertices } from "../lib/tesouro.js";
import { countBusinessDays, fromKey, isBusinessDay, prevBusinessDay, toKey } from "../lib/calendar.js";
import { interpolateRate, pct } from "../lib/math.js";
import { z } from "zod";

export const RateForDateSchema = z.object({
  target_date: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .describe("Data futura alvo no formato YYYY-MM-DD (ex.: 2028-01-01)"),
  curve_type: z.enum(["PRE", "IPCA"]).describe("PRE = nominal, IPCA = juros reais"),
  curve_date: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional()
    .describe("Data de referência da curva (padrão: último dia útil disponível)"),
  source: z.enum(["anbima", "tesouro", "auto"]).default("auto").optional(),
});

export type RateForDateInput = z.infer<typeof RateForDateSchema>;

export async function getRateForDate(input: RateForDateInput): Promise<string> {
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const lastBd = prevBusinessDay(today);
  const curveDateKey = input.curve_date ?? toKey(lastBd);

  const targetDate = fromKey(input.target_date);
  targetDate.setHours(0, 0, 0, 0);
  const curveDate = fromKey(curveDateKey);
  curveDate.setHours(0, 0, 0, 0);

  if (targetDate <= curveDate) {
    return `A data alvo (${input.target_date}) deve ser posterior à data da curva (${curveDateKey}).`;
  }

  // Calcula du da data alvo em relação à data da curva
  const du = countBusinessDays(curveDate, targetDate);

  // Busca vértices
  let vertices;
  let usedSource: string;
  const src = input.source ?? "auto";

  if (src === "anbima") {
    vertices = toVertices(await getAnbimaCurve(input.curve_type, curveDateKey));
    usedSource = "ANBIMA";
  } else if (src === "tesouro") {
    vertices = await getTesouroCurveVertices(input.curve_type, curveDateKey);
    usedSource = "Tesouro Direto";
  } else {
    try {
      vertices = toVertices(await getAnbimaCurve(input.curve_type, curveDateKey));
      usedSource = "ANBIMA";
    } catch {
      vertices = await getTesouroCurveVertices(input.curve_type, curveDateKey);
      usedSource = "Tesouro Direto (fallback)";
    }
  }

  if (vertices.length === 0) {
    return `Nenhum dado de curva disponível para ${input.curve_type} em ${curveDateKey}.`;
  }

  const minDu = Math.min(...vertices.map((v) => v.du));
  const maxDu = Math.max(...vertices.map((v) => v.du));

  const interpolated = interpolateRate(vertices, du);
  const isExtrapolated = du < minDu || du > maxDu;

  const curveName = input.curve_type === "PRE" ? "Pré-Fixada (nominal)" : "IPCA+ (juros reais)";

  const lines = [
    `## Taxa Spot para Data Alvo`,
    `**Curva:** ${curveName}  |  **Fonte:** ${usedSource}`,
    `**Data da curva:** ${curveDateKey}  |  **Data alvo:** ${input.target_date}`,
    `**Dias úteis (du):** ${du}`,
    ``,
    `### Resultado`,
    `| Parâmetro | Valor |`,
    `|---|---:|`,
    `| Data alvo | ${input.target_date} |`,
    `| du (da curva) | ${du} |`,
    `| **Taxa spot ${input.curve_type}** | **${pct(interpolated, 4)}** |`,
    `| Método | ${isExtrapolated ? "Extrapolação flat (fora do range de vértices)" : "Interpolação linear"} |`,
    ``,
  ];

  if (isExtrapolated) {
    lines.push(
      `> ⚠️ A data alvo está ${du < minDu ? "antes do vértice mínimo" : "além do vértice máximo"} ` +
      `(range: ${minDu}–${maxDu} du). Taxa extrapolada flat da ponta mais próxima.`,
    );
  } else {
    // Mostra vértices vizinhos
    const sorted = [...vertices].sort((a, b) => a.du - b.du);
    const lo = sorted.filter((v) => v.du <= du).at(-1)!;
    const hi = sorted.filter((v) => v.du >= du)[0]!;

    if (lo && hi && lo.du !== hi.du) {
      lines.push(`**Interpolação entre vértices:**`);
      lines.push(`| Vértice | du | Taxa |`);
      lines.push(`|---|:---:|---:|`);
      lines.push(`| Inferior | ${lo.du} | ${pct(lo.rate, 4)} |`);
      lines.push(`| **Alvo** | **${du}** | **${pct(interpolated, 4)}** |`);
      lines.push(`| Superior | ${hi.du} | ${pct(hi.rate, 4)} |`);
    }
  }

  return lines.join("\n");
}
