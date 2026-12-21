"use client";
import { useState } from "react";
import { Check, Plus, UserPlus, X } from "lucide-react";
import { Modal, useAction } from "./client";
import { Badge, Button, Card, Empty, Field, Input, Select, Textarea } from "./ui";
import { addApprovedLead, decideAddition, requestNewLead } from "@/app/actions";
import { fmtDateTime } from "@/lib/format";
import type { LeadAddition, Options } from "@/lib/types";

const STATUS = { pending: "Waiting for an admin", approved: "Approved", rejected: "Rejected", added: "Added to my leads" } as const;
const blank = { name: "", phone: "", email: "", location: "", city: "", state: "", source: "", role: "", note: "" };

// One recruiter's requests, newest first. Approved ones carry the Add to my leads button.
export function AdditionList({ rows, empty }: { rows: LeadAddition[]; empty?: string }) {
  const { run, pending } = useAction();
  if (!rows.length) return empty ? <Empty>{empty}</Empty> : null;
  return (
    <ul className="divide-y divide-slate-100" data-testid="my-additions">
      {rows.map((r) => (
        <li key={r.id} data-addition={r.id} data-status={r.status} className="flex flex-wrap items-center gap-3 py-2 text-sm">
          <div className="min-w-48 flex-1">
            <p className="font-medium">{r.candidate_name} <span className="font-normal text-slate-500">· {r.job_role} · {r.location}</span></p>
            <p className="text-xs text-slate-500">{r.phone}{r.email ? ` · ${r.email}` : ""} · {r.source} · {fmtDateTime(r.created_at)}</p>
            {r.decision_note && <p className="text-xs">Admin note: “{r.decision_note}”</p>}
          </div>
          <Badge>{STATUS[r.status]}</Badge>
          {r.status === "approved" && (
            <Button data-add-lead={r.id} disabled={pending} onClick={() => run(() => addApprovedLead(r.id), "Added to your leads.")}><UserPlus size={15} />Add to my leads</Button>
          )}
        </li>
      ))}
    </ul>
  );
}

// The recruiter's side: ask to add a brand-new candidate, then add them to their own leads once approved.
export function NewCandidates({ rows, options }: { rows: LeadAddition[]; options: Options }) {
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState(blank);
  const { run, pending } = useAction();
  const set = (patch: Partial<typeof blank>) => setForm((f) => ({ ...f, ...patch }));
  const close = () => { setOpen(false); setForm(blank); };
  return (
    <Card title="Add a new candidate" action={<Button data-testid="new-candidate" onClick={() => setOpen(true)}><Plus size={15} />Request new candidate</Button>}>
      <p className="text-xs text-slate-500">New candidates need an admin's approval. Once approved, click <b>Add to my leads</b> and the lead is yours. Your past requests are under Request History.</p>
      <div className="mt-3"><AdditionList rows={rows.filter((r) => r.status === "approved")} /></div>
      {open && (
        <Modal title="Request a new candidate" onClose={close}>
          <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); run(() => requestNewLead(form), "Request sent to the admins.", close); }}>
            <Field label="Candidate name"><Input required value={form.name} onChange={(e) => set({ name: e.target.value })} /></Field>
            <Field label="Phone no."><Input required value={form.phone} onChange={(e) => set({ phone: e.target.value })} /></Field>
            <Field label="Email ID (optional)"><Input type="email" value={form.email} onChange={(e) => set({ email: e.target.value })} /></Field>
            <Field label="Role"><Select required value={form.role} onChange={(e) => set({ role: e.target.value })}><option value="">Choose…</option>{options.role.map((v) => <option key={v}>{v}</option>)}</Select></Field>
            <Field label="Source"><Select required value={form.source} onChange={(e) => set({ source: e.target.value })}><option value="">Choose…</option>{options.source.map((v) => <option key={v}>{v}</option>)}</Select></Field>
            <Field label="Hiring location"><Select required value={form.location} onChange={(e) => set({ location: e.target.value })}><option value="">Choose…</option>{options.location.map((v) => <option key={v}>{v}</option>)}</Select></Field>
            <Field label="City (optional)"><Input value={form.city} onChange={(e) => set({ city: e.target.value })} /></Field>
            <Field label="State (optional)"><Input value={form.state} onChange={(e) => set({ state: e.target.value })} /></Field>
            <Field label="Note for the admin (optional)"><Textarea rows={2} maxLength={500} value={form.note} onChange={(e) => set({ note: e.target.value })} /></Field>
            <Button type="submit" className="w-full" disabled={pending}>Send request</Button>
          </form>
        </Modal>
      )}
    </Card>
  );
}

function Decide({ r }: { r: LeadAddition }) {
  const [open, setOpen] = useState<"" | "approve" | "reject">("");
  const [note, setNote] = useState("");
  const { run, pending } = useAction();
  const close = () => setOpen("");
  return (
    <>
      <div className="flex gap-2">
        <Button className="!px-2 !py-1 !text-xs" data-approve-add={r.id} onClick={() => setOpen("approve")}><Check size={14} />Approve</Button>
        <Button variant="secondary" className="!px-2 !py-1 !text-xs" data-reject-add={r.id} onClick={() => setOpen("reject")}><X size={14} />Reject</Button>
      </div>
      {open && (
        <Modal title={`${open === "approve" ? "Approve" : "Reject"} new candidate`} onClose={close}>
          <p className="mb-3 text-sm"><b>{r.candidate_name}</b> ({r.job_role}), asked by {r.requested_by_name}.</p>
          <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); run(() => decideAddition(r.id, open === "approve", note), open === "approve" ? "Approved. The recruiter can now add it." : "Request rejected.", close); }}>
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

export function AdditionTable({ rows, canDecide, empty }: { rows: LeadAddition[]; canDecide: boolean; empty: string }) {
  if (!rows.length) return <Empty>{empty}</Empty>;
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-left text-sm" data-testid="addition-table">
        <thead className="text-xs uppercase text-slate-500"><tr>
          {["Candidate", "Recruiter", "Role", "Source / location", "Asked", canDecide ? "" : "Decision"].map((h) => <th key={h} className="px-3 py-2 font-medium">{h}</th>)}
        </tr></thead>
        <tbody className="divide-y divide-slate-100">
          {rows.map((r) => (
            <tr key={r.id} data-addition={r.id} data-status={r.status}>
              <td className="px-3 py-2"><p className="font-medium">{r.candidate_name}</p><p className="text-xs text-slate-500">{r.phone}{r.email ? ` · ${r.email}` : ""}</p>{r.note && <p className="text-xs">“{r.note}”</p>}</td>
              <td className="px-3 py-2">{r.requested_by_name}</td>
              <td className="px-3 py-2"><Badge>{r.job_role}</Badge></td>
              <td className="px-3 py-2 text-xs">{r.source}<br />{r.location}</td>
              <td className="whitespace-nowrap px-3 py-2 text-xs">{fmtDateTime(r.created_at)}</td>
              <td className="px-3 py-2">
                {canDecide && r.status === "pending" ? <Decide r={r} /> : (
                  <div className="text-xs"><Badge>{STATUS[r.status]}</Badge>{r.decided_by_name && <div className="mt-1 text-slate-500">by {r.decided_by_name}</div>}
                    {r.decision_note && <div className="mt-1 break-words">“{r.decision_note}”</div>}</div>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
