"use client";

import { useActionState, useEffect, useRef, useState, useTransition } from "react";
import Link from "next/link";
import { CarFrontIcon, CircleAlertIcon, InfoIcon, LoaderCircleIcon, SearchIcon, ClipboardPlusIcon, UserRoundIcon, UsersIcon } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { Field, fieldProps, Section } from "@/components/form/field";
import { keepValuesOnSubmit } from "@/components/form/submit";
import { CustomerPicker, type PickedCustomer } from "@/components/records/customer-picker";
import { VehicleStatusChips } from "@/components/records/vehicle-status";
import { MotSwitch } from "@/components/records/mot-switch";
import { KeepCarField } from "@/components/records/keep-car-field";
import { formatReg, normaliseReg } from "@/lib/reg";
import { vehicleTitle } from "@/lib/records";
import type { ActionResult } from "@/lib/validate";
import type { VehicleLookup } from "@/lib/vehicle-lookup-types";
import { cn } from "@/lib/utils";
import { findVehicleByRegAction, lookupVehicleAction } from "../../vehicles/actions";
import { createJobAction } from "../actions";

type Known = NonNullable<Awaited<ReturnType<typeof findVehicleByRegAction>>>;
type Details = { make: string; model: string; colour: string; year: string };
const EMPTY: Details = { make: "", model: "", colour: "", year: "" };

export function NewJobForm({ initialReg, initialCustomer }: { initialReg: string; initialCustomer: PickedCustomer | null }) {
  const [state, action, pending] = useActionState<ActionResult, FormData>(createJobAction, null);
  const fe = state?.fieldErrors ?? {};

  const [reg, setReg] = useState(initialReg);
  const [override, setOverride] = useState(false);
  const [checkedReg, setCheckedReg] = useState("");
  const [known, setKnown] = useState<Known | null>(null);
  const [lookup, setLookup] = useState<VehicleLookup | null>(null);
  const [lookupNote, setLookupNote] = useState<string | null>(null);
  const [details, setDetails] = useState<Details>(EMPTY);
  const [checking, startCheck] = useTransition();

  const [customer, setCustomer] = useState<PickedCustomer | null>(initialCustomer);
  const [newCustomer, setNewCustomer] = useState(false);
  const [newName, setNewName] = useState("");
  const nameRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (state?.error && !state.fieldErrors) toast.error(state.error);
  }, [state]);

  const check = (raw = reg) => {
    const r = normaliseReg(raw);
    if (!r || r === checkedReg) return;
    startCheck(async () => {
      setCheckedReg(r);
      setLookup(null);
      setLookupNote(null);
      // Details from a different, known vehicle no longer apply; anything typed for this reg stays.
      if (known) setDetails(EMPTY);
      const existing = await findVehicleByRegAction(r);
      if (existing) {
        setKnown(existing);
        setDetails({ make: existing.make ?? "", model: existing.model ?? "", colour: existing.colour ?? "", year: existing.year ? String(existing.year) : "" });
        const owner = existing.customer as unknown as PickedCustomer | null;
        if (owner && !customer) {
          setCustomer(owner);
          setNewCustomer(false);
        }
        return;
      }
      setKnown(null);
      const res = await lookupVehicleAction(r);
      if ("error" in res) {
        setLookupNote(res.error);
        return;
      }
      setLookup(res);
      setLookupNote(res.message);
      // The lookup can answer after staff have started typing: fill only the empty boxes.
      setDetails((d) => ({
        make: d.make || (res.make ?? ""),
        model: d.model || (res.model ?? ""),
        colour: d.colour || (res.colour ?? ""),
        year: d.year || (res.year ? String(res.year) : ""),
      }));
    });
  };

  // Look up a reg passed in the link (e.g. from the vehicle search).
  const firstCheck = useRef(false);
  useEffect(() => {
    if (!firstCheck.current && initialReg) {
      firstCheck.current = true;
      check(initialReg);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const setDetail = (k: keyof Details) => (e: React.ChangeEvent<HTMLInputElement>) => setDetails((d) => ({ ...d, [k]: e.target.value }));

  return (
    <form onSubmit={keepValuesOnSubmit(action)} noValidate className="grid gap-6 xl:grid-cols-[1.05fr_1fr]">
      <p className="flex items-center gap-2 text-sm text-muted-foreground xl:col-span-2">
        <span className="rounded-full bg-white/6 px-2.5 py-1 font-semibold text-foreground">Date in: Today</span> Job cards are dated automatically.
      </p>
      {lookup && <input type="hidden" name="lookup" value={JSON.stringify(lookup)} />}
      {state?.error && state.fieldErrors && (
        <p role="alert" className="flex items-center gap-2 rounded-xl bg-destructive/10 px-4 py-3 text-sm font-medium text-destructive xl:col-span-2">
          <CircleAlertIcon className="size-4" /> {state.error}
        </p>
      )}

      <div className="grid content-start gap-6">
        <Section title="Vehicle" description="Type the reg. Cars we've seen before fill in by themselves.">
          <div className="grid gap-5">
            <Field id="reg" label="Registration" required error={fe.reg}>
              <div className="flex gap-2">
                <div className="flex h-16 flex-1 items-stretch overflow-hidden rounded-lg border-2 border-black/80 bg-plate-yellow focus-within:ring-[3px] focus-within:ring-plate-yellow/40">
                  <span aria-hidden className="grid w-10 place-items-center border-r-2 border-black/15 font-display text-sm font-extrabold text-plate-ink/80">
                    UK
                  </span>
                  <input
                    {...fieldProps("reg", fe.reg)}
                    value={reg}
                    onChange={(e) => setReg(e.target.value.toUpperCase())}
                    onBlur={() => check()}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        e.preventDefault();
                        check();
                      }
                    }}
                    placeholder="AB12 CDE"
                    autoComplete="off"
                    autoCapitalize="characters"
                    spellCheck={false}
                    maxLength={12}
                    autoFocus={!initialReg}
                    className="w-full min-w-0 bg-transparent px-3 text-center font-display text-3xl font-bold tracking-[0.08em] text-plate-ink uppercase outline-none placeholder:text-plate-ink/30"
                  />
                </div>
                <Button type="button" variant="secondary" className="h-16 px-5" onClick={() => check()} disabled={checking || !normaliseReg(reg)}>
                  {checking ? <LoaderCircleIcon className="animate-spin" /> : <SearchIcon />} Look up
                </Button>
              </div>
            </Field>
            <div className="flex items-center gap-2.5">
              <Checkbox id="reg_override" name="reg_override" checked={override} onCheckedChange={(c) => setOverride(c === true)} />
              <Label htmlFor="reg_override" className="font-normal text-muted-foreground">
                Foreign / trade plate (skip the UK format check)
              </Label>
            </div>

            {known && (
              <div className="flex flex-wrap items-center gap-3 rounded-xl border border-primary/30 bg-primary/8 p-3.5">
                <CarFrontIcon className="size-5 text-primary" />
                <p className="flex-1 text-sm">
                  <span className="font-semibold">{formatReg(known.reg)}</span> is on record as a {vehicleTitle(known)}.{" "}
                  <Link href={`/vehicles/${known.id}`} className="text-primary underline-offset-2 hover:underline" target="_blank">
                    View history
                  </Link>
                </p>
                <VehicleStatusChips motExpiry={known.mot_expiry_date} motStatus={known.mot_status} taxDue={known.tax_due_date} taxStatus={known.tax_status} />
              </div>
            )}
            {lookup && (lookup.sources.dvla === "ok" || lookup.sources.mot === "ok") && (
              <div className="flex flex-wrap items-center gap-3 rounded-xl border border-success/30 bg-success/8 p-3.5">
                <p className="flex-1 text-sm font-medium text-success">Found with the {[lookup.sources.dvla === "ok" && "DVLA", lookup.sources.mot === "ok" && "DVSA MOT"].filter(Boolean).join(" and ")} lookup.</p>
                <VehicleStatusChips motExpiry={lookup.motExpiryDate} motStatus={lookup.motStatus} taxDue={lookup.taxDueDate} taxStatus={lookup.taxStatus} />
              </div>
            )}
            {lookupNote && (
              <p className="flex items-start gap-2 rounded-xl bg-white/5 px-3.5 py-3 text-sm text-muted-foreground">
                <InfoIcon className="mt-0.5 size-4 shrink-0" /> {lookupNote}
              </p>
            )}

            <div className="grid gap-5 sm:grid-cols-2">
              <Field id="make" label="Make">
                <Input {...fieldProps("make")} value={details.make} onChange={setDetail("make")} autoComplete="off" />
              </Field>
              <Field id="model" label="Model">
                <Input {...fieldProps("model")} value={details.model} onChange={setDetail("model")} autoComplete="off" />
              </Field>
              <Field id="colour" label="Colour">
                <Input {...fieldProps("colour")} value={details.colour} onChange={setDetail("colour")} autoComplete="off" />
              </Field>
              <Field id="year" label="Year" error={fe.year}>
                <Input {...fieldProps("year", fe.year)} value={details.year} onChange={setDetail("year")} inputMode="numeric" autoComplete="off" />
              </Field>
            </div>
          </div>
        </Section>

        <Section title="Customer">
          {newCustomer && !customer ? (
            <div className="grid gap-5 sm:grid-cols-2">
              <Field id="customer_name" label="Full name" required error={fe.customer_name} className="sm:col-span-2">
                <Input ref={nameRef} {...fieldProps("customer_name", fe.customer_name)} defaultValue={newName} autoCapitalize="words" autoComplete="off" autoFocus />
              </Field>
              <Field id="customer_phone" label="Mobile or phone" error={fe.customer_phone}>
                <Input {...fieldProps("customer_phone", fe.customer_phone)} type="tel" inputMode="tel" autoComplete="off" />
              </Field>
              <Field id="customer_email" label="Email" error={fe.customer_email}>
                <Input {...fieldProps("customer_email", fe.customer_email)} type="email" inputMode="email" autoComplete="off" />
              </Field>
              <Field id="customer_address" label="Address" className="sm:col-span-2">
                <Textarea {...fieldProps("customer_address")} rows={2} autoComplete="off" />
              </Field>
              <Field id="customer_postcode" label="Postcode" error={fe.customer_postcode}>
                <Input {...fieldProps("customer_postcode", fe.customer_postcode)} autoCapitalize="characters" autoComplete="off" className="uppercase" />
              </Field>
              <div className="flex items-end justify-end">
                <Button type="button" variant="ghost" onClick={() => setNewCustomer(false)}>
                  <UsersIcon /> Pick an existing customer
                </Button>
              </div>
            </div>
          ) : (
            <div className="grid gap-3">
              <CustomerPicker
                value={customer}
                onChange={setCustomer}
                onNew={(typed) => {
                  setNewName(typed.trim());
                  setCustomer(null);
                  setNewCustomer(true);
                }}
              />
              {fe.customer_name && (
                <p className="flex items-center gap-1.5 text-sm font-medium text-destructive">
                  <CircleAlertIcon className="size-4" /> {fe.customer_name}
                </p>
              )}
              {!customer && (
                <Button type="button" variant="outline" className="w-fit" onClick={() => setNewCustomer(true)}>
                  <UserRoundIcon /> New customer
                </Button>
              )}
            </div>
          )}
        </Section>
      </div>

      <div className="grid content-start gap-6">
        <Section title="The job">
          <div className="grid gap-5 sm:grid-cols-2">
            <Field id="fault_description" label="What's the problem?" className="sm:col-span-2" hint="In the customer's words. Printed on the job sheet.">
              <Textarea {...fieldProps("fault_description", undefined, true)} rows={4} placeholder="e.g. Grinding from front left when braking, MOT due" />
            </Field>
            <Field id="mileage_in" label="Mileage in" error={fe.mileage_in}>
              <Input {...fieldProps("mileage_in", fe.mileage_in)} inputMode="numeric" autoComplete="off" />
            </Field>
            <Field id="start" label="Where are we at?" className="sm:col-span-2" hint="Completed opens the invoice straight away, ready to take payment.">
              <StartChoice />
            </Field>
            <div className="grid gap-3 sm:col-span-2">
              <MotSwitch />
              <KeepCarField error={fe.keep_until} />
            </div>
            <Field id="internal_notes" label="Internal notes" hint="Only staff see these." className="sm:col-span-2">
              <Textarea {...fieldProps("internal_notes", undefined, true)} rows={2} />
            </Field>
          </div>
        </Section>
        <div className="flex flex-wrap justify-end gap-2">
          <Button asChild variant="ghost" size="xl">
            <Link href="/jobs">Cancel</Link>
          </Button>
          <Button type="submit" size="xl" disabled={pending || checking}>
            {pending ? <LoaderCircleIcon className="animate-spin" /> : <ClipboardPlusIcon />} Create job card
          </Button>
        </div>
      </div>
    </form>
  );
}

function StartChoice() {
  const [v, setV] = useState<"in_progress" | "quote" | "completed">("in_progress");
  return (
    <div role="radiogroup" className="grid grid-cols-3 gap-1 rounded-xl border bg-black/20 p-1">
      <input type="hidden" name="start" value={v} />
      {(
        [
          ["in_progress", "Working on it"],
          ["quote", "Just a quote"],
          ["completed", "Completed"],
        ] as const
      ).map(([k, label]) => (
        <button
          key={k}
          type="button"
          role="radio"
          aria-checked={v === k}
          onClick={() => setV(k)}
          className={cn(
            "h-10 rounded-lg text-sm font-semibold transition-[background-color,color,box-shadow] duration-200",
            v === k ? (k === "quote" ? "bg-sky-400/15 text-sky-300 shadow-[inset_0_0_0_1px_rgb(56_189_248/0.4)]" : k === "completed" ? "bg-emerald-400/15 text-emerald-300 shadow-[inset_0_0_0_1px_rgb(52_211_153/0.4)]" : "bg-primary text-primary-foreground shadow-[0_6px_20px_-8px_var(--primary)]") : "text-muted-foreground hover:text-foreground",
          )}
        >
          {label}
        </button>
      ))}
    </div>
  );
}
