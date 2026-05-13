/**
 * Calendário de dias úteis brasileiro.
 * Inclui feriados nacionais fixos e móveis (Carnaval, Paixão de Cristo,
 * Corpus Christi), calculados a partir da Páscoa (algoritmo de Butcher-Meeus).
 */

// ── Páscoa (algoritmo de Butcher-Meeus) ──────────────────────────────────────

function easterDate(year: number): Date {
  const a = year % 19;
  const b = Math.floor(year / 100);
  const c = year % 100;
  const d = Math.floor(b / 4);
  const e = b % 4;
  const f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4);
  const k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const month = Math.floor((h + l - 7 * m + 114) / 31); // 1-based
  const day = ((h + l - 7 * m + 114) % 31) + 1;
  return new Date(year, month - 1, day);
}

function addDays(date: Date, n: number): Date {
  const d = new Date(date);
  d.setDate(d.getDate() + n);
  return d;
}

// ── Chave YYYY-MM-DD ──────────────────────────────────────────────────────────

export function toKey(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function fromKey(key: string): Date {
  const [y, m, d] = key.split("-").map(Number);
  return new Date(y, m - 1, d);
}

// ── Feriados de um ano ────────────────────────────────────────────────────────

function holidaysForYear(year: number): Set<string> {
  const easter = easterDate(year);

  const fixed = [
    `${year}-01-01`, // Confraternização Universal
    `${year}-04-21`, // Tiradentes
    `${year}-05-01`, // Dia do Trabalho
    `${year}-09-07`, // Independência
    `${year}-10-12`, // N. Sra. Aparecida
    `${year}-11-02`, // Finados
    `${year}-11-15`, // Proclamação da República
    `${year}-11-20`, // Consciência Negra (lei 14.759/2023)
    `${year}-12-25`, // Natal
  ];

  const mobile = [
    toKey(addDays(easter, -48)), // Segunda de Carnaval
    toKey(addDays(easter, -47)), // Terça de Carnaval
    toKey(addDays(easter, -2)),  // Paixão de Cristo (Sexta-feira Santa)
    toKey(easter),               // Páscoa (opcional — mercado fecha)
    toKey(addDays(easter, 60)),  // Corpus Christi
  ];

  return new Set([...fixed, ...mobile]);
}

// ── Cache de feriados por ano ─────────────────────────────────────────────────

const holidayCache = new Map<number, Set<string>>();

function isHoliday(date: Date): boolean {
  const year = date.getFullYear();
  if (!holidayCache.has(year)) {
    holidayCache.set(year, holidaysForYear(year));
  }
  return holidayCache.get(year)!.has(toKey(date));
}

// ── API pública ───────────────────────────────────────────────────────────────

/** Retorna true se a data for um dia útil (Seg–Sex, não feriado). */
export function isBusinessDay(date: Date): boolean {
  const dow = date.getDay(); // 0=Dom, 6=Sab
  if (dow === 0 || dow === 6) return false;
  return !isHoliday(date);
}

/** Próximo dia útil (inclusive a própria data se for útil). */
export function nextBusinessDay(date: Date): Date {
  const d = new Date(date);
  while (!isBusinessDay(d)) d.setDate(d.getDate() + 1);
  return d;
}

/** Dia útil anterior (inclusive a própria data se for útil). */
export function prevBusinessDay(date: Date): Date {
  const d = new Date(date);
  while (!isBusinessDay(d)) d.setDate(d.getDate() - 1);
  return d;
}

/**
 * Conta dias úteis entre duas datas, inclusive start e exclusive end.
 * Convenção brasileira: du252.
 */
export function countBusinessDays(start: Date, end: Date): number {
  let count = 0;
  const d = new Date(start);
  d.setHours(0, 0, 0, 0);
  const e = new Date(end);
  e.setHours(0, 0, 0, 0);

  while (d < e) {
    if (isBusinessDay(d)) count++;
    d.setDate(d.getDate() + 1);
  }
  return count;
}

/**
 * Lista de todos os dias úteis em um intervalo [start, end] (inclusive).
 */
export function businessDaysInRange(start: Date, end: Date): Date[] {
  const days: Date[] = [];
  const d = new Date(start);
  d.setHours(0, 0, 0, 0);
  const e = new Date(end);
  e.setHours(0, 0, 0, 0);

  while (d <= e) {
    if (isBusinessDay(d)) days.push(new Date(d));
    d.setDate(d.getDate() + 1);
  }
  return days;
}

/**
 * Adiciona N dias úteis a uma data.
 */
export function addBusinessDays(date: Date, n: number): Date {
  let d = new Date(date);
  let remaining = Math.abs(n);
  const step = n >= 0 ? 1 : -1;

  while (remaining > 0) {
    d.setDate(d.getDate() + step);
    if (isBusinessDay(d)) remaining--;
  }
  return d;
}
