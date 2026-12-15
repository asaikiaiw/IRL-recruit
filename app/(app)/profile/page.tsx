import { requireUser } from "@/lib/auth";
import { ROLE_LABEL } from "@/lib/types";
import { ProfileForms } from "@/components/forms";
import { Card, PageHeader } from "@/components/ui";
import { ThemeOptions } from "@/components/theme";
import { PhotoCard } from "@/components/photo";

export default async function ProfilePage() {
  const user = await requireUser();
  return (
    <>
      <PageHeader title="My Profile" subtitle={`${ROLE_LABEL[user.role]} · ${user.email}`} />
      <PhotoCard name={user.name} avatar={user.avatar} />
      <ProfileForms name={user.name} phone={user.phone ?? ""} />
      <Card title="Theme" className="mt-4"><ThemeOptions /></Card>
    </>
  );
}
