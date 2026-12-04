-- Explicit table access for the API roles.
--
-- Supabase normally grants these automatically, but projects created with
-- "automatically expose new tables" switched off don't, which leaves even the
-- server (service role) with "permission denied". Granting them here makes the
-- schema work the same on every project. Row Level Security still decides which
-- rows a signed-in user can see or change; anon (not signed in) gets nothing.
-- Safe to run more than once.

grant usage on schema public to authenticated, service_role;

-- Server (service role key): full access, used only from server code.
grant all on all tables    in schema public to service_role;
grant all on all sequences in schema public to service_role;
grant execute on all functions in schema public to service_role;

-- Signed-in staff: table access, filtered by the RLS policies.
grant select, insert, update, delete on all tables in schema public to authenticated;
grant usage, select on all sequences in schema public to authenticated;
grant execute on function public.is_staff()      to authenticated;
grant execute on function public.is_admin()      to authenticated;
grant execute on function public.current_staff() to authenticated;
grant execute on function public.normalise_reg(text) to authenticated;

-- Invoice numbers are only ever taken by server-side functions.
revoke all on function public.take_document_number(text) from public, anon, authenticated;

-- Not signed in: nothing.
revoke all on all tables    in schema public from anon;
revoke all on all sequences in schema public from anon;
revoke execute on all functions in schema public from anon;

-- Tables added by later migrations get the same access.
alter default privileges in schema public grant all on tables    to service_role;
alter default privileges in schema public grant all on sequences to service_role;
alter default privileges in schema public grant execute on functions to service_role;
alter default privileges in schema public grant select, insert, update, delete on tables to authenticated;
alter default privileges in schema public grant usage, select on sequences to authenticated;
alter default privileges in schema public revoke all on tables    from anon;
alter default privileges in schema public revoke all on sequences from anon;
alter default privileges in schema public revoke execute on functions from anon;
