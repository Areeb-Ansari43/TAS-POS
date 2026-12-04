"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { SearchIcon } from "lucide-react";
import { normaliseReg } from "@/lib/reg";
import { cn } from "@/lib/utils";

/** Reg-first search styled as a UK number plate. Press "/" anywhere to focus. */
export function PlateSearch({ className }: { className?: string }) {
  const router = useRouter();
  const [value, setValue] = useState("");
  const ref = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (e.key === "/" && !/^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName) && !t.isContentEditable) {
        e.preventDefault();
        ref.current?.focus();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  return (
    <form
      role="search"
      onSubmit={(e) => {
        e.preventDefault();
        const reg = normaliseReg(value);
        if (reg) router.push(`/vehicles?reg=${encodeURIComponent(reg)}`);
      }}
      className={cn(
        "group flex h-12 items-stretch overflow-hidden rounded-lg border-2 border-black/80 bg-plate-yellow shadow-[inset_0_1px_0_rgb(255_255_255/0.5),0_6px_18px_-8px_rgb(247_198_0/0.5)] focus-within:ring-[3px] focus-within:ring-plate-yellow/40",
        className,
      )}
    >
      <div aria-hidden className="grid w-9 place-items-center border-r-2 border-black/15 font-display text-sm font-extrabold text-plate-ink/80">
        UK
      </div>
      <label htmlFor="plate-search" className="sr-only">
        Search by registration
      </label>
      <input
        id="plate-search"
        ref={ref}
        value={value}
        onChange={(e) => setValue(e.target.value.toUpperCase())}
        placeholder="ENTER REG"
        autoComplete="off"
        autoCapitalize="characters"
        spellCheck={false}
        maxLength={12}
        className="w-full min-w-0 bg-transparent px-3 text-center font-display text-2xl font-bold tracking-[0.08em] text-plate-ink uppercase outline-none placeholder:text-plate-ink/35"
      />
      <button
        type="submit"
        aria-label="Search"
        className="grid w-12 place-items-center border-l-2 border-black/15 text-plate-ink/70 transition-colors hover:bg-black/5 hover:text-plate-ink"
      >
        <SearchIcon className="size-5" />
      </button>
    </form>
  );
}
