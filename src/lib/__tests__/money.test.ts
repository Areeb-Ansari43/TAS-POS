import { describe, expect, it } from "vitest";
import { bpToPercent, formatPence, parsePercentToBp, parsePounds, penceToInput } from "../money";

describe("money", () => {
  it("parses pounds to integer pence without float error", () => {
    expect(parsePounds("65")).toBe(6500);
    expect(parsePounds("65.5")).toBe(6550);
    expect(parsePounds("0.29")).toBe(29);
    expect(parsePounds("£1,234.56")).toBe(123456);
    expect(parsePounds("19.99")).toBe(1999);
  });
  it("rejects ambiguous input", () => {
    expect(parsePounds("1.234")).toBeNull();
    expect(parsePounds("-5")).toBeNull();
    expect(parsePounds("abc")).toBeNull();
    expect(parsePounds("")).toBeNull();
  });
  it("formats pence as GBP", () => {
    expect(formatPence(123456)).toBe("£1,234.56");
    expect(penceToInput(6500)).toBe("65.00");
    expect(() => formatPence(1.5)).toThrow();
  });
  it("handles VAT rates in basis points", () => {
    expect(parsePercentToBp("20")).toBe(2000);
    expect(parsePercentToBp("17.5%")).toBe(1750);
    expect(parsePercentToBp("101")).toBeNull();
    expect(bpToPercent(2000)).toBe("20");
    expect(bpToPercent(1750)).toBe("17.5");
  });
});
