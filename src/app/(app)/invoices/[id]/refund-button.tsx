"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { LoaderCircleIcon, Undo2Icon } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Field, fieldProps } from "@/components/form/field";
import { formatPence, parsePounds, penceToInput } from "@/lib/money";
import { refundPaymentAction } from "../card-actions";

/** Admin only. Card refunds go back to the customer's card through SumUp. */
export function RefundButton({ paymentId, refundable, method }: { paymentId: string; refundable: number; method: string }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [amount, setAmount] = useState(penceToInput(refundable));
  const [reason, setReason] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [pending, start] = useTransition();
  const viaSumUp = method === "card_sumup";

  const submit = () => {
    const pence = parsePounds(amount);
    const errs: Record<string, string> = {};
    if (pence === null || pence <= 0) errs.amount = "Enter the amount to refund.";
    else if (pence > refundable) errs.amount = `You can refund up to ${formatPence(refundable)}.`;
    if (!reason.trim()) errs.reason = "Say why the money is being refunded.";
    setErrors(errs);
    if (Object.keys(errs).length) return;
    start(async () => {
      const r = await refundPaymentAction(paymentId, pence!, reason);
      if (r?.fieldErrors) setErrors(r.fieldErrors);
      if (r?.error) toast.error(r.error);
      if (r?.ok) {
        toast.success(viaSumUp ? `${formatPence(pence!)} refunded to the customer's card` : `${formatPence(pence!)} recorded as refunded`);
        setOpen(false);
        router.refresh();
      }
    });
  };

  return (
    <>
      <Button variant="ghost" size="sm" className="h-7 px-2 text-xs text-neutral-500 hover:text-red-600 print:hidden" onClick={() => setOpen(true)}>
        <Undo2Icon className="size-3.5" /> Refund
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Refund payment</DialogTitle>
            <DialogDescription>
              {viaSumUp
                ? "The money goes back to the card it was paid with, through SumUp. It's only recorded once SumUp accepts it."
                : "Record money you've given back by hand (cash or bank transfer)."}
            </DialogDescription>
          </DialogHeader>
          <div className="grid gap-4">
            <Field id="refund-amount" label="Amount" required error={errors.amount} hint={`Up to ${formatPence(refundable)}`}>
              <Input {...fieldProps("refund-amount", errors.amount)} inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} className="tabular-nums" />
            </Field>
            <Field id="refund-reason" label="Reason" required error={errors.reason}>
              <Textarea {...fieldProps("refund-reason", errors.reason)} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="e.g. Part not fitted, returned to customer" />
            </Field>
          </div>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <Button variant="destructive" onClick={submit} disabled={pending}>
              {pending && <LoaderCircleIcon className="animate-spin" />} Refund {parsePounds(amount) ? formatPence(parsePounds(amount)!) : ""}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
