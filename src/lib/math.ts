/**
 * Matemática de curvas de juros — convenção brasileira du/252.
 *
 * Terminologia:
 *   du   = dias úteis desde hoje até o vértice
 *   rate = taxa anual na convenção capitalização composta base 252
 *   PU   = preço unitário = 1000 / (1 + rate)^(du/252)
 */

// ── Fator de capitalização ────────────────────────────────────────────────────

/** Fator acumulado de um vértice: (1 + rate)^(du/252) */
export function factor(rate: number, du: number): number {
  return Math.pow(1 + rate, du / 252);
}

/** Taxa spot a partir de dois vértices interpolados. */
export function spotRate(du: number, du1: number, r1: number, du2: number, r2: number): number {
  if (du1 === du2) return r1;
  // Interpolação linear em taxa (padrão ANBIMA para interpolação entre vértices)
  const t = (du - du1) / (du2 - du1);
  return r1 + t * (r2 - r1);
}

// ── Taxa Forward ──────────────────────────────────────────────────────────────

/**
 * Taxa forward discreta entre os vértices t1 e t2 (em du252).
 *
 * fwd(t1, t2) = [ (1+r2)^(du2/252) / (1+r1)^(du1/252) ]^[252/(du2-du1)] - 1
 *
 * Se du1 = 0 (hoje), então fwd = r2 (taxa spot).
 */
export function forwardRate(
  r1: number, du1: number,
  r2: number, du2: number,
): number {
  if (du2 <= du1) throw new Error(`du2 (${du2}) deve ser maior que du1 (${du1})`);
  if (du1 === 0) return r2; // forward a partir de hoje é a própria taxa spot

  const f1 = factor(r1, du1);
  const f2 = factor(r2, du2);
  const deltaDu = du2 - du1;
  return Math.pow(f2 / f1, 252 / deltaDu) - 1;
}

// ── Inflação implícita (breakeven) ────────────────────────────────────────────

/**
 * Inflação implícita entre dois vértices iguais de curvas nominal e real.
 *
 * Fisher: (1 + r_nominal) = (1 + r_real) × (1 + inflação)
 * → inflação = (1 + r_nominal) / (1 + r_real) - 1
 *
 * Para curvas acumuladas over um prazo du:
 * inflação_acumulada = fator_nominal / fator_real - 1
 *
 * A taxa anualizada equivalente: ((inflação_acumulada + 1)^(252/du)) - 1
 */
export function impliedInflation(
  nominalRate: number,
  realRate: number,
  du: number,
): { accumulatedBreakeven: number; annualizedBreakeven: number } {
  const fNominal = factor(nominalRate, du);
  const fReal = factor(realRate, du);
  const accumulatedBreakeven = fNominal / fReal - 1;
  const annualizedBreakeven = Math.pow(1 + accumulatedBreakeven, 252 / du) - 1;
  return { accumulatedBreakeven, annualizedBreakeven };
}

// ── Interpolação de curva ─────────────────────────────────────────────────────

export interface Vertex {
  du: number;
  rate: number;
  date?: string;
}

/**
 * Interpola uma taxa spot para qualquer du dentro do range de vértices.
 * Usa interpolação linear em taxa (flat extrapolation nas pontas).
 */
export function interpolateRate(vertices: Vertex[], targetDu: number): number {
  if (vertices.length === 0) throw new Error("Curva sem vértices");

  const sorted = [...vertices].sort((a, b) => a.du - b.du);

  if (targetDu <= sorted[0].du) return sorted[0].rate;
  if (targetDu >= sorted[sorted.length - 1].du) return sorted[sorted.length - 1].rate;

  let lo = sorted[0];
  let hi = sorted[sorted.length - 1];

  for (let i = 0; i < sorted.length - 1; i++) {
    if (sorted[i].du <= targetDu && sorted[i + 1].du >= targetDu) {
      lo = sorted[i];
      hi = sorted[i + 1];
      break;
    }
  }

  return spotRate(targetDu, lo.du, lo.rate, hi.du, hi.rate);
}

/**
 * Calcula todas as taxas forward consecutivas a partir de uma lista de vértices.
 * Retorna [{start_du, end_du, forward_rate}]
 */
export function allForwardRates(vertices: Vertex[]): Array<{
  startDu: number;
  endDu: number;
  forwardRate: number;
}> {
  const sorted = [...vertices].sort((a, b) => a.du - b.du);
  const result = [];

  // Forward de 0 até o primeiro vértice
  if (sorted.length > 0) {
    result.push({
      startDu: 0,
      endDu: sorted[0].du,
      forwardRate: sorted[0].rate,
    });
  }

  for (let i = 0; i < sorted.length - 1; i++) {
    result.push({
      startDu: sorted[i].du,
      endDu: sorted[i + 1].du,
      forwardRate: forwardRate(
        sorted[i].rate, sorted[i].du,
        sorted[i + 1].rate, sorted[i + 1].du,
      ),
    });
  }

  return result;
}

// ── Formatação ────────────────────────────────────────────────────────────────

export function pct(rate: number, decimals = 4): string {
  return (rate * 100).toFixed(decimals) + "%";
}
