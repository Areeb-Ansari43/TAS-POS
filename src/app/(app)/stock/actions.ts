"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { getStaff } from "@/lib/auth/session";
import { audit } from "@/lib/audit";
import { parsePounds } from "@/lib/money";
import { blank, friendlyDbError, type ActionResult } from "@/lib/validate";

const SIGN_IN = "Your session has ended. Sign in again.";
const QTY = /^-?\d{1,6}(\.\d{1,2})?$/;

function readPart(fd: FormData, isNew: boolean) {
  const errors: Record<string, string> = {};
  const name = blank(fd.get("name"));
  if (!name) errors.name = "Give the part a name.";
  else if (name.length > 120) errors.name = "Keep the name under 120 characters.";
  const partNumber = blank(fd.get("part_number"));
  if (partNumber && partNumber.length > 60) errors.part_number = "Keep the part number under 60 characters.";
  const sell = parsePounds(String(fd.get("sell") ?? "").trim() || "0");
  if (sell === null || sell > 10_000_000) errors.sell = "Enter the price you charge, e.g. 42.00.";
  const costRaw = String(fd.get("cost") ?? "").trim();
  const cost = costRaw ? parsePounds(costRaw) : null;
  if (costRaw && (cost === null || cost > 10_000_000)) errors.cost = "Enter what you pay, e.g. 18.50.";
  const vatRaw = String(fd.get("vat") ?? "");
  const vat = vatRaw === "" ? null : Number(vatRaw);
  if (vat !== null && ![0, 500, 2000].includes(vat)) errors.vat = "Pick a VAT rate.";
  const low = String(fd.get("low_stock_at") ?? "").trim() || "0";
  if (!QTY.test(low) || Number(low) < 0) errors.low_stock_at = "Enter a number, e.g. 2.";
  const open = String(fd.get("opening_qty") ?? "").trim() || "0";
  if (isNew && (!QTY.test(open) || Number(open) < 0)) errors.opening_qty = "Enter how many you have now, e.g. 4.";
  return {
    errors,
    payload: {
      name,
      part_number: partNumber,
      supplier: blank(fd.get("supplier"))?.slice(0, 120) ?? null,
      location: blank(fd.get("location"))?.slice(0, 60) ?? null,
      sell_pence: sell,
      cost_pence: cost,
      vat_rate_bp: vat,
      low_stock_at: low,
      ...(isNew ? { opening_qty: open } : { active: fd.get("active") !== "off" }),
    },
  };
}

export async function savePartAction(_prev: ActionResult, fd: FormData): Promise<ActionResult> {
  const staff = await getStaff();
  if (!staff) return { error: SIGN_IN };
  const id = blank(fd.get("id"));
  const { errors, payload } = readPart(fd, !id);
  if (Object.keys(errors).length) return { fieldErrors: errors, error: "Check the highlighted fields." };
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("save_part", { p: { ...payload, id } });
  if (error || !data) {
    const msg = friendlyDbError(error);
    return error?.message?.includes("part number") ? { fieldErrors: { part_number: msg }, error: msg } : { error: msg };
  }
  await audit("stock.part", "part", data as string, staff.id, { name: payload.name, new: !id });
  revalidatePath("/stock");
  if (!id) redirect(`/stock/${data}?created=1`);
  revalidatePath(`/stock/${id}`);
  return { ok: true, savedAt: Date.now() };
}

export async function adjustStockAction(_prev: ActionResult, fd: FormData): Promise<ActionResult> {
  const staff = await getStaff();
  if (!staff) return { error: SIGN_IN };
  const id = blank(fd.get("part_id"));
  const reason = String(fd.get("reason") ?? "");
  if (!id || !["received", "adjustment", "count"].includes(reason)) return { error: "Pick what happened." };
  let qty = String(fd.get("qty") ?? "").trim();
  const note = blank(fd.get("note"))?.slice(0, 300) ?? null;
  if (!QTY.test(qty)) return { fieldErrors: { qty: "Enter a number, e.g. 4." }, error: "Check the quantity." };
  if (reason === "adjustment" && fd.get("direction") === "remove") qty = String(-Math.abs(Number(qty)));
  if (reason === "received" && Number(qty) <= 0) return { fieldErrors: { qty: "Enter how many came in." }, error: "Check the quantity." };
  if (reason === "adjustment" && Number(qty) === 0) return { fieldErrors: { qty: "Enter how many to add or take off." }, error: "Check the quantity." };
  if (reason === "adjustment" && !note) return { fieldErrors: { note: "Say why, e.g. damaged or used in the workshop." }, error: "Say why the stock changed." };
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("adjust_stock", { p_part_id: id, p_reason: reason, p_qty: Number(qty), p_note: note });
  if (error) return { error: friendlyDbError(error) };
  await audit("stock.adjust", "part", id, staff.id, { reason, qty: Number(qty), now: data });
  revalidatePath(`/stock/${id}`);
  revalidatePath("/stock");
  return { ok: true, savedAt: Date.now() };
}
