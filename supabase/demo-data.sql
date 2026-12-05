-- Demo data for trying the app out. LOCAL OR TEST PROJECTS ONLY.
--
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f supabase/demo-data.sql
--
-- Needs an admin account first (npm run create-admin). Everything goes through
-- the same database functions the app uses, signed in as that admin, so all the
-- normal rules apply. Every demo reg starts "DM" and every demo customer has
-- "(demo)" after the name, so it's easy to spot. Running it twice does nothing
-- the second time. Payments are dated now, so they land in today's takings.

begin;

do $$
begin
  if not exists (select 1 from public.staff_profiles where role = 'admin' and active) then
    raise exception 'Create an admin first: npm run create-admin';
  end if;
end $$;

-- A short-lived staff session for the first admin, so is_staff() passes.
create temp table demo_actor on commit drop as
  select id as user_id, gen_random_uuid() as session_id
    from public.staff_profiles where role = 'admin' and active order by created_at limit 1;
insert into public.staff_sessions (session_id, user_id, method, expires_at)
  select session_id, user_id, 'email_code', now() + interval '10 minutes' from demo_actor;
grant select on demo_actor to authenticated;

select set_config('request.jwt.claims',
  (select json_build_object('sub', user_id, 'session_id', session_id, 'role', 'authenticated')::text from demo_actor), true);
set local role authenticated;

do $$
declare
  j uuid;
  inv uuid;
  ln constant text := '"vat_rate_bp":2000';
begin
  if exists (select 1 from public.vehicles where reg like 'DM%') then
    raise notice 'Demo data is already there. Nothing added.';
    return;
  end if;

  -- 0. A few parts on the shelf (one running low).
  perform public.save_part('{"name":"Oil filter (Ford 1.0 EcoBoost)","part_number":"DM-OF-101","location":"Rack A1","supplier":"Euro Car Parts","cost_pence":420,"sell_pence":895,"low_stock_at":2,"opening_qty":6}'::jsonb);
  perform public.save_part('{"name":"5W-30 engine oil (5L)","part_number":"DM-OIL-5L","location":"Oil bay","supplier":"Euro Car Parts","cost_pence":1900,"sell_pence":3450,"low_stock_at":2,"opening_qty":4}'::jsonb);
  perform public.save_part('{"name":"Front brake pads (Corsa E)","part_number":"DM-BP-220","location":"Rack B2","supplier":"GSF","cost_pence":1650,"sell_pence":4200,"low_stock_at":2,"opening_qty":2}'::jsonb);

  -- 1. Paid service, cash.
  j := public.create_job(jsonb_build_object('reg', 'DM19SRV', 'customer_name', 'Sam Harper (demo)', 'customer_phone', '07700 900101',
        'customer_email', 'sam.demo@example.com', 'make', 'FORD', 'model', 'FOCUS', 'colour', 'BLUE', 'year', 2019,
        'mileage_in', 61250, 'fault_description', 'Full service and check brakes', 'status', 'in_progress'));
  inv := public.create_invoice_from_job(j);
  perform public.save_document_lines(inv, format('[
    {"type":"labour","description":"Full service","quantity":"2","unit_price_pence":6500,%1$s},
    {"type":"part","description":"Oil filter","part_number":"DM-OF-101","quantity":"1","unit_price_pence":895,%1$s},
    {"type":"part","description":"5W-30 engine oil (5L)","part_number":"DM-OIL-5L","quantity":"1","unit_price_pence":3450,%1$s},
    {"type":"sundry","description":"Shop sundries","quantity":"1","unit_price_pence":500,%1$s}]', ln)::jsonb);
  perform public.issue_invoice(inv);
  perform public.record_manual_payment(inv, 'cash', (select balance_due_pence from public.invoices where id = inv), 25000);

  -- 2. The same car back again: a second job in its history, still in the workshop.
  perform public.create_job(jsonb_build_object('reg', 'DM19SRV', 'customer_name', 'Sam Harper (demo)',
        'mileage_in', 61900, 'fault_description', 'Knocking from front left over bumps', 'status', 'in_progress'));

  -- 3. MOT at the garage: failed, then passed on the retest.
  j := public.create_job(jsonb_build_object('reg', 'DM15MOT', 'customer_name', 'Priya Shah (demo)', 'customer_phone', '07700 900202',
        'make', 'VAUXHALL', 'model', 'CORSA', 'colour', 'RED', 'year', 2015, 'mileage_in', 88410,
        'fault_description', 'MOT', 'status', 'in_progress'));
  update public.jobs set is_mot = true where id = j;
  perform public.record_mot_result(j, jsonb_build_object('result', 'fail', 'test_date', (current_date - 2)::text,
        'failure_reasons', 'Nearside front brake pads worn below 1.5mm', 'mileage', 88410));
  j := public.create_job(jsonb_build_object('reg', 'DM15MOT', 'customer_name', 'Priya Shah (demo)',
        'mileage_in', 88415, 'fault_description', 'MOT retest after front pads', 'status', 'in_progress'));
  update public.jobs set is_mot = true where id = j;
  perform public.record_mot_result(j, jsonb_build_object('result', 'pass_advisories', 'test_date', current_date::text,
        'expiry_date', (current_date + 364)::text, 'certificate_number', 'DEMO 1234 5678',
        'advisories', 'Offside rear tyre close to the legal limit', 'mileage', 88415, 'tester', 'Demo Tester'));
  inv := public.create_invoice_from_job(j);
  perform public.save_document_lines(inv, format('[
    {"type":"mot","description":"MOT test","quantity":"1","unit_price_pence":5485,"vat_rate_bp":0},
    {"type":"part","description":"Front brake pads","part_number":"DM-BP-220","quantity":"1","unit_price_pence":4200,%1$s},
    {"type":"labour","description":"Fit front brake pads","quantity":"1","unit_price_pence":6500,%1$s}]', ln)::jsonb);
  perform public.issue_invoice(inv);
  perform public.record_manual_payment(inv, 'bank_transfer', (select balance_due_pence from public.invoices where id = inv));

  -- 4. Issued, part paid: the rest still owed.
  j := public.create_job(jsonb_build_object('reg', 'DM68CLT', 'customer_name', 'Tom Baker Plumbing (demo)', 'customer_phone', '07700 900303',
        'make', 'VOLKSWAGEN', 'model', 'TRANSPORTER', 'colour', 'WHITE', 'year', 2018, 'mileage_in', 142300,
        'fault_description', 'Clutch slipping', 'status', 'in_progress'));
  inv := public.create_invoice_from_job(j);
  perform public.save_document_lines(inv, format('[
    {"type":"part","description":"Clutch kit with dual-mass flywheel","quantity":"1","unit_price_pence":48500,%1$s},
    {"type":"labour","description":"Replace clutch and flywheel","quantity":"6","unit_price_pence":6500,%1$s}]', ln)::jsonb);
  perform public.issue_invoice(inv);
  perform public.record_manual_payment(inv, 'bank_transfer', 40000);

  -- 5. Done, invoice still a draft (ready to take payment).
  j := public.create_job(jsonb_build_object('reg', 'DM21EVC', 'customer_name', 'Alex Morgan (demo)', 'customer_phone', '07700 900404',
        'make', 'TESLA', 'model', 'MODEL 3', 'colour', 'WHITE', 'year', 2021, 'mileage_in', 35020,
        'fault_description', 'Cabin filter and wiper blades', 'status', 'in_progress'));
  inv := public.create_invoice_from_job(j);
  perform public.save_document_lines(inv, format('[
    {"type":"part","description":"Cabin air filter","quantity":"1","unit_price_pence":2800,%1$s},
    {"type":"part","description":"Wiper blades (pair)","quantity":"1","unit_price_pence":2400,%1$s},
    {"type":"labour","description":"Fit filter and blades","quantity":"0.5","unit_price_pence":6500,%1$s}]', ln)::jsonb);

  -- 6. A quote waiting on the customer.
  perform public.create_job(jsonb_build_object('reg', 'DM12QTE', 'customer_name', 'Jo Evans (demo)', 'customer_phone', '07700 900505',
        'make', 'BMW', 'model', '320D', 'colour', 'BLACK', 'year', 2012, 'mileage_in', 121800,
        'fault_description', 'Price for timing chain', 'status', 'quote'));

  raise notice 'Demo data added: 3 parts, 5 vehicles, 7 job cards, 4 invoices.';
end $$;

reset role;
delete from public.staff_sessions where session_id = (select session_id from demo_actor);
commit;
