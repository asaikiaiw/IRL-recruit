"use client";
import { useState } from "react";
import { Trash2 } from "lucide-react";
import { Modal, useAction } from "./client";
import { Badge, Button, Card, Empty, Field, Input, Select } from "./ui";
import { addStatus, removeStatus, saveStatusStages } from "@/app/actions";
import { STAGES, type Options } from "@/lib/types";

const stageOptions = Object.entries(STAGES).map(([k, v]) => <option key={k} value={k}>{v}</option>);

export function StatusManager({ statuses, used }: { statuses: Options["calling_status"]; used: Record<string, number> }) {
  const [value, setValue] = useState("");
  const [stage, setStage] = useState("open");
  const [deleting, setDeleting] = useState<string | null>(null);
  const [moveTo, setMoveTo] = useState("");
  const { run, pending } = useAction();
  return (
    <div className="max-w-2xl space-y-4">
      <Card title="Add a calling status">
        <form className="flex flex-wrap items-end gap-3" onSubmit={(e) => { e.preventDefault(); run(() => addStatus(value, stage), "Status added.", () => { setValue(""); setStage("open"); }); }}>
          <div className="min-w-48 flex-1"><Field label="Status name"><Input required maxLength={60} value={value} onChange={(e) => setValue(e.target.value)} /></Field></div>
          <div className="w-52"><Field label="What it means"><Select value={stage} onChange={(e) => setStage(e.target.value)}>{stageOptions}</Select></Field></div>
          <Button type="submit" disabled={pending}>Add status</Button>
        </form>
      </Card>
      <Card title="Current statuses">
        {!statuses.length ? <Empty>No statuses yet. Add the first one above.</Empty> : (
          <ul className="divide-y divide-slate-100">
            {statuses.map((s) => (
              <li key={s.value} data-status={s.value} className="flex flex-wrap items-center gap-3 py-2 text-sm">
                <span className="flex-1"><Badge>{s.value}</Badge> <span className="text-xs text-slate-500">{used[s.value] ? `${used[s.value]} lead(s)` : "not used yet"}</span></span>
                <Select aria-label={`Meaning of ${s.value}`} className="!w-52" value={s.stage} disabled={pending}
                  onChange={(e) => run(() => saveStatusStages({ [s.value]: e.target.value }), "Meaning saved.")}>{stageOptions}</Select>
                <Button variant="ghost" aria-label={`Remove ${s.value}`} title="Remove" disabled={pending}
                  onClick={() => { if (used[s.value]) { setMoveTo(""); setDeleting(s.value); } else run(() => removeStatus(s.value), "Status removed."); }}><Trash2 size={15} className="text-red-600" /></Button>
              </li>
            ))}
          </ul>
        )}
        <p className="mt-3 text-xs text-slate-500">The meaning drives conversions, follow-ups and dashboard counts.</p>
      </Card>
      {deleting && (
        <Modal title={`Delete "${deleting}"?`} onClose={() => setDeleting(null)}>
          <p className="mb-3 text-sm">{used[deleting]} lead(s) use this status. Their history keeps it.</p>
          <Field label="Change those leads to">
            <Select value={moveTo} onChange={(e) => setMoveTo(e.target.value)}>
              <option value="">Blank (not marked)</option>
              {statuses.filter((s) => s.value !== deleting).map((s) => <option key={s.value}>{s.value}</option>)}
            </Select>
          </Field>
          <div className="mt-4 flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setDeleting(null)}>Cancel</Button>
            <Button variant="danger" disabled={pending} onClick={() => run(() => removeStatus(deleting, moveTo), "Status removed.", () => setDeleting(null))}>Delete status</Button>
          </div>
        </Modal>
      )}
    </div>
  );
}
