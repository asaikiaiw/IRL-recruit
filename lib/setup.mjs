import { readFileSync } from "node:fs";
import { join } from "node:path";
import { randomUUID } from "node:crypto";
import { candidate } from "./demo-data.mjs";
import { hashPassword } from "./password.mjs";

// Run fn as a signed-in user, with Row Level Security applied. activeRole picks one of the user's roles.
export async function becomeUser(tx, userId, activeRole = "") {
  await tx.query("select set_config('request.jwt.claim.sub', $1, true), set_config('rlms.active_role', $2, true)", [userId, activeRole]);
  await tx.exec("set local role authenticated");
}

export function asUser(db, userId, fn, activeRole) {
  return db.transaction(async (tx) => {
    await becomeUser(tx, userId, activeRole);
    return fn(tx);
  });
}

export async function insertAuthUser(tx, id, email, password) {
  await tx.query("insert into auth.users (id, email, password_hash) values ($1, $2, $3)",
    [id, email.trim().toLowerCase(), hashPassword(password)]);
}

export async function setup(db, root = process.cwd()) {
  const sql = (p) => readFileSync(join(/*turbopackIgnore: true*/ root, p), "utf8");
  const has = async (q, query) => (await q.query(`select ${query} as yes`)).rows[0].yes;
  const ready = await has(db, "to_regclass('public.profiles') is not null");
  // One transaction: a failed setup or upgrade leaves nothing half-built.
  await db.transaction(async (tx) => {
    if (!ready) {
      await tx.exec(sql("db/local_auth.sql"));
      await tx.exec(sql("supabase/migrations/0001_schema.sql"));
    }
    await tx.exec(sql("supabase/migrations/0002_rename.sql")); // safe to repeat
    if (!(await has(tx, "exists (select 1 from information_schema.columns where table_name = 'profiles' and column_name = 'extra_role')"))) {
      await tx.exec(sql("supabase/migrations/0003_double_roles.sql"));
    }
    if (!(await has(tx, "to_regclass('public.field_options') is not null"))) {
      await tx.exec(sql("supabase/migrations/0004_sheet_schema.sql"));
    }
    if (!(await has(tx, "exists (select 1 from information_schema.columns where table_name = 'profiles' and column_name = 'avatar')"))) {
      await tx.exec(sql("supabase/migrations/0005_photos_statuses.sql"));
    }
    if (await has(tx, "exists (select 1 from information_schema.columns where table_name = 'profiles' and column_name = 'manager_id')")) {
      await tx.exec(sql("supabase/migrations/0006_shared_recruiters.sql"));
    }
    if (await has(tx, "to_regprocedure('public.remove_status(text,text)') is null")) {
      await tx.exec(sql("supabase/migrations/0007_delete_status.sql"));
    }
    if (!(await has(tx, "to_regclass('public.role_shifts') is not null"))) {
      await tx.exec(sql("supabase/migrations/0008_control_central.sql"));
    }
    if (await has(tx, "to_regprocedure('public.add_reason(text)') is null")) {
      await tx.exec(sql("supabase/migrations/0009_reasons.sql"));
    }
    if (!(await has(tx, "exists (select 1 from information_schema.columns where table_name = 'leads' and column_name = 'shift')"))) {
      await tx.exec(sql("supabase/migrations/0010_lead_shift.sql"));
    }
    if (await has(tx, "to_regprocedure('public.update_lead_details(uuid,text,text,text,text,text,text,text,text)') is null")) {
      await tx.exec(sql("supabase/migrations/0011_edit_lead_details.sql"));
    }
    if (await has(tx, "to_regclass('public.lead_requests') is null")) {
      await tx.exec(sql("supabase/migrations/0012_lead_requests.sql"));
    }
    if (await has(tx, "to_regclass('public.lead_additions') is null")) {
      await tx.exec(sql("supabase/migrations/0013_new_candidates.sql"));
    }
    if (await has(tx, "to_regclass('public.lead_deletions') is null")) {
      await tx.exec(sql("supabase/migrations/0014_lead_deletion.sql"));
    }
    if (await has(tx, "pg_get_function_arguments('public.add_status(text,text)'::regprocedure) not like '%DEFAULT%'")) {
      await tx.exec(sql("supabase/migrations/0015_status_auto_stage.sql"));
    }
    if (await has(tx, "to_regprocedure('public.delete_user(uuid)') is null")) {
      await tx.exec(sql("supabase/migrations/0016_delete_user.sql"));
    }
    if (await has(tx, "pg_get_functiondef('public.delete_user(uuid)'::regprocedure) like '%Reassign their%'")) {
      await tx.exec(sql("supabase/migrations/0017_delete_user_unassign.sql"));
    }
    if (await has(tx, "to_regprocedure('public.unassign_leads_of(uuid)') is null")) {
      await tx.exec(sql("supabase/migrations/0018_unassign_on_change.sql"));
    }
    if (await has(tx, "to_regprocedure('public.delete_leads(uuid[],text)') is null")) {
      await tx.exec(sql("supabase/migrations/0019_bulk_lead_deletion.sql"));
    }
    if (!ready) await seed(tx);
  });
}

// Every demo account seeded below shares this password, used only the first time the database is
// created (the seed never re-runs against existing data — see scripts/reset.mjs to start over).
// Override it with the DEMO_PASSWORD env var before that first run if this will ever be reachable
// by anyone other than you, and change it from the app (My Profile) once you're in either way.
export const DEMO_PASSWORD = process.env.DEMO_PASSWORD || "Instawork@123";

async function seed(tx) {
  const as = (id) => tx.query("select set_config('request.jwt.claim.sub', $1, true)", [id]);
  const ids = {};
  const add = async (key, name, email, role, phone) => {
    ids[key] = randomUUID();
    await insertAuthUser(tx, ids[key], email, DEMO_PASSWORD);
    if (role === "super_admin") {
      await tx.query("insert into profiles (id, name, email, phone, role) values ($1,$2,$3,$4,$5)", [ids[key], name, email, phone, role]);
      await as(ids[key]);
    } else {
      await tx.query("select create_user($1,$2,$3,$4,$5)", [ids[key], name, email, phone, role]);
    }
  };
  await add("super", "Sanjay Mehra", "superadmin@example.com", "super_admin", "+91 98000 00001");
  await add("asha", "Asha Kulkarni", "admin@example.com", "admin", "+91 98000 00002");
  await add("vikram", "Vikram Rao", "admin2@example.com", "admin", "+91 98000 00003");
  await add("niveditha", "Niveditha", "niveditha@example.com", "recruiter", "+91 98000 00011");
  await add("tanu", "Tanu", "tanu@example.com", "recruiter", "+91 98000 00012");
  await add("rahul", "Rahul Nair", "rahul@example.com", "recruiter", "+91 98000 00013");
  await add("farah", "Farah Khan", "farah@example.com", "recruiter", "+91 98000 00014");
  await add("joseph", "Joseph Mathew", "joseph@example.com", "recruiter", "+91 98000 00015");
  await add("meena", "Meena Iyer", "interviewer@example.com", "interviewer", "+91 98000 00021");

  // 10 Pune leads are pre-assigned to Rahul; the sample spreadsheet supplies the 30 new Pune leads.
  // Niveditha and Tanu start empty so the walkthrough shows exactly what they receive.
  const groups = [["Pune", 10], ["Mumbai", 24], ["Bangalore", 20], ["Hyderabad", 14], ["Delhi", 16]];
  let n = 0;
  const leads = groups.flatMap(([loc, count]) => Array.from({ length: count }, () => candidate(n++, loc)));
  await tx.query("select import_leads($1, $2::jsonb)", ["seed-leads.xlsx", JSON.stringify(leads)]);

  const assignTo = [["Pune", "rahul", 10, "asha"], ["Mumbai", "rahul", 9, "asha"], ["Mumbai", "farah", 9, "vikram"],
    ["Bangalore", "farah", 8, "vikram"], ["Bangalore", "joseph", 8, "vikram"], ["Delhi", "joseph", 10, "vikram"], ["Hyderabad", "rahul", 6, "asha"]];
  for (const [loc, who, count, by] of assignTo) {
    await as(ids[by]);
    const free = await tx.query(`select id from leads l where location = $1 and not exists
      (select 1 from lead_assignments a where a.lead_id = l.id) order by lead_no limit $2`, [loc, count]);
    await tx.query("select assign_leads($1::jsonb)", [JSON.stringify(free.rows.map((r) => ({ lead_id: r.id, recruiter_id: ids[who] })))]);
  }

  const outcomes = [
    ["Contacted", "Connected", "Spoke briefly, shared the job description."],
    ["Interested", "Connected", "Keen on the role, wants to discuss salary."],
    ["Follow-up Required", "Call back later", "Asked for a call back in the evening."],
    ["Not Interested", "Connected", "Not looking for a change right now."],
    ["No Response", "Not answered", "Called twice, no answer."],
    ["Converted / Successful", "Connected", "Accepted the offer and confirmed joining date."],
    ["Invalid Number", "Wrong number", "Number belongs to someone else."],
  ];
  const day = (offset) => new Date(Date.now() + offset * 864e5).toLocaleDateString("en-CA");
  let k = 0;
  for (const who of ["rahul", "farah", "joseph"]) {
    await as(ids[who]);
    const mine = await tx.query(`select a.lead_id from lead_assignments a join leads l on l.id = a.lead_id
      where a.recruiter_id = $1 order by l.lead_no`, [ids[who]]);
    for (let i = 0; i < mine.rows.length; i++) {
      if (i % 3 === 2) continue; // leave a third untouched
      const [status, outcome, note] = outcomes[k++ % outcomes.length];
      await tx.query("select update_lead_status($1,$2,$3,$4,$5,$6)", [mine.rows[i].lead_id, status, note, outcome,
        status === "Follow-up Required" ? day((k % 6) - 2) : null, ({ "Not Interested": "Not interested", "Invalid Number": "Not reachable" })[status] ?? null]);
    }
  }
  await as("");
}