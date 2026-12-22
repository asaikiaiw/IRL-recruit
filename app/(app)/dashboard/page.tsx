import { requireUser } from "@/lib/auth";
import { runAs } from "@/lib/db";
import { getActivities, getLeads, getLogs, getOptions, getUsers } from "@/lib/data";
import { performance } from "@/lib/perf";
import { count, today } from "@/lib/format";
import { isOpen, statusList, recruitersIn } from "@/lib/types";
import { Bars, Donut } from "@/components/charts";
import { FollowUps, RecentLogs, Timeline } from "@/components/lists";
import { PerfTable } from "@/components/tables";
import { RoleTable } from "@/components/roles";
import { roleStats } from "@/lib/roles";
import { Card, PageHeader } from "@/components/ui";
import { DashboardTiles } from "@/components/tiles";
import { recruiterTiles, staffTiles } from "@/lib/tiles";

export default async function Dashboard() {
  const user = await requireUser();

  if (user.role === "interviewer") {
    return (
      <>
        <PageHeader title="Welcome" />
        <Card title="Interviewer workspace"><p className="text-sm text-slate-600">Your dashboard and interview tools arrive in Phase 2.</p></Card>
      </>
    );
  }

  const { leads, users, activities, logs, options } = await runAs(user.id, async (tx) => ({
    leads: await getLeads(tx), users: await getUsers(tx), activities: await getActivities(tx), logs: await getLogs(tx, 200), options: await getOptions(tx),
  }));
  const byStatus = statusList(options, leads).map((name) => ({ name, value: leads.filter((l) => l.status === name).length }));

  if (user.role === "recruiter") {
    const follow = leads.filter((l) => l.follow_up_date && isOpen(l.stage))
      .sort((a, b) => a.follow_up_date!.localeCompare(b.follow_up_date!));
    return (
      <>
        <PageHeader title="Welcome back" subtitle="Your assigned leads" />
        <DashboardTiles tiles={recruiterTiles(leads, follow.filter((l) => l.follow_up_date! <= today()))} />
        <div className="grid gap-4 lg:grid-cols-2">
          <Card title="My leads by status"><Bars data={byStatus} /></Card>
          <Card title="Upcoming follow-ups"><FollowUps leads={follow.slice(0, 7)} /></Card>
          <Card title="Recent activities" className="lg:col-span-2"><Timeline items={activities.slice(0, 6)} showLead /></Card>
        </div>
      </>
    );
  }

  const isSuper = user.role === "super_admin";
  const recruiters = recruitersIn(users);
  const assigned = leads.filter((l) => l.recruiter_id).length;
  const perf = performance(recruiters, leads, activities);
  const roles = roleStats(leads);
  const byLocation = count(leads, (l) => l.location).map(({ name }) => {
    const here = leads.filter((l) => l.location === name);
    return { name, assigned: here.filter((l) => l.recruiter_id).length, unassigned: here.filter((l) => !l.recruiter_id).length };
  });

  return (
    <>
      <PageHeader title={isSuper ? "Platform overview" : "Recruitment overview"} subtitle={isSuper ? "Everything across the platform" : "Your recruiters and the lead pool"} />
      <DashboardTiles tiles={staffTiles(isSuper, users, recruiters, leads, perf)} />
      <div className="grid gap-4 lg:grid-cols-2">
        <Card title="Leads by location"><Bars data={byLocation} series={[["assigned", "Assigned"], ["unassigned", "Unassigned"]]} stacked /></Card>
        <Card title="Leads by status"><Donut data={byStatus} /></Card>
        <Card title="Leads by role"><Bars data={roles.map((r) => ({ name: r.role, value: r.total }))} /></Card>
        <Card title="Role-wise conversion %"><Bars data={roles.map((r) => ({ name: r.role, value: r.rate }))} /></Card>
        <Card title="Role-wise analytics" className="lg:col-span-2"><RoleTable rows={roles} /></Card>
        <Card title="Recruiter-wise lead distribution"><Bars data={perf.map((p) => ({ name: p.name, value: p.assigned }))} /></Card>
        <Card title={isSuper ? "Recent activities" : "Recent recruiter activities"}>
          <RecentLogs logs={logs.filter((l) => isSuper || l.user_role === "recruiter").slice(0, 6)} />
        </Card>
        <Card title="Recruiter performance" className="lg:col-span-2"><PerfTable rows={perf} /></Card>
      </div>
    </>
  );
}
