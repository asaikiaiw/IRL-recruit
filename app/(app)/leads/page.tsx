import { requireUser } from "@/lib/auth";
import { runAs } from "@/lib/db";
import { recruitersIn } from "@/lib/types";
import { getAdditions, getLeads, getOptions, getUsers } from "@/lib/data";
import { LeadsTable } from "@/components/tables";
import { NewCandidates } from "@/components/candidates";
import { Card, PageHeader } from "@/components/ui";

export default async function LeadsPage() {
  const user = await requireUser("super_admin", "admin", "recruiter");
  const { leads, users, options, additions } = await runAs(user.id, async (tx) => ({ leads: await getLeads(tx), users: await getUsers(tx), options: await getOptions(tx),
    additions: user.role === "recruiter" ? await getAdditions(tx) : [] }));
  const mine = user.role === "recruiter";
  return (
    <>
      <PageHeader title={mine ? "My Leads" : "Lead Management"} subtitle={mine ? "Only leads assigned to you" : "All uploaded leads"} />
      {mine && <div className="mb-4"><NewCandidates rows={additions} options={options} /></div>}
      <Card><LeadsTable leads={leads} options={options} mine={mine} superAdmin={user.role === "super_admin"} team={recruitersIn(users).map((u) => u.id)} recruiters={recruitersIn(users).filter((u) => u.status === "active")} /></Card>
    </>
  );
}
