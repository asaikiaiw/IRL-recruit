-- Control Central no longer asks what a calling status "means". A new status gets its meaning guessed from its wording
-- (the same guess used for statuses that arrive with an uploaded sheet). Callers may still pass one explicitly.
create or replace function add_status(p_value text, p_stage text default null) returns void language plpgsql security definer set search_path = public as $$
declare v text := trim(p_value);
begin
  perform require_role('super_admin','admin');
  if v = '' or length(v) > 60 then raise exception 'Enter a status of up to 60 characters.'; end if;
  if lower(v) = 'new' or exists (select 1 from field_options where field = 'calling_status' and lower(value) = lower(v)) then
    raise exception 'That status already exists.';
  end if;
  insert into field_options (field, value, position, stage)
    values ('calling_status', v, (select coalesce(max(position), 0) + 1 from field_options where field = 'calling_status'), coalesce(p_stage, guess_stage(v)));
  perform log_it('Calling status added', v);
end $$;
