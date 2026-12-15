-- A user may hold a second role and works in one of them at a time.
alter table profiles add column extra_role user_role check (extra_role is distinct from role);
alter table activity_logs add column actor_role user_role;
update activity_logs g set actor_role = p.role from profiles p where p.id = g.user_id;

-- The workspace the caller chose. It only counts if they really hold that role.
create or replace function my_role() returns user_role language sql stable security definer set search_path = public as $$
  select case
      when current_setting('rlms.active_role', true) in (role::text, extra_role::text)
      then current_setting('rlms.active_role', true)::user_role
      else role end
  from profiles where id = auth.uid() and status = 'active'
$$;

create or replace function manages(p_user uuid) returns boolean language sql stable security definer set search_path = public as
  $$ select exists (select 1 from profiles where id = p_user and manager_id = auth.uid() and 'recruiter' in (role, extra_role)) $$;

create or replace function log_it(p_action text, p_desc text, p_lead uuid default null, p_target uuid default null)
returns void language sql security definer set search_path = public as $$
  insert into activity_logs (user_id, actor_role, action, description, lead_id, target_user_id)
  values (auth.uid(), my_role(), p_action, p_desc, p_lead, p_target)
$$;

drop policy profiles_read on profiles;
create policy profiles_read on profiles for select to authenticated using (
  my_role() = 'super_admin'
  or (my_role() is not null and id = auth.uid())
  or (my_role() = 'admin' and 'recruiter' in (role, extra_role) and manager_id = auth.uid()));

-- Admins see what their recruiters did AS recruiters, not what they did in another role.
drop policy logs_read on activity_logs;
create policy logs_read on activity_logs for select to authenticated using (
  my_role() = 'super_admin'
  or (my_role() = 'admin' and (user_id = auth.uid() or (manages(user_id) and actor_role = 'recruiter') or manages(target_user_id)))
  or (my_role() = 'recruiter' and user_id = auth.uid()));

-- Admins still cannot touch anyone who is also an Admin or Super Admin.
create or replace function assert_can_manage(p_target uuid) returns void language plpgsql stable security definer set search_path = public as $$
begin
  perform require_role('super_admin','admin');
  if not exists (select 1 from profiles where id = p_target) then raise exception 'User not found.'; end if;
  if my_role() = 'admin' and (not manages(p_target) or exists (select 1 from profiles where id = p_target
      and (role in ('admin','super_admin') or coalesce(extra_role in ('admin','super_admin'), false)))) then
    raise exception 'You can only manage your own recruiters.';
  end if;
end $$;

create or replace function assert_assignable(p_recruiter uuid) returns void language plpgsql stable security definer set search_path = public as $$
begin
  if not exists (select 1 from profiles where id = p_recruiter and 'recruiter' in (role, extra_role) and status = 'active') then
    raise exception 'Leads can only be assigned to an active recruiter.';
  end if;
  if my_role() = 'admin' and not manages(p_recruiter) then
    raise exception 'You can only assign leads to your own recruiters.';
  end if;
end $$;

-- What an admin is allowed to grant: recruiter, optionally also interviewer.
create function assert_roles_allowed(p_role user_role, p_extra user_role) returns void
language plpgsql stable security definer set search_path = public as $$
begin
  if p_extra = p_role then raise exception 'Choose two different roles.'; end if;
  if my_role() = 'admin' and not (
      (p_role = 'recruiter' and coalesce(p_extra = 'interviewer', true))) then
    raise exception 'Admins can only give the Recruiter role, with Interviewer as an optional second role.';
  end if;
end $$;

drop function create_user(uuid,text,text,text,user_role,uuid);
create function create_user(p_id uuid, p_name text, p_email text, p_phone text, p_role user_role, p_manager uuid default null,
  p_extra user_role default null)
returns void language plpgsql security definer set search_path = public as $$
begin
  perform require_role('super_admin','admin');
  perform assert_roles_allowed(p_role, p_extra);
  if my_role() = 'admin' then p_manager := auth.uid(); end if;
  if not ('recruiter' = p_role or coalesce(p_extra = 'recruiter', false)) then p_manager := null; end if;
  if p_manager is not null and not exists (select 1 from profiles where id = p_manager and 'admin' in (role, extra_role) and status = 'active') then
    raise exception 'The manager must be an active admin.';
  end if;
  insert into profiles (id, name, email, phone, role, extra_role, manager_id)
  values (p_id, trim(p_name), lower(trim(p_email)), nullif(trim(p_phone), ''), p_role, p_extra, p_manager);
  perform log_it('User created', format('Created %s account for %s',
    replace(concat_ws(' + ', p_role::text, p_extra::text), '_', ' '), trim(p_name)), null, p_id);
end $$;

drop function update_user(uuid,text,text,text,user_role,uuid);
create function update_user(p_id uuid, p_name text, p_email text, p_phone text, p_role user_role, p_manager uuid default null,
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
  -- You may give yourself a second role, but not change your main one.
  if p_id = auth.uid() and p_role <> old.role then raise exception 'You cannot change your own main role.'; end if;
  if not 'recruiter' = any(new_roles) then p_manager := null; end if;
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

-- Sign-in is by email only, so there is no password to reset.
drop function log_password_reset(uuid);

revoke execute on function assert_roles_allowed(user_role,user_role), create_user(uuid,text,text,text,user_role,uuid,user_role),
  update_user(uuid,text,text,text,user_role,uuid,user_role) from public;
grant execute on function create_user(uuid,text,text,text,user_role,uuid,user_role),
  update_user(uuid,text,text,text,user_role,uuid,user_role) to authenticated;
