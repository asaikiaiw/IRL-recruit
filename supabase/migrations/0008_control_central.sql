-- Control Central: Admins and Super Admins manage roles, shifts and which shift each role works.
-- A lead's shift is never stored on the lead: it follows the lead's Role, so changing a role's shift updates every lead.

alter table field_options drop constraint field_options_field_check;
alter table field_options add constraint field_options_field_check
  check (field in ('calling_status','source','role','location','shift'));

-- The shift fixed for a role. Kept by role name, so uploading a sheet (which replaces the role list) does not lose it.
create table role_shifts (
  role text primary key,
  shift text not null
);
alter table role_shifts enable row level security;
create policy role_shifts_read on role_shifts for select to authenticated using (my_role() is not null);
grant select on role_shifts to authenticated;

create function add_shift(p_value text) returns void language plpgsql security definer set search_path = public as $$
declare v text := trim(p_value);
begin
  perform require_role('super_admin','admin');
  if v = '' or length(v) > 60 then raise exception 'Enter a shift name of up to 60 characters.'; end if;
  if exists (select 1 from field_options where field = 'shift' and lower(value) = lower(v)) then raise exception 'That shift already exists.'; end if;
  insert into field_options (field, value, position)
    values ('shift', v, (select coalesce(max(position), 0) + 1 from field_options where field = 'shift'));
  perform log_it('Shift added', v);
end $$;

create function remove_shift(p_value text) returns void language plpgsql security definer set search_path = public as $$
declare n int;
begin
  perform require_role('super_admin','admin');
  if not exists (select 1 from field_options where field = 'shift' and value = p_value) then raise exception 'Shift not found.'; end if;
  delete from role_shifts where shift = p_value;
  get diagnostics n = row_count;
  delete from field_options where field = 'shift' and value = p_value;
  perform log_it('Shift removed', case when n = 0 then p_value else format('%s: %s role(s) now have no shift', p_value, n) end);
end $$;

-- p_shift empty or null clears the role's shift.
create function set_role_shift(p_role text, p_shift text) returns void language plpgsql security definer set search_path = public as $$
declare v_shift text := nullif(trim(coalesce(p_shift, '')), '');
begin
  perform require_role('super_admin','admin');
  if not exists (select 1 from field_options where field = 'role' and value = p_role) then raise exception 'Role not found.'; end if;
  if v_shift is null then
    delete from role_shifts where lower(role) = lower(p_role);
  else
    if not exists (select 1 from field_options where field = 'shift' and value = v_shift) then raise exception 'Choose a shift from the list.'; end if;
    insert into role_shifts (role, shift) values (p_role, v_shift) on conflict (role) do update set shift = excluded.shift;
  end if;
  perform log_it('Role shift set', format('%s: %s', p_role, coalesce(v_shift, 'no shift')));
end $$;

create function add_role(p_value text, p_shift text default null) returns void language plpgsql security definer set search_path = public as $$
declare v text := trim(p_value);
begin
  perform require_role('super_admin','admin');
  if v = '' or length(v) > 80 then raise exception 'Enter a role name of up to 80 characters.'; end if;
  if exists (select 1 from field_options where field = 'role' and lower(value) = lower(v)) then raise exception 'That role already exists.'; end if;
  insert into field_options (field, value, position)
    values ('role', v, (select coalesce(max(position), 0) + 1 from field_options where field = 'role'));
  perform log_it('Role added', v);
  if nullif(trim(coalesce(p_shift, '')), '') is not null then perform set_role_shift(v, p_shift); end if;
end $$;

create function rename_role(p_old text, p_new text) returns void language plpgsql security definer set search_path = public as $$
declare v text := trim(p_new); n int;
begin
  perform require_role('super_admin','admin');
  if v = '' or length(v) > 80 then raise exception 'Enter a role name of up to 80 characters.'; end if;
  if not exists (select 1 from field_options where field = 'role' and value = p_old) then raise exception 'Role not found.'; end if;
  if exists (select 1 from field_options where field = 'role' and lower(value) = lower(v) and value <> p_old) then
    raise exception 'That role already exists.';
  end if;
  update field_options set value = v where field = 'role' and value = p_old;
  update role_shifts set role = v where role = p_old;
  update leads set job_role = v, updated_at = now() where job_role = p_old;
  get diagnostics n = row_count;
  perform log_it('Role renamed', format('%s to %s (%s lead(s))', p_old, v, n));
end $$;

-- Leads that hold the role move to p_move_to, or are left with no role.
create function remove_role(p_value text, p_move_to text default null) returns void language plpgsql security definer set search_path = public as $$
declare target text := nullif(p_move_to, ''); n int;
begin
  perform require_role('super_admin','admin');
  if not exists (select 1 from field_options where field = 'role' and value = p_value) then raise exception 'Role not found.'; end if;
  if target is not null and (target = p_value or not exists (select 1 from field_options where field = 'role' and value = target)) then
    raise exception 'Choose another role from the list.';
  end if;
  update leads set job_role = target, updated_at = now() where job_role = p_value;
  get diagnostics n = row_count;
  delete from role_shifts where role = p_value;
  delete from field_options where field = 'role' and value = p_value;
  perform log_it('Role removed', case when n = 0 then p_value
    else format('%s: %s lead(s) moved to %s', p_value, n, coalesce(target, 'no role')) end);
end $$;

revoke execute on function add_shift(text), remove_shift(text), set_role_shift(text,text), add_role(text,text),
  rename_role(text,text), remove_role(text,text) from public;
grant execute on function add_shift(text), remove_shift(text), set_role_shift(text,text), add_role(text,text),
  rename_role(text,text), remove_role(text,text) to authenticated;
