// Stop the app first. Run once on a PC: node scripts/setup-super-admins.mjs
// Makes asaikia@ailabs.instawork.com and mjoshi@ailabs.instawork.com the Super Admins (creating them if missing, giving the demo password
// to any that have none) and deletes every other account. Leads held by deleted accounts become unassigned; no lead is deleted.
import { randomUUID } from "node:crypto";
import { PGlite } from "@electric-sql/pglite";
import { hashPassword } from "../lib/password.mjs";
import { DEMO_PASSWORD, becomeUser, setup } from "../lib/setup.mjs";

const KEEP = [
  { email: "asaikia@ailabs.instawork.com", name: "Aryyaneel Saikia" },
  { email: "mjoshi@ailabs.instawork.com", name: "Mihir Joshi" },
];
const db = new PGlite(".data/pglite");
await setup(db);
await db.transaction(async (tx) => {
  for (const k of KEEP) {
    let { rows: [u] } = await tx.query("select id from auth.users where email = $1", [k.email]);
    if (!u) {
      u = { id: randomUUID() };
      await tx.query("insert into auth.users (id, email, password_hash) values ($1,$2,$3)", [u.id, k.email, hashPassword(DEMO_PASSWORD)]);
    }
    await tx.query("update auth.users set password_hash = $2 where id = $1 and coalesce(password_hash,'') = ''", [u.id, hashPassword(DEMO_PASSWORD)]);
    const { rowCount } = await tx.query("update profiles set role = 'super_admin', extra_role = null, status = 'active' where id = $1", [u.id]);
    if (!rowCount) await tx.query("insert into profiles (id, name, email, role) values ($1,$2,$3,'super_admin')", [u.id, k.name, k.email]);
  }
  const { rows: [me] } = await tx.query("select id from profiles where email = $1", [KEEP[0].email]);
  const { rows: others } = await tx.query("select id, email from profiles where email <> all($1)", [KEEP.map((k) => k.email)]);
  await becomeUser(tx, me.id, "super_admin");
  for (const o of others) await tx.query("select delete_user($1)", [o.id]);
  await tx.exec("reset role");
  console.log(`Super Admins: ${KEEP.map((k) => k.email).join(", ")}`);
  console.log(`Deleted ${others.length} other account(s): ${others.map((o) => o.email).join(", ") || "none"}`);
});
await db.close();
