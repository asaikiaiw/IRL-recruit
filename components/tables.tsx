"use client";
import Link from "next/link";
import { useState } from "react";
import { Download } from "lucide-react";
import { DataTable, Modal, useAction, useToast, type Column } from "./client";
import { Badge, Button, Field, Input, Select } from "./ui";
import { assignLeads, reassignLeads, setLeadEmail, setLeadShift, updateLeadStatus } from "@/app/actions";
import { fmtDate, fmtDateTime } from "@/lib/format";
import { ROLE_LABEL, type Assignment, type Lead, type Log, type Options, type User } from "@/lib/types";

export async function exportXlsx(file: string, sheets: Record<string, Record<string, unknown>[]>) {
  const XLSX = await import("xlsx");
  const wb = XLSX.utils.book_new();
  for (const [name, rows] of Object.entries(sheets)) XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(rows), name.slice(0, 31));
  XLSX.writeFile(wb, file);
}
export const ExportButton = ({ file, sheets }: { file: string; sheets: Record<string, Record<string, unknown>[]> }) => (
  <Button variant="secondary" onClick={() => exportXlsx(file, sheets)}><Download size={15} />Export Excel</Button>
);

const leadLink = (id: string, text: string) => <Link href={`/leads/${id}`} className="font-medium text-blue-700 hover:underline">{text}</Link>;

// team: ids of the recruiters whose leads this user may move.
// A recruiter edits the email in the cell; it is saved when they click away.
function EmailCell({ lead }: { lead: Lead }) {
  const [value, setValue] = useState(lead.email ?? "");
  const [busy, setBusy] = useState(false);
  const toast = useToast();
  async function save() {
    if (value.trim().toLowerCase() === (lead.email ?? "")) return;
    setBusy(true);
    const r = await setLeadEmail(lead.id, value);
    setBusy(false);
    if (!r.ok) { toast(r.error, true); setValue(lead.email ?? ""); } else toast("Email saved.");
  }
  return <Input type="email" aria-label={`Email ID for ${lead.code}`} className="!px-1 !py-1 !text-xs" value={value} disabled={busy} placeholder="Add email"
    onChange={(e) => setValue(e.target.value)} onBlur={save} onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()} />;
}

// Recruiters change a lead's status straight from the row. A status that needs a follow-up date or a reason asks for it first.
export function LeadsTable({ leads, options, recruiters = [], team = [], mine }: { leads: Lead[]; options?: Options; recruiters?: User[]; team?: string[]; mine?: boolean }) {
  const [quick, setQuick] = useState<{ lead: Lead; status: string; stage?: string } | null>(null);
  const [extra, setExtra] = useState("");
  const [selected, setSelected] = useState(new Set<string>());
  const [target, setTarget] = useState("");
  const [confirm, setConfirm] = useState(false);
  const { run, pending } = useAction();
  const canAssign = !mine;
  const chosen = leads.filter((l) => selected.has(l.id));
  const unassigned = chosen.filter((l) => !l.recruiter_id);
  const assigned = chosen.filter((l) => l.recruiter_id);
  const otherTeam = assigned.filter((l) => !team.includes(l.recruiter_id!)).length;
  const targetName = recruiters.find((r) => r.id === target)?.name;

  const columns: Column<Lead>[] = [
    ...(mine ? [] : [{ label: "Lead ID", value: (l: Lead) => l.code, render: (l: Lead) => leadLink(l.id, l.code) }]),
    { label: "Date Added", nowrap: true, value: (l) => l.created_at, render: (l) => fmtDate(l.created_at) },
    { label: "Source", value: (l) => l.source },
    { label: "Candidate Name", value: (l) => l.candidate_name, render: (l) => leadLink(l.id, l.candidate_name) },
    { label: "Phone No.", breakAnywhere: true, value: (l) => l.phone },
    { label: "Email ID", breakAnywhere: true, value: (l) => l.email, render: mine && options ? (l) => <EmailCell key={l.id + (l.email ?? "")} lead={l} /> : undefined },
    { label: "Hiring Location", value: (l) => l.location },
    { label: "Role", value: (l) => l.job_role },
    { label: "Shift", value: (l) => l.shift, render: !mine || !options ? undefined : (l) => l.shift_fixed ? (l.shift ?? "—") : (
      <Select aria-label={`Shift for ${l.code}`} className="!w-auto !px-1 !py-1 !text-xs" value={l.shift ?? ""} disabled={pending}
        onChange={(e) => run(() => setLeadShift(l.id, e.target.value), "Shift saved.")}>
        <option value="">—</option>{options.shift.map((s) => <option key={s}>{s}</option>)}
      </Select>) },
    { label: "Calling Status", value: (l) => l.status === "New" ? null : l.status, render: mine && options
      ? (l) => (
        <Select aria-label={`Calling status for ${l.code}`} className="!w-auto !px-1 !py-1 !text-xs" value={l.status === "New" ? "" : l.status} disabled={pending}
          onChange={(e) => pickStatus(l, e.target.value)}>
          {l.status === "New" && <option value="">—</option>}
          {[...new Set([...(l.status === "New" ? [] : [l.status]), ...options.calling_status.map((o) => o.value)])].map((s) => <option key={s}>{s}</option>)}
        </Select>)
      : (l) => l.status === "New" ? "—" : <Badge>{l.status}</Badge> },
    { label: "Reason if NO", value: (l) => l.reason },
    ...(mine ? [] : [{ label: "Assigned To", value: (l: Lead) => l.recruiter_name ?? "Unassigned" }]),
  ];

  const saveQuick = (lead: Lead, status: string, followUp = "", reason = "") =>
    run(() => updateLeadStatus(lead.id, { status, feedback: `Status set to ${status} from My Leads`, outcome: "", followUp, reason,
      source: lead.source ?? "", jobRole: lead.job_role ?? "", location: lead.location }), "Status saved.", () => setQuick(null));
  const pickStatus = (lead: Lead, status: string) => {
    if (!status) return;
    const stage = options?.calling_status.find((o) => o.value === status)?.stage;
    if (stage === "follow_up" || stage === "closed") { setExtra(""); setQuick({ lead, status, stage }); } else saveQuick(lead, status);
  };

  const done = () => { setSelected(new Set()); setConfirm(false); setTarget(""); };
  const apply = () => {
    if (unassigned.length) run(() => assignLeads(unassigned.map((l) => ({ lead_id: l.id, recruiter_id: target }))), `Assigned ${unassigned.length} lead(s) to ${targetName}.`, done);
    else run(() => reassignLeads(assigned.map((l) => l.id), target), `Reassigned to ${targetName}.`, done);
  };
  const mixed = unassigned.length > 0 && assigned.length > 0;

  return (
    <>
      <DataTable rows={leads} columns={columns} rowKey={(l) => l.id} fit={mine}
        filters={[{ label: "Calling Status", value: (l) => l.status === "New" ? "Not marked" : l.status }, { label: "Hiring Location", value: (l) => l.location },
          { label: "Role", value: (l) => l.job_role ?? "" }, { label: "Shift", value: (l) => l.shift ?? "" }, { label: "Source", value: (l) => l.source ?? "" },
          ...(mine ? [] : [{ label: "Recruiter", value: (l: Lead) => l.recruiter_name ?? "Unassigned" }])]}
        selected={canAssign ? selected : undefined} onSelect={canAssign ? setSelected : undefined}
        empty={mine ? "No leads have been assigned to you yet." : "No leads yet. Upload a lead sheet to get started."}
        toolbar={<>
          {canAssign && chosen.length > 0 && <>
            <Select aria-label="Recruiter to assign" value={target} onChange={(e) => setTarget(e.target.value)} className="!w-auto">
              <option value="">Choose recruiter…</option>
              {recruiters.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
            </Select>
            <Button disabled={!target || mixed || otherTeam > 0} onClick={() => setConfirm(true)}>{assigned.length && !unassigned.length ? "Reassign" : "Assign"} {chosen.length}</Button>
            {otherTeam > 0 && <span className="text-xs text-red-600">{otherTeam} selected lead(s) belong to another admin's team and cannot be moved.</span>}
            {mixed && <span className="text-xs text-red-600">Select only unassigned or only assigned leads.</span>}
          </>}
          <ExportButton file="leads.xlsx" sheets={{ Leads: leads.map((l) => ({
            "Date Added": fmtDate(l.created_at), Source: l.source, "Candidate Name": l.candidate_name, "Phone No.": l.phone, "Email ID": l.email,
            "Hiring Location": l.location, Role: l.job_role, Shift: l.shift, "Calling Status": l.status === "New" ? "" : l.status, "Reason if NO": l.reason,
            "Lead ID": l.code, Recruiter: l.recruiter_name, ...l.custom_fields })) }} />
        </>} />
      {quick && (
        <Modal title={`${quick.status}: ${quick.lead.candidate_name}`} onClose={() => setQuick(null)}>
          <form onSubmit={(e) => { e.preventDefault(); quick.stage === "closed" ? saveQuick(quick.lead, quick.status, "", extra) : saveQuick(quick.lead, quick.status, extra); }}>
            {quick.stage === "closed" ? (
              <Field label="Reason if NO (required)">
                {options?.reason.length
                  ? <Select required value={extra} onChange={(e) => setExtra(e.target.value)}><option value="">—</option>{options.reason.map((r) => <option key={r}>{r}</option>)}</Select>
                  : <Input required maxLength={300} value={extra} onChange={(e) => setExtra(e.target.value)} />}
              </Field>
            ) : <Field label="Follow-up date (required)"><Input type="date" required value={extra} onChange={(e) => setExtra(e.target.value)} /></Field>}
            <div className="mt-4 flex justify-end gap-2">
              <Button type="button" variant="secondary" onClick={() => setQuick(null)}>Cancel</Button>
              <Button type="submit" disabled={pending}>{pending ? "Saving…" : "Save"}</Button>
            </div>
          </form>
        </Modal>
      )}
      {confirm && (
        <Modal title="Confirm assignment" onClose={() => setConfirm(false)}>
          <p className="mb-4 text-sm">{unassigned.length ? "Assign" : "Reassign"} <b>{chosen.length}</b> lead(s) to <b>{targetName}</b>?</p>
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setConfirm(false)}>Cancel</Button>
            <Button disabled={pending} onClick={apply}>{pending ? "Saving…" : "Confirm"}</Button>
          </div>
        </Modal>
      )}
    </>
  );
}

export function LogsTable({ logs, pageSize = 15 }: { logs: Log[]; pageSize?: number }) {
  return (
    <DataTable rows={logs} rowKey={(l) => l.id} pageSize={pageSize}
      filters={[{ label: "Action", value: (l) => l.action }, { label: "User", value: (l) => l.user_name }, { label: "Role", value: (l) => ROLE_LABEL[l.user_role] }]}
      toolbar={<ExportButton file="activity-logs.xlsx" sheets={{ Activity: logs.map((l) => ({ User: l.user_name, Role: ROLE_LABEL[l.user_role], Action: l.action, Details: l.description, When: fmtDateTime(l.created_at) })) }} />}
      columns={[
        { label: "User", value: (l) => l.user_name },
        { label: "Role", value: (l) => ROLE_LABEL[l.user_role] },
        { label: "Action", value: (l) => l.action },
        { label: "Details", value: (l) => l.description, render: (l) => (l.lead_id ? leadLink(l.lead_id, l.description) : l.description) },
        { label: "Date & Time", value: (l) => l.created_at, render: (l) => fmtDateTime(l.created_at) },
      ]} />
  );
}

export function HistoryTable({ rows }: { rows: Assignment[] }) {
  return (
    <DataTable rows={rows} rowKey={(a) => a.id}
      filters={[{ label: "Location", value: (a) => a.location }, { label: "Recruiter", value: (a) => a.recruiter_name }]}
      empty="No assignments yet."
      columns={[
        { label: "Lead ID", value: (a) => a.code, render: (a) => leadLink(a.lead_id, a.code) },
        { label: "Candidate", value: (a) => a.candidate_name },
        { label: "Location", value: (a) => a.location },
        { label: "Recruiter", value: (a) => a.recruiter_name },
        { label: "Assigned By", value: (a) => a.assigned_by_name },
        { label: "Assigned At", value: (a) => a.assigned_at, render: (a) => fmtDateTime(a.assigned_at) },
        { label: "State", value: (a) => a.assignment_status, render: (a) => <Badge>{a.assignment_status}</Badge> },
      ]} />
  );
}

export type PerfRow = { id: string; name: string; assigned: number; worked: number; interested: number; followups: number; converted: number; rate: number; updates: number; last: Date | null };

export function PerfTable({ rows }: { rows: PerfRow[] }) {
  return (
    <DataTable rows={rows} rowKey={(r) => r.id} empty="No recruiters yet."
      toolbar={<ExportButton file="recruiter-performance.xlsx" sheets={{ Performance: rows.map(({ id, last, ...r }) => ({ ...r, last: fmtDateTime(last) })) }} />}
      columns={[
        { label: "Recruiter", value: (r) => r.name, render: (r) => <Link href={`/users/${r.id}`} className="font-medium text-blue-700 hover:underline">{r.name}</Link> },
        { label: "Assigned", value: (r) => r.assigned },
        { label: "Worked", value: (r) => r.worked },
        { label: "Interested", value: (r) => r.interested },
        { label: "Follow-ups", value: (r) => r.followups },
        { label: "Converted", value: (r) => r.converted },
        { label: "Conversion %", value: (r) => r.rate, render: (r) => `${r.rate}%` },
        { label: "Updates Logged", value: (r) => r.updates },
        { label: "Last Activity", value: (r) => r.last, render: (r) => fmtDateTime(r.last) },
      ]} />
  );
}
