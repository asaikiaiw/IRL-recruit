import { requireUser } from "@/lib/auth";
import { runAs } from "@/lib/db";
import { getOptions } from "@/lib/data";
import { StatusManager } from "@/components/statuses";
import { PageHeader } from "@/components/ui";

export default async function StatusesPage() {
  const user = await requireUser("super_admin", "admin");
  const { options, used } = await runAs(user.id, async (tx) => ({
    options: await getOptions(tx),
    used: (await tx.query<{ status: string; n: number }>("select status, count(*)::int as n from leads group by status")).rows,
  }));
  return (
    <>
      <PageHeader title="Calling Status" subtitle="The options recruiters choose from" />
      <StatusManager statuses={options.calling_status} used={Object.fromEntries(used.map((u) => [u.status, u.n]))} />
    </>
  );
}
