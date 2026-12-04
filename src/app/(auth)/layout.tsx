import { ShieldCheckIcon, CreditCardIcon, WrenchIcon } from "lucide-react";
import { Logo } from "@/components/brand/logo";
import { LiveClock } from "@/components/brand/live-clock";

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <main className="relative grid min-h-dvh lg:grid-cols-[1.1fr_1fr]">
      {/* Brand panel */}
      <section
        aria-hidden="true"
        className="relative hidden overflow-hidden border-r border-white/5 bg-carbon lg:flex lg:flex-col"
      >
        {/* ember glow + racing stripes */}
        <div className="pointer-events-none absolute -top-40 -left-40 size-[42rem] rounded-full bg-[radial-gradient(closest-side,color-mix(in_oklab,var(--primary)_30%,transparent),transparent)] blur-2xl" />
        <div className="pointer-events-none absolute -right-24 bottom-0 h-[140%] w-40 rotate-[18deg] bg-gradient-to-b from-primary/0 via-primary/20 to-primary/0" />
        <div className="pointer-events-none absolute -right-4 bottom-0 h-[140%] w-6 rotate-[18deg] bg-gradient-to-b from-primary/0 via-primary/45 to-primary/0" />

        <div className="relative flex flex-1 flex-col justify-between p-12 xl:p-16">
          <Logo priority className="w-72 animate-rise xl:w-80" />

          <div className="max-w-xl">
            <p className="mb-5 inline-flex items-center gap-2 rounded-full border border-primary/30 bg-primary/10 px-3 py-1 text-xs font-bold tracking-[0.18em] text-primary uppercase animate-rise [animation-delay:80ms]">
              <span className="size-1.5 rounded-full bg-primary shadow-[0_0_10px_var(--primary)]" />
              Front desk
            </p>
            <h1 className="font-display text-6xl leading-[0.92] font-extrabold uppercase italic xl:text-7xl animate-rise [animation-delay:140ms]">
              Precision repairs.
              <br />
              <span className="text-primary">Clean payments.</span>
            </h1>
            <ul className="mt-10 grid gap-4 text-[15px] text-muted-foreground animate-rise [animation-delay:220ms]">
              <li className="flex items-center gap-3">
                <WrenchIcon className="size-5 text-primary" /> Job cards, estimates and invoices in one place
              </li>
              <li className="flex items-center gap-3">
                <CreditCardIcon className="size-5 text-primary" /> Card payments straight to the SumUp Solo
              </li>
              <li className="flex items-center gap-3">
                <ShieldCheckIcon className="size-5 text-primary" /> Two-step sign-in on every staff account
              </li>
            </ul>
          </div>

          <LiveClock className="text-2xl text-foreground" />
        </div>
      </section>

      {/* Form panel */}
      <section className="relative flex flex-col items-center justify-center px-5 py-10 sm:px-10">
        <div className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-primary/50 to-transparent lg:hidden" />
        <div className="w-full max-w-[26rem]">
          <Logo priority className="mx-auto mb-10 w-60 lg:hidden" />
          {children}
        </div>
        <p className="mt-10 text-center text-xs text-muted-foreground/70">
          Staff only. Every sign-in is recorded.
        </p>
      </section>
    </main>
  );
}
