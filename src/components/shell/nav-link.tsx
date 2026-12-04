"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/utils";
import type { NavItem } from "./nav-items";
import { NAV_ITEMS } from "./nav-items";

export function SidebarNav({ isAdmin }: { isAdmin: boolean }) {
  const pathname = usePathname();
  const items = NAV_ITEMS.filter((i) => !i.adminOnly || isAdmin);
  return (
    <nav aria-label="Main" className="grid gap-1">
      {items.map((item) => (
        <NavLink key={item.href} item={item} active={item.href === "/" ? pathname === "/" : pathname.startsWith(item.href)} />
      ))}
    </nav>
  );
}

function NavLink({ item, active }: { item: NavItem; active: boolean }) {
  const Icon = item.icon;
  return (
    <Link
      href={item.href}
      aria-current={active ? "page" : undefined}
      className={cn(
        "group relative flex min-h-12 flex-col items-center justify-center gap-1 rounded-xl px-2 text-[11px] font-semibold text-sidebar-foreground/70 transition-colors duration-150 outline-none hover:bg-white/[0.04] hover:text-foreground focus-visible:ring-[3px] focus-visible:ring-ring/50",
        "lg:flex-row lg:justify-start lg:gap-3 lg:px-3.5 lg:text-[15px]",
        active && "bg-white/[0.06] text-foreground hairline-top",
      )}
    >
      <span
        className={cn(
          "absolute top-1/2 left-0 h-6 w-[3px] -translate-y-1/2 rounded-r-full bg-primary opacity-0 shadow-[0_0_12px_var(--primary)] transition-opacity",
          active && "opacity-100",
        )}
      />
      <Icon className={cn("size-5 shrink-0 transition-colors", active ? "text-primary" : "group-hover:text-foreground")} />
      <span className="truncate">{item.label}</span>
    </Link>
  );
}
