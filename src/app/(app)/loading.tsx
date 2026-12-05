import { Skeleton } from "@/components/ui/skeleton";

/** Shown while a page's first data loads. */
export default function Loading() {
  return (
    <div aria-busy="true" aria-label="Loading" className="animate-fade">
      <Skeleton className="h-3 w-24" />
      <Skeleton className="mt-3 h-10 w-64" />
      <Skeleton className="mt-3 h-4 w-full max-w-lg" />
      <div className="mt-8 grid gap-4 sm:grid-cols-3">
        {Array.from({ length: 3 }).map((_, i) => (
          <Skeleton key={i} className="h-28 rounded-2xl" style={{ animationDelay: `${i * 80}ms` }} />
        ))}
      </div>
      <Skeleton className="mt-6 h-[40vh] rounded-2xl" />
    </div>
  );
}
