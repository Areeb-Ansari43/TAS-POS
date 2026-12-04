"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { getStaff } from "@/lib/auth/session";
import { audit } from "@/lib/audit";
import { friendlyDbError, type ActionResult } from "@/lib/validate";
import type { LineType } from "@/lib/vat";

const SIGN_IN = "Your session has ended. Sign in again.";
const UUID = /^[0-9a-f-]{36}$/i;
const TYPES: LineType[] = ["labour", "part", "sundry", "mot", "other"];

export type LinePayload = {
  type: LineType;
  description: string;
  part_number: string | null;
  quantity: string; // up to 2dp, e.g. "1.5"
  unit_price_pence: number;
  vat_rate_bp: number;
};

/** Checks lines again on the server: the browser is never trusted with money. */
function checkLines(lines: unknown): { lines?: LinePayload[]; error?: string; rowErrors?: Record<string, string> } {
  if (!Array.isArray(lines)) return { error: "Nothing to save." };
  if (lines.length > 200) return { error: "That's too many lines for one estimate." };
  const out: LinePayload[] = [];
  const rowErrors: Record<string, string> = {};
  lines.forEach((raw, i) => {
    const l = raw as Partial<LinePayload>;
    const description = String(l.description ?? "").trim();
    const qty = String(l.quantity ?? "").trim();
    const price = Number(l.unit_price_pence);
    const vat = Number(l.vat_rate_bp);
    if (!TYPES.includes(l.type as LineType)) rowErrors[i] = "Pick a line type.";
    else if (!description) rowErrors[i] = "Add a description.";
    else if (description.length > 300) rowErrors[i] = "Keep the description under 300 characters.";
    else if (!/^\d{1,5}(\.\d{1,2})?$/.test(qty) || Number(qty) <= 0) rowErrors[i] = "Quantity must be more than 0, up to 2 decimal places.";
    else if (!Number.isInteger(price) || price < 0 || price > 100_000_00) rowErrors[i] = "Check the price.";
    else if (!Number.isInteger(vat) || vat < 0 || vat > 10000) rowErrors[i] = "Check the VAT rate.";
    out.push({
      type: l.type as LineType,
      description,
      part_number: String(l.part_number ?? "").trim().slice(0, 60) || null,
      quantity: qty,
      unit_price_pence: price,
      vat_rate_bp: vat,
    });
  });
  if (Object.keys(rowErrors).length) return { rowErrors, error: "Check the highlighted lines." };
  return { lines: out };
}

export async function saveEstimateAction(id: string, lines: unknown, notes: string): Promise<ActionResult<{ rowErrors?: Record<string, string> }>> {
  const staff = await getStaff();
  if (!staff) return { error: SIGN_IN };
  if (!UUID.test(id)) return { error: "Estimate not found." };
  const checked = checkLines(lines);
  if (!checked.lines) return { error: checked.error, data: { rowErrors: checked.rowErrors } };
  const supabase = await createClient();
  const { error } = await supabase.rpc("save_document_lines", { p_invoice_id: id, p_lines: checked.lines, p_notes: notes.slice(0, 2000) });
  if (error) return { error: friendlyDbError(error) };
  revalidatePath(`/estimates/${id}`);
  return { ok: true, savedAt: Date.now() };
}

export async function issueEstimateAction(id: string, lines: unknown, notes: string): Promise<ActionResult<{ rowErrors?: Record<string, string> }>> {
  const saved = await saveEstimateAction(id, lines, notes);
  if (!saved?.ok) return saved;
  const staff = await getStaff();
  if (!staff) return { error: SIGN_IN };
  const supabase = await createClient();
  const { data: number, error } = await supabase.rpc("issue_estimate", { p_invoice_id: id });
  if (error) return { error: friendlyDbError(error) };
  await audit("estimate.issue", "invoice", id, staff.id, { number });
  revalidatePath(`/estimates/${id}`);
  return { ok: true, savedAt: Date.now() };
}

const PNG_DATA_URL = /^data:image\/png;base64,([A-Za-z0-9+/=]+)$/;

/** Stores the customer's signature privately, then records the approval. */
export async function approveEstimateAction(id: string, name: string, signature: string): Promise<ActionResult> {
  const staff = await getStaff();
  if (!staff) return { error: SIGN_IN };
  if (!UUID.test(id)) return { error: "Estimate not found." };
  const who = name.trim().slice(0, 120);
  if (!who) return { fieldErrors: { name: "Enter the name of the person approving." } };
  const m = PNG_DATA_URL.exec(signature);
  if (!m) return { fieldErrors: { signature: "Ask the customer to sign in the box." } };
  const bytes = Buffer.from(m[1], "base64");
  const isPng = bytes.length > 8 && bytes.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
  if (!isPng || bytes.length > 500_000) return { fieldErrors: { signature: "That signature couldn't be saved. Clear it and try again." } };

  const supabase = await createClient();
  const path = `${id}/${Date.now()}.png`;
  const { error: upErr } = await supabase.storage.from("signatures").upload(path, bytes, { contentType: "image/png", upsert: false });
  if (upErr) return { error: "Couldn't save the signature. Check the connection and try again." };
  const { error } = await supabase.rpc("approve_estimate", { p_invoice_id: id, p_name: who, p_signature_path: path });
  if (error) return { error: friendlyDbError(error) };
  await audit("estimate.approve", "invoice", id, staff.id, { name: who });
  revalidatePath(`/estimates/${id}`);
  revalidatePath("/jobs");
  return { ok: true, savedAt: Date.now() };
}

export async function declineEstimateAction(id: string, reason: string): Promise<ActionResult> {
  const staff = await getStaff();
  if (!staff) return { error: SIGN_IN };
  if (!UUID.test(id)) return { error: "Estimate not found." };
  const supabase = await createClient();
  const { error } = await supabase.rpc("decline_estimate", { p_invoice_id: id, p_reason: reason.trim().slice(0, 500) });
  if (error) return { error: friendlyDbError(error) };
  await audit("estimate.decline", "invoice", id, staff.id);
  revalidatePath(`/estimates/${id}`);
  return { ok: true, savedAt: Date.now() };
}
