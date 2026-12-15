-- Profile photos, admin-managed calling statuses, and admins adding Recruiters or Interviewers.

-- Small square JPEG, resized in the browser before it is sent.
alter table profiles add column avatar text
  check (avatar is null or (avatar ~ '^data:image/jpeg;base64,[A-Za-z0-9+/=]+$' and length(avatar) <= 200000));

create function set_my_avatar(p_avatar text) returns void language plpgsql security definer set search_path = public as $$
begin
  perform require_role('super_admin','admin','recruiter','interviewer');
  update profiles set avatar = p_avatar where id = auth.uid();
  perform log_it('Profile updated', case when p_avatar is null then 'Removed profile photo' else 'Changed profile photo' end);
end $$;

---------------------------------------------------------------- admins and their people
drop policy profiles_read on profiles;
create policy profiles_read on profiles for select to authenticated using (
  my_role() = 'super_admin'
  or (my_role() is not null and id = auth.uid())
  or (my_role() = 'admin' and manager_id = auth.uid()));

create or replace function assert_can_manage(p_target uuid) returns void language plpgsql stable security definer set search_path = public as $$
begin
  perform require_role('super_admin','admin');
  if not exists (select 1 from profiles where id = p_target) then raise exception 'User not found.'; end if;
  if my_role() = 'admin' and not exists (select 1 from profiles where id = p_target and manager_id = auth.uid()
      and role not in ('admin','super_admin') and coalesce(extra_role not in ('admin','super_admin'), true)) then
    raise exception 'You can only manage people you are responsible for.';
  end if;
end $$;

create or replace function assert_roles_allowed(p_role user_role, p_extra user_role) returns void
language plpgsql stable security definer set search_path = public as $$
begin
  if p_extra = p_role then raise exception 'Choose two different roles.'; end if;
  if my_role() = 'admin' and (p_role in ('admin','super_admin') or coalesce(p_extra in ('admin','super_admin'), false)) then
    raise exception 'Admins cannot give Admin or Super Admin access.';
  end if;
end $$;

-- Recruiters and interviewers can have a managing admin.
create or replace function create_user(p_id uuid, p_name text, p_email text, p_phone text, p_role user_role, p_manager uuid default null,
  p_extra user_role default null)
returns void language plpgsql security definer set search_path = public as $$
begin
  perform require_role('super_admin','admin');
  perform assert_roles_allowed(p_role, p_extra);
  if my_role() = 'admin' then p_manager := auth.uid(); end if;
  if not (p_role in ('recruiter','interviewer') or coalesce(p_extra in ('recruiter','interviewer'), false)) then p_manager := null; end if;
  if p_manager is not null and not exists (select 1 from profiles where id = p_manager and 'admin' in (role, extra_role) and status = 'active') then
    raise exception 'The manager must be an active admin.';
  end if;
  insert into profiles (id, name, email, phone, role, extra_role, manager_id)
  values (p_id, trim(p_name), lower(trim(p_email)), nullif(trim(p_phone), ''), p_role, p_extra, p_manager);
  perform log_it('User created', format('Created %s account for %s',
    replace(concat_ws(' + ', p_role::text, p_extra::text), '_', ' '), trim(p_name)), null, p_id);
end $$;

create or replace function update_user(p_id uuid, p_name text, p_email text, p_phone text, p_role user_role, p_manager uuid default null,
  p_extra user_role default null)
returns void language plpgsql security definer set search_path = public as $$
declare old profiles%rowtype; old_roles user_role[]; new_roles user_role[];
begin
  perform assert_can_manage(p_id);
  perform assert_roles_allowed(p_role, p_extra);
  select * into old from profiles where id = p_id;
  old_roles := array_remove(array[old.role, old.extra_role], null);
  new_roles := array_remove(array[p_role, p_extra], null);
  if my_role() = 'admin' then p_manager := auth.uid(); end if;
  if p_id = auth.uid() and p_role <> old.role then raise exception 'You cannot change your own main role.'; end if;
  if not new_roles && array['recruiter','interviewer']::user_role[] then p_manager := null; end if;
  if p_manager is not null and not exists (select 1 from profiles where id = p_manager
      and ('admin' in (role, extra_role) or (id = p_id and 'admin' = any(new_roles))) and status = 'active') then
    raise exception 'The manager must be an active admin.';
  end if;
  if 'recruiter' = any(old_roles) and not 'recruiter' = any(new_roles)
     and exists (select 1 from lead_assignments where recruiter_id = p_id and assignment_status = 'active') then
    raise exception 'Reassign this recruiter''s leads before removing the Recruiter role.';
  end if;
  if 'admin' = any(old_roles) and not 'admin' = any(new_roles) then update profiles set manager_id = null where manager_id = p_id; end if;
  update profiles set name = trim(p_name), email = lower(trim(p_email)), phone = nullif(trim(p_phone), ''),
    role = p_role, extra_role = p_extra, manager_id = p_manager where id = p_id;
  update auth.users set email = lower(trim(p_email)) where id = p_id;
  if old_roles <> new_roles then
    perform log_it('Role changed', replace(format('%s: %s to %s', trim(p_name), array_to_string(old_roles, ' + '),
      array_to_string(new_roles, ' + ')), '_', ' '), null, p_id);
  else
    perform log_it('User updated', format('Updated account of %s', trim(p_name)), null, p_id);
  end if;
end $$;

---------------------------------------------------------------- calling statuses
create function add_status(p_value text, p_stage text) returns void language plpgsql security definer set search_path = public as $$
declare v text := trim(p_value);
begin
  perform require_role('super_admin','admin');
  if v = '' or length(v) > 60 then raise exception 'Enter a status of up to 60 characters.'; end if;
  if lower(v) = 'new' or exists (select 1 from field_options where field = 'calling_status' and lower(value) = lower(v)) then
    raise exception 'That status already exists.';
  end if;
  insert into field_options (field, value, position, stage)
    values ('calling_status', v, (select coalesce(max(position), 0) + 1 from field_options where field = 'calling_status'), p_stage);
  perform log_it('Calling status added', v);
end $$;

create function remove_status(p_value text) returns void language plpgsql security definer set search_path = public as $$
declare n int;
begin
  perform require_role('super_admin','admin');
  select count(*) into n from leads where status = p_value;
  if n > 0 then raise exception '% lead(s) use this status, so it cannot be removed.', n; end if;
  delete from field_options where field = 'calling_status' and value = p_value;
  if not found then raise exception 'Status not found.'; end if;
  perform log_it('Calling status removed', p_value);
end $$;

create or replace function save_status_stages(p_stages jsonb) returns void language plpgsql security definer set search_path = public as $$
begin
  perform require_role('super_admin','admin');
  update field_options set stage = p_stages->>value where field = 'calling_status' and p_stages ? value;
  perform log_it('Settings changed', 'Updated what the calling statuses mean');
end $$;

-- Uploads replace the Source, Role and Location lists, but only ever ADD calling statuses.
create or replace function import_leads(p_file text, p_rows jsonb, p_options jsonb default '{}') returns jsonb
language plpgsql security definer set search_path = public as $$
declare checks jsonb; c jsonb; r jsonb; batch uuid; n_ok int; n_dup int; n_bad int; v_loc text; f text; v text; i int;
begin
  perform require_role('super_admin','admin');
  if my_role() = 'admin' and not (select admins_can_upload from app_settings) then
    raise exception 'Lead upload is currently disabled for admins.';
  end if;
  checks := check_import(p_rows);
  select count(*) filter (where x->>'result' = 'valid'), count(*) filter (where x->>'result' = 'duplicate'),
         count(*) filter (where x->>'result' = 'invalid') into n_ok, n_dup, n_bad from jsonb_array_elements(checks) x;
  if n_ok = 0 then raise exception 'There are no valid rows to import.'; end if;

  foreach f in array array['source','role','location'] loop
    continue when coalesce(jsonb_array_length(p_options->f), 0) = 0;
    delete from field_options where field = f;
    i := 0;
    for v in select trim(x) from jsonb_array_elements_text(p_options->f) x loop
      continue when v = '';
      i := i + 1;
      insert into field_options (field, value, position) values (f, v, i) on conflict do nothing;
    end loop;
  end loop;
  for v in select trim(x) from jsonb_array_elements_text(coalesce(p_options->'calling_status', '[]')) x loop
    if lower(v) <> 'new' then perform add_option('calling_status', v); end if;
  end loop;

  insert into upload_batches (file_name, total_rows, successful_rows, duplicate_rows, invalid_rows, uploaded_by)
  values (p_file, jsonb_array_length(p_rows), n_ok, n_dup, n_bad, auth.uid()) returning id into batch;
  for c in select * from jsonb_array_elements(checks) loop
    continue when c->>'result' <> 'valid';
    r := p_rows -> (c->>'i')::int;
    v_loc := trim(r->>'location');
    v_loc := coalesce((select location from leads where lower(location) = lower(v_loc) limit 1), add_option('location', v_loc));
    perform add_option('location', v_loc);
    insert into leads (candidate_name, email, phone, location, city, state, source, job_role, status, reason, custom_fields, batch_id, uploaded_by)
    values (trim(r->>'candidate_name'), nullif(lower(trim(coalesce(r->>'email',''))), ''), trim(r->>'phone'), v_loc,
      nullif(trim(coalesce(r->>'city','')), ''), nullif(trim(coalesce(r->>'state','')), ''),
      add_option('source', r->>'source'), add_option('role', r->>'job_role'),
      case when lower(trim(coalesce(r->>'calling_status',''))) in ('', 'new') then 'New' else add_option('calling_status', r->>'calling_status') end,
      nullif(trim(coalesce(r->>'reason','')), ''), coalesce(r->'custom_fields', '{}'), batch, auth.uid());
  end loop;
  perform log_it('Leads uploaded', format('%s: %s imported, %s duplicate, %s invalid', p_file, n_ok, n_dup, n_bad));
  return jsonb_build_object('imported', n_ok, 'duplicates', n_dup, 'invalid', n_bad);
end $$;

revoke execute on function set_my_avatar(text), add_status(text,text), remove_status(text) from public;
grant execute on function set_my_avatar(text), add_status(text,text), remove_status(text) to authenticated;
