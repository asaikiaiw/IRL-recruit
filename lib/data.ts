import "server-only";
import type { Tx } from "./db";
import type { Activity, Assignment, Lead, LeadAddition, LeadDeletion, LeadRequest, Log, Options, User } from "./types";

const code = "'LD-' || lpad(l.lead_no::text, 5, '0')";

export async function getLeads(tx: Tx, id?: string) {
  const { rows } = await tx.query<Lead>(`
    select l.id, ${code} as code, l.candidate_name, l.email, l.phone, l.location, l.city, l.state, l.custom_fields,
      l.status, coalesce(o.stage, 'open') as stage, l.source, l.job_role, coalesce(rs.shift, l.shift) as shift, (rs.shift is not null) as shift_fixed, l.reason, l.follow_up_date::text, l.created_at, l.updated_at, coalesce(u.name, 'Deleted user') as uploaded_by_name,
      a.recruiter_id, r.name as recruiter_name, a.assigned_at
    from leads l
    left join field_options o on o.field = 'calling_status' and o.value = l.status
    left join role_shifts rs on lower(rs.role) = lower(l.job_role)
    left join lead_assignments a on a.lead_id = l.id and a.assignment_status = 'active'
    left join directory() r on r.id = a.recruiter_id
    left join directory() u on u.id = l.uploaded_by
    ${id ? "where l.id = $1" : ""}
    order by l.lead_no`, id ? [id] : []);
  return rows;
}

export async function getOptions(tx: Tx): Promise<Options> {
  const { rows } = await tx.query<{ field: string; value: string; stage: string | null }>(
    "select field, value, stage from field_options order by field, position, value");
  const of = (field: string) => rows.filter((r) => r.field === field);
  const shifts = (await tx.query<{ role: string; shift: string }>("select role, shift from role_shifts")).rows;
  return {
    reason: of("reason").map((r) => r.value), shift: of("shift").map((r) => r.value), role_shifts: Object.fromEntries(shifts.map((s) => [s.role, s.shift])),
    calling_status: of("calling_status").map((r) => ({ value: r.value, stage: r.stage as Options["calling_status"][number]["stage"] })),
    source: of("source").map((r) => r.value), role: of("role").map((r) => r.value), location: of("location").map((r) => r.value),
  };
}

export async function getUsers(tx: Tx) {
  const { rows } = await tx.query<User>(`
    select p.id, p.name, p.email, p.phone, p.avatar, p.role, array_remove(array[p.role, p.extra_role], null)::text[] as roles, p.status, p.created_at, p.last_login
    from profiles p order by p.role, p.name`);
  return rows;
}

export async function getActivities(tx: Tx, leadId?: string) {
  const { rows } = await tx.query<Activity>(`
    select x.id, x.lead_id, ${code} as code, l.candidate_name, x.recruiter_id, coalesce(r.name, 'Deleted user') as recruiter_name, x.status,
      x.reason, x.call_outcome, x.feedback, x.follow_up_date::text, x.created_at
    from lead_activities x join leads l on l.id = x.lead_id left join directory() r on r.id = x.recruiter_id
    ${leadId ? "where x.lead_id = $1" : ""}
    order by x.created_at desc limit 1000`, leadId ? [leadId] : []);
  return rows;
}

export async function getLogs(tx: Tx, limit = 1000) {
  // log_actors() returns names only for the entries this caller is allowed to read.
  const { rows } = await tx.query<Log>(`
    select g.id, coalesce(a.name, 'Deleted user') as user_name, coalesce(g.actor_role, a.role) as user_role, g.action, g.description, g.lead_id, g.created_at
    from activity_logs g left join log_actors() a on a.id = g.user_id
    order by g.created_at desc limit $1`, [limit]);
  return rows;
}

export async function getAssignments(tx: Tx, leadId?: string) {
  const { rows } = await tx.query<Assignment>(`
    select a.id, a.lead_id, ${code} as code, l.candidate_name, l.location, coalesce(r.name, 'Deleted user') as recruiter_name,
      coalesce(b.name, 'Deleted user') as assigned_by_name, a.assigned_at, a.ended_at, a.assignment_status
    from lead_assignments a join leads l on l.id = a.lead_id
    left join directory() r on r.id = a.recruiter_id left join directory() b on b.id = a.assigned_by
    ${leadId ? "where a.lead_id = $1" : ""}
    order by a.assigned_at desc, l.lead_no limit 2000`, leadId ? [leadId] : []);
  return rows;
}

export async function getRequests(tx: Tx, leadId?: string) {
  const { rows } = await tx.query<LeadRequest>(`
    select q.id, q.lead_id, ${code} as code, l.candidate_name, q.kind, q.current_value, q.requested_value, q.final_value, q.reason, q.status,
      q.requested_by, rb.name as requested_by_name, db.name as decided_by_name, q.decided_at, q.decision_note, q.created_at
    from lead_requests q join leads l on l.id = q.lead_id
    left join directory() rb on rb.id = q.requested_by
    left join directory() db on db.id = q.decided_by
    ${leadId ? "where q.lead_id = $1" : ""}
    order by (q.status = 'pending') desc, q.created_at desc`, leadId ? [leadId] : []);
  return rows;
}

export async function getAdditions(tx: Tx) {
  const { rows } = await tx.query<LeadAddition>(`
    select a.id, a.requested_by, rb.name as requested_by_name, a.candidate_name, a.phone, a.email, a.location, a.city, a.state, a.source,
      a.job_role, a.note, a.status, db.name as decided_by_name, a.decision_note, a.lead_id, a.created_at
    from lead_additions a left join directory() rb on rb.id = a.requested_by left join directory() db on db.id = a.decided_by
    order by (a.status = 'pending') desc, (a.status = 'approved') desc, a.created_at desc`);
  return rows;
}

export async function getDeletions(tx: Tx, leadId?: string) {
  const { rows } = await tx.query<LeadDeletion>(`
    select x.id, x.lead_id, x.lead_code, x.candidate_name, x.phone, rb.name as requested_by_name, x.reason, x.status,
      db.name as decided_by_name, x.decision_note, x.decided_at, x.created_at
    from lead_deletions x left join directory() rb on rb.id = x.requested_by left join directory() db on db.id = x.decided_by
    ${leadId ? "where x.lead_id = $1" : ""}
    order by (x.status = 'pending') desc, x.created_at desc`, leadId ? [leadId] : []);
  return rows;
}
