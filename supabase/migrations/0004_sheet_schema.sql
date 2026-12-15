-- Lead fields follow the recruiting sheet: Source, Role, Calling Status, Reason if NO.
-- Dropdown choices come from the uploaded sheet, so statuses are no longer a fixed list.

drop function update_lead_status(uuid,lead_status,text,text,date);

alter table leads add column source text, add column job_role text, add column reason text;
alter table leads alter column status drop default;
alter table leads alter column status type text using status::text;
alter table leads alter column status set default 'New';
alter table lead_activities alter column status type text using status::text;
alter table lead_activities add column reason text;
drop type lead_status;

update leads set source = custom_fields->>'Source', job_role = custom_fields->>'Position Applied',
  custom_fields = custom_fields - 'Source' - 'Position Applied';

-- stage says what a calling status means, so dashboards work whatever the sheet calls it.
create table field_options (
  field text not null check (field in ('calling_status','source','role','location')),
  value text not null,
  position int not null default 0,
  stage text check (stage in ('open','interested','follow_up','converted','closed')),
  primary key (field, value)
);
alter table field_options enable row level security;
create policy options_read on field_options for select to authenticated using (my_role() is not null);
grant select on field_options to authenticated;

create function guess_stage(v text) returns text language sql immutable as $$
  select case
    when v ~* '(not interested|not selected|not suitable|not looking|not eligible|reject|invalid|wrong|declin|dropped)' or lower(trim(v)) = 'no' then 'closed'
    when v ~* '(follow|call ?back|later|reschedul)' then 'follow_up'
    when v ~* '(convert|selected|joined|hired|success|offer)' then 'converted'
    when v ~* '(interested|shortlist)' or lower(trim(v)) = 'yes' then 'interested'
    else 'open' end
$$;

insert into field_options (field, value, position, stage)
  select 'calling_status', v, n, guess_stage(v) from unnest(array['Not Contacted','Contacted','Interested','Follow-up Required',
    'Not Interested','No Response','Invalid Number','Converted / Successful']) with ordinality as t(v, n);
insert into field_options (field, value) select distinct 'source', source from leads where source is not null;
insert into field_options (field, value) select distinct 'role', job_role from leads where job_role is not null;
insert into field_options (field, value) select distinct 'location', location from leads;

-- Adds a value if the list does not have it yet, and returns the list's spelling of it.
create function add_option(p_field text, p_value text) returns text language plpgsql security definer set search_path = public as $$
declare v text := nullif(trim(p_value), ''); found_value text;
begin
  if v is null then return null; end if;
  select value into found_value from field_options where field = p_field and lower(value) = lower(v) limit 1;
  if found_value is not null then return found_value; end if;
  insert into field_options (field, value, position, stage)
    values (p_field, v, (select coalesce(max(position), 0) + 1 from field_options where field = p_field),
      case when p_field = 'calling_status' then guess_stage(v) end);
  return v;
end $$;

drop function import_leads(text,jsonb);
-- p_options: the sheet's dropdown lists, {"calling_status":[...],"source":[...],"role":[...],"location":[...]}
create function import_leads(p_file text, p_rows jsonb, p_options jsonb default '{}') returns jsonb
language plpgsql security definer set search_path = public as $$
declare checks jsonb; c jsonb; r jsonb; batch uuid; n_ok int; n_dup int; n_bad int; v_loc text; f text; old jsonb; v text; i int;
begin
  perform require_role('super_admin','admin');
  if my_role() = 'admin' and not (select admins_can_upload from app_settings) then
    raise exception 'Lead upload is currently disabled for admins.';
  end if;
  checks := check_import(p_rows);
  select count(*) filter (where x->>'result' = 'valid'), count(*) filter (where x->>'result' = 'duplicate'),
         count(*) filter (where x->>'result' = 'invalid') into n_ok, n_dup, n_bad from jsonb_array_elements(checks) x;
  if n_ok = 0 then raise exception 'There are no valid rows to import.'; end if;

  -- A dropdown in the sheet replaces the previous list for that field. Status meanings already chosen are kept.
  foreach f in array array['calling_status','source','role','location'] loop
    continue when coalesce(jsonb_array_length(p_options->f), 0) = 0;
    select coalesce(jsonb_object_agg(lower(value), stage), '{}') into old from field_options where field = f;
    delete from field_options where field = f;
    i := 0;
    for v in select trim(x) from jsonb_array_elements_text(p_options->f) x loop
      continue when v = '' or (f = 'calling_status' and lower(v) = 'new');
      i := i + 1;
      insert into field_options (field, value, position, stage)
        values (f, v, i, case when f = 'calling_status' then coalesce(old->>lower(v), guess_stage(v)) end)
        on conflict do nothing;
    end loop;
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

create function update_lead_status(p_lead uuid, p_status text, p_feedback text, p_outcome text default null, p_follow_up date default null,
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

  -- Empty means "leave as it is". New values must come from the dropdown lists.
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

-- p_stages: {"<status>": "<stage>"}
create function save_status_stages(p_stages jsonb) returns void language plpgsql security definer set search_path = public as $$
begin
  perform require_role('super_admin');
  update field_options set stage = p_stages->>value where field = 'calling_status' and p_stages ? value;
  perform log_it('Settings changed', 'Updated what the calling statuses mean');
end $$;

revoke execute on function guess_stage(text), add_option(text,text), import_leads(text,jsonb,jsonb),
  update_lead_status(uuid,text,text,text,date,text,text,text,text), save_status_stages(jsonb) from public;
grant execute on function import_leads(text,jsonb,jsonb),
  update_lead_status(uuid,text,text,text,date,text,text,text,text), save_status_stages(jsonb) to authenticated;
