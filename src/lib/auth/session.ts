import "server-only";
import { cache } from "react";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";

export type StaffRole = "admin" | "staff";
export type StaffUser = {
  id: string;
  name: string;
  email: string;
  role: StaffRole;
  sessionId: string;
};

/** Verified JWT claims for the current request, or null. */
export const getClaims = cache(async () => {
  const supabase = await createClient();
  const { data, error } = await supabase.auth.getClaims();
  if (error || !data?.claims) return null;
  return data.claims as { sub: string; email?: string; session_id: string };
});

/**
 * The signed-in staff member whose session has passed 2FA.
 * The database decides (current_staff() → is_staff()), not the cookie.
 */
export const getStaff = cache(async (): Promise<StaffUser | null> => {
  const claims = await getClaims();
  if (!claims) return null;
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("current_staff").maybeSingle<{
    id: string;
    name: string;
    email: string;
    role: StaffRole;
  }>();
  if (error) {
    // A database or network problem is not "not verified": show an error and let them retry,
    // instead of signing them out and sending another code.
    console.error(`[auth] couldn't check the staff session: ${error.code ?? ""} ${error.message}`);
    throw new Error("Couldn't reach the database to check your sign-in. Try again in a moment.");
  }
  if (!data) {
    console.warn("[auth] signed in, but the database has no verified session for it (expired, signed out elsewhere or switched off)");
    return null;
  }
  return { ...data, sessionId: claims.session_id };
});

export async function requireStaff(): Promise<StaffUser> {
  const staff = await getStaff();
  if (!staff) {
    const claims = await getClaims();
    redirect(claims ? "/login/verify" : "/login");
  }
  return staff;
}

export async function requireAdmin(): Promise<StaffUser> {
  const staff = await requireStaff();
  if (staff.role !== "admin") redirect("/?denied=admin");
  return staff;
}
