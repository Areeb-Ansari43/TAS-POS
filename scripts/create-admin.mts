/**
 * Creates the first admin account (there is no public sign-up).
 *
 *   npm run create-admin -- --email owner@example.com --name "Owner Name"
 *
 * You'll be asked for a password (min 10 characters). Uses the service-role
 * key from .env.local, so run it on your own machine, never in the browser.
 */
import { createClient } from "@supabase/supabase-js";
import { createInterface } from "node:readline/promises";
import { parseArgs } from "node:util";

const { values } = parseArgs({
  options: { email: { type: "string" }, name: { type: "string" }, role: { type: "string", default: "admin" } },
});
const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!url || !key) throw new Error("Set NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY in .env.local first.");
if (!values.email || !values.name) throw new Error('Usage: npm run create-admin -- --email you@example.com --name "Your Name"');
const role = values.role === "staff" ? "staff" : "admin";

const rl = createInterface({ input: process.stdin, output: process.stdout });
const password = (await rl.question("Password (min 10 characters): ")).trim();
rl.close();
if (password.length < 10) throw new Error("Password must be at least 10 characters.");

const admin = createClient(url, key, { auth: { persistSession: false } });
const email = values.email.trim().toLowerCase();
const { data, error } = await admin.auth.admin.createUser({
  email,
  password,
  email_confirm: true,
  user_metadata: { name: values.name },
});
if (error || !data.user) throw new Error(`Couldn't create the user: ${error?.message}`);

const { error: pErr } = await admin
  .from("staff_profiles")
  .insert({ id: data.user.id, name: values.name, email, role, active: true });
if (pErr) {
  await admin.auth.admin.deleteUser(data.user.id);
  throw new Error(`Couldn't create the staff profile: ${pErr.message}`);
}
console.log(`✔ ${role} account created for ${email}. Sign in at /login — a code will be emailed to you.`);
