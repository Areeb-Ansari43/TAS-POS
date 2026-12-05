"use client";

import { useEffect, useSyncExternalStore } from "react";
import { WifiOffIcon } from "lucide-react";
import { toast } from "sonner";
import "@/lib/pwa/install"; // start listening for the install prompt as early as possible

function subscribeOnline(cb: () => void) {
  window.addEventListener("online", cb);
  window.addEventListener("offline", cb);
  return () => {
    window.removeEventListener("online", cb);
    window.removeEventListener("offline", cb);
  };
}

/** Registers the service worker and shows a bar while the connection is down. */
export function PwaProvider() {
  const online = useSyncExternalStore(
    subscribeOnline,
    () => navigator.onLine,
    () => true,
  );

  useEffect(() => {
    if (process.env.NODE_ENV !== "production" || !("serviceWorker" in navigator)) return;
    navigator.serviceWorker.register("/sw.js", { scope: "/", updateViaCache: "none" }).catch((e) => {
      console.warn("[pwa] service worker registration failed", e);
    });
  }, []);

  useEffect(() => {
    const back = () => toast.success("Back online");
    window.addEventListener("online", back);
    return () => window.removeEventListener("online", back);
  }, []);

  if (online) return null;
  return (
    <div
      role="status"
      aria-live="polite"
      className="animate-slide-down fixed inset-x-0 top-0 z-[100] flex items-center justify-center gap-2.5 bg-warning px-4 pt-[max(0.625rem,env(safe-area-inset-top))] pb-2.5 text-sm font-semibold text-black shadow-lg"
    >
      <WifiOffIcon className="size-4 shrink-0" />
      You&apos;re offline. Changes won&apos;t save until the connection is back.
    </div>
  );
}
