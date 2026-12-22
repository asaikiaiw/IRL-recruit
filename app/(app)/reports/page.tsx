import { requireUser } from "@/lib/auth";
import { runAs } from "@/lib/db";
import { getActivities, getLeads, getOptions, getUsers } from "@/lib/data";
import { performance } from "@/lib/perf";
import { count, today } from "@/lib/format";
import { statusList, recruitersIn } from "@/lib/types";
import { Bars, Donut } from "@/components/charts";
import { ExportButton } from "@/components/tables";
import { RoleTable } from "@/components/roles";
import { roleStats } from "@/lib/roles";
import { Button, Card, Field, Input, PageHeader, Stats } from "@/components/ui";

export default async function ReportsPage({ searchParams }: { searchParams: Promise<{ from?: string; to?: string }> }) {
  const user = await requireUser("super_admin", "admin");
  const { from = "", to = "" } = await searchParams;
  const d = await runAs(user.id, async (tx) => ({ users: await getUsers(tx), leads: await getLeads(tx), activities: await getActivities(tx), options: await getOptions(tx) }));
  const day = (x: Date) => x.toLocaleDateString("en-CA");
  const leads = d.leads.filter((l) => (!from || day(l.created_at) >= from) && (!to || day(l.created_at) <= to));
  const statuses = statusList(d.options, leads);
  const perf = performance(recruitersIn(d.users), leads, d.activities);
  const locations = count(leads, (l) => l.location);
  const matrix = locations.map(({ name, value }) => ({
    Location: name, Total: value,
    ...Object.fromEntries(statuses.map((s) => [s, leads.filter((l) => l.location === name && l.status === s).length])),
  }));
  const roles = roleStats(leads);
  const roleMatrix = roles.map((r) => ({
    Role: r.role, Total: r.total,
    ...Object.fromEntries(statuses.map((s) => [s, leads.filter((l) => (l.job_role ?? "No role") === r.role && l.status === s).length])),
  }));
  const converted = leads.filter((l) => l.stage === "converted").length;

  return (
    <>
      <PageHeader title="Reports & Analytics" subtitle="Filtered by lead upload date">
        <ExportButton file={`recruitment-report-${today()}.xlsx`} sheets={{ "Location by status": matrix, "Role analytics": roles.map((x) => ({ Role: x.role, Shift: x.shift, Leads: x.total, Assigned: x.assigned, Unassigned: x.unassigned, "Not marked": x.not_marked, Worked: x.worked, Interested: x.interested, "Follow-up": x.follow_up, Converted: x.converted, Closed: x.closed, "Conversion %": x.rate })), "Status by role": roleMatrix, Recruiters: perf.map(({ id, last, ...r }) => r) }} />
      </PageHeader>
      <form className="mb-4 flex flex-wrap items-end gap-3">
        <Field label="Uploaded from"><Input type="date" name="from" defaultValue={from} /></Field>
        <Field label="Uploaded to"><Input type="date" name="to" defaultValue={to} /></Field>
        <Button type="submit">Generate report</Button>
        <a href="/reports" className="py-2 text-sm text-blue-700">Clear</a>
      </form>
      <Stats items={[["Leads", leads.length], ["Assigned", leads.filter((l) => l.recruiter_id).length], ["Converted", converted],
        ["Conversion rate", `${leads.length ? Math.round((converted / leads.length) * 100) : 0}%`]]} />
      <div className="mb-4 grid gap-4 lg:grid-cols-2">
        <Card title="Leads by location"><Bars data={locations} /></Card>
        <Card title="Leads by status"><Donut data={statuses.map((name) => ({ name, value: leads.filter((l) => l.status === name).length }))} /></Card>
      </div>
      <div className="mb-4 grid gap-4 lg:grid-cols-2">
        <Card title="Leads by role"><Bars data={roles.map((x) => ({ name: x.role, value: x.total }))} /></Card>
        <Card title="Conversion % by role"><Bars data={roles.map((x) => ({ name: x.role, value: x.rate }))} /></Card>
      </div>
      <Card title="Role-wise analytics" className="mb-4"><RoleTable rows={roles} /></Card>
      <Card title="Status by role" className="mb-4">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="text-xs text-slate-500"><tr><th className="px-2 py-1 text-left">Role</th><th className="px-2 text-right">Total</th>{statuses.map((s) => <th key={s} className="px-2 text-right">{s}</th>)}</tr></thead>
            <tbody>
              {roleMatrix.map((x) => (
                <tr key={x.Role} className="border-t border-slate-100">
                  {Object.values(x).map((v, i) => <td key={i} className={`px-2 py-1.5 ${i ? "text-right" : "font-medium"}`}>{v as string}</td>)}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
      <Card title="Status by location">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="text-xs text-slate-500"><tr><th className="px-2 py-1 text-left">Location</th><th className="px-2 text-right">Total</th>{statuses.map((s) => <th key={s} className="px-2 text-right">{s}</th>)}</tr></thead>
            <tbody>
              {matrix.map((r) => (
                <tr key={r.Location} className="border-t border-slate-100">
                  {Object.values(r).map((v, i) => <td key={i} className={`px-2 py-1.5 ${i ? "text-right" : "font-medium"}`}>{v as string}</td>)}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
    </>
  );
}
