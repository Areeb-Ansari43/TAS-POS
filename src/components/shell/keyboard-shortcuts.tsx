"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { KeyboardIcon } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { NAV_ITEMS } from "@/components/shell/nav-items";

const GO: Record<string, string> = Object.fromEntries(
  NAV_ITEMS.filter((n) => n.shortcut).map((n) => [n.shortcut!.split(" ")[1].toLowerCase(), n.href]),
);

const ACTIONS: { keys: string[]; label: string }[] = [
  { keys: ["/"], label: "Search a reg" },
  { keys: ["N"], label: "New job card" },
  { keys: ["?"], label: "Show these shortcuts" },
  { keys: ["Esc"], label: "Close a dialog or leave a box" },
];

function typing(t: EventTarget | null) {
  const el = t as HTMLElement | null;
  return !!el && (/^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName) || el.isContentEditable);
}

/** Keyboard shortcuts for a till with a keyboard: G then a letter to jump, N for a new job, ? for help. */
export function KeyboardShortcuts({ isAdmin }: { isAdmin: boolean }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [pendingG, setPendingG] = useState(false);
  const gTimer = useRef<ReturnType<typeof setTimeout>>(undefined);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey || e.defaultPrevented || typing(e.target)) return;
      if (document.querySelector("[role=dialog]") && e.key !== "?") return;
      const k = e.key.toLowerCase();
      if (pendingG) {
        clearTimeout(gTimer.current);
        setPendingG(false);
        const href = GO[k];
        if (href && (href !== "/settings" || isAdmin)) {
          e.preventDefault();
          router.push(href);
        }
        return;
      }
      if (k === "g") {
        setPendingG(true);
        gTimer.current = setTimeout(() => setPendingG(false), 1200);
      } else if (k === "n") {
        e.preventDefault();
        router.push("/jobs/new");
      } else if (e.key === "?") {
        e.preventDefault();
        setOpen((o) => !o);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [pendingG, isAdmin, router]);

  return (
    <>
      {pendingG && (
        <div role="status" className="animate-pop fixed bottom-6 left-1/2 z-50 -translate-x-1/2 rounded-full border bg-card px-4 py-2 text-sm font-semibold shadow-2xl shadow-black/60 print:hidden">
          Go to… <Kbd>D</Kbd> <Kbd>J</Kbd> <Kbd>I</Kbd> <Kbd>P</Kbd> <Kbd>C</Kbd> <Kbd>V</Kbd> <Kbd>S</Kbd> <Kbd>R</Kbd>
        </div>
      )}
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <KeyboardIcon className="size-5 text-primary" /> Keyboard shortcuts
            </DialogTitle>
            <DialogDescription>For the till keyboard. They don&apos;t fire while you&apos;re typing in a box.</DialogDescription>
          </DialogHeader>
          <div className="grid gap-5">
            <ShortcutList items={ACTIONS} />
            <div>
              <p className="mb-2 text-xs font-semibold tracking-[0.18em] text-muted-foreground uppercase">Go to</p>
              <ShortcutList
                items={NAV_ITEMS.filter((n) => n.shortcut && (!n.adminOnly || isAdmin)).map((n) => ({ keys: n.shortcut!.split(" "), label: n.label }))}
              />
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}

function ShortcutList({ items }: { items: { keys: string[]; label: string }[] }) {
  return (
    <ul className="grid gap-1.5">
      {items.map((s) => (
        <li key={s.label} className="flex items-center justify-between gap-3 rounded-lg px-1 py-1 text-sm">
          <span>{s.label}</span>
          <span className="flex items-center gap-1">
            {s.keys.map((k, i) => (
              <span key={k + i} className="flex items-center gap-1">
                {i > 0 && <span className="text-xs text-muted-foreground">then</span>}
                <Kbd>{k}</Kbd>
              </span>
            ))}
          </span>
        </li>
      ))}
    </ul>
  );
}

export function Kbd({ children }: { children: React.ReactNode }) {
  return <kbd className="inline-grid h-6 min-w-6 place-items-center rounded-md border border-ink/15 border-b-ink/25 bg-ink/5 px-1.5 font-mono text-xs font-semibold">{children}</kbd>;
}
