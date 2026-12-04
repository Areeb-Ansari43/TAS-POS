import { describe, expect, it } from "vitest";
import { canMoveJob, JOB_STATUSES, nextStatuses, PRIMARY_NEXT } from "../jobs";

describe("job workflow", () => {
  it("follows the garage flow", () => {
    expect(canMoveJob("quote", "approved")).toBe(true);
    expect(canMoveJob("approved", "in_progress")).toBe(true);
    expect(canMoveJob("in_progress", "waiting_parts")).toBe(true);
    expect(canMoveJob("waiting_parts", "in_progress")).toBe(true);
    expect(canMoveJob("in_progress", "ready")).toBe(true);
    expect(canMoveJob("ready", "collected")).toBe(true);
  });
  it("blocks skips and dead ends", () => {
    expect(canMoveJob("quote", "collected")).toBe(false);
    expect(canMoveJob("ready", "cancelled")).toBe(false);
    expect(nextStatuses("collected")).toEqual([]);
    expect(canMoveJob("cancelled", "quote")).toBe(true);
  });
  it("every primary next step is allowed", () => {
    for (const s of JOB_STATUSES) {
      const p = PRIMARY_NEXT[s];
      if (p) expect(canMoveJob(s, p.to)).toBe(true);
    }
  });
});
