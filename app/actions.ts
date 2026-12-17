"use server";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { randomUUID } from "node:crypto";
import { activeRole, getDb, ROLE_COOKIE, runAs } from "@/lib/db";
import { COOKIE, createSession, hashToken, requireUser } from "@/lib/auth";
import { becomeUser, insertAuthUser } from "@/lib/setup.mjs";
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

// Prototype sign-in: knowing an account's email is enough. Do not expose this app to a network.
export async function login(email: string): Promise<Result> {
  const db = await getDb();
  const { rows } = await db.query<{ id: string; status: string }>(
    "select id, status from profiles where email = $1", [email.trim().toLowerCase()]);
  const u = rows[0];
  if (!u) return { ok: false, error: "No account uses that email." };
  if (u.status !== "active") return { ok: false, error: "This account is deactivated. Contact your administrator." };
  await db.query("update profiles set last_login = now() where id = $1", [u.id]);
  (await cookies()).delete(ROLE_COOKIE); // start in the main role
  await createSession(u.id);
  return { ok: true };
}

export async function switchRole(role: Role) {
  const user = await requireUser();
  if (user.roles.includes(role)) (await cookies()).set(ROLE_COOKIE, role, { httpOnly: true, sameSite: "lax", path: "/" });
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

export async function saveUser(u: UserInput) {
  return act(async (me) => {
    const fail = (m: string) => { throw Object.assign(new Error(m), { code: "P0001" }); };
    if (!u.name.trim()) fail("Name is required.");
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(u.email.trim())) fail("Enter a valid email address.");
    const args = [u.name, u.email, u.phone, u.role, u.extra_role || null];
    if (u.id) {
      await call(me.id, "select update_user($1,$2,$3,$4,$5,$6)", [u.id, ...args]);
      return;
    }
    await createAccount(me, await activeRole(), args);
  });
}

async function createAccount(me: SessionUser, chosen: string | undefined, args: (string | null)[]) {
  const id = randomUUID();
  await (await getDb()).transaction(async (tx) => {
    await insertAuthUser(tx, id, args[1]!);
    await becomeUser(tx, me.id, chosen); // if create_user refuses, the auth row is rolled back too
    await tx.query("select create_user($1,$2,$3,$4,$5,$6)", [id, ...args]);
  });
}

export type BulkResult = { name: string; email: string; error: string | null };

// Each person is added separately, so one bad row does not stop the rest.
export async function bulkAddUsers(people: { name: string; email: string }[], role: Role) {
  return act(async (me) => {
    if (people.length > 200) throw Object.assign(new Error("Add at most 200 people at a time."), { code: "P0001" });
    const chosen = await activeRole();
    const results: BulkResult[] = [];
    for (const { name, email } of people) {
      let error: string | null = null;
      try {
        if (!name.trim() || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email.trim())) error = "Name or email is invalid.";
        else await createAccount(me, chosen, [name, email, "", role, null]);
      } catch (e) {
        error = message(e);
      }
      results.push({ name, email, error });
    }
    return results;
  });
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

export async function addStatus(value: string, stage: string) {
  return act(async (me) => { await call(me.id, "select add_status($1,$2)", [value, stage]); });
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

export async function setLeadShift(leadId: string, shift: string) {
  return act(async (me) => { await call(me.id, "select set_lead_shift($1,$2)", [leadId, shift]); });
}

export async function saveStatusStages(stages: Record<string, string>) {
  return act(async (me) => { await call(me.id, "select save_status_stages($1::jsonb)", [JSON.stringify(stages)]); });
}
