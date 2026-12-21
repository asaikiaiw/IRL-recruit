"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { useAction, useToast } from "./client";
import { Button, Field, Input, Select, Textarea } from "./ui";
import { login, changePassword, reassignLeads, assignLeads, saveSettings, updateLeadStatus, updateLeadDetails, updateProfile } from "@/app/actions";
import { OUTCOMES, type Lead, type Options, type User } from "@/lib/types";

export function LoginForm({ demo }: { demo: [string, string, string][] }) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const { run, pending } = useAction();
  const router = useRouter();
  return (
    <>
      <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); run(() => login(email, password), null, () => router.replace("/dashboard")); }}>
        <Field label="Email"><Input type="email" required autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} /></Field>
        <Field label="Password"><Input type="password" required autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} /></Field>
        <Button type="submit" disabled={pending} className="w-full">{pending ? "Signing in…" : "Sign in"}</Button>
      </form>
      {demo.length > 0 && (
        <div className="mt-6 border-t border-slate-200 pt-4">
          <p className="mb-2 text-xs text-slate-500">Demo accounts. Click to fill in:</p>
          <div className="flex flex-wrap gap-1.5">
            {demo.map(([label, mail, pass]) => (
              <Button key={mail} variant="secondary" className="!px-2 !py-1 !text-xs" onClick={() => { setEmail(mail); setPassword(pass); }}>{label}</Button>
            ))}
          </div>
        </div>
      )}
    </>
  );
}

// A dropdown of the sheet's choices that also keeps a value the list no longer has.
export function Choice({ label, value, list, onChange, required }: { label: string; value: string; list: string[]; onChange: (v: string) => void; required?: boolean }) {
  return (
    <Field label={label}>
      <Select required={required} value={value} onChange={(e) => onChange(e.target.value)}>
        {!value && <option value="">—</option>}
        {[...new Set([...(value ? [value] : []), ...list])].map((v) => <option key={v}>{v}</option>)}
      </Select>
    </Field>
  );
}

export function StatusForm({ lead, options }: { lead: Lead; options: Options }) {
  const [form, setForm] = useState({
    status: lead.status === "New" ? "" : lead.status,
    source: lead.source ?? "", jobRole: lead.job_role ?? "", location: lead.location,
    reason: lead.reason ?? "", outcome: "", feedback: "", followUp: lead.follow_up_date ?? "",
  });
  const { run, pending } = useAction();
  const set = (patch: Partial<typeof form>) => setForm((f) => ({ ...f, ...patch }));
  const stage = options.calling_status.find((o) => o.value === form.status)?.stage;
  return (
    <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); run(() => updateLeadStatus(lead.id, { ...form, jobRole: "" }), "Lead updated.", () => set({ feedback: "", outcome: "" })); }}>
      <Choice label="Calling Status" required value={form.status} list={options.calling_status.map((o) => o.value)} onChange={(status) => set({ status })} />
      <Field label={`Reason if NO${stage === "closed" ? " (required)" : ""}`}>
        {options.reason.length ? (
          <Select required={stage === "closed"} value={form.reason} onChange={(e) => set({ reason: e.target.value })}>
            <option value="">—</option>
            {[...new Set([...(form.reason ? [form.reason] : []), ...options.reason])].map((v) => <option key={v}>{v}</option>)}
          </Select>
        ) : <Input required={stage === "closed"} maxLength={300} value={form.reason} onChange={(e) => set({ reason: e.target.value })} />}
      </Field>
      <Choice label="Source" value={form.source} list={options.source} onChange={(source) => set({ source })} />
      <Field label="Role (ask an admin to change it)"><Input disabled value={lead.job_role ?? "—"} /></Field>
      <Choice label="Hiring Location" value={form.location} list={options.location} onChange={(location) => set({ location })} />
      <Field label="Call outcome"><Select value={form.outcome} onChange={(e) => set({ outcome: e.target.value })}><option value="">Not a call</option>{OUTCOMES.map((s) => <option key={s}>{s}</option>)}</Select></Field>
      <Field label="Feedback / notes"><Textarea required rows={3} maxLength={2000} value={form.feedback} onChange={(e) => set({ feedback: e.target.value })} /></Field>
      <Field label={`Follow-up date${stage === "follow_up" ? " (required)" : ""}`}><Input type="date" required={stage === "follow_up"} value={form.followUp} onChange={(e) => set({ followUp: e.target.value })} /></Field>
      <Button type="submit" disabled={pending} className="w-full">{pending ? "Saving…" : "Save update"}</Button>
    </form>
  );
}

// Admin/Super Admin editing a lead's own details (name, contact info, source/role/location) —
// separate from StatusForm, which is the recruiter's calling-workflow update.
export function EditLeadForm({ lead, options, onSaved }: { lead: Lead; options: Options; onSaved: () => void }) {
  const [form, setForm] = useState({
    candidateName: lead.candidate_name, email: lead.email ?? "", phone: lead.phone,
    city: lead.city ?? "", state: lead.state ?? "", location: lead.location,
    source: lead.source ?? "", jobRole: lead.job_role ?? "",
  });
  const { run, pending } = useAction();
  const set = (patch: Partial<typeof form>) => setForm((f) => ({ ...f, ...patch }));
  return (
    <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); run(() => updateLeadDetails(lead.id, form), "Lead details saved.", onSaved); }}>
      <Field label="Candidate Name"><Input required value={form.candidateName} onChange={(e) => set({ candidateName: e.target.value })} /></Field>
      <Field label="Phone No."><Input required value={form.phone} onChange={(e) => set({ phone: e.target.value })} /></Field>
      <Field label="Email ID"><Input type="email" value={form.email} onChange={(e) => set({ email: e.target.value })} /></Field>
      <Choice label="Hiring Location" required value={form.location} list={options.location} onChange={(location) => set({ location })} />
      <Choice label="Source" value={form.source} list={options.source} onChange={(source) => set({ source })} />
      <Choice label="Role" value={form.jobRole} list={options.role} onChange={(jobRole) => set({ jobRole })} />
      <Field label="City (optional)"><Input value={form.city} onChange={(e) => set({ city: e.target.value })} /></Field>
      <Field label="State (optional)"><Input value={form.state} onChange={(e) => set({ state: e.target.value })} /></Field>
      <Button type="submit" disabled={pending} className="w-full">{pending ? "Saving…" : "Save changes"}</Button>
    </form>
  );
}

export function AssignOne({ leadId, currentId, recruiters, team }: { leadId: string; currentId: string | null; recruiters: User[]; team: string[] }) {
  const [target, setTarget] = useState("");
  const { run, pending } = useAction();
  if (currentId && !team.includes(currentId)) return <p className="text-sm text-slate-500">This lead is held by another admin's team, so you cannot move it.</p>;
  return (
    <div className="flex gap-2">
      <Select aria-label="New recruiter" value={target} onChange={(e) => setTarget(e.target.value)}>
        <option value="">Choose recruiter…</option>
        {recruiters.filter((r) => r.id !== currentId).map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
      </Select>
      <Button disabled={!target || pending} onClick={() => run(
        () => currentId ? reassignLeads([leadId], target) : assignLeads([{ lead_id: leadId, recruiter_id: target }]),
        currentId ? "Lead reassigned." : "Lead assigned.", () => setTarget(""))}>{currentId ? "Reassign" : "Assign"}</Button>
    </div>
  );
}

export function ProfileForms({ name: n, phone: p }: { name: string; phone: string }) {
  const [name, setName] = useState(n);
  const [phone, setPhone] = useState(p);
  const { run, pending } = useAction();
  return (
    <>
      <form className="max-w-lg space-y-3 rounded-xl border border-slate-200 bg-white p-5 shadow-sm" onSubmit={(e) => { e.preventDefault(); run(() => updateProfile(name, phone), "Profile saved."); }}>
        <h2 className="text-sm font-semibold">Details</h2>
        <Field label="Name"><Input required value={name} onChange={(e) => setName(e.target.value)} /></Field>
        <Field label="Phone (optional)"><Input value={phone} onChange={(e) => setPhone(e.target.value)} /></Field>
        <Button type="submit" disabled={pending}>Save</Button>
      </form>
      <ChangePasswordForm />
    </>
  );
}

function ChangePasswordForm() {
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [confirm, setConfirm] = useState("");
  const { run, pending } = useAction();
  const toast = useToast();
  return (
    <form className="mt-4 max-w-lg space-y-3 rounded-xl border border-slate-200 bg-white p-5 shadow-sm" onSubmit={(e) => {
      e.preventDefault();
      if (next !== confirm) return toast("New passwords do not match.", true);
      run(() => changePassword(current, next), "Password changed.", () => { setCurrent(""); setNext(""); setConfirm(""); });
    }}>
      <h2 className="text-sm font-semibold">Change password</h2>
      <Field label="Current password"><Input type="password" required autoComplete="current-password" value={current} onChange={(e) => setCurrent(e.target.value)} /></Field>
      <Field label="New password"><Input type="password" required minLength={8} autoComplete="new-password" value={next} onChange={(e) => setNext(e.target.value)} /></Field>
      <Field label="Confirm new password"><Input type="password" required autoComplete="new-password" value={confirm} onChange={(e) => setConfirm(e.target.value)} /></Field>
      <Button type="submit" disabled={pending}>{pending ? "Saving…" : "Change password"}</Button>
    </form>
  );
}

export function SettingsForm({ org: o, canUpload: c }: { org: string; canUpload: boolean }) {
  const [org, setOrg] = useState(o);
  const [canUpload, setCanUpload] = useState(c);
  const { run, pending } = useAction();
  return (
    <form className="max-w-lg space-y-4 rounded-xl border border-slate-200 bg-white p-5 shadow-sm" onSubmit={(e) => { e.preventDefault(); run(() => saveSettings(org, canUpload), "Settings saved."); }}>
      <Field label="Organisation name"><Input required value={org} onChange={(e) => setOrg(e.target.value)} /></Field>
      <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={canUpload} onChange={(e) => setCanUpload(e.target.checked)} />Allow Admins to upload lead sheets</label>
      <Button type="submit" disabled={pending}>Save settings</Button>
    </form>
  );
}