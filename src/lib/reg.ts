/**
 * UK vehicle registration handling.
 * Stored: uppercase, no spaces ("AB12CDE"). Displayed: UK format ("AB12 CDE").
 */

export function normaliseReg(input: string): string {
  return input.toUpperCase().replace(/[^A-Z0-9]/g, "");
}

const PATTERNS: { name: string; re: RegExp; split: (r: string) => string }[] = [
  // Current style (2001+): AB12 CDE
  { name: "current", re: /^[A-Z]{2}\d{2}[A-Z]{3}$/, split: (r) => `${r.slice(0, 4)} ${r.slice(4)}` },
  // Prefix (1983–2001): A123 BCD
  { name: "prefix", re: /^[A-Z]\d{1,3}[A-Z]{3}$/, split: (r) => `${r.slice(0, -3)} ${r.slice(-3)}` },
  // Suffix (1963–1983): ABC 123D
  { name: "suffix", re: /^[A-Z]{3}\d{1,3}[A-Z]$/, split: (r) => `${r.slice(0, 3)} ${r.slice(3)}` },
  // Dateless / Northern Ireland: 1234 AB, AB 1234, ABC 1234
  { name: "dateless-num-first", re: /^\d{1,4}[A-Z]{1,3}$/, split: (r) => r.replace(/^(\d+)([A-Z]+)$/, "$1 $2") },
  { name: "dateless-letters-first", re: /^[A-Z]{1,3}\d{1,4}$/, split: (r) => r.replace(/^([A-Z]+)(\d+)$/, "$1 $2") },
];

export function regFormat(reg: string): string | null {
  const r = normaliseReg(reg);
  return PATTERNS.find((p) => p.re.test(r))?.name ?? null;
}

export function isValidUkReg(reg: string): boolean {
  return regFormat(reg) !== null;
}

/** Display form. Unknown formats (foreign/trade plates) are shown as stored. */
export function formatReg(reg: string): string {
  const r = normaliseReg(reg);
  const p = PATTERNS.find((x) => x.re.test(r));
  return p ? p.split(r) : r;
}

/** Validation used by forms. `override` allows private, foreign or trade plates. */
export function validateReg(input: string, override = false): { ok: true; reg: string } | { ok: false; message: string } {
  const reg = normaliseReg(input);
  if (!reg) return { ok: false, message: "Enter the vehicle registration." };
  if (reg.length > 10) return { ok: false, message: "That registration is too long." };
  if (!override && !isValidUkReg(reg)) {
    return {
      ok: false,
      message: "That doesn't look like a UK registration. Tick “Foreign / trade plate” if it's correct.",
    };
  }
  return { ok: true, reg };
}
