import type { PerfRow } from "@/components/tables";
import type { Tile, TileRow } from "@/components/tiles";
import { isContacted, isOpen, type Lead, type Stage, type User } from "./types";
import { count } from "./format";

// Recruiters ordered by one measure; ties go to more conversions, then the higher conversion rate.
function rank(perf: PerfRow[], measure: (p: PerfRow) => number): TileRow[] {
  return [...perf]
    .sort((a, b) => measure(b) - measure(a) || b.converted - a.converted || b.rate - a.rate || b.worked - a.worked || a.name.localeCompare(b.name))
    .map((p) => ({ id: p.id, name: p.name, href: `/users/${p.id}`, value: measure(p), detail: `${p.assigned} assigned · ${p.converted} converted (${p.rate}%)` }));
}

const person = (u: User, detail: string, value?: number | string): TileRow => ({ id: u.id, name: u.name, href: `/users/${u.id}`, detail, value });

const byPlace = (leads: Lead[]): TileRow[] => count(leads, (l) => l.location).sort((a, b) => b.value - a.value)
  .map((c) => ({ id: c.name, name: c.name, value: c.value }));

export function staffTiles(isSuper: boolean, users: User[], recruiters: User[], leads: Lead[], perf: PerfRow[]): Tile[] {
  const admins = users.filter((u) => u.roles.includes("admin"));
  const interviewers = users.filter((u) => u.roles.includes("interviewer"));
  const assigned = leads.filter((l) => l.recruiter_id);
  const unassigned = leads.filter((l) => !l.recruiter_id);
  const active = assigned.filter((l) => isOpen(l.stage));

  const top = (label: string, value: number, title: string, column: string, measure: (p: PerfRow) => number, rows = perf): Tile =>
    ({ label, value, title, column, ranked: true, rows: rank(rows, measure), link: ["/performance", "Open full performance report"] });

  const recruiterTile = (label: string) => top(label, recruiters.length, "Top recruiters by conversions", "Converted", (p) => p.converted);
  const activeAssigned = top("Total Active Leads", active.length, "Recruiters by active leads", "Active",
    (p) => active.filter((l) => l.recruiter_id === p.id).length);
  const waiting = (label: string): Tile => ({ label, value: unassigned.length, title: "Unassigned leads by location", column: "Leads",
    rows: byPlace(unassigned), link: ["/assignment", "Assign these leads"] });

  if (!isSuper) {
    return [
      recruiterTile("Total Recruiters"),
      { label: "Total Leads Uploaded", value: leads.length, title: "Leads by city", column: "Leads", rows: byPlace(leads), link: ["/leads", "Open Lead Management"] },
      top("Total Leads Assigned", assigned.length, "Recruiters by assigned leads", "Assigned", (p) => p.assigned),
      waiting("Pending Assignments"),
      activeAssigned,
    ];
  }
  return [
    { label: "Total Admins", value: admins.length, title: "Admins", link: ["/users", "Open User Management"],
      rows: admins.map((a) => person(a, a.email)) },
    recruiterTile("Total Recruiters"),
    { label: "Total Interviewers", value: interviewers.length, title: "Interviewers", link: ["/users", "Open User Management"],
      rows: interviewers.map((u) => person(u, u.email)) },
    { label: "Total Leads", value: leads.length, title: "Leads by city", column: "Leads", rows: byPlace(leads), link: ["/leads", "Open Lead Management"] },
    top("Assigned Leads", assigned.length, "Recruiters by assigned leads", "Assigned", (p) => p.assigned),
    waiting("Unassigned Leads"),
    top("Conversions", perf.reduce((s, p) => s + p.converted, 0), "Top recruiters by conversions", "Converted", (p) => p.converted),
  ];
}

export function recruiterTiles(leads: Lead[], due: Lead[]): Tile[] {
  const tile = (label: string, list: Lead[], link: [string, string] = ["/leads", "Open My Leads"]): Tile => ({
    label, value: list.length, title: label, column: "Status", link,
    rows: list.map((l) => ({ id: l.id, name: l.candidate_name, href: `/leads/${l.id}`, detail: `${l.phone} · ${l.location}`, value: "" })),
  });
  const of = (stage: Stage) => leads.filter((l) => l.stage === stage);
  return [
    tile("My Total Leads", leads), tile("New Leads", leads.filter((l) => l.status === "New")),
    tile("Contacted", leads.filter((l) => isContacted(l.status))), tile("Interested", of("interested")),
    tile("Follow-ups Due", due, ["/follow-ups", "Open Follow-ups"]), tile("Follow-up Required", of("follow_up")),
    tile("Not Interested", of("closed")), tile("Successful Conversions", of("converted")),
  ];
}
