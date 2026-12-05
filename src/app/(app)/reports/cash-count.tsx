"use client";

import { useState, useTransition } from "react";
import { CheckCircle2Icon, CircleAlertIcon, LoaderCircleIcon, ScaleIcon } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Field, fieldProps } from "@/components/form/field";
import { formatPence, parsePounds, penceToInput } from "@/lib/money";
import { cn } from "@/lib/utils";
import { saveCashCountAction } from "./actions";

export type SavedCount = { id: string; counted_pence: number; float_pence: number; expected_pence: number; note: string | null; counted_by: string; created_at: string };

export function CashCount({ day, cashNet, latest, countedBy }: { day: string; cashNet: number; latest: SavedCount | null; countedBy: string | null }) {
  const [float, setFloat] = useState(penceToInput(latest?.float_pence ?? 0));
  const [counted, setCounted] = useState("");
  const [note, setNote] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [pending, start] = useTransition();
  const floatPence = parsePounds(float) ?? 0;
  const expected = floatPence + cashNet;
  const countedPence = counted.trim() ? parsePounds(counted) : null;
  const diff = countedPence !== null ? countedPence - expected : null;

  const save = () => {
    const errs: Record<string, string> = {};
    if (countedPence === null) errs.counted = "Enter the cash you counted.";
    if (parsePounds(float) === null) errs.float = "Enter the float (or 0).";
    setErrors(errs);
    if (Object.keys(errs).length) return;
    start(async () => {
      const r = await saveCashCountAction(day, countedPence!, floatPence, note);
      if (r?.fieldErrors) setErrors(r.fieldErrors);
      if (r?.error) toast.error(r.error);
      if (r?.ok) {
        toast.success("Cash count saved");
        setCounted("");
        setNote("");
      }
    });
  };

  const latestDiff = latest ? latest.counted_pence - latest.expected_pence : null;
  return (
    <div className="grid gap-4">
      {latest && latestDiff !== null && (
        <div
          className={cn(
            "animate-pop flex items-center gap-3 rounded-2xl p-4",
            latestDiff === 0 ? "bg-success/12 text-success" : Math.abs(latestDiff) <= 500 ? "bg-warning/12 text-warning" : "bg-destructive/12 text-destructive",
          )}
        >
          {latestDiff === 0 ? <CheckCircle2Icon className="size-7 shrink-0" /> : <CircleAlertIcon className="size-7 shrink-0" />}
          <div className="min-w-0 flex-1">
            <p className="font-bold">{latestDiff === 0 ? "Drawer balances" : latestDiff > 0 ? `${formatPence(latestDiff)} over` : `${formatPence(-latestDiff)} short`}</p>
            <p className="text-sm opacity-80">
              Counted {formatPence(latest.counted_pence)}, expected {formatPence(latest.expected_pence)}
              {countedBy && ` · ${countedBy}`}
              {latest.note && ` · “${latest.note}”`}
            </p>
          </div>
        </div>
      )}
      <div className="grid gap-4 sm:grid-cols-2">
        <Field id="float" label="Float at the start" error={errors.float} hint="Change left in the drawer overnight.">
          <Input {...fieldProps("float", errors.float)} inputMode="decimal" value={float} onChange={(e) => setFloat(e.target.value)} className="tabular-nums" />
        </Field>
        <div className="grid content-start gap-2">
          <p className="text-sm font-medium">Should be in the drawer</p>
          <p className="flex h-10 items-center gap-2 rounded-lg border border-dashed px-3 font-display text-xl font-bold tabular-nums">
            <ScaleIcon className="size-4 text-muted-foreground" /> {formatPence(expected)}
          </p>
        </div>
        <Field id="counted" label={latest ? "Recount" : "Cash counted"} required error={errors.counted}>
          <Input {...fieldProps("counted", errors.counted)} inputMode="decimal" value={counted} onChange={(e) => setCounted(e.target.value)} className="h-12 text-lg font-bold tabular-nums" placeholder="0.00" />
        </Field>
        <Field id="count-note" label="Note" error={errors.note}>
          <Input {...fieldProps("count-note", errors.note)} value={note} onChange={(e) => setNote(e.target.value)} placeholder="e.g. £5 paid out for milk" />
        </Field>
      </div>
      {diff !== null && (
        <p key={diff} className={cn("animate-pop text-sm font-semibold", diff === 0 ? "text-success" : "text-warning")}>
          {diff === 0 ? "Spot on." : diff > 0 ? `${formatPence(diff)} over what's expected.` : `${formatPence(-diff)} short of what's expected.`}
        </p>
      )}
      <Button onClick={save} disabled={pending} size="lg" className="w-fit print:hidden">
        {pending ? <LoaderCircleIcon className="animate-spin" /> : <ScaleIcon />} Save cash count
      </Button>
    </div>
  );
}
