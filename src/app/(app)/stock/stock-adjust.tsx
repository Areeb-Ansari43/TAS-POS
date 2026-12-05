"use client";

import { useActionState, useEffect, useState } from "react";
import { ClipboardListIcon, LoaderCircleIcon, MinusIcon, PackageCheckIcon, PencilIcon, PlusIcon, TruckIcon } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Field, fieldProps } from "@/components/form/field";
import { formatQty } from "@/lib/records";
import type { ActionResult } from "@/lib/validate";
import { cn } from "@/lib/utils";
import { adjustStockAction } from "./actions";

const MODES = [
  { key: "received", label: "Goods in", icon: TruckIcon, hint: "Parts arrived from a supplier." },
  { key: "count", label: "Count", icon: ClipboardListIcon, hint: "You counted the shelf: enter what's there." },
  { key: "adjustment", label: "Correction", icon: PencilIcon, hint: "Damaged, lost, or used without an invoice." },
] as const;

export function StockAdjust({ partId, current }: { partId: string; current: number }) {
  // Errors keep the last save's key, so what was typed stays put.
  const [state, action, pending] = useActionState<ActionResult, FormData>(async (prev, fd) => {
    const r = await adjustStockAction(prev, fd);
    return r?.ok ? r : { ...r, savedAt: prev?.savedAt };
  }, null);
  useEffect(() => {
    if (state?.ok) toast.success("Stock updated");
    else if (state?.error && !state.fieldErrors) toast.error(state.error);
  }, [state]);
  // A fresh form after each save.
  return <AdjustForm key={state?.savedAt ?? 0} partId={partId} current={current} action={action} pending={pending} fe={state?.ok ? {} : (state?.fieldErrors ?? {})} />;
}

function AdjustForm({
  partId,
  current,
  action,
  pending,
  fe,
}: {
  partId: string;
  current: number;
  action: (fd: FormData) => void;
  pending: boolean;
  fe: Record<string, string>;
}) {
  const [mode, setMode] = useState<(typeof MODES)[number]["key"]>("received");
  const [direction, setDirection] = useState<"add" | "remove">("remove");
  const [qty, setQty] = useState("");

  const n = Number(qty);
  const after = !qty || Number.isNaN(n) ? null : mode === "count" ? n : mode === "received" ? current + n : current + (direction === "add" ? n : -n);

  return (
    <form action={action} noValidate className="grid gap-4">
      <input type="hidden" name="part_id" value={partId} />
      <input type="hidden" name="reason" value={mode} />
      <input type="hidden" name="direction" value={direction} />
      <div role="radiogroup" aria-label="What happened?" className="grid grid-cols-3 gap-1.5 rounded-xl border bg-shade/20 p-1">
        {MODES.map((m) => (
          <button
            key={m.key}
            type="button"
            role="radio"
            aria-checked={mode === m.key}
            onClick={() => setMode(m.key)}
            className={cn(
              "flex h-11 items-center justify-center gap-2 rounded-lg text-sm font-semibold transition-colors",
              mode === m.key ? "bg-primary text-primary-foreground shadow-[0_6px_18px_-8px_var(--primary)]" : "text-muted-foreground hover:bg-accent hover:text-foreground",
            )}
          >
            <m.icon className="size-4" /> {m.label}
          </button>
        ))}
      </div>
      <p className="text-sm text-muted-foreground">{MODES.find((m) => m.key === mode)!.hint}</p>
      {mode === "adjustment" && (
        <div className="grid grid-cols-2 gap-2">
          {(["remove", "add"] as const).map((d) => (
            <Button key={d} type="button" variant={direction === d ? "default" : "outline"} onClick={() => setDirection(d)}>
              {d === "remove" ? <MinusIcon /> : <PlusIcon />} {d === "remove" ? "Take off" : "Add"}
            </Button>
          ))}
        </div>
      )}
      <div className="grid gap-4 sm:grid-cols-2">
        <Field id="qty" label={mode === "count" ? "Counted on the shelf" : "How many"} error={fe.qty} hint={after !== null ? `In stock after: ${formatQty(after)}` : `In stock now: ${formatQty(current)}`}>
          <Input {...fieldProps("qty", fe.qty, true)} value={qty} onChange={(e) => setQty(e.target.value)} inputMode="decimal" className="h-12 text-lg font-bold tabular-nums" placeholder="0" />
        </Field>
        <Field id="note" label={mode === "adjustment" ? "Why?" : "Note"} required={mode === "adjustment"} error={fe.note}>
          <Input {...fieldProps("note", fe.note)} placeholder={mode === "received" ? "e.g. Supplier invoice no." : mode === "count" ? "e.g. Monthly count" : "e.g. Damaged in fitting"} />
        </Field>
      </div>
      <Button type="submit" size="lg" disabled={pending} className="w-full sm:w-fit sm:justify-self-end">
        {pending ? <LoaderCircleIcon className="animate-spin" /> : <PackageCheckIcon />} Update stock
      </Button>
    </form>
  );
}
