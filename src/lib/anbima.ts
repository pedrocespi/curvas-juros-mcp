/**
 * Fetcher ANBIMA — curvas de estrutura a termo de taxas de juros.
 *
 * Endpoint público (sem autenticação):
 *   POST https://www.anbima.com.br/informacoes/est-termo/CZ-down.asp
 *   Body: Tipo=<tipo>&Data=<DD/MM/YYYY>&saida=csv
 *
 * Tipos suportados:
 *   - "PRE"  → curva pré-fixada (DI/LTN/NTN-F)
 *   - "IPCA" → curva de juros reais (NTN-B/IPCA+)
 *
 * Formato de resposta (CSV):
 *   Vertex;Taxa Spot;Taxa Forward
 *   252;0.1050;0.1050
 *   ...
 */

import axios from "axios";
import NodeCache from "node-cache";
import type { Vertex } from "./math.js";
import { countBusinessDays, fromKey, toKey } from "./calendar.js";

const cache = new NodeCache({ stdTTL: 3600 }); // 1h cache

export type CurveType = "PRE" | "IPCA";

export interface AnbimaCurvePoint {
  du: number;
  spotRate: number;
  forwardRate: number;
  date?: string;
}

// ── Fetch ANBIMA ──────────────────────────────────────────────────────────────

async function fetchAnbimaCurveRaw(tipo: CurveType, dateKey: string): Promise<string> {
  const [year, month, day] = dateKey.split("-");
  const dataBR = `${day}/${month}/${year}`;

  const response = await axios.post(
    "https://www.anbima.com.br/informacoes/est-termo/CZ-down.asp",
    new URLSearchParams({
      Tipo: tipo,
      Data: dataBR,
      saida: "csv",
    }).toString(),
    {
      headers: {
        "Content-Type": "application/x-www-form-urlencoded",
        "User-Agent": "curvas-juros-mcp/1.0",
        Referer: "https://www.anbima.com.br/pt_br/informar/precos-e-indices/estudo-da-estrutura-a-termo/ettj.htm",
      },
      timeout: 15000,
      responseType: "text",
    },
  );

  return response.data as string;
}

/**
 * Parse do CSV retornado pela ANBIMA.
 *
 * Formato real (verificado 2026-05):
 *   <data>;Beta 1;Beta 2;...
 *   PREFIXADOS;<betas>
 *   IPCA;<betas>
 *
 *   ETTJ Inflação Implícita (IPCA)
 *   Vertices;ETTJ IPCA;ETTJ PREF;Inflação Implícita
 *   126;8,8514;14,0346;4,7617
 *   252;8,1740;13,8467;5,2440
 *   ...
 *
 * Retorna AnbimaCurvePoint com spotRate= taxa % ÷ 100 para o tipo solicitado.
 */
function parseAnbimaCsv(raw: string, tipo: CurveType): AnbimaCurvePoint[] {
  const lines = raw
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  // Localizar seção de dados ETTJ
  let dataStart = -1;
  for (let i = 0; i < lines.length; i++) {
    if (lines[i].toLowerCase().includes("vertices")) {
      dataStart = i + 1; // linha seguinte é o primeiro dado
      break;
    }
  }

  if (dataStart < 0) return [];

  const points: AnbimaCurvePoint[] = [];

  for (let i = dataStart; i < lines.length; i++) {
    const line = lines[i];
    // Linhas de dados começam com dígito (pode ter ponto separador de milhar)
    if (!/^[\d.]/.test(line)) continue;

    const parts = line.split(";");
    if (parts.length < 3) continue;

    // du: remove ponto separador de milhar (ex.: "1.008" → 1008)
    const du = parseInt(parts[0].replace(/\./g, ""), 10);
    if (isNaN(du) || du <= 0) continue;

    // Coluna 1 = ETTJ IPCA, Coluna 2 = ETTJ PRE, Coluna 3 = Inflação Implícita
    const rawIpca = parts[1].replace(",", ".");
    const rawPre = parts[2].replace(",", ".");
    const rawInfl = parts[3]?.replace(",", ".") ?? "";

    const rIpca = rawIpca ? parseFloat(rawIpca) / 100 : NaN;
    const rPre = rawPre ? parseFloat(rawPre) / 100 : NaN;
    const rInfl = rawInfl ? parseFloat(rawInfl) / 100 : NaN;

    const spotRate = tipo === "PRE" ? rPre : rIpca;
    if (isNaN(spotRate)) continue;

    points.push({
      du,
      spotRate,
      forwardRate: spotRate, // forward calculado em math.ts
    });
  }

  return points.sort((a, b) => a.du - b.du);
}

/**
 * Parse completo retornando todas as três séries de uma vez:
 * PRE, IPCA e inflação implícita.
 */
export interface AnbimaFullCurve {
  date: string;
  pre: AnbimaCurvePoint[];
  ipca: AnbimaCurvePoint[];
  impliedInflation: Array<{ du: number; breakeven: number }>;
}

export function parseAnbimaFullCsv(raw: string, refDate: string): AnbimaFullCurve {
  const lines = raw.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const base = fromKey(refDate);

  let dataStart = -1;
  for (let i = 0; i < lines.length; i++) {
    if (lines[i].toLowerCase().includes("vertices")) {
      dataStart = i + 1;
      break;
    }
  }

  const pre: AnbimaCurvePoint[] = [];
  const ipca: AnbimaCurvePoint[] = [];
  const impliedInflation: Array<{ du: number; breakeven: number }> = [];

  if (dataStart < 0) return { date: refDate, pre, ipca, impliedInflation };

  for (let i = dataStart; i < lines.length; i++) {
    const line = lines[i];
    if (!/^[\d.]/.test(line)) continue;

    const parts = line.split(";");
    if (parts.length < 3) continue;

    const du = parseInt(parts[0].replace(/\./g, ""), 10);
    if (isNaN(du) || du <= 0) continue;

    const rIpca = parts[1] ? parseFloat(parts[1].replace(",", ".")) / 100 : NaN;
    const rPre = parts[2] ? parseFloat(parts[2].replace(",", ".")) / 100 : NaN;
    const rInfl = parts[3] ? parseFloat(parts[3].replace(",", ".")) / 100 : NaN;

    const dateStr = projectDateFromDu(base, du);

    if (!isNaN(rIpca)) ipca.push({ du, spotRate: rIpca, forwardRate: rIpca, date: dateStr });
    if (!isNaN(rPre)) pre.push({ du, spotRate: rPre, forwardRate: rPre, date: dateStr });
    if (!isNaN(rInfl)) impliedInflation.push({ du, breakeven: rInfl });
  }

  return { date: refDate, pre, ipca, impliedInflation };
}

// ── API pública ───────────────────────────────────────────────────────────────

/**
 * Retorna vértices da curva ANBIMA para uma data (YYYY-MM-DD).
 * Usa cache de 1h para evitar requisições redundantes.
 */
export async function getAnbimaCurve(
  tipo: CurveType,
  dateKey: string,
): Promise<AnbimaCurvePoint[]> {
  const cacheKey = `anbima:${tipo}:${dateKey}`;
  const cached = cache.get<AnbimaCurvePoint[]>(cacheKey);
  if (cached) return cached;

  const raw = await fetchAnbimaCurveRaw(tipo, dateKey);
  const points = parseAnbimaCsv(raw, tipo);

  if (points.length === 0) {
    throw new Error(
      `ANBIMA não retornou dados para ${tipo} em ${dateKey}. ` +
      `Verifique se é um dia útil e se os dados já foram publicados (após ~14h).`,
    );
  }

  // Adiciona data calendário de cada vértice (base = data da curva)
  const base = fromKey(dateKey);
  for (const p of points) {
    // du = dias úteis a partir de today (D+0 = vértice 0 = data da curva)
    // Para obter a data calendário do vértice, somamos dias úteis
    // Simplificação: usamos countBusinessDays retroativo não é direto,
    // então calculamos projetando du dias úteis a partir da data base
    p.date = projectDateFromDu(base, p.du);
  }

  cache.set(cacheKey, points);
  return points;
}

/**
 * Projeta a data calendário adicionando du dias úteis a partir de base.
 * (Necessário para mostrar a data de vencimento de cada vértice)
 */
function projectDateFromDu(base: Date, du: number): string {
  let d = new Date(base);
  let remaining = du;

  // Avança contando apenas dias úteis
  while (remaining > 0) {
    d.setDate(d.getDate() + 1);
    const dow = d.getDay();
    if (dow !== 0 && dow !== 6) remaining--; // simplificado: sem feriados na projeção futura
  }
  return toKey(d);
}

/**
 * Converte AnbimaCurvePoint[] para Vertex[] (compatível com lib/math.ts)
 */
export function toVertices(points: AnbimaCurvePoint[]): Vertex[] {
  return points.map((p) => ({
    du: p.du,
    rate: p.spotRate,
    date: p.date,
  }));
}
