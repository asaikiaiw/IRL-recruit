"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Check, Trash2, X } from "lucide-react";
import { Modal, useAction, useToast } from "./client";
import { Badge, Button, Empty, Field, Textarea } from "./ui";
import { decideDeletion, decideDeletions, deleteLead, deleteLeads, requestLeadDeletion, requestLeadsDeletion } from "@/app/actions";
import { fmtDateTime } from "@/lib/format";
import type { Lead, LeadDeletion } from "@/lib/types";

// Super Admin deletes straight away; an Admin sends a request that the Super Admin decides.
export function DeleteLeadButton({ lead, superAdmin, pendingRequest }: { lead: Lead; superAdmin: boolean; pendingRequest: boolean }) {
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("");
  const { run, pending } = useAction();
  const router = useRouter();
  if (!superAdmin && pendingRequest) return <Button variant="secondary" disabled>Deletion request waiting</Button>;
  const close = () => { setOpen(false); setReason(""); };
  return (
    <>
      <Button variant={superAdmin ? "danger" : "secondary"} data-testid="delete-lead" onClick={() => setOpen(true)}>
        <Trash2 size={15} />{superAdmin ? "Delete lead" : "Request deletion"}
      </Button>
      {open && (
        <Modal title={superAdmin ? "Delete this lead?" : "Request deletion of this lead"} onClose={close}>
          <p className="mb-3 text-sm">
            <b>{lead.code}</b> {lead.candidate_name}.{" "}
            {superAdmin ? "The lead, its feedback history and its assignment history are removed for good. The deletion is kept in Activity Logs."
              : "The Super Admin will review this. The lead is deleted only if they approve."}
          </p>
          <form className="space-y-3" onSubmit={(e) => { e.preventDefault();
            run(() => superAdmin ? deleteLead(lead.id, reason) : requestLeadDeletion(lead.id, reason),
              superAdmin ? "Lead deleted." : "Request sent to the Super Admin.", () => { close(); if (superAdmin) router.replace("/leads"); }); }}>
            <Field label={superAdmin ? "Reason (optional)" : "Why should it be deleted?"}>
              <Textarea required={!superAdmin} rows={3} maxLength={500} value={reason} onChange={(e) => setReason(e.target.value)} />
            </Field>
            <div className="flex justify-end gap-2">
              <Button type="button" variant="secondary" onClick={close}>Cancel</Button>
              <Button type="submit" variant={superAdmin ? "danger" : "primary"} disabled={pending}>{superAdmin ? "Delete lead" : "Send request"}</Button>
            </div>
          </form>
        </Modal>
      )}
    </>
  );
}

// Many leads at once, from the ticked rows of the Lead Management table.
export function BulkDeleteButton({ leads, superAdmin, onDone }: { leads: Lead[]; superAdmin: boolean; onDone: () => void }) {
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("");
  const { run, pending } = useAction();
  const toast = useToast();
  const close = () => { setOpen(false); setReason(""); };
  const ids = leads.map((l) => l.id);
  return (
    <>
      <Button variant={superAdmin ? "danger" : "secondary"} data-testid="bulk-delete" onClick={() => setOpen(true)}>
        <Trash2 size={15} />{superAdmin ? "Delete" : "Request deletion of"} {leads.length}
      </Button>
      {open && (
        <Modal title={superAdmin ? `Delete ${leads.length} lead(s)?` : `Request deletion of ${leads.length} lead(s)`} onClose={close}>
          <p className="mb-3 text-sm">
            {superAdmin ? "These leads, with their feedback history and assignment history, are removed for good. Each deletion is kept in Activity Logs."
              : "The Super Admin will review these. A lead is deleted only if they approve it."}
          </p>
          <ul className="mb-3 max-h-32 overflow-y-auto rounded-lg border border-slate-200 p-2 text-xs">
            {leads.slice(0, 50).map((l) => <li key={l.id}><b>{l.code}</b> {l.candidate_name}</li>)}
            {leads.length > 50 && <li className="text-slate-500">and {leads.length - 50} more</li>}
          </ul>
          <form className="space-y-3" onSubmit={(e) => { e.preventDefault();
            run(() => superAdmin ? deleteLeads(ids, reason) : requestLeadsDeletion(ids, reason), null,
              (r) => { toast(superAdmin ? `Deleted ${(r as { n: number }).n} lead(s).` : `Sent ${(r as { n: number }).n} deletion request(s) to the Super Admin.`); close(); onDone(); }); }}>
            <Field label={superAdmin ? "Reason (optional)" : "Why should they be deleted?"}>
              <Textarea required={!superAdmin} rows={3} maxLength={500} value={reason} onChange={(e) => setReason(e.target.value)} />
            </Field>
            <div className="flex justify-end gap-2">
              <Button type="button" variant="secondary" onClick={close}>Cancel</Button>
              <Button type="submit" variant={superAdmin ? "danger" : "primary"} disabled={pending}>{superAdmin ? `Delete ${leads.length}` : "Send request"}</Button>
            </div>
          </form>
        </Modal>
      )}
    </>
  );
}

// The Super Admin decides every waiting request at once.
export function DecideAll({ ids }: { ids: string[] }) {
  const [open, setOpen] = useState<"" | "approve" | "reject">("");
  const [note, setNote] = useState("");
  const { run, pending } = useAction();
  const close = () => setOpen("");
  return (
    <>
      <div className="mb-3 flex gap-2">
        <Button variant="danger" data-testid="approve-all" onClick={() => setOpen("approve")}><Check size={14} />Approve and delete all {ids.length}</Button>
        <Button variant="secondary" data-testid="reject-all" onClick={() => setOpen("reject")}><X size={14} />Reject all {ids.length}</Button>
      </div>
      {open && (
        <Modal title={open === "approve" ? `Delete ${ids.length} leads?` : `Reject ${ids.length} requests?`} onClose={close}>
          {open === "approve" && <p className="mb-3 text-sm font-medium text-red-700">This deletes all the waiting leads and their history for good.</p>}
          <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); run(() => decideDeletions(ids, open === "approve", note), open === "approve" ? "Leads deleted." : "Requests rejected.", close); }}>
            <Field label="Note to the admin (optional)"><Textarea rows={2} maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} /></Field>
            <div className="flex justify-end gap-2">
              <Button type="button" variant="secondary" onClick={close}>Cancel</Button>
              <Button type="submit" variant={open === "approve" ? "danger" : "primary"} disabled={pending}>{open === "approve" ? "Delete all" : "Reject all"}</Button>
            </div>
          </form>
        </Modal>
      )}
    </>
  );
}

const STATUS = { pending: "Waiting", approved: "Approved, lead deleted", rejected: "Rejected" } as const;

function Decide({ r }: { r: LeadDeletion }) {
  const [open, setOpen] = useState<"" | "approve" | "reject">("");
  const [note, setNote] = useState("");
  const { run, pending } = useAction();
  const close = () => setOpen("");
  return (
    <>
      <div className="flex gap-2">
        <Button variant="danger" className="!px-2 !py-1 !text-xs" data-approve-del={r.id} onClick={() => setOpen("approve")}><Check size={14} />Approve and delete</Button>
        <Button variant="secondary" className="!px-2 !py-1 !text-xs" data-reject-del={r.id} onClick={() => setOpen("reject")}><X size={14} />Reject</Button>
      </div>
      {open && (
        <Modal title={open === "approve" ? "Approve and delete the lead" : "Reject deletion"} onClose={close}>
          <p className="mb-3 text-sm"><b>{r.lead_code}</b> {r.candidate_name}, asked by {r.requested_by_name}.<br />
            <span className="text-slate-500">Reason: {r.reason}</span></p>
          {open === "approve" && <p className="mb-3 text-sm font-medium text-red-700">This deletes the lead and its history for good.</p>}
          <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); run(() => decideDeletion(r.id, open === "approve", note), open === "approve" ? "Lead deleted." : "Request rejected.", close); }}>
            <Field label="Note to the admin (optional)"><Textarea rows={2} maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} /></Field>
            <div className="flex justify-end gap-2">
              <Button type="button" variant="secondary" onClick={close}>Cancel</Button>
              <Button type="submit" variant={open === "approve" ? "danger" : "primary"} disabled={pending}>{open === "approve" ? "Delete lead" : "Reject"}</Button>
            </div>
          </form>
        </Modal>
      )}
    </>
  );
}

export function DeletionTable({ rows, canDecide, empty }: { rows: LeadDeletion[]; canDecide: boolean; empty: string }) {
  if (!rows.length) return <Empty>{empty}</Empty>;
  const waiting = rows.filter((r) => r.status === "pending").map((r) => r.id);
  return (
    <div className="overflow-x-auto">
      {canDecide && waiting.length > 1 && <DecideAll ids={waiting} />}
      <table className="w-full text-left text-sm" data-testid="deletion-table">
        <thead className="text-xs uppercase text-slate-500"><tr>
          {["Lead", "Asked by", "Reason", "Asked", canDecide ? "" : "Decision"].map((h) => <th key={h} className="px-3 py-2 font-medium">{h}</th>)}
        </tr></thead>
        <tbody className="divide-y divide-slate-100">
          {rows.map((r) => (
            <tr key={r.id} data-deletion={r.id} data-status={r.status}>
              <td className="px-3 py-2"><p className="font-medium">{r.lead_code}</p><p className="text-xs text-slate-500">{r.candidate_name} · {r.phone}</p></td>
              <td className="px-3 py-2">{r.requested_by_name}</td>
              <td className="max-w-64 break-words px-3 py-2">{r.reason}</td>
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
