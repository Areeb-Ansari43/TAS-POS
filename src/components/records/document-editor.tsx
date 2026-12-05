"use client";

import { useEffect, useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { BookOpenIcon, BoxesIcon, CircleAlertIcon, CopyIcon, GaugeIcon, LoaderCircleIcon, PackageIcon, PlusIcon, SaveIcon, SendIcon, Trash2Icon, WrenchIcon } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { NativeSelect } from "@/components/ui/select";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { bpToPercent, formatPence, parsePounds, penceToInput } from "@/lib/money";
import { defaultVatRate, documentTotals, LINE_TYPE_LABELS, lineNetPence, type LineType } from "@/lib/vat";
import type { DocumentLine } from "@/lib/records";
import { cn } from "@/lib/utils";
import type { LinePayload } from "@/lib/document-lines";

export type CatalogItem = {
  id: string;
  name: string;
  type: LineType;
  description: string;
  part_number: string | null;
  quantity: number;
  unit_price_pence: number | null;
  vat_rate_bp: number | null;
};

export type StockPart = { id: string; name: string; part_number: string | null; sell_pence: number; vat_rate_bp: number | null; qty_in_stock: number };

type Row = { key: string; type: LineType; description: string; part_number: string; part_id: string | null; quantity: string; price: string; vat: number };

let seq = 0;
const key = () => `r${++seq}`;

function toRow(l: DocumentLine): Row {
  return {
    key: key(),
    type: l.type,
    description: l.description,
    part_number: l.part_number ?? "",
    part_id: l.part_id ?? null,
    quantity: String(Number(l.quantity)),
    price: penceToInput(l.unit_price_pence),
    vat: l.vat_rate_bp,
  };
}

function parseRow(r: Row): { ok: true; line: LinePayload } | { ok: false } {
  const qty = r.quantity.trim();
  const price = parsePounds(r.price);
  if (!/^\d{1,5}(\.\d{1,2})?$/.test(qty) || Number(qty) <= 0 || price === null) return { ok: false };
  return { ok: true, line: { type: r.type, description: r.description.trim(), part_number: r.part_number.trim() || null, part_id: r.part_id, quantity: qty, unit_price_pence: price, vat_rate_bp: r.vat } };
}

const MOT_FEE_PENCE = 5485; // current maximum fee for a class 4 MOT

type SaveResult = { ok?: boolean; error?: string; data?: { rowErrors?: Record<string, string> } } | null;
export type DocumentAction = (id: string, lines: LinePayload[], notes: string) => Promise<SaveResult>;

const COPY = {
  estimate: {
    issue: "Issue estimate",
    issued: "Estimate issued. Ready for the customer to sign.",
    confirm: (t: string) => `Issue this estimate for ${t}?`,
    confirmText: "It gets an estimate number and can't be edited afterwards. If prices change, start another estimate.",
    help: "Issuing gives it a number and locks the prices. The customer then signs to approve.",
  },
  invoice: {
    issue: "Issue invoice & take payment",
    issued: "Invoice issued. Take the payment.",
    confirm: (t: string) => `Issue this invoice for ${t}?`,
    confirmText: "It gets an invoice number, the job is marked completed, and the prices are locked. Mistakes are fixed by voiding it.",
    help: "Check every line, then issue it. You take the payment on the next screen.",
  },
} as const;

export function DocumentEditor({
  kind,
  saveAction,
  issueAction,
  estimateId,
  initialLines,
  initialNotes,
  catalog,
  stock = [],
  labourRatePence,
  vatRegistered,
  vatRateBp,
}: {
  kind: "estimate" | "invoice";
  saveAction: DocumentAction;
  issueAction: DocumentAction;
  estimateId: string;
  initialLines: DocumentLine[];
  initialNotes: string;
  catalog: CatalogItem[];
  stock?: StockPart[];
  labourRatePence: number;
  vatRegistered: boolean;
  vatRateBp: number;
}) {
  const router = useRouter();
  const [rows, setRows] = useState<Row[]>(() => initialLines.map(toRow));
  const [notes, setNotes] = useState(initialNotes);
  const [dirty, setDirty] = useState(false);
  const [rowErrors, setRowErrors] = useState<Record<string, string>>({});
  const [confirmIssue, setConfirmIssue] = useState(false);
  const [pending, start] = useTransition();
  const text = COPY[kind];

  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  const vatFor = (t: LineType) => defaultVatRate(t, vatRegistered, vatRateBp);
  const vatOptions = useMemo(() => [...new Set([vatRegistered ? vatRateBp : 0, 500, 0])], [vatRegistered, vatRateBp]);

  const edit = (k: string, patch: Partial<Row>) => {
    setRows((rs) => rs.map((r) => (r.key === k ? { ...r, ...patch } : r)));
    setDirty(true);
    setRowErrors({});
  };
  const add = (r: Omit<Row, "key">) => {
    setRows((rs) => [...rs, { ...r, key: key() }]);
    setDirty(true);
  };
  const addType = (type: LineType) =>
    add({
      type,
      description: type === "labour" ? "Labour" : type === "mot" ? "MOT test" : "",
      part_number: "",
      part_id: null,
      quantity: "1",
      price: type === "labour" ? penceToInput(labourRatePence) : type === "mot" ? penceToInput(MOT_FEE_PENCE) : "",
      vat: vatFor(type),
    });
  const addCatalog = (c: CatalogItem) =>
    add({
      type: c.type,
      description: c.description,
      part_number: c.part_number ?? "",
      part_id: null,
      quantity: String(Number(c.quantity)),
      price: penceToInput(c.unit_price_pence ?? (c.type === "labour" ? labourRatePence : 0)),
      vat: c.vat_rate_bp ?? vatFor(c.type),
    });

  const addStock = (p: StockPart) =>
    add({
      type: "part",
      description: p.name,
      part_number: p.part_number ?? "",
      part_id: p.id,
      quantity: "1",
      price: penceToInput(p.sell_pence),
      vat: p.vat_rate_bp ?? vatFor("part"),
    });
  const stockById = useMemo(() => new Map(stock.map((p) => [p.id, p])), [stock]);

  const parsed = rows.map(parseRow);
  const valid = parsed.filter((p): p is { ok: true; line: LinePayload } => p.ok).map((p) => ({ ...p.line, quantity: Number(p.line.quantity) }));
  const totals = documentTotals(valid);
  const invalidCount = parsed.filter((p) => !p.ok).length;

  const payload = () => {
    const errs: Record<string, string> = {};
    const lines: LinePayload[] = [];
    rows.forEach((r, i) => {
      const p = parseRow(r);
      if (!r.description.trim()) errs[i] = "Add a description.";
      else if (!p.ok) errs[i] = "Check the quantity and price.";
      else lines.push(p.line);
    });
    setRowErrors(errs);
    return Object.keys(errs).length ? null : lines;
  };

  const save = (issue: boolean) => {
    const lines = payload();
    if (!lines) {
      toast.error("Check the highlighted lines.");
      return;
    }
    if (issue && !lines.length) {
      toast.error("Add at least one line first.");
      return;
    }
    start(async () => {
      const r = issue ? await issueAction(estimateId, lines, notes) : await saveAction(estimateId, lines, notes);
      if (r?.data?.rowErrors) setRowErrors(r.data.rowErrors);
      if (r?.error) {
        toast.error(r.error);
        return;
      }
      setDirty(false);
      setConfirmIssue(false);
      toast.success(issue ? text.issued : "Draft saved");
      router.refresh();
    });
  };

  return (
    <div className="grid gap-6 xl:grid-cols-[1fr_22rem]">
      <section className="rounded-2xl border bg-card p-4 hairline-top sm:p-6">
        <div className="mb-4 flex flex-wrap items-center gap-2">
          <Button type="button" variant="secondary" onClick={() => addType("labour")}>
            <WrenchIcon /> Labour
          </Button>
          <Button type="button" variant="secondary" onClick={() => addType("part")}>
            <PackageIcon /> Part
          </Button>
          <Button type="button" variant="secondary" onClick={() => addType("mot")}>
            <GaugeIcon /> MOT
          </Button>
          <Button type="button" variant="ghost" onClick={() => addType("other")}>
            <PlusIcon /> Other
          </Button>
          {stock.length > 0 && (
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button type="button" variant="outline" className="ml-auto">
                  <BoxesIcon /> From stock
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="max-h-80 min-w-80 overflow-y-auto">
                <DropdownMenuLabel>Add a part from stock</DropdownMenuLabel>
                {stock.map((p) => (
                  <DropdownMenuItem key={p.id} onSelect={() => addStock(p)} className="min-h-11 justify-between gap-4">
                    <span className="min-w-0">
                      <span className="block truncate">{p.name}</span>
                      <span className={cn("block text-xs", Number(p.qty_in_stock) > 0 ? "text-muted-foreground" : "text-destructive")}>
                        {Number(p.qty_in_stock) > 0 ? `${Number(p.qty_in_stock)} in stock` : "Out of stock"}
                        {p.part_number && ` · ${p.part_number}`}
                      </span>
                    </span>
                    <span className="text-muted-foreground tabular-nums">{formatPence(p.sell_pence)}</span>
                  </DropdownMenuItem>
                ))}
              </DropdownMenuContent>
            </DropdownMenu>
          )}
          {catalog.length > 0 && (
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button type="button" variant="outline" className={stock.length > 0 ? "" : "ml-auto"}>
                  <BookOpenIcon /> Price list
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="max-h-80 min-w-72 overflow-y-auto">
                <DropdownMenuLabel>Add from the price list</DropdownMenuLabel>
                {catalog.map((c) => (
                  <DropdownMenuItem key={c.id} onSelect={() => addCatalog(c)} className="min-h-11 justify-between gap-4">
                    <span>{c.name}</span>
                    <span className="text-muted-foreground tabular-nums">{c.unit_price_pence !== null ? formatPence(c.unit_price_pence) : "Labour rate"}</span>
                  </DropdownMenuItem>
                ))}
              </DropdownMenuContent>
            </DropdownMenu>
          )}
        </div>

        {!rows.length ? (
          <div className="rounded-xl border border-dashed border-ink/10 px-4 py-14 text-center">
            <p className="font-semibold">No lines yet</p>
            <p className="mt-1 text-sm text-muted-foreground">Add labour, parts or an MOT with the buttons above. Labour uses your rate of {formatPence(labourRatePence)}/hour.</p>
          </div>
        ) : (
          <ol className="grid gap-3">
            {rows.map((r, i) => {
              const p = parsed[i];
              const net = p.ok ? lineNetPence(Number(p.line.quantity), p.line.unit_price_pence) : null;
              const err = rowErrors[i];
              return (
                <li key={r.key} className={cn("animate-rise grid gap-3 rounded-xl border bg-shade/20 p-3 sm:p-4", err && "animate-shake border-destructive/50")}>
                  <div className="grid grid-cols-[8.5rem_1fr_auto] gap-2">
                    <NativeSelect
                      aria-label="Type"
                      value={r.type}
                      onChange={(e) => {
                        const type = e.target.value as LineType;
                        edit(r.key, { type, vat: vatFor(type) });
                      }}
                    >
                      {Object.entries(LINE_TYPE_LABELS).map(([v, l]) => (
                        <option key={v} value={v}>
                          {l}
                        </option>
                      ))}
                    </NativeSelect>
                    <Input aria-label="Description" value={r.description} onChange={(e) => edit(r.key, { description: e.target.value })} placeholder="Description" aria-invalid={err ? true : undefined} />
                    <div className="flex">
                      <Button type="button" variant="ghost" size="icon" aria-label="Duplicate line" onClick={() => add({ ...r })}>
                        <CopyIcon />
                      </Button>
                      <Button type="button" variant="ghost" size="icon" aria-label="Remove line" className="text-muted-foreground hover:text-destructive" onClick={() => {
                        setRows((rs) => rs.filter((x) => x.key !== r.key));
                        setDirty(true);
                        setRowErrors({});
                      }}>
                        <Trash2Icon />
                      </Button>
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-2 sm:grid-cols-[1fr_6rem_8rem_7rem_7rem] sm:items-center">
                    <Input
                      aria-label="Part number"
                      value={r.part_number}
                      onChange={(e) => edit(r.key, { part_number: e.target.value, part_id: null })}
                      placeholder={r.type === "part" ? "Part number" : "Ref (optional)"}
                      className="col-span-2 font-mono sm:col-span-1"
                    />
                    <label className="grid gap-1 text-xs text-muted-foreground sm:block">
                      <span className="sm:sr-only">{r.type === "labour" ? "Hours" : "Qty"}</span>
                      <Input aria-label={r.type === "labour" ? "Hours" : "Quantity"} value={r.quantity} onChange={(e) => edit(r.key, { quantity: e.target.value })} inputMode="decimal" className="text-right tabular-nums" placeholder={r.type === "labour" ? "Hours" : "Qty"} />
                    </label>
                    <label className="grid gap-1 text-xs text-muted-foreground sm:block">
                      <span className="sm:sr-only">{r.type === "labour" ? "Rate / hour" : "Unit price"}</span>
                      <div className="relative">
                        <span className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-muted-foreground">£</span>
                        <Input aria-label={r.type === "labour" ? "Rate per hour" : "Unit price"} value={r.price} onChange={(e) => edit(r.key, { price: e.target.value })} inputMode="decimal" className="pl-7 text-right tabular-nums" />
                      </div>
                    </label>
                    {vatRegistered ? (
                      <NativeSelect aria-label="VAT rate" value={r.vat} onChange={(e) => edit(r.key, { vat: Number(e.target.value) })} className="tabular-nums">
                        {[...new Set([...vatOptions, r.vat])].map((bp) => (
                          <option key={bp} value={bp}>
                            {bp === 0 && r.type === "mot" ? "No VAT" : `${bpToPercent(bp)}% VAT`}
                          </option>
                        ))}
                      </NativeSelect>
                    ) : (
                      <span className="hidden sm:block" />
                    )}
                    <p className="text-right text-lg font-semibold tabular-nums">{net !== null ? formatPence(net) : "—"}</p>
                  </div>
                  {r.part_id && stockById.get(r.part_id) && (() => {
                    const sp = stockById.get(r.part_id)!;
                    const left = Number(sp.qty_in_stock) - Number(r.quantity || 0);
                    return (
                      <p className={cn("flex items-center gap-1.5 text-xs font-medium", left < 0 ? "text-warning" : "text-muted-foreground")}>
                        <BoxesIcon className="size-3.5" /> From stock · {Number(sp.qty_in_stock)} on the shelf
                        {kind === "invoice" && (left < 0 ? ` · not enough: stock will show ${left}` : ` · ${left} left once issued`)}
                      </p>
                    );
                  })()}
                  {err && (
                    <p className="flex items-center gap-1.5 text-sm font-medium text-destructive">
                      <CircleAlertIcon className="size-4" /> {err}
                    </p>
                  )}
                </li>
              );
            })}
          </ol>
        )}
        <div className="mt-6 grid gap-2">
          <label htmlFor="est-notes" className="text-sm font-medium">
            Notes for the customer
          </label>
          <Textarea
            id="est-notes"
            value={notes}
            onChange={(e) => {
              setNotes(e.target.value);
              setDirty(true);
            }}
            rows={3}
            placeholder="e.g. Prices include fitting. Rear discs measured at 20% wear and will need replacing within 6 months."
          />
        </div>
      </section>

      <aside className="xl:sticky xl:top-28 xl:self-start">
        <div className="rounded-2xl border bg-card p-6 hairline-top">
          <h2 className="mb-4 text-lg font-semibold">Totals</h2>
          <dl className="grid gap-2 text-[15px]">
            <div className="flex justify-between">
              <dt className="text-muted-foreground">Subtotal</dt>
              <dd className="tabular-nums">{formatPence(totals.subtotal)}</dd>
            </div>
            {vatRegistered &&
              totals.vatByRate.map((v) => (
                <div key={v.rateBp} className="flex justify-between">
                  <dt className="text-muted-foreground">{v.rateBp ? `VAT at ${bpToPercent(v.rateBp)}%` : "No VAT"} on {formatPence(v.net)}</dt>
                  <dd className="tabular-nums">{formatPence(v.vat)}</dd>
                </div>
              ))}
            <div className="mt-2 flex items-baseline justify-between border-t pt-3">
              <dt className="font-semibold">Total</dt>
              <dd key={totals.total} className="animate-pop font-display text-4xl font-extrabold tabular-nums text-primary">{formatPence(totals.total)}</dd>
            </div>
          </dl>
          {invalidCount > 0 && <p className="mt-3 text-sm text-warning">{invalidCount === 1 ? "1 line isn't" : `${invalidCount} lines aren't`} counted until its quantity and price are filled in.</p>}
          <div className="mt-6 grid gap-2">
            <Button size="xl" onClick={() => setConfirmIssue(true)} disabled={pending || !rows.length} className="btn-shine h-auto min-h-14 whitespace-normal">
              <SendIcon /> {text.issue}
            </Button>
            <Button size="lg" variant="outline" onClick={() => save(false)} disabled={pending}>
              {pending ? <LoaderCircleIcon className="animate-spin" /> : <SaveIcon />} {dirty ? "Save draft" : "Saved"}
            </Button>
          </div>
          <p className="mt-3 text-xs text-muted-foreground">{text.help}</p>
        </div>
      </aside>

      <Dialog open={confirmIssue} onOpenChange={setConfirmIssue}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{text.confirm(formatPence(totals.total))}</DialogTitle>
            <DialogDescription>{text.confirmText}</DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="ghost" size="lg" onClick={() => setConfirmIssue(false)}>
              Keep editing
            </Button>
            <Button size="lg" disabled={pending} onClick={() => save(true)}>
              {pending ? <LoaderCircleIcon className="animate-spin" /> : <SendIcon />} {kind === "invoice" ? "Issue invoice" : "Issue estimate"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
