// Loads the Control Central lists (calling statuses, roles, sources, locations, reasons, shifts and each role's fixed shift)
// from config/control-central.json, so every PC has the same dropdowns. Stop the app first. Usage: node scripts/import-control-central.mjs
// The lists in the database are replaced by the file. Leads keep whatever value they already hold.
// Leads whose calling status is not in the new list go back to blank (New), as when a status is deleted in Control Central.
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { setup } from "../lib/setup.mjs";

const cfg = JSON.parse(readFileSync(new URL("../config/control-central.json", import.meta.url), "utf8"));
const db = new PGlite(".data/pglite");
await setup(db);
await db.transaction(async (tx) => {
  for (const [field, values] of Object.entries(cfg.options)) {
    await tx.query("delete from field_options where field = $1", [field]);
    for (let i = 0; i < values.length; i++) {
      const v = typeof values[i] === "string" ? { value: values[i] } : values[i];
      await tx.query("insert into field_options (field, value, position, stage) values ($1,$2,$3,$4)", [field, v.value, i + 1, v.stage ?? null]);
    }
  }
  await tx.query("delete from role_shifts");
  for (const [role, shift] of Object.entries(cfg.roleShifts)) await tx.query("insert into role_shifts (role, shift) values ($1,$2)", [role, shift]);
  const names = cfg.options.calling_status.map((s) => s.value);
  const { rowCount } = await tx.query("update leads set status = 'New', follow_up_date = null, reason = null where status <> 'New' and status <> all($1)", [names]);
  const { rows: [su] } = await tx.query("select id from profiles where role = 'super_admin' order by created_at limit 1");
  if (su) {
    await tx.query("select set_config('request.jwt.claim.sub', $1, true)", [su.id]);
    await tx.query("select log_it('Control Central lists loaded', $1)", [`From config/control-central.json; ${rowCount} lead(s) with an old status set back to blank`]);
  }
  console.log(`Loaded ${Object.entries(cfg.options).map(([k, v]) => `${v.length} ${k}`).join(", ")}; ${rowCount} lead(s) reset to a blank status.`);
});
await db.close();
