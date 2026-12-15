import { requireUser } from "@/lib/auth";
import { runAs } from "@/lib/db";
import { SettingsForm } from "@/components/forms";
import { PageHeader } from "@/components/ui";

export default async function SettingsPage() {
  const user = await requireUser("super_admin");
  const s = await runAs(user.id, async (tx) => (await tx.query<{ org_name: string; admins_can_upload: boolean }>("select * from app_settings")).rows[0]);
  return (
    <>
      <PageHeader title="Settings" subtitle="Platform-wide, Super Admin only" />
      <SettingsForm org={s.org_name} canUpload={s.admins_can_upload} />
    </>
  );
}
