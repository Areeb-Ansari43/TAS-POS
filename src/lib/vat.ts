/**
 * Document maths in integer pence. Must match the database functions
 * line_net_pence / line_vat_pence exactly (see supabase/migrations/*_jobs_vehicles_estimates.sql).
 *
 * Quantities have at most 2 decimal places (hours for labour), prices are whole pence,
 * VAT rates are basis points (20% = 2000). Every rounding is half-up to the penny, per line.
 */

export type LineType = "labour" | "part" | "sundry" | "mot" | "other";

export type LineInput = {
  type: LineType;
  description: string;
  part_number?: string | null;
  quantity: number;
  unit_price_pence: number;
  vat_rate_bp: number;
};

/** Quantity as whole hundredths (1.5 -> 150) without floating-point drift. */
export function quantityHundredths(quantity: number): number {
  const h = Math.round(quantity * 100);
  if (!Number.isFinite(h) || h <= 0) throw new Error("Quantity must be more than zero");
  return h;
}

/** Integer division rounding half-up (for non-negative numerators). */
function divRoundHalfUp(numerator: number, denominator: number): number {
  return Math.floor((numerator + denominator / 2) / denominator);
}

export function lineNetPence(quantity: number, unitPricePence: number): number {
  if (!Number.isInteger(unitPricePence) || unitPricePence < 0) throw new Error("Price must be whole pence");
  return divRoundHalfUp(quantityHundredths(quantity) * unitPricePence, 100);
}

export function lineVatPence(netPence: number, rateBp: number): number {
  if (!Number.isInteger(rateBp) || rateBp < 0 || rateBp > 10000) throw new Error("VAT rate out of range");
  return divRoundHalfUp(netPence * rateBp, 10000);
}

export type Totals = { subtotal: number; vat: number; total: number; vatByRate: { rateBp: number; net: number; vat: number }[] };

export function documentTotals(lines: Pick<LineInput, "quantity" | "unit_price_pence" | "vat_rate_bp">[], discountPence = 0): Totals {
  let subtotal = 0;
  let vat = 0;
  const byRate = new Map<number, { net: number; vat: number }>();
  for (const l of lines) {
    const net = lineNetPence(l.quantity, l.unit_price_pence);
    const v = lineVatPence(net, l.vat_rate_bp);
    subtotal += net;
    vat += v;
    const r = byRate.get(l.vat_rate_bp) ?? { net: 0, vat: 0 };
    r.net += net;
    r.vat += v;
    byRate.set(l.vat_rate_bp, r);
  }
  return {
    subtotal,
    vat,
    total: subtotal + vat - discountPence,
    vatByRate: [...byRate.entries()].sort((a, b) => b[0] - a[0]).map(([rateBp, x]) => ({ rateBp, ...x })),
  };
}

/** MOT test fees are outside the scope of VAT in the UK; everything else uses the business rate. */
export function defaultVatRate(type: LineType, vatRegistered: boolean, defaultRateBp: number): number {
  if (!vatRegistered || type === "mot") return 0;
  return defaultRateBp;
}

export const LINE_TYPE_LABELS: Record<LineType, string> = {
  labour: "Labour",
  part: "Part",
  sundry: "Sundry",
  mot: "MOT",
  other: "Other",
};
