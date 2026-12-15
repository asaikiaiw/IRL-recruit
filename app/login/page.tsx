import { redirect } from "next/navigation";
import { getUser } from "@/lib/auth";
import { LoginForm } from "@/components/forms";
import { Wordmark } from "@/components/brand";

export default async function LoginPage() {
  if (await getUser()) redirect("/dashboard");
  return (
    <main className="flex min-h-screen items-center justify-center bg-[#0b1736] p-4">
      <div className="w-full max-w-sm rounded-2xl bg-white p-7 shadow-xl">
        <div className="mb-6 flex flex-col items-center gap-4 text-center text-[#171717]">
          <img src="/brand/icon.png" alt="" width={72} height={72} />
          <Wordmark width={210} />
          <h1 className="text-sm font-medium text-slate-500">Sign in to continue</h1>
        </div>
        <LoginForm demo={[["Super Admin", "superadmin@example.com"], ["Admin", "admin@example.com"],
          ["Niveditha", "niveditha@example.com"], ["Tanu", "tanu@example.com"], ["Interviewer", "interviewer@example.com"]]} />
      </div>
    </main>
  );
}
