export type Role = "super_admin" | "admin" | "recruiter" | "interviewer";

export const ROLE_LABEL: Record<Role, string> = {
  super_admin: "Super Admin", admin: "Admin", recruiter: "Recruiter", interviewer: "Interviewer",
};
export const rolesLabel = (roles: Role[]) => roles.map((r) => ROLE_LABEL[r]).join(" + ");

// The recruiters this viewer can assign to and report on.
export const recruitersIn = (users: User[]) => users.filter((u) => u.roles.includes("recruiter"));

// What a calling status means. The status names themselves come from the uploaded sheet.
export const STAGES = { open: "In progress", interested: "Interested", follow_up: "Needs follow-up", converted: "Converted", closed: "Not interested / closed" };
export type Stage = keyof typeof STAGES;
export const isOpen = (stage: Stage) => stage !== "closed" && stage !== "converted";
export const isContacted = (status: string) => status !== "New" && status !== "Not Contacted";

export type Options = { calling_status: { value: string; stage: Stage }[]; source: string[]; role: string[]; location: string[];
  reason: string[]; shift: string[]; role_shifts: Record<string, string> };
// Every status to chart or tabulate: New, the sheet's list, then any older value still on a lead.
export const statusList = (options: Options, leads: { status: string }[]) =>
  [...new Set(["New", ...options.calling_status.map((o) => o.value), ...leads.map((l) => l.status)])];

export const OUTCOMES = ["Connected", "Not answered", "Busy", "Switched off", "Call back later", "Wrong number"];

// role: the workspace in use for a session; the main role for a listed user. roles: everything they hold.
export type SessionUser = { id: string; name: string; email: string; phone: string | null; role: Role; roles: Role[]; avatar: string | null };

export type User = SessionUser & {
  status: "active" | "inactive";
  created_at: Date; last_login: Date | null;
};
export type Lead = {
  id: string; code: string; candidate_name: string; email: string | null; phone: string; location: string;
  city: string | null; state: string | null; custom_fields: Record<string, string>; status: string; stage: Stage;
  source: string | null; job_role: string | null; shift: string | null; shift_fixed: boolean; reason: string | null;
  follow_up_date: string | null; created_at: Date; updated_at: Date; uploaded_by_name: string | null;
  recruiter_id: string | null; recruiter_name: string | null; assigned_at: Date | null;
};
export type Activity = {
  id: string; lead_id: string; code: string; candidate_name: string; recruiter_id: string; recruiter_name: string | null;
  status: string; reason: string | null; call_outcome: string | null; feedback: string; follow_up_date: string | null; created_at: Date;
};
export type Log = {
  id: string; user_name: string; user_role: Role; action: string; description: string;
  lead_id: string | null; created_at: Date;
};
export type Assignment = {
  id: string; lead_id: string; code: string; candidate_name: string; location: string; recruiter_name: string;
  assigned_by_name: string; assigned_at: Date; ended_at: Date | null; assignment_status: string;
};
export type Result<T = undefined> = { ok: true; data?: T } | { ok: false; error: string };

export type LeadRequest = {
  id: string; lead_id: string; code: string; candidate_name: string; kind: "role" | "email";
  current_value: string | null; requested_value: string | null; final_value: string | null; reason: string;
  status: "pending" | "approved" | "rejected" | "used"; requested_by: string; requested_by_name: string | null;
  decided_by_name: string | null; decided_at: Date | null; decision_note: string | null; created_at: Date;
};

export type LeadAddition = {
  id: string; requested_by: string; requested_by_name: string | null; candidate_name: string; phone: string; email: string | null;
  location: string; city: string | null; state: string | null; source: string; job_role: string; note: string | null;
  status: "pending" | "approved" | "rejected" | "added"; decided_by_name: string | null; decision_note: string | null;
  lead_id: string | null; created_at: Date;
};

export type LeadDeletion = {
  id: string; lead_id: string | null; lead_code: string; candidate_name: string; phone: string; requested_by_name: string | null;
  reason: string; status: "pending" | "approved" | "rejected"; decided_by_name: string | null; decision_note: string | null;
  decided_at: Date | null; created_at: Date;
};
