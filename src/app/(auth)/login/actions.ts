"use server";

import { cookies } from "next/headers";
import { redirect, unstable_rethrow } from "next/navigation";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { ConfigError, env } from "@/lib/env";
import { audit } from "@/lib/audit";
import { describeDevice, requestMeta } from "@/lib/request-meta";
import { generateCode, hmacHex, randomToken, safeEqual, sha256Hex } from "@/lib/auth/crypto";
import { signMfaCookie } from "@/lib/auth/mfa-cookie";
import { safeNext } from "@/lib/auth/safe-next";
import {
  CODE_MAX_ATTEMPTS,
  CODE_MAX_PER_WINDOW,
  CODE_RESEND_COOLDOWN_SECONDS,
  CODE_TTL_MINUTES,
  CODE_WINDOW_MINUTES,
  MFA_COOKIE,
  TRUSTED_DEVICE_COOKIE,
  TRUSTED_DEVICE_DAYS,
  VERIFIED_SESSION_HOURS,
} from "@/lib/auth/constants";
import { loginCodeEmail } from "@/lib/email/templates";
import { sendEmail } from "@/lib/email/send";

export type FormState = {
  error?: string;
  fieldErrors?: Record<string, string>;
  notice?: string;
  resentAt?: number;
  /** Echoed back so the form keeps what was typed (React resets forms after an action). */
  email?: string;
} | null;

const NEXT_COOKIE = "tas_next";

/**
 * Turns an unexpected crash into a message on the form instead of a blank error page.
 * Redirects pass straight through. Setting problems name the missing setting (never its value).
 */
async function safely(step: string, run: () => Promise<FormState>): Promise<FormState> {
  try {
    return await run();
  } catch (e) {
    unstable_rethrow(e);
    if (e instanceof ConfigError) {
      console.error(`[auth] ${step}: ${e.message}`);
      return { error: `The till isn't set up correctly. ${e.message}` };
    }
    const ref = crypto.randomUUID().slice(0, 8).toUpperCase();
    console.error(`[auth] ${step} failed (ref ${ref})`, e);
    return { error: `Something went wrong signing in (ref ${ref}). Try again, and if it keeps happening tell the owner.` };
  }
}

const loginSchema = z.object({
  email: z.string().trim().toLowerCase().email("Enter a valid email address."),
  password: z.string().min(1, "Enter your password."),
  next: z.string().optional(),
});

function decodeJwtPayload(token: string): Record<string, unknown> {
  const part = token.split(".")[1] ?? "";
  return JSON.parse(Buffer.from(part, "base64url").toString("utf8"));
}

const secureCookie = () => env.isProduction;

async function businessName(): Promise<string> {
  const admin = createAdminClient();
  const { data } = await admin.from("business_settings").select("business_name, trading_name").single();
  return data?.trading_name || data?.business_name || "The Auto Surgeon";
}

/** Marks the current Supabase session as 2FA-verified (DB row + signed cookie). */
async function markSessionVerified(opts: {
  userId: string;
  sessionId: string;
  method: "email_code" | "trusted_device";
}) {
  const { ip, userAgent } = await requestMeta();
  const expiresAt = new Date(Date.now() + VERIFIED_SESSION_HOURS * 3600_000);
  const admin = createAdminClient();
  const { error } = await admin.from("staff_sessions").upsert({
    session_id: opts.sessionId,
    user_id: opts.userId,
    method: opts.method,
    verified_at: new Date().toISOString(),
    expires_at: expiresAt.toISOString(),
    ip,
    user_agent: userAgent,
  });
  if (error) throw new Error(`Could not record verified session: ${error.message}`);

  const jar = await cookies();
  jar.set(MFA_COOKIE, await signMfaCookie(opts.sessionId, expiresAt, env.authSecret), {
    httpOnly: true,
    secure: secureCookie(),
    sameSite: "lax",
    path: "/",
    expires: expiresAt,
  });
}

/** Creates a fresh code for this session and emails it. */
async function issueChallenge(opts: {
  userId: string;
  sessionId: string;
  email: string;
  name: string;
}): Promise<{ ok: true } | { ok: false; message: string }> {
  const admin = createAdminClient();
  const windowStart = new Date(Date.now() - CODE_WINDOW_MINUTES * 60_000).toISOString();
  const { count } = await admin
    .from("login_challenges")
    .select("id", { count: "exact", head: true })
    .eq("user_id", opts.userId)
    .gte("created_at", windowStart);
  if ((count ?? 0) >= CODE_MAX_PER_WINDOW) {
    return {
      ok: false,
      message: `Too many codes requested. Wait ${CODE_WINDOW_MINUTES} minutes, then try again.`,
    };
  }

  const { ip, userAgent } = await requestMeta();
  const id = crypto.randomUUID();
  const code = generateCode();
  const codeHash = await hmacHex(env.authSecret, `${id}:${code}`);

  // Any earlier unused code for this session stops working.
  await admin
    .from("login_challenges")
    .update({ consumed_at: new Date().toISOString() })
    .eq("session_id", opts.sessionId)
    .is("consumed_at", null);

  const { error } = await admin.from("login_challenges").insert({
    id,
    user_id: opts.userId,
    session_id: opts.sessionId,
    code_hash: codeHash,
    expires_at: new Date(Date.now() + CODE_TTL_MINUTES * 60_000).toISOString(),
    ip,
  });
  if (error) return { ok: false, message: "Something went wrong creating your code. Try again." };

  const mail = loginCodeEmail({
    name: opts.name,
    code,
    minutes: CODE_TTL_MINUTES,
    device: describeDevice(userAgent),
    ip,
    businessName: await businessName(),
  });
  const sent = await sendEmail({ to: opts.email, ...mail });
  if (!sent.ok) return sent;
  await audit("auth.code_sent", "staff", opts.userId, opts.userId, { ip });
  return { ok: true };
}

async function currentSession() {
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  const claims = data?.claims as { sub?: string; session_id?: string; email?: string } | undefined;
  if (!claims?.sub || !claims.session_id) return null;
  return { supabase, userId: claims.sub, sessionId: claims.session_id, email: claims.email ?? "" };
}

// ---------------------------------------------------------------------------
// Step 1: email + password
// ---------------------------------------------------------------------------
export async function signInAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const typedEmail = String(formData.get("email") ?? "").slice(0, 200);
  const result = await safely("sign-in", () => signIn(formData));
  return result ? { ...result, email: typedEmail } : result;
}

async function signIn(formData: FormData): Promise<FormState> {
  const parsed = loginSchema.safeParse({
    email: formData.get("email"),
    password: formData.get("password"),
    next: formData.get("next") ?? undefined,
  });
  if (!parsed.success) {
    const fieldErrors: Record<string, string> = {};
    for (const issue of parsed.error.issues) fieldErrors[String(issue.path[0])] ??= issue.message;
    return { fieldErrors };
  }
  const { email, password } = parsed.data;
  const next = safeNext(parsed.data.next);
  const { ip } = await requestMeta();

  const supabase = await createClient();
  const { data, error } = await supabase.auth.signInWithPassword({ email, password });
  if (error || !data.session) {
    await audit("auth.login_failed", "staff", null, null, { email, ip, reason: error?.code ?? "unknown" });
    if (error?.code === "over_request_rate_limit") {
      return { error: "Too many attempts. Wait a few minutes and try again." };
    }
    return { error: "That email and password don't match. Check them and try again." };
  }

  const userId = data.user.id;
  const sessionId = String(decodeJwtPayload(data.session.access_token).session_id ?? "");
  const admin = createAdminClient();
  const { data: profile, error: profileError } = await admin
    .from("staff_profiles")
    .select("name, email, active")
    .eq("id", userId)
    .maybeSingle();

  if (profileError) {
    // The server can't read staff accounts: almost always a wrong SUPABASE_SERVICE_ROLE_KEY.
    console.error("[auth] staff profile lookup failed", profileError.code, profileError.message);
    await supabase.auth.signOut();
    throw new ConfigError(
      `The server can't read staff accounts (Supabase said: ${profileError.message}). Check that SUPABASE_SERVICE_ROLE_KEY is the secret key (sb_secret_…) from the same Supabase project.`,
    );
  }
  if (!sessionId) {
    console.error("[auth] access token has no session_id claim");
    await supabase.auth.signOut();
    return { error: "Supabase didn't return a sign-in session. Try again in a moment." };
  }
  if (!profile) {
    await supabase.auth.signOut();
    await audit("auth.login_failed", "staff", userId, userId, { ip, reason: "no_staff_profile" });
    return { error: "This login isn't set up as a staff account yet. Ask the owner to add you in Settings → Staff." };
  }
  if (!profile.active) {
    await supabase.auth.signOut();
    await audit("auth.login_failed", "staff", userId, userId, { ip, reason: "staff_switched_off" });
    return { error: "This account can't use the till. Ask the owner to switch it on." };
  }

  const jar = await cookies();

  // Trusted device? Skip the email step.
  const deviceToken = jar.get(TRUSTED_DEVICE_COOKIE)?.value;
  if (deviceToken) {
    const tokenHash = await sha256Hex(deviceToken);
    const { data: device } = await admin
      .from("trusted_devices")
      .select("id, user_id, expires_at, revoked_at")
      .eq("token_hash", tokenHash)
      .maybeSingle();
    if (
      device &&
      device.user_id === userId &&
      !device.revoked_at &&
      new Date(device.expires_at).getTime() > Date.now()
    ) {
      await admin.from("trusted_devices").update({ last_used_at: new Date().toISOString() }).eq("id", device.id);
      await markSessionVerified({ userId, sessionId, method: "trusted_device" });
      await audit("auth.login", "staff", userId, userId, { method: "trusted_device", ip });
      redirect(next);
    }
  }

  const issued = await issueChallenge({ userId, sessionId, email: profile.email, name: profile.name });
  if (!issued.ok) {
    await supabase.auth.signOut();
    return { error: issued.message };
  }

  jar.set(NEXT_COOKIE, next, { httpOnly: true, secure: secureCookie(), sameSite: "lax", path: "/", maxAge: 900 });
  redirect("/login/verify");
}

// ---------------------------------------------------------------------------
// Step 2: the emailed code
// ---------------------------------------------------------------------------
const codeSchema = z.string().regex(/^\d{6}$/, "Enter the 6-digit code from the email.");

export async function verifyCodeAction(_prev: FormState, formData: FormData): Promise<FormState> {
  return safely("verify code", () => verifyCode(formData));
}

async function verifyCode(formData: FormData): Promise<FormState> {
  const session = await currentSession();
  if (!session) redirect("/login");

  const parsedCode = codeSchema.safeParse(String(formData.get("code") ?? "").replace(/\s/g, ""));
  if (!parsedCode.success) return { fieldErrors: { code: parsedCode.error.issues[0].message } };
  const trust = formData.get("trust") === "on" || formData.get("trust") === "true";

  const admin = createAdminClient();
  const { data: challenge } = await admin
    .from("login_challenges")
    .select("id, code_hash, attempts, expires_at, consumed_at")
    .eq("session_id", session.sessionId)
    .is("consumed_at", null)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  if (!challenge || new Date(challenge.expires_at).getTime() < Date.now()) {
    return { error: "That code has expired. Tap “Send a new code”." };
  }
  if (challenge.attempts >= CODE_MAX_ATTEMPTS) {
    return { error: "Too many wrong tries. Tap “Send a new code”." };
  }

  const expected = await hmacHex(env.authSecret, `${challenge.id}:${parsedCode.data}`);
  if (!safeEqual(expected, challenge.code_hash)) {
    const attempts = challenge.attempts + 1;
    await admin.from("login_challenges").update({ attempts }).eq("id", challenge.id);
    await audit("auth.code_failed", "staff", session.userId, session.userId, { attempts });
    const left = CODE_MAX_ATTEMPTS - attempts;
    return {
      fieldErrors: {
        code: left > 0
          ? `That code isn't right. ${left} ${left === 1 ? "try" : "tries"} left.`
          : "That code isn't right. Tap “Send a new code”.",
      },
    };
  }

  // Single use: consume atomically so a replayed request can't verify twice.
  const { data: consumed } = await admin
    .from("login_challenges")
    .update({ consumed_at: new Date().toISOString() })
    .eq("id", challenge.id)
    .is("consumed_at", null)
    .select("id");
  if (!consumed?.length) return { error: "That code has already been used. Send a new one." };

  await markSessionVerified({ userId: session.userId, sessionId: session.sessionId, method: "email_code" });

  const { ip, userAgent } = await requestMeta();
  const jar = await cookies();
  if (trust) {
    const token = randomToken(32);
    const expiresAt = new Date(Date.now() + TRUSTED_DEVICE_DAYS * 86400_000);
    await admin.from("trusted_devices").insert({
      user_id: session.userId,
      token_hash: await sha256Hex(token),
      label: describeDevice(userAgent),
      expires_at: expiresAt.toISOString(),
    });
    jar.set(TRUSTED_DEVICE_COOKIE, token, {
      httpOnly: true,
      secure: secureCookie(),
      sameSite: "lax",
      path: "/",
      expires: expiresAt,
    });
    await audit("auth.device_trusted", "staff", session.userId, session.userId, { device: describeDevice(userAgent), ip });
  }
  await audit("auth.login", "staff", session.userId, session.userId, { method: "email_code", ip });

  const next = safeNext(jar.get(NEXT_COOKIE)?.value);
  jar.delete(NEXT_COOKIE);
  redirect(next);
}

export async function resendCodeAction(_prev: FormState): Promise<FormState> {
  return safely("resend code", resendCode);
}

async function resendCode(): Promise<FormState> {
  const session = await currentSession();
  if (!session) redirect("/login");

  const admin = createAdminClient();
  const { data: last } = await admin
    .from("login_challenges")
    .select("created_at")
    .eq("session_id", session.sessionId)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (last) {
    const wait = CODE_RESEND_COOLDOWN_SECONDS - (Date.now() - new Date(last.created_at).getTime()) / 1000;
    if (wait > 0) return { error: `Wait ${Math.ceil(wait)} seconds before sending another code.` };
  }

  const { data: profile } = await admin
    .from("staff_profiles")
    .select("name, email, active")
    .eq("id", session.userId)
    .maybeSingle();
  if (!profile?.active) {
    await session.supabase.auth.signOut();
    redirect("/login");
  }

  const issued = await issueChallenge({
    userId: session.userId,
    sessionId: session.sessionId,
    email: profile.email,
    name: profile.name,
  });
  if (!issued.ok) return { error: issued.message };
  return { notice: `New code sent to ${maskEmail(profile.email)}.`, resentAt: Date.now() };
}

// ---------------------------------------------------------------------------
// Sign out (also used for "use a different account")
// ---------------------------------------------------------------------------
export async function signOutAction() {
  const session = await currentSession();
  if (session) {
    const admin = createAdminClient();
    await admin.from("staff_sessions").delete().eq("session_id", session.sessionId);
    await audit("auth.logout", "staff", session.userId, session.userId);
    await session.supabase.auth.signOut();
  }
  const jar = await cookies();
  jar.delete(MFA_COOKIE);
  jar.delete(NEXT_COOKIE);
  redirect("/login");
}

function maskEmail(email: string) {
  const [user, domain] = email.split("@");
  if (!domain) return email;
  return `${user.slice(0, 2)}${"•".repeat(Math.max(1, user.length - 2))}@${domain}`;
}
