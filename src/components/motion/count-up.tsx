"use client";

import { useEffect, useRef, useState } from "react";
import { formatPence } from "@/lib/money";

/** Numbers that roll up to their value when they appear (or change). */
export function CountUp({ value, money, className, duration = 900 }: { value: number; money?: boolean; className?: string; duration?: number }) {
  const [shown, setShown] = useState(0);
  const from = useRef(0);
  useEffect(() => {
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const start = performance.now();
    const a = from.current;
    let raf = 0;
    const tick = (t: number) => {
      const p = reduce ? 1 : Math.min(1, (t - start) / duration);
      const eased = 1 - Math.pow(1 - p, 4);
      setShown(Math.round(a + (value - a) * eased));
      if (p < 1) raf = requestAnimationFrame(tick);
      else from.current = value;
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [value, duration]);
  return <span className={`tabular-nums ${className ?? ""}`}>{money ? formatPence(shown) : shown}</span>;
}
