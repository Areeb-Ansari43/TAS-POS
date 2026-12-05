"use client";

import { useActionState, useEffect, useState, useTransition } from "react";
import Link from "next/link";
import { ArrowRightIcon, CheckCheckIcon, ChevronDownIcon, FilePlus2Icon, LoaderCircleIcon, MessageSquarePlusIcon, ReceiptIcon, RotateCcwIcon, SaveIcon, WrenchIcon, XCircleIcon } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Field, fieldProps } from "@/components/form/field";
import { keepValuesOnSubmit } from "@/components/form/submit";
import { MotSwitch } from "@/components/records/mot-switch";
import { KeepCarField } from "@/components/records/keep-car-field";
import { JOB_STATUS_LABELS, jobCategory, type JobStatus } from "@/lib/jobs";
import type { Job } from "@/lib/records";
import type { ActionResult } from "@/lib/validate";
import { addJobNoteAction, completeJobAction, createEstimateAction, moveJobAction, updateJobAction } from "../actions";
import { useLiveJobs } from "../live-refresh";

export function JobStatusControls({ job, invoiceId }: { job: Pick<Job, "id" | "status" | "job_number">; invoiceId: string | null }) {
  useLiveJobs();
  const [pending, start] = useTransition();
  const [cancelOpen, setCancelOpen] = useState(false);
  const [reason, setReason] = useState("");
  const [reasonError, setReasonError] = useState<string | null>(null);
  const cat = jobCategory(job.status);

  const go = (to: JobStatus, why?: string) =>
    start(async () => {
      const r = await moveJobAction(job.id, to, why);
      if (r?.fieldErrors?.reason) setReasonError(r.fieldErrors.reason);
      else if (r?.error) toast.error(r.error);
      else {
        toast.success(to === "cancelled" ? "Job cancelled" : `Moved to ${JOB_STATUS_LABELS[to]}`);
        setCancelOpen(false);
      }
    });
  const complete = () =>
    start(async () => {
      const r = await completeJobAction(job.id);
      if (r?.error) toast.error(r.error);
    });

  const spin = pending ? <LoaderCircleIcon className="animate-spin" /> : null;
  return (
    <div className="flex flex-wrap gap-2">
      {cat === "quote" && (
        <Button size="xl" onClick={() => go("in_progress")} disabled={pending} className="btn-shine">
          {spin ?? <WrenchIcon />} Start work
        </Button>
      )}
      {cat === "in_progress" && (
        <Button size="xl" onClick={complete} disabled={pending} className="btn-shine">
          {spin ?? <CheckCheckIcon />} {invoiceId ? "Finish invoice" : "Complete job"} <ArrowRightIcon />
        </Button>
      )}
      {cat === "completed" && invoiceId && (
        <Button asChild size="xl">
          <Link href={`/invoices/${invoiceId}`}>
            <ReceiptIcon /> View invoice
          </Link>
        </Button>
      )}
      {cat === "cancelled" && (
        <Button size="xl" variant="outline" onClick={() => go("quote")} disabled={pending}>
          {spin ?? <RotateCcwIcon />} Reopen as a quote
        </Button>
      )}
      {(cat === "quote" || cat === "in_progress") && (
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button size="xl" variant="outline" disabled={pending}>
              More <ChevronDownIcon />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="min-w-56">
            {cat === "quote" && (
              <DropdownMenuItem onSelect={complete} className="min-h-11">
                <CheckCheckIcon /> Complete job now
              </DropdownMenuItem>
            )}
            {cat === "in_progress" && !invoiceId && (
              <DropdownMenuItem onSelect={() => go("quote")} className="min-h-11">
                <RotateCcwIcon /> Back to quote
              </DropdownMenuItem>
            )}
            {!invoiceId && (
              <>
                <DropdownMenuSeparator />
                <DropdownMenuItem onSelect={() => setCancelOpen(true)} className="min-h-11 text-destructive focus:text-destructive">
                  <XCircleIcon /> Cancel job…
                </DropdownMenuItem>
              </>
            )}
          </DropdownMenuContent>
        </DropdownMenu>
      )}
      <Dialog open={cancelOpen} onOpenChange={setCancelOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Cancel {job.job_number}?</DialogTitle>
            <DialogDescription>The job card stays on record. You can reopen it later as a quote.</DialogDescription>
          </DialogHeader>
          <Field id="cancel_reason" label="Reason" required error={reasonError ?? undefined}>
            <Input
              {...fieldProps("cancel_reason", reasonError ?? undefined)}
              value={reason}
              onChange={(e) => {
                setReason(e.target.value);
                setReasonError(null);
              }}
              placeholder="e.g. Customer declined the quote"
              autoFocus
            />
          </Field>
          <DialogFooter>
            <Button variant="ghost" size="lg" onClick={() => setCancelOpen(false)}>
              Keep job
            </Button>
            <Button variant="destructive" size="lg" disabled={pending} onClick={() => go("cancelled", reason)}>
              {spin} Cancel job
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

export function JobDetailsForm({ job, locked }: { job: Job; locked: boolean }) {
  const [state, action, pending] = useActionState<ActionResult, FormData>(updateJobAction, null);
  const fe = state?.fieldErrors ?? {};
  useEffect(() => {
    if (state?.ok) toast.success("Job saved");
    else if (state?.error && !state.fieldErrors) toast.error(state.error);
  }, [state]);

  return (
    <form onSubmit={keepValuesOnSubmit(action)} noValidate className="grid gap-5 sm:grid-cols-2">
      <input type="hidden" name="id" value={job.id} />
      <fieldset disabled={locked} className="contents">
        <Field id="fault_description" label="Customer's problem" className="sm:col-span-2">
          <Textarea {...fieldProps("fault_description")} defaultValue={job.fault_description ?? ""} rows={3} />
        </Field>
        <Field id="work_carried_out" label="Work carried out" className="sm:col-span-2" hint="Goes on the job sheet and, later, the invoice.">
          <Textarea {...fieldProps("work_carried_out", undefined, true)} defaultValue={job.work_carried_out ?? ""} rows={4} />
        </Field>
        <Field id="mileage_in" label="Mileage in" error={fe.mileage_in}>
          <Input {...fieldProps("mileage_in", fe.mileage_in)} defaultValue={job.mileage_in ?? ""} inputMode="numeric" autoComplete="off" />
        </Field>
        <div className="grid gap-3 sm:col-span-2">
          <MotSwitch defaultOn={job.is_mot} disabled={locked} />
          <KeepCarField defaultDate={job.keep_until} error={fe.keep_until} disabled={locked} />
        </div>
        <Field id="internal_notes" label="Internal notes" hint="Only staff see these." className="sm:col-span-2">
          <Textarea {...fieldProps("internal_notes", undefined, true)} defaultValue={job.internal_notes ?? ""} rows={2} />
        </Field>
        {!locked && (
          <div className="flex justify-end sm:col-span-2">
            <Button type="submit" size="lg" disabled={pending}>
              {pending ? <LoaderCircleIcon className="animate-spin" /> : <SaveIcon />} Save job
            </Button>
          </div>
        )}
      </fieldset>
    </form>
  );
}

export function NoteForm({ jobId }: { jobId: string }) {
  const [state, action, pending] = useActionState<ActionResult, FormData>(addJobNoteAction, null);
  const [text, setText] = useState("");
  const [seen, setSeen] = useState(state);
  if (state !== seen) {
    setSeen(state);
    if (state?.ok) setText("");
  }
  useEffect(() => {
    if (state?.error) toast.error(state.error);
  }, [state]);
  return (
    <form onSubmit={keepValuesOnSubmit(action)} className="flex gap-2">
      <input type="hidden" name="job_id" value={jobId} />
      <Input name="note" value={text} onChange={(e) => setText(e.target.value)} placeholder="Add a note, e.g. Called customer, OK'd extra £40" aria-label="Note" aria-invalid={state?.fieldErrors?.note ? true : undefined} />
      <Button type="submit" variant="secondary" disabled={pending || !text.trim()}>
        {pending ? <LoaderCircleIcon className="animate-spin" /> : <MessageSquarePlusIcon />} Add
      </Button>
    </form>
  );
}

export function NewEstimateButton({ jobId, label = "New estimate", variant = "default" }: { jobId: string; label?: string; variant?: "default" | "outline" }) {
  const [pending, start] = useTransition();
  return (
    <Button
      variant={variant}
      size="lg"
      disabled={pending}
      onClick={() =>
        start(async () => {
          const r = await createEstimateAction(jobId);
          if (r?.error) toast.error(r.error);
        })
      }
    >
      {pending ? <LoaderCircleIcon className="animate-spin" /> : <FilePlus2Icon />} {label}
    </Button>
  );
}
