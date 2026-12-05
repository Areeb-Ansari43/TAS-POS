import type { BusinessSettings } from "@/lib/settings";
import { logoUrl } from "@/lib/settings";
import { cn } from "@/lib/utils";
import { PrintButton } from "./print-button";

/** A white A4 sheet on screen; on paper, just the sheet. */
export function Paper({ children, backHref, className }: { children: React.ReactNode; backHref: string; className?: string }) {
  return (
    <div className="print:m-0">
      <div className="mx-auto mb-4 flex max-w-[210mm] justify-end gap-2 print:hidden">
        <PrintButton backHref={backHref} />
      </div>
      <article
        className={cn(
          "paper mx-auto min-h-[297mm] max-w-[210mm] bg-white p-[14mm] text-[13px] leading-snug text-neutral-900 shadow-2xl print:min-h-0 print:max-w-none print:p-0 print:shadow-none",
          className,
        )}
      >
        {children}
      </article>
    </div>
  );
}

export function Letterhead({ settings, title, number, extra, pill }: { settings: BusinessSettings; title: string; number: string | null; extra?: React.ReactNode; pill?: { text: string; tone: "orange" | "green" | "red" | "grey" } }) {
  const logo = logoUrl(settings.logo_path);
  const name = settings.trading_name ?? settings.business_name;
  const address = [settings.address_line1, settings.address_line2, settings.town, settings.county, settings.postcode].filter(Boolean);
  const pillTone = { orange: "bg-[#F56404]", green: "bg-emerald-600", red: "bg-red-600", grey: "bg-neutral-500" };
  return (
    <header className="relative -mx-[14mm] -mt-[14mm] mb-8 overflow-hidden border-b-[5px] border-[#F56404] bg-[#141414] px-[14mm] py-6 text-white [print-color-adjust:exact] print:mx-0 print:mt-0 print:rounded-xl print:px-6">
      <span aria-hidden className="pointer-events-none absolute inset-y-0 right-0 w-64 bg-[repeating-linear-gradient(115deg,transparent_0_22px,rgb(255_255_255/0.035)_22px_32px)]" />
      <div className="relative flex items-center justify-between gap-8">
        <div className="grid gap-2">
          {logo ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={logo} alt={name} className="h-20 w-auto object-contain object-left" />
          ) : (
            <p className="font-display text-3xl font-black tracking-tight uppercase italic">{name}</p>
          )}
          <p className="text-[11px] text-neutral-400">{address.join(", ")}</p>
          <p className="text-[11px] text-neutral-400">{[settings.phone, settings.email, settings.website].filter(Boolean).join(" · ")}</p>
        </div>
        <div className="grid justify-items-end gap-1 text-right">
          <p className="font-display text-4xl leading-none font-black tracking-tight uppercase italic">{title}</p>
          {number && <p className="font-mono text-base font-bold text-[#F56404]">{number}</p>}
          {pill && <span className={cn("mt-1 rounded-full px-3 py-0.5 text-[10px] font-extrabold tracking-wider text-white uppercase", pillTone[pill.tone])}>{pill.text}</span>}
          {extra && <div className="text-neutral-300">{extra}</div>}
        </div>
      </div>
    </header>
  );
}

export function PlateInk({ reg }: { reg: string }) {
  return (
    <span className="inline-flex items-stretch overflow-hidden rounded-[4px] border-2 border-black bg-[#F7C600] font-display text-lg font-bold tracking-wide text-black [print-color-adjust:exact]">
      <span className="grid w-3.5 place-items-center bg-[#0040A6] text-[6px] font-bold text-white">UK</span>
      <span className="px-2 py-0.5">{reg}</span>
    </span>
  );
}
