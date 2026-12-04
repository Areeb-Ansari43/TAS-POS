import { describe, expect, it } from "vitest";
import { formatReg, isValidUkReg, normaliseReg, validateReg } from "../reg";

describe("reg handling", () => {
  it("normalises to uppercase without spaces or punctuation", () => {
    expect(normaliseReg(" ab12 cde ")).toBe("AB12CDE");
    expect(normaliseReg("ab-12.cde")).toBe("AB12CDE");
  });

  it.each([
    ["AB12CDE", "AB12 CDE"],
    ["ab12cde", "AB12 CDE"],
    ["A123BCD", "A123 BCD"],
    ["J1ABC", "J1 ABC"],
    ["ABC123D", "ABC 123D"],
    ["1234AB", "1234 AB"],
    ["AB1234", "AB 1234"],
    ["ABZ1234", "ABZ 1234"],
  ])("formats %s as %s", (input, out) => {
    expect(formatReg(input)).toBe(out);
    expect(isValidUkReg(input)).toBe(true);
  });

  it("rejects nonsense unless overridden", () => {
    expect(isValidUkReg("12345678")).toBe(false);
    const r = validateReg("D-1234-XYZ");
    expect(r.ok).toBe(false);
    const o = validateReg("D-1234-XYZ", true);
    expect(o).toEqual({ ok: true, reg: "D1234XYZ" });
    expect(formatReg("D1234XYZ")).toBe("D1234XYZ");
  });

  it("requires a reg", () => {
    expect(validateReg("   ").ok).toBe(false);
    expect(validateReg("", true).ok).toBe(false);
  });
});
