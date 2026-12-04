/** All money is integer pence. These helpers are the only place pounds appear. */

const gbp = new Intl.NumberFormat("en-GB", { style: "currency", currency: "GBP" });

export function formatPence(pence: number): string {
  if (!Number.isInteger(pence)) throw new Error("Money must be whole pence");
  return gbp.format(pence / 100);
}

/**
 * Parses what staff type ("65", "65.5", "£1,234.56") into pence.
 * Returns null for anything ambiguous (more than 2dp, letters, negatives).
 */
export function parsePounds(input: string): number | null {
  const s = input.trim().replace(/^£/, "").replace(/,/g, "");
  if (!/^\d{1,7}(\.\d{1,2})?$/.test(s)) return null;
  const [whole, frac = ""] = s.split(".");
  return Number(whole) * 100 + Number(frac.padEnd(2, "0"));
}

/** "65.00" style string for an input box. */
export function penceToInput(pence: number): string {
  return (pence / 100).toFixed(2);
}

/** VAT rates are stored in basis points: 20% = 2000. */
export function parsePercentToBp(input: string): number | null {
  const s = input.trim().replace(/%$/, "");
  if (!/^\d{1,3}(\.\d{1,2})?$/.test(s)) return null;
  const [whole, frac = ""] = s.split(".");
  const bp = Number(whole) * 100 + Number(frac.padEnd(2, "0"));
  return bp <= 10000 ? bp : null;
}

export function bpToPercent(bp: number): string {
  return (bp / 100).toFixed(2).replace(/\.?0+$/, "");
}
