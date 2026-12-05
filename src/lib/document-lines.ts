/** Server-side checks on document lines. The browser is never trusted with money. */
import type { LineType } from "@/lib/vat";

const TYPES: LineType[] = ["labour", "part", "sundry", "mot", "other"];
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type LinePayload = {
  type: LineType;
  description: string;
  part_number: string | null;
  part_id?: string | null;
  quantity: string; // up to 2dp, e.g. "1.5"
  unit_price_pence: number;
  vat_rate_bp: number;
};

/** Checks lines again on the server: the browser is never trusted with money. */
export function checkLines(lines: unknown): { lines?: LinePayload[]; error?: string; rowErrors?: Record<string, string> } {
  if (!Array.isArray(lines)) return { error: "Nothing to save." };
  if (lines.length > 200) return { error: "That's too many lines for one document." };
  const out: LinePayload[] = [];
  const rowErrors: Record<string, string> = {};
  lines.forEach((raw, i) => {
    const l = raw as Partial<LinePayload>;
    const description = String(l.description ?? "").trim();
    const qty = String(l.quantity ?? "").trim();
    const price = Number(l.unit_price_pence);
    const vat = Number(l.vat_rate_bp);
    if (!TYPES.includes(l.type as LineType)) rowErrors[i] = "Pick a line type.";
    else if (!description) rowErrors[i] = "Add a description.";
    else if (description.length > 300) rowErrors[i] = "Keep the description under 300 characters.";
    else if (!/^\d{1,5}(\.\d{1,2})?$/.test(qty) || Number(qty) <= 0) rowErrors[i] = "Quantity must be more than 0, up to 2 decimal places.";
    else if (!Number.isInteger(price) || price < 0 || price > 100_000_00) rowErrors[i] = "Check the price.";
    else if (!Number.isInteger(vat) || vat < 0 || vat > 10000) rowErrors[i] = "Check the VAT rate.";
    out.push({
      type: l.type as LineType,
      description,
      part_number: String(l.part_number ?? "").trim().slice(0, 60) || null,
      part_id: typeof l.part_id === "string" && UUID.test(l.part_id) ? l.part_id : null,
      quantity: qty,
      unit_price_pence: price,
      vat_rate_bp: vat,
    });
  });
  if (Object.keys(rowErrors).length) return { rowErrors, error: "Check the highlighted lines." };
  return { lines: out };
}

