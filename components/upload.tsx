"use client";
import Link from "next/link";
import { useState } from "react";
import { CheckCircle2, FileSpreadsheet } from "lucide-react";
import { DataTable, useAction, useToast } from "./client";
import { Badge, Button, Card, Select, Stats } from "./ui";
import { checkImport, importLeads, type RowCheck } from "@/app/actions";
import { readDropdowns } from "@/lib/dropdowns";

const FIELDS: [key: string, label: string, required: boolean, guess: RegExp][] = [
  ["date_added", "Date Added", false, /date/i],
  ["source", "Source", false, /source/i],
  ["candidate_name", "Candidate Name", true, /^(candidate|full|applicant|lead)?[ _-]*name$|candidate/i],
  ["phone", "Phone No.", true, /phone|mobile|contact/i],
  ["email", "Email ID", false, /e-?mail/i],
  ["location", "Hiring Location", true, /location/i],
  ["job_role", "Role", false, /^(job )?(role|position|profile)/i],
];
// Fields whose dropdown in the sheet becomes the dropdown in the app.
const LISTS = { source: "source", location: "location", job_role: "role", calling_status: "calling_status" } as const;
// A "Date Added" column that is not mapped is not kept as extra lead information.
const IGNORED = /^date added$/i;
type Sheet = { file: string; headers: string[]; rows: string[][]; lists: Record<number, string[]> };

export function UploadClient() {
  const [sheet, setSheet] = useState<Sheet | null>(null);
  const [map, setMap] = useState<Record<string, number>>({});
  const [checks, setChecks] = useState<RowCheck[] | null>(null);
  const [result, setResult] = useState<{ imported: number; duplicates: number; invalid: number } | null>(null);
  const { run, pending } = useAction();
  const toast = useToast();
  const step = result ? 4 : checks ? 3 : sheet ? 2 : 1;

  const reset = () => { setSheet(null); setChecks(null); setResult(null); };

  async function load(file: File) {
    if (!/\.(xlsx|xls|csv)$/i.test(file.name)) return toast("Choose an .xlsx, .xls or .csv file.", true);
    if (file.size > 5 * 1024 * 1024) return toast("The file is larger than 5 MB.", true);
    try {
      const XLSX = await import("xlsx");
      // CSV is read as text so phone numbers keep their exact characters.
      const wb = /\.csv$/i.test(file.name)
        ? XLSX.read(await file.text(), { type: "string", raw: true })
        : XLSX.read(await file.arrayBuffer(), { cellDates: true });
      // Only .xlsx files carry dropdown lists we can read.
      const found = /\.xlsx$/i.test(file.name) ? readDropdowns(XLSX, wb, await file.arrayBuffer()) : {};
      const first = wb.Sheets[wb.SheetNames[0]];
      const offset = first["!ref"] ? XLSX.utils.decode_range(first["!ref"]).s.c : 0;
      const lists = Object.fromEntries(Object.entries(found).map(([col, values]) => [Number(col) - offset, values]));
      const grid = XLSX.utils.sheet_to_json<unknown[]>(wb.Sheets[wb.SheetNames[0]], { header: 1, defval: "", blankrows: false })
        .map((r) => r.map((v) => (v instanceof Date ? v.toLocaleDateString("en-CA") : String(v).trim())));
      const [head, ...rows] = grid;
      if (!head || !rows.length) return toast("The first sheet needs a header row and at least one data row.", true);
      if (rows.length > 5000) return toast("Upload at most 5,000 rows at a time.", true);
      const seen = new Map<string, number>();
      const headers = head.map((h, i) => {
        const name = h || `Column ${i + 1}`;
        const n = (seen.get(name) ?? 0) + 1;
        seen.set(name, n);
        return n > 1 ? `${name} (${n})` : name;
      });
      const guessed: Record<string, number> = {};
      for (const [key, , , guess] of FIELDS) {
        const i = headers.findIndex((h, i) => guess.test(h) && !Object.values(guessed).includes(i));
        if (i >= 0) guessed[key] = i;
      }
      setMap(guessed);
      setSheet({ file: file.name, headers, rows, lists });
    } catch {
      toast("That file could not be read. Check that it is a valid spreadsheet.", true);
    }
  }

  const mapped = () => sheet!.rows.map((r) => {
    const used = new Set(Object.values(map));
    sheet!.headers.forEach((h, i) => IGNORED.test(h) && used.add(i));
    return {
      ...Object.fromEntries(FIELDS.map(([k]) => [k, map[k] === undefined ? "" : r[map[k]] ?? ""])),
      custom_fields: Object.fromEntries(sheet!.headers.map((h, i) => [h, r[i] ?? ""]).filter(([, v], i) => !used.has(i) && v !== "")),
    } as Record<string, unknown>;
  });
  const dropdowns = () => Object.fromEntries(Object.entries(LISTS)
    .filter(([key]) => map[key] !== undefined && sheet!.lists[map[key]])
    .map(([key, field]) => [field, sheet!.lists[map[key]]]));
  const missing = FIELDS.filter(([k, , req]) => req && map[k] === undefined).map(([, label]) => label);
  const tally = (r: string) => checks?.filter((c) => c.result === r).length ?? 0;

  return (
    <>
      <ol className="mb-5 flex flex-wrap gap-2 text-xs font-medium">
        {["Choose file", "Map columns & preview", "Review validation", "Done"].map((s, i) => (
          <li key={s} className={`rounded-full px-3 py-1 ${step === i + 1 ? "bg-blue-600 text-white" : step > i + 1 ? "bg-blue-100 text-blue-800" : "bg-slate-200 text-slate-600"}`}>{i + 1}. {s}</li>
        ))}
      </ol>

      {step === 1 && (
        <Card>
          <label className="flex cursor-pointer flex-col items-center gap-2 rounded-xl border-2 border-dashed border-slate-300 p-10 text-center hover:border-blue-500"
            onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); if (e.dataTransfer.files[0]) load(e.dataTransfer.files[0]); }}>
            <FileSpreadsheet className="text-blue-600" size={32} />
            <span className="text-sm font-medium">Click to choose a file, or drop it here</span>
            <span className="text-xs text-slate-500">.xlsx, .xls or .csv · up to 5 MB and 5,000 rows · first sheet only</span>
            <input type="file" accept=".xlsx,.xls,.csv" className="sr-only" onChange={(e) => e.target.files?.[0] && load(e.target.files[0])} />
          </label>
          <p className="mt-3 text-center text-sm"><a className="text-blue-700 underline" href="/sample-pune-leads.xlsx" download>Download a sample sheet</a></p>
        </Card>
      )}

      {step === 2 && sheet && (
        <div className="space-y-4">
          <Card title={`Column mapping — ${sheet.file}`}>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {FIELDS.map(([key, label, required]) => (
                <label key={key} className="space-y-1">
                  <span className="text-xs font-semibold text-slate-600">{label}{required && " *"}</span>
                  <Select value={map[key] ?? ""} onChange={(e) => {
                    const next = { ...map };
                    if (e.target.value === "") delete next[key]; else next[key] = Number(e.target.value);
                    setMap(next);
                  }}>
                    <option value="">Not mapped</option>
                    {sheet.headers.map((h, i) => <option key={h} value={i}>{h}</option>)}
                  </Select>
                </label>
              ))}
            </div>
            <p className="mt-3 text-xs text-slate-500">Date Added is taken from the sheet; if it is blank or unreadable, the day of upload is used. Calling Status and Reason if NO are set by recruiters, not the sheet. Other columns you do not map are kept as additional lead information.</p>
          </Card>
          <Card title="Dropdowns found in this sheet">
            {!Object.keys(dropdowns()).length
              ? <p className="text-sm text-slate-500">None found. Only .xlsx files carry dropdown lists, so the current lists stay, plus any new values in the rows.</p>
              : <dl className="space-y-2 text-sm">{FIELDS.filter(([key]) => key in LISTS && map[key] !== undefined && sheet.lists[map[key]]).map(([key, label]) => (
                  <div key={key}><dt className="text-xs font-semibold text-slate-600">{label}</dt>
                    <dd className="flex flex-wrap gap-1">{sheet.lists[map[key]].map((v) => <Badge key={v}>{v}</Badge>)}</dd></div>
                ))}</dl>}
            <p className="mt-3 text-xs text-slate-500">On confirm, the Source, Role and Hiring Location lists are replaced. New Calling Statuses are added to the list kept under Calling Status; none are removed.</p>
          </Card>
          <Card title={`Preview (first 5 of ${sheet.rows.length} rows)`}>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="text-xs text-slate-500"><tr>{sheet.headers.map((h) => <th key={h} className="whitespace-nowrap px-2 py-1">{h}</th>)}</tr></thead>
                <tbody>{sheet.rows.slice(0, 5).map((r, i) => <tr key={i} className="border-t border-slate-100">{sheet.headers.map((h, j) => <td key={h} className="whitespace-nowrap px-2 py-1">{r[j]}</td>)}</tr>)}</tbody>
              </table>
            </div>
          </Card>
          <div className="flex flex-wrap items-center justify-end gap-2">
            {missing.length > 0 && <span className="text-sm text-red-600">Map these required fields: {missing.join(", ")}</span>}
            <Button variant="secondary" onClick={reset}>Cancel</Button>
            <Button disabled={pending || missing.length > 0} onClick={() => run(() => checkImport(mapped()), null, (c) => setChecks(c!))}>{pending ? "Validating…" : "Validate"}</Button>
          </div>
        </div>
      )}

      {step === 3 && sheet && checks && (
        <div>
          <Stats items={[["Total rows", checks.length], ["Valid leads", tally("valid")], ["Duplicate leads", tally("duplicate")], ["Invalid rows", tally("invalid")]]} />
          <Card title="Rows that will be skipped">
            <DataTable rows={checks.filter((c) => c.result !== "valid")} rowKey={(c) => String(c.i)} empty="Every row is valid."
              columns={[
                { label: "Sheet row", value: (c) => c.i + 2 },
                { label: "Name", value: (c) => sheet.rows[c.i][map.candidate_name] ?? "" },
                { label: "Phone", value: (c) => sheet.rows[c.i][map.phone] ?? "" },
                { label: "Result", value: (c) => c.result, render: (c) => <Badge>{c.result}</Badge> },
                { label: "Problem", value: (c) => c.errors.join("; ") },
              ]} />
          </Card>
          <div className="mt-4 flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setChecks(null)}>Back to mapping</Button>
            <Button disabled={pending || !tally("valid")} onClick={() => run(() => importLeads(sheet.file, mapped(), dropdowns()), "Leads imported.", (r) => setResult(r!))}>
              {pending ? "Importing…" : `Confirm upload of ${tally("valid")} leads`}
            </Button>
          </div>
        </div>
      )}

      {result && (
        <Card className="text-center">
          <CheckCircle2 className="mx-auto mb-2 text-green-600" size={36} />
          <p className="font-semibold">{result.imported} leads saved</p>
          <p className="mb-4 text-sm text-slate-500">{result.duplicates} duplicates and {result.invalid} invalid rows skipped.</p>
          <div className="flex justify-center gap-2">
            <Button variant="secondary" onClick={reset}>Upload another</Button>
            <Link href="/assignment" className="rounded-lg bg-blue-600 px-3 py-2 text-sm font-medium text-white hover:brightness-110">Assign these leads</Link>
          </div>
        </Card>
      )}
    </>
  );
}
