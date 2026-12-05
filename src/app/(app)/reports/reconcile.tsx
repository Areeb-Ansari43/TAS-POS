import Link from "next/link";
import { CheckCircle2Icon, CircleAlertIcon, CircleHelpIcon, GitCompareArrowsIcon, SettingsIcon, XCircleIcon } from "lucide-react";
import { Section } from "@/components/form/field";
import { Button } from "@/components/ui/button";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { EmptyState } from "@/components/records/empty-state";
import { requireStaff } from "@/lib/auth/session";
import { env } from "@/lib/env";
import { createClient } from "@/lib/supabase/server";
import { formatPence } from "@/lib/money";
import { getSettings } from "@/lib/settings";
import { listTransactions, poundsToPence, SumUpError, type HistoryItem } from "@/lib/sumup/client";
import { londonDayBounds, loadDayReport, type DayPayment } from "@/lib/reports";
import { cn } from "@/lib/utils";
import { DayPicker } from "./day-picker";

type Row =
  | { kind: "match"; ours: DayPayment; theirs: HistoryItem }
  | { kind: "amount"; ours: DayPayment; theirs: HistoryItem }
  | { kind: "missing"; ours: DayPayment }
  | { kind: "extra"; theirs: HistoryItem };

const time = (iso: string | null | undefined) => (iso ? new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/London", hour: "2-digit", minute: "2-digit" }).format(new Date(iso)) : "—");

/** Card payments in the till, set against SumUp's own list of transactions for the same day. */
export async function Reconcile({ day, today }: { day: string; today: string }) {
  await requireStaff();
  const settings = await getSettings();
  const sumup = env.sumup;
  if (!sumup.configured || !settings.sumup_merchant_code) {
    return (
      <div className="grid gap-6">
        <DayPicker tab="sumup" day={day} today={today} />
        <EmptyState
          icon={GitCompareArrowsIcon}
          title="SumUp isn't connected yet"
          description="Add the SumUp keys and your merchant code (Settings → Card reader) to check card takings against SumUp."
          action={
            <Button asChild variant="outline">
              <Link href="/settings?tab=reader">
                <SettingsIcon /> Card reader settings
              </Link>
            </Button>
          }
        />
      </div>
    );
  }

  const supabase = await createClient();
  const { start, end } = londonDayBounds(day);
  const report = await loadDayReport(supabase, day);
  const ours = report.payments.filter((p) => p.method === "card_sumup");
  let theirs: HistoryItem[] = [];
  let problem: string | null = null;
  try {
    theirs = (await listTransactions(settings.sumup_merchant_code, start, end)).filter((t) => (t.type ?? "PAYMENT") === "PAYMENT");
  } catch (e) {
    problem = e instanceof SumUpError ? e.message : "SumUp didn't answer. Try again in a minute.";
  }

  const rows: Row[] = [];
  const used = new Set<HistoryItem>();
  for (const p of ours) {
    const t = theirs.find((x) => !used.has(x) && ((p.sumup_transaction_id && x.transaction_id === p.sumup_transaction_id) || (p.sumup_transaction_code && x.transaction_code === p.sumup_transaction_code)));
    if (!t) {
      rows.push({ kind: "missing", ours: p });
      continue;
    }
    used.add(t);
    rows.push({ kind: poundsToPence(t.amount) === p.amount_pence && (t.status === "SUCCESSFUL" || t.status === "REFUNDED") ? "match" : "amount", ours: p, theirs: t });
  }
  for (const t of theirs) if (!used.has(t) && t.status === "SUCCESSFUL") rows.push({ kind: "extra", theirs: t });

  const theirsTotal = theirs.filter((t) => t.status === "SUCCESSFUL" || t.status === "REFUNDED").reduce((a, t) => a + (poundsToPence(t.amount) ?? 0), 0);
  const oursTotal = ours.reduce((a, p) => a + p.amount_pence, 0);
  const issues = rows.filter((r) => r.kind !== "match").length;
  const manual = report.payments.filter((p) => p.method === "card_manual");

  return (
    <div className="grid gap-6">
      <DayPicker tab="sumup" day={day} today={today} />
      {problem ? (
        <Alert variant="destructive">
          <CircleAlertIcon />
          <AlertTitle>Couldn&apos;t get SumUp&apos;s list</AlertTitle>
          <AlertDescription>{problem}</AlertDescription>
        </Alert>
      ) : (
        <section
          className={cn(
            "flex flex-wrap items-center gap-4 rounded-3xl border p-6",
            issues ? "border-warning/40 bg-warning/8" : "border-success/40 bg-success/8",
          )}
        >
          {issues ? <CircleAlertIcon className="size-10 text-warning" /> : <CheckCircle2Icon className="size-10 text-success" />}
          <div className="min-w-0 flex-1">
            <p className="font-display text-2xl font-extrabold uppercase italic">{issues ? `${issues} to look at` : rows.length ? "Everything matches" : "No card payments"}</p>
            <p className="text-sm text-muted-foreground">
              Till {formatPence(oursTotal)} · SumUp {formatPence(theirsTotal)}
              {oursTotal !== theirsTotal && ` · difference ${formatPence(Math.abs(oursTotal - theirsTotal))}`}
            </p>
          </div>
        </section>
      )}

      <Section title="Card payments" description="Matched on SumUp's transaction code. Refunds are checked on the payment they belong to.">
        {!rows.length ? (
          <EmptyState icon={GitCompareArrowsIcon} title="Nothing to compare" description="No card payments in the till or in SumUp on this day." className="py-8" />
        ) : (
          <ul className="grid gap-2">
            {rows.map((r, i) => {
              const style = {
                match: { icon: CheckCircle2Icon, tone: "text-success", text: "Matches SumUp" },
                amount: { icon: CircleAlertIcon, tone: "text-warning", text: "Different amount or status in SumUp" },
                missing: { icon: XCircleIcon, tone: "text-destructive", text: "Not found in SumUp's list" },
                extra: { icon: CircleHelpIcon, tone: "text-warning", text: "In SumUp but not in the till (taken outside the POS?)" },
              }[r.kind];
              const p = "ours" in r ? r.ours : null;
              const t = "theirs" in r ? r.theirs : null;
              return (
                <li key={i} className="animate-rise flex flex-wrap items-center gap-3 rounded-xl border bg-black/20 p-3.5" style={{ animationDelay: `${Math.min(i, 10) * 30}ms` }}>
                  <style.icon className={cn("size-5 shrink-0", style.tone)} />
                  <div className="min-w-0 flex-1">
                    <p className="font-semibold">
                      {p?.invoice ? (
                        <Link href={`/invoices/${p.invoice.id}`} className="font-mono hover:text-primary">
                          {p.invoice.invoice_number}
                        </Link>
                      ) : (
                        <span className="font-mono">{t?.transaction_code ?? "—"}</span>
                      )}
                      {p && <span className="ml-2 font-mono text-muted-foreground">{p.reg}</span>}
                    </p>
                    <p className={cn("text-sm", r.kind === "match" ? "text-muted-foreground" : style.tone)}>
                      {style.text} · {time(p?.paid_at ?? t?.timestamp)}
                      {t?.transaction_code && p && ` · ${t.transaction_code}`}
                    </p>
                  </div>
                  <div className="text-right tabular-nums">
                    {p && <p className="font-semibold">{formatPence(p.amount_pence)}</p>}
                    {t && (r.kind !== "match" || !p) && (
                      <p className="text-sm text-muted-foreground">
                        SumUp {formatPence(poundsToPence(t.amount) ?? 0)} {t.status?.toLowerCase()}
                      </p>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
        {manual.length > 0 && (
          <p className="mt-4 text-sm text-muted-foreground">
            {manual.length} card {manual.length === 1 ? "payment was" : "payments were"} recorded as taken on another terminal ({formatPence(manual.reduce((a, p) => a + p.amount_pence, 0))}). Check those against that machine&apos;s receipts.
          </p>
        )}
      </Section>
    </div>
  );
}
