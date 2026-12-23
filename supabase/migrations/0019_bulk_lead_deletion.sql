-- Delete, or ask to delete, many leads in one go. The Super Admin deletes straight away; an Admin sends one request per lead
-- (skipping any that already has one waiting), and the Super Admin can decide the waiting requests together.
create function delete_leads(p_leads uuid[], p_reason text default null) returns int
language plpgsql security definer set search_path = public as $$
declare v_id uuid; n int := 0;
begin
  perform require_role('super_admin');
  if coalesce(array_length(p_leads, 1), 0) = 0 then raise exception 'Choose at least one lead.'; end if;
  for v_id in select distinct unnest(p_leads) loop
    if exists (select 1 from leads where leads.id = v_id) then
      perform remove_lead(v_id, trim(coalesce(p_reason, '')));
      n := n + 1;
    end if;
  end loop;
  return n;
end $$;

create function request_leads_deletion(p_leads uuid[], p_reason text) returns int
language plpgsql security definer set search_path = public as $$
declare v_id uuid; n int := 0;
begin
  perform require_role('admin');
  if coalesce(array_length(p_leads, 1), 0) = 0 then raise exception 'Choose at least one lead.'; end if;
  for v_id in select distinct unnest(p_leads) loop
    if exists (select 1 from leads where leads.id = v_id)
       and not exists (select 1 from lead_deletions d where d.lead_id = v_id and d.status = 'pending') then
      perform request_lead_deletion(v_id, p_reason);
      n := n + 1;
    end if;
  end loop;
  if n = 0 then raise exception 'Those leads already have a deletion request waiting.'; end if;
  return n;
end $$;

create function decide_deletions(p_ids uuid[], p_approve boolean, p_note text default null) returns int
language plpgsql security definer set search_path = public as $$
declare v_id uuid; n int := 0;
begin
  perform require_role('super_admin');
  for v_id in select d.id from lead_deletions d where d.id = any(p_ids) and d.status = 'pending' loop
    perform decide_deletion(v_id, p_approve, p_note);
    n := n + 1;
  end loop;
  return n;
end $$;

revoke execute on function delete_leads(uuid[],text), request_leads_deletion(uuid[],text), decide_deletions(uuid[],boolean,text) from public;
grant execute on function delete_leads(uuid[],text), request_leads_deletion(uuid[],text), decide_deletions(uuid[],boolean,text) to authenticated;
