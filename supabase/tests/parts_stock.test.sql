begin;
set search_path = public, extensions;
select plan(16);

insert into auth.users (id, email, aud, role) values
  ('00000000-0000-0000-0000-0000000000e1', 'stock@example.test', 'authenticated', 'authenticated');
insert into staff_profiles (id, name, email, role, active) values
  ('00000000-0000-0000-0000-0000000000e1', 'Stocker', 'stock@example.test', 'staff', true);
insert into staff_sessions (session_id, user_id, method, expires_at) values
  ('77777777-7777-7777-7777-7777777777e1', '00000000-0000-0000-0000-0000000000e1', 'email_code', now() + interval '1 hour');

create or replace function pg_temp.till() returns void language plpgsql as $$
begin
  execute 'reset role';
  perform set_config('request.jwt.claims',
    json_build_object('sub', '00000000-0000-0000-0000-0000000000e1', 'session_id', '77777777-7777-7777-7777-7777777777e1', 'role', 'authenticated')::text, true);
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
insert into t_ids select 'pads', save_part('{"name":"Front brake pads","part_number":"bp-101","sell_pence":4200,"cost_pence":1800,"low_stock_at":2,"opening_qty":5}'::jsonb);
insert into t_ids select 'oil', save_part('{"name":"5W-30 oil 5L","part_number":"OIL-5W30","sell_pence":3450,"opening_qty":3}'::jsonb);

select is((select qty_in_stock from parts where id = (select id from t_ids where name = 'pads')), 5.00::numeric, 'opening stock is recorded');
select is((select part_number from parts where id = (select id from t_ids where name = 'pads')), 'BP-101', 'part numbers are stored in capitals');
select throws_ok($$select save_part('{"name":"Copy","part_number":"bp-101"}'::jsonb)$$, 'P0001', 'Another part already has the part number BP-101', 'part numbers are unique');
select throws_ok($$select save_part('{"name":"  "}'::jsonb)$$, 'P0001', 'Give the part a name', 'a part needs a name');

-- Goods in, a correction, a count
select is(adjust_stock((select id from t_ids where name = 'pads'), 'received', 4, 'Euro Car Parts'), 9.00::numeric, 'goods in adds to stock');
select throws_ok($$select adjust_stock((select id from t_ids where name = 'pads'), 'adjustment', -1, '')$$, 'P0001', 'Say why the stock changed', 'an adjustment needs a reason');
select is(adjust_stock((select id from t_ids where name = 'pads'), 'count', 8, 'Shelf count'), 8.00::numeric, 'a count sets the quantity');

-- Selling through an invoice
insert into t_ids select 'job', create_job('{"reg":"ST0CK1","customer_name":"Stock Test","fault_description":"Pads","status":"in_progress"}'::jsonb);
insert into t_ids select 'inv', create_invoice_from_job((select id from t_ids where name = 'job'));
select save_document_lines((select id from t_ids where name = 'inv'), jsonb_build_array(
  jsonb_build_object('type','part','description','Front brake pads','part_number','BP-101','part_id',(select id from t_ids where name = 'pads'),'quantity','2','unit_price_pence',4200,'vat_rate_bp',2000),
  jsonb_build_object('type','part','description','Oil','part_number','oil-5w30','quantity','1','unit_price_pence',3450,'vat_rate_bp',2000),
  jsonb_build_object('type','labour','description','Fit pads','quantity','1','unit_price_pence',6500,'vat_rate_bp',2000)));
select is((select count(*)::int from invoice_lines where invoice_id = (select id from t_ids where name = 'inv') and part_id is not null), 2,
  'lines link to parts by id or by part number');
select is((select qty_in_stock from parts where id = (select id from t_ids where name = 'pads')), 8.00::numeric, 'a draft invoice does not touch stock');

select issue_invoice((select id from t_ids where name = 'inv'));
select is((select array[(select qty_in_stock from parts where id = (select id from t_ids where name = 'pads')),
                        (select qty_in_stock from parts where id = (select id from t_ids where name = 'oil'))]),
  array[6.00, 2.00]::numeric[], 'issuing the invoice takes the parts off stock');

select void_invoice((select id from t_ids where name = 'inv'), 'Wrong car');
select is((select qty_in_stock from parts where id = (select id from t_ids where name = 'pads')), 8.00::numeric, 'voiding puts them back');
select is((select string_agg(reason, ',' order by id) from stock_movements where part_id = (select id from t_ids where name = 'pads')),
  'opening,received,count,sold,returned', 'every change is in the history');

-- Nothing edits stock directly
select throws_ok($$update parts set qty_in_stock = 99 where id = (select id from t_ids where name = 'pads')$$, '42501', null, 'staff cannot type a quantity in');
select throws_ok($$insert into stock_movements (part_id, change, reason) values ((select id from t_ids where name = 'pads'), 5, 'received')$$, '42501', null,
  'staff cannot write history directly');
reset role;
select throws_ok($$delete from stock_movements$$, 'P0001', 'Stock history can''t be changed. Record an adjustment instead', 'history is append-only');

select pg_temp.anon();
select throws_ok($$select count(*) from parts$$, '42501', null, 'signed-out visitors cannot read parts');

select * from finish();
rollback;
