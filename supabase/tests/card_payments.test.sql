begin;
set search_path = public, extensions;
select plan(28);

insert into auth.users (id, email, aud, role) values
  ('00000000-0000-0000-0000-0000000000c1', 'cardtill@example.test', 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-0000000000c2', 'cardboss@example.test', 'authenticated', 'authenticated');
insert into staff_profiles (id, name, email, role, active) values
  ('00000000-0000-0000-0000-0000000000c1', 'Till', 'cardtill@example.test', 'staff', true),
  ('00000000-0000-0000-0000-0000000000c2', 'Boss', 'cardboss@example.test', 'admin', true);
insert into staff_sessions (session_id, user_id, method, expires_at) values
  ('66666666-6666-6666-6666-6666666666c1', '00000000-0000-0000-0000-0000000000c1', 'email_code', now() + interval '1 hour'),
  ('66666666-6666-6666-6666-6666666666c2', '00000000-0000-0000-0000-0000000000c2', 'email_code', now() + interval '1 hour');
update business_settings set vat_registered = false, invoice_prefix = 'INV-', default_due_days = 0;

create or replace function pg_temp.act_as(uid text, sid text) returns void language plpgsql as $$
begin
  execute 'reset role';
  perform set_config('request.jwt.claims',
    json_build_object('sub', uid, 'session_id', sid, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
end $$;
create or replace function pg_temp.as_server() returns void language plpgsql as $$
begin
  execute 'reset role';
  perform set_config('request.jwt.claims', json_build_object('role', 'service_role')::text, true);
  execute 'set local role service_role';
end $$;
create or replace function pg_temp.till() returns void language sql as $$
  select pg_temp.act_as('00000000-0000-0000-0000-0000000000c1', '66666666-6666-6666-6666-6666666666c1');
$$;
create or replace function pg_temp.boss() returns void language sql as $$
  select pg_temp.act_as('00000000-0000-0000-0000-0000000000c2', '66666666-6666-6666-6666-6666666666c2');
$$;

-- Two issued invoices: £100 and £40.
select pg_temp.till();
create temp table t on commit drop as select 1 as k;
grant all on t to authenticated, service_role;
create temp table t_ids (name text primary key, id uuid) on commit drop;
grant all on t_ids to authenticated, service_role;

select create_job('{"reg":"CA12RDS","customer_name":"Carla Card","fault_description":"Clutch"}'::jsonb);
select create_job('{"reg":"CA13RDS","customer_name":"Manny Manual","fault_description":"Tyres"}'::jsonb);
insert into t_ids select 'inv', create_invoice_from_job((select j.id from jobs j join vehicles v on v.id = j.vehicle_id where v.reg = 'CA12RDS'));
insert into t_ids select 'inv2', create_invoice_from_job((select j.id from jobs j join vehicles v on v.id = j.vehicle_id where v.reg = 'CA13RDS'));
select save_document_lines((select id from t_ids where name = 'inv'), '[{"type":"labour","description":"Clutch","quantity":"1","unit_price_pence":10000,"vat_rate_bp":0}]'::jsonb);
select save_document_lines((select id from t_ids where name = 'inv2'), '[{"type":"part","description":"Tyre","quantity":"1","unit_price_pence":4000,"vat_rate_bp":0}]'::jsonb);
select issue_invoice((select id from t_ids where name = 'inv'));
select issue_invoice((select id from t_ids where name = 'inv2'));

-- ---- Starting a card payment -------------------------------------------
select throws_ok($$select start_card_payment((select id from t_ids where name = 'inv'), 10000, '')$$, 'P0001',
  'Pair the card reader in Settings first', 'needs a paired reader');
select throws_ok($$select start_card_payment((select id from t_ids where name = 'inv'), 10001, 'rdr_1')$$, 'P0001', null,
  'cannot charge more than is owed');
insert into t_ids select 'pay', start_card_payment((select id from t_ids where name = 'inv'), 10000, 'rdr_1');
select is((select status::text from payments where id = (select id from t_ids where name = 'pay')), 'pending', 'card payment starts pending');
select is((select array[status::text, amount_paid_pence::text] from invoices where id = (select id from t_ids where name = 'inv')),
  array['issued', '0'], 'a pending card payment is not counted as paid');
select throws_ok($$select start_card_payment((select id from t_ids where name = 'inv'), 10000, 'rdr_1')$$, 'P0001',
  'A card payment is already waiting on the reader', 'only one card payment at a time per invoice');
select throws_ok($$select record_manual_payment((select id from t_ids where name = 'inv'), 'cash', 100)$$, 'P0001',
  'A card payment is in progress on the reader. Finish or cancel it first', 'no cash while the reader is mid-payment');
select throws_ok($$select void_invoice((select id from t_ids where name = 'inv'), 'oops')$$, 'P0001',
  'A card payment is in progress on the reader. Finish or cancel it first', 'no void while the reader is mid-payment');

-- ---- Only the server can settle ----------------------------------------
select throws_ok($$select settle_card_payment((select id from t_ids where name = 'pay'), 'successful', 10000)$$, '42501', null,
  'staff cannot mark a card payment successful');
select throws_ok($$select attach_card_checkout((select id from t_ids where name = 'pay'), 'ctx', 'chk')$$, '42501', null,
  'staff cannot attach SumUp checkouts');
update payments set status = 'successful', paid_at = now() where id = (select id from t_ids where name = 'pay');
select is((select status::text from payments where id = (select id from t_ids where name = 'pay')), 'pending',
  'staff cannot flip a payment to successful directly');

select pg_temp.as_server();
select lives_ok($$select attach_card_checkout((select id from t_ids where name = 'pay'), 'ctx-1', 'chk-1')$$, 'server attaches the SumUp checkout');
select throws_ok($$select settle_card_payment((select id from t_ids where name = 'pay'), 'successful', 9999)$$, 'P0001', null,
  'a confirmed amount that does not match is rejected');
select is(settle_card_payment((select id from t_ids where name = 'pay'), 'successful', 10000, 'TXCODE1', 'txid-1', 'VISA', '4242'),
  'successful'::payment_status, 'server settles after SumUp confirms');
select is(settle_card_payment((select id from t_ids where name = 'pay'), 'failed'), 'successful'::payment_status,
  'a late "failed" cannot undo a confirmed payment');
select is((select array[status::text, balance_due_pence::text] from invoices where id = (select id from t_ids where name = 'inv')),
  array['paid', '0'], 'invoice is paid once, not twice');

-- ---- Refunds -----------------------------------------------------------
select pg_temp.till();
select throws_ok($$select start_refund((select id from t_ids where name = 'pay'), 1000, 'Part returned')$$, 'P0001',
  'Only an admin can refund payments', 'staff cannot refund');
select pg_temp.boss();
select throws_ok($$select start_refund((select id from t_ids where name = 'pay'), 10001, 'Too much')$$, 'P0001', null,
  'cannot refund more than was paid');
insert into t_ids select 'ref1', start_refund((select id from t_ids where name = 'pay'), 2500, 'Part returned');
select is((select array[status, method::text] from refunds where id = (select id from t_ids where name = 'ref1')),
  array['pending', 'card_sumup'], 'a card refund waits for SumUp');
select is((select refunded_pence from payments where id = (select id from t_ids where name = 'pay')), 0,
  'nothing is marked refunded until SumUp accepts it');
select throws_ok($$select start_refund((select id from t_ids where name = 'pay'), 100, 'Again')$$, 'P0001',
  'A refund for this payment is already being processed', 'one refund in flight at a time');
select throws_ok($$select finish_refund((select id from t_ids where name = 'ref1'), true)$$, '42501', null,
  'staff cannot complete a SumUp refund');

select pg_temp.as_server();
select finish_refund((select id from t_ids where name = 'ref1'), true, 'TXCODE1');
select pg_temp.boss();
select is((select array[status::text, refunded_pence::text] from payments where id = (select id from t_ids where name = 'pay')),
  array['part_refunded', '2500'], 'payment shows the part refund');
insert into t_ids select 'ref2', start_refund((select id from t_ids where name = 'pay'), 7500, 'Rest returned');
select pg_temp.as_server();
select finish_refund((select id from t_ids where name = 'ref2'), true);
select pg_temp.boss();
select is((select array[status::text, refunded_pence::text] from invoices where id = (select id from t_ids where name = 'inv')),
  array['refunded', '10000'], 'fully refunded invoice shows as refunded');
select lives_ok($$select void_invoice((select id from t_ids where name = 'inv'), 'Customer cancelled')$$,
  'an invoice can be voided once everything is refunded');

-- ---- Card paid on another terminal (admin only) -------------------------
select pg_temp.till();
select throws_ok($$select record_manual_card_payment((select id from t_ids where name = 'inv2'), 4000, 'ABC123')$$, 'P0001',
  'Only an admin can record a card payment taken on another terminal', 'staff cannot record other-terminal card payments');
select pg_temp.boss();
select throws_ok($$select record_manual_card_payment((select id from t_ids where name = 'inv2'), 4000, ' ')$$, 'P0001',
  'Enter the receipt or transaction code from the other terminal', 'a reference is required');
select lives_ok($$select record_manual_card_payment((select id from t_ids where name = 'inv2'), 4000, 'TERM-778', 'Solo battery flat')$$,
  'admin records a card payment from another terminal');
select is((select array[method::text, status::text, manual_reference] from payments where invoice_id = (select id from t_ids where name = 'inv2')),
  array['card_manual', 'successful', 'TERM-778'], 'it is labelled as a manual card payment with its reference');

select * from finish();
rollback;
