import { requireUser } from "@/lib/auth";
import { runAs } from "@/lib/db";
import { recruitersIn } from "@/lib/types";
import { getLeads, getOptions, getUsers } from "@/lib/data";
import { LeadsTable } from "@/components/tables";
import { Card, PageHeader } from "@/components/ui";

export default async function LeadsPage() {
  const user = await requireUser("super_admin", "admin", "recruiter");
  const { leads, users, options } = await runAs(user.id, async (tx) => ({ leads: await getLeads(tx), users: await getUsers(tx), options: await getOptions(tx) }));
  const mine = user.role === "recruiter";
  return (
    <>
      <PageHeader title={mine ? "My Leads" : "Lead Management"} subtitle={mine ? "Only leads assigned to you" : "All uploaded leads"} />
      <Card><LeadsTable leads={leads} options={options} mine={mine} team={recruitersIn(users).map((u) => u.id)} recruiters={recruitersIn(users).filter((u) => u.status === "active")} /></Card>
    </>
  );
}
