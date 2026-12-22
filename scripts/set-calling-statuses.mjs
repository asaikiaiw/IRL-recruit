// Replaces the whole Calling Status list with the hiring team's 21 statuses. Stop the app first.
// Leads that hold an old status go back to blank (not marked), with their follow-up date and reason cleared, the
// same as deleting a status in Control Central does. Feedback history on each lead stays. Run: node scripts/set-calling-statuses.mjs
import { PGlite } from "@electric-sql/pglite";
import { setup } from "../lib/setup.mjs";

// Colours in the hiring sheet: yellow = still being worked, red = ended badly, green = moving forward or joined.
const STATUSES = [
  ["Yet to Reach", "open"], ["Requested Call Back", "follow_up"], ["Candidate Not Interested", "closed"], ["Screening Reject", "closed"],
  ["Not Connected", "closed"], ["Training Stage", "interested"], ["Round 1 Reject", "closed"], ["Round 1 No Show", "closed"],
  ["Training Stage No Show", "closed"], ["Training Reject", "closed"], ["Document Stage", "interested"], ["Insufficient Document", "closed"],
  ["BGV Failed", "closed"], ["Offered", "interested"], ["Offer Declined", "closed"], ["Joined", "converted"],
  ["Round 2 Reject", "closed"], ["Round 2 No Show", "closed"], ["Round 1 Pending", "interested"], ["Round 2 Pending", "interested"],
  ["Yet To Offer", "open"],
];

const db = new PGlite(".data/pglite");
await setup(db);
await db.transaction(async (tx) => {
  const gone = (await tx.query("select count(*)::int n from field_options where field = 'calling_status'")).rows[0].n;
  await tx.query("delete from field_options where field = 'calling_status'");
  for (let i = 0; i < STATUSES.length; i++) {
    await tx.query("insert into field_options (field, value, position, stage) values ('calling_status', $1, $2, $3)", [STATUSES[i][0], i + 1, STATUSES[i][1]]);
  }
  const { rows: [su] } = await tx.query("select id from profiles where role = 'super_admin' order by created_at limit 1");
  await tx.query("select set_config('request.jwt.claim.sub', $1, true)", [su.id]);
  const old = (await tx.query(`select status, count(*)::int n from leads l where status <> 'New'
    and not exists (select 1 from field_options where field = 'calling_status' and value = l.status) group by status order by n desc`)).rows;
  const moved = await tx.query(`update leads l set status = 'New', follow_up_date = null, reason = null, updated_at = now()
    where status <> 'New' and not exists (select 1 from field_options where field = 'calling_status' and value = l.status)`);
  const by = Object.fromEntries(old.map((r) => [r.status, r.n]));
  moved.rows = { length: moved.affectedRows };
  await tx.query("select log_it('Calling statuses replaced', $1)", [`${gone} removed, ${STATUSES.length} added, ${moved.rows.length} lead(s) set back to blank`]);
  console.log(`Removed ${gone} calling statuses, added ${STATUSES.length}.`);
  console.log(moved.rows.length ? `Set back to blank: ${Object.entries(by).map(([k, v]) => `${k} (${v})`).join(", ")}` : "No lead held an old status.");
});
await db.close();
