import { requireUser } from "@/lib/auth";
import { runAs } from "@/lib/db";
import { getActivities } from "@/lib/data";
import { Timeline } from "@/components/lists";
import { Card, PageHeader } from "@/components/ui";

export default async function HistoryPage() {
  const user = await requireUser("recruiter");
  const items = await runAs(user.id, (tx) => getActivities(tx));
  return (
    <>
      <PageHeader title="Activity History" subtitle="Your updates on leads currently assigned to you" />
      <Card><Timeline items={items.slice(0, 100)} showLead /></Card>
    </>
  );
}
