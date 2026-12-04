-- Phase 2: customers, vehicles, job cards and itemised estimates.
--
-- * Job numbers are taken in the same transaction that creates the job (gap-free).
-- * Job status changes follow a fixed workflow and are recorded in job_events.
-- * Estimates live in public.invoices with kind = 'estimate'. Issuing one recomputes
--   every line and total in the database (integer pence), snapshots the customer,
--   vehicle and business, takes an EST- number and locks it.
-- * A customer's approval (name + signature) can only be added to an issued estimate,
--   once, through approve_estimate().

-- ---------------------------------------------------------------------------
-- Vehicles: details from the DVLA / DVSA MOT lookups
-- ---------------------------------------------------------------------------
alter table public.vehicles
  add column fuel_type        text,
  add column engine_cc        integer check (engine_cc is null or engine_cc between 0 and 20000),
  add column first_registered text check (first_registered is null or first_registered ~ '^\d{4}-\d{2}$'),
  add column tax_status       text,
  add column tax_due_date     date,
  add column mot_status       text,
  add column mot_expiry_date  date,
  add column mot_tests        jsonb not null default '[]'::jsonb check (jsonb_typeof(mot_tests) = 'array'),
  add column looked_up_at     timestamptz,
  add column notes            text;

create index vehicles_reg_prefix_idx on public.vehicles (reg text_pattern_ops);
create index customers_email_idx on public.customers (lower(email));

-- ---------------------------------------------------------------------------
-- Jobs: extra fields, numbering, workflow
-- ---------------------------------------------------------------------------
alter table public.jobs
  add column promised_at     timestamptz,
  add column internal_notes  text,
  add column collected_at    timestamptz,
  add column cancelled_reason text;

alter table public.jobs
  add constraint jobs_cancel_has_reason check (status <> 'cancelled' or cancelled_reason is not null);

-- Every job gets JOB-0001 style numbers from the gap-free counter.
create or replace function public.jobs_assign_number()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  prefix text;
begin
  if new.job_number is null then
    select job_prefix into prefix from public.business_settings where id;
    new.job_number := coalesce(prefix, 'JOB-') || lpad(public.take_document_number('job')::text, 4, '0');
  end if;
  return new;
end;
$$;
revoke all on function public.jobs_assign_number() from public, anon, authenticated;
create trigger jobs_assign_number before insert on public.jobs
  for each row execute function public.jobs_assign_number();

-- Allowed moves between statuses. Kept in one place so the app and database agree.
create or replace function public.job_status_allowed(p_from public.job_status, p_to public.job_status)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select case p_from
    when 'quote'         then p_to in ('approved', 'cancelled')
    when 'approved'      then p_to in ('quote', 'in_progress', 'waiting_parts', 'cancelled')
    when 'in_progress'   then p_to in ('approved', 'waiting_parts', 'ready', 'cancelled')
    when 'waiting_parts' then p_to in ('in_progress', 'cancelled')
    when 'ready'         then p_to in ('in_progress', 'collected')
    when 'collected'     then false
    when 'cancelled'     then p_to = 'quote'
  end;
$$;

create table public.job_events (
  id           bigint generated always as identity primary key,
  job_id       uuid not null references public.jobs (id),
  kind         text not null check (kind in ('created', 'status', 'note', 'estimate_issued', 'estimate_approved', 'estimate_declined')),
  from_status  public.job_status,
  to_status    public.job_status,
  note         text,
  created_by   uuid references auth.users (id),
  created_at   timestamptz not null default now()
);
create index job_events_job_idx on public.job_events (job_id, created_at);

create or replace function public.jobs_guard_status()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    if new.status not in ('quote', 'approved', 'in_progress') then
      raise exception 'A new job starts as a quote, approved or in progress';
    end if;
    insert into public.job_events (job_id, kind, to_status, created_by)
    values (new.id, 'created', new.status, auth.uid());
    return new;
  end if;

  if tg_op = 'DELETE' then
    raise exception 'Job cards are never deleted. Cancel the job instead.';
  end if;

  if new.status is distinct from old.status then
    if not public.job_status_allowed(old.status, new.status) then
      raise exception 'A job can''t go from % to %', replace(old.status::text, '_', ' '), replace(new.status::text, '_', ' ');
    end if;
    if new.status = 'ready' then new.date_ready := coalesce(new.date_ready, now()); end if;
    if new.status = 'collected' then new.collected_at := now(); end if;
    if old.status = 'cancelled' then new.cancelled_reason := null; end if;
    if new.status = 'in_progress' and old.status = 'ready' then new.date_ready := null; end if;
    insert into public.job_events (job_id, kind, from_status, to_status, note, created_by)
    values (new.id, 'status', old.status, new.status,
            case when new.status = 'cancelled' then new.cancelled_reason end, auth.uid());
  end if;
  if old.job_number is distinct from new.job_number then
    raise exception 'Job numbers can''t be changed';
  end if;
  return new;
end;
$$;
revoke all on function public.jobs_guard_status() from public, anon, authenticated;
-- AFTER INSERT so the job row exists for the event's foreign key.
create trigger jobs_guard_status_insert after insert on public.jobs
  for each row execute function public.jobs_guard_status();
create trigger jobs_guard_status_update before update or delete on public.jobs
  for each row execute function public.jobs_guard_status();

-- ---------------------------------------------------------------------------
-- Estimates: approval fields
-- ---------------------------------------------------------------------------
alter table public.invoices
  add column approved_at             timestamptz,
  add column approved_by_name        text,
  add column approval_signature_path text,
  add column approval_recorded_by    uuid references auth.users (id),
  add column declined_at             timestamptz,
  add column decline_reason          text;

alter table public.invoices
  add constraint invoices_approval_only_issued_estimates check (
    (approved_at is null and declined_at is null)
    or (kind = 'estimate' and status <> 'draft')
  ),
  add constraint invoices_approval_complete check (
    approved_at is null or (approved_by_name is not null and length(trim(approved_by_name)) > 0)
  ),
  add constraint invoices_not_both_approved_and_declined check (approved_at is null or declined_at is null);

-- Extend the lock: an approval or decline, once recorded, can't be changed.
create or replace function public.invoices_guard_approval()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if old.approved_at is not null and (
       new.approved_at, new.approved_by_name, new.approval_signature_path, new.declined_at
     ) is distinct from (
       old.approved_at, old.approved_by_name, old.approval_signature_path, old.declined_at
     ) then
    raise exception 'This estimate has already been approved';
  end if;
  if old.declined_at is not null and (new.declined_at, new.approved_at) is distinct from (old.declined_at, old.approved_at) then
    raise exception 'This estimate has already been declined';
  end if;
  return new;
end;
$$;
create trigger invoices_guard_approval before update on public.invoices
  for each row execute function public.invoices_guard_approval();

-- ---------------------------------------------------------------------------
-- Money maths (must match src/lib/vat.ts exactly)
-- ---------------------------------------------------------------------------
-- Net line total: quantity (2dp) x unit price, rounded half-up to the penny.
create or replace function public.line_net_pence(p_quantity numeric, p_unit_price_pence integer)
returns integer
language sql
immutable
set search_path = ''
as $$
  select round(p_quantity * p_unit_price_pence)::integer;
$$;

-- VAT on a line, rounded half-up to the penny (rate in basis points: 20% = 2000).
create or replace function public.line_vat_pence(p_net_pence integer, p_rate_bp integer)
returns integer
language sql
immutable
set search_path = ''
as $$
  select round(p_net_pence::numeric * p_rate_bp / 10000)::integer;
$$;

-- Recalculates every line and the document totals from quantities and prices.
-- Used on save (drafts) and again on issue, so stored totals always match the lines.
create or replace function public.recalculate_document(p_invoice_id uuid)
returns void
language plpgsql
set search_path = ''
as $$
declare
  v_sub integer;
  v_vat integer;
  v_discount integer;
begin
  update public.invoice_lines l
     set line_total_pence = public.line_net_pence(l.quantity, l.unit_price_pence),
         vat_pence = public.line_vat_pence(public.line_net_pence(l.quantity, l.unit_price_pence), l.vat_rate_bp)
   where l.invoice_id = p_invoice_id;

  select coalesce(sum(line_total_pence), 0), coalesce(sum(vat_pence), 0)
    into v_sub, v_vat
    from public.invoice_lines where invoice_id = p_invoice_id;

  select discount_pence into v_discount from public.invoices where id = p_invoice_id;

  update public.invoices
     set subtotal_pence = v_sub,
         vat_total_pence = v_vat,
         total_pence = v_sub + v_vat - coalesce(v_discount, 0),
         balance_due_pence = v_sub + v_vat - coalesce(v_discount, 0) - amount_paid_pence
   where id = p_invoice_id;
end;
$$;

-- ---------------------------------------------------------------------------
-- Draft line editing (one call replaces all lines, then recalculates)
-- ---------------------------------------------------------------------------
create or replace function public.save_document_lines(p_invoice_id uuid, p_lines jsonb, p_notes text default null)
returns void
language plpgsql
set search_path = ''
as $$
declare
  v_status public.invoice_status;
  line jsonb;
  pos integer := 0;
begin
  if not public.is_staff() then
    raise exception 'Sign in to edit estimates';
  end if;
  -- Read first (any staff can see it), so an issued one gets a clear message, then lock the draft.
  select status into v_status from public.invoices where id = p_invoice_id;
  if v_status is null then
    raise exception 'Estimate not found';
  end if;
  if v_status <> 'draft' then
    raise exception 'This estimate has been issued and is locked';
  end if;
  perform 1 from public.invoices where id = p_invoice_id and status = 'draft' for update;
  if not found then
    raise exception 'This estimate has been issued and is locked';
  end if;
  if jsonb_typeof(p_lines) <> 'array' or jsonb_array_length(p_lines) > 200 then
    raise exception 'Too many lines';
  end if;

  delete from public.invoice_lines where invoice_id = p_invoice_id;
  for line in select * from jsonb_array_elements(p_lines) loop
    insert into public.invoice_lines (invoice_id, position, type, description, part_number,
                                      quantity, unit_price_pence, vat_rate_bp, line_total_pence, vat_pence)
    values (p_invoice_id, pos,
            (line ->> 'type')::public.line_type,
            line ->> 'description',
            nullif(trim(line ->> 'part_number'), ''),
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
revoke all on function public.save_document_lines(uuid, jsonb, text) from public, anon;
grant execute on function public.save_document_lines(uuid, jsonb, text) to authenticated;

-- ---------------------------------------------------------------------------
-- Issue an estimate: recalculate, snapshot, number, lock
-- ---------------------------------------------------------------------------
create or replace function public.issue_estimate(p_invoice_id uuid)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  inv public.invoices%rowtype;
  cust public.customers%rowtype;
  veh public.vehicles%rowtype;
  biz public.business_settings%rowtype;
  v_number text;
begin
  if not public.is_staff() then
    raise exception 'Sign in to issue estimates';
  end if;
  select * into inv from public.invoices where id = p_invoice_id for update;
  if inv.id is null or inv.kind <> 'estimate' then
    raise exception 'Estimate not found';
  end if;
  if inv.status <> 'draft' then
    raise exception 'This estimate has already been issued';
  end if;
  if not exists (select 1 from public.invoice_lines where invoice_id = inv.id) then
    raise exception 'Add at least one line before issuing the estimate';
  end if;

  select * into cust from public.customers where id = inv.customer_id;
  select * into veh from public.vehicles where id = inv.vehicle_id;
  select * into biz from public.business_settings where id;

  if cust.id is null or length(trim(cust.name)) = 0 then
    raise exception 'The estimate needs a customer name';
  end if;
  if veh.id is null then
    raise exception 'The estimate needs a vehicle registration';
  end if;

  perform public.recalculate_document(inv.id);

  v_number := coalesce(biz.estimate_prefix, 'EST-') || lpad(public.take_document_number('estimate')::text, 4, '0');

  update public.invoices
     set invoice_number = v_number,
         status = 'issued',
         issue_date = (now() at time zone 'Europe/London')::date,
         due_date = (now() at time zone 'Europe/London')::date + 30,  -- estimate valid for 30 days
         customer_name = cust.name,
         customer_address = concat_ws(E'\n', nullif(trim(cust.address), ''), nullif(trim(cust.postcode), '')),
         customer_email = cust.email,
         customer_phone = cust.phone,
         vehicle_reg = veh.reg,
         vehicle_make_model = nullif(trim(concat_ws(' ', veh.make, veh.model)), ''),
         business_snapshot = jsonb_build_object(
           'business_name', biz.business_name, 'trading_name', biz.trading_name, 'logo_path', biz.logo_path,
           'address_line1', biz.address_line1, 'address_line2', biz.address_line2, 'town', biz.town,
           'county', biz.county, 'postcode', biz.postcode, 'phone', biz.phone, 'email', biz.email,
           'website', biz.website, 'company_number', biz.company_number,
           'vat_registered', biz.vat_registered, 'vat_number', biz.vat_number,
           'terms_and_conditions', biz.terms_and_conditions, 'footer', biz.invoice_footer,
           'brand_colour', biz.brand_colour)
   where id = inv.id;

  if inv.job_id is not null then
    insert into public.job_events (job_id, kind, note, created_by)
    values (inv.job_id, 'estimate_issued', v_number, auth.uid());
  end if;
  return v_number;
end;
$$;
revoke all on function public.issue_estimate(uuid) from public, anon;
grant execute on function public.issue_estimate(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- Customer approval / decline of an issued estimate
-- ---------------------------------------------------------------------------
create or replace function public.approve_estimate(p_invoice_id uuid, p_name text, p_signature_path text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  inv public.invoices%rowtype;
begin
  if not public.is_staff() then
    raise exception 'Sign in to record an approval';
  end if;
  if p_name is null or length(trim(p_name)) = 0 then
    raise exception 'Enter the name of the person approving';
  end if;
  if p_signature_path is null or p_signature_path !~ ('^' || p_invoice_id::text || '/[A-Za-z0-9_-]+\.png$') then
    raise exception 'A signature is needed to approve';
  end if;
  select * into inv from public.invoices where id = p_invoice_id for update;
  if inv.id is null or inv.kind <> 'estimate' then
    raise exception 'Estimate not found';
  end if;
  if inv.status = 'draft' then
    raise exception 'Issue the estimate before the customer approves it';
  end if;
  if inv.status = 'void' then
    raise exception 'This estimate has been voided';
  end if;
  if inv.approved_at is not null then
    raise exception 'This estimate has already been approved';
  end if;
  if inv.declined_at is not null then
    raise exception 'This estimate was declined. Issue a new estimate instead';
  end if;

  update public.invoices
     set approved_at = now(),
         approved_by_name = trim(p_name),
         approval_signature_path = p_signature_path,
         approval_recorded_by = auth.uid()
   where id = inv.id;

  if inv.job_id is not null then
    insert into public.job_events (job_id, kind, note, created_by)
    values (inv.job_id, 'estimate_approved', inv.invoice_number || ' approved by ' || trim(p_name), auth.uid());
    update public.jobs set status = 'approved' where id = inv.job_id and status = 'quote';
  end if;
end;
$$;
revoke all on function public.approve_estimate(uuid, text, text) from public, anon;
grant execute on function public.approve_estimate(uuid, text, text) to authenticated;

create or replace function public.decline_estimate(p_invoice_id uuid, p_reason text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  inv public.invoices%rowtype;
begin
  if not public.is_staff() then
    raise exception 'Sign in to record a decline';
  end if;
  select * into inv from public.invoices where id = p_invoice_id for update;
  if inv.id is null or inv.kind <> 'estimate' or inv.status = 'draft' then
    raise exception 'Only an issued estimate can be declined';
  end if;
  if inv.approved_at is not null or inv.declined_at is not null then
    raise exception 'This estimate already has an answer';
  end if;
  update public.invoices
     set declined_at = now(), decline_reason = nullif(trim(p_reason), '')
   where id = inv.id;
  if inv.job_id is not null then
    insert into public.job_events (job_id, kind, note, created_by)
    values (inv.job_id, 'estimate_declined', inv.invoice_number || coalesce(': ' || nullif(trim(p_reason), ''), ''), auth.uid());
  end if;
end;
$$;
revoke all on function public.decline_estimate(uuid, text) from public, anon;
grant execute on function public.decline_estimate(uuid, text) to authenticated;

-- ---------------------------------------------------------------------------
-- New job in one transaction: find/create the vehicle and customer, then the job
-- ---------------------------------------------------------------------------
create or replace function public.create_job(p jsonb)
returns uuid
language plpgsql
set search_path = ''
as $$
declare
  v_vehicle_id uuid;
  v_customer_id uuid;
  v_job_id uuid;
  v_reg text := public.normalise_reg(p ->> 'reg');
  v_status public.job_status := coalesce(nullif(p ->> 'status', ''), 'quote')::public.job_status;
begin
  if not public.is_staff() then
    raise exception 'Sign in to create jobs';
  end if;
  if v_reg is null or v_reg = '' then
    raise exception 'Enter the vehicle registration';
  end if;

  -- Customer: an existing one by id, or a new one (name required).
  if nullif(p ->> 'customer_id', '') is not null then
    v_customer_id := (p ->> 'customer_id')::uuid;
    if not exists (select 1 from public.customers where id = v_customer_id) then
      raise exception 'Customer not found';
    end if;
  else
    if length(trim(coalesce(p ->> 'customer_name', ''))) = 0 then
      raise exception 'Enter the customer''s name';
    end if;
    insert into public.customers (name, phone, email, address, postcode)
    values (trim(p ->> 'customer_name'), nullif(trim(p ->> 'customer_phone'), ''),
            nullif(lower(trim(p ->> 'customer_email')), ''), nullif(trim(p ->> 'customer_address'), ''),
            nullif(upper(trim(p ->> 'customer_postcode')), ''))
    returning id into v_customer_id;
  end if;

  -- Vehicle: by reg. New vehicles are created; existing ones are updated with any
  -- details given and linked to this customer.
  select id into v_vehicle_id from public.vehicles where reg = v_reg for update;
  if v_vehicle_id is null then
    insert into public.vehicles (reg, reg_override, customer_id, make, model, colour, year, vin, fuel_type,
                                 engine_cc, first_registered, tax_status, tax_due_date, mot_status,
                                 mot_expiry_date, mot_tests, looked_up_at, last_mileage)
    values (v_reg, coalesce((p ->> 'reg_override')::boolean, false), v_customer_id,
            nullif(trim(p ->> 'make'), ''), nullif(trim(p ->> 'model'), ''), nullif(trim(p ->> 'colour'), ''),
            nullif(p ->> 'year', '')::integer, nullif(upper(trim(p ->> 'vin')), ''), nullif(p ->> 'fuel_type', ''),
            nullif(p ->> 'engine_cc', '')::integer, nullif(p ->> 'first_registered', ''), nullif(p ->> 'tax_status', ''),
            nullif(p ->> 'tax_due_date', '')::date, nullif(p ->> 'mot_status', ''), nullif(p ->> 'mot_expiry_date', '')::date,
            coalesce(p -> 'mot_tests', '[]'::jsonb), nullif(p ->> 'looked_up_at', '')::timestamptz,
            nullif(p ->> 'mileage_in', '')::integer)
    returning id into v_vehicle_id;
  else
    update public.vehicles
       set customer_id = v_customer_id,
           make = coalesce(nullif(trim(p ->> 'make'), ''), make),
           model = coalesce(nullif(trim(p ->> 'model'), ''), model),
           colour = coalesce(nullif(trim(p ->> 'colour'), ''), colour),
           year = coalesce(nullif(p ->> 'year', '')::integer, year),
           vin = coalesce(nullif(upper(trim(p ->> 'vin')), ''), vin),
           last_mileage = greatest(coalesce(nullif(p ->> 'mileage_in', '')::integer, last_mileage), coalesce(last_mileage, 0))
     where id = v_vehicle_id;
  end if;

  insert into public.jobs (vehicle_id, customer_id, status, fault_description, mileage_in,
                           assigned_mechanic, promised_at, internal_notes, created_by)
  values (v_vehicle_id, v_customer_id, v_status, nullif(trim(p ->> 'fault_description'), ''),
          nullif(p ->> 'mileage_in', '')::integer, nullif(trim(p ->> 'assigned_mechanic'), ''),
          nullif(p ->> 'promised_at', '')::timestamptz, nullif(trim(p ->> 'internal_notes'), ''), auth.uid())
  returning id into v_job_id;
  return v_job_id;
end;
$$;
revoke all on function public.create_job(jsonb) from public, anon;
grant execute on function public.create_job(jsonb) to authenticated;

-- ---------------------------------------------------------------------------
-- RLS for the new table; signatures bucket
-- ---------------------------------------------------------------------------
alter table public.job_events enable row level security;
revoke all on public.job_events from anon;
grant select, insert on public.job_events to authenticated;
grant all on public.job_events to service_role;
create policy "staff read job events" on public.job_events
  for select to authenticated using ((select public.is_staff()));
create policy "staff add notes" on public.job_events
  for insert to authenticated with check ((select public.is_staff()) and kind = 'note' and created_by = (select auth.uid()));

grant execute on function public.job_status_allowed(public.job_status, public.job_status) to authenticated;
grant execute on function public.line_net_pence(numeric, integer) to authenticated;
grant execute on function public.line_vat_pence(integer, integer) to authenticated;
revoke all on function public.recalculate_document(uuid) from public, anon;
grant execute on function public.recalculate_document(uuid) to authenticated;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('signatures', 'signatures', false, 512000, array['image/png'])
on conflict (id) do nothing;

create policy "staff read signatures" on storage.objects
  for select to authenticated using (bucket_id = 'signatures' and (select public.is_staff()));
create policy "staff add signatures" on storage.objects
  for insert to authenticated with check (bucket_id = 'signatures' and (select public.is_staff()));

-- Live board updates.
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table public.jobs;
  end if;
end;
$$;
