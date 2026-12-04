import Link from "next/link";
import { Button } from "@/components/ui/button";
import { LogoMark } from "@/components/brand/logo";

export default function NotFound() {
  return (
    <main className="grid min-h-dvh place-items-center bg-carbon p-6 text-center">
      <div className="animate-rise">
        <LogoMark className="mx-auto mb-6 size-20" />
        <p className="font-display text-8xl font-extrabold italic text-primary">404</p>
        <h1 className="mt-2 font-display text-3xl font-bold uppercase italic">Nothing on the ramp</h1>
        <p className="mt-2 text-muted-foreground">That page doesn&apos;t exist or has moved.</p>
        <Button asChild size="lg" className="mt-8">
          <Link href="/">Back to the dashboard</Link>
        </Button>
      </div>
    </main>
  );
}
