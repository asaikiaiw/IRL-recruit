-- Only the Super Admin can delete a user. Admins can still mark recruiters and interviewers active or inactive
-- (set_user_status, unchanged). Deleting someone keeps what they did: their name on past work becomes "Deleted user".

-- Every reference to a person (uploads, assignments, feedback, logs, requests) now clears itself if that person is deleted.
do $$ declare r record;
begin
  for r in select c.conname, c.conrelid::regclass as tbl, a.attname as col
           from pg_constraint c join pg_attribute a on a.attrelid = c.conrelid and a.attnum = c.conkey[1]
           where c.contype = 'f' and c.confrelid = 'public.profiles'::regclass and array_length(c.conkey, 1) = 1 loop
    execute format('alter table %s drop constraint %I', r.tbl, r.conname);
    execute format('alter table %s alter column %I drop not null', r.tbl, r.col);
    execute format('alter table %s add constraint %I foreign key (%I) references profiles(id) on delete set null', r.tbl, r.conname, r.col);
  end loop;
end $$;

create function delete_user(p_id uuid) returns void language plpgsql security definer set search_path = public as $$
declare t profiles%rowtype; n int;
begin
  perform require_role('super_admin');
  select * into t from profiles where id = p_id;
  if not found then raise exception 'User not found.'; end if;
  if p_id = auth.uid() then raise exception 'You cannot delete your own account.'; end if;
  if t.role = 'super_admin' and (select count(*) from profiles where role = 'super_admin') <= 1 then
    raise exception 'You cannot delete the last Super Admin.';
  end if;
  select count(*) into n from lead_assignments where recruiter_id = p_id and assignment_status = 'active';
  if n > 0 then raise exception 'Reassign their % lead(s) first.', n; end if;
  -- Keep the role on their old log entries, then drop requests that nobody is left to act on.
  update activity_logs set actor_role = t.role where user_id = p_id and actor_role is null;
  delete from lead_additions where requested_by = p_id and status in ('pending','approved');
  delete from lead_requests where requested_by = p_id and status in ('pending','approved');
  perform log_it('User deleted', format('%s (%s)', t.name, t.email));
  delete from auth.users where id = p_id; -- removes the profile and any sign-in sessions with it
end $$;

revoke execute on function delete_user(uuid) from public;
grant execute on function delete_user(uuid) to authenticated;
