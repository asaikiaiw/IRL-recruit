import { requireUser } from "@/lib/auth";
import { runAs } from "@/lib/db";
import { recruitersIn } from "@/lib/types";
import { getAssignments, getLeads, getUsers } from "@/lib/data";
import { AssignmentClient } from "@/components/assignment";
import { PageHeader } from "@/components/ui";

export default async function AssignmentPage() {
  const user = await requireUser("super_admin", "admin");
  const { leads, users, history } = await runAs(user.id, async (tx) => ({
    leads: await getLeads(tx), users: await getUsers(tx), history: await getAssignments(tx),
  }));
  return (
    <>
      <PageHeader title="Lead Assignment" subtitle="Distribute leads by location" />
      <AssignmentClient leads={leads} history={history} team={recruitersIn(users)} recruiters={recruitersIn(users).filter((u) => u.status === "active")} />
    </>
  );
}
