"use client";

import { useState } from "react";
import { CircleDotIcon, FlaskConicalIcon, LinkIcon, Unlink2Icon, WifiOffIcon } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Field, fieldProps, Section } from "@/components/form/field";
import type { BusinessSettings } from "@/lib/settings";

const STATUS = {
  unpaired: { label: "Not paired", variant: "secondary", icon: Unlink2Icon },
  paired: { label: "Paired", variant: "default", icon: LinkIcon },
  offline: { label: "Offline", variant: "destructive", icon: WifiOffIcon },
  ready: { label: "Ready", variant: "success", icon: CircleDotIcon },
  busy: { label: "Busy", variant: "warning", icon: CircleDotIcon },
} as const;

export function ReaderPanel({
  settings: s,
  error,
  onDirty,
}: {
  settings: BusinessSettings;
  error?: string;
  onDirty: () => void;
}) {
  const [sandbox, setSandbox] = useState(s.sumup_sandbox_mode);
  const st = STATUS[s.sumup_reader_status];
  const Icon = st.icon;

  return (
    <div className="grid gap-6">
      <Section title="SumUp account" description="Card payments go to the SumUp Solo through SumUp's Cloud API. The API key lives on the server only, never in the browser.">
        <div className="grid gap-5">
          <Field id="sumup_merchant_code" label="Merchant code" error={error} hint="Find it in the SumUp dashboard under Profile → Merchant code.">
            <Input {...fieldProps("sumup_merchant_code", error, true)} defaultValue={s.sumup_merchant_code ?? ""} placeholder="e.g. MH4H92C7" className="max-w-xs font-mono uppercase" />
          </Field>
          <label htmlFor="sumup_sandbox_mode" className="flex min-h-14 cursor-pointer items-center justify-between gap-4 rounded-xl border bg-white/[0.02] px-4 py-3">
            <span className="grid gap-0.5">
              <span className="flex items-center gap-2 font-semibold">
                <FlaskConicalIcon className="size-4 text-warning" /> Sandbox mode
              </span>
              <span className="text-sm text-muted-foreground">
                Use a SumUp sandbox merchant and the Virtual Solo. No real money moves.
              </span>
            </span>
            <Switch
              id="sumup_sandbox_mode"
              name="sumup_sandbox_mode"
              checked={sandbox}
              onCheckedChange={(v) => {
                setSandbox(v);
                onDirty();
              }}
            />
          </label>
          {!sandbox && (
            <Alert variant="warning">
              <FlaskConicalIcon />
              <AlertTitle>Live payments</AlertTitle>
              <AlertDescription>Card payments will charge real cards once the reader is paired.</AlertDescription>
            </Alert>
          )}
        </div>
      </Section>

      <Section title="Card reader" description="Pair the SumUp Solo so the till can send amounts to it.">
        <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border bg-black/20 p-5">
          <div className="flex items-center gap-4">
            <div className="grid size-14 place-items-center rounded-xl border bg-card">
              <Icon className="size-6 text-muted-foreground" />
            </div>
            <div>
              <p className="font-semibold">{s.sumup_reader_name ?? "SumUp Solo"}</p>
              <p className="font-mono text-xs text-muted-foreground">{s.sumup_reader_id ?? "No reader paired"}</p>
            </div>
          </div>
          <Badge variant={st.variant} className="h-8 px-3 text-[13px]">
            {st.label}
          </Badge>
        </div>

        <ol className="mt-6 grid gap-3 text-[15px] text-muted-foreground">
          {[
            "On the Solo, log out of your SumUp account.",
            "Put the Solo into API pairing mode. It shows a pairing code.",
            "Type that code here and press Pair. The reader's name and ID are saved.",
          ].map((step, i) => (
            <li key={step} className="flex gap-3">
              <span className="grid size-6 shrink-0 place-items-center rounded-full bg-white/5 font-display text-sm font-bold text-primary tabular">
                {i + 1}
              </span>
              {step}
            </li>
          ))}
        </ol>

        <div className="mt-6 flex flex-wrap items-end gap-3">
          <Field id="pairing_code" label="Pairing code" hint="Pairing goes live in phase 4 (Payments).">
            <Input id="pairing_code" disabled placeholder="e.g. 4Y7K2Q" className="w-48 font-mono uppercase" />
          </Field>
          <Button type="button" disabled>
            <LinkIcon /> Pair reader
          </Button>
        </div>
      </Section>
    </div>
  );
}
