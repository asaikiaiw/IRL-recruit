import { requireUser } from "@/lib/auth";
import { runAs } from "@/lib/db";
import { getAdditions, getDeletions, getOptions, getRequests } from "@/lib/data";
import { AdditionTable } from "@/components/candidates";
import { DeletionTable } from "@/components/deletion";
import { RequestTable } from "@/components/requests";
import { Card, PageHeader } from "@/components/ui";

export default async function RequestsPage() {
  const user = await requireUser("super_admin", "admin");
  const { rows, options, additions, deletions } = await runAs(user.id, async (tx) => ({ rows: await getRequests(tx), options: await getOptions(tx), additions: await getAdditions(tx), deletions: await getDeletions(tx) }));
  const isSuper = user.role === "super_admin";
  const waiting = rows.filter((r) => r.status === "pending");
  return (
    <>
      <PageHeader title="Requests" subtitle="Role and email changes, and new candidates, asked for by recruiters" />
      <div className="space-y-4">
        <Card title={isSuper ? `Lead deletions waiting for you (${deletions.filter((d) => d.status === "pending").length})` : "Your lead deletion requests"}>
          <DeletionTable rows={isSuper ? deletions.filter((d) => d.status === "pending") : deletions} canDecide={isSuper} empty={isSuper ? "No deletion requests waiting." : "You have not asked to delete any lead. Use Request deletion on a lead's page."} />
        </Card>
        {isSuper && <Card title="Decided lead deletions"><DeletionTable rows={deletions.filter((d) => d.status !== "pending")} canDecide={false} empty="Nothing decided yet." /></Card>}
        <Card title={`New candidates waiting (${additions.filter((a) => a.status === "pending").length})`}>
          <AdditionTable rows={additions.filter((a) => a.status === "pending")} canDecide empty="No new candidates waiting." />
        </Card>
        <Card title={`Waiting for your decision (${waiting.length})`}>
          <RequestTable rows={waiting} roles={options.role} canDecide empty="No requests waiting." />
        </Card>
        <Card title="Decided new candidates">
          <AdditionTable rows={additions.filter((a) => a.status !== "pending")} canDecide={false} empty="Nothing decided yet." />
        </Card>
        <Card title="Decided">
          <RequestTable rows={rows.filter((r) => r.status !== "pending")} roles={options.role} canDecide={false} empty="Nothing decided yet." />
        </Card>
      </div>
    </>
  );
}
