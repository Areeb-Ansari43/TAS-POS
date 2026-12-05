"use server";

import { revalidatePath } from "next/cache";
import { getStaff } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { audit } from "@/lib/audit";
import { londonDate } from "@/lib/records";
import { isDay, loadDayReport } from "@/lib/reports";
import { friendlyDbError, type ActionResult } from "@/lib/validate";

/** Saves the counted cash for a day. The expected figure is worked out here, not trusted from the browser. */
export async function saveCashCountAction(day: string, countedPence: number, floatPence: number, note: string): Promise<ActionResult<{ expected: number }>> {
  const staff = await getStaff();
  if (!staff) return { error: "Your session has ended. Sign in again." };
  if (!isDay(day) || day > londonDate()) return { error: "Pick a day that has happened." };
  const errors: Record<string, string> = {};
  if (!Number.isInteger(countedPence) || countedPence < 0 || countedPence > 100_000_000) errors.counted = "Enter the cash you counted.";
  if (!Number.isInteger(floatPence) || floatPence < 0 || floatPence > 10_000_000) errors.float = "Enter the float (or 0).";
  if (note.length > 500) errors.note = "Keep the note under 500 characters.";
  if (Object.keys(errors).length) return { fieldErrors: errors, error: "Check the highlighted fields." };

  const supabase = await createClient();
  const report = await loadDayReport(supabase, day);
  const expected = floatPence + report.byMethod.cash.net;
  const { data, error } = await supabase
    .from("cash_counts")
    .insert({ business_day: day, counted_pence: countedPence, float_pence: floatPence, expected_pence: expected, note: note.trim() || null })
    .select("id")
    .single();
  if (error || !data) return { error: friendlyDbError(error) };
  await audit("cash.count", "cash_count", data.id, staff.id, { day, counted: countedPence, expected, difference: countedPence - expected });
  revalidatePath("/reports");
  return { ok: true, savedAt: Date.now(), data: { expected } };
}
