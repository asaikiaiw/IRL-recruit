-- LOCAL ONLY. Stands in for the parts of Supabase Auth that the schema relies on.
-- Do not run this on Supabase: it already provides auth.users, auth.uid() and the "authenticated" role.
create schema auth;
create role authenticated nologin;

create table auth.users (
  id uuid primary key default gen_random_uuid(),
  email text not null unique,
  password_hash text not null,
  failed_attempts int not null default 0,
  locked_until timestamptz
);
create table auth.sessions (
  token_hash text primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  expires_at timestamptz not null
);
create function auth.uid() returns uuid language sql stable as
  $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;

grant usage on schema auth to authenticated;
grant execute on function auth.uid() to authenticated;
