// Database tests: the demo workflow plus permission checks, on a throwaway in-memory database.
import { PGlite } from "@electric-sql/pglite";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { setup, asUser, insertAuthUser } from "../lib/setup.mjs";
import { candidate } from "../lib/demo-data.mjs";

const db = new PGlite();
await setup(db);
const id = async (email) => (await db.query("select id from profiles where email=$1", [email])).rows[0].id;
const [sup, admin, admin2, niv, tanu, farah, meena] = await Promise.all(
  ["superadmin", "admin", "admin2", "niveditha", "tanu", "farah", "interviewer"].map((e) => id(`${e}@example.com`)));
const q = (user, sql, p) => asUser(db, user, async (tx) => (await tx.query(sql, p)).rows);
const count = async (user, table) => (await q(user, `select count(*)::int n from ${table}`))[0].n;
let passed = 0;
const test = async (name, fn) => { await fn(); passed++; console.log("ok -", name); };
const denied = (user, sql, p, re) => assert.rejects(q(user, sql, p), re);

await test("admin imports 30 Pune leads; duplicates and invalid rows are skipped", async () => {
  const rows = Array.from({ length: 30 }, (_, i) => candidate(500 + i, "Pune"));
  rows.push(candidate(500, "Pune"), candidate(0, "Pune"), { ...candidate(700, "Pune"), phone: "1" });
  const [r] = await q(admin, "select import_leads('p.xlsx', $1::jsonb) r", [JSON.stringify(rows)]);
  assert.deepEqual(r.r, { imported: 30, duplicates: 2, invalid: 1 });
});

const freePune = (await q(admin, `select l.id from leads l where location='Pune' and not exists
  (select 1 from lead_assignments a where a.lead_id=l.id and a.assignment_status='active') order by lead_no`)).map((r) => r.id);
const plan = freePune.map((lead_id, i) => ({ lead_id, recruiter_id: i < 15 ? niv : tanu }));

await test("admin splits 15 + 15; repeating the assignment is refused", async () => {
  assert.equal(freePune.length, 30);
  await q(admin, "select assign_leads($1::jsonb)", [JSON.stringify(plan)]);
  await denied(admin, "select assign_leads($1::jsonb)", [JSON.stringify(plan)], /already assigned/);
});
await test("each recruiter sees only their own 15 leads", async () => {
  assert.equal(await count(niv, "leads"), 15);
  assert.equal(await count(tanu, "leads"), 15);
  assert.equal(await count(niv, "lead_assignments"), 15);
  assert.equal(await count(niv, "profiles"), 1);
  assert.equal(await count(niv, "upload_batches"), 0);
});
await test("recruiter cannot touch another's lead or write tables directly", async () => {
  await denied(niv, "select update_lead_status($1,'Contacted','x')", [freePune[20]], /not assigned to you/);
  await denied(niv, "update leads set status='Contacted'", [], /permission denied/);
  await denied(niv, "insert into lead_assignments (lead_id,recruiter_id,assigned_by) values ($1,$2,$2)", [freePune[20], niv], /permission denied/);
  await denied(niv, "select log_it('a','b')", [], /permission denied/);
  await denied(niv, "select assign_leads('[]'::jsonb)", [], /permission/);
  await denied(niv, "select * from auth.users", [], /permission denied/);
});
await test("status update is saved and visible to admin and super admin", async () => {
  await q(niv, "select update_lead_status($1,'Contacted','Spoke today','Connected','2099-01-01')", [freePune[0]]);
  for (const u of [admin, sup]) {
    const [a] = await q(u, "select * from lead_activities where lead_id=$1", [freePune[0]]);
    assert.equal(a.recruiter_id, niv);
    assert.equal(a.feedback, "Spoke today");
  }
  await denied(niv, "select update_lead_status($1,'Contacted','  ')", [freePune[0]], /Feedback is required/);
});
await test("admin limits: no admin/super accounts, no other team, no settings", async () => {
  for (const role of ["admin", "super_admin"]) {
    await denied(admin, "select create_user($1,'x','x@example.com','',$2)", [randomUUID(), role], /cannot give Admin or Super Admin/);
  }
  for (const target of [sup, admin2]) {
    await denied(admin, "select set_user_status($1,'inactive')", [target], /only manage Recruiters/);
  }
  await denied(admin, "select save_settings('x', true)", [], /permission/);
  assert.equal((await q(admin, "select * from profiles where role in ('admin','super_admin')")).length, 1); // only self
});
await test("every admin works with every recruiter", async () => {
  const visible = (u) => q(u, "select id from profiles where role = 'recruiter'").then((r) => r.length);
  assert.equal(await visible(admin), 5);
  assert.equal(await visible(admin2), 5);
  const [lead] = await q(admin2, `select l.id from leads l where not exists
    (select 1 from lead_assignments a where a.lead_id = l.id and a.assignment_status = 'active') limit 1`);
  await q(admin, "select assign_leads($1::jsonb)", [JSON.stringify([{ lead_id: lead.id, recruiter_id: farah }])]);
  await q(admin2, "select reassign_leads($1::uuid[], $2)", [[lead.id], niv]);
  await q(admin, "select reassign_leads($1::uuid[], $2)", [[lead.id], farah]);
  await q(niv, "select update_lead_status($1,'Contacted','hello')", [freePune[2]]);
  assert.equal((await q(admin2, "select * from lead_activities where lead_id=$1", [freePune[2]])).length, 1);
});
await test("super admin creates an admin; admin creates a recruiter every admin can see", async () => {
  for (const [by, role, email] of [[sup, "admin", "new-admin"], [admin, "recruiter", "new-rec"]]) {
    await db.transaction(async (tx) => {
      const nid = randomUUID();
      await insertAuthUser(tx, nid, `${email}@example.com`);
      await tx.query("select set_config('request.jwt.claim.sub', $1, true)", [by]);
      await tx.exec("set local role authenticated");
      await tx.query("select create_user($1,'New',$2,'',$3)", [nid, `${email}@example.com`, role]);
    });
  }
  assert.equal((await q(admin2, "select * from profiles where email='new-rec@example.com'")).length, 1);
});
await test("reassigning moves visibility and keeps history", async () => {
  await q(admin, "select reassign_leads($1::uuid[], $2)", [[freePune[0]], tanu]);
  assert.equal(await count(niv, "leads"), 14);
  assert.equal(await count(tanu, "leads"), 16);
  assert.equal((await q(niv, "select * from lead_activities where lead_id=$1", [freePune[0]])).length, 0);
  assert.equal((await q(sup, "select * from lead_assignments where lead_id=$1", [freePune[0]])).length, 2);
});
await test("deactivated users and interviewers see no leads", async () => {
  assert.equal(await count(meena, "leads"), 0);
  await q(admin, "select set_user_status($1,'inactive')", [tanu]);
  assert.equal(await count(tanu, "leads"), 0);
  assert.equal(await count(tanu, "profiles"), 0);
  await denied(tanu, "select update_lead_status($1,'Contacted','x')", [freePune[0]], /permission/);
});
await test("super admin sees every log; admin sees a subset", async () => {
  assert.ok((await count(sup, "activity_logs")) > (await count(admin, "activity_logs")));
});
const as = (user, role, sql, p) => asUser(db, user, async (tx) => (await tx.query(sql, p)).rows, role);
const rahul = await id("rahul@example.com");
const edit = "select update_user($1,$2,$3,'',$4,$5)";

await test("admin can add Interviewer as a second role, but nothing higher", async () => {
  await q(admin, edit, [rahul, "Rahul Nair", "rahul@example.com", "recruiter", "interviewer"]);
  for (const role of ["admin", "super_admin"]) {
    await denied(admin, edit, [rahul, "Rahul Nair", "rahul@example.com", "recruiter", role], /cannot give Admin or Super Admin/);
  }
});
await test("a double role works in one workspace at a time", async () => {
  await q(sup, edit, [rahul, "Rahul Nair", "rahul@example.com", "recruiter", "admin"]);
  const n = async (role) => (await as(rahul, role, "select count(*)::int n from leads"))[0].n;
  const asRecruiter = await n("recruiter");
  assert.ok(asRecruiter > 0 && asRecruiter < (await n("admin")));
  // Claiming a role they do not hold falls back to their main one.
  assert.equal(await n("super_admin"), asRecruiter);
  await assert.rejects(as(rahul, "super_admin", "select save_settings('x', true)"), /permission/);
});
await test("an admin cannot change someone who is also an admin", async () => {
  await denied(admin, "select set_user_status($1,'inactive')", [rahul], /only manage Recruiters/);
  await denied(admin, edit, [rahul, "x", "taken-over@example.com", "recruiter", null], /only manage Recruiters/);
});
await test("removing the Recruiter role needs the leads reassigned first", async () => {
  await denied(sup, edit, [rahul, "Rahul Nair", "rahul@example.com", "admin", null], /Reassign/);
});
await test("a sheet's dropdowns become the choices, and drive the rules", async () => {
  const options = { calling_status: ["Yes - Interested", "Call Back Later", "No", "Selected"], source: ["Naukri"], role: ["Tester"] };
  const row = { ...candidate(900, "Pune"), source: "Naukri", job_role: "Tester", calling_status: "" };
  await q(sup, "select import_leads('s.xlsx', $1::jsonb, $2::jsonb)", [JSON.stringify([row]), JSON.stringify(options)]);
  const stages = await q(sup, "select value, stage from field_options where field='calling_status' order by position");
  const found = Object.fromEntries(stages.map((s) => [s.value, s.stage]));
  assert.deepEqual(options.calling_status.map((v) => found[v]), ["interested", "follow_up", "closed", "converted"]);
  assert.equal(found["Contacted"], "open"); // the existing list is kept
  const [lead] = await q(sup, "select id, status from leads where phone = $1", [row.phone]);
  assert.equal(lead.status, "New");
  await q(sup, "select assign_leads($1::jsonb)", [JSON.stringify([{ lead_id: lead.id, recruiter_id: niv }])]);
  const update = "select update_lead_status($1,$2,'x',null,null,$3,$4)";
  await denied(niv, update, [lead.id, "Made Up", null, null], /from the list/);
  await denied(niv, update, [lead.id, "No", "", null], /reason for NO/);
  await denied(niv, update, [lead.id, "Call Back Later", null, null], /follow-up date/);
  await denied(niv, update, [lead.id, "Selected", null, "Made Up Source"], /source from the list/);
  await q(niv, update, [lead.id, "No", "Salary", "Naukri"]);
  const [after] = await q(admin, "select status, reason from leads where id=$1", [lead.id]);
  assert.deepEqual(after, { status: "No", reason: "Salary" });
  await denied(niv, "select save_status_stages('{}')", [], /permission/);
  await denied(niv, "insert into field_options (field, value) values ('source','x')", [], /permission denied/);
});
await test("admins add recruiters and interviewers, never admins", async () => {
  const make = (role, extra, email) => db.transaction(async (tx) => {
    const nid = randomUUID();
    await insertAuthUser(tx, nid, email);
    await tx.query("select set_config('request.jwt.claim.sub', $1, true)", [admin]);
    await tx.exec("set local role authenticated");
    await tx.query("select create_user($1,'N',$2,'',$3,$4)", [nid, email, role, extra]);
    return nid;
  });
  const who = await make("interviewer", null, "i2@example.com");
  await q(admin, "select set_user_status($1,'inactive')", [who]);
  await assert.rejects(make("admin", null, "a2@example.com"), /cannot give Admin/);
  await assert.rejects(make("interviewer", "super_admin", "a3@example.com"), /cannot give Admin/);
});
await test("admins and super admin manage calling statuses; recruiters cannot", async () => {
  await q(admin, "select add_status('Ringing','open')");
  await q(sup, "select add_status('Joined Elsewhere','closed')");
  await denied(admin, "select add_status('ringing','open')", [], /already exists/);
  await denied(niv, "select add_status('x','open')", [], /permission/);
  await denied(niv, "select remove_status('Ringing')", [], /permission/);
  await q(admin, "select remove_status('Ringing')");
  await denied(niv, "select remove_status('No')", [], /permission/);
  await denied(admin, "select remove_status('No','No')", [], /another status/);
  const count = async (s) => (await q(admin, "select count(*)::int n from leads where status=$1", [s]))[0].n;
  const [no, selected] = [await count("No"), await count("Selected")];
  assert.ok(no > 0);
  await q(admin, "select remove_status('No','Selected')");
  assert.equal(await count("Selected"), selected + no);
  const contacted = await count("Contacted");
  const blank = await count("New");
  assert.ok(contacted > 0);
  await q(sup, "select remove_status('Contacted')");
  assert.equal(await count("New"), blank + contacted);
});
await test("a profile photo must be a small JPEG and only sets your own", async () => {
  await q(niv, "select set_my_avatar($1)", ["data:image/jpeg;base64,abcd"]);
  assert.equal((await q(niv, "select avatar from profiles"))[0].avatar, "data:image/jpeg;base64,abcd");
  await denied(niv, "select set_my_avatar('data:image/svg+xml;base64,abcd')", [], /check constraint/);
  await denied(niv, "select set_my_avatar($1)", ["data:image/jpeg;base64," + "a".repeat(200001)], /check constraint/);
});
console.log(`\n${passed} tests passed`);
