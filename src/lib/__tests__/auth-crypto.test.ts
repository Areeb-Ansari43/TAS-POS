import { describe, expect, it } from "vitest";
import { generateCode, hmacHex, safeEqual } from "../auth/crypto";
import { signMfaCookie, verifyMfaCookie } from "../auth/mfa-cookie";
import { safeNext } from "../auth/safe-next";

const SECRET = "x".repeat(40);

describe("2FA crypto", () => {
  it("generates 6-digit codes", () => {
    for (let i = 0; i < 200; i++) expect(generateCode()).toMatch(/^\d{6}$/);
  });
  it("hmac + constant-time compare", async () => {
    const a = await hmacHex(SECRET, "id:123456");
    expect(safeEqual(a, await hmacHex(SECRET, "id:123456"))).toBe(true);
    expect(safeEqual(a, await hmacHex(SECRET, "id:123457"))).toBe(false);
  });
  it("mfa cookie binds to the session and expires", async () => {
    const sid = "11111111-1111-1111-1111-111111111111";
    const v = await signMfaCookie(sid, new Date(Date.now() + 60_000), SECRET);
    expect(await verifyMfaCookie(v, sid, SECRET)).toBe(true);
    expect(await verifyMfaCookie(v, "22222222-2222-2222-2222-222222222222", SECRET)).toBe(false);
    expect(await verifyMfaCookie(v, sid, "y".repeat(40))).toBe(false);
    expect(await verifyMfaCookie(v.replace(/.$/, "0"), sid, SECRET)).toBe(v.endsWith("0"));
    const old = await signMfaCookie(sid, new Date(Date.now() - 1000), SECRET);
    expect(await verifyMfaCookie(old, sid, SECRET)).toBe(false);
  });
  it("only allows same-site redirects", () => {
    expect(safeNext("/invoices")).toBe("/invoices");
    expect(safeNext("//evil.com")).toBe("/");
    expect(safeNext("https://evil.com")).toBe("/");
    expect(safeNext("/login/verify")).toBe("/");
  });
});
