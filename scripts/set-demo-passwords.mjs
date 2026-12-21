// Stop the app before running this. Gives the demo password to every account that has no password yet
// (accounts created before password sign-in existed). Accounts that already have one are left alone.
import { PGlite } from "@electric-sql/pglite";
import { hashPassword } from "../lib/password.mjs";
import { DEMO_PASSWORD, setup } from "../lib/setup.mjs";

const db = new PGlite(".data/pglite");
await setup(db);
const { rows } = await db.query("select id, email from auth.users where coalesce(password_hash, '') = ''");
for (const u of rows) await db.query("update auth.users set password_hash = $1 where id = $2", [hashPassword(DEMO_PASSWORD), u.id]);
console.log(`Set the demo password on ${rows.length} account(s): ${rows.map((r) => r.email).join(", ") || "none needed"}`);
await db.close();
