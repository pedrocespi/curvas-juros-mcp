/**
 * Tool: get_historical_curves
 * Curvas spot + forward para cada dia útil em um intervalo de datas.
 */

import { getAnbimaCurve, toVertices } from "../lib/anbima.js";
import { getTesouroCurveVertices } from "../lib/tesouro.js";
import { businessDaysInRange, fromKey, toKey } from "../lib/calendar.js";
import { allForwardRates, impliedInflation, interpolateRate, pct, type Vertex } from "../lib/math.js";
import type { HistoricalCurvesInput } from "../types/schemas.js";

async function fetchCurve(
  tipo: "PRE" | "IPCA",
  dateKey: string,
): Promise<Vertex[]> {
  try {
    return toVertices(await getAnbimaCurve(tipo, dateKey));
  } catch {
    return getTesouroCurveVertices(tipo, dateKey);
  }
}

interface DayResult {
  date: string;
  pre?: { vertices: Vertex[]; forwards: ReturnType<typeof allForwardRates> };
  ipca?: { vertices: Vertex[]; forwards: ReturnType<typeof allForwardRates> };
  breakeven?: Array<{ du: number; nominal: number; real: number; breakeven: number }>;
}

export async function getHistoricalCurves(input: HistoricalCurvesInput): Promise<string> {
  const start = fromKey(input.start_date);
  const end = fromKey(input.end_date);

  const days = businessDaysInRange(start, end);

  if (days.length === 0) {
    return "Nenhum dia útil encontrado no intervalo informado.";
  }

  if (days.length > 63) {
    return (
      `O intervalo solicitado contém ${days.length} dias úteis (máx. 63 ≈ 3 meses). ` +
      `Reduza o intervalo para garantir performance e respeitar rate limits das fontes de dados.`
    );
  }

  const results: DayResult[] = [];
  const includeBoth = input.curve_type === "BOTH";
  const includePre = input.curve_type === "PRE" || includeBoth;
  const includeIpca = input.curve_type === "IPCA" || includeBoth;
  const includeInflation = input.include_implied_inflation && includeBoth;

  for (const day of days) {
    const dateKey = toKey(day);
    const dayResult: DayResult = { date: dateKey };

    try {
      const [preV, ipcaV] = await Promise.all([
        includePre ? fetchCurve("PRE", dateKey) : Promise.resolve([]),
        includeIpca ? fetchCurve("IPCA", dateKey) : Promise.resolve([]),
      ]);

      if (includePre && preV.length > 0) {
        dayResult.pre = {
          vertices: preV,
          forwards: input.include_forward ? allForwardRates(preV) : [],
        };
      }

      if (includeIpca && ipcaV.length > 0) {
        dayResult.ipca = {
          vertices: ipcaV,
          forwards: input.include_forward ? allForwardRates(ipcaV) : [],
        };
      }

      if (includeInflation && preV.length > 0 && ipcaV.length > 0) {
        const ipcaMin = Math.min(...ipcaV.map((v) => v.du));
        const ipcaMax = Math.max(...ipcaV.map((v) => v.du));

        dayResult.breakeven = preV
          .filter((v) => v.du >= ipcaMin && v.du <= ipcaMax)
          .map((v) => {
            const rReal = interpolateRate(ipcaV, v.du);
            const { annualizedBreakeven } = impliedInflation(v.rate, rReal, v.du);
            return { du: v.du, nominal: v.rate, real: rReal, breakeven: annualizedBreakeven };
          });
      }
    } catch {
      // Dia sem dados — registra e continua
      results.push({ date: dateKey });
      continue;
    }

    results.push(dayResult);
  }

  return formatHistorical(results, input);
}

function formatHistorical(results: DayResult[], input: HistoricalCurvesInput): string {
  const lines: string[] = [
    `## Curvas Históricas — ${input.curve_type}`,
    `**Período:** ${input.start_date} → ${input.end_date}  |  **Dias úteis:** ${results.length}`,
    "",
  ];

  for (const day of results) {
    lines.push(`### ${day.date}`);

    if (!day.pre && !day.ipca) {
      lines.push("_Dados não disponíveis para esta data._\n");
      continue;
    }

    if (day.pre && day.pre.vertices.length > 0) {
      lines.push("**Curva PRE (Spot)**");
      lines.push("| du | Taxa |");
      lines.push("|:---:|---:|");
      for (const v of day.pre.vertices) {
        lines.push(`| ${v.du} | ${pct(v.rate, 4)} |`);
      }

      if (input.include_forward && day.pre.forwards.length > 0) {
        lines.push("");
        lines.push("**Forward PRE**");
        lines.push("| Início | Fim | Fwd |");
        lines.push("|:---:|:---:|---:|");
        for (const f of day.pre.forwards) {
          lines.push(`| ${f.startDu} | ${f.endDu} | ${pct(f.forwardRate, 4)} |`);
        }
      }
    }

    if (day.ipca && day.ipca.vertices.length > 0) {
      lines.push("");
      lines.push("**Curva IPCA+ (Spot)**");
      lines.push("| du | Taxa Real |");
      lines.push("|:---:|---:|");
      for (const v of day.ipca.vertices) {
        lines.push(`| ${v.du} | ${pct(v.rate, 4)} |`);
      }

      if (input.include_forward && day.ipca.forwards.length > 0) {
        lines.push("");
        lines.push("**Forward IPCA+**");
        lines.push("| Início | Fim | Fwd Real |");
        lines.push("|:---:|:---:|---:|");
        for (const f of day.ipca.forwards) {
          lines.push(`| ${f.startDu} | ${f.endDu} | ${pct(f.forwardRate, 4)} |`);
        }
      }
    }

    if (day.breakeven && day.breakeven.length > 0) {
      lines.push("");
      lines.push("**Inflação Implícita (Breakeven)**");
      lines.push("| du | Nominal | Real | Breakeven |");
      lines.push("|:---:|---:|---:|---:|");
      for (const b of day.breakeven) {
        lines.push(`| ${b.du} | ${pct(b.nominal, 4)} | ${pct(b.real, 4)} | **${pct(b.breakeven, 4)}** |`);
      }
    }

    lines.push("");
  }

  return lines.join("\n");
}
