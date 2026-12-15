import Link from "next/link";
import { Badge, Empty } from "./ui";
import { fmtDate, fmtDateTime, today } from "@/lib/format";
import { ROLE_LABEL, type Activity, type Lead, type Log } from "@/lib/types";

export function RecentLogs({ logs }: { logs: Log[] }) {
  if (!logs.length) return <Empty>No activity yet.</Empty>;
  return (
    <ul className="divide-y divide-slate-100 text-sm">
      {logs.map((l) => (
        <li key={l.id} className="py-2">
          <p><b>{l.user_name}</b> <span className="text-slate-500">({ROLE_LABEL[l.user_role]}) · {l.action}</span></p>
          <p className="break-words text-slate-600">{l.description}</p>
          <p className="text-xs text-slate-400">{fmtDateTime(l.created_at)}</p>
        </li>
      ))}
    </ul>
  );
}

export function Timeline({ items, showLead }: { items: Activity[]; showLead?: boolean }) {
  if (!items.length) return <Empty>No updates recorded yet.</Empty>;
  return (
    <ul className="divide-y divide-slate-100 text-sm">
      {items.map((a) => (
        <li key={a.id} className="space-y-0.5 py-3">
          <p className="flex flex-wrap items-center gap-2">
            {showLead && <Link className="font-medium text-blue-700 hover:underline" href={`/leads/${a.lead_id}`}>{a.code} {a.candidate_name}</Link>}
            <Badge>{a.status}</Badge>
            {a.call_outcome && <span className="text-xs text-slate-500">Call: {a.call_outcome}</span>}
          </p>
          <p className="whitespace-pre-wrap break-words">{a.feedback}</p>
          {a.reason && <p className="text-slate-600">Reason if NO: {a.reason}</p>}
          <p className="text-xs text-slate-400">{a.recruiter_name} · {fmtDateTime(a.created_at)}{a.follow_up_date && ` · follow up ${fmtDate(a.follow_up_date)}`}</p>
        </li>
      ))}
    </ul>
  );
}

export function FollowUps({ leads, empty = "No follow-ups scheduled." }: { leads: Lead[]; empty?: string }) {
  if (!leads.length) return <Empty>{empty}</Empty>;
  const now = today();
  return (
    <ul className="divide-y divide-slate-100 text-sm">
      {leads.map((l) => (
        <li key={l.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
          <span><Link className="font-medium text-blue-700 hover:underline" href={`/leads/${l.id}`}>{l.candidate_name}</Link> <span className="text-slate-500">{l.phone} · {l.location}</span></span>
          <span className="flex items-center gap-2"><Badge>{l.status}</Badge>
            <span className={l.follow_up_date! < now ? "font-semibold text-red-600" : "text-slate-600"}>{l.follow_up_date! < now ? "Overdue: " : ""}{fmtDate(l.follow_up_date)}</span></span>
        </li>
      ))}
    </ul>
  );
}
