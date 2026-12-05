"use client";

import { useSyncExternalStore } from "react";
import { DownloadIcon, MonitorDownIcon, PlusSquareIcon, ShareIcon, SquareMenuIcon } from "lucide-react";
import { toast } from "sonner";
import { DropdownMenuItem } from "@/components/ui/dropdown-menu";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { getServerSnapshot, getSnapshot, promptInstall, subscribe, type Platform } from "@/lib/pwa/install";

export function useInstallState() {
  return useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
}

/** "Install app" entry for the user menu. Hidden once the POS is running as an installed app. */
export function InstallAppMenuItem({ onShowHelp }: { onShowHelp: () => void }) {
  const state = useInstallState();
  if (!state || state.installed) return null;
  return (
    <DropdownMenuItem
      onSelect={async () => {
        if (state.canPrompt) {
          if (await promptInstall()) toast.success("Installed. Open The Auto Surgeon from your home screen or dock.");
        } else onShowHelp();
      }}
    >
      <DownloadIcon /> Install app
    </DropdownMenuItem>
  );
}

const STEPS: Record<Platform, { title: string; steps: React.ReactNode[] }> = {
  ios: {
    title: "Add to your iPad or iPhone",
    steps: [
      <>
        Tap the <strong>Share</strong> button <ShareIcon className="inline size-4 align-[-2px] text-primary" /> (top
        right on iPad, bottom of the screen on iPhone).
      </>,
      <>
        Scroll down and tap <strong>Add to Home Screen</strong>{" "}
        <PlusSquareIcon className="inline size-4 align-[-2px] text-primary" />.
      </>,
      <>
        Make sure <strong>Open as Web App</strong> is on, then tap <strong>Add</strong>.
      </>,
      <>Open The Auto Surgeon from your home screen. It runs full screen, with no browser bars.</>,
    ],
  },
  "mac-safari": {
    title: "Add to your Mac's Dock",
    steps: [
      <>
        In the menu bar, choose <strong>File → Add to Dock…</strong>
      </>,
      <>
        Click <strong>Add</strong>. The Auto Surgeon opens in its own window from the Dock and Launchpad.
      </>,
    ],
  },
  android: {
    title: "Install on Android",
    steps: [
      <>
        Tap the <strong>⋮</strong> menu in Chrome <SquareMenuIcon className="inline size-4 align-[-2px] text-primary" />.
      </>,
      <>
        Tap <strong>Install app</strong> (or <strong>Add to Home screen → Install</strong>).
      </>,
      <>Open The Auto Surgeon from your home screen or app drawer.</>,
    ],
  },
  desktop: {
    title: "Install on this computer",
    steps: [
      <>
        In Chrome or Edge, click the install icon <MonitorDownIcon className="inline size-4 align-[-2px] text-primary" />{" "}
        at the right of the address bar.
      </>,
      <>
        Or open the browser menu and choose <strong>Cast, save and share → Install page as app</strong> (Chrome) or{" "}
        <strong>Apps → Install this site as an app</strong> (Edge).
      </>,
      <>It then opens in its own window from the Dock, taskbar or Start menu.</>,
    ],
  },
  firefox: {
    title: "Install with Chrome or Edge",
    steps: [
      <>Firefox can&apos;t install web apps on this computer.</>,
      <>
        Open <strong>pos.theautosurgeon.co.uk</strong> in Chrome, Edge or Safari, sign in, and choose{" "}
        <strong>Install app</strong> from this menu again.
      </>,
    ],
  },
};

export function InstallHelpDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (o: boolean) => void }) {
  const state = useInstallState();
  const platform = state?.platform ?? "desktop";
  const { title, steps } = STEPS[platform];
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>
            Installing puts The Auto Surgeon on your home screen or dock, opening full screen like a normal app.
          </DialogDescription>
        </DialogHeader>
        <ol className="grid gap-3">
          {steps.map((step, i) => (
            <li key={i} className="flex gap-3 rounded-xl border bg-shade/20 p-3.5 text-[15px] leading-snug">
              <span className="grid size-7 shrink-0 place-items-center rounded-lg bg-primary/15 font-display text-sm font-bold text-primary">
                {i + 1}
              </span>
              <span className="pt-0.5">{step}</span>
            </li>
          ))}
        </ol>
        <DialogFooter>
          <Button onClick={() => onOpenChange(false)}>Got it</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

