-- Phase 4: SumUp Solo card payments, refunds and the admin "paid on another
-- terminal" fallback.
--
-- The rule: a card payment only becomes successful when SumUp confirms it.
-- The functions that settle card payments and record SumUp refunds are callable
-- by the service role only (the server, after it has re-read the result from
-- SumUp's API). No signed-in user, and nothing in the browser, can call them.

-- ---------------------------------------------------------------------------
-- Columns
-- ---------------------------------------------------------------------------
alter table public.payments
  add column if not exists sumup_checkout_id  text,
  add column if not exists manual_reference   text,
  add column if not exists manual_note        text,
  add column if not exists last_checked_at    timestamptz;

alter table public.invoices
  add column if not exists refunded_pence integer not null default 0 check (refunded_pence >= 0);

-- Only one card payment can be waiting on the reader for an invoice at a time,
-- so a double tap can never send two charges.
create unique index if not exists payments_one_pending_card_per_invoice
  on public.payments (invoice_id) where status = 'pending' and method = 'card_sumup';

alter table public.refunds
  add column if not exists status text not null default 'successful'
    check (status in ('pending', 'successful', 'failed')),
  add column if not exists method public.payment_method,
  add column if not exists failure_reason text,
  add column if not exists completed_at timestamptz;
update public.refunds r set method = p.method from public.payments p where p.id = r.payment_id and r.method is null;

-- One refund in flight per payment (stops double refunds from double taps).
create unique index if not exists refunds_one_pending_per_payment
  on public.refunds (payment_id) where status = 'pending';

-- Manual card payments need a reference so they can be matched to the other terminal.
alter table public.payments drop constraint if exists payments_manual_card_has_reference;
alter table public.payments add constraint payments_manual_card_has_reference
  check (method <> 'card_manual' or (manual_reference is not null and length(trim(manual_reference)) > 0));

alter table public.job_events drop constraint if exists job_events_kind_check;
alter table public.job_events add constraint job_events_kind_check check (kind in (
  'created', 'status', 'note', 'estimate_issued', 'estimate_approved', 'estimate_declined',
  'invoice_issued', 'payment', 'invoice_void', 'refund'));

-- ---------------------------------------------------------------------------
-- Helpers
-- ---------------------------------------------------------------------------
create or replace function public.pounds(p integer)
returns text language sql immutable set search_path = '' as $$
  select '£' || to_char(p / 100.0, 'FM999999990.00');
$$;

-- Applies a successful payment to its invoice. Internal: no grants.
create or replace function public.apply_payment_to_invoice(p_invoice_id uuid, p_amount integer)
returns void language plpgsql set search_path = '' as $$
declare
  v_balance integer;
begin
  update public.invoices
     set amount_paid_pence = amount_paid_pence + p_amount,
         balance_due_pence = balance_due_pence - p_amount,
         status = case when balance_due_pence - p_amount = 0 then 'paid'::public.invoice_status else 'part_paid'::public.invoice_status end,
         paid_at = case when balance_due_pence - p_amount = 0 then now() else paid_at end
   where id = p_invoice_id
  returning balance_due_pence into v_balance;
  if v_balance < 0 then
    raise exception 'That payment is more than the balance due';
  end if;
end;
$$;
revoke all on function public.apply_payment_to_invoice(uuid, integer) from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- Cash / transfer must not be taken while the card reader is mid-payment.
-- ---------------------------------------------------------------------------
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
  if exists (select 1 from public.payments where invoice_id = inv.id and status = 'pending') then
    raise exception 'A card payment is in progress on the reader. Finish or cancel it first';
  end if;
  if p_amount_pence is null or p_amount_pence <= 0 then
    raise exception 'Enter the amount paid';
  end if;
  if p_amount_pence > inv.balance_due_pence then
    raise exception 'That''s more than the % left to pay', public.pounds(inv.balance_due_pence);
  end if;
  if p_method = 'cash' and p_cash_tendered_pence is not null and p_cash_tendered_pence < p_amount_pence then
    raise exception 'The cash handed over is less than the amount';
  end if;

  insert into public.payments (invoice_id, reg, customer_name, amount_pence, method, status,
                               cash_tendered_pence, staff_user_id)
  values (inv.id, inv.vehicle_reg, inv.customer_name, p_amount_pence, p_method, 'successful',
          case when p_method = 'cash' then p_cash_tendered_pence end, auth.uid())
  returning id into v_payment;

  perform public.apply_payment_to_invoice(inv.id, p_amount_pence);

  if inv.job_id is not null then
    insert into public.job_events (job_id, kind, note, created_by)
    values (inv.job_id, 'payment',
            public.pounds(p_amount_pence) || ' paid by ' ||
            case p_method when 'cash' then 'cash' else 'bank transfer' end || ' on ' || inv.invoice_number,
            auth.uid());
  end if;
  return v_payment;
end;
$$;

-- ---------------------------------------------------------------------------
-- Card on the Solo: start (staff) -> attach checkout / settle (server only)
-- ---------------------------------------------------------------------------

-- Staff press "Take card payment". Creates the pending payment the server then
-- sends to SumUp. Pending money is never counted as paid.
create or replace function public.start_card_payment(p_invoice_id uuid, p_amount_pence integer, p_reader_id text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  inv public.invoices%rowtype;
  v_payment uuid;
begin
  if not public.is_staff() then
    raise exception 'Sign in to take payments';
  end if;
  if p_reader_id is null or length(trim(p_reader_id)) = 0 then
    raise exception 'Pair the card reader in Settings first';
  end if;
  select * into inv from public.invoices where id = p_invoice_id for update;
  if inv.id is null or inv.kind <> 'invoice' then
    raise exception 'Invoice not found';
  end if;
  if inv.status not in ('issued', 'part_paid') then
    raise exception 'This invoice isn''t waiting for payment';
  end if;
  if exists (select 1 from public.payments where invoice_id = inv.id and status = 'pending') then
    raise exception 'A card payment is already waiting on the reader';
  end if;
  if p_amount_pence is null or p_amount_pence <= 0 then
    raise exception 'Enter the amount to charge';
  end if;
  if p_amount_pence > inv.balance_due_pence then
    raise exception 'That''s more than the % left to pay', public.pounds(inv.balance_due_pence);
  end if;

  insert into public.payments (invoice_id, reg, customer_name, amount_pence, method, status,
                               sumup_reader_id, staff_user_id)
  values (inv.id, inv.vehicle_reg, inv.customer_name, p_amount_pence, 'card_sumup', 'pending',
          trim(p_reader_id), auth.uid())
  returning id into v_payment;
  return v_payment;
end;
$$;
revoke all on function public.start_card_payment(uuid, integer, text) from public, anon;
grant execute on function public.start_card_payment(uuid, integer, text) to authenticated;

-- Server only: SumUp accepted the checkout; remember how to look it up.
create or replace function public.attach_card_checkout(p_payment_id uuid, p_client_transaction_id text, p_checkout_id text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.payments
     set sumup_client_transaction_id = p_client_transaction_id,
         sumup_checkout_id = p_checkout_id
   where id = p_payment_id and method = 'card_sumup' and status = 'pending'
     and sumup_client_transaction_id is null;
  if not found then
    raise exception 'Card payment not found or already started';
  end if;
end;
$$;
revoke all on function public.attach_card_checkout(uuid, text, text) from public, anon, authenticated;
grant execute on function public.attach_card_checkout(uuid, text, text) to service_role;

-- Server only, and only after the result was read back from SumUp's API.
-- p_confirmed_amount_pence is the amount SumUp says it charged: it must match.
create or replace function public.settle_card_payment(
  p_payment_id uuid,
  p_status public.payment_status,
  p_confirmed_amount_pence integer default null,
  p_transaction_code text default null,
  p_transaction_id text default null,
  p_card_type text default null,
  p_last_4 text default null,
  p_failure_reason text default null,
  p_raw jsonb default null)
returns public.payment_status
language plpgsql
security definer
set search_path = ''
as $$
declare
  pay public.payments%rowtype;
  inv public.invoices%rowtype;
begin
  if p_status not in ('successful', 'failed', 'cancelled') then
    raise exception 'A card payment can only settle as successful, failed or cancelled';
  end if;
  select * into pay from public.payments where id = p_payment_id for update;
  if pay.id is null or pay.method <> 'card_sumup' then
    raise exception 'Card payment not found';
  end if;
  if pay.status <> 'pending' then
    return pay.status; -- already settled (webhook and polling can both arrive)
  end if;
  select * into inv from public.invoices where id = pay.invoice_id for update;

  if p_status = 'successful' then
    if p_confirmed_amount_pence is distinct from pay.amount_pence then
      raise exception 'SumUp confirmed % but % was requested', coalesce(public.pounds(p_confirmed_amount_pence), 'no amount'), public.pounds(pay.amount_pence);
    end if;
    update public.payments
       set status = 'successful', paid_at = now(),
           sumup_transaction_code = p_transaction_code, sumup_transaction_id = p_transaction_id,
           card_type = p_card_type,
           last_4 = case when p_last_4 ~ '^\d{4}$' then p_last_4 end,
           raw_provider_response = p_raw, last_checked_at = now(), updated_at = now()
     where id = pay.id;
    perform public.apply_payment_to_invoice(inv.id, pay.amount_pence);
    if inv.job_id is not null then
      insert into public.job_events (job_id, kind, note, created_by)
      values (inv.job_id, 'payment',
              public.pounds(pay.amount_pence) || ' paid by card' ||
              coalesce(' (' || initcap(lower(p_card_type)) || coalesce(' ' || p_last_4, '') || ')', '') ||
              ' on ' || inv.invoice_number, pay.staff_user_id);
    end if;
  else
    update public.payments
       set status = p_status, failure_reason = left(p_failure_reason, 500),
           raw_provider_response = p_raw, last_checked_at = now(), updated_at = now()
     where id = pay.id;
  end if;
  return p_status;
end;
$$;
revoke all on function public.settle_card_payment(uuid, public.payment_status, integer, text, text, text, text, text, jsonb) from public, anon, authenticated;
grant execute on function public.settle_card_payment(uuid, public.payment_status, integer, text, text, text, text, text, jsonb) to service_role;

-- Server only: note that SumUp was asked and the payment is still pending.
create or replace function public.touch_card_payment(p_payment_id uuid)
returns void language sql security definer set search_path = '' as $$
  update public.payments set last_checked_at = now() where id = p_payment_id and status = 'pending';
$$;
revoke all on function public.touch_card_payment(uuid) from public, anon, authenticated;
grant execute on function public.touch_card_payment(uuid) to service_role;

-- ---------------------------------------------------------------------------
-- Admin fallback: card paid on another terminal. A staff action, clearly
-- labelled as manually confirmed, with a reference to match it up later.
-- ---------------------------------------------------------------------------
create or replace function public.record_manual_card_payment(p_invoice_id uuid, p_amount_pence integer, p_reference text, p_note text default null)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  inv public.invoices%rowtype;
  v_payment uuid;
begin
  if not public.is_admin() then
    raise exception 'Only an admin can record a card payment taken on another terminal';
  end if;
  if p_reference is null or length(trim(p_reference)) < 3 then
    raise exception 'Enter the receipt or transaction code from the other terminal';
  end if;
  select * into inv from public.invoices where id = p_invoice_id for update;
  if inv.id is null or inv.kind <> 'invoice' then
    raise exception 'Invoice not found';
  end if;
  if inv.status not in ('issued', 'part_paid') then
    raise exception 'This invoice isn''t waiting for payment';
  end if;
  if exists (select 1 from public.payments where invoice_id = inv.id and status = 'pending') then
    raise exception 'A card payment is in progress on the reader. Finish or cancel it first';
  end if;
  if p_amount_pence is null or p_amount_pence <= 0 then
    raise exception 'Enter the amount paid';
  end if;
  if p_amount_pence > inv.balance_due_pence then
    raise exception 'That''s more than the % left to pay', public.pounds(inv.balance_due_pence);
  end if;

  insert into public.payments (invoice_id, reg, customer_name, amount_pence, method, status,
                               manual_reference, manual_note, staff_user_id)
  values (inv.id, inv.vehicle_reg, inv.customer_name, p_amount_pence, 'card_manual', 'successful',
          left(trim(p_reference), 120), nullif(left(trim(coalesce(p_note, '')), 500), ''), auth.uid())
  returning id into v_payment;

  perform public.apply_payment_to_invoice(inv.id, p_amount_pence);

  if inv.job_id is not null then
    insert into public.job_events (job_id, kind, note, created_by)
    values (inv.job_id, 'payment',
            public.pounds(p_amount_pence) || ' paid by card on another terminal (ref ' || left(trim(p_reference), 120) ||
            ', confirmed by admin) on ' || inv.invoice_number, auth.uid());
  end if;
  return v_payment;
end;
$$;
revoke all on function public.record_manual_card_payment(uuid, integer, text, text) from public, anon;
grant execute on function public.record_manual_card_payment(uuid, integer, text, text) to authenticated;

-- ---------------------------------------------------------------------------
-- Refunds
-- ---------------------------------------------------------------------------

-- Applies a completed refund to the payment and invoice. Internal: no grants.
create or replace function public.apply_refund(p_payment_id uuid, p_amount integer)
returns void language plpgsql set search_path = '' as $$
declare
  pay public.payments%rowtype;
  inv public.invoices%rowtype;
  v_refunded integer;
begin
  select * into pay from public.payments where id = p_payment_id for update;
  v_refunded := pay.refunded_pence + p_amount;
  if v_refunded > pay.amount_pence then
    raise exception 'That''s more than the % left to refund on this payment', public.pounds(pay.amount_pence - pay.refunded_pence);
  end if;
  update public.payments
     set refunded_pence = v_refunded,
         status = case when v_refunded = amount_pence then 'refunded'::public.payment_status else 'part_refunded'::public.payment_status end,
         updated_at = now()
   where id = pay.id;
  select * into inv from public.invoices where id = pay.invoice_id for update;
  update public.invoices
     set refunded_pence = refunded_pence + p_amount,
         status = case when refunded_pence + p_amount >= amount_paid_pence and amount_paid_pence > 0
                       then 'refunded'::public.invoice_status else status end
   where id = inv.id;
  if inv.job_id is not null then
    insert into public.job_events (job_id, kind, note, created_by)
    values (inv.job_id, 'refund', public.pounds(p_amount) || ' refunded on ' || inv.invoice_number, auth.uid());
  end if;
end;
$$;
revoke all on function public.apply_refund(uuid, integer) from public, anon, authenticated;

-- Admin asks for a refund. For card (SumUp) payments this only reserves it as
-- pending; the server sends it to SumUp and completes it with finish_refund.
-- Cash, transfer and other-terminal refunds are a staff action and complete now.
create or replace function public.start_refund(p_payment_id uuid, p_amount_pence integer, p_reason text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  pay public.payments%rowtype;
  v_refund uuid;
begin
  if not public.is_admin() then
    raise exception 'Only an admin can refund payments';
  end if;
  if p_reason is null or length(trim(p_reason)) = 0 then
    raise exception 'Say why the money is being refunded';
  end if;
  select * into pay from public.payments where id = p_payment_id for update;
  if pay.id is null then
    raise exception 'Payment not found';
  end if;
  if pay.status not in ('successful', 'part_refunded') then
    raise exception 'Only completed payments can be refunded';
  end if;
  if exists (select 1 from public.refunds where payment_id = pay.id and status = 'pending') then
    raise exception 'A refund for this payment is already being processed';
  end if;
  if p_amount_pence is null or p_amount_pence <= 0 then
    raise exception 'Enter the amount to refund';
  end if;
  if p_amount_pence > pay.amount_pence - pay.refunded_pence then
    raise exception 'That''s more than the % left to refund on this payment', public.pounds(pay.amount_pence - pay.refunded_pence);
  end if;
  if pay.method = 'card_sumup' and pay.sumup_transaction_id is null then
    raise exception 'This card payment has no SumUp transaction to refund';
  end if;

  insert into public.refunds (payment_id, amount_pence, reason, staff_user_id, method, status)
  values (pay.id, p_amount_pence, left(trim(p_reason), 500), auth.uid(), pay.method,
          case when pay.method = 'card_sumup' then 'pending' else 'successful' end)
  returning id into v_refund;

  if pay.method <> 'card_sumup' then
    update public.refunds set completed_at = now() where id = v_refund;
    perform public.apply_refund(pay.id, p_amount_pence);
  end if;
  return v_refund;
end;
$$;
revoke all on function public.start_refund(uuid, integer, text) from public, anon;
grant execute on function public.start_refund(uuid, integer, text) to authenticated;

-- Server only: SumUp answered the refund request.
create or replace function public.finish_refund(p_refund_id uuid, p_ok boolean, p_reference text default null, p_failure_reason text default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  r public.refunds%rowtype;
begin
  select * into r from public.refunds where id = p_refund_id for update;
  if r.id is null then
    raise exception 'Refund not found';
  end if;
  if r.status <> 'pending' then
    return;
  end if;
  if p_ok then
    update public.refunds set status = 'successful', sumup_refund_reference = p_reference, completed_at = now() where id = r.id;
    perform public.apply_refund(r.payment_id, r.amount_pence);
  else
    update public.refunds set status = 'failed', failure_reason = left(p_failure_reason, 500), completed_at = now() where id = r.id;
  end if;
end;
$$;
revoke all on function public.finish_refund(uuid, boolean, text, text) from public, anon, authenticated;
grant execute on function public.finish_refund(uuid, boolean, text, text) to service_role;

-- ---------------------------------------------------------------------------
-- Void: allowed once every penny taken has been refunded, never mid-payment.
-- ---------------------------------------------------------------------------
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
  if exists (select 1 from public.payments where invoice_id = inv.id and status = 'pending') then
    raise exception 'A card payment is in progress on the reader. Finish or cancel it first';
  end if;
  if inv.amount_paid_pence - inv.refunded_pence > 0 then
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

-- Refund updates must stream to the till like payments do.
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
     and not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and tablename = 'refunds') then
    alter publication supabase_realtime add table public.refunds;
  end if;
end $$;
