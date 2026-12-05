-- Parts stock.
--
-- * parts: what's on the shelf, with cost and selling price and a low-stock level.
-- * stock_movements: every change to a part's quantity, append-only. The
--   quantity on parts is only ever changed by a movement (never typed in).
-- * Invoice lines can point at a part. When an invoice is issued, the parts on
--   it come off stock ("sold"); if that invoice is voided they go back
--   ("returned"). Estimates never touch stock.
-- * Stock can go below zero (the till must never refuse a sale because the
--   count was wrong); the stock page shows it so someone recounts.
-- Staff read everything; all writes go through the functions below.

create table if not exists public.parts (
  id               uuid primary key default gen_random_uuid(),
  name             text not null check (length(trim(name)) between 1 and 120),
  part_number      text check (part_number is null or length(part_number) <= 60),
  supplier         text check (supplier is null or length(supplier) <= 120),
  location         text check (location is null or length(location) <= 60),
  cost_pence       integer check (cost_pence is null or cost_pence between 0 and 10000000),
  sell_pence       integer not null default 0 check (sell_pence between 0 and 10000000),
  vat_rate_bp      integer check (vat_rate_bp is null or vat_rate_bp between 0 and 10000),
  qty_in_stock     numeric(10, 2) not null default 0,
  low_stock_at     numeric(10, 2) not null default 0 check (low_stock_at >= 0),
  active           boolean not null default true,
  created_by       uuid references auth.users (id) default auth.uid(),
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now()
);
create unique index if not exists parts_part_number_key on public.parts (upper(part_number)) where part_number is not null and active;
create index if not exists parts_name_idx on public.parts (lower(name));

create table if not exists public.stock_movements (
  id           bigint generated always as identity primary key,
  part_id      uuid not null references public.parts (id),
  change       numeric(10, 2) not null check (change <> 0),
  reason       text not null check (reason in ('opening', 'received', 'sold', 'returned', 'adjustment', 'count')),
  invoice_id   uuid references public.invoices (id),
  note         text check (note is null or length(note) <= 300),
  qty_after    numeric(10, 2),
  created_by   uuid references auth.users (id),
  created_at   timestamptz not null default now()
);
create index if not exists stock_movements_part_idx on public.stock_movements (part_id, created_at desc);
create index if not exists stock_movements_invoice_idx on public.stock_movements (invoice_id);

alter table public.invoice_lines add column if not exists part_id uuid references public.parts (id);

-- ---- Access: read for staff, writes only through the functions -----------
alter table public.parts enable row level security;
alter table public.stock_movements enable row level security;
drop policy if exists "staff read parts" on public.parts;
create policy "staff read parts" on public.parts for select to authenticated using (public.is_staff());
drop policy if exists "staff read stock movements" on public.stock_movements;
create policy "staff read stock movements" on public.stock_movements for select to authenticated using (public.is_staff());
revoke insert, update, delete on public.parts, public.stock_movements from authenticated, anon;
grant select on public.parts, public.stock_movements to authenticated;
grant all on public.parts, public.stock_movements to service_role;

drop trigger if exists parts_updated_at on public.parts;
create trigger parts_updated_at before update on public.parts
  for each row execute function public.set_updated_at();

-- Movements are history: never edited or deleted.
create or replace function public.stock_movements_append_only()
returns trigger language plpgsql set search_path = '' as $$
begin
  raise exception 'Stock history can''t be changed. Record an adjustment instead';
end;
$$;
drop trigger if exists stock_movements_no_update on public.stock_movements;
create trigger stock_movements_no_update before update or delete on public.stock_movements
  for each row execute function public.stock_movements_append_only();

-- Each movement moves the quantity on the part, and remembers the result.
create or replace function public.stock_movements_apply()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  update public.parts set qty_in_stock = qty_in_stock + new.change where id = new.part_id
  returning qty_in_stock into new.qty_after;
  if not found then
    raise exception 'Part not found';
  end if;
  return new;
end;
$$;
drop trigger if exists stock_movements_apply on public.stock_movements;
create trigger stock_movements_apply before insert on public.stock_movements
  for each row execute function public.stock_movements_apply();

-- ---- Linking invoice lines to parts ---------------------------------------
-- Lines copied from an estimate (or typed with a known part number) are linked
-- by part number when they arrive without a part.
create or replace function public.invoice_lines_link_part()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.part_id is null and new.part_number is not null and new.type = 'part' then
    select id into new.part_id from public.parts
     where active and part_number is not null and upper(part_number) = upper(trim(new.part_number))
     limit 1;
  end if;
  return new;
end;
$$;
drop trigger if exists invoice_lines_link_part on public.invoice_lines;
create trigger invoice_lines_link_part before insert on public.invoice_lines
  for each row execute function public.invoice_lines_link_part();

-- ---- Stock follows the invoice --------------------------------------------
create or replace function public.invoices_move_stock()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.kind <> 'invoice' or new.status = old.status then
    return new;
  end if;
  if old.status = 'draft' and new.status not in ('draft', 'void') then
    insert into public.stock_movements (part_id, change, reason, invoice_id, note, created_by)
    select l.part_id, -sum(l.quantity), 'sold', new.id, new.invoice_number, auth.uid()
      from public.invoice_lines l
     where l.invoice_id = new.id and l.part_id is not null
     group by l.part_id
    having sum(l.quantity) <> 0;
  elsif new.status = 'void' and old.status <> 'draft' then
    insert into public.stock_movements (part_id, change, reason, invoice_id, note, created_by)
    select m.part_id, -sum(m.change), 'returned', new.id, new.invoice_number || ' voided', auth.uid()
      from public.stock_movements m
     where m.invoice_id = new.id
     group by m.part_id
    having sum(m.change) <> 0;
  end if;
  return new;
end;
$$;
drop trigger if exists invoices_move_stock on public.invoices;
create trigger invoices_move_stock after update of status on public.invoices
  for each row execute function public.invoices_move_stock();

-- ---- Staff functions ------------------------------------------------------
-- Add or edit a part. A new part can start with an opening quantity.
create or replace function public.save_part(p jsonb)
returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_id uuid := nullif(p ->> 'id', '')::uuid;
  v_name text := trim(coalesce(p ->> 'name', ''));
  v_pn text := nullif(upper(trim(coalesce(p ->> 'part_number', ''))), '');
  v_open numeric := coalesce(nullif(p ->> 'opening_qty', '')::numeric, 0);
begin
  if not public.is_staff() then
    raise exception 'Sign in to manage stock';
  end if;
  if v_name = '' then
    raise exception 'Give the part a name';
  end if;
  if v_pn is not null and exists (
    select 1 from public.parts where active and upper(part_number) = v_pn and id is distinct from v_id
  ) then
    raise exception 'Another part already has the part number %', v_pn;
  end if;
  if v_open < 0 or v_open > 100000 then
    raise exception 'Check the opening quantity';
  end if;

  if v_id is null then
    insert into public.parts (name, part_number, supplier, location, cost_pence, sell_pence, vat_rate_bp, low_stock_at)
    values (v_name, v_pn, nullif(trim(p ->> 'supplier'), ''), nullif(trim(p ->> 'location'), ''),
            nullif(p ->> 'cost_pence', '')::integer, coalesce(nullif(p ->> 'sell_pence', '')::integer, 0),
            nullif(p ->> 'vat_rate_bp', '')::integer, coalesce(nullif(p ->> 'low_stock_at', '')::numeric, 0))
    returning id into v_id;
    if v_open > 0 then
      insert into public.stock_movements (part_id, change, reason, note, created_by)
      values (v_id, v_open, 'opening', 'Opening stock', auth.uid());
    end if;
  else
    update public.parts
       set name = v_name,
           part_number = v_pn,
           supplier = nullif(trim(p ->> 'supplier'), ''),
           location = nullif(trim(p ->> 'location'), ''),
           cost_pence = nullif(p ->> 'cost_pence', '')::integer,
           sell_pence = coalesce(nullif(p ->> 'sell_pence', '')::integer, 0),
           vat_rate_bp = nullif(p ->> 'vat_rate_bp', '')::integer,
           low_stock_at = coalesce(nullif(p ->> 'low_stock_at', '')::numeric, 0),
           active = coalesce((p ->> 'active')::boolean, active)
     where id = v_id;
    if not found then
      raise exception 'Part not found';
    end if;
  end if;
  return v_id;
end;
$$;

-- Goods in, a correction, or a full count (p_qty is then the number counted).
create or replace function public.adjust_stock(p_part_id uuid, p_reason text, p_qty numeric, p_note text default null)
returns numeric
language plpgsql security definer set search_path = '' as $$
declare
  v_current numeric;
  v_change numeric;
  v_after numeric;
begin
  if not public.is_staff() then
    raise exception 'Sign in to manage stock';
  end if;
  select qty_in_stock into v_current from public.parts where id = p_part_id for update;
  if v_current is null then
    raise exception 'Part not found';
  end if;
  if p_qty is null or abs(p_qty) > 100000 or p_qty <> round(p_qty, 2) then
    raise exception 'Check the quantity';
  end if;
  if p_reason = 'received' then
    if p_qty <= 0 then raise exception 'Enter how many came in'; end if;
    v_change := p_qty;
  elsif p_reason = 'adjustment' then
    if p_qty = 0 then raise exception 'Enter how many to add or take off'; end if;
    if length(trim(coalesce(p_note, ''))) = 0 then raise exception 'Say why the stock changed'; end if;
    v_change := p_qty;
  elsif p_reason = 'count' then
    if p_qty < 0 then raise exception 'A count can''t be below zero'; end if;
    v_change := p_qty - v_current;
    if v_change = 0 then
      return v_current;  -- count matches: nothing to record
    end if;
  else
    raise exception 'Unknown stock change';
  end if;
  insert into public.stock_movements (part_id, change, reason, note, created_by)
  values (p_part_id, v_change, p_reason, nullif(trim(p_note), ''), auth.uid())
  returning qty_after into v_after;
  return v_after;
end;
$$;

revoke all on function public.save_part(jsonb) from public, anon;
revoke all on function public.adjust_stock(uuid, text, numeric, text) from public, anon;
grant execute on function public.save_part(jsonb) to authenticated;
grant execute on function public.adjust_stock(uuid, text, numeric, text) to authenticated;
revoke all on function public.stock_movements_apply() from public, anon, authenticated;
revoke all on function public.invoices_move_stock() from public, anon, authenticated;
revoke all on function public.invoice_lines_link_part() from public, anon, authenticated;

-- ---- Lines keep their part link when saved --------------------------------
create or replace function public.save_document_lines(p_invoice_id uuid, p_lines jsonb, p_notes text default null)
returns void
language plpgsql
set search_path = ''
as $$
declare
  v_status public.invoice_status;
  v_kind public.invoice_kind;
  line jsonb;
  pos integer := 0;
begin
  if not public.is_staff() then
    raise exception 'Sign in to edit documents';
  end if;
  select status, kind into v_status, v_kind from public.invoices where id = p_invoice_id;
  if v_status is null then
    raise exception 'Document not found';
  end if;
  if v_status <> 'draft' then
    raise exception 'This % has been issued and is locked', replace(v_kind::text, '_', ' ');
  end if;
  perform 1 from public.invoices where id = p_invoice_id and status = 'draft' for update;
  if not found then
    raise exception 'This % has been issued and is locked', replace(v_kind::text, '_', ' ');
  end if;
  if jsonb_typeof(p_lines) <> 'array' or jsonb_array_length(p_lines) > 200 then
    raise exception 'Too many lines';
  end if;

  delete from public.invoice_lines where invoice_id = p_invoice_id;
  for line in select * from jsonb_array_elements(p_lines) loop
    insert into public.invoice_lines (invoice_id, position, type, description, part_number, part_id,
                                      quantity, unit_price_pence, vat_rate_bp, line_total_pence, vat_pence)
    values (p_invoice_id, pos,
            (line ->> 'type')::public.line_type,
            line ->> 'description',
            nullif(trim(line ->> 'part_number'), ''),
            (select id from public.parts where id = nullif(line ->> 'part_id', '')::uuid),
            (line ->> 'quantity')::numeric,
            (line ->> 'unit_price_pence')::integer,
            (line ->> 'vat_rate_bp')::integer,
            0, 0);
    pos := pos + 1;
  end loop;

  update public.invoices set notes = nullif(trim(p_notes), '') where id = p_invoice_id;
  perform public.recalculate_document(p_invoice_id);
end;
$$;
