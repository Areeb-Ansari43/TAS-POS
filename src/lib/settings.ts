import "server-only";
import { createClient } from "@/lib/supabase/server";
import { env } from "@/lib/env";

export type BusinessSettings = {
  business_name: string;
  trading_name: string | null;
  logo_path: string | null;
  address_line1: string | null;
  address_line2: string | null;
  town: string | null;
  county: string | null;
  postcode: string | null;
  phone: string | null;
  email: string | null;
  website: string | null;
  company_number: string | null;
  vat_registered: boolean;
  vat_number: string | null;
  default_vat_rate_bp: number;
  labour_rate_pence: number;
  invoice_prefix: string;
  estimate_prefix: string;
  job_prefix: string;
  payment_terms: string;
  default_due_days: number;
  bank_account_name: string | null;
  bank_sort_code: string | null;
  bank_account_number: string | null;
  invoice_footer: string | null;
  terms_and_conditions: string | null;
  brand_colour: string;
  sumup_merchant_code: string | null;
  sumup_reader_id: string | null;
  sumup_reader_name: string | null;
  sumup_reader_status: "unpaired" | "paired" | "offline" | "ready" | "busy";
  sumup_sandbox_mode: boolean;
  updated_at: string;
};

/** Settings as the signed-in staff member sees them (RLS: verified staff only). */
export async function getSettings(): Promise<BusinessSettings> {
  const supabase = await createClient();
  const { data, error } = await supabase.from("business_settings").select("*").single();
  if (error || !data) throw new Error("Couldn't load business settings.");
  return data as BusinessSettings;
}

export function logoUrl(path: string | null): string | null {
  if (!path) return null;
  return `${env.supabaseUrl}/storage/v1/object/public/branding/${path}`;
}
