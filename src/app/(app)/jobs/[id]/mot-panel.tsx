"use client";

import { useActionState, useEffect, useState } from "react";
import { CheckCircle2Icon, ClipboardCheckIcon, LoaderCircleIcon, PencilIcon, TriangleAlertIcon, XCircleIcon } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Field, fieldProps } from "@/components/form/field";
import { keepValuesOnSubmit } from "@/components/form/submit";
import { formatDate, formatMileage, MOT_RESULT_LABELS, type MotRecord, type MotResult } from "@/lib/records";
import type { ActionResult } from "@/lib/validate";
import { cn } from "@/lib/utils";
import { recordMotAction } from "../actions";

const RESULT_STYLE: Record<MotResult, { icon: typeof CheckCircle2Icon; on: string; ring: string; text: string }> = {
  pass: { icon: CheckCircle2Icon, on: "bg-emerald-400/15 text-emerald-300", ring: "shadow-[inset_0_0_0_1.5px_rgb(52_211_153/0.6)]", text: "text-emerald-300" },
  pass_advisories: { icon: TriangleAlertIcon, on: "bg-amber-400/15 text-amber-300", ring: "shadow-[inset_0_0_0_1.5px_rgb(251_191_36/0.6)]", text: "text-amber-300" },
  fail: { icon: XCircleIcon, on: "bg-red-500/15 text-red-300", ring: "shadow-[inset_0_0_0_1.5px_rgb(239_68_68/0.6)]", text: "text-red-300" },
};

const londonToday = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/London" }).format(new Date());

/** Next expiry: a year less a day from the test, or a year on from the current expiry if tested up to a month early (UK rule). */
export function suggestExpiry(testDate: string, currentExpiry: string | null): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(testDate)) return "";
  const t = new Date(`${testDate}T12:00:00Z`);
  if (currentExpiry) {
    const e = new Date(`${currentExpiry}T12:00:00Z`);
    const monthBefore = new Date(e);
    monthBefore.setUTCMonth(monthBefore.getUTCMonth() - 1);
    if (t >= monthBefore && t <= e) {
      e.setUTCFullYear(e.getUTCFullYear() + 1);
      return e.toISOString().slice(0, 10);
    }
  }
  t.setUTCFullYear(t.getUTCFullYear() + 1);
  t.setUTCDate(t.getUTCDate() - 1);
  return t.toISOString().slice(0, 10);
}

export function MotPanel({ jobId, record, mileageIn, currentExpiry, locked }: { jobId: string; record: MotRecord | null; mileageIn: number | null; currentExpiry: string | null; locked: boolean }) {
  const [editing, setEditing] = useState(!record && !locked);
  const [state, action, pending] = useActionState<ActionResult, FormData>(recordMotAction, null);
  const fe = state?.fieldErrors ?? {};
  const [result, setResult] = useState<MotResult | "">(record?.result ?? "");
  const [testDate, setTestDate] = useState(record?.test_date ?? londonToday());
  const [expiry, setExpiry] = useState(record?.expiry_date ?? suggestExpiry(londonToday(), currentExpiry));
  const [expiryTouched, setExpiryTouched] = useState(Boolean(record?.expiry_date));
  const [seen, setSeen] = useState(state);
  if (state !== seen) {
    setSeen(state);
    if (state?.ok) setEditing(false);
  }
  useEffect(() => {
    if (state?.ok) toast.success("MOT result saved");
    else if (state?.error && !state.fieldErrors) toast.error(state.error);
  }, [state]);

  if (record && !editing) {
    const s = RESULT_STYLE[record.result];
    const Icon = s.icon;
    return (
      <div className="animate-rise grid gap-4">
        <div className={cn("flex items-center gap-4 rounded-2xl p-4", s.on, s.ring)}>
          <Icon className="size-9 shrink-0" />
          <div className="min-w-0 flex-1">
            <p className="font-display text-2xl font-extrabold uppercase italic">{MOT_RESULT_LABELS[record.result]}</p>
            <p className="text-sm opacity-80">
              Tested {formatDate(record.test_date)}
              {record.expiry_date && ` · valid until ${formatDate(record.expiry_date)}`}
            </p>
          </div>
        </div>
        <dl className="grid grid-cols-2 gap-x-6 gap-y-3 text-sm">
          <div>
            <dt className="text-xs font-semibold tracking-wider text-muted-foreground uppercase">Mileage</dt>
            <dd className="mt-0.5">{formatMileage(record.mileage)}</dd>
          </div>
          <div>
            <dt className="text-xs font-semibold tracking-wider text-muted-foreground uppercase">Certificate</dt>
            <dd className="mt-0.5 font-mono">{record.certificate_number ?? "—"}</dd>
          </div>
          {record.tester && (
            <div>
              <dt className="text-xs font-semibold tracking-wider text-muted-foreground uppercase">Tester</dt>
              <dd className="mt-0.5">{record.tester}</dd>
            </div>
          )}
        </dl>
        {record.failure_reasons && <Notes title="Failed on" text={record.failure_reasons} tone="text-red-300" />}
        {record.advisories && <Notes title="Advisories" text={record.advisories} tone="text-amber-300" />}
        {!locked && (
          <Button variant="ghost" size="sm" className="w-fit" onClick={() => setEditing(true)}>
            <PencilIcon /> Correct the result
          </Button>
        )}
      </div>
    );
  }

  if (locked) return <p className="text-sm text-muted-foreground">No MOT result was recorded for this job.</p>;

  return (
    <form onSubmit={keepValuesOnSubmit(action)} noValidate className="grid gap-5">
      <input type="hidden" name="job_id" value={jobId} />
      <input type="hidden" name="result" value={result} />
      <div className="grid gap-2">
        <p className="text-sm font-medium">
          Result <span className="text-primary">*</span>
        </p>
        <div role="radiogroup" aria-label="MOT result" className="grid grid-cols-3 gap-2">
          {(Object.keys(MOT_RESULT_LABELS) as MotResult[]).map((k) => {
            const s = RESULT_STYLE[k];
            const Icon = s.icon;
            const on = result === k;
            return (
              <button
                key={k}
                type="button"
                role="radio"
                aria-checked={on}
                onClick={() => setResult(k)}
                className={cn(
                  "grid min-h-20 place-items-center gap-1 rounded-xl border p-3 text-sm font-semibold transition-[background-color,box-shadow,transform] duration-200 active:scale-[0.97]",
                  on ? cn(s.on, s.ring, "border-transparent") : "bg-black/20 text-muted-foreground hover:text-foreground",
                )}
              >
                <Icon className="size-6" />
                <span className="text-center leading-tight">{MOT_RESULT_LABELS[k]}</span>
              </button>
            );
          })}
        </div>
        {fe.result && <p className="text-sm font-medium text-destructive">{fe.result}</p>}
      </div>
      <div className="grid gap-5 sm:grid-cols-2">
        <Field id="test_date" label="Test date" required error={fe.test_date}>
          <Input
            {...fieldProps("test_date", fe.test_date)}
            type="date"
            max={londonToday()}
            value={testDate}
            onChange={(e) => {
              setTestDate(e.target.value);
              if (!expiryTouched) setExpiry(suggestExpiry(e.target.value, currentExpiry));
            }}
          />
        </Field>
        <div className={cn("grid transition-opacity duration-200", result === "fail" && "pointer-events-none opacity-40")}>
          <Field id="expiry_date" label="Valid until" required={result !== "fail"} error={fe.expiry_date} hint={result === "fail" ? "Not needed for a fail." : "Worked out for you; check it matches the certificate."}>
            <Input
              {...fieldProps("expiry_date", fe.expiry_date)}
              type="date"
              value={expiry}
              disabled={result === "fail"}
              onChange={(e) => {
                setExpiry(e.target.value);
                setExpiryTouched(true);
              }}
            />
          </Field>
        </div>
        <Field id="mot_mileage" label="Mileage at test" error={fe.mileage}>
          <Input id="mot_mileage" name="mileage" defaultValue={record?.mileage ?? mileageIn ?? ""} inputMode="numeric" autoComplete="off" aria-invalid={fe.mileage ? true : undefined} />
        </Field>
        <Field id="certificate_number" label="Certificate / test number" error={fe.certificate_number}>
          <Input {...fieldProps("certificate_number", fe.certificate_number)} defaultValue={record?.certificate_number ?? ""} className="font-mono uppercase" autoComplete="off" />
        </Field>
        <Field id="tester" label="Tester" className="sm:col-span-2">
          <Input {...fieldProps("tester")} defaultValue={record?.tester ?? ""} autoComplete="off" />
        </Field>
        {result === "pass_advisories" && (
          <Field id="advisories" label="Advisories" className="animate-rise sm:col-span-2" hint="One per line. These go to the customer.">
            <Textarea {...fieldProps("advisories")} defaultValue={record?.advisories ?? ""} rows={3} placeholder="e.g. Front tyres close to legal limit" />
          </Field>
        )}
        {result === "fail" && (
          <Field id="failure_reasons" label="Failed on" required error={fe.failure_reasons} className="animate-rise sm:col-span-2" hint="One per line.">
            <Textarea {...fieldProps("failure_reasons", fe.failure_reasons)} defaultValue={record?.failure_reasons ?? ""} rows={3} placeholder="e.g. Nearside headlamp aim too high" />
          </Field>
        )}
      </div>
      <div className="flex flex-wrap justify-end gap-2">
        {record && (
          <Button type="button" variant="ghost" onClick={() => setEditing(false)}>
            Cancel
          </Button>
        )}
        <Button type="submit" size="lg" disabled={pending || !result}>
          {pending ? <LoaderCircleIcon className="animate-spin" /> : <ClipboardCheckIcon />} Save MOT result
        </Button>
      </div>
    </form>
  );
}

function Notes({ title, text, tone }: { title: string; text: string; tone: string }) {
  return (
    <div className="rounded-xl border bg-black/20 p-3.5">
      <p className={cn("mb-1.5 text-xs font-bold tracking-wider uppercase", tone)}>{title}</p>
      <ul className="grid gap-1 text-sm">
        {text
          .split("\n")
          .filter((l) => l.trim())
          .map((l, i) => (
            <li key={i} className="flex gap-2">
              <span className={cn("mt-2 size-1.5 shrink-0 rounded-full bg-current", tone)} />
              {l}
            </li>
          ))}
      </ul>
    </div>
  );
}
