import "server-only";
import { createClient } from "@/lib/supabase/server";
import type { DocumentLine, Estimate } from "@/lib/records";

/** An estimate with its lines, job and a short-lived link to the customer's signature. */
export async function loadEstimate(id: string) {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
  const supabase = await createClient();
  const [{ data: est }, { data: lines }] = await Promise.all([
    supabase.from("invoices").select("*, job:jobs(id, job_number, status, fault_description), vehicle:vehicles(id, reg, make, model)").eq("id", id).eq("kind", "estimate").maybeSingle(),
    supabase.from("invoice_lines").select("*").eq("invoice_id", id).order("position"),
  ]);
  if (!est) return null;
  let signatureUrl: string | null = null;
  if (est.approval_signature_path) {
    const { data } = await supabase.storage.from("signatures").createSignedUrl(est.approval_signature_path, 60 * 10);
    signatureUrl = data?.signedUrl ?? null;
  }
  return {
    estimate: est as Estimate & {
      job: { id: string; job_number: string; status: string; fault_description: string | null } | null;
      vehicle: { id: string; reg: string; make: string | null; model: string | null } | null;
    },
    lines: (lines ?? []) as DocumentLine[],
    signatureUrl,
  };
}
