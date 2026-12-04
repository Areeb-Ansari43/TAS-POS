-- =============================================================================
-- The Auto Surgeon POS — core schema
-- All money is integer pence. All tables have RLS. Staff access requires a
-- signed-in user whose CURRENT session has passed email 2FA (see is_staff()).
-- =============================================================================

create extension if not exists pgcrypto with schema extensions;

-- ---------------------------------------------------------------------------
-- Enums
-- ---------------------------------------------------------------------------
create type public.staff_role as enum ('admin', 'staff');
create type public.job_status as enum (
  'quote', 'approved', 'in_progress', 'waiting_parts', 'ready', 'collected', 'cancelled'
);
create type public.invoice_kind as enum ('invoice', 'estimate', 'credit_note');
create type public.invoice_status as enum (
  'draft', 'issued', 'part_paid', 'paid', 'void', 'refunded'
);
create type public.line_type as enum ('labour', 'part', 'sundry', 'mot', 'other');
create type public.payment_method as enum ('card_sumup', 'card_manual', 'cash', 'bank_transfer');
create type public.payment_status as enum (
  'pending', 'successful', 'failed', 'cancelled', 'refunded', 'part_refunded'
);

-- ---------------------------------------------------------------------------
-- Helpers
-- ---------------------------------------------------------------------------
create or replace function public.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

-- Normalised UK-style reg: uppercase, no spaces or punctuation.
create or replace function public.normalise_reg(raw text)
returns text
language sql
immutable
set search_path = ''
as $$
  select upper(regexp_replace(coalesce(raw, ''), '[^A-Za-z0-9]', '', 'g'));
$$;

-- ---------------------------------------------------------------------------
-- Staff & authentication security
-- ---------------------------------------------------------------------------
create table public.staff_profiles (
  id          uuid primary key references auth.users (id) on delete cascade,
  name        text not null check (length(trim(name)) between 1 and 120),
  email       text not null,
  role        public.staff_role not null default 'staff',
  pin_hash    text,
  active      boolean not null default true,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
create unique index staff_profiles_email_idx on public.staff_profiles (lower(email));

-- One row per Supabase auth session that has passed the email-code step.
create table public.staff_sessions (
  session_id   uuid primary key,
  user_id      uuid not null references auth.users (id) on delete cascade,
  method       text not null check (method in ('email_code', 'trusted_device')),
  verified_at  timestamptz not null default now(),
  expires_at   timestamptz not null,
  ip           text,
  user_agent   text,
  created_at   timestamptz not null default now()
);
create index staff_sessions_user_idx on public.staff_sessions (user_id);

-- Email 2FA codes. Only an HMAC of the code is stored.
create table public.login_challenges (
  id           uuid primary key default gen_random_uuid(),
  user_id      uuid not null references auth.users (id) on delete cascade,
  session_id   uuid not null,
  code_hash    text not null,
  attempts     integer not null default 0,
  expires_at   timestamptz not null,
  consumed_at  timestamptz,
  ip           text,
  created_at   timestamptz not null default now()
);
create index login_challenges_session_idx on public.login_challenges (session_id, created_at desc);
create index login_challenges_user_idx on public.login_challenges (user_id, created_at desc);

-- "Trust this device for 30 days". Only a SHA-256 of the device token is stored.
create table public.trusted_devices (
  id            uuid primary key default gen_random_uuid(),
  user_id       uuid not null references auth.users (id) on delete cascade,
  token_hash    text not null unique,
  label         text,
  created_at    timestamptz not null default now(),
  last_used_at  timestamptz not null default now(),
  expires_at    timestamptz not null,
  revoked_at    timestamptz
);
create index trusted_devices_user_idx on public.trusted_devices (user_id);

-- The heart of access control: a request is "staff" only if the user is an
-- active staff member AND the JWT's session has passed 2FA and not expired.
-- Password alone (or a stolen refresh token without the 2FA step) gets nothing.
create or replace function public.is_staff()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.staff_profiles p
    join public.staff_sessions s on s.user_id = p.id
    where p.id = auth.uid()
      and p.active
      and s.session_id = nullif(auth.jwt() ->> 'session_id', '')::uuid
      and s.expires_at > now()
  );
$$;

create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select public.is_staff() and exists (
    select 1 from public.staff_profiles p
    where p.id = auth.uid() and p.role = 'admin' and p.active
  );
$$;

-- The signed-in, 2FA-verified staff member (empty if not verified).
create or replace function public.current_staff()
returns table (id uuid, name text, email text, role public.staff_role)
language sql
stable
security definer
set search_path = ''
as $$
  select p.id, p.name, p.email, p.role
  from public.staff_profiles p
  where p.id = auth.uid() and public.is_staff();
$$;

-- ---------------------------------------------------------------------------
-- Business settings (single row)
-- ---------------------------------------------------------------------------
create table public.business_settings (
  id                      boolean primary key default true check (id),
  business_name           text not null default '',
  trading_name            text,
  logo_path               text,
  address_line1           text,
  address_line2           text,
  town                    text,
  county                  text,
  postcode                text,
  phone                   text,
  email                   text,
  website                 text,
  company_number          text,
  vat_registered          boolean not null default false,
  vat_number              text,
  default_vat_rate_bp     integer not null default 2000 check (default_vat_rate_bp between 0 and 10000),
  labour_rate_pence       integer not null default 0 check (labour_rate_pence >= 0),
  invoice_prefix          text not null default 'INV-' check (length(invoice_prefix) <= 12),
  estimate_prefix         text not null default 'EST-' check (length(estimate_prefix) <= 12),
  job_prefix              text not null default 'JOB-' check (length(job_prefix) <= 12),
  payment_terms           text not null default 'Due on collection',
  default_due_days        integer not null default 0 check (default_due_days between 0 and 365),
  bank_account_name       text,
  bank_sort_code          text check (bank_sort_code is null or bank_sort_code ~ '^\d{2}-\d{2}-\d{2}$'),
  bank_account_number     text check (bank_account_number is null or bank_account_number ~ '^\d{8}$'),
  invoice_footer          text,
  terms_and_conditions    text,
  brand_colour            text not null default '#F56404' check (brand_colour ~ '^#[0-9A-Fa-f]{6}$'),
  sumup_merchant_code     text,
  sumup_reader_id         text,
  sumup_reader_name       text,
  sumup_reader_status     text not null default 'unpaired'
                            check (sumup_reader_status in ('unpaired', 'paired', 'offline', 'ready', 'busy')),
  sumup_sandbox_mode      boolean not null default true,
  updated_by              uuid references auth.users (id),
  created_at              timestamptz not null default now(),
  updated_at              timestamptz not null default now()
);
insert into public.business_settings (id) values (true);

-- Gap-free document numbering. Numbers are taken inside the same transaction
-- that issues the document (row lock), so a rollback never burns a number.
create table public.document_counters (
  kind        text primary key check (kind in ('invoice', 'estimate', 'job', 'credit_note')),
  next_value  bigint not null check (next_value >= 1),
  updated_at  timestamptz not null default now()
);
insert into public.document_counters (kind, next_value)
values ('invoice', 1), ('estimate', 1), ('job', 1), ('credit_note', 1);

create or replace function public.take_document_number(p_kind text)
returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  v bigint;
begin
  update public.document_counters
     set next_value = next_value + 1, updated_at = now()
   where kind = p_kind
  returning next_value - 1 into v;
  if v is null then
    raise exception 'Unknown document counter %', p_kind;
  end if;
  return v;
end;
$$;
revoke all on function public.take_document_number(text) from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- Customers, vehicles, jobs
-- ---------------------------------------------------------------------------
create table public.customers (
  id          uuid primary key default gen_random_uuid(),
  name        text not null check (length(trim(name)) between 1 and 160),
  phone       text,
  email       text,
  address     text,
  postcode    text,
  notes       text,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
create index customers_name_idx on public.customers (lower(name));
create index customers_phone_idx on public.customers (phone);

create table public.vehicles (
  id            uuid primary key default gen_random_uuid(),
  customer_id   uuid references public.customers (id) on delete set null,
  reg           text not null unique check (reg ~ '^[A-Z0-9]{1,10}$'),
  reg_override  boolean not null default false, -- private / foreign / trade plate
  make          text,
  model         text,
  colour        text,
  year          integer check (year is null or year between 1900 and 2100),
  vin           text,
  last_mileage  integer check (last_mileage is null or last_mileage >= 0),
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);
create index vehicles_customer_idx on public.vehicles (customer_id);

create or replace function public.vehicles_normalise_reg()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.reg := public.normalise_reg(new.reg);
  return new;
end;
$$;
create trigger vehicles_normalise_reg before insert or update of reg on public.vehicles
  for each row execute function public.vehicles_normalise_reg();

create table public.jobs (
  id                 uuid primary key default gen_random_uuid(),
  job_number         text unique,
  vehicle_id         uuid not null references public.vehicles (id),
  customer_id        uuid not null references public.customers (id),
  status             public.job_status not null default 'quote',
  fault_description  text,
  work_carried_out   text,
  mileage_in         integer check (mileage_in is null or mileage_in >= 0),
  assigned_mechanic  text,
  date_in            timestamptz not null default now(),
  date_ready         timestamptz,
  created_by         uuid references auth.users (id),
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now()
);
create index jobs_vehicle_idx on public.jobs (vehicle_id);
create index jobs_customer_idx on public.jobs (customer_id);
create index jobs_status_idx on public.jobs (status);

-- ---------------------------------------------------------------------------
-- Invoices, estimates and credit notes (one table, one builder, one layout)
-- ---------------------------------------------------------------------------
create table public.invoices (
  id                   uuid primary key default gen_random_uuid(),
  kind                 public.invoice_kind not null default 'invoice',
  invoice_number       text unique,           -- assigned on issue, never while draft
  credit_note_for      uuid references public.invoices (id),
  job_id               uuid references public.jobs (id),
  customer_id          uuid not null references public.customers (id),
  vehicle_id           uuid not null references public.vehicles (id),
  -- snapshots so an issued document never changes when records/settings do
  customer_name        text not null check (length(trim(customer_name)) > 0),
  customer_address     text,
  customer_email       text,
  customer_phone       text,
  vehicle_reg          text not null check (vehicle_reg ~ '^[A-Z0-9]{1,10}$'),
  vehicle_make_model   text,
  mileage              integer check (mileage is null or mileage >= 0),
  business_snapshot    jsonb,
  issue_date           date,
  due_date             date,
  status               public.invoice_status not null default 'draft',
  subtotal_pence       integer not null default 0,
  discount_pence       integer not null default 0 check (discount_pence >= 0),
  vat_total_pence      integer not null default 0,
  total_pence          integer not null default 0,
  amount_paid_pence    integer not null default 0,
  balance_due_pence    integer not null default 0,
  paid_at              timestamptz,
  notes                text,
  void_reason          text,
  voided_at            timestamptz,
  voided_by            uuid references auth.users (id),
  created_by           uuid references auth.users (id),
  created_at           timestamptz not null default now(),
  updated_at           timestamptz not null default now(),
  constraint invoices_void_has_reason check (status <> 'void' or (void_reason is not null and voided_at is not null)),
  constraint invoices_paid_has_date check (status <> 'paid' or paid_at is not null),
  constraint invoices_issued_has_number check (status = 'draft' or invoice_number is not null)
);
create index invoices_customer_idx on public.invoices (customer_id);
create index invoices_vehicle_idx on public.invoices (vehicle_id);
create index invoices_job_idx on public.invoices (job_id);
create index invoices_status_idx on public.invoices (status);
create index invoices_reg_idx on public.invoices (vehicle_reg);
create index invoices_issue_date_idx on public.invoices (issue_date desc);

create table public.invoice_lines (
  id                uuid primary key default gen_random_uuid(),
  invoice_id        uuid not null references public.invoices (id) on delete cascade,
  position          integer not null default 0,
  type              public.line_type not null,
  description       text not null check (length(trim(description)) > 0),
  part_number       text,
  quantity          numeric(10, 2) not null default 1 check (quantity > 0), -- hours for labour
  unit_price_pence  integer not null check (unit_price_pence >= 0),
  vat_rate_bp       integer not null default 0 check (vat_rate_bp between 0 and 10000),
  line_total_pence  integer not null,  -- net, rounded to the penny
  vat_pence         integer not null default 0,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now()
);
create index invoice_lines_invoice_idx on public.invoice_lines (invoice_id, position);

-- Saved common items ("Oil & filter change", "Diagnostic check", "MOT")
create table public.catalog_items (
  id                uuid primary key default gen_random_uuid(),
  name              text not null,
  type              public.line_type not null,
  description       text not null,
  part_number       text,
  quantity          numeric(10, 2) not null default 1 check (quantity > 0),
  unit_price_pence  integer check (unit_price_pence is null or unit_price_pence >= 0), -- null = use labour rate
  vat_rate_bp       integer,  -- null = business default
  active            boolean not null default true,
  sort_order        integer not null default 0,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- Payments & refunds
-- ---------------------------------------------------------------------------
create table public.payments (
  id                           uuid primary key default gen_random_uuid(),
  invoice_id                   uuid not null references public.invoices (id),
  reg                          text not null check (reg ~ '^[A-Z0-9]{1,10}$'),
  customer_name                text not null check (length(trim(customer_name)) > 0),
  amount_pence                 integer not null check (amount_pence > 0),
  refunded_pence               integer not null default 0 check (refunded_pence >= 0),
  method                       public.payment_method not null,
  status                       public.payment_status not null default 'pending',
  paid_at                      timestamptz,
  sumup_reader_id              text,
  sumup_client_transaction_id  text unique,
  sumup_transaction_code       text,
  sumup_transaction_id         text,
  card_type                    text,
  last_4                       text check (last_4 is null or last_4 ~ '^\d{4}$'),
  cash_tendered_pence          integer check (cash_tendered_pence is null or cash_tendered_pence >= 0),
  staff_user_id                uuid references auth.users (id),
  failure_reason               text,
  raw_provider_response        jsonb,
  created_at                   timestamptz not null default now(),
  updated_at                   timestamptz not null default now(),
  constraint payments_success_has_date check (
    status not in ('successful', 'refunded', 'part_refunded') or paid_at is not null
  ),
  constraint payments_refund_le_amount check (refunded_pence <= amount_pence)
);
create index payments_invoice_idx on public.payments (invoice_id);
create index payments_paid_at_idx on public.payments (paid_at desc);
create index payments_status_idx on public.payments (status);
create index payments_reg_idx on public.payments (reg);
create index payments_method_idx on public.payments (method);
create index payments_staff_idx on public.payments (staff_user_id);

-- Payment state machine, enforced by the database itself:
--   pending -> successful | failed | cancelled
--   successful -> part_refunded | refunded
--   part_refunded -> part_refunded | refunded
create or replace function public.payments_guard_transition()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    if new.method = 'card_sumup' and new.status <> 'pending' then
      raise exception 'Card reader payments must start as pending';
    end if;
    if new.status not in ('pending', 'successful') then
      raise exception 'A new payment must be pending or successful';
    end if;
    -- Cash / transfer / manual card: the payment time is always the server's clock.
    if new.method <> 'card_sumup' and new.status = 'successful' then
      new.paid_at := now();
    end if;
    return new;
  end if;

  if old.amount_pence <> new.amount_pence then
    raise exception 'Payment amount cannot change';
  end if;
  if old.method <> new.method or old.invoice_id <> new.invoice_id then
    raise exception 'Payment method and invoice cannot change';
  end if;

  if old.status = new.status and old.status <> 'part_refunded' then
    return new;
  end if;

  if not (
       (old.status = 'pending' and new.status in ('successful', 'failed', 'cancelled'))
    or (old.status = 'successful' and new.status in ('part_refunded', 'refunded'))
    or (old.status = 'part_refunded' and new.status in ('part_refunded', 'refunded'))
  ) then
    raise exception 'Payment cannot move from % to %', old.status, new.status;
  end if;
  return new;
end;
$$;
create trigger payments_guard_transition before insert or update on public.payments
  for each row execute function public.payments_guard_transition();

create table public.refunds (
  id                      uuid primary key default gen_random_uuid(),
  payment_id              uuid not null references public.payments (id),
  amount_pence            integer not null check (amount_pence > 0),
  reason                  text not null check (length(trim(reason)) > 0),
  sumup_refund_reference  text,
  staff_user_id           uuid references auth.users (id),
  created_at              timestamptz not null default now()
);
create index refunds_payment_idx on public.refunds (payment_id);

-- ---------------------------------------------------------------------------
-- Audit log (append-only)
-- ---------------------------------------------------------------------------
create table public.audit_log (
  id          bigint generated always as identity primary key,
  user_id     uuid references auth.users (id) on delete set null,
  action      text not null,
  entity      text not null,
  entity_id   text,
  details     jsonb not null default '{}'::jsonb,
  created_at  timestamptz not null default now()
);
create index audit_log_created_idx on public.audit_log (created_at desc);
create index audit_log_entity_idx on public.audit_log (entity, entity_id);
create index audit_log_user_idx on public.audit_log (user_id);

create or replace function public.audit_log_append_only()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  raise exception 'The audit log cannot be changed or deleted';
end;
$$;
create trigger audit_log_no_update before update or delete on public.audit_log
  for each row execute function public.audit_log_append_only();

-- Settings changes are always audited, whoever makes them.
create or replace function public.audit_settings_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  changed jsonb := '{}'::jsonb;
  k text;
begin
  for k in select jsonb_object_keys(to_jsonb(new)) loop
    if k not in ('updated_at', 'updated_by')
       and (to_jsonb(old) -> k) is distinct from (to_jsonb(new) -> k) then
      changed := changed || jsonb_build_object(k, jsonb_build_object('from', to_jsonb(old) -> k, 'to', to_jsonb(new) -> k));
    end if;
  end loop;
  if changed <> '{}'::jsonb then
    insert into public.audit_log (user_id, action, entity, entity_id, details)
    values (coalesce(auth.uid(), new.updated_by), 'settings.update', 'business_settings', 'singleton', changed);
  end if;
  return new;
end;
$$;
create trigger business_settings_audit after update on public.business_settings
  for each row execute function public.audit_settings_change();

-- ---------------------------------------------------------------------------
-- Issued invoices are locked. Only payment/void bookkeeping may change.
-- ---------------------------------------------------------------------------
create or replace function public.invoices_guard_locked()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'DELETE' then
    raise exception 'Invoices are never deleted. Void it instead.';
  end if;
  if old.status <> 'draft' then
    if (old.kind, old.invoice_number, old.customer_id, old.vehicle_id, old.customer_name,
        old.customer_address, old.vehicle_reg, old.vehicle_make_model, old.mileage,
        old.business_snapshot, old.issue_date, old.subtotal_pence, old.discount_pence,
        old.vat_total_pence, old.total_pence)
       is distinct from
       (new.kind, new.invoice_number, new.customer_id, new.vehicle_id, new.customer_name,
        new.customer_address, new.vehicle_reg, new.vehicle_make_model, new.mileage,
        new.business_snapshot, new.issue_date, new.subtotal_pence, new.discount_pence,
        new.vat_total_pence, new.total_pence) then
      raise exception 'This invoice has been issued and is locked. Use a credit note or void and reissue.';
    end if;
    if old.status = 'void' and new.status <> 'void' then
      raise exception 'A void invoice cannot be reopened';
    end if;
  end if;
  return new;
end;
$$;
create trigger invoices_guard_locked before update or delete on public.invoices
  for each row execute function public.invoices_guard_locked();

create or replace function public.invoice_lines_guard_locked()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  st public.invoice_status;
begin
  select status into st from public.invoices
   where id = coalesce(new.invoice_id, old.invoice_id);
  if st is distinct from 'draft' then
    raise exception 'Lines on an issued invoice cannot be changed';
  end if;
  return coalesce(new, old);
end;
$$;
create trigger invoice_lines_guard_locked before insert or update or delete on public.invoice_lines
  for each row execute function public.invoice_lines_guard_locked();

-- ---------------------------------------------------------------------------
-- updated_at triggers
-- ---------------------------------------------------------------------------
do $$
declare t text;
begin
  foreach t in array array[
    'staff_profiles', 'business_settings', 'customers', 'vehicles', 'jobs',
    'invoices', 'invoice_lines', 'catalog_items', 'payments'
  ] loop
    execute format(
      'create trigger %I before update on public.%I for each row execute function public.set_updated_at()',
      t || '_updated_at', t
    );
  end loop;
end;
$$;

-- ---------------------------------------------------------------------------
-- Row Level Security
-- ---------------------------------------------------------------------------
alter table public.staff_profiles     enable row level security;
alter table public.staff_sessions     enable row level security;
alter table public.login_challenges   enable row level security;
alter table public.trusted_devices    enable row level security;
alter table public.business_settings  enable row level security;
alter table public.document_counters  enable row level security;
alter table public.customers          enable row level security;
alter table public.vehicles           enable row level security;
alter table public.jobs               enable row level security;
alter table public.invoices           enable row level security;
alter table public.invoice_lines      enable row level security;
alter table public.catalog_items      enable row level security;
alter table public.payments           enable row level security;
alter table public.refunds            enable row level security;
alter table public.audit_log          enable row level security;

-- Nothing is reachable without signing in.
revoke all on all tables in schema public from anon;
revoke all on all sequences in schema public from anon;
revoke execute on all functions in schema public from anon;

-- staff_profiles: you can always see your own row (needed on the 2FA screen);
-- verified staff see the team; only admins change it (via server, service role).
create policy "own profile" on public.staff_profiles
  for select to authenticated using (id = (select auth.uid()));
create policy "staff read team" on public.staff_profiles
  for select to authenticated using ((select public.is_staff()));

-- Security tables: server-only (service role). Users may list/revoke own devices.
create policy "own trusted devices" on public.trusted_devices
  for select to authenticated using (user_id = (select auth.uid()) and (select public.is_staff()));

-- Settings: staff read, admins write.
create policy "staff read settings" on public.business_settings
  for select to authenticated using ((select public.is_staff()));
create policy "admin update settings" on public.business_settings
  for update to authenticated using ((select public.is_admin())) with check ((select public.is_admin()));

create policy "staff read counters" on public.document_counters
  for select to authenticated using ((select public.is_staff()));

-- Day-to-day records: any verified staff member.
create policy "staff all customers" on public.customers
  for all to authenticated using ((select public.is_staff())) with check ((select public.is_staff()));
create policy "staff all vehicles" on public.vehicles
  for all to authenticated using ((select public.is_staff())) with check ((select public.is_staff()));
create policy "staff all jobs" on public.jobs
  for all to authenticated using ((select public.is_staff())) with check ((select public.is_staff()));

create policy "staff read invoices" on public.invoices
  for select to authenticated using ((select public.is_staff()));
create policy "staff create draft invoices" on public.invoices
  for insert to authenticated with check ((select public.is_staff()) and status = 'draft');
create policy "staff edit draft invoices" on public.invoices
  for update to authenticated using ((select public.is_staff()) and status = 'draft')
  with check ((select public.is_staff()) and status = 'draft');

create policy "staff all invoice lines" on public.invoice_lines
  for all to authenticated using ((select public.is_staff())) with check ((select public.is_staff()));

create policy "staff read catalog" on public.catalog_items
  for select to authenticated using ((select public.is_staff()));
create policy "admin write catalog" on public.catalog_items
  for all to authenticated using ((select public.is_admin())) with check ((select public.is_admin()));

-- Money movement is written only by trusted server code (service role) after it
-- has checked the user, the provider result and the invoice. Staff can read.
create policy "staff read payments" on public.payments
  for select to authenticated using ((select public.is_staff()));
create policy "staff read refunds" on public.refunds
  for select to authenticated using ((select public.is_staff()));
create policy "admin read audit" on public.audit_log
  for select to authenticated using ((select public.is_admin()));

-- ---------------------------------------------------------------------------
-- Realtime (live payment status on the till screen)
-- ---------------------------------------------------------------------------
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table public.payments, public.invoices;
  end if;
end;
$$;
