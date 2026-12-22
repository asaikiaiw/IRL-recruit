import type { ReactNode } from "react";
import { Shell, type Notice } from "@/components/shell";
import { requireUser } from "@/lib/auth";
import { runAs } from "@/lib/db";
import { today } from "@/lib/format";
import { cookies } from "next/headers";
import { ThemeProvider } from "@/components/theme";
import { parseTheme, themeCookie } from "@/lib/theme";

export default async function AppLayout({ children }: { children: ReactNode }) {
  const user = await requireUser();
  const { org, notices } = await runAs(user.id, async (tx) => {
    const org = (await tx.query<{ org_name: string }>("select org_name from app_settings")).rows[0]?.org_name ?? "Instawork Recruit";
    const notices: Notice[] = [];
    if (user.role === "recruiter") {
      const { rows: [n] } = await tx.query<{ fresh: number; due: number }>(
        `select count(*) filter (where l.status = 'New')::int as fresh,
           count(*) filter (where l.follow_up_date <= $1::date and coalesce(o.stage, 'open') not in ('closed','converted'))::int as due
         from leads l left join field_options o on o.field = 'calling_status' and o.value = l.status`, [today()]);
      if (n.due) notices.push({ text: `${n.due} follow-up(s) due or overdue`, href: "/follow-ups" });
      if (n.fresh) notices.push({ text: `${n.fresh} new lead(s) waiting for first contact`, href: "/leads" });
      const { rows: [q] } = await tx.query<{ allowed: number; decided: number }>(
        `select count(*) filter (where kind = 'email' and status = 'approved')::int as allowed,
           count(*) filter (where status in ('approved','rejected','used') and not (kind = 'email' and status = 'approved') and decided_at > now() - interval '48 hours')::int as decided
         from lead_requests`);
      const { rows: [ad] } = await tx.query<{ ready: number }>("select count(*)::int as ready from lead_additions where status = 'approved'");
      if (ad.ready) notices.push({ text: `${ad.ready} approved candidate(s) ready to add to your leads`, href: "/leads" });
      if (q.allowed) notices.push({ text: `${q.allowed} email change(s) allowed. You can update them now`, href: "/leads" });
      if (q.decided) notices.push({ text: `${q.decided} request(s) answered by an admin`, href: "/leads" });
    } else if (user.role !== "interviewer") {
      const { rows: [n] } = await tx.query<{ open: number; updates: number }>(
        `select (select count(*)::int from leads l where not exists (select 1 from lead_assignments a where a.lead_id = l.id and a.assignment_status = 'active')) as open,
           (select count(*)::int from lead_activities where created_at > now() - interval '24 hours') as updates`);
      const { rows: [q] } = await tx.query<{ waiting: number }>("select count(*)::int as waiting from lead_requests where status = 'pending'");
      const { rows: [ap] } = await tx.query<{ waiting: number }>("select count(*)::int as waiting from lead_additions where status = 'pending'");
      q.waiting += ap.waiting;
      const { rows: [dl] } = await tx.query<{ waiting: number; decided: number }>(
        `select count(*) filter (where status = 'pending')::int as waiting,
           count(*) filter (where status <> 'pending' and decided_at > now() - interval '48 hours')::int as decided from lead_deletions`);
      if (user.role === "super_admin") q.waiting = q.waiting + dl.waiting;
      else if (dl.decided) notices.push({ text: `${dl.decided} lead deletion request(s) answered by the Super Admin`, href: "/requests" });
      if (q.waiting) notices.unshift({ text: `${q.waiting} request(s) waiting for your decision`, href: "/requests" });
      if (n.open) notices.push({ text: `${n.open} lead(s) waiting to be assigned`, href: "/assignment" });
      if (n.updates) notices.push({ text: `${n.updates} recruiter update(s) in the last 24 hours`, href: "/activity" });
    }
    return { org, notices };
  });
  const theme = parseTheme((await cookies()).get(themeCookie(user.id))?.value);
  return (
    <ThemeProvider userId={user.id} initial={theme}>
      <Shell user={user} org={org} notices={notices}>{children}</Shell>
    </ThemeProvider>
  );
}
