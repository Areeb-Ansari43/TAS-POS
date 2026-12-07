import { hmacHex, safeEqual } from "./crypto";

/**
 * Signed cookie that tells the proxy "this Supabase session passed 2FA".
 * It only steers navigation: the database independently refuses every query
 * from a session without a matching, unexpired staff_sessions row.
 */
export async function signMfaCookie(sessionId: string, expiresAt: Date, secret: string) {
  const exp = Math.floor(expiresAt.getTime() / 1000);
  const sig = await hmacHex(secret, `2fa:${sessionId}.${exp}`);
  return `${sessionId}.${exp}.${sig}`;
}

export async function verifyMfaCookie(
  value: string | undefined,
  sessionId: string | undefined,
  secret: string,
): Promise<boolean> {
  return (await checkMfaCookie(value, sessionId, secret)) === "ok";
}

/** Why a 2FA cookie was or wasn't accepted (for logs; never includes the cookie itself). */
export async function checkMfaCookie(
  value: string | undefined,
  sessionId: string | undefined,
  secret: string,
): Promise<"ok" | "no_cookie" | "no_session" | "malformed" | "other_session" | "expired" | "bad_signature"> {
  if (!value) return "no_cookie";
  if (!sessionId) return "no_session";
  const [sid, expStr, sig] = value.split(".");
  if (!sid || !expStr || !sig) return "malformed";
  if (sid !== sessionId) return "other_session";
  const exp = Number(expStr);
  if (!Number.isFinite(exp) || exp * 1000 < Date.now()) return "expired";
  const expected = await hmacHex(secret, `2fa:${sid}.${exp}`);
  return safeEqual(sig, expected) ? "ok" : "bad_signature";
}
