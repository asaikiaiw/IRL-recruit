"use client";
import Link from "next/link";
import { useState } from "react";
import { Download } from "lucide-react";
import { DataTable, Modal, useAction, type Column } from "./client";
import { Badge, Button, Select } from "./ui";
import { assignLeads, reassignLeads } from "@/app/actions";
import { fmtDate, fmtDateTime } from "@/lib/format";
import { ROLE_LABEL, type Assignment, type Lead, type Log, type User } from "@/lib/types";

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
export function LeadsTable({ leads, recruiters = [], team = [], mine }: { leads: Lead[]; recruiters?: User[]; team?: string[]; mine?: boolean }) {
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
    { label: "Date Added", value: (l) => l.created_at, render: (l) => fmtDate(l.created_at) },
    { label: "Source", value: (l) => l.source },
    { label: "Candidate Name", value: (l) => l.candidate_name, render: (l) => leadLink(l.id, l.candidate_name) },
    { label: "Phone No.", value: (l) => l.phone },
    { label: "Email ID", value: (l) => l.email },
    { label: "Hiring Location", value: (l) => l.location },
    { label: "Role", value: (l) => l.job_role },
    { label: "Calling Status", value: (l) => l.status === "New" ? null : l.status, render: (l) => l.status === "New" ? "—" : <Badge>{l.status}</Badge> },
    { label: "Reason if NO", value: (l) => l.reason },
    ...(mine ? [] : [{ label: "Assigned To", value: (l: Lead) => l.recruiter_name ?? "Unassigned" }]),
  ];

  const done = () => { setSelected(new Set()); setConfirm(false); setTarget(""); };
  const apply = () => {
    if (unassigned.length) run(() => assignLeads(unassigned.map((l) => ({ lead_id: l.id, recruiter_id: target }))), `Assigned ${unassigned.length} lead(s) to ${targetName}.`, done);
    else run(() => reassignLeads(assigned.map((l) => l.id), target), `Reassigned to ${targetName}.`, done);
  };
  const mixed = unassigned.length > 0 && assigned.length > 0;

  return (
    <>
      <DataTable rows={leads} columns={columns} rowKey={(l) => l.id}
        filters={[{ label: "Calling Status", value: (l) => l.status === "New" ? "Not marked" : l.status }, { label: "Hiring Location", value: (l) => l.location },
          { label: "Role", value: (l) => l.job_role ?? "" }, { label: "Source", value: (l) => l.source ?? "" },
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
            "Hiring Location": l.location, Role: l.job_role, "Calling Status": l.status === "New" ? "" : l.status, "Reason if NO": l.reason,
            "Lead ID": l.code, Recruiter: l.recruiter_name, ...l.custom_fields })) }} />
        </>} />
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
