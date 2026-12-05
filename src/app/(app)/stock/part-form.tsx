"use client";

import { useActionState, useEffect, useState } from "react";
import { LoaderCircleIcon, PackagePlusIcon, SaveIcon } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Field, fieldProps } from "@/components/form/field";
import { keepValuesOnSubmit } from "@/components/form/submit";
import { formatPence, parsePounds, penceToInput } from "@/lib/money";
import { formatQty, type Part } from "@/lib/records";
import type { ActionResult } from "@/lib/validate";
import { savePartAction } from "./actions";

export function PartForm({ part }: { part?: Part }) {
  const [state, action, pending] = useActionState<ActionResult, FormData>(savePartAction, null);
  const [active, setActive] = useState(part?.active ?? true);
  const [cost, setCost] = useState(part?.cost_pence != null ? penceToInput(part.cost_pence) : "");
  const [sell, setSell] = useState(part ? penceToInput(part.sell_pence) : "");
  const fe = state?.fieldErrors ?? {};

  useEffect(() => {
    if (state?.ok) toast.success("Part saved");
    else if (state?.error && !state.fieldErrors) toast.error(state.error);
  }, [state]);

  const c = parsePounds(cost);
  const s = parsePounds(sell);
  const margin = c !== null && s !== null && s > 0 ? Math.round(((s - c) / s) * 100) : null;

  return (
    <form onSubmit={keepValuesOnSubmit(action)} noValidate className="grid gap-5">
      {part && <input type="hidden" name="id" value={part.id} />}
      {state?.error && state.fieldErrors && (
        <p role="alert" className="rounded-lg bg-destructive/10 px-3 py-2 text-sm font-medium text-destructive">
          {state.error}
        </p>
      )}
      <div className="grid gap-5 sm:grid-cols-2">
        <Field id="name" label="Name" required error={fe.name} className="sm:col-span-2">
          <Input {...fieldProps("name", fe.name)} defaultValue={part?.name} placeholder="e.g. Front brake pads (Golf Mk7)" autoComplete="off" />
        </Field>
        <Field id="part_number" label="Part number" error={fe.part_number} hint="Typing it on an invoice line links the line to this part.">
          <Input {...fieldProps("part_number", fe.part_number, true)} defaultValue={part?.part_number ?? ""} className="font-mono uppercase" autoComplete="off" />
        </Field>
        <Field id="location" label="Shelf / location" error={fe.location}>
          <Input {...fieldProps("location", fe.location)} defaultValue={part?.location ?? ""} placeholder="e.g. Rack B2" autoComplete="off" />
        </Field>
        <Field id="cost" label="Cost to you (£)" error={fe.cost} hint="Optional. Used for stock value and margin.">
          <Input {...fieldProps("cost", fe.cost, true)} value={cost} onChange={(e) => setCost(e.target.value)} inputMode="decimal" className="tabular-nums" placeholder="0.00" />
        </Field>
        <Field id="sell" label="Price you charge (£)" error={fe.sell} hint={margin !== null ? `Margin ${margin}% · ${formatPence((s ?? 0) - (c ?? 0))} a unit, before VAT` : "Before VAT."}>
          <Input {...fieldProps("sell", fe.sell, true)} value={sell} onChange={(e) => setSell(e.target.value)} inputMode="decimal" className="tabular-nums" placeholder="0.00" />
        </Field>
        <Field id="vat" label="VAT" error={fe.vat}>
          <NativeSelect {...fieldProps("vat", fe.vat)} defaultValue={part?.vat_rate_bp != null ? String(part.vat_rate_bp) : ""}>
            <option value="">Business default</option>
            <option value="2000">20%</option>
            <option value="500">5%</option>
            <option value="0">0%</option>
          </NativeSelect>
        </Field>
        <Field id="supplier" label="Supplier" error={fe.supplier}>
          <Input {...fieldProps("supplier", fe.supplier)} defaultValue={part?.supplier ?? ""} placeholder="e.g. Euro Car Parts" autoComplete="off" />
        </Field>
        <Field id="low_stock_at" label="Warn me at" error={fe.low_stock_at} hint="Shows as low stock at or below this many.">
          <Input {...fieldProps("low_stock_at", fe.low_stock_at, true)} defaultValue={part ? formatQty(part.low_stock_at) : "1"} inputMode="decimal" className="tabular-nums" />
        </Field>
        {!part && (
          <Field id="opening_qty" label="How many you have now" error={fe.opening_qty}>
            <Input {...fieldProps("opening_qty", fe.opening_qty)} defaultValue="0" inputMode="decimal" className="tabular-nums" />
          </Field>
        )}
      </div>
      {part && (
        <label className="flex min-h-14 cursor-pointer items-center justify-between gap-4 rounded-xl border bg-ink/[0.02] px-4 py-3">
          <span>
            <span className="block font-medium">Still stocked</span>
            <span className="block text-sm text-muted-foreground">Switch off to hide it from the stock list and invoices. Its history is kept.</span>
          </span>
          <input type="hidden" name="active" value={active ? "on" : "off"} />
          <Switch checked={active} onCheckedChange={setActive} aria-label="Still stocked" />
        </label>
      )}
      <div className="flex justify-end">
        <Button type="submit" size="lg" disabled={pending}>
          {pending ? <LoaderCircleIcon className="animate-spin" /> : part ? <SaveIcon /> : <PackagePlusIcon />}
          {part ? "Save part" : "Add part"}
        </Button>
      </div>
    </form>
  );
}
