/**
 * Tool: get_implied_inflation
 * Retorna a inflação implícita (breakeven) por vértice.
 *
 * inflação(du) = (1 + r_nominal)^(du/252) / (1 + r_real)^(du/252) - 1  [acumulada]
 * anualizada   = (1 + acumulada)^(252/du) - 1
 */

import { getAnbimaCurve, toVertices } from "../lib/anbima.js";
import { getTesouroCurveVertices } from "../lib/tesouro.js";
import { prevBusinessDay, toKey } from "../lib/calendar.js";
import { impliedInflation, interpolateRate, pct, type Vertex } from "../lib/math.js";
import type { ImpliedInflationInput } from "../types/schemas.js";

async function fetchCurve(tipo: "PRE" | "IPCA", dateKey: string, source: string): Promise<Vertex[]> {
  if (source === "anbima") {
    return toVertices(await getAnbimaCurve(tipo, dateKey));
  }
  if (source === "tesouro") {
    return getTesouroCurveVertices(tipo, dateKey);
  }
  try {
    return toVertices(await getAnbimaCurve(tipo, dateKey));
  } catch {
    return getTesouroCurveVertices(tipo, dateKey);
  }
}

export async function getImpliedInflation(input: ImpliedInflationInput): Promise<string> {
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const lastBd = prevBusinessDay(today);
  const dateKey = input.date ?? toKey(lastBd);
  const source = input.source ?? "auto";

  const [preVertices, ipcaVertices] = await Promise.all([
    fetchCurve("PRE", dateKey, source),
    fetchCurve("IPCA", dateKey, source),
  ]);

  if (preVertices.length === 0 || ipcaVertices.length === 0) {
    return `Dados insuficientes para calcular inflação implícita em ${dateKey}.`;
  }

  // Usa os vértices da curva PRE como referência e interpola IPCA+ nos mesmos pontos
  const sorted = [...preVertices].sort((a, b) => a.du - b.du);

  const ipcaMin = Math.min(...ipcaVertices.map((v) => v.du));
  const ipcaMax = Math.max(...ipcaVertices.map((v) => v.du));

  const lines = [
    `## Inflação Implícita (Breakeven)`,
    `**Data:** ${dateKey}  |  **Fonte:** ${source === "auto" ? "ANBIMA / Tesouro Direto" : source}`,
    `**Metodologia:** Fisher — inflação = (1+r_nominal)/(1+r_real) − 1 (anualizada base 252)`,
    "",
    "| Vértice (du) | Taxa Nominal PRE | Taxa Real IPCA+ | Inflação Implícita (a.a.) |",
    "|:---:|---:|---:|---:|",
  ];

  for (const v of sorted) {
    if (v.du < ipcaMin || v.du > ipcaMax) continue; // fora do range IPCA+

    const rReal = interpolateRate(ipcaVertices, v.du);
    const { annualizedBreakeven } = impliedInflation(v.rate, rReal, v.du);

    lines.push(
      `| ${v.du} | ${pct(v.rate, 4)} | ${pct(rReal, 4)} | **${pct(annualizedBreakeven, 4)}** |`,
    );
  }

  lines.push("");
  lines.push(
    "**Interpretação:** A inflação implícita representa o breakeven entre investir em título",
    "nominal (PRE) vs. título real (IPCA+). Se a inflação realizada for maior que o breakeven,",
    "o IPCA+ entrega retorno real superior.",
  );

  return lines.join("\n");
}
