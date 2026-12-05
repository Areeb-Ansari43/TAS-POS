"use client";

import { useState } from "react";
import { CarFrontIcon, CircleAlertIcon } from "lucide-react";
import { Switch } from "@/components/ui/switch";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";

/** "We're keeping the car" switch; when on, asks for the day it should be done. */
export function KeepCarField({ defaultDate, error, disabled }: { defaultDate?: string | null; error?: string; disabled?: boolean }) {
  const [on, setOn] = useState(Boolean(defaultDate));
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/London" }).format(new Date());
  return (
    <div className={cn("rounded-xl border p-4 transition-colors duration-300", on ? "border-violet-400/40 bg-violet-400/8" : "bg-black/20")}>
      <label className="flex cursor-pointer items-center gap-3">
        <span className={cn("grid size-10 shrink-0 place-items-center rounded-lg transition-colors", on ? "bg-violet-400/20 text-violet-300" : "bg-white/5 text-muted-foreground")}>
          <CarFrontIcon className="size-5" />
        </span>
        <span className="flex-1">
          <span className="block font-semibold">We&apos;re keeping the car</span>
          <span className="block text-sm text-muted-foreground">For jobs that take more than a day.</span>
        </span>
        <Switch name="keeping" checked={on} onCheckedChange={setOn} disabled={disabled} aria-label="We're keeping the car" />
      </label>
      <div className={cn("grid transition-[grid-template-rows,opacity] duration-300 ease-[var(--ease-out)]", on ? "grid-rows-[1fr] opacity-100" : "grid-rows-[0fr] opacity-0")}>
        <div className="overflow-hidden">
          <label htmlFor="keep_until" className="mt-4 mb-2 block text-sm font-medium">
            Expected to be done by
          </label>
          <Input
            id="keep_until"
            name="keep_until"
            type="date"
            min={today}
            defaultValue={defaultDate ?? ""}
            disabled={!on || disabled}
            aria-invalid={error ? true : undefined}
            aria-describedby={error ? "keep_until-error" : undefined}
            className="max-w-56"
          />
          {error && (
            <p id="keep_until-error" className="mt-2 flex items-center gap-1.5 text-sm font-medium text-destructive">
              <CircleAlertIcon className="size-4" /> {error}
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
