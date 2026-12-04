begin;
set search_path = public, extensions;
select plan(30);

-- ---------------------------------------------------------------- fixtures
insert into auth.users (id, email, aud, role) values
  ('00000000-0000-0000-0000-0000000000d1', 'front@example.test', 'authenticated', 'authenticated');
insert into staff_profiles (id, name, email, role, active) values
  ('00000000-0000-0000-0000-0000000000d1', 'Front', 'front@example.test', 'staff', true);
insert into staff_sessions (session_id, user_id, method, expires_at) values
  ('44444444-4444-4444-4444-4444444444d1', '00000000-0000-0000-0000-0000000000d1', 'email_code', now() + interval '1 hour');
update business_settings set vat_registered = true, default_vat_rate_bp = 2000, job_prefix = 'JOB-', estimate_prefix = 'EST-';

create or replace function pg_temp.act_as(uid text, sid text) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims',
    json_build_object('sub', uid, 'session_id', sid, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
end $$;

-- ---------------------------------------------------------------- money maths
select is(line_net_pence(1.5, 3333), 5000, 'net: 1.5 x £33.33 rounds half-up to £50.00');
select is(line_net_pence(0.25, 6500), 1625, 'net: 15 minutes at £65/h is £16.25');
select is(line_net_pence(3, 1999), 5997, 'net: 3 x £19.99');
select is(line_vat_pence(1625, 2000), 325, 'VAT: 20% of £16.25 is £3.25');
select is(line_vat_pence(1, 2000), 0, 'VAT: 20% of 1p rounds to 0p');
select is(line_vat_pence(3, 2000), 1, 'VAT: 20% of 3p (0.6p) rounds to 1p');
select is(line_vat_pence(5485, 0), 0, 'VAT: zero-rated MOT line has no VAT');

-- ---------------------------------------------------------------- create_job
select pg_temp.act_as('00000000-0000-0000-0000-0000000000d1', '44444444-4444-4444-4444-4444444444d1');

select lives_ok($$
  select create_job('{"reg":"gh 34 ijk","customer_name":"Jane Doe","customer_phone":"07700 900123",
                      "make":"FORD","model":"Fiesta","fault_description":"Brakes squeal","mileage_in":"42000"}'::jsonb)
$$, 'staff can create a job with a new customer and vehicle in one go');

select is((select reg from vehicles where reg = 'GH34IJK'), 'GH34IJK', 'job created the vehicle with a normalised reg');
select is((select count(*)::int from customers where name = 'Jane Doe'), 1, 'job created the customer');
select matches((select job_number from jobs j join vehicles v on v.id = j.vehicle_id where v.reg = 'GH34IJK'),
  '^JOB-\d{4}$', 'job gets a JOB-0000 number');
select is((select status::text from jobs j join vehicles v on v.id = j.vehicle_id where v.reg = 'GH34IJK'), 'quote',
  'new job starts as a quote');
select is((select count(*)::int from job_events e join jobs j on j.id = e.job_id join vehicles v on v.id = j.vehicle_id
            where v.reg = 'GH34IJK' and e.kind = 'created'), 1, 'creating a job records a timeline event');

select throws_ok($$select create_job('{"reg":"LM56NOP"}'::jsonb)$$, 'P0001', 'Enter the customer''s name',
  'a job needs a customer name');
select throws_ok($$select create_job('{"customer_name":"X"}'::jsonb)$$, 'P0001', 'Enter the vehicle registration',
  'a job needs a registration');

-- second job for the same car reuses the vehicle and links to an existing customer
select lives_ok($$
  select create_job(jsonb_build_object('reg','GH34IJK','customer_id',(select id from customers where name='Jane Doe')))
$$, 'a returning vehicle reuses its record');
select is((select count(*)::int from vehicles where reg = 'GH34IJK'), 1, 'still one vehicle for that reg');

-- ---------------------------------------------------------------- status workflow
create temp table t_job on commit drop as
  select j.id from jobs j join vehicles v on v.id = j.vehicle_id where v.reg = 'GH34IJK' order by j.created_at limit 1;
grant select on t_job to authenticated;

select throws_ok($$update jobs set status = 'collected' where id = (select id from t_job)$$, 'P0001',
  'A job can''t go from quote to collected', 'a quote cannot jump straight to collected');
select lives_ok($$update jobs set status = 'approved' where id = (select id from t_job)$$, 'quote -> approved');
select lives_ok($$update jobs set status = 'in_progress' where id = (select id from t_job)$$, 'approved -> in progress');
select lives_ok($$update jobs set status = 'ready' where id = (select id from t_job)$$, 'in progress -> ready');
select isnt((select date_ready from jobs where id = (select id from t_job)), null, 'ready sets the ready time');
select throws_ok($$update jobs set status = 'cancelled' where id = (select id from t_job)$$, 'P0001', null,
  'a finished job cannot be cancelled');
select throws_ok($$delete from jobs where id = (select id from t_job)$$, 'P0001', null, 'job cards are never deleted');

-- ---------------------------------------------------------------- estimates
insert into invoices (kind, job_id, customer_id, vehicle_id, customer_name, vehicle_reg, created_by)
select 'estimate', j.id, j.customer_id, j.vehicle_id, 'Jane Doe', 'GH34IJK', auth.uid() from jobs j where j.id = (select id from t_job);
create temp table t_est on commit drop as select id from invoices where kind = 'estimate' and vehicle_reg = 'GH34IJK';
grant select on t_est to authenticated;

select lives_ok($$
  select save_document_lines((select id from t_est), '[
    {"type":"labour","description":"Replace front pads","quantity":"1.5","unit_price_pence":6500,"vat_rate_bp":2000},
    {"type":"part","description":"Front brake pads","part_number":"BP-1","quantity":"1","unit_price_pence":3999,"vat_rate_bp":2000},
    {"type":"mot","description":"MOT test","quantity":"1","unit_price_pence":5485,"vat_rate_bp":0}
  ]'::jsonb, 'Valid for 30 days')
$$, 'staff can save estimate lines');
select is((select array[subtotal_pence, vat_total_pence, total_pence] from invoices where id = (select id from t_est)),
  array[19234, 2750, 21984], 'totals: 9750 + 3999 + 5485 net, VAT 1950 + 800, total £219.84');

select throws_ok($$select approve_estimate((select id from t_est), 'Jane', (select id from t_est)::text || '/sig.png')$$,
  'P0001', 'Issue the estimate before the customer approves it', 'a draft estimate cannot be approved');
select matches(issue_estimate((select id from t_est)), '^EST-\d{4}$', 'issuing gives an EST- number');
select throws_ok($$select save_document_lines((select id from t_est), '[]'::jsonb)$$, 'P0001',
  'This estimate has been issued and is locked', 'issued estimates are locked');
select lives_ok($$select approve_estimate((select id from t_est), 'Jane Doe', (select id from t_est)::text || '/sig1.png')$$,
  'an issued estimate can be approved with a name and signature');

reset role;
select finish();
rollback;
