/**
 * Tool: get_forward_rates
 * Calcula taxas forward entre vértices da curva.
 *
 * fwd(t1,t2) = [(1+r2)^(du2/252) / (1+r1)^(du1/252)]^[252/(du2-du1)] - 1
 */

import { getAnbimaCurve, toVertices } from "../lib/anbima.js";
import { getTesouroCurveVertices } from "../lib/tesouro.js";
import { prevBusinessDay, toKey, addBusinessDays } from "../lib/calendar.js";
import { allForwardRates, forwardRate, interpolateRate, pct, type Vertex } from "../lib/math.js";
import type { ForwardRatesInput } from "../types/schemas.js";

async function getVertices(curveType: "PRE" | "IPCA", dateKey: string, source: string): Promise<{ vertices: Vertex[]; source: string }> {
  if (source === "anbima") {
    return { vertices: toVertices(await getAnbimaCurve(curveType, dateKey)), source: "ANBIMA" };
  }
  if (source === "tesouro") {
    return { vertices: await getTesouroCurveVertices(curveType, dateKey), source: "Tesouro Direto" };
  }
  try {
    return { vertices: toVertices(await getAnbimaCurve(curveType, dateKey)), source: "ANBIMA" };
  } catch {
    return { vertices: await getTesouroCurveVertices(curveType, dateKey), source: "Tesouro Direto (fallback)" };
  }
}

export async function getForwardRates(input: ForwardRatesInput): Promise<string> {
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const lastBd = prevBusinessDay(today);
  const dateKey = input.date ?? toKey(lastBd);
  const source = input.source ?? "auto";

  const { vertices, source: usedSource } = await getVertices(input.curve_type, dateKey, source);

  if (vertices.length === 0) {
    return `Nenhum vértice encontrado para curva ${input.curve_type} em ${dateKey}.`;
  }

  const sorted = [...vertices].sort((a, b) => a.du - b.du);
  const maxDu = sorted[sorted.length - 1].du;

  // Filtra vértices pelo range solicitado
  let working = sorted;
  if (input.from_du !== undefined || input.to_du !== undefined) {
    const fromDu = input.from_du ?? 0;
    const toDu = input.to_du ?? maxDu;

    // Interpola rate no from_du se necessário
    const rFrom = fromDu === 0 ? 0 : interpolateRate(sorted, fromDu);
    const rTo = interpolateRate(sorted, toDu);

    // Adiciona pontos de fronteira se não existirem
    const hasFrom = sorted.some((v) => v.du === fromDu);
    const hasTo = sorted.some((v) => v.du === toDu);

    const points = [...sorted];
    if (!hasFrom && fromDu > 0) points.push({ du: fromDu, rate: rFrom });
    if (!hasTo) points.push({ du: toDu, rate: rTo });

    working = points
      .filter((v) => v.du >= fromDu && v.du <= toDu)
      .sort((a, b) => a.du - b.du);
  }

  const forwards = allForwardRates(working);

  const curveName = input.curve_type === "PRE" ? "Pré-Fixada" : "IPCA+";
  const lines = [
    `## Taxas Forward — Curva ${curveName}`,
    `**Data:** ${dateKey}  |  **Fonte:** ${usedSource}`,
    "",
    "| Início (du) | Fim (du) | ΔDU | Taxa Forward (% a.a.) |",
    "|:---:|:---:|:---:|---:|",
  ];

  for (const f of forwards) {
    const delta = f.endDu - f.startDu;
    lines.push(
      `| ${f.startDu} | ${f.endDu} | ${delta} | ${pct(f.forwardRate, 4)} |`,
    );
  }

  lines.push("");
  lines.push(
    `**Convenção:** base 252 dias úteis, capitalização composta discreta`,
    `**Fórmula:** fwd(t₁,t₂) = [(1+r₂)^(du₂/252) / (1+r₁)^(du₁/252)]^[252/(du₂−du₁)] − 1`,
  );

  return lines.join("\n");
}
