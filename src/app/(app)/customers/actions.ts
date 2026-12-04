"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { getStaff } from "@/lib/auth/session";
import { audit } from "@/lib/audit";
import { blank, checkEmail, checkPhone, checkPostcode, friendlyDbError, type ActionResult } from "@/lib/validate";
import { phoneDigits, type Customer } from "@/lib/records";

const SIGN_IN = "Your session has ended. Sign in again.";

function readCustomer(fd: FormData) {
  const errors: Record<string, string> = {};
  const name = blank(fd.get("name"));
  if (!name) errors.name = "Enter the customer's name.";
  else if (name.length > 160) errors.name = "Keep the name under 160 characters.";
  const phone = checkPhone(blank(fd.get("phone")));
  if (phone.error) errors.phone = phone.error;
  const email = checkEmail(blank(fd.get("email")));
  if (email.error) errors.email = email.error;
  const postcode = checkPostcode(blank(fd.get("postcode")));
  if (postcode.error) errors.postcode = postcode.error;
  return {
    errors,
    values: {
      name: name ?? "",
      phone: phone.value,
      email: email.value,
      address: blank(fd.get("address")),
      postcode: postcode.value,
      notes: blank(fd.get("notes")),
    },
  };
}

export async function createCustomerAction(_prev: ActionResult, fd: FormData): Promise<ActionResult> {
  const staff = await getStaff();
  if (!staff) return { error: SIGN_IN };
  const { errors, values } = readCustomer(fd);
  if (Object.keys(errors).length) return { fieldErrors: errors, error: "Check the highlighted fields." };
  const supabase = await createClient();
  const { data, error } = await supabase.from("customers").insert(values).select("id").single();
  if (error || !data) return { error: friendlyDbError(error) };
  await audit("customer.create", "customer", data.id, staff.id, { name: values.name });
  revalidatePath("/customers");
  redirect(`/customers/${data.id}?created=1`);
}

export async function updateCustomerAction(_prev: ActionResult, fd: FormData): Promise<ActionResult> {
  const staff = await getStaff();
  if (!staff) return { error: SIGN_IN };
  const id = blank(fd.get("id"));
  if (!id) return { error: "Customer not found." };
  const { errors, values } = readCustomer(fd);
  if (Object.keys(errors).length) return { fieldErrors: errors, error: "Check the highlighted fields." };
  const supabase = await createClient();
  const { error } = await supabase.from("customers").update(values).eq("id", id);
  if (error) return { error: friendlyDbError(error) };
  await audit("customer.update", "customer", id, staff.id, {});
  revalidatePath(`/customers/${id}`);
  revalidatePath("/customers");
  return { ok: true, savedAt: Date.now() };
}

/** Quick search for the customer picker: name, phone digits or email. */
export async function searchCustomersAction(q: string): Promise<Pick<Customer, "id" | "name" | "phone" | "email" | "postcode">[]> {
  const staff = await getStaff();
  if (!staff) return [];
  const term = q.trim().slice(0, 80);
  if (term.length < 2) return [];
  const supabase = await createClient();
  const like = `%${term.replace(/[%_,()]/g, " ")}%`;
  const digits = phoneDigits(term);
  const filters = [`name.ilike.${like}`, `email.ilike.${like}`];
  if (digits.length >= 4) {
    // Stored phones have spaces; match the last digits with wildcards between them.
    filters.push(`phone.ilike.%${digits.slice(-6).split("").join("%")}%`);
  }
  const { data } = await supabase
    .from("customers")
    .select("id, name, phone, email, postcode")
    .or(filters.join(","))
    .order("name")
    .limit(8);
  return data ?? [];
}
