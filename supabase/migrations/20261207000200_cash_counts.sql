-- End-of-day cash counts for the Z-report.
--
-- At closing, staff count the cash drawer and save the figure. The report
-- compares it with the cash the system expects (cash taken less cash refunds,
-- plus the opening float). Counts are append-only: a recount adds a new row and
-- the latest one for the day is the one shown. Safe to run more than once.

create table if not exists public.cash_counts (
  id               uuid primary key default gen_random_uuid(),
  business_day     date not null,
  counted_pence    integer not null check (counted_pence between 0 and 100000000),
  float_pence      integer not null default 0 check (float_pence between 0 and 10000000),
  expected_pence   integer not null check (expected_pence between -100000000 and 100000000),
  note             text check (note is null or length(note) <= 500),
  counted_by       uuid not null default auth.uid() references auth.users (id),
  created_at       timestamptz not null default now()
);
create index if not exists cash_counts_day_idx on public.cash_counts (business_day, created_at desc);

alter table public.cash_counts enable row level security;
drop policy if exists "staff read cash counts" on public.cash_counts;
create policy "staff read cash counts" on public.cash_counts for select to authenticated using (public.is_staff());
drop policy if exists "staff add cash counts" on public.cash_counts;
create policy "staff add cash counts" on public.cash_counts for insert to authenticated
  with check (public.is_staff() and counted_by = auth.uid() and business_day <= (now() at time zone 'Europe/London')::date);

-- Append-only, like the audit log.
revoke update, delete on public.cash_counts from authenticated;
grant select, insert on public.cash_counts to authenticated;
grant all on public.cash_counts to service_role;

create or replace function public.cash_counts_append_only()
returns trigger language plpgsql set search_path = '' as $$
begin
  raise exception 'Cash counts can''t be changed. Save a new count instead';
end;
$$;
drop trigger if exists cash_counts_no_update on public.cash_counts;
create trigger cash_counts_no_update before update or delete on public.cash_counts
  for each row execute function public.cash_counts_append_only();
