"use client";

import Link from "next/link";
import { startTransition, useState } from "react";
import {
  LogOutIcon,
  ShieldCheckIcon,
  SettingsIcon,
  ChevronDownIcon,
} from "lucide-react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { signOutAction } from "@/app/(auth)/login/actions";
import { ThemeMenuItem } from "@/components/shell/theme-toggle";
import {
  InstallAppMenuItem,
  InstallHelpDialog,
} from "@/components/pwa/install-app";

export function UserMenu({
  name,
  email,
  role,
}: {
  name: string;
  email: string;
  role: "admin" | "staff";
}) {
  const initials = name
    .split(/\s+/)
    .map((p) => p[0])
    .slice(0, 2)
    .join("")
    .toUpperCase();
  const [installHelp, setInstallHelp] = useState(false);
  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger className="flex h-12 items-center gap-2.5 rounded-xl px-1.5 pr-3 transition-colors outline-none hover:bg-ink/5 focus-visible:ring-[3px] focus-visible:ring-ring/50 data-[state=open]:bg-ink/5">
          <span className="grid size-9 place-items-center rounded-lg bg-gradient-to-br from-primary to-[#b84800] font-display text-sm font-bold text-white shadow-[inset_0_1px_0_rgb(255_255_255/0.3)]">
            {initials}
          </span>
          <span className="hidden text-left leading-tight md:block">
            <span className="block text-sm font-semibold">{name}</span>
            <span className="block text-xs text-muted-foreground capitalize">
              {role}
            </span>
          </span>
          <ChevronDownIcon className="hidden size-4 text-muted-foreground md:block" />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-64">
          <DropdownMenuLabel>
            <p className="font-semibold">{name}</p>
            <p className="truncate text-xs text-muted-foreground">{email}</p>
          </DropdownMenuLabel>
          <DropdownMenuSeparator />
          <DropdownMenuItem asChild>
            <Link href="/account">
              <ShieldCheckIcon /> Account & security
            </Link>
          </DropdownMenuItem>
          {role === "admin" && (
            <DropdownMenuItem asChild>
              <Link href="/settings">
                <SettingsIcon /> Business settings
              </Link>
            </DropdownMenuItem>
          )}
          <ThemeMenuItem />
          <InstallAppMenuItem onShowHelp={() => setInstallHelp(true)} />
          <DropdownMenuSeparator />
          <DropdownMenuItem
            variant="destructive"
            onSelect={() => startTransition(() => signOutAction())}
          >
            <LogOutIcon /> Sign out
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      <InstallHelpDialog open={installHelp} onOpenChange={setInstallHelp} />
    </>
  );
}
