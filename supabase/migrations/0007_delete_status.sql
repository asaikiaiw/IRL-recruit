-- A calling status that leads are using can be deleted too: they move to another status, or back to blank.

drop function remove_status(text);
create function remove_status(p_value text, p_move_to text default null) returns void language plpgsql security definer set search_path = public as $$
declare target text := nullif(p_move_to, ''); n int;
begin
  perform require_role('super_admin','admin');
  if not exists (select 1 from field_options where field = 'calling_status' and value = p_value) then
    raise exception 'Status not found.';
  end if;
  if target is not null and (target = p_value or not exists (select 1 from field_options where field = 'calling_status' and value = target)) then
    raise exception 'Choose another status from the list.';
  end if;
  -- 'New' is how a blank calling status is stored.
  update leads set status = coalesce(target, 'New'),
    follow_up_date = case when target is null then null else follow_up_date end,
    reason = case when target is null then null else reason end,
    updated_at = now() where status = p_value;
  get diagnostics n = row_count;
  delete from field_options where field = 'calling_status' and value = p_value;
  perform log_it('Calling status removed', case when n = 0 then p_value
    else format('%s: %s lead(s) moved to %s', p_value, n, coalesce(target, 'blank')) end);
end $$;

revoke execute on function remove_status(text,text) from public;
grant execute on function remove_status(text,text) to authenticated;
