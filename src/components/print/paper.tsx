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

export function Letterhead({ settings, title, number, extra }: { settings: BusinessSettings; title: string; number: string | null; extra?: React.ReactNode }) {
  const logo = logoUrl(settings.logo_path);
  const address = [settings.address_line1, settings.address_line2, settings.town, settings.county, settings.postcode].filter(Boolean);
  return (
    <header className="mb-7 flex items-start justify-between gap-8 border-b-4 border-[#F56404] pb-5">
      <div className="grid gap-1">
        {logo ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={logo} alt={settings.business_name} className="mb-2 h-16 w-auto rounded-lg bg-neutral-900 object-contain object-left p-2 [print-color-adjust:exact]" />
        ) : (
          <p className="text-2xl font-black tracking-tight uppercase italic">{settings.trading_name ?? settings.business_name}</p>
        )}
        <p className="text-neutral-600">{address.join(", ")}</p>
        <p className="text-neutral-600">{[settings.phone, settings.email, settings.website].filter(Boolean).join(" · ")}</p>
        {settings.vat_registered && settings.vat_number && <p className="text-neutral-600">VAT reg. {settings.vat_number}</p>}
      </div>
      <div className="text-right">
        <p className="text-3xl font-black tracking-tight uppercase">{title}</p>
        {number && <p className="mt-1 font-mono text-base font-semibold">{number}</p>}
        {extra}
      </div>
    </header>
  );
}

export function PlateInk({ reg }: { reg: string }) {
  return <span className="inline-block rounded-[4px] border-2 border-black bg-[#F7C600] px-2 py-0.5 font-display text-lg font-bold tracking-wide text-black print:[print-color-adjust:exact]">{reg}</span>;
}
