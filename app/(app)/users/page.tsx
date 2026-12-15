import { requireUser } from "@/lib/auth";
import { runAs } from "@/lib/db";
import { getUsers } from "@/lib/data";
import { UsersClient } from "@/components/users";

export default async function UsersPage() {
  const me = await requireUser("super_admin", "admin");
  const users = await runAs(me.id, getUsers);
  const isSuper = me.role === "super_admin";
  return <UsersClient users={isSuper ? users : users.filter((u) => u.id !== me.id)} meId={me.id} isSuper={isSuper} />;
}
