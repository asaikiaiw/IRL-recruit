-- A role with a fixed shift gives its leads that shift. For a role with none, the recruiter picks the shift on the lead.
alter table leads add column shift text;

create function set_lead_shift(p_lead uuid, p_shift text) returns void language plpgsql security definer set search_path = public as $$
declare v text := nullif(trim(coalesce(p_shift, '')), ''); old leads%rowtype; code text;
begin
  perform require_role('recruiter');
  if not exists (select 1 from lead_assignments where lead_id = p_lead and recruiter_id = auth.uid() and assignment_status = 'active') then
    raise exception 'This lead is not assigned to you.';
  end if;
  select * into old from leads where id = p_lead;
  if exists (select 1 from role_shifts where lower(role) = lower(coalesce(old.job_role, ''))) then
    raise exception 'The shift of this role is fixed.';
  end if;
  if v is not null and not exists (select 1 from field_options where field = 'shift' and value = v) then
    raise exception 'Choose a shift from the list.';
  end if;
  update leads set shift = v, updated_at = now() where id = p_lead;
  code := 'LD-' || lpad(old.lead_no::text, 5, '0');
  perform log_it('Shift changed', format('%s: %s', code, coalesce(v, 'no shift')), p_lead);
end $$;

revoke execute on function set_lead_shift(uuid,text) from public;
grant execute on function set_lead_shift(uuid,text) to authenticated;
