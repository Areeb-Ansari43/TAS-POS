import { CircleAlertIcon } from "lucide-react";

/** Shown instead of an empty list when the database query itself failed, so a fault never looks like "no data". */
export function LoadError({ what }: { what: string }) {
  return (
    <div role="alert" className="flex items-start gap-3 rounded-2xl border border-destructive/40 bg-destructive/10 p-5 text-sm">
      <CircleAlertIcon className="mt-0.5 size-5 shrink-0 text-destructive" />
      <div className="grid gap-1">
        <p className="font-semibold text-destructive">Couldn&apos;t load {what}</p>
        <p className="text-muted-foreground">The database didn&apos;t answer as expected. Refresh the page; if it keeps happening, the database may be missing an update.</p>
      </div>
    </div>
  );
}
