"use client";
import { Bar, BarChart, CartesianGrid, Cell, LabelList, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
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
