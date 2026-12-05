"use client";

import Link from "next/link";
import { ArrowLeftIcon, PrinterIcon } from "lucide-react";
import { Button } from "@/components/ui/button";

export function PrintButton({ backHref, label = "Print" }: { backHref?: string; label?: string }) {
  return (
    <>
      {backHref && (
        <Button asChild variant="ghost" size="lg">
          <Link href={backHref}>
            <ArrowLeftIcon /> Back
          </Link>
        </Button>
      )}
      <Button size="lg" onClick={() => window.print()}>
        <PrinterIcon /> {label}
      </Button>
    </>
  );
}
