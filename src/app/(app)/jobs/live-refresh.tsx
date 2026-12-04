"use client";

import { useLiveJobs } from "./board";

export function LiveRefresh() {
  useLiveJobs();
  return null;
}
