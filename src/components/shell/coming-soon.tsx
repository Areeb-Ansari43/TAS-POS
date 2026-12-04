import { CheckIcon, type LucideIcon } from "lucide-react";
import { PageHeader } from "./page-header";

export function ComingSoon({
  title,
  phase,
  icon: Icon,
  description,
  features,
  children,
}: {
  title: string;
  phase: number;
  icon: LucideIcon;
  description: string;
  features: string[];
  children?: React.ReactNode;
}) {
  return (
    <div className="animate-rise">
      <PageHeader eyebrow={`Arrives in phase ${phase}`} title={title} description={description} />
      {children}
      <div className="relative overflow-hidden rounded-2xl border bg-card p-8 hairline-top sm:p-10">
        <div className="pointer-events-none absolute -top-24 -right-24 size-72 rounded-full bg-[radial-gradient(closest-side,color-mix(in_oklab,var(--primary)_18%,transparent),transparent)]" />
        <div className="relative grid gap-8 md:grid-cols-[auto_1fr] md:items-start">
          <div className="grid size-16 place-items-center rounded-2xl border border-primary/30 bg-primary/10 text-primary">
            <Icon className="size-8" />
          </div>
          <div>
            <h2 className="text-lg font-semibold">What this screen will do</h2>
            <ul className="mt-4 grid gap-3 sm:grid-cols-2">
              {features.map((f) => (
                <li key={f} className="flex items-start gap-2.5 text-[15px] text-muted-foreground">
                  <CheckIcon className="mt-0.5 size-4 shrink-0 text-primary" />
                  {f}
                </li>
              ))}
            </ul>
          </div>
        </div>
      </div>
    </div>
  );
}
