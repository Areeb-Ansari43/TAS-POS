import { bpToPercent, formatPence } from "@/lib/money";
import { documentTotals, LINE_TYPE_LABELS } from "@/lib/vat";
import type { DocumentLine } from "@/lib/records";

/** Line table and totals for estimates (and invoices later). Prints in black on white. */
export function DocumentLinesTable({ lines, vatRegistered, discountPence = 0 }: { lines: DocumentLine[]; vatRegistered: boolean; discountPence?: number }) {
  const totals = documentTotals(lines.map((l) => ({ quantity: Number(l.quantity), unit_price_pence: l.unit_price_pence, vat_rate_bp: l.vat_rate_bp })), discountPence);
  return (
    <div className="keep">
      <table className="w-full border-collapse">
        <thead>
          <tr className="bg-[#141414] text-left text-[10px] tracking-wider text-white uppercase [print-color-adjust:exact]">
            <th className="rounded-l-md py-2.5 pr-2 pl-3 font-bold">Description</th>
            <th className="w-16 py-2.5 text-right font-bold">Qty</th>
            <th className="w-24 py-2.5 text-right font-bold">Unit price</th>
            {vatRegistered && <th className="w-16 py-2.5 text-right font-bold">VAT</th>}
            <th className="w-24 rounded-r-md py-2.5 pr-3 text-right font-bold">Amount</th>
          </tr>
        </thead>
        <tbody>
          {lines.map((l, i) => (
            <tr key={l.id ?? i} className="align-top even:bg-neutral-100 [print-color-adjust:exact]">
              <td className="py-2.5 pr-2 pl-3">
                <span className="mr-2 inline-block rounded-full bg-[#FEEFE4] px-2 py-px text-[9px] font-bold tracking-wider text-[#F56404] uppercase [print-color-adjust:exact]">{LINE_TYPE_LABELS[l.type]}</span>
                {l.description}
                {l.part_number && <span className="ml-2 font-mono text-[11px] text-neutral-500">{l.part_number}</span>}
              </td>
              <td className="py-2.5 text-right tabular-nums">
                {Number(l.quantity)}
                {l.type === "labour" ? " hr" : ""}
              </td>
              <td className="py-2.5 text-right tabular-nums">{formatPence(l.unit_price_pence)}</td>
              {vatRegistered && <td className="py-2.5 text-right text-neutral-500 tabular-nums">{l.vat_rate_bp ? `${bpToPercent(l.vat_rate_bp)}%` : "—"}</td>}
              <td className="py-2.5 pr-3 text-right font-semibold tabular-nums">{formatPence(l.line_total_pence ?? 0)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <dl className="mt-4 ml-auto grid w-72 gap-1 border-t border-neutral-300 pt-3 tabular-nums">
        <div className="flex justify-between">
          <dt>Subtotal</dt>
          <dd>{formatPence(totals.subtotal)}</dd>
        </div>
        {vatRegistered &&
          totals.vatByRate.map((v) => (
            <div key={v.rateBp} className="flex justify-between text-neutral-600">
              <dt>{v.rateBp ? `VAT ${bpToPercent(v.rateBp)}% on ${formatPence(v.net)}` : `No VAT on ${formatPence(v.net)}`}</dt>
              <dd>{formatPence(v.vat)}</dd>
            </div>
          ))}
        {discountPence > 0 && (
          <div className="flex justify-between">
            <dt>Discount</dt>
            <dd>−{formatPence(discountPence)}</dd>
          </div>
        )}
        <div className="mt-1 flex justify-between border-t-2 border-neutral-900 pt-2 text-lg font-black">
          <dt>Total</dt>
          <dd>{formatPence(totals.total)}</dd>
        </div>
      </dl>
    </div>
  );
}
