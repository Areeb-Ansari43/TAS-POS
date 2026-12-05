import Image from "next/image";
import { cn } from "@/lib/utils";

/** Full lockup: emblem + "THE AUTO SURGEON" wordmark (white text on dark, dark text in light mode). */
export function Logo({ className, priority }: { className?: string; priority?: boolean }) {
  return (
    <>
      <Image
        src="/brand/logo.png"
        alt="The Auto Surgeon"
        width={823}
        height={335}
        priority={priority}
        className={cn("dark-only h-auto w-56 select-none", className)}
        draggable={false}
      />
      {/* Same lockup with dark lettering, for light mode. */}
      <Image
        src="/brand/logo-dark.png"
        alt=""
        aria-hidden
        width={823}
        height={335}
        className={cn("light-only h-auto w-56 select-none", className)}
        draggable={false}
      />
    </>
  );
}

/** Round emblem only, for tight spaces. */
export function LogoMark({ className }: { className?: string }) {
  return (
    <Image
      src="/brand/mark.png"
      alt="The Auto Surgeon"
      width={335}
      height={335}
      className={cn("size-10 select-none", className)}
      draggable={false}
    />
  );
}
