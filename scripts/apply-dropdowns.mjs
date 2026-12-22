// Loads the dropdown lists of a hiring sheet (.xlsx, first tab named Sheet1 or the first tab) into the app.
// Stop the app first. Usage: node scripts/apply-dropdowns.mjs "C:\path\Hiring Format.xlsx"
//   Roles, Sources, Hiring Locations and Reasons become the sheet's lists (leads keep any older value they hold,
//   and each role's fixed shift is kept). Calling statuses from the sheet are added; the ones already there stay.
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import XLSX from "xlsx";
import { setup } from "../lib/setup.mjs";

const file = process.argv[2];
if (!file) { console.error('Give the path to the .xlsx, for example: node scripts/apply-dropdowns.mjs "C:\\Users\\me\\Downloads\\Hiring Format.xlsx"'); process.exit(1); }
const buf = readFileSync(file);
const wb = XLSX.read(buf);
const zip = XLSX.CFB.read(buf, { type: "buffer" });
const text = (p) => { const f = XLSX.CFB.find(zip, p); return f ? Buffer.from(f.content).toString("utf8") : ""; };
const dec = (x) => x.replace(/&quot;/g, '"').replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&apos;/g, "'").replace(/&amp;/g, "&");
const colNum = (L) => [...L].reduce((n, c) => n * 26 + c.charCodeAt(0) - 64, 0) - 1;

const rels = text("/xl/_rels/workbook.xml.rels");
const tab = [...text("/xl/workbook.xml").matchAll(/<sheet [^>]*?name="([^"]+)"[^>]*?r:id="([^"]+)"/g)].map((m) => ({ name: dec(m[1]), rid: m[2] }));
const sheet = tab.find((s) => /^sheet1$/i.test(s.name)) ?? tab[0];
const target = rels.match(new RegExp(`<Relationship [^>]*Id="${sheet.rid}"[^>]*>`))[0].match(/Target="([^"]+)"/)[1];
const xml = text(target.startsWith("/") ? target : `/xl/${target}`);
const header = XLSX.utils.sheet_to_json(wb.Sheets[sheet.name], { header: 1 })[0].map((h) => String(h ?? "").trim());

function rangeValues(formula) {
  const ref = dec(formula).replace(/^=/, "");
  const bang = ref.lastIndexOf("!");
  const sh = wb.Sheets[bang < 0 ? sheet.name : ref.slice(0, bang).replace(/^'|'$/g, "")];
  const m = ref.slice(bang + 1).replace(/\$/g, "").match(/^([A-Z]+)(\d*):?([A-Z]*)(\d*)$/);
  if (!sh || !m) return [];
  const used = XLSX.utils.decode_range(sh["!ref"]);
  const c1 = colNum(m[1]), c2 = colNum(m[3] || m[1]), r1 = m[2] ? +m[2] - 1 : used.s.r, r2 = m[4] ? +m[4] - 1 : (m[3] || !m[2]) ? used.e.r : r1;
  const out = [];
  for (let r = r1; r <= r2; r++) for (let c = c1; c <= c2; c++) out.push(String(sh[XLSX.utils.encode_cell({ r, c })]?.v ?? ""));
  return out;
}
// A list typed into the rule can be built with Excel's "a"&"b" joining; put the pieces back together.
const typed = (f) => dec(f).slice(1, -1).replace(/"&"/g, "").split(",");

const lists = {}; // header -> values
for (const m of xml.matchAll(/<dataValidation\b([^>]*)>([\s\S]*?)<\/dataValidation>/g)) {
  if (!/type="list"/.test(m[1])) continue;
  const sq = m[1].match(/sqref="([^"]+)"/)?.[1], f = m[2].match(/<formula1>([\s\S]*?)<\/formula1>/)?.[1];
  if (!sq || !f) continue;
  const vals = (dec(f).startsWith('"') ? typed(f) : rangeValues(f)).map((v) => v.trim()).filter(Boolean);
  const name = header[colNum(sq.match(/^\$?([A-Z]+)/)[1])]?.replace(/[:\s]+$/, "").toLowerCase();
  if (name) lists[name] = [...new Set([...(lists[name] ?? []), ...vals])];
}
const want = { role: lists.role, source: lists.source, location: lists["hiring location"], reason: lists["reason if no"] };
const statuses = lists["calling status"] ?? [];
for (const [k, v] of Object.entries({ ...want, "calling status": statuses })) if (!v?.length) { console.error(`No dropdown found for ${k} in tab "${sheet.name}".`); process.exit(1); }

// What each calling status means for the dashboards. Anything not listed is treated as open (still being worked).
const STAGE = {
  "yet to reach": "open", "not connected": "open", "requested call back": "follow_up", "insufficient document": "follow_up",
  "training stage": "interested", "document stage": "interested", "offered": "interested", "yet to offer": "interested",
  "round 1 pending": "interested", "round 2 pending": "interested", "joined": "converted",
};
const stageOf = (s) => STAGE[s.toLowerCase()] ?? (/reject|declin|no show|not interested|failed/i.test(s) ? "closed" : "open");

const db = new PGlite(".data/pglite");
await setup(db);
await db.transaction(async (tx) => {
  for (const [field, values] of Object.entries(want)) {
    await tx.query("delete from field_options where field = $1", [field]);
    for (let i = 0; i < values.length; i++) await tx.query("insert into field_options (field, value, position) values ($1,$2,$3)", [field, values[i], i + 1]);
  }
  let added = 0;
  for (const s of statuses) {
    if (s.toLowerCase() === "new") continue;
    const has = (await tx.query("select 1 from field_options where field = 'calling_status' and lower(value) = lower($1)", [s])).rows.length;
    if (has) continue;
    await tx.query("insert into field_options (field, value, position, stage) values ('calling_status',$1,(select coalesce(max(position),0)+1 from field_options where field='calling_status'),$2)", [s, stageOf(s)]);
    added++;
  }
  const { rows: [su] } = await tx.query("select id from profiles where role = 'super_admin' order by created_at limit 1");
  await tx.query("select set_config('request.jwt.claim.sub', $1, true)", [su.id]);
  await tx.query("select log_it('Dropdowns loaded', $1)", [`From ${file.split(/[\\/]/).pop()}: ${want.role.length} roles, ${want.source.length} sources, ${want.location.length} locations, ${want.reason.length} reasons, ${added} calling statuses added`]);
  console.log(`Loaded from tab "${sheet.name}":`);
  for (const [k, v] of Object.entries(want)) console.log(`  ${k}: ${v.length}`);
  console.log(`  calling statuses added: ${added} of ${statuses.length}`);
});
await db.close();
