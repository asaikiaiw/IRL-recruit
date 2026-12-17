import { requireUser } from "@/lib/auth";
import { runAs } from "@/lib/db";
import { getOptions } from "@/lib/data";
import { ControlCentral } from "@/components/control";
import { PageHeader } from "@/components/ui";

export default async function ControlPage() {
  const user = await requireUser("super_admin", "admin");
  const { options, statuses, roles } = await runAs(user.id, async (tx) => ({
    options: await getOptions(tx),
    statuses: (await tx.query<{ k: string; n: number }>("select status as k, count(*)::int as n from leads group by status")).rows,
    roles: (await tx.query<{ k: string; n: number }>("select job_role as k, count(*)::int as n from leads where job_role is not null group by job_role")).rows,
  }));
  const tally = (rows: { k: string; n: number }[]) => Object.fromEntries(rows.map((r) => [r.k, r.n]));
  return (
    <>
      <PageHeader title="Control Central" subtitle="Calling statuses, roles and shifts" />
      <ControlCentral options={options} statusUsed={tally(statuses)} roleUsed={tally(roles)} />
    </>
  );
}
