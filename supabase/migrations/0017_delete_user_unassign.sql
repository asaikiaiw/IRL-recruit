-- Deleting a user no longer needs their leads moved first: the leads they held become unassigned and go back to the pool.
create or replace function delete_user(p_id uuid) returns void language plpgsql security definer set search_path = public as $$
declare t profiles%rowtype; n int;
begin
  perform require_role('super_admin');
  select * into t from profiles where id = p_id;
  if not found then raise exception 'User not found.'; end if;
  if p_id = auth.uid() then raise exception 'You cannot delete your own account.'; end if;
  if t.role = 'super_admin' and (select count(*) from profiles where role = 'super_admin') <= 1 then
    raise exception 'You cannot delete the last Super Admin.';
  end if;
  -- Their leads keep their status and history; they just have no recruiter until an admin assigns them again.
  update lead_assignments set assignment_status = 'reassigned', ended_at = now()
    where recruiter_id = p_id and assignment_status = 'active';
  get diagnostics n = row_count;
  update leads set updated_at = now() where id in (select lead_id from lead_assignments where recruiter_id = p_id);
  update activity_logs set actor_role = t.role where user_id = p_id and actor_role is null;
  delete from lead_additions where requested_by = p_id and status in ('pending','approved');
  delete from lead_requests where requested_by = p_id and status in ('pending','approved');
  perform log_it('User deleted', format('%s (%s)%s', t.name, t.email, case when n > 0 then format(': %s lead(s) unassigned', n) else '' end));
  delete from auth.users where id = p_id;
end $$;
