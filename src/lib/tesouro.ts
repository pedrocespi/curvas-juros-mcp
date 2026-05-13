/**
 * Fallback: Tesouro Direto JSON público.
 *
 * Endpoint: GET https://www.tesourodireto.com.br/json/br/com/b3/tesourodireto/api/treasurybondsapi.json
 * Retorna preços e taxas em tempo real dos títulos do Tesouro Nacional.
 *
 * Usado como fallback quando ANBIMA não retornar dados (ex.: dados não
 * publicados ainda, feriado, ou restrição de acesso).
 *
 * Títulos mapeados:
 *   - Tesouro Prefixado (LTN)       → curva PRE
 *   - Tesouro Prefixado com Juros (NTN-F) → curva PRE
 *   - Tesouro IPCA+ (NTN-B Principal) → curva IPCA
 *   - Tesouro IPCA+ com Juros (NTN-B) → curva IPCA
 */

import axios from "axios";
import NodeCache from "node-cache";
import { countBusinessDays, fromKey, isBusinessDay, prevBusinessDay, toKey } from "./calendar.js";
import type { Vertex } from "./math.js";

const cache = new NodeCache({ stdTTL: 900 }); // 15min cache

// ── Tipos da API do Tesouro ───────────────────────────────────────────────────

interface TesouroBond {
  cd_ativo: string;               // ex.: "LTN", "NTN-B"
  nm_ativo: string;               // nome completo
  dt_vencimento: string;          // "YYYY-MM-DDT00:00:00" ou "DD/MM/YYYY"
  tx_compra: number | null;       // taxa de compra (% a.a.)
  tx_venda: number | null;        // taxa de venda (% a.a.)
  pu_compra: number | null;
  pu_venda: number | null;
}

interface TesouroApiResponse {
  response: {
    TrsrBdTradgList: Array<{
      TrsrBd: TesouroBond;
    }>;
  };
}

// ── Fetch ─────────────────────────────────────────────────────────────────────

async function fetchTesouroData(): Promise<TesouroBond[]> {
  const cached = cache.get<TesouroBond[]>("tesouro:live");
  if (cached) return cached;

  const response = await axios.get<TesouroApiResponse>(
    "https://www.tesourodireto.com.br/json/br/com/b3/tesourodireto/api/treasurybondsapi.json",
    {
      headers: {
        "User-Agent":
          "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36",
        Accept: "application/json, */*",
        Referer: "https://www.tesourodireto.com.br/",
        Origin: "https://www.tesourodireto.com.br",
      },
      timeout: 10000,
    },
  );

  const bonds = response.data.response.TrsrBdTradgList.map((b) => b.TrsrBd);
  cache.set("tesouro:live", bonds);
  return bonds;
}

// ── Parse ─────────────────────────────────────────────────────────────────────

function parseMaturityDate(raw: string): Date {
  // Formato ISO: "2030-01-01T00:00:00"
  if (raw.includes("T")) return new Date(raw.split("T")[0]);
  // Formato BR: "01/01/2030"
  const [d, m, y] = raw.split("/");
  return new Date(`${y}-${m}-${d}`);
}

const PRE_NAMES = ["ltn", "ntn-f", "prefixado"];
const IPCA_NAMES = ["ntn-b", "ipca+"];

function isCurveType(bond: TesouroBond, tipo: "PRE" | "IPCA"): boolean {
  const name = bond.nm_ativo.toLowerCase();
  if (tipo === "PRE") return PRE_NAMES.some((n) => name.includes(n));
  return IPCA_NAMES.some((n) => name.includes(n));
}

/**
 * Monta vértices de curva a partir dos dados ao vivo do Tesouro Direto.
 * Usa mid-rate = (taxa_compra + taxa_venda) / 2.
 * du = dias úteis entre hoje e o vencimento do título.
 */
export async function getTesouroCurveVertices(
  tipo: "PRE" | "IPCA",
  referenceDate?: string,
): Promise<Vertex[]> {
  const bonds = await fetchTesouroData();
  const today = referenceDate ? fromKey(referenceDate) : new Date();
  today.setHours(0, 0, 0, 0);

  const vertices: Vertex[] = [];

  for (const bond of bonds) {
    if (!isCurveType(bond, tipo)) continue;
    if (!bond.tx_compra && !bond.tx_venda) continue;

    const maturity = parseMaturityDate(bond.dt_vencimento);
    maturity.setHours(0, 0, 0, 0);

    if (maturity <= today) continue;

    const du = countBusinessDays(today, maturity);
    if (du <= 0) continue;

    const rate =
      bond.tx_compra && bond.tx_venda
        ? ((bond.tx_compra + bond.tx_venda) / 2) / 100
        : ((bond.tx_compra ?? bond.tx_venda ?? 0)) / 100;

    vertices.push({
      du,
      rate,
      date: toKey(maturity),
    });
  }

  // Remove duplicatas (mesmo du) mantendo o primeiro
  const seen = new Set<number>();
  const deduped = vertices
    .sort((a, b) => a.du - b.du)
    .filter((v) => {
      if (seen.has(v.du)) return false;
      seen.add(v.du);
      return true;
    });

  return deduped;
}
