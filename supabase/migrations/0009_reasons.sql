-- "Reason if NO" becomes a dropdown list managed in Control Central.
-- Reasons already on leads stay as they are; a recruiter can only choose a new reason from the list.

alter table field_options drop constraint field_options_field_check;
alter table field_options add constraint field_options_field_check
  check (field in ('calling_status','source','role','location','shift','reason'));

create function add_reason(p_value text) returns void language plpgsql security definer set search_path = public as $$
declare v text := trim(p_value);
begin
  perform require_role('super_admin','admin');
  if v = '' or length(v) > 300 then raise exception 'Enter a reason of up to 300 characters.'; end if;
  if exists (select 1 from field_options where field = 'reason' and lower(value) = lower(v)) then raise exception 'That reason already exists.'; end if;
  insert into field_options (field, value, position)
    values ('reason', v, (select coalesce(max(position), 0) + 1 from field_options where field = 'reason'));
  perform log_it('Reason added', v);
end $$;

create function remove_reason(p_value text) returns void language plpgsql security definer set search_path = public as $$
begin
  perform require_role('super_admin','admin');
  delete from field_options where field = 'reason' and value = p_value;
  if not found then raise exception 'Reason not found.'; end if;
  perform log_it('Reason removed', p_value);
end $$;

create or replace function update_lead_status(p_lead uuid, p_status text, p_feedback text, p_outcome text default null, p_follow_up date default null,
  p_reason text default null, p_source text default null, p_job_role text default null, p_location text default null)
returns void language plpgsql security definer set search_path = public as $$
declare old leads%rowtype; code text; v_stage text; v_reason text := nullif(trim(p_reason), '');
  v_source text; v_role text; v_location text;
begin
  perform require_role('recruiter');
  if not exists (select 1 from lead_assignments where lead_id = p_lead and recruiter_id = auth.uid() and assignment_status = 'active') then
    raise exception 'This lead is not assigned to you.';
  end if;
  if length(trim(coalesce(p_feedback,''))) = 0 then raise exception 'Feedback is required.'; end if;
  select * into old from leads where id = p_lead for update;
  code := 'LD-' || lpad(old.lead_no::text, 5, '0');

  select stage into v_stage from field_options where field = 'calling_status' and value = p_status;
  if not found then
    if p_status is distinct from old.status then raise exception 'Choose a calling status from the list.'; end if;
    v_stage := 'open';
  end if;
  if v_stage = 'follow_up' and p_follow_up is null then raise exception 'Choose a follow-up date.'; end if;
  if v_stage = 'closed' and v_reason is null then raise exception 'Give the reason for NO.'; end if;
  if v_reason is distinct from old.reason and v_reason is not null
     and exists (select 1 from field_options where field = 'reason')
     and not exists (select 1 from field_options where field = 'reason' and value = v_reason) then
    raise exception 'Choose a reason from the list.';
  end if;

  v_source := coalesce(nullif(p_source, ''), old.source);
  v_role := coalesce(nullif(p_job_role, ''), old.job_role);
  v_location := coalesce(nullif(p_location, ''), old.location);
  if v_source is distinct from old.source and not exists (select 1 from field_options where field = 'source' and value = v_source) then
    raise exception 'Choose a source from the list.'; end if;
  if v_role is distinct from old.job_role and not exists (select 1 from field_options where field = 'role' and value = v_role) then
    raise exception 'Choose a role from the list.'; end if;
  if v_location <> old.location and not exists (select 1 from field_options where field = 'location' and value = v_location) then
    raise exception 'Choose a hiring location from the list.'; end if;

  insert into lead_activities (lead_id, recruiter_id, status, call_outcome, feedback, follow_up_date, reason)
    values (p_lead, auth.uid(), p_status, nullif(p_outcome, ''), trim(p_feedback), p_follow_up, v_reason);
  update leads set status = p_status, follow_up_date = p_follow_up, reason = v_reason, source = v_source,
    job_role = v_role, location = v_location, updated_at = now() where id = p_lead;
  perform log_it(case when old.status = p_status then 'Feedback added' else 'Status changed' end,
    case when old.status = p_status then format('%s: %s', code, trim(p_feedback)) else format('%s: %s to %s', code, old.status, p_status) end, p_lead);
  if (v_source, v_role, v_location) is distinct from (old.source, old.job_role, old.location) then
    perform log_it('Lead details changed', format('%s: source %s, role %s, location %s', code,
      coalesce(v_source, '-'), coalesce(v_role, '-'), v_location), p_lead);
  end if;
end $$;

revoke execute on function add_reason(text), remove_reason(text) from public;
grant execute on function add_reason(text), remove_reason(text) to authenticated;
