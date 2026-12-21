"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { BarChart3, Bell, CalendarClock, ClipboardList, Inbox, FileText, History, LayoutDashboard, LogOut, Menu, Palette, Settings, Shuffle, SlidersHorizontal, Upload, User, Users, X } from "lucide-react";
import { logout, switchRole } from "@/app/actions";
import { ThemeOptions } from "./theme";
import { Avatar } from "./avatar";
import { ROLE_LABEL, type Role, type SessionUser } from "@/lib/types";

type Item = [string, string, typeof Bell];
const manage = (users: string, perf: string, reports: string): Item[] => [
  ["/dashboard", "Dashboard", LayoutDashboard], ["/users", users, Users], ["/leads", "Lead Management", ClipboardList],
  ["/upload", "Upload Leads", Upload], ["/assignment", "Lead Assignment", Shuffle], ["/requests", "Requests", Inbox], ["/control", "Control Central", SlidersHorizontal], ["/performance", perf, BarChart3],
  ["/reports", reports, FileText], ["/activity", "Activity Logs", History],
];
const NAV: Record<Role, Item[]> = {
  super_admin: [...manage("User Management", "Recruiter Performance", "Reports & Analytics"), ["/settings", "Settings", Settings]],
  admin: manage("Team", "Performance", "Reports"),
  recruiter: [["/dashboard", "Dashboard", LayoutDashboard], ["/leads", "My Leads", ClipboardList], ["/follow-ups", "Follow-ups", CalendarClock], ["/request-history", "Request History", Inbox],
    ["/history", "Activity History", History], ["/profile", "My Profile", User]],
  interviewer: [["/dashboard", "Home", LayoutDashboard], ["/profile", "My Profile", User]],
};

export type Notice = { text: string; href: string };

export function Shell({ user, org, notices, children }: { user: SessionUser; org: string; notices: Notice[]; children: ReactNode }) {
  const path = usePathname();
  const [open, setOpen] = useState(false);
  const [menu, setMenu] = useState<"" | "bell" | "me" | "theme">("");
  const close = () => { setOpen(false); setMenu(""); };

  // Header popups close on a click anywhere else, or on Escape.
  const menus = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!menu) return;
    const outside = (e: PointerEvent) => {
      const inside = (e.target as Element).closest("[data-menu]");
      if (!inside || !menus.current?.contains(inside)) setMenu("");
    };
    const escape = (e: KeyboardEvent) => e.key === "Escape" && setMenu("");
    document.addEventListener("pointerdown", outside);
    document.addEventListener("keydown", escape);
    return () => { document.removeEventListener("pointerdown", outside); document.removeEventListener("keydown", escape); };
  }, [menu]);

  return (
    <div className="min-h-screen lg:pl-60">
      {open && <div className="fixed inset-0 z-30 bg-black/50 lg:hidden" onClick={close} />}
      <aside className={`sidebar fixed inset-y-0 left-0 z-40 flex w-60 flex-col bg-[#0b1736] text-slate-300 transition-transform lg:translate-x-0 ${open ? "" : "-translate-x-full"}`}>
        <div className="flex items-center justify-between px-5 py-4">
          <div className="flex min-w-0 items-center gap-3">
            <img src="/brand/icon.png" alt="" width={40} height={40} className="shrink-0" />
            <p className="min-w-0 leading-tight">
              <span className="block truncate text-xl font-semibold text-white">{org.split(" ")[0]}</span>
              <span className="block truncate text-sm font-light text-slate-300">{org.split(" ").slice(1).join(" ")}</span>
            </p>
          </div>
          <button aria-label="Close menu" className="lg:hidden" onClick={close}><X size={18} /></button>
        </div>
        <nav className="flex-1 space-y-1 overflow-y-auto px-3">
          {NAV[user.role].map(([href, label, Icon]) => (
            <Link key={href} href={href} onClick={close}
              className={`flex items-center gap-3 rounded-lg px-3 py-2 text-sm ${path === href || path.startsWith(href + "/") ? "bg-blue-600 text-white" : "hover:bg-white/10"}`}>
              <Icon size={16} />{label}
            </Link>
          ))}
        </nav>
        <div data-testid="sidebar-user" className="mx-3 flex items-center gap-3 border-t border-white/10 px-2 pt-3">
          <Avatar name={user.name} src={user.avatar} size={36} />
          <div className="min-w-0">
            <p className="truncate text-sm font-semibold text-white">{user.name}</p>
            <p className="text-xs text-slate-400">{ROLE_LABEL[user.role]}</p>
          </div>
        </div>
        {user.roles.length > 1 && (
          <label className="mx-5 mt-3 block text-xs text-slate-400">
            Switch workspace
            <select value={user.role} onChange={(e) => switchRole(e.target.value as Role)}
              className="mt-1 w-full rounded-lg border border-white/20 bg-[#0b1736] px-2 py-1.5 text-sm text-white">
              {user.roles.map((r) => <option key={r} value={r}>{ROLE_LABEL[r]}</option>)}
            </select>
          </label>
        )}
        <form action={logout} className="p-3">
          <button className="flex w-full items-center gap-3 rounded-lg px-3 py-2 text-sm hover:bg-white/10"><LogOut size={16} />Log out</button>
        </form>
      </aside>

      <header className="sticky top-0 z-20 flex items-center gap-3 border-b border-slate-200 bg-white px-4 py-3 sm:px-6">
        <button aria-label="Open menu" className="lg:hidden" onClick={() => setOpen(true)}><Menu size={20} /></button>
        <span className="text-base font-bold text-slate-900 sm:text-lg">{ROLE_LABEL[user.role]} Workspace</span>
        <div ref={menus} className="ml-auto flex items-center gap-1 sm:gap-2">
          <div data-menu className="relative">
            <button aria-label="Choose theme" title="Choose theme" className="rounded-lg p-2 hover:bg-slate-100" onClick={() => setMenu(menu === "theme" ? "" : "theme")}>
              <Palette size={18} />
            </button>
            {menu === "theme" && (
              <div className="fixed inset-x-3 top-16 rounded-xl border border-slate-200 bg-white p-4 shadow-lg sm:absolute sm:inset-x-auto sm:right-0 sm:top-full sm:mt-2 sm:w-80">
                <ThemeOptions />
              </div>
            )}
          </div>
          <div data-menu className="relative">
            <button aria-label="Notifications" className="relative rounded-lg p-2 hover:bg-slate-100" onClick={() => setMenu(menu === "bell" ? "" : "bell")}>
              <Bell size={18} />
              {notices.length > 0 && <span className="absolute right-1 top-1 h-2 w-2 rounded-full bg-red-500" />}
            </button>
            {menu === "bell" && (
              <div className="absolute right-0 mt-2 w-72 rounded-xl border border-slate-200 bg-white p-2 shadow-lg">
                {notices.length ? notices.map((n, i) => (
                  <Link key={i} href={n.href} onClick={close} className="block rounded-lg px-3 py-2 text-sm hover:bg-slate-50">{n.text}</Link>
                )) : <p className="px-3 py-2 text-sm text-slate-500">You are all caught up.</p>}
              </div>
            )}
          </div>
          <div data-menu className="relative">
            <button aria-label="Profile menu" className="flex items-center gap-2 rounded-lg p-1 hover:bg-slate-100" onClick={() => setMenu(menu === "me" ? "" : "me")}>
              <Avatar name={user.name} src={user.avatar} />
            </button>
            {menu === "me" && (
              <div className="absolute right-0 mt-2 w-56 rounded-xl border border-slate-200 bg-white p-2 shadow-lg">
                <p className="truncate px-3 py-1 text-xs text-slate-500">{user.email}</p>
                <Link href="/profile" onClick={close} className="block rounded-lg px-3 py-2 text-sm hover:bg-slate-50">My Profile</Link>
                <form action={logout}><button className="w-full rounded-lg px-3 py-2 text-left text-sm hover:bg-slate-50">Log out</button></form>
              </div>
            )}
          </div>
        </div>
      </header>
      <main className="mx-auto max-w-7xl p-4 sm:p-6">{children}</main>
    </div>
  );
}
