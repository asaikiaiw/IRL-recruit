import { requireUser } from "@/lib/auth";
import { runAs } from "@/lib/db";
import { getAdditions, getOptions, getRequests } from "@/lib/data";
import { AdditionList } from "@/components/candidates";
import { RequestTable } from "@/components/requests";
import { Card, PageHeader } from "@/components/ui";

export default async function RequestHistoryPage() {
  const user = await requireUser("recruiter");
  const { additions, requests, options } = await runAs(user.id, async (tx) => ({ additions: await getAdditions(tx), requests: await getRequests(tx), options: await getOptions(tx) }));
  return (
    <>
      <PageHeader title="Request History" subtitle="Everything you have asked an admin for, and what they decided" />
      <div className="space-y-4">
        <Card title="New candidate requests"><AdditionList rows={additions} empty="You have not requested any new candidates." /></Card>
        <Card title="Role and email change requests"><RequestTable rows={requests} roles={options.role} canDecide={false} empty="You have not requested any role or email changes." /></Card>
      </div>
    </>
  );
}
