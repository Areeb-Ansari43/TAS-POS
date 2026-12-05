"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { getStaff } from "@/lib/auth/session";
import { audit } from "@/lib/audit";
import { env } from "@/lib/env";
import type { ActionResult } from "@/lib/validate";
import { deleteReader, getReaderStatus, pairReader, SumUpError, SumUpNotConfigured, type ReaderStatus } from "@/lib/sumup/client";
import { readerStatusLabel } from "@/lib/sumup/card-payments";

function message(e: unknown) {
  if (e instanceof SumUpError) {
    if (e.status === 404) return "SumUp didn't recognise that code. Codes expire after 5 minutes: press Connect on the Solo again for a new one.";
    if (e.status === 409) return "That reader isn't waiting to pair. On the Solo go to Connections → API → Connect for a fresh code.";
    return e.message;
  }
  if (e instanceof SumUpNotConfigured) return e.message;
  return "Couldn't reach SumUp. Try again.";
}

async function merchantCode() {
  const supabase = await createClient();
  const { data } = await supabase.from("business_settings").select("sumup_merchant_code, sumup_reader_id").single();
  return data;
}

/** Admin: pair a Solo with the code it shows under Connections → API → Connect. */
export async function pairReaderAction(code: string, name: string): Promise<ActionResult> {
  const staff = await getStaff();
  if (!staff || staff.role !== "admin") return { error: "Only an admin can pair the card reader." };
  if (!env.sumup.apiKey) return { error: new SumUpNotConfigured().message };
  const pairing = String(code ?? "").trim().toUpperCase().replace(/\s+/g, "");
  if (!/^[A-Z0-9]{8,9}$/.test(pairing)) return { fieldErrors: { pairing_code: "The pairing code is 8 or 9 letters and numbers, shown on the Solo." } };
  const label = String(name ?? "").trim().slice(0, 60) || "Workshop Solo";
  const s = await merchantCode();
  if (!s?.sumup_merchant_code) return { fieldErrors: { pairing_code: "Save your SumUp merchant code above first." } };

  try {
    const reader = await pairReader(s.sumup_merchant_code, pairing, label);
    const supabase = await createClient();
    const { error } = await supabase
      .from("business_settings")
      .update({ sumup_reader_id: reader.id, sumup_reader_name: reader.name, sumup_reader_status: "paired" })
      .eq("id", true);
    if (error) return { error: "Paired with SumUp but couldn't save it here. Try again." };
    await audit("reader.pair", "reader", reader.id, staff.id, { name: reader.name, model: reader.device?.model });
    revalidatePath("/settings");
    return { ok: true, savedAt: Date.now() };
  } catch (e) {
    return { fieldErrors: { pairing_code: message(e) } };
  }
}

/** Admin: remove the reader from SumUp and from the till. */
export async function unpairReaderAction(): Promise<ActionResult> {
  const staff = await getStaff();
  if (!staff || staff.role !== "admin") return { error: "Only an admin can unpair the card reader." };
  const s = await merchantCode();
  if (s?.sumup_merchant_code && s.sumup_reader_id) {
    try {
      await deleteReader(s.sumup_merchant_code, s.sumup_reader_id);
    } catch (e) {
      if (!(e instanceof SumUpError && e.status === 404)) return { error: message(e) };
    }
  }
  const supabase = await createClient();
  await supabase.from("business_settings").update({ sumup_reader_id: null, sumup_reader_name: null, sumup_reader_status: "unpaired" }).eq("id", true);
  await audit("reader.unpair", "reader", s?.sumup_reader_id ?? null, staff.id);
  revalidatePath("/settings");
  return { ok: true, savedAt: Date.now() };
}

/** Any staff: live reader status (online, battery, what it's showing). */
export async function readerStatusAction(): Promise<ActionResult<ReaderStatus & { label: string }>> {
  const staff = await getStaff();
  if (!staff) return { error: "Your session has ended. Sign in again." };
  const s = await merchantCode();
  if (!s?.sumup_merchant_code || !s.sumup_reader_id) return { error: "No card reader is paired." };
  try {
    const st = await getReaderStatus(s.sumup_merchant_code, s.sumup_reader_id);
    const label = readerStatusLabel(st);
    // Staff can't write settings, so the shared status is kept by the server.
    await createAdminClient().from("business_settings").update({ sumup_reader_status: label }).eq("id", true);
    return { ok: true, data: { ...st, label } };
  } catch (e) {
    return { error: message(e) };
  }
}
