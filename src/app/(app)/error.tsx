"use client";

import { useEffect } from "react";
import { RotateCwIcon, TriangleAlertIcon } from "lucide-react";
import { Button } from "@/components/ui/button";

export default function AppError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => {
    console.error(error);
  }, [error]);
  return (
    <div className="mx-auto mt-16 max-w-md rounded-2xl border bg-card p-8 text-center hairline-top animate-rise">
      <TriangleAlertIcon className="mx-auto size-10 text-warning" />
      <h1 className="mt-4 text-xl font-semibold">Something went wrong loading this page</h1>
      <p className="mt-2 text-sm text-muted-foreground">
        Check the internet connection and try again. If it keeps happening, tell the owner
        {error.digest ? (
          <>
            {" "}and quote <span className="font-mono text-foreground">{error.digest}</span>
          </>
        ) : null}
        .
      </p>
      <Button onClick={reset} size="lg" className="mt-6">
        <RotateCwIcon /> Try again
      </Button>
    </div>
  );
}
