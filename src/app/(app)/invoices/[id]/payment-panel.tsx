"use client";

import { useCallback, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { BanknoteIcon, Building2Icon, CheckIcon, CreditCardIcon, LoaderCircleIcon, BanIcon } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Field, fieldProps } from "@/components/form/field";
import { formatPence, parsePounds, penceToInput } from "@/lib/money";
import { cn } from "@/lib/utils";
import { recordPaymentAction, voidInvoiceAction } from "../actions";
import { CardPayment, type CardSetup, type ResumeCard } from "./card-payment";

type Method = "cash" | "bank_transfer" | "card";

const METHODS: { id: Method; label: string; icon: typeof BanknoteIcon; note: string; accent: string }[] = [
  { id: "card", label: "Card", icon: CreditCardIcon, note: "Tap, chip or Apple Pay on the SumUp reader", accent: "from-primary/25" },
  { id: "cash", label: "Cash", icon: BanknoteIcon, note: "Notes and coins. Works out the change", accent: "from-emerald-400/25" },
  { id: "bank_transfer", label: "Bank transfer", icon: Building2Icon, note: "Only once it shows in the bank", accent: "from-sky-400/25" },
];

/** Notes the customer is likely to hand over for a given amount. */
function quickCash(amount: number): number[] {
  const out = new Set<number>([amount]);
  for (const step of [500, 1000, 2000, 5000]) out.add(Math.ceil(amount / step) * step);
  return [...out].filter((v) => v >= amount).sort((a, b) => a - b).slice(0, 4);
}

export function PaymentPanel({
  invoiceId,
  number,
  balance,
  card,
  isAdmin,
  pendingCard,
}: {
  invoiceId: string;
  number: string;
  balance: number;
  card: CardSetup;
  isAdmin: boolean;
  pendingCard: ResumeCard | null;
}) {
  const router = useRouter();
  const [method, setMethod] = useState<Method>(pendingCard || card.ready ? "card" : "cash");
  const [amount, setAmount] = useState(penceToInput(balance));
  const [tendered, setTendered] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [pending, start] = useTransition();
  const [burst, setBurst] = useState(0);

  // When the balance changes (a payment landed), the suggested amount follows it.
  const [seenBalance, setSeenBalance] = useState(balance);
  if (seenBalance !== balance) {
    setSeenBalance(balance);
    setAmount(penceToInput(balance));
  }
  const amountPence = parsePounds(amount);
  const tenderedPence = tendered.trim() ? parsePounds(tendered) : null;
  const change = amountPence !== null && tenderedPence !== null ? tenderedPence - amountPence : null;

  const onCardPaid = useCallback(
    (paid: number) => {
      setBurst((b) => b + 1);
      const left = balance - paid;
      toast.success(left > 0 ? `Card payment of ${formatPence(paid)} approved. ${formatPence(left)} still to pay.` : `Card approved. ${number} is paid in full`);
    },
    [balance, number],
  );

  const take = () => {
    const errs: Record<string, string> = {};
    if (amountPence === null || amountPence <= 0) errs.amount = "Enter the amount paid.";
    else if (amountPence > balance) errs.amount = `That's more than the ${formatPence(balance)} left to pay.`;
    if (method === "cash" && tendered.trim() && (tenderedPence === null || (amountPence !== null && tenderedPence < amountPence))) {
      errs.tendered = "That's less than the amount being paid.";
    }
    setErrors(errs);
    if (Object.keys(errs).length || method === "card") return;
    start(async () => {
      const r = await recordPaymentAction(invoiceId, method, amountPence!, method === "cash" ? tenderedPence : null);
      if (r?.fieldErrors) setErrors(r.fieldErrors);
      if (r?.error) toast.error(r.error);
      if (r?.ok) {
        setBurst((b) => b + 1);
        const left = balance - amountPence!;
        toast.success(left > 0 ? `${formatPence(amountPence!)} taken. ${formatPence(left)} still to pay.` : `${number} is paid in full`);
        setTendered("");
        setAmount(penceToInput(Math.max(left, 0)));
        router.refresh();
      }
    });
  };

  return (
    <div className="relative grid gap-4">
      {burst > 0 && <Burst key={burst} />}
      <p className="flex items-center gap-2 text-xs font-bold tracking-[0.16em] text-muted-foreground uppercase">
        <span className="grid size-5 place-items-center rounded-full bg-primary text-[11px] text-primary-foreground">1</span> How is the customer paying?
      </p>
      <div role="radiogroup" aria-label="Payment method" className="grid gap-2">
        {METHODS.map((m, i) => {
          const active = method === m.id;
          const off = m.id === "card" && !card.ready;
          return (
            <button
              key={m.id}
              type="button"
              role="radio"
              aria-checked={active}
              onClick={() => setMethod(m.id)}
              style={{ animationDelay: `${i * 50}ms` }}
              className={cn(
                "group animate-rise relative flex items-center gap-3.5 overflow-hidden rounded-2xl border py-3 pr-12 pl-3 text-left transition-[border-color,box-shadow,transform,background-color] duration-200 ease-[var(--ease-out)] active:scale-[0.98]",
                active ? "border-primary bg-card shadow-[0_0_0_1px_var(--color-primary),0_12px_34px_-14px_var(--color-primary)]" : "bg-black/20 hover:translate-x-0.5 hover:border-white/20",
              )}
            >
              <span aria-hidden className={cn("pointer-events-none absolute inset-0 bg-gradient-to-br to-transparent opacity-0 transition-opacity duration-300", m.accent, active && "opacity-100")} />
              <span className={cn("relative grid size-11 shrink-0 place-items-center rounded-xl transition-[background-color,color,transform] duration-300", active ? "scale-105 bg-primary text-primary-foreground" : "bg-white/6 text-muted-foreground group-hover:text-foreground")}>
                <m.icon className="size-6" />
              </span>
              <span className="relative grid min-w-0 gap-0.5">
                <span className={cn("text-base font-bold", active ? "text-foreground" : "text-foreground/85")}>{m.label}</span>
                <span className="truncate text-xs leading-snug text-muted-foreground sm:whitespace-normal">{off ? (pendingCard ? "Payment waiting on the reader" : "Reader not set up yet") : m.note}</span>
              </span>
              <span
                aria-hidden
                className={cn(
                  "absolute top-1/2 right-4 grid size-6 -translate-y-1/2 place-items-center rounded-full border-2 transition-all duration-200",
                  active ? "scale-100 border-primary bg-primary text-primary-foreground" : "scale-90 border-white/20",
                )}
              >
                {active && <CheckIcon className="animate-pop size-3.5" strokeWidth={3} />}
              </span>
            </button>
          );
        })}
      </div>
      <p className="mt-1 flex items-center gap-2 text-xs font-bold tracking-[0.16em] text-muted-foreground uppercase">
        <span className="grid size-5 place-items-center rounded-full bg-primary text-[11px] text-primary-foreground">2</span>
        {method === "card" ? "Send it to the reader" : method === "cash" ? "Count the cash" : "Check the bank, then record it"}
      </p>

      {method === "card" ? (
        <CardPayment
          invoiceId={invoiceId}
          number={number}
          balance={balance}
          setup={card}
          isAdmin={isAdmin}
          resume={pendingCard}
          onPaid={onCardPaid}
        />
      ) : (
        <div key={method} className="animate-rise grid gap-4">
          <Field id="amount" label="Amount paid" required error={errors.amount} hint={`Left to pay ${formatPence(balance)}`}>
            <div className="relative">
              <span className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-lg font-semibold text-muted-foreground">£</span>
              <Input {...fieldProps("amount", errors.amount)} inputMode="decimal" className="h-14 pl-8 text-2xl font-bold tabular-nums" value={amount} onChange={(e) => setAmount(e.target.value)} />
            </div>
          </Field>
          {method === "cash" && (
            <div className="grid gap-2">
              <Field id="tendered" label="Cash handed over" error={errors.tendered} hint="Optional. Works out the change.">
                <div className="relative">
                  <span className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 font-semibold text-muted-foreground">£</span>
                  <Input {...fieldProps("tendered", errors.tendered)} inputMode="decimal" className="h-12 pl-8 text-lg tabular-nums" value={tendered} onChange={(e) => setTendered(e.target.value)} />
                </div>
              </Field>
              {amountPence !== null && amountPence > 0 && (
                <div className="flex flex-wrap gap-2">
                  {quickCash(amountPence).map((v) => (
                    <Button key={v} type="button" variant="outline" size="sm" onClick={() => setTendered(penceToInput(v))} className="tabular-nums">
                      {formatPence(v)}
                    </Button>
                  ))}
                </div>
              )}
              {change !== null && change >= 0 && (
                <p key={change} className="animate-pop flex items-baseline justify-between rounded-xl bg-success/10 px-4 py-3 font-semibold text-success">
                  Change to give <span className="font-display text-2xl tabular-nums">{formatPence(change)}</span>
                </p>
              )}
            </div>
          )}
          {method === "bank_transfer" && (
            <p className="rounded-xl border border-sky-400/30 bg-sky-400/8 px-4 py-3 text-sm text-sky-200">
              Only record this once the money shows in the bank account. Ask the customer to use <strong className="font-mono text-foreground">{number}</strong> as the reference.
            </p>
          )}
        </div>
      )}

      {method !== "card" && (
        <Button size="xl" className="btn-shine" onClick={take} disabled={pending}>
          {pending ? <LoaderCircleIcon className="animate-spin" /> : method === "cash" ? <BanknoteIcon /> : <Building2Icon />}
          {amountPence ? `${method === "cash" ? "Take" : "Record"} ${formatPence(amountPence)} ${method === "cash" ? "cash" : "transfer"}` : "Take payment"}
        </Button>
      )}
    </div>
  );
}

/** A quick orange-and-green spark burst when money comes in. */
function Burst() {
  const sparks = Array.from({ length: 18 }, (_, i) => i);
  return (
    <div aria-hidden className="pointer-events-none absolute inset-x-0 bottom-6 z-10 flex justify-center">
      {sparks.map((i) => {
        const angle = (i / sparks.length) * Math.PI * 2;
        const dist = 70 + (i % 3) * 30;
        return (
          <span
            key={i}
            className="animate-spark absolute size-2 rounded-full"
            style={
              {
                background: i % 3 === 0 ? "var(--color-success)" : i % 3 === 1 ? "var(--color-primary)" : "#fff",
                "--dx": `${Math.cos(angle) * dist}px`,
                "--dy": `${Math.sin(angle) * dist - 40}px`,
                animationDelay: `${(i % 4) * 25}ms`,
              } as React.CSSProperties
            }
          />
        );
      })}
    </div>
  );
}

export function VoidInvoiceButton({ invoiceId, number }: { invoiceId: string; number: string }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("");
  const [error, setError] = useState("");
  const [pending, start] = useTransition();
  const submit = () =>
    start(async () => {
      const r = await voidInvoiceAction(invoiceId, reason);
      if (r?.fieldErrors?.reason) setError(r.fieldErrors.reason);
      if (r?.error) toast.error(r.error);
      if (r?.ok) {
        toast.success(`${number} voided. The job is back in progress.`);
        setOpen(false);
        router.refresh();
      }
    });
  return (
    <>
      <Button variant="ghost" size="sm" className="text-muted-foreground hover:text-destructive" onClick={() => setOpen(true)}>
        <BanIcon /> Void invoice
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Void {number}?</DialogTitle>
            <DialogDescription>The invoice stays on record marked VOID and can&apos;t be used again. The job goes back to In progress so you can raise a new one.</DialogDescription>
          </DialogHeader>
          <Field id="void-reason" label="Reason" required error={error}>
            <Textarea {...fieldProps("void-reason", error)} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="e.g. Wrong price on the brake pads" />
          </Field>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setOpen(false)}>
              Keep it
            </Button>
            <Button variant="destructive" onClick={submit} disabled={pending}>
              {pending && <LoaderCircleIcon className="animate-spin" />} Void invoice
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
