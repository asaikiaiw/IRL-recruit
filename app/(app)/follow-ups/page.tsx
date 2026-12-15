import { requireUser } from "@/lib/auth";
import { runAs } from "@/lib/db";
import { getLeads } from "@/lib/data";
import { today } from "@/lib/format";
import { isOpen } from "@/lib/types";
import { FollowUps } from "@/components/lists";
import { Card, PageHeader } from "@/components/ui";

export default async function FollowUpsPage() {
  const user = await requireUser("recruiter");
  const leads = (await runAs(user.id, (tx) => getLeads(tx)))
    .filter((l) => l.follow_up_date && isOpen(l.stage))
    .sort((a, b) => a.follow_up_date!.localeCompare(b.follow_up_date!));
  const now = today();
  return (
    <>
      <PageHeader title="Follow-ups" subtitle="Open leads with a follow-up date" />
      <div className="space-y-4">
        <Card title="Overdue"><FollowUps leads={leads.filter((l) => l.follow_up_date! < now)} empty="Nothing overdue." /></Card>
        <Card title="Today"><FollowUps leads={leads.filter((l) => l.follow_up_date === now)} empty="Nothing due today." /></Card>
        <Card title="Upcoming"><FollowUps leads={leads.filter((l) => l.follow_up_date! > now)} empty="Nothing upcoming." /></Card>
      </div>
    </>
  );
}
