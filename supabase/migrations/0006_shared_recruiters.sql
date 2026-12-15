-- Recruiters and interviewers do not belong to a particular admin: every admin works with all of them.

create or replace function manages(p_user uuid) returns boolean language sql stable security definer set search_path = public as
  $$ select exists (select 1 from profiles where id = p_user and 'recruiter' in (role, extra_role)) $$;

drop policy profiles_read on profiles;
create policy profiles_read on profiles for select to authenticated using (
  my_role() = 'super_admin'
  or (my_role() is not null and id = auth.uid())
  or (my_role() = 'admin' and (role in ('recruiter','interviewer') or coalesce(extra_role in ('recruiter','interviewer'), false))));

-- Admins see their own actions, plus what people did as recruiters or interviewers, and changes to those accounts.
drop policy logs_read on activity_logs;
create policy logs_read on activity_logs for select to authenticated using (
  my_role() = 'super_admin'
  or (my_role() = 'admin' and (user_id = auth.uid() or actor_role in ('recruiter','interviewer')
      or target_user_id in (select id from profiles where role in ('recruiter','interviewer'))))
  or (my_role() = 'recruiter' and user_id = auth.uid()));

create or replace function log_actors() returns table (id uuid, name text, role user_role)
language sql stable security definer set search_path = public as $$
  select p.id, p.name, p.role from profiles p where my_role() is not null and exists (
    select 1 from activity_logs g where g.user_id = p.id and (
      my_role() = 'super_admin'
      or (my_role() = 'admin' and (g.user_id = auth.uid() or g.actor_role in ('recruiter','interviewer')
          or g.target_user_id in (select t.id from profiles t where t.role in ('recruiter','interviewer'))))
      or g.user_id = auth.uid()))
$$;

-- Admins can manage any recruiter or interviewer, but nobody who is also an admin or super admin.
create or replace function assert_can_manage(p_target uuid) returns void language plpgsql stable security definer set search_path = public as $$
begin
  perform require_role('super_admin','admin');
  if not exists (select 1 from profiles where id = p_target) then raise exception 'User not found.'; end if;
  if my_role() = 'admin' and not exists (select 1 from profiles where id = p_target
      and role in ('recruiter','interviewer') and coalesce(extra_role in ('recruiter','interviewer'), true)) then
    raise exception 'Admins can only manage Recruiters and Interviewers.';
  end if;
end $$;

drop function create_user(uuid,text,text,text,user_role,uuid,user_role);
create function create_user(p_id uuid, p_name text, p_email text, p_phone text, p_role user_role, p_extra user_role default null)
returns void language plpgsql security definer set search_path = public as $$
begin
  perform require_role('super_admin','admin');
  perform assert_roles_allowed(p_role, p_extra);
  insert into profiles (id, name, email, phone, role, extra_role)
  values (p_id, trim(p_name), lower(trim(p_email)), nullif(trim(p_phone), ''), p_role, p_extra);
  perform log_it('User created', format('Created %s account for %s',
    replace(concat_ws(' + ', p_role::text, p_extra::text), '_', ' '), trim(p_name)), null, p_id);
end $$;

drop function update_user(uuid,text,text,text,user_role,uuid,user_role);
create function update_user(p_id uuid, p_name text, p_email text, p_phone text, p_role user_role, p_extra user_role default null)
returns void language plpgsql security definer set search_path = public as $$
declare old profiles%rowtype; old_roles user_role[]; new_roles user_role[];
begin
  perform assert_can_manage(p_id);
  perform assert_roles_allowed(p_role, p_extra);
  select * into old from profiles where id = p_id;
  old_roles := array_remove(array[old.role, old.extra_role], null);
  new_roles := array_remove(array[p_role, p_extra], null);
  if p_id = auth.uid() and p_role <> old.role then raise exception 'You cannot change your own main role.'; end if;
  if 'recruiter' = any(old_roles) and not 'recruiter' = any(new_roles)
     and exists (select 1 from lead_assignments where recruiter_id = p_id and assignment_status = 'active') then
    raise exception 'Reassign this recruiter''s leads before removing the Recruiter role.';
  end if;
  update profiles set name = trim(p_name), email = lower(trim(p_email)), phone = nullif(trim(p_phone), ''),
    role = p_role, extra_role = p_extra where id = p_id;
  update auth.users set email = lower(trim(p_email)) where id = p_id;
  if old_roles <> new_roles then
    perform log_it('Role changed', replace(format('%s: %s to %s', trim(p_name), array_to_string(old_roles, ' + '),
      array_to_string(new_roles, ' + ')), '_', ' '), null, p_id);
  else
    perform log_it('User updated', format('Updated account of %s', trim(p_name)), null, p_id);
  end if;
end $$;

alter table profiles drop column manager_id;

revoke execute on function create_user(uuid,text,text,text,user_role,user_role), update_user(uuid,text,text,text,user_role,user_role) from public;
grant execute on function create_user(uuid,text,text,text,user_role,user_role), update_user(uuid,text,text,text,user_role,user_role) to authenticated;
