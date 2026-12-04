"use client";

import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { CheckCircle2Icon, LoaderCircleIcon, PenLineIcon, ThumbsDownIcon } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Field, fieldProps } from "@/components/form/field";
import { SignaturePad, type SignaturePadHandle } from "@/components/records/signature-pad";
import { formatPence } from "@/lib/money";
import { approveEstimateAction, declineEstimateAction } from "../actions";

export function ApprovalPanel({ estimateId, number, total, customerName }: { estimateId: string; number: string; total: number; customerName: string }) {
  const router = useRouter();
  const pad = useRef<SignaturePadHandle>(null);
  const [open, setOpen] = useState(false);
  const [declineOpen, setDeclineOpen] = useState(false);
  const [name, setName] = useState(customerName);
  const [reason, setReason] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [pending, start] = useTransition();

  const approve = () => {
    const png = pad.current?.toPng() ?? null;
    const errs: Record<string, string> = {};
    if (!name.trim()) errs.name = "Enter the name of the person approving.";
    if (!png) errs.signature = "Ask the customer to sign in the box.";
    setErrors(errs);
    if (Object.keys(errs).length) return;
    start(async () => {
      const r = await approveEstimateAction(estimateId, name, png!);
      if (r?.fieldErrors) setErrors(r.fieldErrors);
      if (r?.error) toast.error(r.error);
      if (r?.ok) {
        toast.success(`${number} approved`);
        setOpen(false);
        router.refresh();
      }
    });
  };

  const decline = () =>
    start(async () => {
      const r = await declineEstimateAction(estimateId, reason);
      if (r?.error) toast.error(r.error);
      else {
        toast.success(`${number} marked as declined`);
        setDeclineOpen(false);
        router.refresh();
      }
    });

  return (
    <div className="grid gap-2">
      <Button size="xl" onClick={() => setOpen(true)}>
        <PenLineIcon /> Customer approval
      </Button>
      <Button size="lg" variant="ghost" onClick={() => setDeclineOpen(true)}>
        <ThumbsDownIcon /> Customer declined
      </Button>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle>Approve {number}</DialogTitle>
            <DialogDescription>
              I agree to the work and prices on this estimate, totalling <strong className="text-foreground">{formatPence(total)}</strong>. Hand the iPad to the customer to sign.
            </DialogDescription>
          </DialogHeader>
          <div className="grid gap-4">
            <Field id="approver" label="Name" required error={errors.name}>
              <Input {...fieldProps("approver", errors.name)} value={name} onChange={(e) => setName(e.target.value)} autoComplete="off" autoCapitalize="words" />
            </Field>
            <div className="grid gap-2">
              <p className="text-sm font-medium">Signature</p>
              <SignaturePad ref={pad} invalid={!!errors.signature} onChange={(empty) => !empty && setErrors((e) => ({ ...e, signature: "" }))} />
              {errors.signature && <p className="text-sm font-medium text-destructive">{errors.signature}</p>}
            </div>
          </div>
          <DialogFooter>
            <Button variant="ghost" size="lg" onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <Button size="lg" onClick={approve} disabled={pending}>
              {pending ? <LoaderCircleIcon className="animate-spin" /> : <CheckCircle2Icon />} Approve estimate
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={declineOpen} onOpenChange={setDeclineOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Customer declined {number}?</DialogTitle>
            <DialogDescription>This is recorded on the job&apos;s timeline. You can still build a new estimate.</DialogDescription>
          </DialogHeader>
          <Field id="decline_reason" label="Reason (optional)">
            <Input id="decline_reason" value={reason} onChange={(e) => setReason(e.target.value)} placeholder="e.g. Too expensive, getting it done elsewhere" />
          </Field>
          <DialogFooter>
            <Button variant="ghost" size="lg" onClick={() => setDeclineOpen(false)}>
              Back
            </Button>
            <Button variant="destructive" size="lg" onClick={decline} disabled={pending}>
              {pending && <LoaderCircleIcon className="animate-spin" />} Mark declined
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
