"use client";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { DataTable, Modal, useAction } from "./client";
import { Badge, Button, Card, Empty, Input, Select } from "./ui";
import { HistoryTable } from "./tables";
import { assignLeads, reassignSplit } from "@/app/actions";
import type { Assignment, Lead, User } from "@/lib/types";

export function AssignmentClient({ leads, recruiters, team, history }: { leads: Lead[]; recruiters: User[]; team: User[]; history: Assignment[] }) {
  const router = useRouter();
  const [tab, setTab] = useState<"assign" | "reassign" | "history">("assign");
  const [location, setLocation] = useState("");

  // Keep counts current when other people upload or assign.
  useEffect(() => {
    const t = setInterval(() => router.refresh(), 15000);
    return () => clearInterval(t);
  }, [router]);

  const names = [...new Set(leads.map((l) => l.location))].sort();
  const teamIds = new Set(team.map((r) => r.id));
  // Admins may only move leads held by their own recruiters (including deactivated ones).
  const movable = leads.filter((l) => l.recruiter_id && teamIds.has(l.recruiter_id));
  const reassigning = tab === "reassign";

  return (
    <>
      <div className="mb-4 flex gap-1 border-b border-slate-200">
        {([["assign", "Assign leads"], ["reassign", "Reassign leads"], ["history", "Assignment history"]] as const).map(([k, label]) => (
          <button key={k} onClick={() => setTab(k)} className={`border-b-2 px-3 py-2 text-sm font-medium ${tab === k ? "border-blue-600 text-blue-700" : "border-transparent text-slate-500"}`}>{label}</button>
        ))}
      </div>

      {tab === "history" ? <Card><HistoryTable rows={history} /></Card> : (
        <div className={`grid gap-4 ${reassigning ? "" : "xl:grid-cols-2"}`}>
          <Card title="Step 1 — Select city / location">
            {!names.length ? <Empty>No leads uploaded yet.</Empty> : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead className="text-xs text-slate-500"><tr>
                    <th className="py-2 text-left">Location</th><th className="text-right">Total Leads</th>
                    {reassigning ? <><th className="pl-4 text-left">Assigned to</th><th className="text-right">Not marked</th><th className="pr-2 text-right">Can reassign</th></> : <><th className="text-right">Assigned</th><th className="pr-2 text-right">Unassigned</th></>}
                  </tr></thead>
                  <tbody>
                    {names.map((name) => {
                      const all = leads.filter((l) => l.location === name);
                      const unassigned = all.filter((l) => !l.recruiter_id).length;
                      return (
                        <tr key={name} data-location={name} className={`border-t border-slate-100 ${location === name ? "bg-blue-50" : "hover:bg-slate-50"}`}>
                          <td className="py-2"><button className="w-full text-left font-medium text-blue-700" aria-pressed={location === name} onClick={() => setLocation(name)}>{name}</button></td>
                          <td className="text-right">{all.length}</td>
                          {reassigning
                            ? <>
                              <td className="py-1.5 pl-4"><Holders leads={all} teamIds={teamIds} /></td>
                              <td className="text-right">{movable.filter((l) => l.location === name && l.status === "New").length}</td>
                              <td className="pr-2 text-right font-semibold">{movable.filter((l) => l.location === name).length}</td>
                            </>
                            : <><td className="text-right">{all.length - unassigned}</td><td className="pr-2 text-right font-semibold">{unassigned}</td></>}
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </Card>
          {!location
            ? <Card title={`Step 2 — ${reassigning ? "Reassign" : "Distribute"}`}><Empty>Select a location first.</Empty></Card>
            : reassigning
              ? <Distribute key={`re-${location}`} mode="reassign" location={location} pool={movable.filter((l) => l.location === location)} recruiters={recruiters} />
              : <Distribute key={`as-${location}`} mode="assign" location={location} pool={leads.filter((l) => l.location === location && !l.recruiter_id)} recruiters={recruiters} />}
        </div>
      )}
    </>
  );
}

function Holders({ leads, teamIds }: { leads: Lead[]; teamIds: Set<string> }) {
  const held = new Map<string, { name: string; n: number }>();
  for (const l of leads) {
    if (!l.recruiter_id) continue;
    const h = held.get(l.recruiter_id) ?? { name: l.recruiter_name ?? "Unknown", n: 0 };
    h.n++;
    held.set(l.recruiter_id, h);
  }
  if (!held.size) return <span className="text-slate-400">Not assigned yet</span>;
  return (
    <span className="flex flex-wrap gap-1">
      {[...held].map(([id, h]) => (
        <span key={id} className="whitespace-nowrap rounded-full bg-slate-100 px-2 py-0.5 text-xs text-slate-700">
          {h.name} <b>{h.n}</b>{!teamIds.has(id) && <span className="text-slate-500"> · other team</span>}
        </span>
      ))}
    </span>
  );
}

// Picks the actual lead records for each recipient, without overlap.
// When reassigning, a recipient keeps their own leads first, so only the necessary ones move.
function allocate(pool: Lead[], quotas: { r: User; n: number }[]) {
  const left = new Set(pool);
  const take = (from: Lead[], n: number) => {
    const got = from.filter((l) => left.has(l)).slice(0, Math.max(0, n));
    got.forEach((l) => left.delete(l));
    return got;
  };
  const kept = quotas.map(({ r, n }) => take(pool.filter((l) => l.recruiter_id === r.id), n));
  const recipients = new Set(quotas.map((q) => q.r.id));
  // Leads held by people outside the split move first.
  const order = [...pool].sort((a, b) => Number(recipients.has(a.recruiter_id ?? "")) - Number(recipients.has(b.recruiter_id ?? "")));
  return quotas.map(({ r, n }, i) => ({ r, keeps: kept[i].length, moves: take(order, n - kept[i].length) }));
}

function Distribute({ mode, location, pool: everyone, recruiters }: { mode: "assign" | "reassign"; location: string; pool: Lead[]; recruiters: User[] }) {
  const [method, setMethod] = useState<"one" | "split">("one");
  // A blank calling status is stored as 'New'.
  const [unmarked, setUnmarked] = useState(true);
  const [one, setOne] = useState("");
  const [counts, setCounts] = useState<Record<string, number | "">>({});
  const [preview, setPreview] = useState(false);
  const { run, pending } = useAction();
  const reassigning = mode === "reassign";

  const unmarkedCount = everyone.filter((l) => l.status === "New").length;
  const pool = reassigning && unmarked ? everyone.filter((l) => l.status === "New") : everyone;
  const targets = recruiters;
  const held = (id: string) => (reassigning ? pool.filter((l) => l.recruiter_id === id).length : 0);

  const chosen = targets.filter((r) => counts[r.id] !== undefined);
  const total = method === "one" ? (targets.some((r) => r.id === one) ? pool.length : 0) : chosen.reduce((s, r) => s + (Number(counts[r.id]) || 0), 0);
  const over = total > pool.length;
  // Sharing out leads that are already held only makes sense if every one of them gets a place.
  const short = reassigning && method === "split" && total > 0 && total < pool.length;

  const groups = over ? [] : allocate(pool, method === "one"
    ? targets.filter((r) => r.id === one).map((r) => ({ r, n: pool.length }))
    : chosen.map((r) => ({ r, n: Number(counts[r.id]) || 0 })));
  const moving = groups.reduce((s, g) => s + g.moves.length, 0);

  // Spare leads go to whoever already holds the most, so as few as possible move.
  const equal = () => setCounts(Object.fromEntries([...chosen].sort((a, b) => held(b.id) - held(a.id)).map((r, i) =>
    [r.id, Math.floor(pool.length / chosen.length) + (i < pool.length % chosen.length ? 1 : 0)])));
  const clear = () => { setPreview(false); setCounts({}); setOne(""); };

  const confirm = () => reassigning
    ? run(() => reassignSplit(groups.filter((g) => g.moves.length).map((g) => ({ recruiter_id: g.r.id, lead_ids: g.moves.map((l) => l.id) })), unmarked), `Reassigned ${moving} ${location} lead(s).`, clear)
    : run(() => assignLeads(groups.flatMap((g) => g.moves.map((l) => ({ lead_id: l.id, recruiter_id: g.r.id })))), `Assigned ${moving} ${location} lead(s).`, clear);

  const hint = over ? `You entered ${total}, but only ${pool.length} are available.`
    : short ? `Place all ${pool.length} leads (${pool.length - total} left).`
    : !reassigning ? `${total} to assign · ${pool.length - total} will stay unassigned`
    : total && !moving ? "Those recruiters already hold these leads, so nothing would move."
    : `${moving} lead(s) will move`;

  return (
    <Card title={`Step 2 — ${reassigning ? "Reassign" : "Distribute"} ${location}`} action={<Badge>{`${pool.length} ${reassigning ? "assigned" : "unassigned"}`}</Badge>}>
      {!everyone.length ? <Empty>{reassigning ? `There are no ${location} leads you can reassign. Assign them first.` : `Every ${location} lead is assigned. Use “Reassign leads” to move them.`}</Empty>
        : !recruiters.length ? <Empty>You have no active recruiters. Add one first.</Empty> : (
        <div className="space-y-4">
          {reassigning && (
            <fieldset className="flex flex-wrap gap-4 text-sm">
              <legend className="mb-1 text-xs font-semibold text-slate-600">Which leads to reassign</legend>
              {([[true, `Only calling status not marked (${unmarkedCount})`], [false, `All assigned leads (${everyone.length})`]] as const).map(([value, label]) => (
                <label key={label} className="flex items-center gap-2">
                  <input type="radio" name="which" checked={unmarked === value} onChange={() => { setUnmarked(value); setCounts({}); setOne(""); }} />{label}
                </label>
              ))}
            </fieldset>
          )}
          {reassigning && !pool.length && <p className="text-sm text-slate-500">Every assigned {location} lead already has a calling status.</p>}
          <div className="flex flex-wrap gap-4 text-sm">
            <label className="flex items-center gap-2"><input type="radio" checked={method === "one"} onChange={() => setMethod("one")} />{reassigning ? "Move all to one recruiter" : "Assign all remaining to one recruiter"}</label>
            <label className="flex items-center gap-2"><input type="radio" checked={method === "split"} onChange={() => setMethod("split")} />Split among recruiters</label>
          </div>
          {method === "one" ? (
            <Select aria-label="Recruiter" value={one} onChange={(e) => setOne(e.target.value)}>
              <option value="">Choose recruiter…</option>
              {targets.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
            </Select>
          ) : (
            <>
              {reassigning && <p className="text-xs text-slate-500">Enter how many of these leads each recruiter should end up with.</p>}
              <ul className="divide-y divide-slate-100 rounded-lg border border-slate-200">
                {targets.map((r) => (
                  <li key={r.id} className="flex items-center gap-3 px-3 py-2 text-sm">
                    <label className="flex flex-1 items-center gap-2">
                      <input type="checkbox" aria-label={r.name} checked={counts[r.id] !== undefined} onChange={(e) => {
                        const next = { ...counts };
                        if (e.target.checked) next[r.id] = ""; else delete next[r.id];
                        setCounts(next);
                      }} />{r.name}{reassigning && <span className="text-xs text-slate-400">holds {held(r.id)}</span>}
                    </label>
                    <Input type="number" min={0} max={pool.length} aria-label={`Leads for ${r.name}`} disabled={counts[r.id] === undefined} className="!w-24"
                      value={counts[r.id] ?? ""} onChange={(e) => setCounts({ ...counts, [r.id]: e.target.value === "" ? "" : Math.max(0, Math.floor(Number(e.target.value))) })} />
                  </li>
                ))}
              </ul>
              <Button variant="secondary" disabled={!chosen.length} onClick={equal}>Distribute equally</Button>
            </>
          )}
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3">
            <p className={`text-sm ${over || short ? "font-semibold text-red-600" : "text-slate-600"}`}>{hint}</p>
            <Button disabled={!moving || over || short} onClick={() => setPreview(true)}>Preview {reassigning ? "reassignment" : "assignment"}</Button>
          </div>
        </div>
      )}
      {preview && (
        <Modal wide title={`Preview — ${location}`} onClose={() => setPreview(false)}>
          <div className="mb-3 flex flex-wrap gap-2 text-sm">
            {groups.map((g) => <span key={g.r.id} className="rounded-lg bg-blue-50 px-3 py-1.5"><b>{g.r.name}</b>: {reassigning ? `receives ${g.moves.length}${g.keeps ? `, keeps ${g.keeps}` : ""}` : g.moves.length}</span>)}
          </div>
          <DataTable rows={groups.flatMap((g) => g.moves.map((l) => ({ l, to: g.r.name })))} rowKey={(x) => x.l.id}
            filters={[{ label: "Recruiter", value: (x) => x.to }]}
            columns={[
              { label: "Lead ID", value: (x) => x.l.code },
              { label: "Candidate", value: (x) => x.l.candidate_name },
              { label: reassigning ? "From" : "Phone", value: (x) => (reassigning ? x.l.recruiter_name : x.l.phone) },
              { label: "Goes to", value: (x) => x.to },
            ]} />
          <div className="mt-4 flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setPreview(false)}>Back</Button>
            <Button disabled={pending || !moving} onClick={confirm}>{pending ? "Saving…" : `Confirm ${moving} ${reassigning ? "reassignments" : "assignments"}`}</Button>
          </div>
        </Modal>
      )}
    </Card>
  );
}
