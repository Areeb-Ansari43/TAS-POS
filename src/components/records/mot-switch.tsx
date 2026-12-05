"use client";

import { useState } from "react";
import { ClipboardCheckIcon } from "lucide-react";
import { Switch } from "@/components/ui/switch";
import { cn } from "@/lib/utils";

/** "This is an MOT" switch. MOT jobs get a result form and show in the vehicle's MOT section. */
export function MotSwitch({ defaultOn = false, disabled }: { defaultOn?: boolean; disabled?: boolean }) {
  const [on, setOn] = useState(defaultOn);
  return (
    <label className={cn("flex cursor-pointer items-center gap-3 rounded-xl border p-4 transition-colors duration-300", on ? "border-emerald-400/40 bg-emerald-400/8" : "bg-black/20")}>
      <span className={cn("grid size-10 shrink-0 place-items-center rounded-lg transition-colors", on ? "bg-emerald-400/20 text-emerald-300" : "bg-white/5 text-muted-foreground")}>
        <ClipboardCheckIcon className="size-5" />
      </span>
      <span className="flex-1">
        <span className="block font-semibold">This is an MOT</span>
        <span className="block text-sm text-muted-foreground">Record the result on the job card. It shows in the car&apos;s MOT history.</span>
      </span>
      <Switch name="is_mot" checked={on} onCheckedChange={setOn} disabled={disabled} aria-label="This is an MOT" />
    </label>
  );
}
