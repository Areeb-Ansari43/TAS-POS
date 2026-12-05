"use client";

import Link from "next/link";
import { CheckIcon, ChevronDownIcon, LayersIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { CATEGORY_STYLE } from "@/components/records/job-status";
import { JOB_CATEGORIES, type JobCategory } from "@/lib/jobs";
import { cn } from "@/lib/utils";

/** "Showing: In progress (3) ▾" with a count next to every category. */
export function CategoryMenu({ current, counts, q }: { current: JobCategory | "all"; counts: Record<JobCategory, number>; q: string }) {
  const total = Object.values(counts).reduce((a, b) => a + b, 0);
  const href = (c: string) => {
    const p = new URLSearchParams();
    if (c !== "all") p.set("show", c);
    if (q) p.set("q", q);
    const s = p.toString();
    return s ? `/jobs?${s}` : "/jobs";
  };
  const label = current === "all" ? "All jobs" : JOB_CATEGORIES.find((c) => c.key === current)!.label;
  const count = current === "all" ? total : counts[current];
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="outline" size="lg" className="min-w-60 justify-between gap-3">
          <span className="flex items-center gap-2.5">
            {current === "all" ? <LayersIcon className="text-muted-foreground" /> : <span className={cn("size-2.5 rounded-full", CATEGORY_STYLE[current].dot)} />}
            {label}
          </span>
          <span className="flex items-center gap-2">
            <Count n={count} active />
            <ChevronDownIcon className="text-muted-foreground" />
          </span>
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="min-w-64">
        <Item href={href("all")} selected={current === "all"} label="All jobs" n={total} icon={<LayersIcon className="text-muted-foreground" />} />
        <DropdownMenuSeparator />
        {JOB_CATEGORIES.map((c) => (
          <Item key={c.key} href={href(c.key)} selected={current === c.key} label={c.label} n={counts[c.key]} icon={<span className={cn("size-2.5 rounded-full", CATEGORY_STYLE[c.key].dot)} />} />
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function Item({ href, selected, label, n, icon }: { href: string; selected: boolean; label: string; n: number; icon: React.ReactNode }) {
  return (
    <DropdownMenuItem asChild className="min-h-12 gap-3">
      <Link href={href}>
        <span className="grid w-4 place-items-center">{icon}</span>
        <span className="flex-1 font-medium">{label}</span>
        <Count n={n} active={selected} />
        <CheckIcon className={cn("size-4 text-primary", !selected && "invisible")} />
      </Link>
    </DropdownMenuItem>
  );
}

export function Count({ n, active }: { n: number; active?: boolean }) {
  return (
    <span className={cn("min-w-7 rounded-full px-2 py-0.5 text-center text-xs font-bold tabular-nums", active ? "bg-primary text-primary-foreground" : "bg-white/8 text-muted-foreground")}>
      {n}
    </span>
  );
}
