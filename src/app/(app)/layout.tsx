import { Suspense } from "react";
import Link from "next/link";
import { FlaskConicalIcon } from "lucide-react";
import { Logo, LogoMark } from "@/components/brand/logo";
import { LiveClock } from "@/components/brand/live-clock";
import { SidebarNav } from "@/components/shell/nav-link";
import { PlateSearch } from "@/components/shell/plate-search";
import { UserMenu } from "@/components/shell/user-menu";
import { KeyboardShortcuts } from "@/components/shell/keyboard-shortcuts";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { requireStaff } from "@/lib/auth/session";
import { getSettings } from "@/lib/settings";

export default function AppLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex min-h-dvh">
      <aside className="sticky top-0 flex print:hidden h-dvh w-[88px] shrink-0 flex-col border-r border-sidebar-border bg-sidebar lg:w-64">
        <Link
          href="/"
          className="flex h-20 items-center justify-center border-b border-sidebar-border px-4 lg:justify-start lg:px-5"
          aria-label="The Auto Surgeon — dashboard"
        >
          <LogoMark className="size-12 lg:hidden" />
          <Logo className="hidden w-44 lg:block" priority />
        </Link>
        <div className="flex-1 overflow-y-auto px-2.5 py-4 lg:px-3">
          <Suspense fallback={<NavSkeleton />}>
            <Nav />
          </Suspense>
        </div>
        <div className="hidden border-t border-sidebar-border px-5 pt-4 pb-[max(1rem,env(safe-area-inset-bottom))] lg:block">
          <LiveClock className="text-lg" showDate={false} />
          <p className="text-xs text-muted-foreground">
            Europe/London · press <kbd className="rounded border border-white/15 bg-white/5 px-1 font-mono">?</kbd> for shortcuts
          </p>
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex print:hidden h-20 items-center gap-3 border-b border-white/5 bg-background/80 px-4 backdrop-blur-xl sm:px-6">
          <PlateSearch className="w-full max-w-[19rem]" />
          <div className="ml-auto flex items-center gap-2">
            <Suspense fallback={<Skeleton className="h-12 w-44" />}>
              <TopbarRight />
            </Suspense>
          </div>
        </header>
        <main className="flex-1 px-4 pt-6 pb-[max(1.5rem,env(safe-area-inset-bottom))] sm:px-6 lg:px-8 lg:pt-8">{children}</main>
      </div>
    </div>
  );
}

async function Nav() {
  const staff = await requireStaff();
  return (
    <>
      <SidebarNav isAdmin={staff.role === "admin"} />
      <KeyboardShortcuts isAdmin={staff.role === "admin"} />
    </>
  );
}

async function TopbarRight() {
  const [staff, settings] = await Promise.all([requireStaff(), getSettings()]);
  return (
    <>
      {settings.sumup_sandbox_mode && (
        <Badge variant="warning" className="hidden h-8 px-3 text-[13px] sm:inline-flex">
          <FlaskConicalIcon /> Sandbox payments
        </Badge>
      )}
      <UserMenu name={staff.name} email={staff.email} role={staff.role} />
    </>
  );
}

function NavSkeleton() {
  return (
    <div className="grid gap-2">
      {Array.from({ length: 7 }).map((_, i) => (
        <Skeleton key={i} className="h-12 w-full rounded-xl" />
      ))}
    </div>
  );
}
