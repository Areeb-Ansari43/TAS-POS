import { cn } from "@/lib/utils";

export function StepIndicator({ step }: { step: 1 | 2 }) {
  const steps = ["Password", "Email code"];
  return (
    <ol className="mb-8 grid grid-cols-2 gap-2" aria-label="Sign-in steps">
      {steps.map((label, i) => {
        const n = i + 1;
        const state = n < step ? "done" : n === step ? "current" : "todo";
        return (
          <li key={label} aria-current={state === "current" ? "step" : undefined}>
            <div
              className={cn(
                "h-1 rounded-full transition-colors duration-300",
                state === "todo" ? "bg-white/10" : "bg-primary",
                state === "current" && "shadow-[0_0_12px_var(--primary)]",
              )}
            />
            <p
              className={cn(
                "mt-2 text-xs font-semibold tracking-wide uppercase",
                state === "todo" ? "text-muted-foreground/60" : "text-foreground/90",
              )}
            >
              <span className="tabular mr-1.5 text-primary">0{n}</span>
              {label}
            </p>
          </li>
        );
      })}
    </ol>
  );
}
