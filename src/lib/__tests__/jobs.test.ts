import { describe, expect, it } from "vitest";
import { canMoveJob, JOB_CATEGORIES, JOB_STATUSES, jobCategory, nextStatuses } from "../jobs";

describe("job workflow", () => {
  it("follows quote -> in progress -> completed", () => {
    expect(canMoveJob("quote", "in_progress")).toBe(true);
    expect(canMoveJob("in_progress", "collected")).toBe(true);
    expect(canMoveJob("in_progress", "quote")).toBe(true);
  });
  it("blocks skips and dead ends", () => {
    expect(canMoveJob("quote", "collected")).toBe(false);
    expect(nextStatuses("collected")).toEqual([]);
    expect(canMoveJob("cancelled", "quote")).toBe(true);
    expect(canMoveJob("quote", "approved")).toBe(false);
  });
  it("puts every status in exactly one category", () => {
    for (const s of JOB_STATUSES) {
      expect(JOB_CATEGORIES.filter((c) => c.statuses.includes(s))).toHaveLength(1);
    }
    expect(jobCategory("waiting_parts")).toBe("in_progress");
    expect(jobCategory("collected")).toBe("completed");
  });
});
