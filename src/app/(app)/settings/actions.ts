"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { getStaff } from "@/lib/auth/session";
import { audit } from "@/lib/audit";
import { parsePercentToBp, parsePounds } from "@/lib/money";

export type ActionState = {
  ok?: boolean;
  error?: string;
  fieldErrors?: Record<string, string>;
  savedAt?: number;
} | null;

const NOT_ADMIN = "Only an admin can change settings.";

async function adminOrNull() {
  const staff = await getStaff();
  return staff?.role === "admin" ? staff : null;
}

const blank = (v: FormDataEntryValue | null) => {
  const s = typeof v === "string" ? v.trim() : "";
  return s === "" ? null : s;
};

const UK_POSTCODE = /^[A-Z]{1,2}\d[A-Z\d]?\s?\d[A-Z]{2}$/;
const VAT_NUMBER = /^GB(\d{9}|\d{12}|GD\d{3}|HA\d{3})$/;
const PREFIX = /^[A-Za-z0-9\-_/]{0,12}$/;

function formatPostcode(p: string) {
  const c = p.toUpperCase().replace(/\s+/g, "");
  return `${c.slice(0, -3)} ${c.slice(-3)}`;
}

// ---------------------------------------------------------------------------
// Business settings
// ---------------------------------------------------------------------------
export async function saveSettingsAction(_prev: ActionState, fd: FormData): Promise<ActionState> {
  const staff = await adminOrNull();
  if (!staff) return { error: NOT_ADMIN };

  const errors: Record<string, string> = {};
  const get = (k: string) => blank(fd.get(k));

  const business_name = get("business_name");
  if (!business_name) errors.business_name = "Enter the business name.";
  else if (business_name.length > 120) errors.business_name = "Keep it under 120 characters.";

  const email = get("email");
  if (email && !z.string().email().safeParse(email).success) errors.email = "That email address doesn't look right.";

  let website = get("website");
  if (website) {
    if (!/^https?:\/\//i.test(website)) website = `https://${website}`;
    if (!z.string().url().safeParse(website).success) errors.website = "That web address doesn't look right.";
  }

  let postcode = get("postcode");
  if (postcode) {
    if (!UK_POSTCODE.test(postcode.toUpperCase())) errors.postcode = "Enter a UK postcode, e.g. B12 0AA.";
    else postcode = formatPostcode(postcode);
  }

  let company_number = get("company_number");
  if (company_number) {
    company_number = company_number.toUpperCase().replace(/\s/g, "");
    if (!/^[A-Z0-9]{8}$/.test(company_number)) errors.company_number = "Company numbers are 8 characters, e.g. 12345678.";
  }

  const vat_registered = fd.get("vat_registered") === "on";
  let vat_number = get("vat_number");
  if (vat_number) vat_number = vat_number.toUpperCase().replace(/\s/g, "");
  if (vat_registered) {
    if (!vat_number) errors.vat_number = "Enter your VAT number, or switch VAT off.";
    else if (!VAT_NUMBER.test(vat_number)) errors.vat_number = "UK VAT numbers look like GB123456789.";
  }
  const vatRate = parsePercentToBp(get("default_vat_rate") ?? "20");
  if (vatRate === null) errors.default_vat_rate = "Enter a VAT rate between 0 and 100, e.g. 20.";

  const labour = parsePounds(get("labour_rate") ?? "0");
  if (labour === null) errors.labour_rate = "Enter the hourly rate in pounds, e.g. 65.00.";

  const invoice_prefix = get("invoice_prefix") ?? "";
  const estimate_prefix = get("estimate_prefix") ?? "";
  const job_prefix = get("job_prefix") ?? "";
  for (const [k, v] of Object.entries({ invoice_prefix, estimate_prefix, job_prefix })) {
    if (!PREFIX.test(v)) errors[k] = "Up to 12 letters, numbers, - _ or /.";
  }

  const nextNumberRaw = get("invoice_next_number");
  const invoiceNext = nextNumberRaw ? Number(nextNumberRaw) : null;
  if (nextNumberRaw && (!Number.isInteger(invoiceNext) || invoiceNext! < 1 || invoiceNext! > 99_999_999)) {
    errors.invoice_next_number = "Enter a whole number, 1 or more.";
  }

  const payment_terms = get("payment_terms") ?? "Due on collection";
  const dueDays = Number(get("default_due_days") ?? "0");
  if (!Number.isInteger(dueDays) || dueDays < 0 || dueDays > 365) errors.default_due_days = "Between 0 and 365 days.";

  // Bank details: all or nothing.
  const bank_account_name = get("bank_account_name");
  let bank_sort_code = get("bank_sort_code");
  let bank_account_number = get("bank_account_number");
  if (bank_sort_code) {
    const d = bank_sort_code.replace(/\D/g, "");
    if (d.length !== 6) errors.bank_sort_code = "Sort codes have 6 digits, e.g. 12-34-56.";
    else bank_sort_code = `${d.slice(0, 2)}-${d.slice(2, 4)}-${d.slice(4)}`;
  }
  if (bank_account_number) {
    bank_account_number = bank_account_number.replace(/\s/g, "");
    if (!/^\d{8}$/.test(bank_account_number)) errors.bank_account_number = "Account numbers have 8 digits.";
  }
  const anyBank = bank_account_name || bank_sort_code || bank_account_number;
  if (anyBank) {
    const msg = "Fill in all three bank fields, or leave them all empty.";
    if (!bank_account_name) errors.bank_account_name = msg;
    if (!bank_sort_code) errors.bank_sort_code ??= msg;
    if (!bank_account_number) errors.bank_account_number ??= msg;
  }

  const brand_colour = (get("brand_colour") ?? "#F56404").toUpperCase();
  if (!/^#[0-9A-F]{6}$/.test(brand_colour)) errors.brand_colour = "Use a hex colour like #F56404.";

  let sumup_merchant_code = get("sumup_merchant_code");
  if (sumup_merchant_code) {
    sumup_merchant_code = sumup_merchant_code.toUpperCase();
    if (!/^[A-Z0-9]{4,20}$/.test(sumup_merchant_code)) errors.sumup_merchant_code = "Merchant codes are letters and numbers, e.g. MH4H92C7.";
  }
  const sumup_sandbox_mode = fd.get("sumup_sandbox_mode") === "on";

  if (Object.keys(errors).length) {
    return { error: "Some details need fixing. Check the highlighted fields.", fieldErrors: errors };
  }

  // Changing the next invoice number is only allowed before any invoice is issued,
  // so numbering stays gap-free and never repeats.
  const admin = createAdminClient();
  if (invoiceNext !== null) {
    const { data: counter } = await admin.from("document_counters").select("next_value").eq("kind", "invoice").single();
    if (counter && Number(counter.next_value) !== invoiceNext) {
      const { count } = await admin
        .from("invoices")
        .select("id", { count: "exact", head: true })
        .not("invoice_number", "is", null)
        .eq("kind", "invoice");
      if ((count ?? 0) > 0) {
        return {
          error: "Invoices have already been issued, so the numbering can't be changed.",
          fieldErrors: { invoice_next_number: "Locked once the first invoice is issued." },
        };
      }
      const { error: cErr } = await admin
        .from("document_counters")
        .update({ next_value: invoiceNext, updated_at: new Date().toISOString() })
        .eq("kind", "invoice");
      if (cErr) return { error: "Couldn't update the invoice numbering. Try again." };
      await audit("settings.update", "document_counters", "invoice", staff.id, {
        next_value: { from: counter.next_value, to: invoiceNext },
      });
    }
  }

  // Written as the admin (RLS + audit trigger record who changed what).
  const supabase = await createClient();
  const { data: updated, error } = await supabase
    .from("business_settings")
    .update({
      business_name,
      trading_name: get("trading_name"),
      address_line1: get("address_line1"),
      address_line2: get("address_line2"),
      town: get("town"),
      county: get("county"),
      postcode,
      phone: get("phone"),
      email,
      website,
      company_number,
      vat_registered,
      vat_number,
      default_vat_rate_bp: vatRate,
      labour_rate_pence: labour,
      invoice_prefix,
      estimate_prefix,
      job_prefix,
      payment_terms,
      default_due_days: dueDays,
      bank_account_name: anyBank ? bank_account_name : null,
      bank_sort_code: anyBank ? bank_sort_code : null,
      bank_account_number: anyBank ? bank_account_number : null,
      invoice_footer: get("invoice_footer"),
      terms_and_conditions: get("terms_and_conditions"),
      brand_colour,
      sumup_merchant_code,
      sumup_sandbox_mode,
      updated_by: staff.id,
    })
    .eq("id", true)
    .select("id");

  if (error || !updated?.length) {
    console.error("[settings] save failed", error?.message);
    return { error: "Couldn't save the settings. Check your connection and try again." };
  }

  revalidatePath("/", "layout");
  return { ok: true, savedAt: Date.now() };
}

// ---------------------------------------------------------------------------
// Logo
// ---------------------------------------------------------------------------
const LOGO_TYPES: Record<string, string> = {
  "image/png": "png",
  "image/jpeg": "jpg",
  "image/webp": "webp",
};

export async function uploadLogoAction(fd: FormData): Promise<ActionState> {
  const staff = await adminOrNull();
  if (!staff) return { error: NOT_ADMIN };

  const file = fd.get("logo");
  if (!(file instanceof File) || file.size === 0) return { error: "Choose an image to upload." };
  const ext = LOGO_TYPES[file.type];
  if (!ext) return { error: "Use a PNG, JPG or WebP image." };
  if (file.size > 2 * 1024 * 1024) return { error: "That image is over 2 MB. Use a smaller one." };

  // Uploaded as the admin: the storage policy itself checks is_admin().
  const supabase = await createClient();
  const path = `logo-${Date.now()}.${ext}`;
  const { error: upErr } = await supabase.storage
    .from("branding")
    .upload(path, file, { contentType: file.type, cacheControl: "31536000", upsert: false });
  if (upErr) {
    console.error("[settings] logo upload failed", upErr.message);
    return { error: "Couldn't upload the logo. Try again." };
  }

  const { data: before } = await supabase.from("business_settings").select("logo_path").single();
  const { error } = await supabase
    .from("business_settings")
    .update({ logo_path: path, updated_by: staff.id })
    .eq("id", true);
  if (error) return { error: "Uploaded, but couldn't save it to settings. Try again." };

  if (before?.logo_path) await supabase.storage.from("branding").remove([before.logo_path]);
  await audit("settings.logo", "business_settings", "singleton", staff.id, { path });
  revalidatePath("/", "layout");
  return { ok: true, savedAt: Date.now() };
}

export async function removeLogoAction(): Promise<ActionState> {
  const staff = await adminOrNull();
  if (!staff) return { error: NOT_ADMIN };
  const supabase = await createClient();
  const { data: before } = await supabase.from("business_settings").select("logo_path").single();
  const { error } = await supabase
    .from("business_settings")
    .update({ logo_path: null, updated_by: staff.id })
    .eq("id", true);
  if (error) return { error: "Couldn't remove the logo. Try again." };
  if (before?.logo_path) await supabase.storage.from("branding").remove([before.logo_path]);
  revalidatePath("/", "layout");
  return { ok: true, savedAt: Date.now() };
}

// ---------------------------------------------------------------------------
// Staff management (admin)
// ---------------------------------------------------------------------------
const newStaffSchema = z.object({
  name: z.string().trim().min(1, "Enter their name.").max(120),
  email: z.string().trim().toLowerCase().email("Enter a valid email address."),
  role: z.enum(["admin", "staff"]),
  password: z.string().min(10, "At least 10 characters.").max(72),
});

export async function createStaffAction(_prev: ActionState, fd: FormData): Promise<ActionState> {
  const staff = await adminOrNull();
  if (!staff) return { error: "Only an admin can add staff." };

  const parsed = newStaffSchema.safeParse(Object.fromEntries(fd));
  if (!parsed.success) {
    const fieldErrors: Record<string, string> = {};
    for (const i of parsed.error.issues) fieldErrors[String(i.path[0])] ??= i.message;
    return { fieldErrors };
  }
  const { name, email, role, password } = parsed.data;

  const admin = createAdminClient();
  const { data: created, error } = await admin.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
    user_metadata: { name },
  });
  if (error || !created.user) {
    const msg = /already|registered|exists/i.test(error?.message ?? "")
      ? "Someone with that email already has an account."
      : error?.message?.includes("Password")
        ? "That password is too weak. Use at least 10 characters."
        : "Couldn't create the account. Try again.";
    return { error: msg };
  }

  const { error: pErr } = await admin
    .from("staff_profiles")
    .insert({ id: created.user.id, name, email, role, active: true });
  if (pErr) {
    await admin.auth.admin.deleteUser(created.user.id);
    return { error: "Couldn't create the staff profile. Try again." };
  }
  await audit("staff.create", "staff", created.user.id, staff.id, { name, email, role });
  revalidatePath("/settings");
  return { ok: true, savedAt: Date.now() };
}

async function adminCount(admin: ReturnType<typeof createAdminClient>) {
  const { count } = await admin
    .from("staff_profiles")
    .select("id", { count: "exact", head: true })
    .eq("role", "admin")
    .eq("active", true);
  return count ?? 0;
}

/** Instantly cuts off a user: their verified sessions and trusted devices stop working. */
async function revokeAccess(admin: ReturnType<typeof createAdminClient>, userId: string) {
  await admin.from("staff_sessions").delete().eq("user_id", userId);
  await admin
    .from("trusted_devices")
    .update({ revoked_at: new Date().toISOString() })
    .eq("user_id", userId)
    .is("revoked_at", null);
}

export async function updateStaffAction(input: {
  id: string;
  role?: "admin" | "staff";
  active?: boolean;
}): Promise<ActionState> {
  const staff = await adminOrNull();
  if (!staff) return { error: "Only an admin can change staff." };
  if (!z.string().uuid().safeParse(input.id).success) return { error: "Unknown staff member." };

  const admin = createAdminClient();
  const { data: target } = await admin.from("staff_profiles").select("id, role, active, name").eq("id", input.id).single();
  if (!target) return { error: "Unknown staff member." };

  const demoting = input.role === "staff" && target.role === "admin";
  const deactivating = input.active === false && target.active;
  if (input.id === staff.id && (demoting || deactivating)) {
    return { error: "You can't remove your own admin access. Ask another admin." };
  }
  if ((demoting || (deactivating && target.role === "admin")) && (await adminCount(admin)) <= 1) {
    return { error: "There must always be at least one active admin." };
  }

  const patch: Record<string, unknown> = {};
  if (input.role) patch.role = input.role;
  if (typeof input.active === "boolean") patch.active = input.active;
  const { error } = await admin.from("staff_profiles").update(patch).eq("id", input.id);
  if (error) return { error: "Couldn't update that staff member. Try again." };

  if (deactivating) await revokeAccess(admin, input.id);
  await audit("staff.update", "staff", input.id, staff.id, { name: target.name, ...patch });
  revalidatePath("/settings");
  return { ok: true, savedAt: Date.now() };
}

export async function resetStaffPasswordAction(_prev: ActionState, fd: FormData): Promise<ActionState> {
  const staff = await adminOrNull();
  if (!staff) return { error: "Only an admin can reset passwords." };
  const id = String(fd.get("id") ?? "");
  const password = String(fd.get("password") ?? "");
  if (!z.string().uuid().safeParse(id).success) return { error: "Unknown staff member." };
  if (password.length < 10) return { fieldErrors: { password: "At least 10 characters." } };

  const admin = createAdminClient();
  const { error } = await admin.auth.admin.updateUserById(id, { password });
  if (error) return { error: "Couldn't reset the password. Try a longer one." };
  // A reset signs them out of the till everywhere.
  await revokeAccess(admin, id);
  await audit("staff.update", "staff", id, staff.id, { password_reset: true });
  return { ok: true, savedAt: Date.now() };
}
