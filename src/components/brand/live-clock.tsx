"use client";

import { useSyncExternalStore } from "react";
import { cn } from "@/lib/utils";

const timeFmt = new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: "Europe/London" });
const dateFmt = new Intl.DateTimeFormat("en-GB", {
  weekday: "long",
  day: "numeric",
  month: "long",
  timeZone: "Europe/London",
});

const TICK_MS = 5_000;
const getTick = () => Math.floor(Date.now() / TICK_MS);
function subscribe(onChange: () => void) {
  const id = setInterval(onChange, TICK_MS);
  return () => clearInterval(id);
}

export function LiveClock({ className, showDate = true }: { className?: string; showDate?: boolean }) {
  const tick = useSyncExternalStore(subscribe, getTick, () => null);
  const now = tick === null ? null : new Date(tick * TICK_MS);
  return (
    <div className={cn("tabular", className)} suppressHydrationWarning aria-live="off">
      <span className="font-display text-inherit font-bold">{now ? timeFmt.format(now) : "--:--"}</span>
      {showDate && <span className="ml-2 text-muted-foreground">{now ? dateFmt.format(now) : ""}</span>}
    </div>
  );
}
