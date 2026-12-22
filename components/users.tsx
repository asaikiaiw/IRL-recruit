"use client";
import Link from "next/link";
import { useState } from "react";
import { Eye, KeyRound, Pencil, Plus, Power, Trash2, Users } from "lucide-react";
import { DataTable, Modal, useAction, useToast } from "./client";
import { Avatar } from "./avatar";
import { BulkAdd } from "./bulk-users";
import { Badge, Button, Field, Input, PageHeader, Select } from "./ui";
import { deleteUser, saveUser, setUserStatus, resetUserPassword, type UserInput } from "@/app/actions";
import { fmtDate, fmtDateTime } from "@/lib/format";
import { ROLE_LABEL, rolesLabel, type Role, type User } from "@/lib/types";

const blank: UserInput = { name: "", email: "", phone: "", role: "recruiter", extra_role: "" };

export function UsersClient({ users, meId, isSuper }: { users: User[]; meId: string; isSuper: boolean }) {
  const [form, setForm] = useState<UserInput | null>(null);
  const [bulk, setBulk] = useState(false);
  const [toggle, setToggle] = useState<User | null>(null);
  const [removing, setRemoving] = useState<User | null>(null);
  const [tempPw, setTempPw] = useState<{ name: string; password: string } | null>(null);
  const { run, pending } = useAction();
  const toast = useToast();
  // Admins cannot change anyone who also holds an admin role.
  const locked = (u: User) => !isSuper && u.roles.some((r) => r === "admin" || r === "super_admin");
  const edit = (u: User) => setForm({
    id: u.id, name: u.name, email: u.email, phone: u.phone ?? "",
    role: u.role, extra_role: u.roles[1] ?? "",
  });
  const noun = "User";
  // Admins can never hand out Admin or Super Admin access.
  const grantable: Role[] = isSuper ? (Object.keys(ROLE_LABEL) as Role[]) : ["recruiter", "interviewer"];
  const set = (patch: Partial<UserInput>) => setForm((f) => ({ ...f!, ...patch }));

  return (
    <>
      <PageHeader title={isSuper ? "User Management" : "Team"} subtitle={isSuper ? "All accounts on the platform" : "All recruiters and interviewers"}>
        <Button variant="secondary" onClick={() => setBulk(true)}><Users size={15} />Bulk add</Button>
        <Button onClick={() => setForm(blank)}><Plus size={15} />Add {noun}</Button>
      </PageHeader>
      <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
        <DataTable rows={users} rowKey={(u) => u.id}
          filters={[{ label: "Role", value: (u: User) => rolesLabel(u.roles) }, { label: "Status", value: (u) => u.status }]}
          empty={`No ${noun.toLowerCase()}s yet.`}
          columns={[
            { label: "Name", value: (u) => u.name, render: (u) => <Link className="flex items-center gap-2 font-medium text-blue-700 hover:underline" href={`/users/${u.id}`}><Avatar name={u.name} src={u.avatar} size={28} />{u.name}</Link> },
            { label: "Email", value: (u) => u.email },
            { label: "Role", value: (u) => rolesLabel(u.roles) },
            { label: "Account Status", value: (u) => u.status, render: (u) => <Badge>{u.status}</Badge> },
            { label: "Date Created", value: (u) => u.created_at, render: (u) => fmtDate(u.created_at) },
            { label: "Last Login", value: (u) => u.last_login, render: (u) => fmtDateTime(u.last_login) },
            { label: "Actions", value: () => null, render: (u) => (
              <span className="flex gap-1">
                <Link aria-label={`View ${u.name}`} title="View profile" href={`/users/${u.id}`} className="rounded-lg p-2 text-blue-700 hover:bg-blue-50"><Eye size={15} /></Link>
                {!locked(u) && <Button variant="ghost" aria-label={`Edit ${u.name}`} title="Edit" onClick={() => edit(u)}><Pencil size={15} /></Button>}
                {!locked(u) && (
                  <Button variant="ghost" aria-label={`Reset ${u.name}'s password`} title="Reset password"
                    onClick={() => run(() => resetUserPassword(u.id), null, (pw) => setTempPw({ name: u.name, password: pw }))}><KeyRound size={15} /></Button>
                )}
                {u.id !== meId && !locked(u) && (
                  <Button variant="ghost" aria-label={`${u.status === "active" ? "Deactivate" : "Activate"} ${u.name}`} title={u.status === "active" ? "Deactivate" : "Activate"} onClick={() => setToggle(u)}><Power size={15} className={u.status === "active" ? "text-red-600" : "text-green-600"} /></Button>
                )}
                {isSuper && u.id !== meId && (
                  <Button variant="ghost" aria-label={`Delete ${u.name}`} title="Delete user" onClick={() => setRemoving(u)}><Trash2 size={15} className="text-red-600" /></Button>
                )}
              </span>
            ) },
          ]} />
      </div>

      {bulk && <BulkAdd users={users} roles={grantable} onClose={() => setBulk(false)} />}

      {form && (
        <Modal title={form.id ? `Edit ${noun}` : `Add ${noun}`} onClose={() => setForm(null)}>
          <form className="space-y-3" onSubmit={(e) => {
            e.preventDefault();
            run(() => saveUser(form), form.id ? "Account updated." : "Account created.", (temp) => {
              if (temp) setTempPw({ name: form.name, password: temp });
              setForm(null);
            });
          }}>
            <Field label="Full name"><Input required value={form.name} onChange={(e) => set({ name: e.target.value })} /></Field>
            <Field label="Email (used to sign in)"><Input required type="email" value={form.email} onChange={(e) => set({ email: e.target.value })} /></Field>
            <Field label="Role">
              <Select value={form.role} disabled={form.id === meId} onChange={(e) => set({ role: e.target.value as Role, extra_role: e.target.value === form.extra_role ? "" : form.extra_role })}>
                {grantable.map((r) => <option key={r} value={r}>{ROLE_LABEL[r]}</option>)}
              </Select>
            </Field>
            <Field label="Second role (optional)">
              <Select value={form.extra_role} onChange={(e) => set({ extra_role: e.target.value as Role | "" })}>
                <option value="">None</option>
                {grantable.filter((r) => r !== form.role).map((r) => <option key={r} value={r}>{ROLE_LABEL[r]}</option>)}
              </Select>
            </Field>
            {!form.id && <p className="text-xs text-slate-500">They sign in with this email. A temporary password is generated — you'll see it once, to hand over yourself.</p>}
            <div className="flex justify-end gap-2 pt-2">
              <Button variant="secondary" onClick={() => setForm(null)}>Cancel</Button>
              <Button type="submit" disabled={pending}>{pending ? "Saving…" : "Save"}</Button>
            </div>
          </form>
        </Modal>
      )}
      {toggle && (
        <Modal title={`${toggle.status === "active" ? "Deactivate" : "Activate"} ${toggle.name}?`} onClose={() => setToggle(null)}>
          <p className="mb-4 text-sm">{toggle.status === "active" ? "They will be signed out and unable to log in. Their leads stay with them until you reassign them." : "They will be able to log in again."}</p>
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setToggle(null)}>Cancel</Button>
            <Button variant={toggle.status === "active" ? "danger" : "primary"} disabled={pending}
              onClick={() => run(() => setUserStatus(toggle.id, toggle.status === "active" ? "inactive" : "active"), "Account status updated.", () => setToggle(null))}>Confirm</Button>
          </div>
        </Modal>
      )}
      {removing && (
        <Modal title={`Delete ${removing.name}?`} onClose={() => setRemoving(null)}>
          <p className="mb-2 text-sm">This permanently removes the account ({removing.email}). They can no longer sign in.</p>
          <p className="mb-4 text-sm text-slate-600">Any leads assigned to them become unassigned and go back to the pool. Their past work stays, shown as “Deleted user”. To only stop them signing in, deactivate them instead.</p>
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setRemoving(null)}>Cancel</Button>
            <Button variant="danger" disabled={pending} data-testid="confirm-delete-user" onClick={() => run(() => deleteUser(removing.id), "User deleted.", () => setRemoving(null))}>Delete user</Button>
          </div>
        </Modal>
      )}
      {tempPw && (
        <Modal title={`Password for ${tempPw.name}`} onClose={() => setTempPw(null)}>
          <p className="mb-3 text-sm text-slate-600">
            Shown once. Share it with {tempPw.name} directly — there is no email sign-up here. They should change it after signing in.
          </p>
          <div className="flex items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 p-3">
            <code className="flex-1 select-all break-all font-mono text-sm">{tempPw.password}</code>
            <Button variant="secondary" onClick={() => { navigator.clipboard.writeText(tempPw.password); toast("Copied."); }}>Copy</Button>
          </div>
          <div className="mt-4 flex justify-end"><Button onClick={() => setTempPw(null)}>Done</Button></div>
        </Modal>
      )}
    </>
  );
}