"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { getStaff } from "@/lib/auth/session";
import { audit } from "@/lib/audit";
import { validateReg } from "@/lib/reg";
import { isJobStatus } from "@/lib/jobs";
import { blank, checkEmail, checkInt, checkPhone, checkPostcode, friendlyDbError, type ActionResult } from "@/lib/validate";
import type { VehicleLookup } from "@/lib/vehicle-lookup-types";

const SIGN_IN = "Your session has ended. Sign in again.";
const UUID = /^[0-9a-f-]{36}$/i;

/** "Keeping the car" ticked -> a YYYY-MM-DD date is required. */
function readKeepUntil(fd: FormData): { value: string | null; error?: string } {
  if (fd.get("keeping") !== "on") return { value: null };
  const d = blank(fd.get("keep_until"));
  if (!d || !/^\d{4}-\d{2}-\d{2}$/.test(d) || Number.isNaN(Date.parse(d))) return { value: null, error: "Pick the day you expect it to be done." };
  return { value: d };
}

/** New job card: finds or creates the customer and vehicle, then the job, in one database call. */
export async function createJobAction(_prev: ActionResult, fd: FormData): Promise<ActionResult> {
  const staff = await getStaff();
  if (!staff) return { error: SIGN_IN };
  const errors: Record<string, string> = {};

  const override = fd.get("reg_override") === "on";
  const reg = validateReg(String(fd.get("reg") ?? ""), override);
  if (!reg.ok) errors.reg = reg.message;

  const customerId = blank(fd.get("customer_id"));
  if (customerId && !UUID.test(customerId)) errors.customer_name = "Pick the customer again.";
  const name = blank(fd.get("customer_name"));
  const phone = checkPhone(blank(fd.get("customer_phone")));
  const email = checkEmail(blank(fd.get("customer_email")));
  const postcode = checkPostcode(blank(fd.get("customer_postcode")));
  if (!customerId) {
    if (!name) errors.customer_name = "Pick a customer or enter a new customer's name.";
    if (phone.error) errors.customer_phone = phone.error;
    if (email.error) errors.customer_email = email.error;
    if (postcode.error) errors.customer_postcode = postcode.error;
  }

  const year = checkInt(blank(fd.get("year")), "year", 1900, new Date().getFullYear() + 1);
  if (year.error) errors.year = year.error;
  const mileage = checkInt(blank(fd.get("mileage_in")), "mileage", 0, 2_000_000);
  if (mileage.error) errors.mileage_in = mileage.error;
  const keep = readKeepUntil(fd);
  if (keep.error) errors.keep_until = keep.error;
  const start = String(fd.get("start") ?? "");
  // "Completed" = the work is already done: the job is created and its invoice opened straight away.
  const status = start === "quote" ? "quote" : "in_progress";
  const completeNow = start === "completed";

  if (Object.keys(errors).length) return { fieldErrors: errors, error: "Check the highlighted fields." };

  // Lookup results the form fetched (DVLA / DVSA). Only trusted fields are copied across.
  let lookup: Partial<VehicleLookup> = {};
  try {
    const raw = blank(fd.get("lookup"));
    if (raw) lookup = JSON.parse(raw) as Partial<VehicleLookup>;
  } catch {
    lookup = {};
  }
  const looked = lookup.reg === (reg.ok ? reg.reg : "") && (lookup.sources?.dvla === "ok" || lookup.sources?.mot === "ok");

  const payload = {
    reg: reg.ok ? reg.reg : "",
    reg_override: override,
    customer_id: customerId,
    customer_name: name,
    customer_phone: phone.value,
    customer_email: email.value,
    customer_address: blank(fd.get("customer_address")),
    customer_postcode: postcode.value,
    make: blank(fd.get("make")),
    model: blank(fd.get("model")),
    colour: blank(fd.get("colour")),
    year: year.value,
    fault_description: blank(fd.get("fault_description")),
    mileage_in: mileage.value,
    keep_until: keep.value,
    status,
    internal_notes: blank(fd.get("internal_notes")),
    ...(looked
      ? {
          fuel_type: lookup.fuelType ?? null,
          engine_cc: lookup.engineCc ?? null,
          first_registered: lookup.firstRegistered ?? null,
          tax_status: lookup.taxStatus ?? null,
          tax_due_date: lookup.taxDueDate ?? null,
          mot_status: lookup.motStatus ?? null,
          mot_expiry_date: lookup.motExpiryDate ?? null,
          mot_tests: Array.isArray(lookup.motTests) ? lookup.motTests.slice(0, 40) : [],
          looked_up_at: new Date().toISOString(),
        }
      : {}),
  };

  const supabase = await createClient();
  const { data: jobId, error } = await supabase.rpc("create_job", { p: payload });
  if (error || !jobId) return { error: friendlyDbError(error) };
  if (fd.get("is_mot") === "on") await supabase.from("jobs").update({ is_mot: true }).eq("id", jobId);
  await audit("job.create", "job", jobId as string, staff.id, { reg: payload.reg, new_customer: !customerId });
  revalidatePath("/jobs");
  if (completeNow) {
    const { data: invoiceId } = await supabase.rpc("create_invoice_from_job", { p_job_id: jobId });
    if (invoiceId) {
      await audit("invoice.create", "invoice", invoiceId as string, staff.id, { job: jobId });
      redirect(`/invoices/${invoiceId}`);
    }
  }
  redirect(`/jobs/${jobId}`);
}

/** Moves a job along the workflow. The database enforces which moves are allowed. */
export async function moveJobAction(id: string, to: string, reason?: string): Promise<ActionResult> {
  const staff = await getStaff();
  if (!staff) return { error: SIGN_IN };
  if (!UUID.test(id) || !isJobStatus(to)) return { error: "That move isn't possible." };
  const update: Record<string, unknown> = { status: to };
  if (to === "cancelled") {
    const r = reason?.trim();
    if (!r) return { fieldErrors: { reason: "Say why the job is cancelled." }, error: "Say why the job is cancelled." };
    update.cancelled_reason = r.slice(0, 500);
  }
  const supabase = await createClient();
  const { data, error } = await supabase.from("jobs").update(update).eq("id", id).select("id").maybeSingle();
  if (error) return { error: friendlyDbError(error) };
  if (!data) return { error: "Job not found." };
  await audit("job.status", "job", id, staff.id, { to });
  revalidatePath("/jobs");
  revalidatePath(`/jobs/${id}`);
  return { ok: true, savedAt: Date.now(), data: undefined };
}

export async function updateJobAction(_prev: ActionResult, fd: FormData): Promise<ActionResult> {
  const staff = await getStaff();
  if (!staff) return { error: SIGN_IN };
  const id = blank(fd.get("id"));
  if (!id || !UUID.test(id)) return { error: "Job not found." };
  const errors: Record<string, string> = {};
  const mileage = checkInt(blank(fd.get("mileage_in")), "mileage", 0, 2_000_000);
  if (mileage.error) errors.mileage_in = mileage.error;
  const keep = readKeepUntil(fd);
  if (keep.error) errors.keep_until = keep.error;
  if (Object.keys(errors).length) return { fieldErrors: errors, error: "Check the highlighted fields." };

  const supabase = await createClient();
  const { error } = await supabase
    .from("jobs")
    .update({
      fault_description: blank(fd.get("fault_description")),
      work_carried_out: blank(fd.get("work_carried_out")),
      mileage_in: mileage.value,
      keep_until: keep.value,
      is_mot: fd.get("is_mot") === "on",
      internal_notes: blank(fd.get("internal_notes")),
    })
    .eq("id", id);
  if (error) return { error: friendlyDbError(error) };
  await audit("job.update", "job", id, staff.id);
  revalidatePath(`/jobs/${id}`);
  return { ok: true, savedAt: Date.now() };
}

export async function addJobNoteAction(_prev: ActionResult, fd: FormData): Promise<ActionResult> {
  const staff = await getStaff();
  if (!staff) return { error: SIGN_IN };
  const id = blank(fd.get("job_id"));
  const note = blank(fd.get("note"));
  if (!id || !UUID.test(id)) return { error: "Job not found." };
  if (!note) return { fieldErrors: { note: "Type a note first." } };
  const supabase = await createClient();
  const { error } = await supabase.from("job_events").insert({ job_id: id, kind: "note", note: note.slice(0, 2000), created_by: staff.id });
  if (error) return { error: friendlyDbError(error) };
  revalidatePath(`/jobs/${id}`);
  return { ok: true, savedAt: Date.now() };
}

/** Starts a draft estimate for a job, or opens the draft that already exists. */
export async function createEstimateAction(jobId: string): Promise<ActionResult> {
  const staff = await getStaff();
  if (!staff) return { error: SIGN_IN };
  if (!UUID.test(jobId)) return { error: "Job not found." };
  const supabase = await createClient();
  const { data: draft } = await supabase
    .from("invoices")
    .select("id")
    .eq("job_id", jobId)
    .eq("kind", "estimate")
    .eq("status", "draft")
    .limit(1)
    .maybeSingle();
  if (draft) redirect(`/estimates/${draft.id}`);

  const { data: job } = await supabase
    .from("jobs")
    .select("id, customer_id, vehicle_id, mileage_in, customer:customers(name), vehicle:vehicles(reg)")
    .eq("id", jobId)
    .maybeSingle();
  if (!job) return { error: "Job not found." };
  const customer = job.customer as unknown as { name: string } | null;
  const vehicle = job.vehicle as unknown as { reg: string } | null;
  const { data, error } = await supabase
    .from("invoices")
    .insert({
      kind: "estimate",
      job_id: job.id,
      customer_id: job.customer_id,
      vehicle_id: job.vehicle_id,
      customer_name: customer?.name ?? "Customer",
      vehicle_reg: vehicle?.reg ?? "",
      mileage: job.mileage_in,
      created_by: staff.id,
    })
    .select("id")
    .single();
  if (error || !data) return { error: friendlyDbError(error) };
  await audit("estimate.create", "invoice", data.id, staff.id, { job: jobId });
  redirect(`/estimates/${data.id}`);
}


/** "Complete job": opens the job's invoice, pre-filled from its estimate. */
export async function completeJobAction(jobId: string): Promise<ActionResult> {
  const staff = await getStaff();
  if (!staff) return { error: SIGN_IN };
  if (!UUID.test(jobId)) return { error: "Job not found." };
  const supabase = await createClient();
  const { data: id, error } = await supabase.rpc("create_invoice_from_job", { p_job_id: jobId });
  if (error || !id) return { error: friendlyDbError(error) };
  await audit("invoice.create", "invoice", id as string, staff.id, { job: jobId });
  revalidatePath(`/jobs/${jobId}`);
  redirect(`/invoices/${id}`);
}

const DAY = /^\d{4}-\d{2}-\d{2}$/;

/** Records (or corrects) the MOT result for a job. The database checks the rules again. */
export async function recordMotAction(_prev: ActionResult, fd: FormData): Promise<ActionResult> {
  const staff = await getStaff();
  if (!staff) return { error: SIGN_IN };
  const jobId = blank(fd.get("job_id"));
  if (!jobId || !UUID.test(jobId)) return { error: "Job not found." };
  const errors: Record<string, string> = {};
  const result = String(fd.get("result") ?? "");
  if (!["pass", "pass_advisories", "fail"].includes(result)) errors.result = "Pick the result.";
  const testDate = blank(fd.get("test_date"));
  if (!testDate || !DAY.test(testDate)) errors.test_date = "Enter the test date.";
  const expiry = blank(fd.get("expiry_date"));
  if (result !== "fail") {
    if (!expiry || !DAY.test(expiry)) errors.expiry_date = "Enter the new MOT expiry date.";
    else if (testDate && expiry <= testDate) errors.expiry_date = "The expiry must be after the test date.";
  }
  const failure = blank(fd.get("failure_reasons"));
  if (result === "fail" && !failure) errors.failure_reasons = "Enter what it failed on.";
  const mileage = checkInt(blank(fd.get("mileage")), "mileage", 0, 2_000_000);
  if (mileage.error) errors.mileage = mileage.error;
  const cert = blank(fd.get("certificate_number"));
  if (cert && cert.length > 40) errors.certificate_number = "That's too long for a certificate number.";
  if (Object.keys(errors).length) return { fieldErrors: errors, error: "Check the highlighted fields." };

  const supabase = await createClient();
  const { error } = await supabase.rpc("record_mot_result", {
    p_job_id: jobId,
    p: {
      result,
      test_date: testDate,
      expiry_date: result === "fail" ? null : expiry,
      mileage: mileage.value,
      certificate_number: cert,
      advisories: result === "pass_advisories" ? blank(fd.get("advisories")) : null,
      failure_reasons: result === "fail" ? failure : null,
      tester: blank(fd.get("tester")),
    },
  });
  if (error) return { error: friendlyDbError(error) };
  await audit("job.mot", "job", jobId, staff.id, { result });
  revalidatePath(`/jobs/${jobId}`);
  return { ok: true, savedAt: Date.now(), data: undefined };
}
