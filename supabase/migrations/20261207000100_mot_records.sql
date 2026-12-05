-- MOTs done at the garage.
--
-- A job card can be marked as an MOT. When the test is done, staff record the
-- result (pass / pass with advisories / fail), test date, expiry, mileage and the
-- certificate number. Results show in the vehicle's MOT section as "Our MOT",
-- next to the DVSA history. A pass moves the vehicle's MOT expiry forward.
-- Safe to run more than once.

alter table public.jobs add column if not exists is_mot boolean not null default false;

do $$ begin
  create type public.mot_result as enum ('pass', 'pass_advisories', 'fail');
exception when duplicate_object then null; end $$;

create table if not exists public.mot_records (
  id                  uuid primary key default gen_random_uuid(),
  job_id              uuid not null unique references public.jobs (id),
  vehicle_id          uuid not null references public.vehicles (id),
  test_date           date not null,
  result              public.mot_result not null,
  expiry_date         date,
  mileage             integer check (mileage is null or mileage between 0 and 2000000),
  certificate_number  text check (certificate_number is null or length(certificate_number) <= 40),
  advisories          text check (advisories is null or length(advisories) <= 4000),
  failure_reasons     text check (failure_reasons is null or length(failure_reasons) <= 4000),
  tester              text check (tester is null or length(tester) <= 80),
  recorded_by         uuid references auth.users (id),
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now(),
  constraint mot_records_pass_has_expiry check (result = 'fail' or expiry_date is not null),
  constraint mot_records_expiry_after_test check (expiry_date is null or expiry_date > test_date),
  constraint mot_records_fail_has_reasons check (result <> 'fail' or length(trim(coalesce(failure_reasons, ''))) > 0)
);
create index if not exists mot_records_vehicle_idx on public.mot_records (vehicle_id, test_date desc);

drop trigger if exists mot_records_updated_at on public.mot_records;
create trigger mot_records_updated_at before update on public.mot_records
  for each row execute function public.set_updated_at();

alter table public.mot_records enable row level security;
drop policy if exists "staff read mot records" on public.mot_records;
create policy "staff read mot records" on public.mot_records for select to authenticated using (public.is_staff());
-- No insert/update/delete policies: writes go through record_mot_result only.
revoke insert, update, delete on public.mot_records from authenticated;
grant select on public.mot_records to authenticated;
grant all on public.mot_records to service_role;

alter table public.job_events drop constraint if exists job_events_kind_check;
alter table public.job_events add constraint job_events_kind_check check (kind in (
  'created', 'status', 'note', 'estimate_issued', 'estimate_approved', 'estimate_declined',
  'invoice_issued', 'payment', 'invoice_void', 'refund', 'mot'));

-- Record (or correct) the MOT result for a job. Staff only.
create or replace function public.record_mot_result(p_job_id uuid, p jsonb)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  j public.jobs%rowtype;
  v_id uuid;
  v_result public.mot_result;
  v_test date := coalesce(nullif(p ->> 'test_date', '')::date, (now() at time zone 'Europe/London')::date);
  v_expiry date := nullif(p ->> 'expiry_date', '')::date;
  v_mileage integer := nullif(p ->> 'mileage', '')::integer;
  v_latest boolean;
  v_label text;
begin
  if not public.is_staff() then
    raise exception 'Sign in to record MOTs';
  end if;
  select * into j from public.jobs where id = p_job_id for update;
  if not found then
    raise exception 'Job not found';
  end if;
  if j.status = 'cancelled' then
    raise exception 'This job was cancelled. Reopen it first';
  end if;
  begin
    v_result := (p ->> 'result')::public.mot_result;
  exception when others then
    raise exception 'Pick the MOT result';
  end;
  if v_result is null then
    raise exception 'Pick the MOT result';
  end if;
  if v_test > (now() at time zone 'Europe/London')::date then
    raise exception 'The test date can''t be in the future';
  end if;
  if v_result = 'fail' then
    if length(trim(coalesce(p ->> 'failure_reasons', ''))) = 0 then
      raise exception 'Enter what it failed on';
    end if;
    v_expiry := null;
  elsif v_expiry is null then
    raise exception 'Enter the new MOT expiry date';
  end if;

  insert into public.mot_records (job_id, vehicle_id, test_date, result, expiry_date, mileage, certificate_number,
                                  advisories, failure_reasons, tester, recorded_by)
  values (j.id, j.vehicle_id, v_test, v_result, v_expiry, v_mileage,
          nullif(upper(trim(p ->> 'certificate_number')), ''), nullif(trim(p ->> 'advisories'), ''),
          nullif(trim(p ->> 'failure_reasons'), ''), nullif(trim(p ->> 'tester'), ''), auth.uid())
  on conflict (job_id) do update
     set test_date = excluded.test_date, result = excluded.result, expiry_date = excluded.expiry_date,
         mileage = excluded.mileage, certificate_number = excluded.certificate_number,
         advisories = excluded.advisories, failure_reasons = excluded.failure_reasons,
         tester = excluded.tester, recorded_by = excluded.recorded_by
  returning id into v_id;

  update public.jobs set is_mot = true where id = j.id and not is_mot;

  -- The newest of our tests decides the vehicle's MOT status shown in the app.
  select not exists (
    select 1 from public.mot_records r
     where r.vehicle_id = j.vehicle_id and r.id <> v_id and r.test_date > v_test
  ) into v_latest;
  if v_latest then
    update public.vehicles
       set mot_status = case when v_result = 'fail' then 'Failed' else 'Valid' end,
           mot_expiry_date = case
             when v_result = 'fail' then mot_expiry_date
             else greatest(coalesce(mot_expiry_date, v_expiry), v_expiry) end,
           last_mileage = greatest(coalesce(v_mileage, last_mileage), coalesce(last_mileage, 0))
     where id = j.vehicle_id;
  end if;

  v_label := case v_result when 'pass' then 'MOT passed' when 'pass_advisories' then 'MOT passed with advisories' else 'MOT failed' end;
  insert into public.job_events (job_id, kind, note, created_by)
  values (j.id, 'mot', v_label || coalesce(' · expires ' || to_char(v_expiry, 'DD Mon YYYY'), ''), auth.uid());
  return v_id;
end;
$$;

revoke all on function public.record_mot_result(uuid, jsonb) from public, anon;
grant execute on function public.record_mot_result(uuid, jsonb) to authenticated;
