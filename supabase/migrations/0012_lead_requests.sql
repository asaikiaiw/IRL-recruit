-- Role and email changes by recruiters go through an Admin / Super Admin.
--   Role:  the recruiter asks for a new role; an admin approves (optionally picking a different role) or rejects.
--   Email: the recruiter asks for permission; once an admin allows it, the recruiter types the new email once.
-- Admins and Super Admins can already edit these directly (update_lead_details).

create table lead_requests (
  id uuid primary key default gen_random_uuid(),
  lead_id uuid not null references leads(id) on delete cascade,
  requested_by uuid not null references profiles(id),
  kind text not null check (kind in ('role','email')),
  current_value text,
  requested_value text,
  final_value text,
  reason text not null,
  status text not null default 'pending' check (status in ('pending','approved','rejected','used')),
  decided_by uuid references profiles(id),
  decided_at timestamptz,
  decision_note text,
  created_at timestamptz not null default now()
);
create index lead_requests_lead on lead_requests (lead_id);
create index lead_requests_status on lead_requests (status);
alter table lead_requests enable row level security;
create policy lead_requests_read on lead_requests for select to authenticated using (
  my_role() in ('super_admin','admin') or (my_role() = 'recruiter' and requested_by = auth.uid())
);
grant select on lead_requests to authenticated;

create function request_role_change(p_lead uuid, p_role text, p_reason text) returns void
language plpgsql security definer set search_path = public as $$
declare old leads%rowtype; code text; v_role text := trim(coalesce(p_role, '')); v_reason text := trim(coalesce(p_reason, ''));
begin
  perform require_role('recruiter');
  if not exists (select 1 from lead_assignments where lead_id = p_lead and recruiter_id = auth.uid() and assignment_status = 'active') then
    raise exception 'This lead is not assigned to you.';
  end if;
  select * into old from leads where id = p_lead;
  code := 'LD-' || lpad(old.lead_no::text, 5, '0');
  if v_reason = '' or length(v_reason) > 500 then raise exception 'Say why the role should change (up to 500 characters).'; end if;
  if not exists (select 1 from field_options where field = 'role' and value = v_role) then raise exception 'Choose a role from the list.'; end if;
  if v_role = coalesce(old.job_role, '') then raise exception 'The lead already has that role.'; end if;
  if exists (select 1 from lead_requests where lead_id = p_lead and kind = 'role' and status = 'pending') then
    raise exception 'A role change request for this lead is already waiting for an admin.';
  end if;
  insert into lead_requests (lead_id, requested_by, kind, current_value, requested_value, reason)
    values (p_lead, auth.uid(), 'role', old.job_role, v_role, v_reason);
  perform log_it('Role change requested', format('%s: %s to %s', code, coalesce(old.job_role, '-'), v_role), p_lead);
end $$;

create function request_email_change(p_lead uuid, p_reason text) returns void
language plpgsql security definer set search_path = public as $$
declare old leads%rowtype; code text; v_reason text := trim(coalesce(p_reason, ''));
begin
  perform require_role('recruiter');
  if not exists (select 1 from lead_assignments where lead_id = p_lead and recruiter_id = auth.uid() and assignment_status = 'active') then
    raise exception 'This lead is not assigned to you.';
  end if;
  select * into old from leads where id = p_lead;
  code := 'LD-' || lpad(old.lead_no::text, 5, '0');
  if v_reason = '' or length(v_reason) > 500 then raise exception 'Say why the email should change (up to 500 characters).'; end if;
  if exists (select 1 from lead_requests where lead_id = p_lead and kind = 'email' and requested_by = auth.uid() and status in ('pending','approved')) then
    raise exception 'You already have an email request for this lead.';
  end if;
  insert into lead_requests (lead_id, requested_by, kind, current_value, reason)
    values (p_lead, auth.uid(), 'email', old.email, v_reason);
  perform log_it('Email change requested', format('%s: %s', code, old.candidate_name), p_lead);
end $$;

-- Approve or reject. For a role request the admin may choose a different role than the one asked for.
create function decide_request(p_request uuid, p_approve boolean, p_note text default null, p_role text default null) returns void
language plpgsql security definer set search_path = public as $$
declare r lead_requests%rowtype; old leads%rowtype; code text; v_role text; v_note text := nullif(trim(coalesce(p_note, '')), '');
begin
  perform require_role('super_admin','admin');
  select * into r from lead_requests where id = p_request for update;
  if not found then raise exception 'Request not found.'; end if;
  if r.status <> 'pending' then raise exception 'This request has already been decided.'; end if;
  select * into old from leads where id = r.lead_id;
  code := 'LD-' || lpad(old.lead_no::text, 5, '0');

  if p_approve and r.kind = 'role' then
    v_role := coalesce(nullif(trim(coalesce(p_role, '')), ''), r.requested_value);
    if not exists (select 1 from field_options where field = 'role' and value = v_role) then raise exception 'Choose a role from the list.'; end if;
    update leads set job_role = v_role, updated_at = now() where id = r.lead_id;
    update lead_requests set status = 'approved', final_value = v_role, decided_by = auth.uid(), decided_at = now(), decision_note = v_note where id = r.id;
    perform log_it('Role change approved', format('%s: %s to %s', code, coalesce(old.job_role, '-'), v_role), r.lead_id, r.requested_by);
  elsif p_approve then
    update lead_requests set status = 'approved', decided_by = auth.uid(), decided_at = now(), decision_note = v_note where id = r.id;
    perform log_it('Email change allowed', format('%s: recruiter may update the email', code), r.lead_id, r.requested_by);
  else
    update lead_requests set status = 'rejected', decided_by = auth.uid(), decided_at = now(), decision_note = v_note where id = r.id;
    perform log_it(case r.kind when 'role' then 'Role change rejected' else 'Email change rejected' end, code, r.lead_id, r.requested_by);
  end if;
end $$;

-- The recruiter types the new email, once, after an admin has allowed it.
create function set_lead_email(p_lead uuid, p_email text) returns void
language plpgsql security definer set search_path = public as $$
declare old leads%rowtype; code text; v_email text := lower(trim(coalesce(p_email, ''))); req uuid;
begin
  perform require_role('recruiter');
  if not exists (select 1 from lead_assignments where lead_id = p_lead and recruiter_id = auth.uid() and assignment_status = 'active') then
    raise exception 'This lead is not assigned to you.';
  end if;
  select id into req from lead_requests
    where lead_id = p_lead and kind = 'email' and requested_by = auth.uid() and status = 'approved' order by created_at limit 1 for update;
  if req is null then raise exception 'An admin has not allowed an email change for this lead.'; end if;
  if v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then raise exception 'Email is not valid.'; end if;
  if exists (select 1 from leads where lower(email) = v_email and id <> p_lead) then raise exception 'Another lead already uses that email.'; end if;
  select * into old from leads where id = p_lead;
  code := 'LD-' || lpad(old.lead_no::text, 5, '0');
  update leads set email = v_email, updated_at = now() where id = p_lead;
  update lead_requests set status = 'used', final_value = v_email where id = req;
  perform log_it('Email changed', format('%s: %s to %s', code, coalesce(old.email, '-'), v_email), p_lead);
end $$;

revoke execute on function request_role_change(uuid,text,text), request_email_change(uuid,text), decide_request(uuid,boolean,text,text), set_lead_email(uuid,text) from public;
grant execute on function request_role_change(uuid,text,text), request_email_change(uuid,text), decide_request(uuid,boolean,text,text), set_lead_email(uuid,text) to authenticated;

-- Recruiters can no longer change a lead's role from the status form; they ask for it.
create or replace function update_lead_status(p_lead uuid, p_status text, p_feedback text, p_outcome text default null, p_follow_up date default null,
  p_reason text default null, p_source text default null, p_job_role text default null, p_location text default null)
returns void language plpgsql security definer set search_path = public as $$
declare old leads%rowtype; code text; v_stage text; v_reason text := nullif(trim(p_reason), '');
  v_source text; v_location text;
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

  if nullif(p_job_role, '') is not null and p_job_role is distinct from old.job_role then
    raise exception 'A recruiter cannot change the role directly. Send a role change request.';
  end if;
  v_source := coalesce(nullif(p_source, ''), old.source);
  v_location := coalesce(nullif(p_location, ''), old.location);
  if v_source is distinct from old.source and not exists (select 1 from field_options where field = 'source' and value = v_source) then
    raise exception 'Choose a source from the list.'; end if;
  if v_location <> old.location and not exists (select 1 from field_options where field = 'location' and value = v_location) then
    raise exception 'Choose a hiring location from the list.'; end if;

  insert into lead_activities (lead_id, recruiter_id, status, call_outcome, feedback, follow_up_date, reason)
    values (p_lead, auth.uid(), p_status, nullif(p_outcome, ''), trim(p_feedback), p_follow_up, v_reason);
  update leads set status = p_status, follow_up_date = p_follow_up, reason = v_reason, source = v_source,
    location = v_location, updated_at = now() where id = p_lead;
  perform log_it(case when old.status = p_status then 'Feedback added' else 'Status changed' end,
    case when old.status = p_status then format('%s: %s', code, trim(p_feedback)) else format('%s: %s to %s', code, old.status, p_status) end, p_lead);
  if (v_source, v_location) is distinct from (old.source, old.location) then
    perform log_it('Lead details changed', format('%s: source %s, location %s', code, coalesce(v_source, '-'), v_location), p_lead);
  end if;
end $$;

-- "Reason if NO" is a dropdown. Give it a starting list when nobody has made one yet; edit it in Control Central.
insert into field_options (field, value, position)
  select 'reason', v, n from (values ('Not interested', 1), ('Salary expectation not met', 2), ('Location not suitable', 3),
    ('Not qualified', 4), ('Not reachable', 5), ('Joined elsewhere', 6)) as d(v, n)
  where not exists (select 1 from field_options where field = 'reason');
