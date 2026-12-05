import Link from "next/link";
import { BanknoteIcon, Building2Icon, CreditCardIcon, FileTextIcon, Undo2Icon } from "lucide-react";
import { Section } from "@/components/form/field";
import { CountUp } from "@/components/motion/count-up";
import { EmptyState } from "@/components/records/empty-state";
import { PrintButton } from "@/components/print/print-button";
import { requireStaff } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { formatPence } from "@/lib/money";
import { formatDate, PAYMENT_METHOD_LABELS } from "@/lib/records";
import { loadDayReport, METHOD_OF } from "@/lib/reports";
import { getSettings } from "@/lib/settings";
import { cn } from "@/lib/utils";
import { DayPicker } from "./day-picker";
import { CashCount, type SavedCount } from "./cash-count";

const time = (iso: string | null) => (iso ? new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/London", hour: "2-digit", minute: "2-digit" }).format(new Date(iso)) : "");

export async function ZReport({ day, today }: { day: string; today: string }) {
  await requireStaff();
  const supabase = await createClient();
  const [r, settings, { data: counts }, { data: team }] = await Promise.all([
    loadDayReport(supabase, day),
    getSettings(),
    supabase.from("cash_counts").select("id, counted_pence, float_pence, expected_pence, note, counted_by, created_at").eq("business_day", day).order("created_at", { ascending: false }).limit(5),
    supabase.from("staff_profiles").select("id, name"),
  ]);
  const names = new Map((team ?? []).map((s) => [s.id as string, s.name as string]));
  const latest = (counts?.[0] ?? null) as SavedCount | null;
  const tiles = [
    { key: "card" as const, label: "Card", icon: CreditCardIcon, tone: "text-primary", bar: "bg-primary" },
    { key: "cash" as const, label: "Cash", icon: BanknoteIcon, tone: "text-emerald-400", bar: "bg-emerald-400" },
    { key: "bank_transfer" as const, label: "Bank transfer", icon: Building2Icon, tone: "text-sky-400", bar: "bg-sky-400" },
  ];
  const max = Math.max(1, ...tiles.map((t) => r.byMethod[t.key].net));
  const name = settings.trading_name ?? settings.business_name;

  return (
    <div className="grid gap-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <DayPicker tab="day" day={day} today={today} />
        <div className="print:hidden">
          <PrintButton label="Print Z-report" />
        </div>
      </div>

      {/* Printed heading */}
      <div className="hidden print:block">
        <p className="text-2xl font-black uppercase italic">{name} · Z-report</p>
        <p>{formatDate(day, { weekday: "long", day: "numeric", month: "long", year: "numeric" })}</p>
      </div>

      <section className="relative overflow-hidden rounded-3xl border border-primary/30 bg-gradient-to-br from-primary/20 via-card to-card p-6 sm:p-8">
        <span aria-hidden className="pointer-events-none absolute -top-24 -right-24 size-72 rounded-full bg-primary/20 blur-3xl" />
        <p className="relative text-xs font-bold tracking-[0.18em] text-primary uppercase">Net takings</p>
        <CountUp value={r.net} money className="relative mt-1 block font-display text-6xl font-extrabold italic sm:text-7xl" />
        <p className="relative mt-2 text-sm text-muted-foreground">
          {r.payments.length} {r.payments.length === 1 ? "payment" : "payments"} · {formatPence(r.gross)} taken
          {r.refunded > 0 && ` · ${formatPence(r.refunded)} refunded`}
          {r.failedCard > 0 && ` · ${r.failedCard} declined or cancelled card ${r.failedCard === 1 ? "attempt" : "attempts"}`}
        </p>
      </section>

      <ul className="grid gap-3 sm:grid-cols-3">
        {tiles.map((t, i) => {
          const m = r.byMethod[t.key];
          return (
            <li key={t.key} className="animate-rise rounded-2xl border bg-card p-5 hairline-top" style={{ animationDelay: `${80 + i * 60}ms` }}>
              <p className="flex items-center gap-2 text-sm font-semibold text-muted-foreground">
                <t.icon className={cn("size-4", t.tone)} /> {t.label}
                <span className="ml-auto text-xs tabular-nums">{m.count}</span>
              </p>
              <CountUp value={m.net} money className="mt-2 block font-display text-3xl font-extrabold" />
              {m.refunds > 0 && (
                <p className="mt-0.5 text-xs text-muted-foreground tabular-nums">
                  {formatPence(m.gross)} taken − {formatPence(m.refunds)} refunded
                </p>
              )}
              <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-white/8">
                <div className={cn("h-full rounded-full transition-[width] duration-700", t.bar)} style={{ width: `${Math.max(0, (m.net / max) * 100)}%` }} />
              </div>
            </li>
          );
        })}
      </ul>

      <div className="grid gap-6 xl:grid-cols-[1fr_1.1fr]">
        <Section title="Cash drawer" description="Count the drawer at closing. The till works out what should be there: the float plus cash taken, less cash refunds.">
          <CashCount day={day} cashNet={r.byMethod.cash.net} latest={latest} countedBy={latest ? (names.get(latest.counted_by) ?? null) : null} />
          {(counts ?? []).length > 1 && (
            <details className="mt-4 text-sm">
              <summary className="cursor-pointer text-muted-foreground hover:text-foreground">Earlier counts today ({(counts ?? []).length - 1})</summary>
              <ul className="mt-2 grid gap-1">
                {(counts ?? []).slice(1).map((c) => (
                  <li key={c.id} className="flex justify-between gap-3 text-muted-foreground tabular-nums">
                    <span>
                      {time(c.created_at)} · {names.get(c.counted_by) ?? "Staff"}
                    </span>
                    <span>
                      {formatPence(c.counted_pence)} counted ({c.counted_pence - c.expected_pence >= 0 ? "+" : "−"}
                      {formatPence(Math.abs(c.counted_pence - c.expected_pence))})
                    </span>
                  </li>
                ))}
              </ul>
            </details>
          )}
        </Section>

        <Section title="Invoices">
          <dl className="grid grid-cols-2 gap-3">
            {[
              ["Issued", `${r.issued.count}`, formatPence(r.issued.total)],
              ["VAT on those", "", formatPence(r.issued.vat)],
              ["Voided", `${r.voided.count}`, formatPence(r.voided.total)],
              ["Still owed (all days)", `${r.owedNow.count}`, formatPence(r.owedNow.total)],
            ].map(([k, n, v]) => (
              <div key={k} className="rounded-xl border bg-black/20 p-3.5">
                <dt className="text-xs font-semibold text-muted-foreground">
                  {k}
                  {n && <span className="ml-1 tabular-nums">· {n}</span>}
                </dt>
                <dd className="mt-1 font-display text-2xl font-extrabold tabular-nums">{v}</dd>
              </div>
            ))}
          </dl>
          <Link href="/reports?tab=unpaid" className="mt-3 inline-block text-sm font-semibold text-primary hover:underline print:hidden">
            See unpaid invoices
          </Link>
        </Section>
      </div>

      <Section title="Payments">
        {!r.payments.length && !r.refunds.length ? (
          <EmptyState icon={BanknoteIcon} title="No money in" description={day === today ? "Payments taken today show up here as they happen." : "Nothing was taken on this day."} className="py-8" />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[560px] text-sm">
              <thead>
                <tr className="border-b text-left text-xs tracking-wider text-muted-foreground uppercase">
                  <th className="py-2 pr-3 font-semibold">Time</th>
                  <th className="py-2 pr-3 font-semibold">Invoice</th>
                  <th className="py-2 pr-3 font-semibold">Reg</th>
                  <th className="py-2 pr-3 font-semibold">Method</th>
                  <th className="py-2 text-right font-semibold">Amount</th>
                </tr>
              </thead>
              <tbody>
                {r.payments.map((p) => (
                  <tr key={p.id} className="border-b border-white/5">
                    <td className="py-2.5 pr-3 tabular-nums">{time(p.paid_at)}</td>
                    <td className="py-2.5 pr-3">
                      {p.invoice ? (
                        <Link href={`/invoices/${p.invoice.id}`} className="font-mono font-semibold hover:text-primary">
                          {p.invoice.invoice_number}
                        </Link>
                      ) : (
                        "—"
                      )}
                    </td>
                    <td className="py-2.5 pr-3 font-mono">{p.reg}</td>
                    <td className="py-2.5 pr-3">
                      {PAYMENT_METHOD_LABELS[p.method]}
                      {p.card_type && <span className="text-muted-foreground"> · {p.card_type} {p.last_4 && `•••• ${p.last_4}`}</span>}
                    </td>
                    <td className="py-2.5 text-right font-semibold tabular-nums">{formatPence(p.amount_pence)}</td>
                  </tr>
                ))}
                {r.refunds.map((x) => (
                  <tr key={x.id} className="border-b border-white/5 text-destructive">
                    <td className="py-2.5 pr-3 tabular-nums">{time(x.completed_at)}</td>
                    <td className="py-2.5 pr-3 font-mono">{x.payment?.invoice?.invoice_number ?? "—"}</td>
                    <td className="py-2.5 pr-3 font-mono">{x.payment?.reg ?? ""}</td>
                    <td className="py-2.5 pr-3">
                      <Undo2Icon className="mr-1 inline size-3.5" /> Refund · {x.method ? PAYMENT_METHOD_LABELS[x.method] : ""}
                      {x.method && METHOD_OF[x.method] === "cash" && <span className="text-muted-foreground"> (from the drawer)</span>}
                    </td>
                    <td className="py-2.5 text-right font-semibold tabular-nums">−{formatPence(x.amount_pence)}</td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="font-bold">
                  <td colSpan={4} className="pt-3">
                    Net
                  </td>
                  <td className="pt-3 text-right tabular-nums">{formatPence(r.net)}</td>
                </tr>
              </tfoot>
            </table>
          </div>
        )}
      </Section>
      <p className="hidden text-xs print:block">
        <FileTextIcon className="mr-1 inline size-3" /> Printed {formatDate(new Date().toISOString(), { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" })}
      </p>
    </div>
  );
}
