import { requireUser } from "@/lib/auth";
import { runAs } from "@/lib/db";
import { getLogs } from "@/lib/data";
import { LogsTable } from "@/components/tables";
import { Card, PageHeader } from "@/components/ui";

export default async function ActivityPage() {
  const user = await requireUser("super_admin", "admin");
  const logs = await runAs(user.id, (tx) => getLogs(tx, 2000));
  return (
    <>
      <PageHeader title="Activity Logs" subtitle={user.role === "super_admin" ? "Complete audit trail" : "Your actions and those of your recruiters"} />
      <Card><LogsTable logs={logs} /></Card>
    </>
  );
}
