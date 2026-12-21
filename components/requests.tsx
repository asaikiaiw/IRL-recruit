"use client";
import { useState } from "react";
import { Check, X } from "lucide-react";
import { Modal, useAction } from "./client";
import { Badge, Button, Card, Empty, Field, Input, Select, Textarea } from "./ui";
import { decideRequest, requestEmailChange, requestRoleChange, setLeadEmail } from "@/app/actions";
import { fmtDateTime } from "@/lib/format";
import type { Lead, LeadRequest, Options } from "@/lib/types";

const KIND = { role: "Role change", email: "Email change" } as const;
const STATUS = { pending: "Waiting", approved: "Approved", rejected: "Rejected", used: "Done" } as const;

function Detail({ r }: { r: LeadRequest }) {
  return r.kind === "role"
    ? <>{r.current_value || "—"} → <b>{r.final_value || r.requested_value}</b></>
    : <>{r.status === "used" ? <>{r.current_value || "—"} → <b>{r.final_value}</b></> : <>Wants to update the email{r.current_value ? ` (now ${r.current_value})` : ""}</>}</>;
}

// What an Admin sees: approve or reject. A role request can be approved with a different role.
export function RequestActions({ r, roles }: { r: LeadRequest; roles: string[] }) {
  const [open, setOpen] = useState<"" | "approve" | "reject">("");
  const [role, setRole] = useState(r.requested_value ?? "");
  const [note, setNote] = useState("");
  const { run, pending } = useAction();
  const close = () => setOpen("");
  return (
    <>
      <div className="flex gap-2">
        <Button className="!px-2 !py-1 !text-xs" data-approve={r.id} onClick={() => setOpen("approve")}><Check size={14} />{r.kind === "email" ? "Allow" : "Approve"}</Button>
        <Button variant="secondary" className="!px-2 !py-1 !text-xs" data-reject={r.id} onClick={() => setOpen("reject")}><X size={14} />Reject</Button>
      </div>
      {open && (
        <Modal title={`${open === "approve" ? (r.kind === "email" ? "Allow" : "Approve") : "Reject"} ${KIND[r.kind].toLowerCase()}`} onClose={close}>
          <p className="mb-3 text-sm"><b>{r.code}</b> {r.candidate_name}, asked by {r.requested_by_name}.<br /><span className="text-slate-500">Reason: {r.reason}</span></p>
          <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); run(() => decideRequest(r.id, open === "approve", note, role),
            open === "approve" ? (r.kind === "email" ? "Email change allowed." : "Role updated.") : "Request rejected.", close); }}>
            {open === "approve" && r.kind === "role" && (
              <Field label="Role to set (change it if needed)">
                <Select value={role} onChange={(e) => setRole(e.target.value)}>
                  {[...new Set([r.requested_value ?? "", ...roles])].filter(Boolean).map((v) => <option key={v}>{v}</option>)}
                </Select>
              </Field>
            )}
            {open === "approve" && r.kind === "email" && <p className="text-sm text-slate-600">The recruiter will then be able to type the new email once.</p>}
            <Field label="Note to the recruiter (optional)"><Textarea rows={2} maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} /></Field>
            <div className="flex justify-end gap-2">
              <Button type="button" variant="secondary" onClick={close}>Cancel</Button>
              <Button type="submit" variant={open === "reject" ? "danger" : "primary"} disabled={pending}>{open === "approve" ? "Confirm" : "Reject"}</Button>
            </div>
          </form>
        </Modal>
      )}
    </>
  );
}

export function RequestTable({ rows, roles, canDecide, empty }: { rows: LeadRequest[]; roles: string[]; canDecide: boolean; empty: string }) {
  if (!rows.length) return <Empty>{empty}</Empty>;
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-left text-sm" data-testid="request-table">
        <thead className="text-xs uppercase text-slate-500"><tr>
          {["Lead", "Recruiter", "Request", "Reason", "Asked", canDecide ? "" : "Decision"].map((h) => <th key={h} className="px-3 py-2 font-medium">{h}</th>)}
        </tr></thead>
        <tbody className="divide-y divide-slate-100">
          {rows.map((r) => (
            <tr key={r.id} data-request={r.id} data-kind={r.kind} data-status={r.status}>
              <td className="px-3 py-2"><a className="font-medium text-blue-600 hover:underline" href={`/leads/${r.lead_id}`}>{r.code}</a><div className="text-xs text-slate-500">{r.candidate_name}</div></td>
              <td className="px-3 py-2">{r.requested_by_name}</td>
              <td className="px-3 py-2"><Badge>{KIND[r.kind]}</Badge><div className="mt-1 text-xs"><Detail r={r} /></div></td>
              <td className="max-w-64 break-words px-3 py-2">{r.reason}</td>
              <td className="whitespace-nowrap px-3 py-2 text-xs">{fmtDateTime(r.created_at)}</td>
              <td className="px-3 py-2">
                {canDecide && r.status === "pending" ? <RequestActions r={r} roles={roles} /> : (
                  <div className="text-xs"><Badge>{STATUS[r.status]}</Badge>
                    {r.decided_by_name && <div className="mt-1 text-slate-500">by {r.decided_by_name}</div>}
                    {r.decision_note && <div className="mt-1 break-words">“{r.decision_note}”</div>}
                  </div>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

// The recruiter's side on a lead: ask for a role change, ask to edit the email, and type it once allowed.
export function RecruiterRequests({ lead, options, requests }: { lead: Lead; options: Options; requests: LeadRequest[] }) {
  const [open, setOpen] = useState<"" | "role" | "email" | "type">("");
  const [role, setRole] = useState("");
  const [reason, setReason] = useState("");
  const [email, setEmail] = useState("");
  const { run, pending } = useAction();
  const close = () => { setOpen(""); setReason(""); setRole(""); setEmail(""); };
  const pendingRole = requests.some((r) => r.kind === "role" && r.status === "pending");
  const emailAsk = requests.find((r) => r.kind === "email" && (r.status === "pending" || r.status === "approved"));
  return (
    <Card title="Role and email changes">
      <p className="mb-3 text-xs text-slate-500">You cannot change these directly. Ask an Admin, who will review it.</p>
      <div className="flex flex-wrap gap-2">
        <Button variant="secondary" disabled={pendingRole} data-testid="ask-role" onClick={() => setOpen("role")}>{pendingRole ? "Role request waiting" : "Request role change"}</Button>
        {emailAsk?.status === "approved"
          ? <Button data-testid="type-email" onClick={() => setOpen("type")}>Update email</Button>
          : <Button variant="secondary" disabled={emailAsk?.status === "pending"} data-testid="ask-email" onClick={() => setOpen("email")}>{emailAsk ? "Email request waiting" : "Request email change"}</Button>}
      </div>
      {requests.length > 0 && (
        <ul className="mt-4 space-y-2 text-sm" data-testid="my-requests">
          {requests.map((r) => (
            <li key={r.id} className="rounded-lg border border-slate-200 p-2">
              <div className="flex items-center justify-between gap-2"><span className="font-medium">{KIND[r.kind]}</span><Badge>{r.status === "approved" && r.kind === "email" ? "Allowed" : STATUS[r.status]}</Badge></div>
              <div className="text-xs text-slate-600"><Detail r={r} /></div>
              {r.decision_note && <div className="mt-1 text-xs">Admin note: “{r.decision_note}”</div>}
            </li>
          ))}
        </ul>
      )}
      {open === "role" && (
        <Modal title="Request a role change" onClose={close}>
          <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); run(() => requestRoleChange(lead.id, role, reason), "Request sent to the admins.", close); }}>
            <Field label="Current role"><Input disabled value={lead.job_role ?? "—"} /></Field>
            <Field label="Role you want"><Select required value={role} onChange={(e) => setRole(e.target.value)}>
              <option value="">Choose…</option>{options.role.filter((v) => v !== lead.job_role).map((v) => <option key={v}>{v}</option>)}</Select></Field>
            <Field label="Why?"><Textarea required rows={3} maxLength={500} value={reason} onChange={(e) => setReason(e.target.value)} /></Field>
            <Button type="submit" className="w-full" disabled={pending}>Send request</Button>
          </form>
        </Modal>
      )}
      {open === "email" && (
        <Modal title="Ask to change the email" onClose={close}>
          <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); run(() => requestEmailChange(lead.id, reason), "Request sent to the admins.", close); }}>
            <p className="text-sm text-slate-600">Once an admin allows it, you can type the new email for this lead.</p>
            <Field label="Why?"><Textarea required rows={3} maxLength={500} value={reason} onChange={(e) => setReason(e.target.value)} /></Field>
            <Button type="submit" className="w-full" disabled={pending}>Send request</Button>
          </form>
        </Modal>
      )}
      {open === "type" && (
        <Modal title="Update the email" onClose={close}>
          <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); run(() => setLeadEmail(lead.id, email), "Email updated.", close); }}>
            <Field label="Current email"><Input disabled value={lead.email ?? "—"} /></Field>
            <Field label="New email"><Input type="email" required autoFocus value={email} onChange={(e) => setEmail(e.target.value)} /></Field>
            <p className="text-xs text-slate-500">This permission works once.</p>
            <Button type="submit" className="w-full" disabled={pending}>Save email</Button>
          </form>
        </Modal>
      )}
    </Card>
  );
}
