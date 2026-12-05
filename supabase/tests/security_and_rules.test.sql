begin;
set search_path = public, extensions;
select plan(32);

-- ---------------------------------------------------------------- fixtures
insert into auth.users (id, email, aud, role)
values
  ('00000000-0000-0000-0000-0000000000a1', 'owner@example.test', 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-0000000000b2', 'desk@example.test', 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-0000000000c3', 'gone@example.test', 'authenticated', 'authenticated');
insert into staff_profiles (id, name, email, role, active) values
  ('00000000-0000-0000-0000-0000000000a1', 'Owner', 'owner@example.test', 'admin', true),
  ('00000000-0000-0000-0000-0000000000b2', 'Desk', 'desk@example.test', 'staff', true),
  ('00000000-0000-0000-0000-0000000000c3', 'Gone', 'gone@example.test', 'staff', false);
-- verified sessions (2FA passed)
insert into staff_sessions (session_id, user_id, method, expires_at) values
  ('11111111-1111-1111-1111-1111111111a1', '00000000-0000-0000-0000-0000000000a1', 'email_code', now() + interval '1 hour'),
  ('11111111-1111-1111-1111-1111111111b2', '00000000-0000-0000-0000-0000000000b2', 'email_code', now() + interval '1 hour'),
  ('11111111-1111-1111-1111-1111111111c3', '00000000-0000-0000-0000-0000000000c3', 'email_code', now() + interval '1 hour'),
  ('11111111-1111-1111-1111-1111111111e0', '00000000-0000-0000-0000-0000000000b2', 'email_code', now() - interval '1 minute');

insert into customers (id, name) values ('22222222-2222-2222-2222-222222222222', 'John Smith');
insert into vehicles (id, customer_id, reg) values
  ('33333333-3333-3333-3333-333333333333', '22222222-2222-2222-2222-222222222222', 'ab12 cde');

-- ---------------------------------------------------------------- reg handling
select is((select reg from vehicles where id = '33333333-3333-3333-3333-333333333333'), 'AB12CDE',
  'reg is stored uppercase without spaces');
select throws_ok($$insert into vehicles (reg) values ('ab-12 cde')$$, '23505', null,
  'normalised reg is unique (AB-12 CDE clashes with AB12CDE)');

-- ---------------------------------------------------------------- RLS / 2FA
create or replace function pg_temp.act_as(uid text, sid text) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims',
    json_build_object('sub', uid, 'session_id', sid, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
end $$;

-- anon sees nothing and cannot even query
set local role anon;
select throws_ok($$select count(*) from customers$$, '42501', null, 'anon cannot read customers');
reset role;

-- password-only session (no 2FA row)
select pg_temp.act_as('00000000-0000-0000-0000-0000000000b2', '99999999-9999-9999-9999-999999999999');
select is((select count(*) from customers)::int, 0, 'session without 2FA sees no customers');
select is((select count(*) from staff_profiles)::int, 1, 'session without 2FA sees only its own profile');
select is(public.is_staff(), false, 'is_staff() false before 2FA');
select throws_ok($$insert into customers (name) values ('Hacker')$$, '42501', null,
  'session without 2FA cannot insert');
reset role;

-- expired 2FA session
select pg_temp.act_as('00000000-0000-0000-0000-0000000000b2', '11111111-1111-1111-1111-1111111111e0');
select is(public.is_staff(), false, 'expired 2FA session is not staff');
reset role;

-- inactive staff member, even with verified session
select pg_temp.act_as('00000000-0000-0000-0000-0000000000c3', '11111111-1111-1111-1111-1111111111c3');
select is((select count(*) from customers)::int, 0, 'deactivated staff see nothing');
reset role;

-- verified staff
select pg_temp.act_as('00000000-0000-0000-0000-0000000000b2', '11111111-1111-1111-1111-1111111111b2');
select is(public.is_staff(), true, 'verified staff is staff');
select is(public.is_admin(), false, 'staff is not admin');
select is((select count(*) from customers)::int, 1, 'verified staff read customers');
select lives_ok($$insert into customers (name) values ('Jane Doe')$$, 'verified staff can add customers');
select is((select count(*) from staff_profiles)::int, 3, 'verified staff see the team');
select is((select count(*) from audit_log)::int, 0, 'staff cannot read the audit log');
-- staff cannot change settings (policy filters the row out -> 0 rows updated)
update business_settings set business_name = 'Pwned';
select is((select business_name from business_settings), '', 'staff cannot change settings');
select throws_ok($$insert into payments (invoice_id, reg, customer_name, amount_pence, method, status)
  values (gen_random_uuid(), 'AB12CDE', 'X', 100, 'cash', 'successful')$$, '42501', null,
  'staff cannot write payments directly (server only)');
select throws_ok($$select public.take_document_number('invoice')$$, '42501', null,
  'staff cannot burn document numbers directly');
reset role;

-- admin
select pg_temp.act_as('00000000-0000-0000-0000-0000000000a1', '11111111-1111-1111-1111-1111111111a1');
select is(public.is_admin(), true, 'verified admin is admin');
update business_settings set business_name = 'The Auto Surgeon', vat_registered = true;
select is((select business_name from business_settings), 'The Auto Surgeon', 'admin can change settings');
select is((select count(*) from audit_log where action = 'settings.update' and user_id = '00000000-0000-0000-0000-0000000000a1')::int, 1, 'settings change is audited');
select ok((select details ? 'vat_registered' from audit_log where action = 'settings.update' and user_id = '00000000-0000-0000-0000-0000000000a1'),
  'audit records which fields changed');
reset role;

-- ---------------------------------------------------------------- numbering
select is(public.take_document_number('invoice'), 1::bigint, 'first invoice number is 1');
select is(public.take_document_number('invoice'), 2::bigint, 'numbers are sequential');
savepoint before_rollback;
select public.take_document_number('invoice');
rollback to savepoint before_rollback;
select is(public.take_document_number('invoice'), 3::bigint, 'a rolled-back issue does not leave a gap');

-- ---------------------------------------------------------------- invoices lock
insert into invoices (id, customer_id, vehicle_id, customer_name, vehicle_reg, total_pence)
values ('44444444-4444-4444-4444-444444444444', '22222222-2222-2222-2222-222222222222',
        '33333333-3333-3333-3333-333333333333', 'John Smith', 'AB12CDE', 1000);
insert into invoice_lines (invoice_id, type, description, unit_price_pence, line_total_pence)
values ('44444444-4444-4444-4444-444444444444', 'labour', 'Diagnostic', 1000, 1000);
update invoices set status = 'issued', invoice_number = 'INV-0003', issue_date = current_date
 where id = '44444444-4444-4444-4444-444444444444';
select throws_like($$update invoices set total_pence = 1 where id = '44444444-4444-4444-4444-444444444444'$$,
  '%locked%', 'issued invoices are locked');
select throws_like($$update invoice_lines set unit_price_pence = 1 where invoice_id = '44444444-4444-4444-4444-444444444444'$$,
  '%cannot be changed%', 'lines on issued invoices are locked');
select throws_like($$delete from invoices where id = '44444444-4444-4444-4444-444444444444'$$,
  '%never deleted%', 'invoices are never deleted');

-- ---------------------------------------------------------------- payment state machine
select throws_like($$insert into payments (invoice_id, reg, customer_name, amount_pence, method, status, paid_at)
  values ('44444444-4444-4444-4444-444444444444', 'AB12CDE', 'John Smith', 500, 'card_sumup', 'successful', now())$$,
  '%must start as pending%', 'card reader payment cannot be created as successful');
insert into payments (id, invoice_id, reg, customer_name, amount_pence, method, status)
values ('55555555-5555-5555-5555-555555555555', '44444444-4444-4444-4444-444444444444', 'AB12CDE', 'John Smith', 500, 'card_sumup', 'pending');
update payments set status = 'failed', failure_reason = 'Declined' where id = '55555555-5555-5555-5555-555555555555';
select throws_like($$update payments set status = 'successful', paid_at = now() where id = '55555555-5555-5555-5555-555555555555'$$,
  '%cannot move from failed to successful%', 'a failed payment can never become successful');
insert into payments (id, invoice_id, reg, customer_name, amount_pence, method, status, paid_at)
values ('66666666-6666-6666-6666-666666666666', '44444444-4444-4444-4444-444444444444', 'AB12CDE', 'John Smith', 500, 'cash', 'successful', '2001-01-01');
select ok((select paid_at > now() - interval '1 minute' from payments where id = '66666666-6666-6666-6666-666666666666'),
  'cash payment time is the server clock, not a typed date');
select throws_like($$update payments set amount_pence = 1 where id = '66666666-6666-6666-6666-666666666666'$$,
  '%amount cannot change%', 'payment amount is immutable');

select * from finish();
rollback;
