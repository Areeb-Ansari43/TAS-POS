"use client";

import { useActionState, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  BuildingIcon,
  CreditCardIcon,
  FileTextIcon,
  LandmarkIcon,
  LoaderCircleIcon,
  PaletteIcon,
  SaveIcon,
  UsersIcon,
  WandSparklesIcon,
} from "lucide-react";
import { toast } from "sonner";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import { Button } from "@/components/ui/button";
import { Field, fieldProps, Section } from "@/components/form/field";
import { keepValuesOnSubmit } from "@/components/form/submit";
import { bpToPercent, penceToInput } from "@/lib/money";
import type { BusinessSettings } from "@/lib/settings";
import { cn } from "@/lib/utils";
import { SUGGESTED_FOOTER, SUGGESTED_TERMS } from "@/lib/suggested-terms";
import { saveSettingsAction, type ActionState } from "./actions";
import { LogoUploader } from "./logo-uploader";
import { ReaderPanel, type SumUpKeys } from "./reader-panel";
import { StaffPanel } from "./staff-panel";

export type StaffRow = {
  id: string;
  name: string;
  email: string;
  role: "admin" | "staff";
  active: boolean;
  created_at: string;
};

const TABS = [
  { id: "business", label: "Business", icon: BuildingIcon },
  { id: "invoicing", label: "Invoicing & VAT", icon: FileTextIcon },
  { id: "payments", label: "Bank & terms", icon: LandmarkIcon },
  { id: "branding", label: "Branding", icon: PaletteIcon },
  { id: "reader", label: "Card reader", icon: CreditCardIcon },
  { id: "staff", label: "Staff", icon: UsersIcon },
] as const;

// Which tab each field lives on, so errors can point staff to the right place.
const FIELD_TAB: Record<string, string> = {
  business_name: "business", trading_name: "business", address_line1: "business", address_line2: "business",
  town: "business", county: "business", postcode: "business", phone: "business", email: "business",
  website: "business", company_number: "business",
  vat_number: "invoicing", default_vat_rate: "invoicing", labour_rate: "invoicing", invoice_prefix: "invoicing",
  estimate_prefix: "invoicing", job_prefix: "invoicing", invoice_next_number: "invoicing",
  payment_terms: "payments", default_due_days: "payments", bank_account_name: "payments",
  bank_sort_code: "payments", bank_account_number: "payments",
  brand_colour: "branding", invoice_footer: "branding", terms_and_conditions: "branding",
  sumup_merchant_code: "reader",
};

export function SettingsForm({
  initialTab,
  settings: s,
  logo,
  invoiceNextNumber,
  numberingLocked,
  staff,
  meId,
  sumupKeys,
}: {
  initialTab?: string;
  settings: BusinessSettings;
  logo: string | null;
  invoiceNextNumber: number;
  numberingLocked: boolean;
  staff: StaffRow[];
  meId: string;
  sumupKeys: SumUpKeys;
}) {
  const router = useRouter();
  const [tab, setTab] = useState(TABS.some((t) => t.id === initialTab) ? initialTab! : "business");
  const [state, action, pending] = useActionState<ActionState, FormData>(saveSettingsAction, null);
  const [dirty, setDirty] = useState(false);
  const [vatOn, setVatOn] = useState(s.vat_registered);
  const [colour, setColour] = useState(s.brand_colour);
  const formRef = useRef<HTMLFormElement>(null);
  const fe = state?.fieldErrors ?? {};

  // React to a new save result during render (no effect cascade).
  const [seenState, setSeenState] = useState(state);
  if (state !== seenState) {
    setSeenState(state);
    if (state?.ok) setDirty(false);
    const first = Object.keys(state?.fieldErrors ?? {})[0];
    if (first && FIELD_TAB[first]) setTab(FIELD_TAB[first]);
  }
  useEffect(() => {
    if (state?.ok) toast.success("Settings saved");
    else if (state?.error) toast.error(state.error);
  }, [state]);

  // Warn before leaving with unsaved changes.
  useEffect(() => {
    if (!dirty) return;
    const h = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", h);
    return () => window.removeEventListener("beforeunload", h);
  }, [dirty]);

  const onTab = (v: string) => {
    setTab(v);
    router.replace(`/settings?tab=${v}`, { scroll: false });
  };

  const errorTabs = new Set(Object.keys(fe).map((k) => FIELD_TAB[k]));
  const vatHint = !vatOn ? "Invoices won't show any VAT lines or a VAT number." : undefined;

  return (
    <Tabs value={tab} onValueChange={onTab} className="gap-6">
      <div className="-mx-4 overflow-x-auto px-4 pb-1 sm:mx-0 sm:px-0">
        <TabsList>
          {TABS.map(({ id, label, icon: Icon }) => (
            <TabsTrigger key={id} value={id} className="relative">
              <Icon />
              {label}
              {errorTabs.has(id) && (
                <span className="absolute top-1.5 right-1.5 size-2 rounded-full bg-destructive" aria-label="has errors" />
              )}
            </TabsTrigger>
          ))}
        </TabsList>
      </div>

      <form
        key={s.updated_at /* remount after a save so inputs show the cleaned-up values */}
        ref={formRef}
        onSubmit={keepValuesOnSubmit(action)}
        onChange={() => setDirty(true)}
        noValidate
        className={cn(tab === "staff" && "hidden")}
      >
        {/* ---------------- Business ---------------- */}
        <TabsContent value="business" forceMount className="data-[state=inactive]:hidden">
          <div className="grid gap-6">
            <Section title="Business details" description="Shown at the top of every invoice and estimate.">
              <div className="grid gap-5 md:grid-cols-2">
                <Field id="business_name" label="Business name" required error={fe.business_name}>
                  <Input {...fieldProps("business_name", fe.business_name)} defaultValue={s.business_name} placeholder="The Auto Surgeon Ltd" autoComplete="organization" />
                </Field>
                <Field id="trading_name" label="Trading name" hint="If you trade under a different name.">
                  <Input {...fieldProps("trading_name", undefined, true)} defaultValue={s.trading_name ?? ""} placeholder="The Auto Surgeon" />
                </Field>
                <Field id="company_number" label="Company number" hint="Optional. Shown if you're a limited company." error={fe.company_number}>
                  <Input {...fieldProps("company_number", fe.company_number, true)} defaultValue={s.company_number ?? ""} placeholder="12345678" className="uppercase" />
                </Field>
              </div>
            </Section>
            <Section title="Address & contact">
              <div className="grid gap-5 md:grid-cols-2">
                <Field id="address_line1" label="Address line 1">
                  <Input {...fieldProps("address_line1")} defaultValue={s.address_line1 ?? ""} autoComplete="address-line1" />
                </Field>
                <Field id="address_line2" label="Address line 2">
                  <Input {...fieldProps("address_line2")} defaultValue={s.address_line2 ?? ""} autoComplete="address-line2" />
                </Field>
                <Field id="town" label="Town / city">
                  <Input {...fieldProps("town")} defaultValue={s.town ?? ""} autoComplete="address-level2" />
                </Field>
                <div className="grid grid-cols-2 gap-5">
                  <Field id="county" label="County">
                    <Input {...fieldProps("county")} defaultValue={s.county ?? ""} autoComplete="address-level1" />
                  </Field>
                  <Field id="postcode" label="Postcode" error={fe.postcode}>
                    <Input {...fieldProps("postcode", fe.postcode)} defaultValue={s.postcode ?? ""} autoComplete="postal-code" className="uppercase" />
                  </Field>
                </div>
                <Field id="phone" label="Phone">
                  <Input {...fieldProps("phone")} type="tel" defaultValue={s.phone ?? ""} autoComplete="tel" />
                </Field>
                <Field id="email" label="Email" error={fe.email}>
                  <Input {...fieldProps("email", fe.email)} type="email" defaultValue={s.email ?? ""} autoComplete="email" />
                </Field>
                <Field id="website" label="Website" error={fe.website}>
                  <Input {...fieldProps("website", fe.website)} defaultValue={s.website ?? ""} placeholder="theautosurgeon.co.uk" inputMode="url" />
                </Field>
              </div>
            </Section>
          </div>
        </TabsContent>

        {/* ---------------- Invoicing & VAT ---------------- */}
        <TabsContent value="invoicing" forceMount className="data-[state=inactive]:hidden">
          <div className="grid gap-6">
            <Section title="VAT" description="Switch on only if you're VAT-registered.">
              <div className="grid gap-5">
                <label htmlFor="vat_registered" className="flex min-h-14 cursor-pointer items-center justify-between gap-4 rounded-xl border bg-ink/[0.02] px-4 py-3">
                  <span className="grid gap-0.5">
                    <span className="font-semibold">VAT-registered</span>
                    <span className="text-sm text-muted-foreground">{vatHint ?? "Invoices show VAT per line and your VAT number."}</span>
                  </span>
                  <Switch
                    id="vat_registered"
                    name="vat_registered"
                    checked={vatOn}
                    onCheckedChange={(v) => {
                      setVatOn(v);
                      setDirty(true);
                    }}
                  />
                </label>
                <div className={cn("grid gap-5 md:grid-cols-2", !vatOn && "hidden")}>
                  <Field id="vat_number" label="VAT number" required error={fe.vat_number} hint="e.g. GB123456789">
                    <Input {...fieldProps("vat_number", fe.vat_number, true)} defaultValue={s.vat_number ?? ""} className="uppercase" />
                  </Field>
                  <Field id="default_vat_rate" label="Default VAT rate (%)" error={fe.default_vat_rate} hint="Standard UK rate is 20%.">
                    <Input {...fieldProps("default_vat_rate", fe.default_vat_rate, true)} defaultValue={bpToPercent(s.default_vat_rate_bp)} inputMode="decimal" />
                  </Field>
                </div>
              </div>
            </Section>
            <Section title="Labour" description="Labour lines are hours × this rate.">
              <div className="grid gap-5 md:grid-cols-2">
                <Field id="labour_rate" label="Labour rate per hour (£)" error={fe.labour_rate} hint={vatOn ? "Before VAT." : undefined}>
                  <div className="relative">
                    <span className="pointer-events-none absolute top-1/2 left-3.5 -translate-y-1/2 text-muted-foreground">£</span>
                    <Input {...fieldProps("labour_rate", fe.labour_rate, vatOn)} defaultValue={penceToInput(s.labour_rate_pence)} inputMode="decimal" className="pl-8 tabular" />
                  </div>
                </Field>
              </div>
            </Section>
            <Section title="Numbering" description="Invoice numbers are sequential with no gaps, taken when an invoice is issued.">
              <div className="grid gap-5 md:grid-cols-4">
                <Field id="invoice_prefix" label="Invoice prefix" error={fe.invoice_prefix}>
                  <Input {...fieldProps("invoice_prefix", fe.invoice_prefix)} defaultValue={s.invoice_prefix} />
                </Field>
                <Field
                  id="invoice_next_number"
                  label="Next invoice number"
                  error={fe.invoice_next_number}
                  hint={numberingLocked ? "Locked: invoices have been issued." : "Set once, before your first invoice."}
                >
                  <Input
                    {...fieldProps("invoice_next_number", fe.invoice_next_number, true)}
                    defaultValue={invoiceNextNumber}
                    inputMode="numeric"
                    disabled={numberingLocked}
                    className="tabular"
                  />
                </Field>
                <Field id="estimate_prefix" label="Estimate prefix" error={fe.estimate_prefix}>
                  <Input {...fieldProps("estimate_prefix", fe.estimate_prefix)} defaultValue={s.estimate_prefix} />
                </Field>
                <Field id="job_prefix" label="Job card prefix" error={fe.job_prefix}>
                  <Input {...fieldProps("job_prefix", fe.job_prefix)} defaultValue={s.job_prefix} />
                </Field>
              </div>
              <p className="mt-5 text-sm text-muted-foreground">
                Next invoice will be{" "}
                <span className="rounded-md bg-ink/5 px-2 py-1 font-mono text-foreground">
                  {s.invoice_prefix}
                  {String(invoiceNextNumber).padStart(4, "0")}
                </span>
              </p>
            </Section>
          </div>
        </TabsContent>

        {/* ---------------- Bank & terms ---------------- */}
        <TabsContent value="payments" forceMount className="data-[state=inactive]:hidden">
          <div className="grid gap-6">
            <Section title="Payment terms">
              <div className="grid gap-5 md:grid-cols-[2fr_1fr]">
                <Field id="payment_terms" label="Payment terms" hint="Printed on every invoice.">
                  <Input {...fieldProps("payment_terms", undefined, true)} defaultValue={s.payment_terms} />
                </Field>
                <Field id="default_due_days" label="Due after (days)" error={fe.default_due_days} hint="0 = due on the day.">
                  <Input {...fieldProps("default_due_days", fe.default_due_days, true)} defaultValue={s.default_due_days} inputMode="numeric" className="tabular" />
                </Field>
              </div>
            </Section>
            <Section title="Bank details" description="Printed in the “How to pay” box on every invoice that still has money owing.">
              <div className="grid gap-5 md:grid-cols-3">
                <Field id="bank_account_name" label="Account name" error={fe.bank_account_name}>
                  <Input {...fieldProps("bank_account_name", fe.bank_account_name)} defaultValue={s.bank_account_name ?? ""} />
                </Field>
                <Field id="bank_sort_code" label="Sort code" error={fe.bank_sort_code}>
                  <Input {...fieldProps("bank_sort_code", fe.bank_sort_code)} defaultValue={s.bank_sort_code ?? ""} placeholder="12-34-56" inputMode="numeric" className="tabular" />
                </Field>
                <Field id="bank_account_number" label="Account number" error={fe.bank_account_number}>
                  <Input {...fieldProps("bank_account_number", fe.bank_account_number)} defaultValue={s.bank_account_number ?? ""} placeholder="12345678" inputMode="numeric" className="tabular" />
                </Field>
              </div>
            </Section>
          </div>
        </TabsContent>

        {/* ---------------- Branding ---------------- */}
        <TabsContent value="branding" forceMount className="data-[state=inactive]:hidden">
          <div className="grid gap-6">
            <LogoUploader logo={logo} />
            <Section title="Invoice accent colour" description="Used for headings and the PAID stamp on invoices.">
              <div className="flex flex-wrap items-end gap-5">
                <Field id="brand_colour" label="Colour" error={fe.brand_colour}>
                  <div className="flex items-center gap-3">
                    <input
                      type="color"
                      aria-label="Pick colour"
                      value={colour}
                      onChange={(e) => {
                        setColour(e.target.value.toUpperCase());
                        setDirty(true);
                      }}
                      className="size-11 cursor-pointer rounded-lg border border-input bg-transparent p-1"
                    />
                    <Input
                      {...fieldProps("brand_colour", fe.brand_colour)}
                      value={colour}
                      onChange={(e) => setColour(e.target.value.toUpperCase())}
                      className="w-32 font-mono uppercase"
                      maxLength={7}
                    />
                  </div>
                </Field>
                <div className="flex h-11 items-center gap-3 rounded-lg border bg-white px-4 text-sm font-bold text-neutral-900">
                  <span className="uppercase" style={{ color: /^#[0-9A-F]{6}$/i.test(colour) ? colour : undefined }}>
                    Invoice INV-0042
                  </span>
                  <span
                    className="-rotate-6 rounded border-2 px-2 py-0.5 text-xs tracking-widest"
                    style={{ borderColor: colour, color: colour }}
                  >
                    PAID
                  </span>
                </div>
              </div>
            </Section>
            <Section
              title="Footer and terms"
              description="Printed at the bottom of every invoice."
            >
              <div className="grid gap-5">
                <Button
                  type="button"
                  variant="outline"
                  className="w-fit"
                  onClick={() => {
                    const set = (id: string, v: string) => {
                      const el = document.getElementById(id) as HTMLTextAreaElement | null;
                      if (el) el.value = v;
                    };
                    set("invoice_footer", SUGGESTED_FOOTER);
                    set("terms_and_conditions", SUGGESTED_TERMS);
                    setDirty(true);
                  }}
                >
                  <WandSparklesIcon /> Use suggested wording
                </Button>
                <Field id="invoice_footer" label="Invoice footer" hint="A short line at the bottom, e.g. “Thanks for your business”.">
                  <Textarea {...fieldProps("invoice_footer", undefined, true)} defaultValue={s.invoice_footer ?? ""} className="min-h-20" />
                </Field>
                <Field id="terms_and_conditions" label="Terms & conditions" hint="One per line. Printed in small type on every invoice.">
                  <Textarea {...fieldProps("terms_and_conditions", undefined, true)} defaultValue={s.terms_and_conditions ?? ""} className="min-h-36" />
                </Field>
              </div>
            </Section>
          </div>
        </TabsContent>

        {/* ---------------- Card reader ---------------- */}
        <TabsContent value="reader" forceMount className="data-[state=inactive]:hidden">
          <ReaderPanel settings={s} error={fe.sumup_merchant_code} onDirty={() => setDirty(true)} keys={sumupKeys} />
        </TabsContent>

        {/* ---------------- Save bar ---------------- */}
        <div
          className={cn(
            "sticky bottom-4 z-20 mt-6 flex items-center justify-between gap-4 rounded-2xl border bg-popover/90 p-3 pl-5 shadow-2xl shadow-black/50 backdrop-blur-xl transition-[border-color] duration-300",
            dirty ? "border-primary/50" : "border-ink/10",
          )}
        >
          <p className="text-sm text-muted-foreground" aria-live="polite">
            {dirty ? (
              <span className="flex items-center gap-2 font-semibold text-foreground">
                <span className="size-2 rounded-full bg-primary shadow-[0_0_10px_var(--primary)]" />
                Unsaved changes
              </span>
            ) : (
              "All changes saved"
            )}
          </p>
          <Button type="submit" size="lg" disabled={pending || !dirty} className="min-w-40">
            {pending ? <LoaderCircleIcon className="size-5 animate-spin" /> : <SaveIcon className="size-5" />}
            {pending ? "Saving…" : "Save changes"}
          </Button>
        </div>
      </form>

      <TabsContent value="staff">
        <StaffPanel staff={staff} meId={meId} />
      </TabsContent>
    </Tabs>
  );
}
