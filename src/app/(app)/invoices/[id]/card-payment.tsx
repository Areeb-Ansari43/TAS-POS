"use client";

import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { CircleAlertIcon, CreditCardIcon, LoaderCircleIcon, NfcIcon, RotateCcwIcon, SettingsIcon, WifiOffIcon, XIcon } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Field, fieldProps } from "@/components/form/field";
import { formatPence, parsePounds, penceToInput } from "@/lib/money";
import { cn } from "@/lib/utils";
import { cancelCardPaymentAction, checkCardPaymentAction, recordOtherTerminalAction, startCardPaymentAction } from "../card-actions";

export type CardSetup = { ready: boolean; problem?: string | null; sandbox: boolean; readerName: string | null };

const STATE_TEXT: Record<string, string> = {
  WAITING_FOR_CARD: "Tap, insert or swipe the card",
  WAITING_FOR_PIN: "Customer is entering their PIN",
  WAITING_FOR_SIGNATURE: "Waiting for the customer's signature",
  SELECTING_TIP: "Customer is on the tip screen",
  IDLE: "Sending to the reader…",
  UPDATING_FIRMWARE: "The reader is updating. It can take a few minutes",
};

type Phase = { kind: "idle" } | { kind: "waiting"; paymentId: string; since: number; amount: number } | { kind: "failed"; reason: string };
export type ResumeCard = { id: string; amount: number; createdAt: string };

export function CardPayment({
  invoiceId,
  number,
  balance,
  setup,
  isAdmin,
  resume,
  onPaid,
}: {
  invoiceId: string;
  number: string;
  balance: number;
  setup: CardSetup;
  isAdmin: boolean;
  resume: ResumeCard | null;
  onPaid: (amount: number) => void;
}) {
  const router = useRouter();
  const [amount, setAmount] = useState(penceToInput(balance));
  const [error, setError] = useState("");
  const [phase, setPhase] = useState<Phase>(resume ? { kind: "waiting", paymentId: resume.id, since: Date.parse(resume.createdAt), amount: resume.amount } : { kind: "idle" });
  const [readerState, setReaderState] = useState<string | null>(null);
  const [offline, setOffline] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const [pending, start] = useTransition();
  const [otherOpen, setOtherOpen] = useState(false);
  const [seenBalance, setSeenBalance] = useState(balance);
  if (seenBalance !== balance) {
    setSeenBalance(balance);
    setAmount(penceToInput(balance));
  }
  const amountPence = parsePounds(amount);

  // While the reader has the payment, ask the server (which asks SumUp) every 2 seconds.
  useEffect(() => {
    if (phase.kind !== "waiting") return;
    let stop = false;
    let timer: ReturnType<typeof setTimeout>;
    const tick = async () => {
      const r = await checkCardPaymentAction(phase.paymentId).catch(() => null);
      if (stop) return;
      const d = r?.data;
      if (d?.status === "successful") {
        onPaid(phase.amount);
        setPhase({ kind: "idle" });
        router.refresh();
        return;
      }
      if (d && (d.status === "failed" || d.status === "cancelled")) {
        setPhase({ kind: "failed", reason: d.status === "cancelled" ? "Payment cancelled on the reader." : (d.failureReason ?? "The card was declined.") });
        router.refresh();
        return;
      }
      if (d) {
        setReaderState(d.readerState ?? null);
        setOffline(d.readerOnline === false);
      }
      timer = setTimeout(tick, 2000);
    };
    timer = setTimeout(tick, 1200);
    const clock = setInterval(() => setElapsed(Math.floor((Date.now() - phase.since) / 1000)), 1000);
    return () => {
      stop = true;
      clearTimeout(timer);
      clearInterval(clock);
    };
  }, [phase, onPaid, router]);

  const send = () => {
    setError("");
    if (amountPence === null || amountPence <= 0) return setError("Enter the amount to charge.");
    if (amountPence > balance) return setError(`That's more than the ${formatPence(balance)} left to pay.`);
    start(async () => {
      const r = await startCardPaymentAction(invoiceId, amountPence);
      if (r?.fieldErrors?.amount) setError(r.fieldErrors.amount);
      if (r?.error) {
        setPhase({ kind: "failed", reason: r.error });
        return;
      }
      if (r?.data) {
        setReaderState(null);
        setElapsed(0);
        setPhase({ kind: "waiting", paymentId: r.data.paymentId, since: Date.now(), amount: amountPence });
      }
    });
  };

  const cancel = () => {
    if (phase.kind !== "waiting") return;
    start(async () => {
      const r = await cancelCardPaymentAction(phase.paymentId);
      if (r?.error) toast.error(r.error);
      else if (r?.data?.status === "pending") toast.message("Cancel sent to the reader. Waiting for SumUp to confirm…");
    });
  };

  if (!setup.ready) {
    return (
      <div className="animate-rise grid gap-3 rounded-xl border border-dashed p-4 text-sm">
        <p className="flex items-center gap-2 font-semibold">
          <CircleAlertIcon className="size-4 text-warning" /> Card reader not ready
        </p>
        <p className="text-muted-foreground">{setup.problem}</p>
        {isAdmin && (
          <Button asChild variant="outline" size="sm" className="w-fit">
            <Link href="/settings?tab=reader">
              <SettingsIcon /> Card reader settings
            </Link>
          </Button>
        )}
        {isAdmin && <OtherTerminal invoiceId={invoiceId} balance={balance} open={otherOpen} setOpen={setOtherOpen} />}
      </div>
    );
  }

  if (phase.kind === "waiting") {
    const text = offline ? "The reader looks offline. Check it's on and connected to Wi-Fi." : (STATE_TEXT[readerState ?? ""] ?? "Sending to the reader…");
    return (
      <div className="animate-rise grid justify-items-center gap-4 rounded-2xl border border-primary/30 bg-primary/5 p-6 text-center" aria-live="polite">
        <div className="reader-wave relative grid size-28 place-items-center">
          <div className={cn("relative z-10 grid h-24 w-16 place-items-center rounded-2xl border-2 bg-neutral-900 shadow-2xl", offline ? "border-destructive" : "border-primary")}>
            {offline ? <WifiOffIcon className="size-7 text-destructive" /> : <NfcIcon className="size-8 animate-pulse text-primary" />}
          </div>
        </div>
        <div>
          <p className="font-display text-3xl font-extrabold tabular-nums">{formatPence(phase.amount)}</p>
          <p className="mt-1 font-semibold">{text}</p>
          <p className="mt-1 text-xs text-muted-foreground tabular-nums">
            {setup.readerName ?? "SumUp Solo"} · {Math.floor(elapsed / 60)}:{String(elapsed % 60).padStart(2, "0")}
            {setup.sandbox && " · sandbox"}
          </p>
        </div>
        <p className="max-w-xs text-xs text-muted-foreground">The invoice is only marked paid when SumUp confirms the payment.</p>
        <Button variant="outline" onClick={cancel} disabled={pending}>
          {pending ? <LoaderCircleIcon className="animate-spin" /> : <XIcon />} Cancel on reader
        </Button>
      </div>
    );
  }

  return (
    <div className="animate-rise grid gap-4">
      {phase.kind === "failed" && (
        <div className="animate-shake flex items-start gap-3 rounded-xl border border-destructive/40 bg-destructive/10 p-4 text-sm">
          <CircleAlertIcon className="mt-0.5 size-5 shrink-0 text-destructive" />
          <div className="grid gap-1">
            <p className="font-semibold text-destructive">Not paid</p>
            <p className="text-muted-foreground">{phase.reason}</p>
          </div>
        </div>
      )}
      <Field id="card-amount" label="Amount to charge" required error={error} hint={`Left to pay ${formatPence(balance)}`}>
        <div className="relative">
          <span className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-lg font-semibold text-muted-foreground">£</span>
          <Input {...fieldProps("card-amount", error)} inputMode="decimal" className="h-14 pl-8 text-2xl font-bold tabular-nums" value={amount} onChange={(e) => setAmount(e.target.value)} />
        </div>
      </Field>
      <Button size="xl" className="btn-shine" onClick={send} disabled={pending}>
        {pending ? <LoaderCircleIcon className="animate-spin" /> : phase.kind === "failed" ? <RotateCcwIcon /> : <CreditCardIcon />}
        {phase.kind === "failed" ? "Try again" : `Send ${amountPence ? formatPence(amountPence) : ""} to card reader`}
      </Button>
      {isAdmin && <OtherTerminal invoiceId={invoiceId} balance={balance} open={otherOpen} setOpen={setOtherOpen} number={number} />}
    </div>
  );
}

function OtherTerminal({ invoiceId, balance, open, setOpen, number }: { invoiceId: string; balance: number; open: boolean; setOpen: (v: boolean) => void; number?: string }) {
  const router = useRouter();
  const [amount, setAmount] = useState(penceToInput(balance));
  const [reference, setReference] = useState("");
  const [note, setNote] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [pending, start] = useTransition();
  const submit = () => {
    const pence = parsePounds(amount);
    const errs: Record<string, string> = {};
    if (pence === null || pence <= 0) errs.amount = "Enter the amount paid.";
    else if (pence > balance) errs.amount = `That's more than the ${formatPence(balance)} left to pay.`;
    if (reference.trim().length < 3) errs.reference = "Enter the receipt or transaction code from the other terminal.";
    setErrors(errs);
    if (Object.keys(errs).length) return;
    start(async () => {
      const r = await recordOtherTerminalAction(invoiceId, pence!, reference, note);
      if (r?.fieldErrors) setErrors(r.fieldErrors);
      if (r?.error) toast.error(r.error);
      if (r?.ok) {
        toast.success(`${formatPence(pence!)} recorded as paid on another terminal`);
        setOpen(false);
        router.refresh();
      }
    });
  };
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className="w-fit text-xs font-medium text-muted-foreground underline-offset-4 hover:text-foreground hover:underline">
        Reader down? Record a card payment taken on another terminal (admin)
      </button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Card paid on another terminal{number ? ` · ${number}` : ""}</DialogTitle>
            <DialogDescription>
              Only use this when the customer has actually paid on a different card machine. It&apos;s recorded as <strong className="text-foreground">confirmed by you</strong>, not by SumUp, and goes in the audit log.
            </DialogDescription>
          </DialogHeader>
          <div className="grid gap-4">
            <Field id="other-amount" label="Amount paid" required error={errors.amount}>
              <Input {...fieldProps("other-amount", errors.amount)} inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} className="tabular-nums" />
            </Field>
            <Field id="other-reference" label="Receipt / transaction code" required error={errors.reference} hint="From the other machine's receipt, so it can be matched up later.">
              <Input {...fieldProps("other-reference", errors.reference)} value={reference} onChange={(e) => setReference(e.target.value)} className="font-mono uppercase" autoComplete="off" />
            </Field>
            <Field id="other-note" label="Note">
              <Textarea id="other-note" value={note} onChange={(e) => setNote(e.target.value)} placeholder="e.g. Solo battery flat, used the spare terminal" />
            </Field>
          </div>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <Button onClick={submit} disabled={pending}>
              {pending && <LoaderCircleIcon className="animate-spin" />} Record payment
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
