import { describe, expect, it } from "vitest";
import { isoToLondonLocal, londonLocalToIso } from "@/lib/records";

describe("London local times", () => {
  it("winter is UTC", () => {
    expect(londonLocalToIso("2026-12-05T17:00")).toBe("2026-12-05T17:00:00.000Z");
    expect(isoToLondonLocal("2026-12-05T17:00:00.000Z")).toBe("2026-12-05T17:00");
  });
  it("summer is UTC+1", () => {
    expect(londonLocalToIso("2026-07-01T09:30")).toBe("2026-07-01T08:30:00.000Z");
    expect(isoToLondonLocal("2026-07-01T08:30:00.000Z")).toBe("2026-07-01T09:30");
  });
  it("rejects junk", () => {
    expect(londonLocalToIso("tomorrow")).toBeNull();
    expect(londonLocalToIso(null)).toBeNull();
  });
});
