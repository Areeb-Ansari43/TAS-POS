import Link from "next/link";
import { ChevronLeftIcon, ChevronRightIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { formatDate } from "@/lib/records";
import { addDays } from "@/lib/reports";

/** Previous / next day arrows and a date box. Works without JavaScript (a plain GET form). */
export function DayPicker({ tab, day, today }: { tab: string; day: string; today: string }) {
  const prev = addDays(day, -1);
  const next = addDays(day, 1);
  return (
    <div className="flex flex-wrap items-center gap-2 print:hidden">
      <Button asChild variant="outline" size="icon" aria-label="Previous day">
        <Link href={`/reports?tab=${tab}&day=${prev}`}>
          <ChevronLeftIcon />
        </Link>
      </Button>
      <form action="/reports" className="flex items-center gap-2">
        <input type="hidden" name="tab" value={tab} />
        <Input type="date" name="day" defaultValue={day} max={today} aria-label="Day" className="h-10 w-44" />
        <Button type="submit" variant="secondary">
          Show
        </Button>
      </form>
      {day < today ? (
        <Button asChild variant="outline" size="icon" aria-label="Next day">
          <Link href={`/reports?tab=${tab}&day=${next}`}>
            <ChevronRightIcon />
          </Link>
        </Button>
      ) : (
        <Button variant="outline" size="icon" aria-label="Next day" disabled>
          <ChevronRightIcon />
        </Button>
      )}
      <span className="ml-1 text-sm font-semibold text-muted-foreground">{day === today ? "Today" : formatDate(day, { weekday: "long", day: "numeric", month: "long", year: "numeric" })}</span>
    </div>
  );
}
