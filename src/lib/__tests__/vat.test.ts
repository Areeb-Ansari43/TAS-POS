import { describe, expect, it } from "vitest";
import { defaultVatRate, documentTotals, lineNetPence, lineVatPence } from "../vat";

// Same vectors as supabase/tests/jobs_and_estimates.test.sql so the app and database agree.
describe("line maths (matches the database)", () => {
  it.each([
    [1.5, 3333, 5000],
    [0.25, 6500, 1625],
    [3, 1999, 5997],
    [0.1, 3, 0], // 0.3p rounds down
    [0.5, 3, 2], // 1.5p rounds half-up
    [2.33, 4500, 10485],
  ])("net %s x %sp = %sp", (q, p, want) => expect(lineNetPence(q, p)).toBe(want));

  it.each([
    [1625, 2000, 325],
    [1, 2000, 0],
    [3, 2000, 1],
    [5485, 0, 0],
    [3999, 2000, 800],
    [12345, 500, 617],
  ])("VAT on %sp at %sbp = %sp", (net, bp, want) => expect(lineVatPence(net, bp)).toBe(want));

  it("avoids floating-point drift on quantities", () => {
    expect(lineNetPence(0.29, 10000)).toBe(2900); // 0.29 * 100 = 28.999999999999996 in floats
    expect(lineNetPence(1.15, 100)).toBe(115);
  });

  it("rejects bad input", () => {
    expect(() => lineNetPence(0, 100)).toThrow();
    expect(() => lineNetPence(1, 1.5)).toThrow();
    expect(() => lineVatPence(100, 20001)).toThrow();
  });
});

describe("document totals", () => {
  it("adds VAT per line, then totals (same as the pgTAP estimate)", () => {
    const t = documentTotals([
      { quantity: 1.5, unit_price_pence: 6500, vat_rate_bp: 2000 },
      { quantity: 1, unit_price_pence: 3999, vat_rate_bp: 2000 },
      { quantity: 1, unit_price_pence: 5485, vat_rate_bp: 0 },
    ]);
    expect([t.subtotal, t.vat, t.total]).toEqual([19234, 2750, 21984]);
    expect(t.vatByRate).toEqual([
      { rateBp: 2000, net: 13749, vat: 2750 },
      { rateBp: 0, net: 5485, vat: 0 },
    ]);
  });

  it("is zero for no lines", () => {
    expect(documentTotals([])).toMatchObject({ subtotal: 0, vat: 0, total: 0 });
  });
});

describe("default VAT rate", () => {
  it("MOT is outside the scope of VAT", () => expect(defaultVatRate("mot", true, 2000)).toBe(0));
  it("not VAT registered means no VAT", () => expect(defaultVatRate("labour", false, 2000)).toBe(0));
  it("otherwise the business rate", () => expect(defaultVatRate("part", true, 2000)).toBe(2000));
});
