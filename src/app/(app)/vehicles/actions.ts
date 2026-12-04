"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { getStaff } from "@/lib/auth/session";
import { audit } from "@/lib/audit";
import { lookupVehicle } from "@/lib/vehicle-lookup";
import type { VehicleLookup } from "@/lib/vehicle-lookup-types";
import { normaliseReg, validateReg } from "@/lib/reg";
import { blank, checkInt, friendlyDbError, type ActionResult } from "@/lib/validate";

const SIGN_IN = "Your session has ended. Sign in again.";

/** Looks a reg up with DVLA / DVSA. Never throws: on any problem staff type the details in. */
export async function lookupVehicleAction(reg: string): Promise<VehicleLookup | { error: string }> {
  const staff = await getStaff();
  if (!staff) return { error: SIGN_IN };
  const v = validateReg(reg, true);
  if (!v.ok) return { error: v.message };
  const result = await lookupVehicle(v.reg);
  await audit("vehicle.lookup", "vehicle", null, staff.id, { reg: v.reg, dvla: result.sources.dvla, mot: result.sources.mot });
  return result;
}

/** Existing vehicle (and owner) for a reg, if we've seen it before. */
export async function findVehicleByRegAction(reg: string) {
  const staff = await getStaff();
  if (!staff) return null;
  const r = normaliseReg(reg);
  if (!r) return null;
  const supabase = await createClient();
  const { data } = await supabase
    .from("vehicles")
    .select("id, reg, reg_override, make, model, colour, year, vin, last_mileage, mot_expiry_date, mot_status, tax_due_date, tax_status, customer:customers(id, name, phone, email, postcode)")
    .eq("reg", r)
    .maybeSingle();
  return data;
}

/** Refreshes a saved vehicle's MOT/tax/details from the lookups. */
export async function refreshVehicleAction(id: string): Promise<ActionResult> {
  const staff = await getStaff();
  if (!staff) return { error: SIGN_IN };
  const supabase = await createClient();
  const { data: v } = await supabase.from("vehicles").select("id, reg, make, model, colour, year, last_mileage").eq("id", id).maybeSingle();
  if (!v) return { error: "Vehicle not found." };
  const r = await lookupVehicle(v.reg);
  if (r.sources.dvla !== "ok" && r.sources.mot !== "ok") return { error: r.message ?? "Couldn't fetch the vehicle details." };
  const { error } = await supabase
    .from("vehicles")
    .update({
      make: r.make ?? v.make,
      model: r.model ?? v.model,
      colour: r.colour ?? v.colour,
      year: r.year ?? v.year,
      fuel_type: r.fuelType,
      engine_cc: r.engineCc,
      first_registered: r.firstRegistered,
      tax_status: r.taxStatus,
      tax_due_date: r.taxDueDate,
      mot_status: r.motStatus,
      mot_expiry_date: r.motExpiryDate,
      mot_tests: r.motTests,
      looked_up_at: new Date().toISOString(),
      last_mileage: Math.max(v.last_mileage ?? 0, r.lastMileage ?? 0) || null,
    })
    .eq("id", id);
  if (error) return { error: friendlyDbError(error) };
  await audit("vehicle.lookup", "vehicle", id, staff.id, { reg: v.reg, refreshed: true });
  revalidatePath(`/vehicles/${id}`);
  return { ok: true, savedAt: Date.now() };
}

export async function updateVehicleAction(_prev: ActionResult, fd: FormData): Promise<ActionResult> {
  const staff = await getStaff();
  if (!staff) return { error: SIGN_IN };
  const id = blank(fd.get("id"));
  if (!id) return { error: "Vehicle not found." };
  const errors: Record<string, string> = {};
  const year = checkInt(blank(fd.get("year")), "year", 1900, new Date().getFullYear() + 1);
  if (year.error) errors.year = year.error;
  const mileage = checkInt(blank(fd.get("last_mileage")), "mileage", 0, 2_000_000);
  if (mileage.error) errors.last_mileage = mileage.error;
  const vin = blank(fd.get("vin"))?.toUpperCase().replace(/\s/g, "") ?? null;
  if (vin && !/^[A-HJ-NPR-Z0-9]{11,17}$/.test(vin)) errors.vin = "VINs are 17 letters and numbers (no I, O or Q).";
  if (Object.keys(errors).length) return { fieldErrors: errors, error: "Check the highlighted fields." };

  const customerId = blank(fd.get("customer_id"));
  const supabase = await createClient();
  const { error } = await supabase
    .from("vehicles")
    .update({
      make: blank(fd.get("make")),
      model: blank(fd.get("model")),
      colour: blank(fd.get("colour")),
      year: year.value,
      vin,
      last_mileage: mileage.value,
      notes: blank(fd.get("notes")),
      ...(customerId ? { customer_id: customerId } : {}),
    })
    .eq("id", id);
  if (error) return { error: friendlyDbError(error) };
  await audit("vehicle.update", "vehicle", id, staff.id, customerId ? { owner: customerId } : {});
  revalidatePath(`/vehicles/${id}`);
  return { ok: true, savedAt: Date.now() };
}
