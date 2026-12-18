import { redirect } from "next/navigation";
import { getUser } from "@/lib/auth";
import { DEMO_PASSWORD } from "@/lib/setup.mjs";
import { LoginForm } from "@/components/forms";
import { Wordmark } from "@/components/brand";

// The one-click demo buttons put every seeded account's password in the page itself — fine on your
// own machine or LAN, a credential leak to the whole internet once this is reachable publicly.
// Set SHOW_DEMO_LOGINS=0 before exposing this app, and they disappear (the emails still work to sign
// in by hand, so keep using "Change password" to get real accounts off the shared demo password).
const SHOW_DEMO_LOGINS = process.env.SHOW_DEMO_LOGINS !== "0";

export default async function LoginPage() {
  if (await getUser()) redirect("/dashboard");
  const demo: [string, string, string][] = SHOW_DEMO_LOGINS ? [
    ["Super Admin", "superadmin@example.com", DEMO_PASSWORD], ["Admin", "admin@example.com", DEMO_PASSWORD],
    ["Niveditha", "niveditha@example.com", DEMO_PASSWORD], ["Tanu", "tanu@example.com", DEMO_PASSWORD],
    ["Interviewer", "interviewer@example.com", DEMO_PASSWORD],
  ] : [];
  return (
    <main className="flex min-h-screen items-center justify-center bg-[#0b1736] p-4">
      <div className="w-full max-w-sm rounded-2xl bg-white p-7 shadow-xl">
        <div className="mb-6 flex flex-col items-center gap-4 text-center text-[#171717]">
          <img src="/brand/icon.png" alt="" width={72} height={72} />
          <Wordmark width={210} />
          <h1 className="text-sm font-medium text-slate-500">Sign in to continue</h1>
        </div>
        <LoginForm demo={demo} />
      </div>
    </main>
  );
}