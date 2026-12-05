begin;
set search_path = public, extensions;
select plan(24);

insert into auth.users (id, email, aud, role) values
  ('00000000-0000-0000-0000-0000000000e1', 'till@example.test', 'authenticated', 'authenticated');
insert into staff_profiles (id, name, email, role, active) values
  ('00000000-0000-0000-0000-0000000000e1', 'Till', 'till@example.test', 'staff', true);
insert into staff_sessions (session_id, user_id, method, expires_at) values
  ('55555555-5555-5555-5555-5555555555e1', '00000000-0000-0000-0000-0000000000e1', 'email_code', now() + interval '1 hour');
update business_settings set vat_registered = true, default_vat_rate_bp = 2000, invoice_prefix = 'INV-',
  estimate_prefix = 'EST-', default_due_days = 0;

create or replace function pg_temp.act_as(uid text, sid text) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims',
    json_build_object('sub', uid, 'session_id', sid, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
end $$;

select pg_temp.act_as('00000000-0000-0000-0000-0000000000e1', '55555555-5555-5555-5555-5555555555e1');

-- A job with an approved estimate.
select lives_ok($$
  select create_job('{"reg":"IN11VCE","customer_name":"Ivy Customer","fault_description":"Service","keep_until":"2026-12-09"}'::jsonb)
$$, 'create a job that we keep until a date');
create temp table t_job on commit drop as
  select j.id from jobs j join vehicles v on v.id = j.vehicle_id where v.reg = 'IN11VCE';
grant select on t_job to authenticated;
select is((select keep_until from jobs where id = (select id from t_job)), '2026-12-09'::date, 'keep-until date is stored');

insert into invoices (kind, job_id, customer_id, vehicle_id, customer_name, vehicle_reg, created_by)
select 'estimate', j.id, j.customer_id, j.vehicle_id, 'Ivy Customer', 'IN11VCE', auth.uid() from jobs j where j.id = (select id from t_job);
create temp table t_est on commit drop as select id from invoices where kind = 'estimate' and vehicle_reg = 'IN11VCE';
grant select on t_est to authenticated;
select save_document_lines((select id from t_est), '[
  {"type":"labour","description":"Service","quantity":"2","unit_price_pence":6000,"vat_rate_bp":2000},
  {"type":"part","description":"Oil filter","quantity":"1","unit_price_pence":1250,"vat_rate_bp":2000}]'::jsonb);
select issue_estimate((select id from t_est));
select approve_estimate((select id from t_est), 'Ivy', (select id from t_est)::text || '/s.png');
select is((select status::text from jobs where id = (select id from t_job)), 'in_progress', 'approving the estimate starts the work');

-- Complete job -> invoice pre-filled from the estimate
create temp table t_inv on commit drop as select create_invoice_from_job((select id from t_job)) as id;
grant select on t_inv to authenticated;
select is((select count(*)::int from invoice_lines where invoice_id = (select id from t_inv)), 2, 'invoice copies the estimate lines');
select is((select total_pence from invoices where id = (select id from t_inv)), 15900, 'invoice total: (12000 + 1250) + 20% VAT = £159.00');
select is(create_invoice_from_job((select id from t_job)), (select id from t_inv), 'completing again opens the same invoice');

select throws_ok($$select record_manual_payment((select id from t_inv), 'cash', 100)$$, 'P0001',
  'This invoice isn''t waiting for payment', 'a draft cannot be paid');
select matches(issue_invoice((select id from t_inv)), '^INV-\d{4}$', 'issuing gives an INV- number');
select is((select status::text from jobs where id = (select id from t_job)), 'collected', 'issuing the invoice completes the job');
select is((select balance_due_pence from invoices where id = (select id from t_inv)), 15900, 'balance due is the total');
select throws_ok($$select save_document_lines((select id from t_inv), '[]'::jsonb)$$, 'P0001',
  'This invoice has been issued and is locked', 'issued invoice lines are locked');
update invoices set total_pence = 1 where id = (select id from t_inv);
select is((select total_pence from invoices where id = (select id from t_inv)), 15900, 'staff cannot edit an issued invoice directly');

-- Payments
select throws_ok($$select record_manual_payment((select id from t_inv), 'card_sumup', 15900)$$, 'P0001',
  'Card payments are taken on the card reader', 'card payments cannot be recorded by hand');
select throws_ok($$select record_manual_payment((select id from t_inv), 'cash', 20000)$$, 'P0001', null,
  'cannot take more than is owed');
select throws_ok($$select record_manual_payment((select id from t_inv), 'cash', 5000, 4000)$$, 'P0001',
  'The cash handed over is less than the amount', 'cash handed over must cover the amount');
select throws_ok($$insert into payments (invoice_id, reg, customer_name, amount_pence, method, status)
  values ((select id from t_inv), 'IN11VCE', 'Ivy', 15900, 'cash', 'successful')$$, '42501', null,
  'staff cannot write payments directly');
select lives_ok($$select record_manual_payment((select id from t_inv), 'cash', 5900, 6000)$$, 'part payment in cash');
select is((select status::text from invoices where id = (select id from t_inv)), 'part_paid', 'invoice is part paid');
select lives_ok($$select record_manual_payment((select id from t_inv), 'bank_transfer', 10000)$$, 'rest by bank transfer');
select is((select array[status::text, balance_due_pence::text] from invoices where id = (select id from t_inv)),
  array['paid', '0'], 'invoice is paid with nothing owing');
select isnt((select paid_at from invoices where id = (select id from t_inv)), null, 'paid time recorded');
select throws_ok($$select void_invoice((select id from t_inv), 'Mistake')$$, 'P0001',
  'Money has been taken on this invoice. Refund it before voiding', 'paid invoices cannot be voided');
delete from invoices where id = (select id from t_inv);
select is((select count(*)::int from invoices where id = (select id from t_inv)), 1, 'invoices are never deleted');
select isnt((select public_token from invoices where id = (select id from t_inv)), null, 'every invoice has a private download token');

reset role;
select finish();
rollback;
