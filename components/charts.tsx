"use client";
import { Bar, BarChart, CartesianGrid, Cell, LabelList, Legend, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Empty } from "./ui";

const INK = "var(--color-slate-500)";
const SERIES = ["var(--chart-1)", "var(--chart-2)"];
const PALETTE = ["#2563eb", "#ea580c", "#16a34a", "#9333ea", "#e11d48", "#0891b2", "#d97706", "#db2777"];
// Matches the status badges. Every bar is also named on the axis, so colour is never the only cue.
const STATUS: Record<string, string> = {
  New: "#2563eb", "Not Contacted": "#64748b", Contacted: "#9333ea", Interested: "#0d9488", "Follow-up Required": "#d97706",
  "Not Interested": "#e11d48", "No Response": "#0891b2", "Invalid Number": "#dc2626", "Converted / Successful": "#16a34a",
};

// Horizontal bars keep long category names readable on narrow screens.
export function Bars({ data, series = [["value", "Leads"]], stacked }: {
  data: Record<string, string | number>[]; series?: [string, string][]; stacked?: boolean;
}) {
  if (!data.length) return <Empty>No data yet.</Empty>;
  const multi = series.length > 1;
  // A single-series chart colours each category; the colour follows the name, not its rank.
  const names = data.map((d) => String(d.name)).sort();
  const colour = (name: string) => STATUS[name] ?? PALETTE[names.indexOf(name) % PALETTE.length];
  return (
    <ResponsiveContainer width="100%" height={Math.max(180, data.length * (multi && !stacked ? 54 : 38) + (multi ? 50 : 20))}>
      <BarChart data={data} layout="vertical" margin={{ left: 0, right: 32, top: 0, bottom: 0 }} barGap={2}>
        <CartesianGrid horizontal={false} stroke="var(--color-slate-200)" />
        <XAxis type="number" allowDecimals={false} tick={{ fontSize: 11, fill: INK }} axisLine={false} tickLine={false} />
        <YAxis type="category" dataKey="name" width={130} interval={0} tick={{ fontSize: 12, fill: "var(--color-slate-700)" }} tickLine={false} axisLine={{ stroke: "var(--color-slate-300)" }} />
        <Tooltip cursor={{ fill: "var(--color-slate-100)" }} contentStyle={{ fontSize: 12, borderRadius: 8, background: "var(--surface)", border: "1px solid var(--color-slate-200)" }} />
        {multi && <Legend iconType="square" wrapperStyle={{ fontSize: 12 }} formatter={(v) => <span style={{ color: INK }}>{v}</span>} />}
        {series.map(([key, label], i) => (
          <Bar key={key} dataKey={key} name={label} fill={SERIES[i]} stackId={stacked ? "s" : undefined} maxBarSize={24}
            radius={stacked && i === 0 ? 0 : [0, 6, 6, 0]} stroke="var(--surface)" strokeWidth={stacked ? 2 : 0} isAnimationActive={false}>
            {!multi && data.map((d) => <Cell key={String(d.name)} fill={colour(String(d.name))} />)}
            {!multi && <LabelList dataKey={key} position="right" style={{ fontSize: 12, fontWeight: 600, fill: "var(--color-slate-800)" }} />}
          </Bar>
        ))}
      </BarChart>
    </ResponsiveContainer>
  );
}

// The hiring sheet's colours: yellow (in progress), red (ended), green (moving forward or joined), a few shades each so slices stay apart.
const YELLOW = ["#e8b923", "#f2cf5b", "#c99a0a"];
const RED = ["#d9534f", "#e8807b", "#b3261e", "#f0a39f", "#c44a45", "#8f2a26", "#e06a65", "#a83b37", "#f4b9b5", "#cf6560", "#7d211e", "#dd8f8b"];
const GREEN = ["#2e9e57", "#5cb97c", "#1d7a41", "#8ed0a2", "#47a86a", "#145c31"];
const TONE: Record<string, string[]> = {
  yellow: YELLOW, red: RED, green: GREEN,
};
const FAMILY: Record<string, keyof typeof TONE> = Object.fromEntries([
  ...["Yet to Reach", "Requested Call Back", "Yet To Offer"].map((s) => [s, "yellow"]),
  ...["Candidate Not Interested", "Screening Reject", "Not Connected", "Round 1 Reject", "Round 1 No Show", "Training Stage No Show", "Training Reject",
    "Insufficient Document", "BGV Failed", "Offer Declined", "Round 2 Reject", "Round 2 No Show"].map((s) => [s, "red"]),
  ...["Training Stage", "Document Stage", "Offered", "Joined", "Round 1 Pending", "Round 2 Pending"].map((s) => [s, "green"]),
]);

// A compact ring for a list with many categories: only categories that have leads are drawn, the rest are not listed.
export function Donut({ data, label = "Leads" }: { data: Record<string, string | number>[]; label?: string }) {
  const rows = data.map((d) => ({ name: String(d.name), value: Number(d.value) })).filter((d) => d.value > 0).sort((a, b) => b.value - a.value);
  if (!rows.length) return <Empty>No data yet.</Empty>;
  const used: Record<string, number> = {};
  const colours = rows.map((r) => {
    const family = FAMILY[r.name];
    if (!family) return STATUS[r.name] ?? PALETTE[rows.indexOf(r) % PALETTE.length];
    const shade = used[family] = (used[family] ?? -1) + 1;
    return TONE[family][shade % TONE[family].length];
  });
  const total = rows.reduce((s, r) => s + r.value, 0);
  return (
    <div className="flex flex-col items-center gap-3 sm:flex-row sm:items-center" data-testid="donut">
      <div className="relative h-52 w-52 shrink-0">
        <ResponsiveContainer width="100%" height="100%">
          <PieChart>
            <Pie data={rows} dataKey="value" nameKey="name" innerRadius="62%" outerRadius="100%" paddingAngle={rows.length > 1 ? 2 : 0} stroke="var(--surface)" strokeWidth={2} isAnimationActive={false}>
              {rows.map((r, i) => <Cell key={r.name} fill={colours[i]} />)}
            </Pie>
            <Tooltip contentStyle={{ fontSize: 12, borderRadius: 8, background: "var(--surface)", border: "1px solid var(--color-slate-200)" }} />
          </PieChart>
        </ResponsiveContainer>
        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
          <span className="text-2xl font-semibold text-slate-900">{total}</span><span className="text-xs text-slate-500">{label}</span>
        </div>
      </div>
      <ul className="grid w-full min-w-0 flex-1 gap-x-4 gap-y-1 text-sm sm:grid-cols-1">
        {rows.map((r, i) => (
          <li key={r.name} className="flex min-w-0 items-center gap-2">
            <span className="h-2.5 w-2.5 shrink-0 rounded-sm" style={{ background: colours[i] }} />
            <span className="min-w-0 flex-1 truncate text-slate-700" title={r.name}>{r.name}</span>
            <span className="font-semibold text-slate-900">{r.value}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
