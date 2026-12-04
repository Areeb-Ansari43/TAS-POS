-- Storage buckets: branding (logo, public so it can appear in emails/PDFs)
-- and invoices (generated PDFs, private).

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values
  ('branding', 'branding', true, 2097152, array['image/png', 'image/jpeg', 'image/webp', 'image/svg+xml']),
  ('invoices', 'invoices', false, 10485760, array['application/pdf'])
on conflict (id) do nothing;

create policy "admin upload branding" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'branding' and (select public.is_admin()));
create policy "admin update branding" on storage.objects
  for update to authenticated
  using (bucket_id = 'branding' and (select public.is_admin()));
create policy "admin delete branding" on storage.objects
  for delete to authenticated
  using (bucket_id = 'branding' and (select public.is_admin()));

create policy "staff read invoice pdfs" on storage.objects
  for select to authenticated
  using (bucket_id = 'invoices' and (select public.is_staff()));
