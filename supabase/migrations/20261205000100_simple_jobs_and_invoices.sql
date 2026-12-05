-- Phase 3: a simpler job log (Quote -> In progress -> Completed), invoices built
-- from job cards, cash / bank transfer payments, voiding, and private download links.
--
-- Status names in the database are unchanged; the app shows 'collected' as "Completed".
-- Card payments (SumUp Solo) arrive in Phase 4 and are written only by server code.

-- ---------------------------------------------------------------------------
-- Jobs: three stages, plus "keeping the car until"
-- ---------------------------------------------------------------------------
alter table public.jobs add column keep_until date;

create or replace function public.job_status_allowed(p_from public.job_status, p_to public.job_status)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select case p_from
    when 'quote'       then p_to in ('in_progress', 'cancelled')
    when 'in_progress' then p_to in ('quote', 'collected', 'cancelled')
    when 'collected'   then p_to = 'in_progress'          -- only when its invoice is voided
    when 'cancelled'   then p_to = 'quote'
    else p_to in ('in_progress', 'cancelled')              -- older stages
  end;
$$;

create or replace function public.jobs_guard_status()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    if new.status not in ('quote', 'in_progress') then
      raise exception 'A new job starts as a quote or in progress';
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
      raise exception 'A job can''t go from % to %',
        replace(replace(old.status::text, 'collected', 'completed'), '_', ' '),
        replace(replace(new.status::text, 'collected', 'completed'), '_', ' ');
    end if;
    if new.status = 'collected' then
      new.collected_at := now();
      new.date_ready := coalesce(new.date_ready, now());
    end if;
    if old.status = 'collected' then
      new.collected_at := null;
      new.date_ready := null;
    end if;
    if old.status = 'cancelled' then new.cancelled_reason := null; end if;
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

-- Older stages fold into "in progress" (no timeline entries for this tidy-up).
alter table public.jobs disable trigger jobs_guard_status_update;
update public.jobs set status = 'in_progress' where status in ('approved', 'waiting_parts', 'ready');
alter table public.jobs enable trigger jobs_guard_status_update;

alter table public.job_events drop constraint job_events_kind_check;
alter table public.job_events add constraint job_events_kind_check check (kind in (
  'created', 'status', 'note', 'estimate_issued', 'estimate_approved', 'estimate_declined',
  'invoice_issued', 'payment', 'invoice_void'));

-- New job: same as before, plus keep_until.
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
                           assigned_mechanic, keep_until, internal_notes, created_by)
  values (v_vehicle_id, v_customer_id, v_status, nullif(trim(p ->> 'fault_description'), ''),
          nullif(p ->> 'mileage_in', '')::integer, nullif(trim(p ->> 'assigned_mechanic'), ''),
          nullif(p ->> 'keep_until', '')::date, nullif(trim(p ->> 'internal_notes'), ''), auth.uid())
  returning id into v_job_id;
  return v_job_id;
end;
$$;

-- Approving an estimate starts the work.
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
    update public.jobs set status = 'in_progress' where id = inv.job_id and status = 'quote';
  end if;
end;
$$;

-- Clear "locked" messages for both kinds of document.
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

-- ---------------------------------------------------------------------------
-- Invoices
-- ---------------------------------------------------------------------------
-- Private link for the customer's copy (QR code). Unguessable; never shown in lists.
alter table public.invoices add column public_token uuid not null default gen_random_uuid();
create unique index invoices_public_token_idx on public.invoices (public_token);

-- One live invoice per job: a draft or issued invoice must be voided before another.
create unique index invoices_one_live_per_job on public.invoices (job_id)
  where kind = 'invoice' and status <> 'void' and job_id is not null;

-- "Complete job": open the job's invoice, or start one pre-filled from its estimate.
create or replace function public.create_invoice_from_job(p_job_id uuid)
returns uuid
language plpgsql
set search_path = ''
as $$
declare
  j public.jobs%rowtype;
  v_id uuid;
  v_est uuid;
  v_name text;
  v_reg text;
begin
  if not public.is_staff() then
    raise exception 'Sign in to create invoices';
  end if;
  select * into j from public.jobs where id = p_job_id for update;
  if j.id is null then
    raise exception 'Job not found';
  end if;
  if j.status = 'cancelled' then
    raise exception 'This job was cancelled. Reopen it first';
  end if;

  select id into v_id from public.invoices
   where job_id = j.id and kind = 'invoice' and status <> 'void'
   limit 1;
  if v_id is not null then
    return v_id;
  end if;

  if j.status = 'quote' then
    update public.jobs set status = 'in_progress' where id = j.id;
  end if;

  select c.name into v_name from public.customers c where c.id = j.customer_id;
  select v.reg into v_reg from public.vehicles v where v.id = j.vehicle_id;

  insert into public.invoices (kind, job_id, customer_id, vehicle_id, customer_name, vehicle_reg, mileage, created_by)
  values ('invoice', j.id, j.customer_id, j.vehicle_id, v_name, v_reg, j.mileage_in, auth.uid())
  returning id into v_id;

  -- Best estimate to start from: approved, then issued and not declined, then a draft.
  select e.id into v_est
    from public.invoices e
   where e.job_id = j.id and e.kind = 'estimate' and e.status <> 'void' and e.declined_at is null
   order by (e.approved_at is not null) desc, (e.status = 'issued') desc, e.created_at desc
   limit 1;

  if v_est is not null then
    insert into public.invoice_lines (invoice_id, position, type, description, part_number,
                                      quantity, unit_price_pence, vat_rate_bp, line_total_pence, vat_pence)
    select v_id, l.position, l.type, l.description, l.part_number, l.quantity, l.unit_price_pence,
           l.vat_rate_bp, l.line_total_pence, l.vat_pence
      from public.invoice_lines l
     where l.invoice_id = v_est
     order by l.position;
  end if;

  perform public.recalculate_document(v_id);
  return v_id;
end;
$$;
revoke all on function public.create_invoice_from_job(uuid) from public, anon;
grant execute on function public.create_invoice_from_job(uuid) to authenticated;

-- Issue: number, snapshot, lock. The job is then Completed.
create or replace function public.issue_invoice(p_invoice_id uuid)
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
  v_today date := (now() at time zone 'Europe/London')::date;
  v_total integer;
begin
  if not public.is_staff() then
    raise exception 'Sign in to issue invoices';
  end if;
  select * into inv from public.invoices where id = p_invoice_id for update;
  if inv.id is null or inv.kind <> 'invoice' then
    raise exception 'Invoice not found';
  end if;
  if inv.status <> 'draft' then
    raise exception 'This invoice has already been issued';
  end if;
  if not exists (select 1 from public.invoice_lines where invoice_id = inv.id) then
    raise exception 'Add at least one line before issuing the invoice';
  end if;

  select * into cust from public.customers where id = inv.customer_id;
  select * into veh from public.vehicles where id = inv.vehicle_id;
  select * into biz from public.business_settings where id;
  if cust.id is null or length(trim(cust.name)) = 0 then
    raise exception 'The invoice needs a customer name';
  end if;

  perform public.recalculate_document(inv.id);
  select total_pence into v_total from public.invoices where id = inv.id;
  if v_total < 0 then
    raise exception 'The invoice total can''t be below zero';
  end if;

  v_number := coalesce(biz.invoice_prefix, 'INV-') || lpad(public.take_document_number('invoice')::text, 4, '0');

  update public.invoices
     set invoice_number = v_number,
         status = case when v_total = 0 then 'paid'::public.invoice_status else 'issued'::public.invoice_status end,
         paid_at = case when v_total = 0 then now() end,
         issue_date = v_today,
         due_date = v_today + coalesce(biz.default_due_days, 0),
         balance_due_pence = v_total - amount_paid_pence,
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
           'payment_terms', biz.payment_terms,
           'bank_account_name', biz.bank_account_name, 'bank_sort_code', biz.bank_sort_code,
           'bank_account_number', biz.bank_account_number,
           'terms_and_conditions', biz.terms_and_conditions, 'footer', biz.invoice_footer,
           'brand_colour', biz.brand_colour)
   where id = inv.id;

  if inv.job_id is not null then
    insert into public.job_events (job_id, kind, note, created_by)
    values (inv.job_id, 'invoice_issued', v_number, auth.uid());
    update public.jobs set status = 'collected'
     where id = inv.job_id and status = 'in_progress';
  end if;
  return v_number;
end;
$$;
revoke all on function public.issue_invoice(uuid) from public, anon;
grant execute on function public.issue_invoice(uuid) to authenticated;

-- Cash or bank transfer, confirmed by a member of staff. Card payments never come
-- through here: they are recorded only after SumUp confirms them (Phase 4).
create or replace function public.record_manual_payment(
  p_invoice_id uuid, p_method public.payment_method, p_amount_pence integer, p_cash_tendered_pence integer default null)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  inv public.invoices%rowtype;
  v_payment uuid;
  v_balance integer;
begin
  if not public.is_staff() then
    raise exception 'Sign in to take payments';
  end if;
  if p_method not in ('cash', 'bank_transfer') then
    raise exception 'Card payments are taken on the card reader';
  end if;
  select * into inv from public.invoices where id = p_invoice_id for update;
  if inv.id is null or inv.kind <> 'invoice' then
    raise exception 'Invoice not found';
  end if;
  if inv.status not in ('issued', 'part_paid') then
    raise exception 'This invoice isn''t waiting for payment';
  end if;
  if p_amount_pence is null or p_amount_pence <= 0 then
    raise exception 'Enter the amount paid';
  end if;
  if p_amount_pence > inv.balance_due_pence then
    raise exception 'That''s more than the £% left to pay', to_char(inv.balance_due_pence / 100.0, 'FM999999990.00');
  end if;
  if p_method = 'cash' and p_cash_tendered_pence is not null and p_cash_tendered_pence < p_amount_pence then
    raise exception 'The cash handed over is less than the amount';
  end if;

  insert into public.payments (invoice_id, reg, customer_name, amount_pence, method, status,
                               cash_tendered_pence, staff_user_id)
  values (inv.id, inv.vehicle_reg, inv.customer_name, p_amount_pence, p_method, 'successful',
          case when p_method = 'cash' then p_cash_tendered_pence end, auth.uid())
  returning id into v_payment;

  v_balance := inv.balance_due_pence - p_amount_pence;
  update public.invoices
     set amount_paid_pence = amount_paid_pence + p_amount_pence,
         balance_due_pence = v_balance,
         status = case when v_balance = 0 then 'paid'::public.invoice_status else 'part_paid'::public.invoice_status end,
         paid_at = case when v_balance = 0 then now() else paid_at end
   where id = inv.id;

  if inv.job_id is not null then
    insert into public.job_events (job_id, kind, note, created_by)
    values (inv.job_id, 'payment',
            '£' || to_char(p_amount_pence / 100.0, 'FM999999990.00') || ' paid by ' ||
            case p_method when 'cash' then 'cash' else 'bank transfer' end || ' on ' || inv.invoice_number,
            auth.uid());
  end if;
  return v_payment;
end;
$$;
revoke all on function public.record_manual_payment(uuid, public.payment_method, integer, integer) from public, anon;
grant execute on function public.record_manual_payment(uuid, public.payment_method, integer, integer) to authenticated;

-- Void (never delete). Paid money must be refunded first (Phase 4).
create or replace function public.void_invoice(p_invoice_id uuid, p_reason text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  inv public.invoices%rowtype;
begin
  if not public.is_staff() then
    raise exception 'Sign in to void invoices';
  end if;
  if p_reason is null or length(trim(p_reason)) = 0 then
    raise exception 'Say why the invoice is being voided';
  end if;
  select * into inv from public.invoices where id = p_invoice_id for update;
  if inv.id is null or inv.kind <> 'invoice' then
    raise exception 'Invoice not found';
  end if;
  if inv.status = 'void' then
    raise exception 'This invoice is already void';
  end if;
  if inv.status = 'draft' then
    raise exception 'Drafts don''t need voiding. Just edit it';
  end if;
  if inv.amount_paid_pence > 0 then
    raise exception 'Money has been taken on this invoice. Refund it before voiding';
  end if;

  update public.invoices
     set status = 'void', void_reason = trim(p_reason), voided_at = now(), voided_by = auth.uid(),
         balance_due_pence = 0
   where id = inv.id;

  if inv.job_id is not null then
    insert into public.job_events (job_id, kind, note, created_by)
    values (inv.job_id, 'invoice_void', inv.invoice_number || ' voided: ' || trim(p_reason), auth.uid());
    update public.jobs set status = 'in_progress' where id = inv.job_id and status = 'collected';
  end if;
end;
$$;
revoke all on function public.void_invoice(uuid, text) from public, anon;
grant execute on function public.void_invoice(uuid, text) to authenticated;
