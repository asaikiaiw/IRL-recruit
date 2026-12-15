import { isContacted, type Activity, type Lead, type Stage, type User } from "./types";
import type { PerfRow } from "@/components/tables";

export function performance(recruiters: User[], leads: Lead[], activities: Activity[]): PerfRow[] {
  return recruiters.map((r) => {
    const mine = leads.filter((l) => l.recruiter_id === r.id);
    const acts = activities.filter((a) => a.recruiter_id === r.id); // newest first
    const n = (stage: Stage) => mine.filter((l) => l.stage === stage).length;
    const converted = n("converted");
    return {
      id: r.id, name: r.name, assigned: mine.length,
      worked: mine.filter((l) => isContacted(l.status)).length,
      interested: n("interested"), followups: n("follow_up"), converted,
      rate: mine.length ? Math.round((converted / mine.length) * 100) : 0,
      updates: acts.length, last: acts[0]?.created_at ?? null,
    };
  });
}
