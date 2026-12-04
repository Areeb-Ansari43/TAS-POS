import type { Metadata } from "next";
import { Suspense } from "react";
import { CarFrontIcon } from "lucide-react";
import { ComingSoon } from "@/components/shell/coming-soon";
import { Plate } from "@/components/brand/plate";
import { normaliseReg } from "@/lib/reg";

export const metadata: Metadata = { title: "Vehicles" };

export default function VehiclesPage({ searchParams }: { searchParams: Promise<{ reg?: string }> }) {
  return (
    <ComingSoon
      title="Vehicles"
      phase={2}
      icon={CarFrontIcon}
      description="Type a reg and see the car, its owner and its full history."
      features={[
        "Instant lookup from the number plate bar",
        "Make, model, colour, year, VIN and last mileage",
        "Every job, invoice and payment for that reg",
        "Private, foreign and trade plates supported",
      ]}
    >
      <Suspense>
        <SearchedReg searchParams={searchParams} />
      </Suspense>
    </ComingSoon>
  );
}

async function SearchedReg({ searchParams }: { searchParams: Promise<{ reg?: string }> }) {
  const reg = normaliseReg((await searchParams).reg ?? "");
  if (!reg) return null;
  return (
    <div className="mb-6 flex flex-wrap items-center gap-4 rounded-2xl border bg-card p-5 hairline-top">
      <Plate reg={reg} size="lg" />
      <p className="text-[15px] text-muted-foreground">
        Vehicle search goes live in phase 2. Your search was kept as <span className="font-mono text-foreground">{reg}</span>.
      </p>
    </div>
  );
}
