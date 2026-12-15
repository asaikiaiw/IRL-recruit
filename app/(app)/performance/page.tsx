import { requireUser } from "@/lib/auth";
import { runAs } from "@/lib/db";
import { recruitersIn } from "@/lib/types";
import { getActivities, getLeads, getUsers } from "@/lib/data";
import { performance } from "@/lib/perf";
import { Bars } from "@/components/charts";
import { PerfTable } from "@/components/tables";
import { Card, PageHeader } from "@/components/ui";

export default async function PerformancePage() {
  const user = await requireUser("super_admin", "admin");
  const d = await runAs(user.id, async (tx) => ({ users: await getUsers(tx), leads: await getLeads(tx), activities: await getActivities(tx) }));
  const rows = performance(recruitersIn(d.users), d.leads, d.activities);
  return (
    <>
      <PageHeader title="Recruiter Performance" subtitle="Select a recruiter to see their leads and feedback" />
      <Card title="Assigned vs converted" className="mb-4">
        <Bars data={rows.map((r) => ({ name: r.name, assigned: r.assigned, converted: r.converted }))} series={[["assigned", "Assigned"], ["converted", "Converted"]]} />
      </Card>
      <Card><PerfTable rows={rows} /></Card>
    </>
  );
}
