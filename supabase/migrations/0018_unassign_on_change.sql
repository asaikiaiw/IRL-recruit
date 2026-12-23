-- A recruiter's leads become unassigned when the Recruiter role is taken away or the account is deactivated.
-- They keep their status and history; an admin assigns them again from Lead Assignment.
create function unassign_leads_of(p_id uuid) returns int language plpgsql security definer set search_path = public as $$
declare n int;
begin
  update lead_assignments set assignment_status = 'reassigned', ended_at = now()
    where recruiter_id = p_id and assignment_status = 'active';
  get diagnostics n = row_count;
  if n > 0 then
    update leads set updated_at = now() where id in (select lead_id from lead_assignments where recruiter_id = p_id);
    delete from lead_additions where requested_by = p_id and status in ('pending','approved');
    delete from lead_requests where requested_by = p_id and status in ('pending','approved');
  end if;
  return n;
end $$;
revoke execute on function unassign_leads_of(uuid) from public, authenticated;

create or replace function update_user(p_id uuid, p_name text, p_email text, p_phone text, p_role user_role, p_extra user_role default null)
returns void language plpgsql security definer set search_path = public as $$
declare old profiles%rowtype; old_roles user_role[]; new_roles user_role[]; n int := 0;
begin
  perform assert_can_manage(p_id);
  perform assert_roles_allowed(p_role, p_extra);
  select * into old from profiles where id = p_id;
  old_roles := array_remove(array[old.role, old.extra_role], null);
  new_roles := array_remove(array[p_role, p_extra], null);
  if p_id = auth.uid() and p_role <> old.role then raise exception 'You cannot change your own main role.'; end if;
  if 'recruiter' = any(old_roles) and not 'recruiter' = any(new_roles) then
    n := unassign_leads_of(p_id);
  end if;
  update profiles set name = trim(p_name), email = lower(trim(p_email)), phone = nullif(trim(p_phone), ''),
    role = p_role, extra_role = p_extra where id = p_id;
  update auth.users set email = lower(trim(p_email)) where id = p_id;
  if old_roles <> new_roles then
    perform log_it('Role changed', replace(format('%s: %s to %s%s', trim(p_name), array_to_string(old_roles, ' + '),
      array_to_string(new_roles, ' + '), case when n > 0 then format(': %s lead(s) unassigned', n) else '' end), '_', ' '), null, p_id);
  else
    perform log_it('User updated', format('Updated account of %s', trim(p_name)), null, p_id);
  end if;
end $$;

create or replace function set_user_status(p_id uuid, p_status user_status) returns void
language plpgsql security definer set search_path = public as $$
declare n text; k int := 0;
begin
  perform assert_can_manage(p_id);
  if p_id = auth.uid() then raise exception 'You cannot deactivate your own account.'; end if;
  update profiles set status = p_status where id = p_id returning name into n;
  if p_status <> 'active' then k := unassign_leads_of(p_id); end if;
  perform log_it(case when p_status = 'active' then 'User reactivated' else 'User deactivated' end,
    n || case when k > 0 then format(': %s lead(s) unassigned', k) else '' end, null, p_id);
end $$;
