/** Suggested invoice wording. Kept in step with supabase/migrations/20261208000100_default_terms.sql. */
export const SUGGESTED_FOOTER = "Thanks for choosing The Auto Surgeon. We appreciate your business.";

export const SUGGESTED_TERMS = [
  "1. Payment is due in full when the work is complete. Vehicles are released once the invoice has been paid in full.",
  "2. We'll tell you when your vehicle is ready. Vehicles not collected within 3 days of that notice may be charged storage at £10 per day.",
  "3. We only carry out work beyond the agreed estimate with your approval.",
  "4. Please check this invoice and contact us within 7 days if anything looks wrong.",
  "5. These terms don't affect your statutory rights.",
].join("\n");
