"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getStaff } from "@/lib/auth/session";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { audit } from "@/lib/audit";
import { MFA_COOKIE, TRUSTED_DEVICE_COOKIE } from "@/lib/auth/constants";

export async function revokeDeviceAction(id: string) {
  const staff = await getStaff();
  if (!staff) return { error: "Sign in again." };
  if (!z.string().uuid().safeParse(id).success) return { error: "Unknown device." };
  const admin = createAdminClient();
  const { data } = await admin
    .from("trusted_devices")
    .update({ revoked_at: new Date().toISOString() })
    .eq("id", id)
    .eq("user_id", staff.id) // only your own devices
    .select("id");
  if (!data?.length) return { error: "Unknown device." };
  await audit("auth.device_revoked", "staff", staff.id, staff.id, { device_id: id });
  revalidatePath("/account");
  return { ok: true };
}

/** Ends every verified session and forgets every trusted device for this user. */
export async function signOutEverywhereAction() {
  const staff = await getStaff();
  if (!staff) redirect("/login");
  const admin = createAdminClient();
  await admin.from("staff_sessions").delete().eq("user_id", staff.id);
  await admin
    .from("trusted_devices")
    .update({ revoked_at: new Date().toISOString() })
    .eq("user_id", staff.id)
    .is("revoked_at", null);
  await audit("auth.logout", "staff", staff.id, staff.id, { everywhere: true });
  const supabase = await createClient();
  await supabase.auth.signOut({ scope: "global" });
  const jar = await cookies();
  jar.delete(MFA_COOKIE);
  jar.delete(TRUSTED_DEVICE_COOKIE);
  redirect("/login");
}
