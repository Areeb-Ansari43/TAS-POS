begin;
set search_path = public, extensions;
select plan(6);

insert into auth.users (id, email, aud, role) values
  ('00000000-0000-0000-0000-0000000000e1', 'cashup@example.test', 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-0000000000e2', 'other@example.test', 'authenticated', 'authenticated');
insert into staff_profiles (id, name, email, role, active) values
  ('00000000-0000-0000-0000-0000000000e1', 'Closer', 'cashup@example.test', 'staff', true);
insert into staff_sessions (session_id, user_id, method, expires_at) values
  ('88888888-8888-8888-8888-8888888888e1', '00000000-0000-0000-0000-0000000000e1', 'email_code', now() + interval '1 hour');

create or replace function pg_temp.act(uid text, sid text, r text) returns void language plpgsql as $$
begin
  execute 'reset role';
  perform set_config('request.jwt.claims', json_build_object('sub', uid, 'session_id', sid, 'role', r)::text, true);
  execute format('set local role %I', r);
end $$;

select pg_temp.act('00000000-0000-0000-0000-0000000000e1', '88888888-8888-8888-8888-8888888888e1', 'authenticated');
select lives_ok($$insert into cash_counts (business_day, counted_pence, float_pence, expected_pence) values (current_date, 15000, 5000, 15000)$$,
  'staff can save a cash count');
select is((select counted_by::text from cash_counts limit 1), '00000000-0000-0000-0000-0000000000e1', 'the count is signed by whoever saved it');
select throws_ok($$insert into cash_counts (business_day, counted_pence, expected_pence, counted_by) values (current_date, 1, 1, '00000000-0000-0000-0000-0000000000e2')$$,
  '42501', null, 'cannot save a count in someone else''s name');
select throws_ok($$insert into cash_counts (business_day, counted_pence, expected_pence) values (current_date + 2, 1, 1)$$,
  '42501', null, 'cannot count a future day');
select throws_ok($$update cash_counts set counted_pence = 1$$, '42501', null, 'saved counts cannot be edited');

select pg_temp.act('', '', 'anon');
select throws_ok($$select count(*) from cash_counts$$, '42501', null, 'signed-out visitors cannot read cash counts');

select * from finish();
rollback;
