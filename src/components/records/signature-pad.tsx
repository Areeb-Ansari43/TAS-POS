"use client";

import { forwardRef, useCallback, useEffect, useImperativeHandle, useRef, useState } from "react";
import { EraserIcon } from "lucide-react";
import { Button } from "@/components/ui/button";

export type SignaturePadHandle = { toPng: () => string | null; clear: () => void };

/**
 * Finger, stylus or mouse signature. Draws in black on white so it prints well,
 * and exports a trimmed PNG.
 */
export const SignaturePad = forwardRef<SignaturePadHandle, { onChange?: (empty: boolean) => void; invalid?: boolean }>(function SignaturePad({ onChange, invalid }, ref) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const drawing = useRef(false);
  const last = useRef<{ x: number; y: number } | null>(null);
  const strokes = useRef(0);
  const [empty, setEmpty] = useState(true);
  // Kept in a ref so a parent re-render never re-runs setup (which would wipe the signature).
  const changed = useRef(onChange);
  useEffect(() => {
    changed.current = onChange;
  }, [onChange]);

  const setup = useCallback(() => {
    const c = canvas.current;
    if (!c) return;
    const ratio = Math.max(window.devicePixelRatio || 1, 1);
    // offsetWidth ignores CSS transforms (the dialog zooms in as it opens).
    const width = c.offsetWidth;
    const height = c.offsetHeight;
    if (!width || !height) return;
    c.width = Math.round(width * ratio);
    c.height = Math.round(height * ratio);
    const ctx = c.getContext("2d")!;
    ctx.scale(ratio, ratio);
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, width, height);
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.strokeStyle = "#111";
    ctx.lineWidth = 2.6;
    strokes.current = 0;
    setEmpty(true);
    changed.current?.(true);
  }, []);

  useEffect(() => {
    setup();
    // Resizing wipes the canvas, so only re-set up while it's still blank.
    const onResize = () => strokes.current === 0 && setup();
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, [setup]);

  const toLocal = (clientX: number, clientY: number) => {
    const c = canvas.current!;
    const r = c.getBoundingClientRect();
    return { x: ((clientX - r.left) * c.offsetWidth) / r.width, y: ((clientY - r.top) * c.offsetHeight) / r.height };
  };
  const point = (e: React.PointerEvent) => toLocal(e.clientX, e.clientY);

  useImperativeHandle(ref, () => ({
    clear: setup,
    toPng: () => {
      const c = canvas.current;
      if (!c || strokes.current === 0) return null;
      // Scale down to keep the file small (max 900px wide).
      const scale = Math.min(1, 900 / c.width);
      const out = document.createElement("canvas");
      out.width = Math.round(c.width * scale);
      out.height = Math.round(c.height * scale);
      const ctx = out.getContext("2d")!;
      ctx.fillStyle = "#fff";
      ctx.fillRect(0, 0, out.width, out.height);
      ctx.drawImage(c, 0, 0, out.width, out.height);
      return out.toDataURL("image/png");
    },
  }));

  return (
    <div className="grid gap-2">
      <div className={`relative overflow-hidden rounded-xl border-2 bg-white ${invalid ? "border-destructive" : "border-white/15"}`}>
        <canvas
          ref={canvas}
          aria-label="Signature box. Sign with your finger, a stylus or the mouse."
          role="img"
          className="block h-48 w-full cursor-crosshair touch-none sm:h-56"
          onPointerDown={(e) => {
            e.currentTarget.setPointerCapture(e.pointerId);
            drawing.current = true;
            const p = point(e);
            last.current = p;
            const ctx = canvas.current!.getContext("2d")!;
            ctx.beginPath();
            ctx.arc(p.x, p.y, 1.2, 0, Math.PI * 2);
            ctx.fillStyle = "#111";
            ctx.fill();
          }}
          onPointerMove={(e) => {
            if (!drawing.current || !last.current) return;
            const ctx = canvas.current!.getContext("2d")!;
            const events = e.nativeEvent.getCoalescedEvents?.() ?? [e.nativeEvent];
            for (const ev of events) {
              const p = toLocal(ev.clientX, ev.clientY);
              const pressure = ev.pointerType === "pen" && ev.pressure > 0 ? ev.pressure : 0.5;
              ctx.lineWidth = 1.6 + pressure * 2.4;
              ctx.beginPath();
              ctx.moveTo(last.current.x, last.current.y);
              ctx.lineTo(p.x, p.y);
              ctx.stroke();
              last.current = p;
            }
          }}
          onPointerUp={() => {
            if (!drawing.current) return;
            drawing.current = false;
            last.current = null;
            strokes.current += 1;
            if (empty) {
              setEmpty(false);
              changed.current?.(false);
            }
          }}
          onPointerCancel={() => {
            drawing.current = false;
            last.current = null;
          }}
        />
        <div aria-hidden className="pointer-events-none absolute right-6 bottom-10 left-6 border-b border-dashed border-neutral-300" />
        <span aria-hidden className="pointer-events-none absolute bottom-3 left-6 text-xs text-neutral-400">
          {empty ? "Sign here" : "Signature"}
        </span>
      </div>
      <div className="flex justify-end">
        <Button type="button" variant="ghost" size="sm" onClick={setup} disabled={empty}>
          <EraserIcon /> Clear
        </Button>
      </div>
    </div>
  );
});
