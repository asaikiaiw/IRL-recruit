import { notFound } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { runAs } from "@/lib/db";
import { recruitersIn } from "@/lib/types";
import { getActivities, getAssignments, getLeads, getOptions, getDeletions, getRequests, getUsers } from "@/lib/data";
import { fmtDate, fmtDateTime } from "@/lib/format";
import { AssignOne, StatusForm } from "@/components/forms";
import { DeleteLeadButton } from "@/components/deletion";
import { EditLeadButton } from "@/components/lead-edit";
import { Timeline } from "@/components/lists";
import { RecruiterRequests, RequestTable } from "@/components/requests";
import { HistoryTable } from "@/components/tables";
import { Badge, Card, PageHeader } from "@/components/ui";

export default async function LeadPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireUser("super_admin", "admin", "recruiter");
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const { lead, activities, assignments, users, options, requests, deletions } = await runAs(user.id, async (tx) => ({
    lead: (await getLeads(tx, id))[0], activities: await getActivities(tx, id),
    assignments: await getAssignments(tx, id), users: await getUsers(tx), options: await getOptions(tx), requests: await getRequests(tx, id), deletions: user.role === "recruiter" ? [] : await getDeletions(tx, id),
  }));
  if (!lead) notFound(); // includes leads that belong to another recruiter
  const isRecruiter = user.role === "recruiter";
  // The sheet's columns first, in the sheet's order.
  const info: [string, string | null][] = [
    ["Date Added", fmtDate(lead.created_at)], ["Source", lead.source], ["Candidate Name", lead.candidate_name],
    ["Phone No.", lead.phone], ["Email ID", lead.email], ["Hiring Location", lead.location], ["Role", lead.job_role],
    ["Shift", lead.shift], ["Calling Status", lead.status === "New" ? null : lead.status], ["Reason if NO", lead.reason],
    ["Assigned To", lead.recruiter_name ?? "Unassigned"], ["Assignment Date", fmtDate(lead.assigned_at)],
    ...(isRecruiter ? [] : [["Uploaded By", lead.uploaded_by_name] as [string, string | null]]),
    ["Next Follow-up", fmtDate(lead.follow_up_date)], ["Last Updated", fmtDateTime(lead.updated_at)],
    ...[["City", lead.city], ["State", lead.state]].filter(([, v]) => v) as [string, string][],
    ...Object.entries(lead.custom_fields),
  ];

  return (
    <>
      <PageHeader title={lead.candidate_name} subtitle={lead.code}>{lead.status !== "New" && <Badge>{lead.status}</Badge>}{!isRecruiter && <DeleteLeadButton lead={lead} superAdmin={user.role === "super_admin"} pendingRequest={deletions.some((d) => d.status === "pending")} />}</PageHeader>
      <div className="grid gap-4 lg:grid-cols-3">
        <div className="min-w-0 space-y-4 lg:col-span-2">
          <Card title="Lead details" action={!isRecruiter && <EditLeadButton lead={lead} options={options} />}>
            <dl className="grid gap-3 text-sm sm:grid-cols-3">
              {info.map(([k, v]) => (
                <div key={k} className="min-w-0"><dt className="text-xs text-slate-500">{k}</dt><dd className="break-words font-medium">{v || "—"}</dd></div>
              ))}
            </dl>
          </Card>
          <Card title={isRecruiter ? "My feedback and activity history" : "Feedback and activity history"}><Timeline items={activities} /></Card>
          {!isRecruiter && <Card title="Assignment history"><HistoryTable rows={assignments} /></Card>}
        </div>
        <div>
          {isRecruiter
            ? <div className="space-y-4">
              <Card title="Update status"><StatusForm lead={lead} options={options} /></Card>
              <RecruiterRequests lead={lead} options={options} requests={requests} />
            </div>
            : <div className="space-y-4">
              {requests.length > 0 && <Card title="Recruiter requests"><RequestTable rows={requests} roles={options.role} canDecide empty="" /></Card>}
              <Card title={lead.recruiter_id ? "Reassign lead" : "Assign lead"}>
                <AssignOne leadId={lead.id} currentId={lead.recruiter_id} team={recruitersIn(users).map((u) => u.id)} recruiters={recruitersIn(users).filter((u) => u.status === "active")} />
              </Card>
            </div>}
        </div>
      </div>
    </>
  );
}