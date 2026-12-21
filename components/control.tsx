"use client";
import { useState } from "react";
import { Pencil, Trash2 } from "lucide-react";
import { Modal, useAction } from "./client";
import { StatusManager } from "./statuses";
import { Badge, Button, Card, Empty, Field, Input, Select } from "./ui";
import { addReason, addRole, addShift, addSource, removeReason, removeSource, removeRole, removeShift, renameRole, setRoleShift } from "@/app/actions";
import type { Options } from "@/lib/types";

const TABS = [["status", "Calling statuses"], ["role", "Roles"], ["shift", "Shifts"], ["reason", "Reasons"], ["source", "Sources"]] as const;
type Tab = (typeof TABS)[number][0];

export function ControlCentral({ options, statusUsed, roleUsed }: {
  options: Options; statusUsed: Record<string, number>; roleUsed: Record<string, number>;
}) {
  const [tab, setTab] = useState<Tab>("status");
  return (
    <div>
      <div role="tablist" className="mb-4 flex gap-1 border-b border-slate-200">
        {TABS.map(([id, label]) => (
          <button key={id} role="tab" aria-selected={tab === id} onClick={() => setTab(id)}
            className={`-mb-px border-b-2 px-4 py-2 text-sm font-medium ${tab === id ? "border-blue-600 text-blue-700" : "border-transparent text-slate-500 hover:text-slate-800"}`}>
            {label}
          </button>
        ))}
      </div>
      {tab === "status" && <StatusManager statuses={options.calling_status} used={statusUsed} />}
      {tab === "role" && <RoleManager options={options} used={roleUsed} />}
      {tab === "reason" && <ReasonManager options={options} />}
      {tab === "source" && <SourceManager options={options} />}
      {tab === "shift" && <ShiftManager options={options} />}
    </div>
  );
}

function RoleManager({ options, used }: { options: Options; used: Record<string, number> }) {
  const [name, setName] = useState("");
  const [shift, setShift] = useState("");
  const [renaming, setRenaming] = useState<string | null>(null);
  const [newName, setNewName] = useState("");
  const [deleting, setDeleting] = useState<string | null>(null);
  const [moveTo, setMoveTo] = useState("");
  const { run, pending } = useAction();
  const shiftOptions = options.shift.map((s) => <option key={s} value={s}>{s}</option>);
  const shiftOf = (role: string) => options.role_shifts[role] ?? "";

  return (
    <div className="max-w-3xl space-y-4">
      <Card title="Add a role">
        <form className="flex flex-wrap items-end gap-3"
          onSubmit={(e) => { e.preventDefault(); run(() => addRole(name, shift), "Role added.", () => { setName(""); setShift(""); }); }}>
          <div className="min-w-48 flex-1"><Field label="Role name"><Input required maxLength={80} value={name} onChange={(e) => setName(e.target.value)} /></Field></div>
          <div className="w-52"><Field label="Shift">
            <Select value={shift} onChange={(e) => setShift(e.target.value)}><option value="">No shift</option>{shiftOptions}</Select>
          </Field></div>
          <Button type="submit" disabled={pending}>Add role</Button>
        </form>
      </Card>
      <Card title="Roles and their shift">
        {!options.role.length ? <Empty>No roles yet. Add one above, or upload a lead sheet.</Empty> : (
          <ul className="divide-y divide-slate-100">
            {options.role.map((r) => (
              <li key={r} data-role={r} className="flex flex-wrap items-center gap-3 py-2 text-sm">
                <span className="min-w-40 flex-1"><b className="font-medium">{r}</b> <span className="text-xs text-slate-500">{used[r] ? `${used[r]} lead(s)` : "no leads yet"}</span></span>
                <Select aria-label={`Shift for ${r}`} className="!w-48" value={shiftOf(r)} disabled={pending}
                  onChange={(e) => run(() => setRoleShift(r, e.target.value), "Shift saved.")}>
                  <option value="">No shift</option>{shiftOptions}
                </Select>
                <Button variant="ghost" aria-label={`Rename ${r}`} title="Rename" disabled={pending} onClick={() => { setNewName(r); setRenaming(r); }}><Pencil size={15} /></Button>
                <Button variant="ghost" aria-label={`Remove ${r}`} title="Remove" disabled={pending}
                  onClick={() => { if (used[r]) { setMoveTo(""); setDeleting(r); } else run(() => removeRole(r), "Role removed."); }}><Trash2 size={15} className="text-red-600" /></Button>
              </li>
            ))}
          </ul>
        )}
        <p className="mt-3 text-xs text-slate-500">
          {options.shift.length ? "A lead's shift follows its role, so changing a role's shift updates every lead with that role."
            : "Add shifts on the Shifts tab first, then choose one for each role here."}
        </p>
      </Card>

      {renaming && (
        <Modal title={`Rename "${renaming}"`} onClose={() => setRenaming(null)}>
          <form onSubmit={(e) => { e.preventDefault(); run(() => renameRole(renaming, newName), "Role renamed.", () => setRenaming(null)); }}>
            <Field label="New name"><Input autoFocus required maxLength={80} value={newName} onChange={(e) => setNewName(e.target.value)} /></Field>
            <p className="mt-2 text-xs text-slate-500">Leads with this role are renamed too.</p>
            <div className="mt-4 flex justify-end gap-2">
              <Button type="button" variant="secondary" onClick={() => setRenaming(null)}>Cancel</Button>
              <Button type="submit" disabled={pending}>Save</Button>
            </div>
          </form>
        </Modal>
      )}
      {deleting && (
        <Modal title={`Delete "${deleting}"?`} onClose={() => setDeleting(null)}>
          <p className="mb-3 text-sm">{used[deleting]} lead(s) have this role.</p>
          <Field label="Change those leads to">
            <Select value={moveTo} onChange={(e) => setMoveTo(e.target.value)}>
              <option value="">No role</option>
              {options.role.filter((r) => r !== deleting).map((r) => <option key={r}>{r}</option>)}
            </Select>
          </Field>
          <div className="mt-4 flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setDeleting(null)}>Cancel</Button>
            <Button variant="danger" disabled={pending} onClick={() => run(() => removeRole(deleting, moveTo), "Role removed.", () => setDeleting(null))}>Delete role</Button>
          </div>
        </Modal>
      )}
    </div>
  );
}

function ReasonManager({ options }: { options: Options }) {
  const [name, setName] = useState("");
  const { run, pending } = useAction();
  return (
    <div className="max-w-2xl space-y-4">
      <Card title="Add a reason">
        <form className="flex flex-wrap items-end gap-3" onSubmit={(e) => { e.preventDefault(); run(() => addReason(name), "Reason added.", () => setName("")); }}>
          <div className="min-w-48 flex-1"><Field label="Reason if NO"><Input required maxLength={300} value={name} onChange={(e) => setName(e.target.value)} /></Field></div>
          <Button type="submit" disabled={pending}>Add reason</Button>
        </form>
      </Card>
      <Card title="Current reasons">
        {!options.reason.length ? <Empty>No reasons yet. Until you add some, recruiters type the reason themselves.</Empty> : (
          <ul className="divide-y divide-slate-100">
            {options.reason.map((r) => (
              <li key={r} data-reason={r} className="flex items-center gap-3 py-2 text-sm">
                <span className="flex-1">{r}</span>
                <Button variant="ghost" aria-label={`Remove ${r}`} title="Remove" disabled={pending} onClick={() => run(() => removeReason(r), "Reason removed.")}><Trash2 size={15} className="text-red-600" /></Button>
              </li>
            ))}
          </ul>
        )}
        <p className="mt-3 text-xs text-slate-500">Reasons already saved on leads stay as they are when removed from this list.</p>
      </Card>
    </div>
  );
}

function ShiftManager({ options }: { options: Options }) {
  const [name, setName] = useState("");
  const { run, pending } = useAction();
  const rolesIn = (s: string) => options.role.filter((r) => options.role_shifts[r] === s);
  return (
    <div className="max-w-2xl space-y-4">
      <Card title="Add a shift">
        <form className="flex flex-wrap items-end gap-3" onSubmit={(e) => { e.preventDefault(); run(() => addShift(name), "Shift added.", () => setName("")); }}>
          <div className="min-w-48 flex-1"><Field label="Shift name"><Input required maxLength={60} placeholder="e.g. Morning (9am–6pm)" value={name} onChange={(e) => setName(e.target.value)} /></Field></div>
          <Button type="submit" disabled={pending}>Add shift</Button>
        </form>
      </Card>
      <Card title="Current shifts">
        {!options.shift.length ? <Empty>No shifts yet. Add the first one above.</Empty> : (
          <ul className="divide-y divide-slate-100">
            {options.shift.map((s) => (
              <li key={s} data-shift={s} className="flex flex-wrap items-center gap-3 py-2 text-sm">
                <span className="flex-1"><Badge>{s}</Badge> <span className="text-xs text-slate-500">{rolesIn(s).length ? rolesIn(s).join(", ") : "no roles"}</span></span>
                <Button variant="ghost" aria-label={`Remove ${s}`} title="Remove" disabled={pending} onClick={() => run(() => removeShift(s), "Shift removed.")}><Trash2 size={15} className="text-red-600" /></Button>
              </li>
            ))}
          </ul>
        )}
        <p className="mt-3 text-xs text-slate-500">Removing a shift leaves its roles with no shift. Assign shifts to roles on the Roles tab.</p>
      </Card>
    </div>
  );
}

function SourceManager({ options }: { options: Options }) {
  const [name, setName] = useState("");
  const { run, pending } = useAction();
  return (
    <div className="max-w-2xl space-y-4">
      <Card title="Add a source">
        <form className="flex flex-wrap items-end gap-3" onSubmit={(e) => { e.preventDefault(); run(() => addSource(name), "Source added.", () => setName("")); }}>
          <div className="min-w-48 flex-1"><Field label="Source"><Input required maxLength={80} value={name} onChange={(e) => setName(e.target.value)} /></Field></div>
          <Button type="submit" disabled={pending}>Add source</Button>
        </form>
      </Card>
      <Card title="Current sources">
        {!options.source.length ? <Empty>No sources yet. Add the first one above.</Empty> : (
          <ul className="divide-y divide-slate-100">
            {options.source.map((s) => (
              <li key={s} data-source={s} className="flex items-center gap-3 py-2 text-sm">
                <span className="flex-1">{s}</span>
                <Button variant="ghost" aria-label={`Remove ${s}`} title="Remove" disabled={pending} onClick={() => run(() => removeSource(s), "Source removed.")}><Trash2 size={15} className="text-red-600" /></Button>
              </li>
            ))}
          </ul>
        )}
        <p className="mt-3 text-xs text-slate-500">Source is a dropdown everywhere, including when a recruiter requests a new candidate. Leads keep their saved source if it is removed here. Uploading a sheet replaces this list with the sheet's.</p>
      </Card>
    </div>
  );
}
