-- My Leads: recruiters edit Email ID; an upload takes Date Added from the sheet.

create or replace function import_leads(p_file text, p_rows jsonb, p_options jsonb default '{}') returns jsonb
language plpgsql security definer set search_path = public as $$
declare checks jsonb; c jsonb; r jsonb; batch uuid; n_ok int; n_dup int; n_bad int; v_loc text; f text; v text; i int; v_date timestamptz; v_raw text;
begin
  perform require_role('super_admin','admin');
  if my_role() = 'admin' and not (select admins_can_upload from app_settings) then
    raise exception 'Lead upload is currently disabled for admins.';
  end if;
  checks := check_import(p_rows);
  select count(*) filter (where x->>'result' = 'valid'), count(*) filter (where x->>'result' = 'duplicate'),
         count(*) filter (where x->>'result' = 'invalid') into n_ok, n_dup, n_bad from jsonb_array_elements(checks) x;
  if n_ok = 0 then raise exception 'There are no valid rows to import.'; end if;

  foreach f in array array['source','role','location'] loop
    continue when coalesce(jsonb_array_length(p_options->f), 0) = 0;
    delete from field_options where field = f;
    i := 0;
    for v in select trim(x) from jsonb_array_elements_text(p_options->f) x loop
      continue when v = '';
      i := i + 1;
      insert into field_options (field, value, position) values (f, v, i) on conflict do nothing;
    end loop;
  end loop;
  for v in select trim(x) from jsonb_array_elements_text(coalesce(p_options->'calling_status', '[]')) x loop
    if lower(v) <> 'new' then perform add_option('calling_status', v); end if;
  end loop;

  insert into upload_batches (file_name, total_rows, successful_rows, duplicate_rows, invalid_rows, uploaded_by)
  values (p_file, jsonb_array_length(p_rows), n_ok, n_dup, n_bad, auth.uid()) returning id into batch;
  for c in select * from jsonb_array_elements(checks) loop
    continue when c->>'result' <> 'valid';
    r := p_rows -> (c->>'i')::int;
    v_loc := trim(r->>'location');
    -- Date Added comes from the sheet (yyyy-mm-dd or dd/mm/yyyy); a blank or unreadable date means today.
    v_date := null; v_raw := trim(coalesce(r->>'date_added', ''));
    begin
      if v_raw ~ '^\d{4}-\d{1,2}-\d{1,2}' then v_date := substring(v_raw from '^\d{4}-\d{1,2}-\d{1,2}')::date;
      elsif v_raw ~ '^\d{1,2}[/.-]\d{1,2}[/.-]\d{4}' then v_date := to_date(translate(substring(v_raw from '^\d{1,2}[/.-]\d{1,2}[/.-]\d{4}'), '.-', '//'), 'DD/MM/YYYY');
      end if;
    exception when others then v_date := null;
    end;
    v_loc := coalesce((select location from leads where lower(location) = lower(v_loc) limit 1), add_option('location', v_loc));
    perform add_option('location', v_loc);
    insert into leads (candidate_name, email, phone, location, city, state, source, job_role, status, reason, custom_fields, batch_id, uploaded_by, created_at)
    values (trim(r->>'candidate_name'), nullif(lower(trim(coalesce(r->>'email',''))), ''), trim(r->>'phone'), v_loc,
      nullif(trim(coalesce(r->>'city','')), ''), nullif(trim(coalesce(r->>'state','')), ''),
      add_option('source', r->>'source'), add_option('role', r->>'job_role'),
      case when lower(trim(coalesce(r->>'calling_status',''))) in ('', 'new') then 'New' else add_option('calling_status', r->>'calling_status') end,
      nullif(trim(coalesce(r->>'reason','')), ''), coalesce(r->'custom_fields', '{}'), batch, auth.uid(), coalesce(v_date, now()));
  end loop;
  perform log_it('Leads uploaded', format('%s: %s imported, %s duplicate, %s invalid', p_file, n_ok, n_dup, n_bad));
  return jsonb_build_object('imported', n_ok, 'duplicates', n_dup, 'invalid', n_bad);
end $$;

-- A recruiter can correct the email of a lead assigned to them straight from My Leads.
create function set_lead_email(p_lead uuid, p_email text) returns void language plpgsql security definer set search_path = public as $$
declare old leads%rowtype; v text := nullif(lower(trim(coalesce(p_email, ''))), '');
begin
  perform require_role('recruiter');
  if not exists (select 1 from lead_assignments where lead_id = p_lead and recruiter_id = auth.uid() and assignment_status = 'active') then
    raise exception 'This lead is not assigned to you.';
  end if;
  if v is not null and v !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then raise exception 'Enter a valid email address.'; end if;
  select * into old from leads where id = p_lead for update;
  if v is distinct from old.email then
    begin
      update leads set email = v, updated_at = now() where id = p_lead;
    exception when unique_violation then raise exception 'Another lead already uses this email.';
    end;
    perform log_it('Lead details changed', format('LD-%s: email %s', lpad(old.lead_no::text, 5, '0'), coalesce(v, 'cleared')), p_lead);
  end if;
end $$;

revoke execute on function set_lead_email(uuid,text) from public;
grant execute on function set_lead_email(uuid,text) to authenticated;
