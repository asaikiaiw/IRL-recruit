-- RLMS schema. Reads are controlled by Row Level Security; all writes go through
-- SECURITY DEFINER functions that check the caller's role. Clients get no direct write access.

create type user_role as enum ('super_admin','admin','recruiter','interviewer');
create type user_status as enum ('active','inactive');
create type lead_status as enum ('New','Not Contacted','Contacted','Interested','Follow-up Required',
  'Not Interested','No Response','Invalid Number','Converted / Successful');

create table profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  name text not null check (length(trim(name)) > 0),
  email text not null unique,
  phone text,
  role user_role not null,
  status user_status not null default 'active',
  manager_id uuid references profiles(id),
  created_at timestamptz not null default now(),
  last_login timestamptz
);
create index on profiles (role);
create index on profiles (manager_id);

create table app_settings (
  id int primary key default 1 check (id = 1),
  org_name text not null default 'TalentBridge',
  admins_can_upload boolean not null default true
);
insert into app_settings default values;

create table upload_batches (
  id uuid primary key default gen_random_uuid(),
  file_name text not null,
  total_rows int not null,
  successful_rows int not null,
  duplicate_rows int not null,
  invalid_rows int not null,
  uploaded_by uuid not null references profiles(id),
  created_at timestamptz not null default now()
);

create table leads (
  id uuid primary key default gen_random_uuid(),
  lead_no bigint generated always as identity unique,
  candidate_name text not null,
  email text,
  phone text not null,
  phone_key text generated always as (right(regexp_replace(phone, '\D', '', 'g'), 10)) stored,
  location text not null,
  city text,
  state text,
  custom_fields jsonb not null default '{}',
  status lead_status not null default 'New',
  follow_up_date date,
  batch_id uuid references upload_batches(id),
  uploaded_by uuid not null references profiles(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index leads_phone_unique on leads (phone_key);
create unique index leads_email_unique on leads (lower(email)) where email is not null;
create index on leads (location);
create index on leads (status);

create table lead_assignments (
  id uuid primary key default gen_random_uuid(),
  lead_id uuid not null references leads(id) on delete cascade,
  recruiter_id uuid not null references profiles(id),
  assigned_by uuid not null references profiles(id),
  assigned_at timestamptz not null default now(),
  ended_at timestamptz,
  assignment_status text not null default 'active' check (assignment_status in ('active','reassigned'))
);
-- A lead can never be actively assigned to two recruiters.
create unique index one_active_assignment on lead_assignments (lead_id) where assignment_status = 'active';
create index on lead_assignments (recruiter_id, assignment_status);

create table lead_activities (
  id uuid primary key default gen_random_uuid(),
  lead_id uuid not null references leads(id) on delete cascade,
  recruiter_id uuid not null references profiles(id),
  status lead_status not null,
  call_outcome text,
  feedback text not null,
  follow_up_date date,
  created_at timestamptz not null default now()
);
create index on lead_activities (lead_id, created_at desc);
create index on lead_activities (recruiter_id, created_at desc);

create table activity_logs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references profiles(id),
  action text not null,
  description text not null,
  lead_id uuid references leads(id) on delete set null,
  target_user_id uuid references profiles(id),
  created_at timestamptz not null default now()
);
create index on activity_logs (created_at desc);
create index on activity_logs (user_id);

---------------------------------------------------------------- helpers
-- Null for signed-out AND deactivated users, so every policy and function fails closed.
create function my_role() returns user_role language sql stable security definer set search_path = public as
  $$ select role from profiles where id = auth.uid() and status = 'active' $$;

create function manages(p_user uuid) returns boolean language sql stable security definer set search_path = public as
  $$ select exists (select 1 from profiles where id = p_user and manager_id = auth.uid() and role = 'recruiter') $$;

create function require_role(variadic p_roles user_role[]) returns void language plpgsql stable set search_path = public as $$
begin
  if my_role() is null or not (my_role() = any(p_roles)) then
    raise exception 'You do not have permission to do that.';
  end if;
end $$;

-- Names only, so lead lists can show who holds a lead without exposing whole profiles.
create function directory() returns table (id uuid, name text, role user_role)
language sql stable security definer set search_path = public as $$
  select p.id, p.name, p.role from profiles p
  where my_role() in ('super_admin','admin') or (my_role() is not null and p.id = auth.uid())
$$;

-- Admins need the name and role of whoever performed a log entry they can see (e.g. a super admin).
create function log_actors() returns table (id uuid, name text, role user_role)
language sql stable security definer set search_path = public as $$
  select p.id, p.name, p.role from profiles p where my_role() is not null and exists (
    select 1 from activity_logs g where g.user_id = p.id and (
      my_role() = 'super_admin'
      or (my_role() = 'admin' and (g.user_id = auth.uid() or manages(g.user_id) or manages(g.target_user_id)))
      or g.user_id = auth.uid()))
$$;

create function log_it(p_action text, p_desc text, p_lead uuid default null, p_target uuid default null)
returns void language sql security definer set search_path = public as $$
  insert into activity_logs (user_id, action, description, lead_id, target_user_id)
  values (auth.uid(), p_action, p_desc, p_lead, p_target)
$$;

---------------------------------------------------------------- row level security
alter table profiles enable row level security;
alter table app_settings enable row level security;
alter table upload_batches enable row level security;
alter table leads enable row level security;
alter table lead_assignments enable row level security;
alter table lead_activities enable row level security;
alter table activity_logs enable row level security;

create policy profiles_read on profiles for select to authenticated using (
  my_role() = 'super_admin'
  or (my_role() is not null and id = auth.uid())
  or (my_role() = 'admin' and role = 'recruiter' and manager_id = auth.uid()));

create policy settings_read on app_settings for select to authenticated using (my_role() is not null);

create policy batches_read on upload_batches for select to authenticated using (my_role() in ('super_admin','admin'));

create policy assignments_read on lead_assignments for select to authenticated using (
  my_role() in ('super_admin','admin')
  or (my_role() = 'recruiter' and recruiter_id = auth.uid() and assignment_status = 'active'));

create policy leads_read on leads for select to authenticated using (
  my_role() in ('super_admin','admin')
  or (my_role() = 'recruiter' and exists (select 1 from lead_assignments a
      where a.lead_id = leads.id and a.recruiter_id = auth.uid() and a.assignment_status = 'active')));

create policy activities_read on lead_activities for select to authenticated using (
  my_role() = 'super_admin'
  or (my_role() = 'admin' and manages(recruiter_id))
  or (my_role() = 'recruiter' and recruiter_id = auth.uid() and exists (select 1 from lead_assignments a
      where a.lead_id = lead_activities.lead_id and a.recruiter_id = auth.uid() and a.assignment_status = 'active')));

create policy logs_read on activity_logs for select to authenticated using (
  my_role() = 'super_admin'
  or (my_role() = 'admin' and (user_id = auth.uid() or manages(user_id) or manages(target_user_id)))
  or (my_role() = 'recruiter' and user_id = auth.uid()));

---------------------------------------------------------------- user management
create function create_user(p_id uuid, p_name text, p_email text, p_phone text, p_role user_role, p_manager uuid default null)
returns void language plpgsql security definer set search_path = public as $$
begin
  perform require_role('super_admin','admin');
  if my_role() = 'admin' then
    if p_role <> 'recruiter' then raise exception 'Admins can only create recruiter accounts.'; end if;
    p_manager := auth.uid();
  end if;
  if p_role <> 'recruiter' then p_manager := null; end if;
  if p_manager is not null and not exists (select 1 from profiles where id = p_manager and role = 'admin' and status = 'active') then
    raise exception 'The manager must be an active admin.';
  end if;
  insert into profiles (id, name, email, phone, role, manager_id)
  values (p_id, trim(p_name), lower(trim(p_email)), nullif(trim(p_phone), ''), p_role, p_manager);
  perform log_it('User created', format('Created %s account for %s', replace(p_role::text,'_',' '), trim(p_name)), null, p_id);
end $$;

-- Raises unless the caller may manage this account.
create function assert_can_manage(p_target uuid) returns void language plpgsql stable security definer set search_path = public as $$
begin
  perform require_role('super_admin','admin');
  if not exists (select 1 from profiles where id = p_target) then raise exception 'User not found.'; end if;
  if my_role() = 'admin' and not manages(p_target) then
    raise exception 'You can only manage your own recruiters.';
  end if;
end $$;

create function update_user(p_id uuid, p_name text, p_email text, p_phone text, p_role user_role, p_manager uuid default null)
returns void language plpgsql security definer set search_path = public as $$
declare old profiles%rowtype;
begin
  perform assert_can_manage(p_id);
  select * into old from profiles where id = p_id;
  if my_role() = 'admin' then
    if p_role <> 'recruiter' then raise exception 'Admins cannot change roles.'; end if;
    p_manager := auth.uid();
  end if;
  if p_id = auth.uid() and p_role <> old.role then raise exception 'You cannot change your own role.'; end if;
  if p_role <> 'recruiter' then p_manager := null; end if;
  if p_manager is not null and not exists (select 1 from profiles where id = p_manager and role = 'admin' and status = 'active') then
    raise exception 'The manager must be an active admin.';
  end if;
  if old.role = 'recruiter' and p_role <> 'recruiter'
     and exists (select 1 from lead_assignments where recruiter_id = p_id and assignment_status = 'active') then
    raise exception 'Reassign this recruiter''s leads before changing their role.';
  end if;
  if old.role = 'admin' and p_role <> 'admin' then update profiles set manager_id = null where manager_id = p_id; end if;
  update profiles set name = trim(p_name), email = lower(trim(p_email)), phone = nullif(trim(p_phone), ''),
    role = p_role, manager_id = p_manager where id = p_id;
  update auth.users set email = lower(trim(p_email)) where id = p_id;
  if old.role <> p_role then
    perform log_it('Role changed', format('%s: %s to %s', trim(p_name), old.role, p_role), null, p_id);
  else
    perform log_it('User updated', format('Updated account of %s', trim(p_name)), null, p_id);
  end if;
end $$;

create function set_user_status(p_id uuid, p_status user_status) returns void
language plpgsql security definer set search_path = public as $$
declare n text;
begin
  perform assert_can_manage(p_id);
  if p_id = auth.uid() then raise exception 'You cannot deactivate your own account.'; end if;
  update profiles set status = p_status where id = p_id returning name into n;
  perform log_it(case when p_status = 'active' then 'User reactivated' else 'User deactivated' end, n, null, p_id);
end $$;

create function log_password_reset(p_id uuid) returns void language plpgsql security definer set search_path = public as $$
begin
  perform assert_can_manage(p_id);
  perform log_it('Password reset', (select name from profiles where id = p_id), null, p_id);
end $$;

create function update_my_profile(p_name text, p_phone text) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform require_role('super_admin','admin','recruiter','interviewer');
  update profiles set name = trim(p_name), phone = nullif(trim(p_phone), '') where id = auth.uid();
  perform log_it('Profile updated', 'Updated own profile');
end $$;

create function save_settings(p_org text, p_admins_can_upload boolean) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform require_role('super_admin');
  if length(trim(p_org)) = 0 then raise exception 'Organisation name is required.'; end if;
  update app_settings set org_name = trim(p_org), admins_can_upload = p_admins_can_upload where id = 1;
  perform log_it('Settings changed', 'Updated platform settings');
end $$;

---------------------------------------------------------------- lead upload
-- Returns [{i, result: 'valid'|'duplicate'|'invalid', errors: []}] for the preview, and is reused by import.
create function check_import(p_rows jsonb) returns jsonb language plpgsql stable security definer set search_path = public as $$
declare r jsonb; i int := 0; out jsonb := '[]'; errs text[]; res text;
  v_email text; v_phone text; v_key text; seen_keys text[] := '{}'; seen_emails text[] := '{}';
begin
  perform require_role('super_admin','admin');
  if jsonb_array_length(p_rows) > 5000 then raise exception 'Upload at most 5,000 rows at a time.'; end if;
  for r in select * from jsonb_array_elements(p_rows) loop
    errs := '{}';
    v_email := nullif(lower(trim(coalesce(r->>'email',''))), '');
    v_phone := regexp_replace(coalesce(r->>'phone',''), '\D', '', 'g');
    v_key := right(v_phone, 10);
    if trim(coalesce(r->>'candidate_name','')) = '' then errs := errs || 'Candidate name is missing'::text; end if;
    if v_phone = '' then errs := errs || 'Phone number is missing'::text;
    elsif length(v_phone) < 10 or length(v_phone) > 15 then errs := errs || 'Phone number must have 10 to 15 digits'::text; end if;
    if trim(coalesce(r->>'location','')) = '' then errs := errs || 'Location is missing'::text; end if;
    if v_email is not null and v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then errs := errs || 'Email is not valid'::text; end if;

    if cardinality(errs) > 0 then res := 'invalid';
    elsif exists (select 1 from leads where phone_key = v_key) then res := 'duplicate'; errs := array['Phone already exists on the platform'];
    elsif v_email is not null and exists (select 1 from leads where lower(email) = v_email) then res := 'duplicate'; errs := array['Email already exists on the platform'];
    elsif v_key = any(seen_keys) then res := 'duplicate'; errs := array['Phone is repeated in this file'];
    elsif v_email is not null and v_email = any(seen_emails) then res := 'duplicate'; errs := array['Email is repeated in this file'];
    else res := 'valid'; seen_keys := seen_keys || v_key;
      if v_email is not null then seen_emails := seen_emails || v_email; end if;
    end if;
    out := out || jsonb_build_object('i', i, 'result', res, 'errors', to_jsonb(errs));
    i := i + 1;
  end loop;
  return out;
end $$;

create function import_leads(p_file text, p_rows jsonb) returns jsonb language plpgsql security definer set search_path = public as $$
declare checks jsonb; c jsonb; r jsonb; batch uuid; n_ok int; n_dup int; n_bad int; v_loc text;
begin
  perform require_role('super_admin','admin');
  if my_role() = 'admin' and not (select admins_can_upload from app_settings) then
    raise exception 'Lead upload is currently disabled for admins.';
  end if;
  checks := check_import(p_rows);
  select count(*) filter (where x->>'result' = 'valid'), count(*) filter (where x->>'result' = 'duplicate'),
         count(*) filter (where x->>'result' = 'invalid') into n_ok, n_dup, n_bad from jsonb_array_elements(checks) x;
  if n_ok = 0 then raise exception 'There are no valid rows to import.'; end if;
  insert into upload_batches (file_name, total_rows, successful_rows, duplicate_rows, invalid_rows, uploaded_by)
  values (p_file, jsonb_array_length(p_rows), n_ok, n_dup, n_bad, auth.uid()) returning id into batch;
  for c in select * from jsonb_array_elements(checks) loop
    continue when c->>'result' <> 'valid';
    r := p_rows -> (c->>'i')::int;
    v_loc := trim(r->>'location');
    -- "pune" and "PUNE" join the existing "Pune" group.
    v_loc := coalesce((select location from leads where lower(location) = lower(v_loc) limit 1), initcap(v_loc));
    insert into leads (candidate_name, email, phone, location, city, state, custom_fields, batch_id, uploaded_by)
    values (trim(r->>'candidate_name'), nullif(lower(trim(coalesce(r->>'email',''))), ''), trim(r->>'phone'), v_loc,
      nullif(trim(coalesce(r->>'city','')), ''), nullif(trim(coalesce(r->>'state','')), ''),
      coalesce(r->'custom_fields', '{}'), batch, auth.uid());
  end loop;
  perform log_it('Leads uploaded', format('%s: %s imported, %s duplicate, %s invalid', p_file, n_ok, n_dup, n_bad));
  return jsonb_build_object('imported', n_ok, 'duplicates', n_dup, 'invalid', n_bad);
end $$;

---------------------------------------------------------------- assignment
create function assert_assignable(p_recruiter uuid) returns void language plpgsql stable security definer set search_path = public as $$
begin
  if not exists (select 1 from profiles where id = p_recruiter and role = 'recruiter' and status = 'active') then
    raise exception 'Leads can only be assigned to an active recruiter.';
  end if;
  if my_role() = 'admin' and not manages(p_recruiter) then
    raise exception 'You can only assign leads to your own recruiters.';
  end if;
end $$;

-- p_plan: [{lead_id, recruiter_id}]. All or nothing.
create function assign_leads(p_plan jsonb) returns int language plpgsql security definer set search_path = public as $$
declare rec record; total int;
begin
  perform require_role('super_admin','admin');
  total := jsonb_array_length(p_plan);
  if total = 0 then raise exception 'Select at least one lead.'; end if;
  if (select count(distinct x->>'lead_id') from jsonb_array_elements(p_plan) x) <> total then
    raise exception 'The same lead appears more than once.';
  end if;
  for rec in select (x->>'recruiter_id')::uuid as rid, array_agg((x->>'lead_id')::uuid) as ids
             from jsonb_array_elements(p_plan) x group by 1 loop
    perform assert_assignable(rec.rid);
    if (select count(*) from leads where id = any(rec.ids)) <> cardinality(rec.ids) then raise exception 'Lead not found.'; end if;
    if exists (select 1 from lead_assignments where lead_id = any(rec.ids) and assignment_status = 'active') then
      raise exception 'Some of these leads are already assigned. Refresh and try again.';
    end if;
    insert into lead_assignments (lead_id, recruiter_id, assigned_by)
      select unnest(rec.ids), rec.rid, auth.uid();
    update leads set updated_at = now() where id = any(rec.ids);
    perform log_it('Leads assigned', format('%s lead(s) from %s to %s', cardinality(rec.ids),
      (select string_agg(distinct location, ', ') from leads where id = any(rec.ids)),
      (select name from profiles where id = rec.rid)), null, rec.rid);
  end loop;
  return total;
end $$;

create function reassign_leads(p_leads uuid[], p_recruiter uuid) returns int language plpgsql security definer set search_path = public as $$
declare a lead_assignments%rowtype; lid uuid; n int := 0;
begin
  perform require_role('super_admin','admin');
  perform assert_assignable(p_recruiter);
  foreach lid in array p_leads loop
    select * into a from lead_assignments where lead_id = lid and assignment_status = 'active' for update;
    if not found then raise exception 'One of these leads is not assigned yet.'; end if;
    continue when a.recruiter_id = p_recruiter;
    if my_role() = 'admin' and not manages(a.recruiter_id) then
      raise exception 'You can only reassign leads held by your own recruiters.';
    end if;
    update lead_assignments set assignment_status = 'reassigned', ended_at = now() where id = a.id;
    insert into lead_assignments (lead_id, recruiter_id, assigned_by) values (lid, p_recruiter, auth.uid());
    update leads set updated_at = now() where id = lid;
    perform log_it('Lead reassigned', format('LD-%s from %s to %s',
      lpad((select lead_no from leads where id = lid)::text, 5, '0'),
      (select name from profiles where id = a.recruiter_id), (select name from profiles where id = p_recruiter)), lid, p_recruiter);
    n := n + 1;
  end loop;
  if n = 0 then raise exception 'Those leads already belong to that recruiter.'; end if;
  return n;
end $$;

---------------------------------------------------------------- recruiter updates
create function update_lead_status(p_lead uuid, p_status lead_status, p_feedback text, p_outcome text default null, p_follow_up date default null)
returns void language plpgsql security definer set search_path = public as $$
declare old lead_status; code text;
begin
  perform require_role('recruiter');
  if not exists (select 1 from lead_assignments where lead_id = p_lead and recruiter_id = auth.uid() and assignment_status = 'active') then
    raise exception 'This lead is not assigned to you.';
  end if;
  if length(trim(coalesce(p_feedback,''))) = 0 then raise exception 'Feedback is required.'; end if;
  if p_status = 'Follow-up Required' and p_follow_up is null then raise exception 'Choose a follow-up date.'; end if;
  select status, 'LD-' || lpad(lead_no::text, 5, '0') into old, code from leads where id = p_lead for update;
  if p_status = 'New' and old <> 'New' then raise exception 'A lead cannot be moved back to New.'; end if;
  insert into lead_activities (lead_id, recruiter_id, status, call_outcome, feedback, follow_up_date)
    values (p_lead, auth.uid(), p_status, nullif(p_outcome, ''), trim(p_feedback), p_follow_up);
  update leads set status = p_status, follow_up_date = p_follow_up, updated_at = now() where id = p_lead;
  perform log_it(case when old = p_status then 'Feedback added' else 'Status changed' end,
    case when old = p_status then format('%s: %s', code, trim(p_feedback)) else format('%s: %s to %s', code, old, p_status) end, p_lead);
end $$;

---------------------------------------------------------------- grants
revoke all on all tables in schema public from public, authenticated;
revoke execute on all functions in schema public from public;
grant usage on schema public to authenticated;
grant select on profiles, app_settings, upload_batches, leads, lead_assignments, lead_activities, activity_logs to authenticated;
grant execute on function my_role(), manages(uuid), require_role(user_role[]), directory(), log_actors(),
  create_user(uuid,text,text,text,user_role,uuid), update_user(uuid,text,text,text,user_role,uuid),
  set_user_status(uuid,user_status), log_password_reset(uuid), update_my_profile(text,text), save_settings(text,boolean),
  check_import(jsonb), import_leads(text,jsonb), assign_leads(jsonb), reassign_leads(uuid[],uuid),
  update_lead_status(uuid,lead_status,text,text,date) to authenticated;
