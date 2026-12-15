import { notFound } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { runAs } from "@/lib/db";
import { getActivities, getLeads, getLogs, getUsers } from "@/lib/data";
import { performance } from "@/lib/perf";
import { fmtDate, fmtDateTime } from "@/lib/format";
import { rolesLabel, recruitersIn } from "@/lib/types";
import { RecentLogs, Timeline } from "@/components/lists";
import { LeadsTable } from "@/components/tables";
import { Badge, Card, PageHeader, Stats } from "@/components/ui";

export default async function UserProfile({ params }: { params: Promise<{ id: string }> }) {
  const me = await requireUser("super_admin", "admin");
  const { id } = await params;
  const data = await runAs(me.id, async (tx) => ({
    users: await getUsers(tx), leads: await getLeads(tx), activities: await getActivities(tx), logs: await getLogs(tx),
  }));
  const u = data.users.find((x) => x.id === id); // RLS has already removed anyone this caller may not see
  if (!u) notFound();
  const leads = data.leads.filter((l) => l.recruiter_id === u.id);
  const [p] = performance([u], data.leads, data.activities);

  return (
    <>
      <PageHeader title={u.name} subtitle={`${rolesLabel(u.roles)} · ${u.email}`}><Badge>{u.status}</Badge></PageHeader>
      <Card title="Profile" className="mb-4">
        <dl className="grid gap-3 text-sm sm:grid-cols-2">
          {[["Date created", fmtDate(u.created_at)], ["Last login", fmtDateTime(u.last_login)]].map(([k, v]) => (
            <div key={k}><dt className="text-xs text-slate-500">{k}</dt><dd className="font-medium">{v}</dd></div>
          ))}
        </dl>
      </Card>
      {u.roles.includes("recruiter") && (
        <>
          <Stats items={[["Assigned", p.assigned], ["Worked", p.worked], ["Converted", p.converted], ["Conversion", `${p.rate}%`]]} />
          <Card title="Assigned leads" className="mb-4"><LeadsTable leads={leads} team={recruitersIn(data.users).map((x) => x.id)} recruiters={recruitersIn(data.users).filter((x) => x.status === "active")} /></Card>
          <Card title="Feedback and status updates" className="mb-4"><Timeline items={data.activities.filter((a) => a.recruiter_id === u.id).slice(0, 20)} showLead /></Card>
        </>
      )}
      <Card title="Account activity"><RecentLogs logs={data.logs.filter((l) => l.user_name === u.name).slice(0, 10)} /></Card>
    </>
  );
}
