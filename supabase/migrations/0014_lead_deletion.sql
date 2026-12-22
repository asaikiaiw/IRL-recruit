-- Only the Super Admin can delete a lead. An Admin asks, and the lead is deleted when the Super Admin approves.
-- The request keeps a snapshot of the lead (code, name, phone), so the record survives after the lead is gone.

create table lead_deletions (
  id uuid primary key default gen_random_uuid(),
  lead_id uuid references leads(id) on delete set null,
  lead_code text not null,
  candidate_name text not null,
  phone text not null,
  requested_by uuid not null references profiles(id),
  reason text not null,
  status text not null default 'pending' check (status in ('pending','approved','rejected')),
  decided_by uuid references profiles(id),
  decided_at timestamptz,
  decision_note text,
  created_at timestamptz not null default now()
);
create index lead_deletions_status on lead_deletions (status);
alter table lead_deletions enable row level security;
create policy lead_deletions_read on lead_deletions for select to authenticated using (
  my_role() = 'super_admin' or (my_role() = 'admin' and requested_by = auth.uid())
);
grant select on lead_deletions to authenticated;

-- Shared by the direct delete and the approved request. Removes the lead with its assignments, feedback and requests.
create function remove_lead(p_lead uuid, p_why text) returns void
language plpgsql security definer set search_path = public as $$
declare old leads%rowtype; code text;
begin
  select * into old from leads where id = p_lead for update;
  if not found then raise exception 'Lead not found.'; end if;
  code := 'LD-' || lpad(old.lead_no::text, 5, '0');
  delete from leads where id = p_lead;
  perform log_it('Lead deleted', format('%s: %s%s', code, old.candidate_name, case when p_why <> '' then ' (' || p_why || ')' else '' end));
end $$;
revoke execute on function remove_lead(uuid, text) from public, authenticated;

create function delete_lead(p_lead uuid, p_reason text default null) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform require_role('super_admin');
  perform remove_lead(p_lead, trim(coalesce(p_reason, '')));
end $$;

create function request_lead_deletion(p_lead uuid, p_reason text) returns void
language plpgsql security definer set search_path = public as $$
declare old leads%rowtype; v_reason text := trim(coalesce(p_reason, ''));
begin
  perform require_role('admin');
  select * into old from leads where id = p_lead;
  if not found then raise exception 'Lead not found.'; end if;
  if v_reason = '' or length(v_reason) > 500 then raise exception 'Say why the lead should be deleted (up to 500 characters).'; end if;
  if exists (select 1 from lead_deletions where lead_id = p_lead and status = 'pending') then
    raise exception 'A deletion request for this lead is already waiting for the Super Admin.';
  end if;
  insert into lead_deletions (lead_id, lead_code, candidate_name, phone, requested_by, reason)
    values (p_lead, 'LD-' || lpad(old.lead_no::text, 5, '0'), old.candidate_name, old.phone, auth.uid(), v_reason);
  perform log_it('Lead deletion requested', format('LD-%s: %s', lpad(old.lead_no::text, 5, '0'), old.candidate_name), p_lead);
end $$;

-- Approving deletes the lead; rejecting keeps it.
create function decide_deletion(p_id uuid, p_approve boolean, p_note text default null) returns void
language plpgsql security definer set search_path = public as $$
declare r lead_deletions%rowtype; v_note text := nullif(trim(coalesce(p_note, '')), '');
begin
  perform require_role('super_admin');
  select * into r from lead_deletions where id = p_id for update;
  if not found then raise exception 'Request not found.'; end if;
  if r.status <> 'pending' then raise exception 'This request has already been decided.'; end if;
  update lead_deletions set status = case when p_approve then 'approved' else 'rejected' end,
    decided_by = auth.uid(), decided_at = now(), decision_note = v_note where id = p_id;
  if p_approve then
    if r.lead_id is not null then perform remove_lead(r.lead_id, 'approved request: ' || r.reason); end if;
  else
    perform log_it('Lead deletion rejected', format('%s: %s', r.lead_code, r.candidate_name), r.lead_id, r.requested_by);
  end if;
end $$;

revoke execute on function delete_lead(uuid,text), request_lead_deletion(uuid,text), decide_deletion(uuid,boolean,text) from public;
grant execute on function delete_lead(uuid,text), request_lead_deletion(uuid,text), decide_deletion(uuid,boolean,text) to authenticated;
