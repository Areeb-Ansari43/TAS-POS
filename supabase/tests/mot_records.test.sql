begin;
set search_path = public, extensions;
select plan(14);

insert into auth.users (id, email, aud, role) values
  ('00000000-0000-0000-0000-0000000000d1', 'mottill@example.test', 'authenticated', 'authenticated');
insert into staff_profiles (id, name, email, role, active) values
  ('00000000-0000-0000-0000-0000000000d1', 'Tester', 'mottill@example.test', 'staff', true);
insert into staff_sessions (session_id, user_id, method, expires_at) values
  ('77777777-7777-7777-7777-7777777777d1', '00000000-0000-0000-0000-0000000000d1', 'email_code', now() + interval '1 hour');

create or replace function pg_temp.till() returns void language plpgsql as $$
begin
  execute 'reset role';
  perform set_config('request.jwt.claims',
    json_build_object('sub', '00000000-0000-0000-0000-0000000000d1', 'session_id', '77777777-7777-7777-7777-7777777777d1', 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
end $$;
create or replace function pg_temp.anon() returns void language plpgsql as $$
begin
  execute 'reset role';
  perform set_config('request.jwt.claims', '{"role":"anon"}', true);
  execute 'set local role anon';
end $$;

create temp table t_ids (name text primary key, id uuid) on commit drop;
grant all on t_ids to authenticated, anon;

select pg_temp.till();
insert into t_ids select 'job1', create_job('{"reg":"MO70TST","customer_name":"Mo Tee","fault_description":"MOT","status":"in_progress"}'::jsonb);
insert into t_ids select 'job2', create_job('{"reg":"MO70TST","customer_name":"Mo Tee","fault_description":"MOT retest","status":"in_progress"}'::jsonb);

-- Same reg twice: one vehicle, both jobs in its history.
select is((select count(*)::int from jobs j join vehicles v on v.id = j.vehicle_id where v.reg = 'MO70TST'), 2,
  'a second job for the same reg joins the same vehicle');

-- ---- Validation ----------------------------------------------------------
select throws_ok($$select record_mot_result((select id from t_ids where name = 'job1'), '{"result":"nope"}')$$, 'P0001',
  'Pick the MOT result', 'result must be pass / pass_advisories / fail');
select throws_ok($$select record_mot_result((select id from t_ids where name = 'job1'), '{"result":"pass"}')$$, 'P0001',
  'Enter the new MOT expiry date', 'a pass needs an expiry date');
select throws_ok($$select record_mot_result((select id from t_ids where name = 'job1'), '{"result":"fail"}')$$, 'P0001',
  'Enter what it failed on',
  'a fail needs the reasons');
select throws_ok($$select record_mot_result((select id from t_ids where name = 'job1'),
  jsonb_build_object('result', 'pass', 'test_date', (current_date + 5)::text, 'expiry_date', (current_date + 400)::text))$$, 'P0001',
  'The test date can''t be in the future', 'no future test dates');

-- ---- A fail, then a pass on the retest -----------------------------------
select lives_ok($$select record_mot_result((select id from t_ids where name = 'job1'),
  jsonb_build_object('result', 'fail', 'test_date', (current_date - 3)::text, 'failure_reasons', 'Nearside brake imbalance', 'mileage', 81000))$$,
  'a fail is recorded');
select is((select array[mot_status, last_mileage::text] from vehicles where reg = 'MO70TST'), array['Failed', '81000'],
  'the vehicle shows the failed MOT and the mileage');
select is((select is_mot from jobs where id = (select id from t_ids where name = 'job1')), true, 'the job is marked as an MOT');

select lives_ok($$select record_mot_result((select id from t_ids where name = 'job2'),
  jsonb_build_object('result', 'pass_advisories', 'test_date', current_date::text, 'expiry_date', (current_date + 364)::text,
                     'certificate_number', 'ab12 3456 7890', 'advisories', 'Tyres close to limit', 'mileage', 81005))$$,
  'the retest pass is recorded');
select is((select array[mot_status, mot_expiry_date::text] from vehicles where reg = 'MO70TST'), array['Valid', (current_date + 364)::text],
  'a pass moves the vehicle MOT expiry forward');
select is((select certificate_number from mot_records where job_id = (select id from t_ids where name = 'job2')), 'AB12 3456 7890',
  'certificate number is stored in capitals');

-- Correcting a result updates it rather than adding a second one.
select record_mot_result((select id from t_ids where name = 'job2'),
  jsonb_build_object('result', 'pass', 'test_date', current_date::text, 'expiry_date', (current_date + 364)::text));
select is((select count(*)::int from mot_records where job_id = (select id from t_ids where name = 'job2')), 1, 'one MOT record per job');

-- ---- Writes only through the function; nothing for the public -----------
select throws_ok($$insert into mot_records (job_id, vehicle_id, test_date, result, expiry_date)
  select id, vehicle_id, current_date, 'pass', current_date + 365 from jobs where id = (select id from t_ids where name = 'job1')$$,
  '42501', null, 'staff cannot write MOT records directly');

select pg_temp.anon();
select throws_ok($$select record_mot_result((select id from t_ids where name = 'job1'), '{"result":"pass"}')$$, '42501', null,
  'signed-out visitors cannot record MOTs');

select * from finish();
rollback;
