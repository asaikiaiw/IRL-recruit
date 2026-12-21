-- Recruiters can ask to add a brand-new candidate (any role). An Admin / Super Admin approves; only then can the
-- recruiter click "Add to my leads", which creates the lead and assigns it to them. Sources become a managed list.

create function add_source(p_value text) returns void language plpgsql security definer set search_path = public as $$
declare v text := trim(p_value);
begin
  perform require_role('super_admin','admin');
  if v = '' or length(v) > 80 then raise exception 'Enter a source name of up to 80 characters.'; end if;
  if exists (select 1 from field_options where field = 'source' and lower(value) = lower(v)) then raise exception 'That source already exists.'; end if;
  insert into field_options (field, value, position)
    values ('source', v, (select coalesce(max(position), 0) + 1 from field_options where field = 'source'));
  perform log_it('Source added', v);
end $$;

create function remove_source(p_value text) returns void language plpgsql security definer set search_path = public as $$
begin
  perform require_role('super_admin','admin');
  delete from field_options where field = 'source' and value = p_value;
  if not found then raise exception 'Source not found.'; end if;
  perform log_it('Source removed', p_value);
end $$;

create table lead_additions (
  id uuid primary key default gen_random_uuid(),
  requested_by uuid not null references profiles(id),
  candidate_name text not null,
  phone text not null,
  phone_key text not null,
  email text,
  location text not null,
  city text,
  state text,
  source text not null,
  job_role text not null,
  note text,
  status text not null default 'pending' check (status in ('pending','approved','rejected','added')),
  decided_by uuid references profiles(id),
  decided_at timestamptz,
  decision_note text,
  lead_id uuid references leads(id) on delete set null,
  created_at timestamptz not null default now()
);
create index lead_additions_status on lead_additions (status);
alter table lead_additions enable row level security;
create policy lead_additions_read on lead_additions for select to authenticated using (
  my_role() in ('super_admin','admin') or (my_role() = 'recruiter' and requested_by = auth.uid())
);
grant select on lead_additions to authenticated;

create function request_new_lead(p_name text, p_phone text, p_email text, p_location text, p_city text, p_state text,
  p_source text, p_role text, p_note text default null) returns void
language plpgsql security definer set search_path = public as $$
declare v_name text := trim(coalesce(p_name, '')); v_phone text := regexp_replace(coalesce(p_phone, ''), '\D', '', 'g');
  v_email text := nullif(lower(trim(coalesce(p_email, ''))), ''); v_key text;
begin
  perform require_role('recruiter');
  if v_name = '' then raise exception 'Candidate name is required.'; end if;
  if length(v_phone) < 10 or length(v_phone) > 15 then raise exception 'Phone number must have 10 to 15 digits.'; end if;
  v_key := right(v_phone, 10);
  if v_email is not null and v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then raise exception 'Email is not valid.'; end if;
  if not exists (select 1 from field_options where field = 'location' and value = trim(coalesce(p_location, ''))) then raise exception 'Choose a hiring location from the list.'; end if;
  if not exists (select 1 from field_options where field = 'source' and value = trim(coalesce(p_source, ''))) then raise exception 'Choose a source from the list.'; end if;
  if not exists (select 1 from field_options where field = 'role' and value = trim(coalesce(p_role, ''))) then raise exception 'Choose a role from the list.'; end if;
  if exists (select 1 from leads where phone_key = v_key or (v_email is not null and lower(email) = v_email)) then
    raise exception 'This candidate is already in the system.';
  end if;
  if exists (select 1 from lead_additions where status in ('pending','approved') and (phone_key = v_key or (v_email is not null and lower(email) = v_email))) then
    raise exception 'This candidate has already been requested.';
  end if;
  insert into lead_additions (requested_by, candidate_name, phone, phone_key, email, location, city, state, source, job_role, note)
    values (auth.uid(), v_name, v_phone, v_key, v_email, trim(p_location), nullif(trim(coalesce(p_city, '')), ''),
      nullif(trim(coalesce(p_state, '')), ''), trim(p_source), trim(p_role), nullif(trim(coalesce(p_note, '')), ''));
  perform log_it('New candidate requested', format('%s (%s)', v_name, trim(p_role)));
end $$;

create function decide_addition(p_id uuid, p_approve boolean, p_note text default null) returns void
language plpgsql security definer set search_path = public as $$
declare r lead_additions%rowtype; v_note text := nullif(trim(coalesce(p_note, '')), '');
begin
  perform require_role('super_admin','admin');
  select * into r from lead_additions where id = p_id for update;
  if not found then raise exception 'Request not found.'; end if;
  if r.status <> 'pending' then raise exception 'This request has already been decided.'; end if;
  if p_approve and exists (select 1 from leads where phone_key = r.phone_key or (r.email is not null and lower(email) = lower(r.email))) then
    raise exception 'This candidate is already in the system.';
  end if;
  update lead_additions set status = case when p_approve then 'approved' else 'rejected' end,
    decided_by = auth.uid(), decided_at = now(), decision_note = v_note where id = p_id;
  perform log_it(case when p_approve then 'New candidate approved' else 'New candidate rejected' end,
    format('%s (%s)', r.candidate_name, r.job_role), null, r.requested_by);
end $$;

-- After approval the recruiter adds the candidate to their own leads: the lead is created and assigned to them.
create function add_approved_lead(p_id uuid) returns uuid
language plpgsql security definer set search_path = public as $$
declare r lead_additions%rowtype; lid uuid;
begin
  perform require_role('recruiter');
  select * into r from lead_additions where id = p_id and requested_by = auth.uid() for update;
  if not found then raise exception 'Request not found.'; end if;
  if r.status <> 'approved' then raise exception 'An admin has not approved this candidate yet.'; end if;
  if exists (select 1 from leads where phone_key = r.phone_key or (r.email is not null and lower(email) = lower(r.email))) then
    raise exception 'This candidate is already in the system.';
  end if;
  insert into leads (candidate_name, email, phone, location, city, state, source, job_role, status, uploaded_by)
    values (r.candidate_name, r.email, r.phone, r.location, r.city, r.state, r.source, r.job_role, 'New', auth.uid())
    returning id into lid;
  insert into lead_assignments (lead_id, recruiter_id, assigned_by) values (lid, auth.uid(), auth.uid());
  update lead_additions set status = 'added', lead_id = lid where id = p_id;
  perform log_it('Candidate added to my leads', format('LD-%s: %s', lpad((select lead_no from leads where id = lid)::text, 5, '0'), r.candidate_name), lid);
  return lid;
end $$;

revoke execute on function add_source(text), remove_source(text), request_new_lead(text,text,text,text,text,text,text,text,text),
  decide_addition(uuid,boolean,text), add_approved_lead(uuid) from public;
grant execute on function add_source(text), remove_source(text), request_new_lead(text,text,text,text,text,text,text,text,text),
  decide_addition(uuid,boolean,text), add_approved_lead(uuid) to authenticated;
