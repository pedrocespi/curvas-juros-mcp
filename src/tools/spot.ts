/**
 * Tool: get_spot_curve
 * Retorna vértices da curva spot (pré ou IPCA+) para uma data.
 */

import { getAnbimaCurve, toVertices, type CurveType } from "../lib/anbima.js";
import { getTesouroCurveVertices } from "../lib/tesouro.js";
import { prevBusinessDay, toKey } from "../lib/calendar.js";
import { pct } from "../lib/math.js";
import type { SpotCurveInput } from "../types/schemas.js";

export interface SpotCurveResult {
  date: string;
  curve_type: CurveType;
  source: string;
  vertices: Array<{
    du: number;
    maturity_date: string;
    spot_rate: number;
    spot_rate_pct: string;
  }>;
}

async function fetchVertices(curveType: CurveType, dateKey: string, source: string) {
  if (source === "anbima") {
    const points = await getAnbimaCurve(curveType, dateKey);
    return { vertices: toVertices(points), source: "ANBIMA" };
  }
  if (source === "tesouro") {
    const v = await getTesouroCurveVertices(curveType, dateKey);
    return { vertices: v, source: "Tesouro Direto" };
  }

  // auto: tenta ANBIMA, fallback para Tesouro
  try {
    const points = await getAnbimaCurve(curveType, dateKey);
    return { vertices: toVertices(points), source: "ANBIMA" };
  } catch {
    const v = await getTesouroCurveVertices(curveType, dateKey);
    return { vertices: v, source: "Tesouro Direto (fallback)" };
  }
}

export async function getSpotCurve(input: SpotCurveInput): Promise<string> {
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const lastBd = prevBusinessDay(today);
  const dateKey = input.date ?? toKey(lastBd);
  const source = input.source ?? "auto";

  const { vertices, source: usedSource } = await fetchVertices(
    input.curve_type,
    dateKey,
    source,
  );

  if (vertices.length === 0) {
    return `Nenhum vértice encontrado para curva ${input.curve_type} em ${dateKey}.`;
  }

  const result: SpotCurveResult = {
    date: dateKey,
    curve_type: input.curve_type,
    source: usedSource,
    vertices: vertices.map((v) => ({
      du: v.du,
      maturity_date: v.date ?? "",
      spot_rate: v.rate,
      spot_rate_pct: pct(v.rate, 4),
    })),
  };

  return formatSpotCurve(result);
}

function formatSpotCurve(r: SpotCurveResult): string {
  const curveName = r.curve_type === "PRE"
    ? "Curva Pré-Fixada (DI/LTN/NTN-F)"
    : "Curva IPCA+ (NTN-B — Juros Reais)";

  const header = [
    `## ${curveName}`,
    `**Data:** ${r.date}  |  **Fonte:** ${r.source}`,
    "",
    "| Vértice (du) | Vencimento | Taxa Spot (% a.a.) |",
    "|:---:|:---:|---:|",
  ].join("\n");

  const rows = r.vertices
    .map((v) => `| ${v.du} | ${v.maturity_date} | ${v.spot_rate_pct} |`)
    .join("\n");

  const summary = [
    "",
    `**Vértices:** ${r.vertices.length}`,
    `**Prazo mínimo:** ${r.vertices[0]?.du} du (${r.vertices[0]?.maturity_date})`,
    `**Prazo máximo:** ${r.vertices[r.vertices.length - 1]?.du} du (${r.vertices[r.vertices.length - 1]?.maturity_date})`,
    `**Taxa curta:** ${r.vertices[0]?.spot_rate_pct}`,
    `**Taxa longa:** ${r.vertices[r.vertices.length - 1]?.spot_rate_pct}`,
  ].join("\n");

  return [header, rows, summary].join("\n");
}
