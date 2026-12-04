import { formatReg } from "@/lib/reg";
import { cn } from "@/lib/utils";

const sizes = {
  sm: "h-7 px-2 text-[15px] rounded-[5px]",
  md: "h-9 px-3 text-xl rounded-md",
  lg: "h-14 px-5 text-4xl rounded-lg",
};

/** A UK rear number plate. The reg is always shown in UK format. */
export function Plate({
  reg,
  size = "md",
  variant = "rear",
  className,
}: {
  reg: string;
  size?: keyof typeof sizes;
  variant?: "rear" | "front";
  className?: string;
}) {
  return (
    <span
      className={cn(
        "inline-flex items-center justify-center border-2 border-black/80 font-display font-bold leading-none tracking-wide text-plate-ink tabular shadow-[inset_0_1px_0_rgb(255_255_255/0.6),0_1px_2px_rgb(0_0_0/0.4)]",
        variant === "rear" ? "bg-plate-yellow" : "bg-plate-white",
        sizes[size],
        className,
      )}
      aria-label={`Registration ${formatReg(reg)}`}
    >
      {formatReg(reg)}
    </span>
  );
}
