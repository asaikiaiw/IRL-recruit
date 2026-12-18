-- Admin and Super Admin can correct a lead's own details (a typo'd phone number, a name, an email,
-- its hiring location/source/role) from Lead Management, not just upload a fresh sheet.
-- Recruiters keep updating these same source/role/location fields through update_lead_status, as before.
create function update_lead_details(p_lead uuid, p_candidate_name text, p_email text, p_phone text,
  p_city text, p_state text, p_location text, p_source text, p_job_role text)
returns void language plpgsql security definer set search_path = public as $$
declare old leads%rowtype; code text; v_name text := trim(coalesce(p_candidate_name, ''));
  v_email text; v_phone text; v_key text; v_city text; v_state text; v_location text; v_source text; v_role text;
begin
  perform require_role('super_admin','admin');
  select * into old from leads where id = p_lead for update;
  if not found then raise exception 'Lead not found.'; end if;
  code := 'LD-' || lpad(old.lead_no::text, 5, '0');

  if v_name = '' then raise exception 'Candidate name is required.'; end if;

  v_phone := regexp_replace(coalesce(p_phone, ''), '\D', '', 'g');
  if length(v_phone) < 10 or length(v_phone) > 15 then raise exception 'Phone number must have 10 to 15 digits.'; end if;
  v_key := right(v_phone, 10);
  if exists (select 1 from leads where phone_key = v_key and id <> p_lead) then
    raise exception 'Another lead already uses that phone number.';
  end if;

  v_email := nullif(lower(trim(coalesce(p_email, ''))), '');
  if v_email is not null then
    if v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then raise exception 'Email is not valid.'; end if;
    if exists (select 1 from leads where lower(email) = v_email and id <> p_lead) then
      raise exception 'Another lead already uses that email.';
    end if;
  end if;

  v_city := nullif(trim(coalesce(p_city, '')), '');
  v_state := nullif(trim(coalesce(p_state, '')), '');

  -- Source/Role/Location stay pick-from-the-list, the same rule update_lead_status already applies.
  v_location := coalesce(nullif(trim(p_location), ''), old.location);
  if v_location is distinct from old.location
     and not exists (select 1 from field_options where field = 'location' and value = v_location) then
    raise exception 'Choose a hiring location from the list.';
  end if;
  v_source := coalesce(nullif(trim(p_source), ''), old.source);
  if v_source is distinct from old.source
     and not exists (select 1 from field_options where field = 'source' and value = v_source) then
    raise exception 'Choose a source from the list.';
  end if;
  v_role := coalesce(nullif(trim(p_job_role), ''), old.job_role);
  if v_role is distinct from old.job_role
     and not exists (select 1 from field_options where field = 'role' and value = v_role) then
    raise exception 'Choose a role from the list.';
  end if;

  update leads set candidate_name = v_name, email = v_email, phone = v_phone, city = v_city, state = v_state,
    location = v_location, source = v_source, job_role = v_role, updated_at = now()
    where id = p_lead;
  perform log_it('Lead details edited', format('%s: %s', code, v_name), p_lead);
end $$;

revoke execute on function update_lead_details(uuid,text,text,text,text,text,text,text,text) from public;
grant execute on function update_lead_details(uuid,text,text,text,text,text,text,text,text) to authenticated;