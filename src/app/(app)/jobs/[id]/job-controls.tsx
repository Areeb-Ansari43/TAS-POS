"use client";

import { useActionState, useEffect, useState, useTransition } from "react";
import { ArrowRightIcon, ChevronDownIcon, FilePlus2Icon, LoaderCircleIcon, MessageSquarePlusIcon, SaveIcon, XCircleIcon } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Field, fieldProps } from "@/components/form/field";
import { keepValuesOnSubmit } from "@/components/form/submit";
import { JOB_STATUS_STYLE } from "@/components/records/job-status";
import { JOB_STATUS_LABELS, nextStatuses, PRIMARY_NEXT, type JobStatus } from "@/lib/jobs";
import { isoToLondonLocal, type Job } from "@/lib/records";
import type { ActionResult } from "@/lib/validate";
import { cn } from "@/lib/utils";
import { addJobNoteAction, createEstimateAction, moveJobAction, updateJobAction } from "../actions";
import { useLiveJobs } from "../board";

export function JobStatusControls({ job }: { job: Pick<Job, "id" | "status" | "job_number"> }) {
  useLiveJobs();
  const [pending, start] = useTransition();
  const [cancelOpen, setCancelOpen] = useState(false);
  const [reason, setReason] = useState("");
  const [reasonError, setReasonError] = useState<string | null>(null);
  const primary = PRIMARY_NEXT[job.status];
  const others = nextStatuses(job.status).filter((s) => s !== primary?.to && s !== "cancelled");
  const canCancel = nextStatuses(job.status).includes("cancelled");

  const go = (to: JobStatus, why?: string) =>
    start(async () => {
      const r = await moveJobAction(job.id, to, why);
      if (r?.fieldErrors?.reason) setReasonError(r.fieldErrors.reason);
      else if (r?.error) toast.error(r.error);
      else {
        toast.success(`Moved to ${JOB_STATUS_LABELS[to]}`);
        setCancelOpen(false);
      }
    });

  return (
    <div className="flex flex-wrap gap-2">
      {primary && (
        <Button size="xl" onClick={() => go(primary.to)} disabled={pending}>
          {pending ? <LoaderCircleIcon className="animate-spin" /> : null}
          {primary.label} <ArrowRightIcon />
        </Button>
      )}
      {(others.length > 0 || canCancel) && (
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button size="xl" variant="outline" disabled={pending}>
              {job.status === "cancelled" ? "Reopen" : "More"} <ChevronDownIcon />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="min-w-56">
            {others.length > 0 && <DropdownMenuLabel>Move to…</DropdownMenuLabel>}
            {others.map((s) => (
              <DropdownMenuItem key={s} onSelect={() => go(s)} className="min-h-11">
                <span className={cn("size-2 rounded-full", JOB_STATUS_STYLE[s].dot)} /> {s === "quote" && job.status === "cancelled" ? "Reopen as a quote" : JOB_STATUS_LABELS[s]}
              </DropdownMenuItem>
            ))}
            {canCancel && (
              <>
                {others.length > 0 && <DropdownMenuSeparator />}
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
              {pending && <LoaderCircleIcon className="animate-spin" />} Cancel job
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
        <Field id="promised_at" label="Promised for" error={fe.promised_at}>
          <Input {...fieldProps("promised_at", fe.promised_at)} defaultValue={isoToLondonLocal(job.promised_at)} type="datetime-local" />
        </Field>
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
