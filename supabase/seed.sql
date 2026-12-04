-- Starter catalogue of common jobs. Prices are in pence; NULL price on a labour
-- line means "use the labour rate from Settings". Edit freely in the app.
insert into public.catalog_items (name, type, description, quantity, unit_price_pence, sort_order) values
  ('Oil & filter change', 'labour', 'Engine oil and filter change', 0.75, null, 10),
  ('Diagnostic check', 'labour', 'Diagnostic check and fault code read', 1.00, null, 20),
  ('MOT', 'mot', 'MOT test', 1, 5485, 30),
  ('Brake pads (front)', 'labour', 'Replace front brake pads', 1.00, null, 40),
  ('Shop sundries', 'sundry', 'Workshop consumables', 1, 500, 90)
on conflict do nothing;
