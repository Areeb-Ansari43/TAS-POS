"use client";

import { useEffect, useId, useRef, useState, useTransition } from "react";
import { CheckIcon, LoaderCircleIcon, SearchIcon, UserPlusIcon, XIcon } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { searchCustomersAction } from "@/app/(app)/customers/actions";
import { cn } from "@/lib/utils";

export type PickedCustomer = { id: string; name: string; phone: string | null; email: string | null; postcode: string | null };

/**
 * Search existing customers by name, phone or email. Picking one sets a hidden
 * customer_id field; "New customer" hands control back to the caller.
 */
export function CustomerPicker({
  value,
  onChange,
  onNew,
  name = "customer_id",
  autoFocus,
}: {
  value: PickedCustomer | null;
  onChange: (c: PickedCustomer | null) => void;
  onNew?: (typed: string) => void;
  name?: string;
  autoFocus?: boolean;
}) {
  const [q, setQ] = useState("");
  const [results, setResults] = useState<PickedCustomer[]>([]);
  const [searched, setSearched] = useState("");
  const [pending, start] = useTransition();
  const [active, setActive] = useState(0);
  const listId = useId();
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);

  useEffect(() => () => clearTimeout(timer.current), []);

  const search = (text: string) => {
    setQ(text);
    clearTimeout(timer.current);
    if (text.trim().length < 2) {
      setResults([]);
      setSearched("");
      return;
    }
    timer.current = setTimeout(() => {
      start(async () => {
        const r = await searchCustomersAction(text);
        setResults(r);
        setSearched(text);
        setActive(0);
      });
    }, 220);
  };

  if (value) {
    return (
      <div className="flex items-center gap-3 rounded-xl border border-primary/40 bg-primary/8 p-3.5">
        <input type="hidden" name={name} value={value.id} />
        <span className="grid size-10 shrink-0 place-items-center rounded-lg bg-primary/15 text-primary">
          <CheckIcon className="size-5" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="truncate font-semibold">{value.name}</p>
          <p className="truncate text-sm text-muted-foreground">{[value.phone, value.email, value.postcode].filter(Boolean).join(" · ") || "No contact details"}</p>
        </div>
        <Button type="button" variant="ghost" size="sm" onClick={() => onChange(null)}>
          <XIcon /> Change
        </Button>
      </div>
    );
  }

  const open = q.trim().length >= 2;
  return (
    <div className="relative">
      <SearchIcon className="pointer-events-none absolute top-6 left-3.5 size-5 -translate-y-1/2 text-muted-foreground" />
      <Input
        value={q}
        onChange={(e) => search(e.target.value)}
        onKeyDown={(e) => {
          if (!open) return;
          if (e.key === "ArrowDown") {
            e.preventDefault();
            setActive((a) => Math.min(a + 1, results.length));
          } else if (e.key === "ArrowUp") {
            e.preventDefault();
            setActive((a) => Math.max(a - 1, 0));
          } else if (e.key === "Enter") {
            e.preventDefault();
            if (results[active]) onChange(results[active]);
            else onNew?.(q);
          }
        }}
        placeholder="Search by name, phone or email"
        className="h-12 pl-11 text-base"
        role="combobox"
        aria-expanded={open}
        aria-controls={listId}
        aria-autocomplete="list"
        autoComplete="off"
        autoFocus={autoFocus}
      />
      {pending && <LoaderCircleIcon className="absolute top-6 right-3.5 size-5 -translate-y-1/2 animate-spin text-muted-foreground" />}
      {open && (
        <ul id={listId} role="listbox" className="mt-2 grid gap-1 rounded-xl border bg-popover p-1.5 shadow-xl">
          {results.map((c, i) => (
            <li key={c.id} role="option" aria-selected={i === active}>
              <button
                type="button"
                onClick={() => onChange(c)}
                onMouseEnter={() => setActive(i)}
                className={cn("flex min-h-12 w-full flex-col items-start justify-center rounded-lg px-3 py-2 text-left", i === active && "bg-accent")}
              >
                <span className="font-semibold">{c.name}</span>
                <span className="text-sm text-muted-foreground">{[c.phone, c.email, c.postcode].filter(Boolean).join(" · ") || "No contact details"}</span>
              </button>
            </li>
          ))}
          {searched === q && !pending && results.length === 0 && <li className="px-3 py-2 text-sm text-muted-foreground">No customers match “{q}”.</li>}
          {onNew && (
            <li role="option" aria-selected={active === results.length}>
              <button
                type="button"
                onClick={() => onNew(q)}
                onMouseEnter={() => setActive(results.length)}
                className={cn("flex min-h-12 w-full items-center gap-2 rounded-lg px-3 text-left font-semibold text-primary", active === results.length && "bg-accent")}
              >
                <UserPlusIcon className="size-4" /> New customer “{q.trim()}”
              </button>
            </li>
          )}
        </ul>
      )}
    </div>
  );
}
