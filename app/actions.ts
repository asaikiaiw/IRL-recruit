"use server";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { randomUUID } from "node:crypto";
import { activeRole, getDb, ROLE_COOKIE, runAs } from "@/lib/db";
import { COOKIE, createSession, hashToken, isHttps, requireUser } from "@/lib/auth";
import { becomeUser, insertAuthUser } from "@/lib/setup.mjs";
import { hashPassword, verifyPassword, randomPassword, MAX_ATTEMPTS, LOCK_MINUTES } from "@/lib/password.mjs";
import type { Result, Role, SessionUser } from "@/lib/types";

// Server actions are public endpoints: each one identifies the caller from the session,
// and the database functions decide whether that caller is allowed.
function message(e: unknown) {
  const m = e instanceof Error ? e.message : String(e);
  const code = (e as { code?: string }).code;
  if (code === "23505") return /email/.test(m) ? "That email address is already in use." : "That record already exists.";
  if (code === "P0001") return m; // raised on purpose by our database functions
  console.error(e);
  return "Something went wrong. Please try again.";
}

async function act<T>(fn: (user: SessionUser) => Promise<T>): Promise<Result<T>> {
  const user = await requireUser();
  try {
    const data = await fn(user);
    revalidatePath("/", "layout");
    return { ok: true, data };
  } catch (e) {
    return { ok: false, error: message(e) };
  }
}

const call = <T = unknown>(userId: string, sql: string, params: unknown[]) =>
  runAs(userId, async (tx) => (await tx.query<{ r: T }>(sql, params)).rows[0]?.r);

export async function login(email: string, password: string): Promise<Result> {
  const db = await getDb();
  const { rows } = await db.query<{
    id: string; status: string; password_hash: string; failed_attempts: number; locked_until: string | null;
  }>(
    `select p.id, p.status, u.password_hash, u.failed_attempts, u.locked_until
     from profiles p join auth.users u on u.id = p.id where p.email = $1`, [email.trim().toLowerCase()]);
  const u = rows[0];
  const wrong = { ok: false, error: "Incorrect email or password." } as const;
  if (!u) return wrong;
  if (u.status !== "active") return { ok: false, error: "This account is deactivated. Contact your administrator." };
  if (u.locked_until && new Date(u.locked_until) > new Date()) {
    const mins = Math.ceil((new Date(u.locked_until).getTime() - Date.now()) / 60000);
    return { ok: false, error: `Too many attempts. Try again in ${mins} minute${mins === 1 ? "" : "s"}.` };
  }
  if (!verifyPassword(password, u.password_hash)) {
    const attempts = u.failed_attempts + 1;
    const locked = attempts >= MAX_ATTEMPTS;
    await db.query("update auth.users set failed_attempts = $2, locked_until = $3 where id = $1", [
      u.id, locked ? 0 : attempts, locked ? new Date(Date.now() + LOCK_MINUTES * 60000) : null,
    ]);
    return locked ? { ok: false, error: `Too many attempts. Try again in ${LOCK_MINUTES} minutes.` } : wrong;
  }
  await db.query("update auth.users set failed_attempts = 0, locked_until = null where id = $1", [u.id]);
  await db.query("update profiles set last_login = now() where id = $1", [u.id]);
  (await cookies()).delete(ROLE_COOKIE); // start in the main role
  await createSession(u.id);
  return { ok: true };
}

export async function changePassword(current: string, next: string): Promise<Result> {
  const me = await requireUser();
  if (next.length < 8) return { ok: false, error: "New password must be at least 8 characters." };
  const db = await getDb();
  const { rows } = await db.query<{ password_hash: string }>("select password_hash from auth.users where id = $1", [me.id]);
  if (!rows[0] || !verifyPassword(current, rows[0].password_hash)) return { ok: false, error: "Current password is incorrect." };
  await db.query("update auth.users set password_hash = $2 where id = $1", [me.id, hashPassword(next)]);
  return { ok: true };
}

// Admin/Super Admin only: issues a fresh temporary password for someone who is locked out or forgot theirs.
// Shown once in the UI; there is no email sending in this local prototype, so it has to be handed over directly.
export async function resetUserPassword(userId: string): Promise<Result<string>> {
  return act(async (me) => {
    const fail = (m: string) => { throw Object.assign(new Error(m), { code: "P0001" }); };
    if (me.role !== "admin" && me.role !== "super_admin") fail("Not allowed.");
    const db = await getDb();
    const { rows } = await db.query<{ role: Role; extra_role: Role | null }>(
      "select role, extra_role from profiles where id = $1", [userId]);
    const target = rows[0];
    if (!target) fail("Account not found.");
    const isAdminish = [target.role, target.extra_role].includes("admin") || [target.role, target.extra_role].includes("super_admin");
    if (me.role !== "super_admin" && isAdminish) fail("You cannot reset this account's password.");
    const temp = randomPassword();
    await db.query("update auth.users set password_hash = $2, failed_attempts = 0, locked_until = null where id = $1",
      [userId, hashPassword(temp)]);
    return temp;
  });
}

export async function switchRole(role: Role) {
  const user = await requireUser();
  if (user.roles.includes(role)) (await cookies()).set(ROLE_COOKIE, role, { httpOnly: true, sameSite: "lax", secure: await isHttps(), path: "/" });
  revalidatePath("/", "layout");
  redirect("/dashboard");
}

export async function logout() {
  const jar = await cookies();
  const token = jar.get(COOKIE)?.value;
  if (token) await (await getDb()).query("delete from auth.sessions where token_hash = $1", [hashToken(token)]);
  jar.delete(COOKIE);
  redirect("/login");
}

export type UserInput = { id?: string; name: string; email: string; phone: string; role: Role; extra_role: Role | "" };

// Returns the new account's one-time temporary password (null when editing an existing account).
export async function saveUser(u: UserInput): Promise<Result<string | null>> {
  return act(async (me) => {
    const fail = (m: string) => { throw Object.assign(new Error(m), { code: "P0001" }); };
    if (!u.name.trim()) fail("Name is required.");
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(u.email.trim())) fail("Enter a valid email address.");
    const args = [u.name, u.email, u.phone, u.role, u.extra_role || null];
    if (u.id) {
      await call(me.id, "select update_user($1,$2,$3,$4,$5,$6)", [u.id, ...args]);
      return null;
    }
    return createAccount(me, await activeRole(), args);
  });
}

// Creates the account with a random temporary password and returns it, so the admin can hand it over.
async function createAccount(me: SessionUser, chosen: string | undefined, args: (string | null)[]) {
  const id = randomUUID();
  const temp = randomPassword();
  await (await getDb()).transaction(async (tx) => {
    await insertAuthUser(tx, id, args[1]!, temp);
    await becomeUser(tx, me.id, chosen); // if create_user refuses, the auth row is rolled back too
    await tx.query("select create_user($1,$2,$3,$4,$5,$6)", [id, ...args]);
  });
  return temp;
}

export type BulkResult = { name: string; email: string; error: string | null; tempPassword: string | null };

// Each person is added separately, so one bad row does not stop the rest.
export async function bulkAddUsers(people: { name: string; email: string }[], role: Role) {
  return act(async (me) => {
    if (people.length > 200) throw Object.assign(new Error("Add at most 200 people at a time."), { code: "P0001" });
    const chosen = await activeRole();
    const results: BulkResult[] = [];
    for (const { name, email } of people) {
      let error: string | null = null;
      let tempPassword: string | null = null;
      try {
        if (!name.trim() || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email.trim())) error = "Name or email is invalid.";
        else tempPassword = await createAccount(me, chosen, [name, email, "", role, null]);
      } catch (e) {
        error = message(e);
      }
      results.push({ name, email, error, tempPassword });
    }
    return results;
  });
}

export async function deleteUser(id: string) {
  return act(async (me) => { await call(me.id, "select delete_user($1)", [id]); });
}

export async function setUserStatus(id: string, status: "active" | "inactive") {
  return act(async (me) => {
    await call(me.id, "select set_user_status($1,$2)", [id, status]);
    if (status === "inactive") await (await getDb()).query("delete from auth.sessions where user_id = $1", [id]);
  });
}

export async function updateProfile(name: string, phone: string) {
  return act(async (me) => { await call(me.id, "select update_my_profile($1,$2)", [name, phone]); });
}

export async function setMyAvatar(avatar: string | null) {
  return act(async (me) => { await call(me.id, "select set_my_avatar($1)", [avatar]); });
}

export async function addStatus(value: string) {
  return act(async (me) => { await call(me.id, "select add_status($1)", [value]); });
}

export async function removeStatus(value: string, moveTo = "") {
  return act(async (me) => { await call(me.id, "select remove_status($1,$2)", [value, moveTo]); });
}

export async function addRole(value: string, shift = "") {
  return act(async (me) => { await call(me.id, "select add_role($1,$2)", [value, shift]); });
}
export async function renameRole(oldName: string, newName: string) {
  return act(async (me) => { await call(me.id, "select rename_role($1,$2)", [oldName, newName]); });
}
export async function removeRole(value: string, moveTo = "") {
  return act(async (me) => { await call(me.id, "select remove_role($1,$2)", [value, moveTo]); });
}
export async function setRoleShift(role: string, shift: string) {
  return act(async (me) => { await call(me.id, "select set_role_shift($1,$2)", [role, shift]); });
}
export async function addReason(value: string) {
  return act(async (me) => { await call(me.id, "select add_reason($1)", [value]); });
}
export async function removeReason(value: string) {
  return act(async (me) => { await call(me.id, "select remove_reason($1)", [value]); });
}
export async function addShift(value: string) {
  return act(async (me) => { await call(me.id, "select add_shift($1)", [value]); });
}
export async function removeShift(value: string) {
  return act(async (me) => { await call(me.id, "select remove_shift($1)", [value]); });
}

export async function saveSettings(org: string, adminsCanUpload: boolean) {
  return act(async (me) => { await call(me.id, "select save_settings($1,$2)", [org, adminsCanUpload]); });
}

export type ImportRow = Record<string, unknown>;
export type RowCheck = { i: number; result: "valid" | "duplicate" | "invalid"; errors: string[] };

export async function checkImport(rows: ImportRow[]) {
  return act((me) => call<RowCheck[]>(me.id, "select check_import($1::jsonb) as r", [JSON.stringify(rows)]));
}

export type Dropdowns = Partial<Record<"calling_status" | "source" | "role" | "location", string[]>>;

export async function importLeads(file: string, rows: ImportRow[], dropdowns: Dropdowns) {
  return act((me) => call<{ imported: number; duplicates: number; invalid: number }>(
    me.id, "select import_leads($1, $2::jsonb, $3::jsonb) as r", [file, JSON.stringify(rows), JSON.stringify(dropdowns)]));
}

export async function assignLeads(plan: { lead_id: string; recruiter_id: string }[]) {
  return act((me) => call<number>(me.id, "select assign_leads($1::jsonb) as r", [JSON.stringify(plan)]));
}

export async function reassignLeads(leadIds: string[], recruiterId: string) {
  return act((me) => call<number>(me.id, "select reassign_leads($1::uuid[], $2) as r", [leadIds, recruiterId]));
}

// Several recipients in one transaction, so a split either happens completely or not at all.
export async function reassignSplit(groups: { recruiter_id: string; lead_ids: string[] }[], unmarkedOnly = false) {
  return act((me) => runAs(me.id, async (tx) => {
    // A recruiter may have marked a status since the preview was opened.
    if (unmarkedOnly) {
      const { rows } = await tx.query("select 1 from leads where id = any($1::uuid[]) and status <> 'New'", [groups.flatMap((g) => g.lead_ids)]);
      if (rows.length) throw Object.assign(new Error(`${rows.length} of these leads now have a calling status. Preview again.`), { code: "P0001" });
    }
    for (const g of groups) await tx.query("select reassign_leads($1::uuid[], $2)", [g.lead_ids, g.recruiter_id]);
  }));
}

export type LeadUpdate = {
  status: string; feedback: string; outcome: string; followUp: string;
  reason: string; source: string; jobRole: string; location: string;
};

export async function updateLeadStatus(leadId: string, u: LeadUpdate) {
  return act(async (me) => {
    await call(me.id, "select update_lead_status($1,$2,$3,$4,$5,$6,$7,$8,$9)",
      [leadId, u.status, u.feedback, u.outcome || null, u.followUp || null, u.reason, u.source, u.jobRole, u.location]);
  });
}

// Admin/Super Admin editing a lead's own details (candidate_name/email/phone/city/state/location/source/role),
// as opposed to updateLeadStatus which is the recruiter's calling-workflow update.
export type LeadDetails = {
  candidateName: string; email: string; phone: string; city: string; state: string;
  location: string; source: string; jobRole: string;
};

export async function updateLeadDetails(leadId: string, d: LeadDetails) {
  return act(async (me) => {
    await call(me.id, "select update_lead_details($1,$2,$3,$4,$5,$6,$7,$8,$9)",
      [leadId, d.candidateName, d.email, d.phone, d.city, d.state, d.location, d.source, d.jobRole]);
  });
}

export async function setLeadShift(leadId: string, shift: string) {
  return act(async (me) => { await call(me.id, "select set_lead_shift($1,$2)", [leadId, shift]); });
}

export async function saveStatusStages(stages: Record<string, string>) {
  return act(async (me) => { await call(me.id, "select save_status_stages($1::jsonb)", [JSON.stringify(stages)]); });
}
// Recruiter role / email requests, decided by an Admin or Super Admin.
export async function requestRoleChange(leadId: string, role: string, reason: string) {
  return act(async (me) => { await call(me.id, "select request_role_change($1,$2,$3)", [leadId, role, reason]); });
}
export async function requestEmailChange(leadId: string, reason: string) {
  return act(async (me) => { await call(me.id, "select request_email_change($1,$2)", [leadId, reason]); });
}
export async function decideRequest(requestId: string, approve: boolean, note: string, role: string) {
  return act(async (me) => { await call(me.id, "select decide_request($1,$2,$3,$4)", [requestId, approve, note || null, role || null]); });
}
export async function setLeadEmail(leadId: string, email: string) {
  return act(async (me) => { await call(me.id, "select set_lead_email($1,$2)", [leadId, email]); });
}

export async function addSource(value: string) {
  return act(async (me) => { await call(me.id, "select add_source($1)", [value]); });
}
export async function removeSource(value: string) {
  return act(async (me) => { await call(me.id, "select remove_source($1)", [value]); });
}

// A recruiter asks to add a brand-new candidate; an admin approves; then the recruiter adds it to their own leads.
export type NewCandidate = { name: string; phone: string; email: string; location: string; city: string; state: string; source: string; role: string; note: string };
export async function requestNewLead(c: NewCandidate) {
  return act(async (me) => {
    await call(me.id, "select request_new_lead($1,$2,$3,$4,$5,$6,$7,$8,$9)", [c.name, c.phone, c.email, c.location, c.city, c.state, c.source, c.role, c.note]);
  });
}
export async function decideAddition(id: string, approve: boolean, note: string) {
  return act(async (me) => { await call(me.id, "select decide_addition($1,$2,$3)", [id, approve, note || null]); });
}
export async function addApprovedLead(id: string) {
  return act(async (me) => { await call(me.id, "select add_approved_lead($1)", [id]); });
}

// Only the Super Admin deletes a lead. An Admin asks, and the lead goes when the Super Admin approves.
export async function deleteLead(leadId: string, reason: string) {
  return act(async (me) => { await call(me.id, "select delete_lead($1,$2)", [leadId, reason || null]); });
}
export async function requestLeadDeletion(leadId: string, reason: string) {
  return act(async (me) => { await call(me.id, "select request_lead_deletion($1,$2)", [leadId, reason]); });
}
export async function deleteLeads(ids: string[], reason: string) {
  return act(async (me) => ({ n: Number(await call<number>(me.id, "select delete_leads($1::uuid[],$2) r", [ids, reason || null])) }));
}
export async function requestLeadsDeletion(ids: string[], reason: string) {
  return act(async (me) => ({ n: Number(await call<number>(me.id, "select request_leads_deletion($1::uuid[],$2) r", [ids, reason])) }));
}
export async function decideDeletions(ids: string[], approve: boolean, note: string) {
  return act(async (me) => { await call(me.id, "select decide_deletions($1::uuid[],$2,$3)", [ids, approve, note || null]); });
}
export async function decideDeletion(id: string, approve: boolean, note: string) {
  return act(async (me) => { await call(me.id, "select decide_deletion($1,$2,$3)", [id, approve, note || null]); });
}
