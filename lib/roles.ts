import { isContacted, type Lead } from "./types";

export type RoleRow = {
  role: string; shift: string; total: number; assigned: number; unassigned: number; not_marked: number;
  worked: number; interested: number; follow_up: number; converted: number; closed: number; rate: number;
};

// One row per role on the leads (leads without a role are grouped as "No role"), biggest first.
export function roleStats(leads: Lead[]): RoleRow[] {
  const names = [...new Set(leads.map((l) => l.job_role ?? ""))];
  return names.map((name) => {
    const here = leads.filter((l) => (l.job_role ?? "") === name);
    const n = (stage: Lead["stage"]) => here.filter((l) => l.status !== "New" && l.stage === stage).length;
    const converted = n("converted");
    return {
      role: name || "No role", shift: [...new Set(here.map((l) => l.shift).filter(Boolean))].join(", ") || "—",
      total: here.length, assigned: here.filter((l) => l.recruiter_id).length, unassigned: here.filter((l) => !l.recruiter_id).length,
      not_marked: here.filter((l) => l.status === "New").length, worked: here.filter((l) => isContacted(l.status)).length,
      interested: n("interested"), follow_up: n("follow_up"), converted, closed: n("closed"),
      rate: here.length ? Math.round((converted / here.length) * 100) : 0,
    };
  }).sort((a, b) => b.total - a.total || a.role.localeCompare(b.role));
}
