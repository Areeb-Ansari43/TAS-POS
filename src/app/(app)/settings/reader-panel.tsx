"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  BatteryMediumIcon,
  CheckCircle2Icon,
  CircleAlertIcon,
  CircleDotIcon,
  FlaskConicalIcon,
  LinkIcon,
  LoaderCircleIcon,
  RefreshCwIcon,
  Unlink2Icon,
  WifiIcon,
  WifiOffIcon,
} from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Field, fieldProps, Section } from "@/components/form/field";
import type { BusinessSettings } from "@/lib/settings";
import { cn } from "@/lib/utils";
import { pairReaderAction, readerStatusAction, unpairReaderAction } from "./reader-actions";

export type SumUpKeys = { apiKey: boolean; affiliate: boolean };

const STATUS = {
  unpaired: { label: "Not paired", variant: "secondary", icon: Unlink2Icon },
  paired: { label: "Paired", variant: "default", icon: LinkIcon },
  offline: { label: "Offline", variant: "destructive", icon: WifiOffIcon },
  ready: { label: "Ready", variant: "success", icon: CircleDotIcon },
  busy: { label: "Busy", variant: "warning", icon: CircleDotIcon },
} as const;

const STATE_LABELS: Record<string, string> = {
  IDLE: "Idle, ready for a payment",
  SELECTING_TIP: "Customer choosing a tip",
  WAITING_FOR_CARD: "Waiting for a card",
  WAITING_FOR_PIN: "Waiting for PIN",
  WAITING_FOR_SIGNATURE: "Waiting for signature",
  UPDATING_FIRMWARE: "Updating its software",
};

type Live = { status: "ONLINE" | "OFFLINE"; state?: string; battery_level?: number; connection_type?: string; firmware_version?: string; label: string };

export function ReaderPanel({ settings: s, error, onDirty, keys }: { settings: BusinessSettings; error?: string; onDirty: () => void; keys: SumUpKeys }) {
  const router = useRouter();
  const [sandbox, setSandbox] = useState(s.sumup_sandbox_mode);
  const [code, setCode] = useState("");
  const [name, setName] = useState(s.sumup_reader_name ?? "Workshop Solo");
  const [pairError, setPairError] = useState("");
  const [live, setLive] = useState<Live | null>(null);
  const [unpairOpen, setUnpairOpen] = useState(false);
  const [pending, start] = useTransition();
  const [checking, startCheck] = useTransition();
  const paired = !!s.sumup_reader_id;
  const statusKey = (live?.label ?? s.sumup_reader_status) as keyof typeof STATUS;
  const st = STATUS[statusKey] ?? STATUS.paired;
  const Icon = st.icon;
  const keysOk = keys.apiKey && keys.affiliate;

  const pair = () =>
    start(async () => {
      setPairError("");
      const r = await pairReaderAction(code, name);
      if (r?.fieldErrors?.pairing_code) setPairError(r.fieldErrors.pairing_code);
      if (r?.error) toast.error(r.error);
      if (r?.ok) {
        toast.success("Card reader paired");
        setCode("");
        router.refresh();
      }
    });

  const check = () =>
    startCheck(async () => {
      const r = await readerStatusAction();
      if (r?.error) toast.error(r.error);
      if (r?.data) setLive(r.data as Live);
    });

  const unpair = () =>
    start(async () => {
      const r = await unpairReaderAction();
      if (r?.error) toast.error(r.error);
      if (r?.ok) {
        toast.success("Reader unpaired. On the Solo, go to Connections → API → Disconnect.");
        setUnpairOpen(false);
        setLive(null);
        router.refresh();
      }
    });

  return (
    <div className="grid gap-6">
      <Section title="SumUp account" description="Card payments go to the SumUp Solo through SumUp's Cloud API. The API key lives on the server only, never in the browser.">
        <div className="grid gap-5">
          <div className="grid gap-2 sm:grid-cols-2">
            <KeyChip ok={keys.apiKey} label="API key" hint="SUMUP_API_KEY" />
            <KeyChip ok={keys.affiliate} label="Affiliate key" hint="SUMUP_AFFILIATE_KEY + SUMUP_AFFILIATE_APP_ID" />
          </div>
          {!keysOk && (
            <Alert variant="warning">
              <CircleAlertIcon />
              <AlertTitle>Keys needed</AlertTitle>
              <AlertDescription>
                Add the missing values in Cloudflare → your Worker → Settings → Variables and Secrets (as Secrets), then redeploy. Never paste them here or in chat.
              </AlertDescription>
            </Alert>
          )}
          <Field id="sumup_merchant_code" label="Merchant code" error={error} hint="Find it in the SumUp dashboard: your profile menu shows the merchant code (e.g. MH4H92C7). Save settings after changing it.">
            <Input {...fieldProps("sumup_merchant_code", error, true)} defaultValue={s.sumup_merchant_code ?? ""} placeholder="e.g. MH4H92C7" className="max-w-xs font-mono uppercase" />
          </Field>
          <label htmlFor="sumup_sandbox_mode" className="flex min-h-14 cursor-pointer items-center justify-between gap-4 rounded-xl border bg-white/[0.02] px-4 py-3">
            <span className="grid gap-0.5">
              <span className="flex items-center gap-2 font-semibold">
                <FlaskConicalIcon className="size-4 text-warning" /> Sandbox mode
              </span>
              <span className="text-sm text-muted-foreground">Shows a &quot;Sandbox&quot; badge on the till. Use with a SumUp sandbox merchant and the Virtual Solo: no real money moves.</span>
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
              <AlertDescription>Card payments charge real cards. Make sure the API key belongs to your live SumUp account.</AlertDescription>
            </Alert>
          )}
        </div>
      </Section>

      <Section title="Card reader" description="Pair the SumUp Solo so the till can send amounts to it.">
        <div className={cn("flex flex-wrap items-center justify-between gap-4 rounded-xl border bg-black/20 p-5 transition-colors", statusKey === "ready" && "border-success/40", statusKey === "offline" && "border-destructive/40")}>
          <div className="flex items-center gap-4">
            <div className={cn("relative grid size-14 place-items-center rounded-xl border bg-card", statusKey === "ready" && "text-success")}>
              <Icon className="size-6" />
              {statusKey === "ready" && <span className="absolute -top-1 -right-1 size-3 animate-ping rounded-full bg-success" />}
            </div>
            <div>
              <p className="font-semibold">{s.sumup_reader_name ?? "SumUp Solo"}</p>
              <p className="font-mono text-xs text-muted-foreground">{s.sumup_reader_id ?? "No reader paired"}</p>
              {live && (
                <p className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-muted-foreground">
                  <span className="flex items-center gap-1">
                    {live.status === "ONLINE" ? <WifiIcon className="size-4 text-success" /> : <WifiOffIcon className="size-4 text-destructive" />}
                    {live.status === "ONLINE" ? (live.connection_type ?? "Online") : "Offline"}
                  </span>
                  {live.state && <span>{STATE_LABELS[live.state] ?? live.state}</span>}
                  {typeof live.battery_level === "number" && (
                    <span className="flex items-center gap-1">
                      <BatteryMediumIcon className="size-4" /> {Math.round(live.battery_level)}%
                    </span>
                  )}
                </p>
              )}
            </div>
          </div>
          <div className="flex items-center gap-2">
            <Badge variant={st.variant} className="h-8 px-3 text-[13px]">
              {st.label}
            </Badge>
            {paired && (
              <Button type="button" variant="outline" size="sm" onClick={check} disabled={checking}>
                {checking ? <LoaderCircleIcon className="animate-spin" /> : <RefreshCwIcon />} Check
              </Button>
            )}
          </div>
        </div>

        {paired ? (
          <div className="mt-5 flex justify-end">
            <Button type="button" variant="ghost" className="text-muted-foreground hover:text-destructive" onClick={() => setUnpairOpen(true)}>
              <Unlink2Icon /> Unpair reader
            </Button>
          </div>
        ) : (
          <>
            <ol className="mt-6 grid gap-3 text-[15px] text-muted-foreground">
              {[
                "Save your merchant code above.",
                "On the Solo, log out of SumUp (menu → Settings → About → Log out).",
                "Connect it to Wi-Fi, then open Connections → API → Connect. It shows a pairing code (it expires after 5 minutes).",
                "Type that code here and press Pair reader.",
              ].map((step, i) => (
                <li key={step} className="flex gap-3">
                  <span className="grid size-6 shrink-0 place-items-center rounded-full bg-white/5 font-display text-sm font-bold text-primary tabular">{i + 1}</span>
                  {step}
                </li>
              ))}
            </ol>
            <div className="mt-6 flex flex-wrap items-start gap-3">
              <Field id="pairing_code" label="Pairing code" error={pairError}>
                <Input
                  id="pairing_code"
                  value={code}
                  onChange={(e) => setCode(e.target.value.toUpperCase())}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      pair();
                    }
                  }}
                  placeholder="e.g. 4Y7K2QMP"
                  maxLength={12}
                  autoComplete="off"
                  aria-invalid={pairError ? true : undefined}
                  className="w-52 font-mono text-lg tracking-widest uppercase"
                  disabled={!keys.apiKey}
                />
              </Field>
              <Field id="reader_name" label="Name">
                <Input id="reader_name" value={name} onChange={(e) => setName(e.target.value)} maxLength={60} className="w-52" disabled={!keys.apiKey} />
              </Field>
              <Button type="button" className="mt-7 btn-shine" onClick={pair} disabled={pending || !keys.apiKey || code.length < 8}>
                {pending ? <LoaderCircleIcon className="animate-spin" /> : <LinkIcon />} Pair reader
              </Button>
            </div>
          </>
        )}
      </Section>

      <Dialog open={unpairOpen} onOpenChange={setUnpairOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Unpair the card reader?</DialogTitle>
            <DialogDescription>Card payments stop until a reader is paired again. Afterwards, on the Solo go to Connections → API → Disconnect.</DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button type="button" variant="ghost" onClick={() => setUnpairOpen(false)}>
              Keep it
            </Button>
            <Button type="button" variant="destructive" onClick={unpair} disabled={pending}>
              {pending && <LoaderCircleIcon className="animate-spin" />} Unpair
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function KeyChip({ ok, label, hint }: { ok: boolean; label: string; hint: string }) {
  return (
    <div className={cn("flex items-center gap-3 rounded-xl border px-4 py-3", ok ? "border-success/30 bg-success/5" : "border-warning/30 bg-warning/5")}>
      {ok ? <CheckCircle2Icon className="size-5 shrink-0 text-success" /> : <CircleAlertIcon className="size-5 shrink-0 text-warning" />}
      <div className="min-w-0">
        <p className="font-semibold">
          {label} {ok ? "set" : "missing"}
        </p>
        <p className="truncate font-mono text-xs text-muted-foreground">{hint}</p>
      </div>
    </div>
  );
}
