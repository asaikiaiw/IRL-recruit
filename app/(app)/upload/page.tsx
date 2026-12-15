import { requireUser } from "@/lib/auth";
import { runAs } from "@/lib/db";
import { fmtDateTime } from "@/lib/format";
import { UploadClient } from "@/components/upload";
import { Card, Empty, PageHeader } from "@/components/ui";

type Batch = { id: string; file_name: string; total_rows: number; successful_rows: number; duplicate_rows: number; invalid_rows: number; name: string; created_at: Date };

export default async function UploadPage() {
  const user = await requireUser("super_admin", "admin");
  const { batches, allowed } = await runAs(user.id, async (tx) => ({
    batches: (await tx.query<Batch>(`select b.*, d.name from upload_batches b left join directory() d on d.id = b.uploaded_by order by b.created_at desc limit 20`)).rows,
    allowed: (await tx.query<{ admins_can_upload: boolean }>("select admins_can_upload from app_settings")).rows[0].admins_can_upload,
  }));
  return (
    <>
      <PageHeader title="Upload Leads" subtitle="Import candidates from Excel or CSV" />
      {user.role === "admin" && !allowed
        ? <Card><Empty>Lead upload is currently disabled for Admins. Ask your Super Admin.</Empty></Card>
        : <UploadClient />}
      <Card title="Upload history" className="mt-5">
        {!batches.length ? <Empty>No uploads yet.</Empty> : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="text-xs text-slate-500"><tr>{["File", "Total", "Imported", "Duplicate", "Invalid", "Uploaded By", "When"].map((h) => <th key={h} className="px-2 py-1">{h}</th>)}</tr></thead>
              <tbody>
                {batches.map((b) => (
                  <tr key={b.id} className="border-t border-slate-100">
                    {[b.file_name, b.total_rows, b.successful_rows, b.duplicate_rows, b.invalid_rows, b.name, fmtDateTime(b.created_at)].map((v, i) => <td key={i} className="whitespace-nowrap px-2 py-1.5">{v}</td>)}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </>
  );
}
