import type { RoleRow } from "@/lib/roles";
import { Empty } from "./ui";

const COLS: [keyof RoleRow, string][] = [["total", "Leads"], ["assigned", "Assigned"], ["unassigned", "Unassigned"], ["not_marked", "Not marked"],
  ["worked", "Worked"], ["interested", "Interested"], ["follow_up", "Follow-up"], ["converted", "Converted"], ["closed", "Closed"]];

// Role-wise breakdown. "Closed" means the calling status means not interested; "Not marked" has no calling status yet.
export function RoleTable({ rows }: { rows: RoleRow[] }) {
  if (!rows.length) return <Empty>No leads yet.</Empty>;
  const sum = (k: keyof RoleRow) => rows.reduce((a, r) => a + (r[k] as number), 0);
  const converted = sum("converted"), total = sum("total");
  return (
    <div className="overflow-x-auto">
      <table data-testid="role-table" className="w-full text-sm">
        <thead className="text-xs text-slate-500">
          <tr><th className="px-2 py-1 text-left">Role</th><th className="px-2 text-left">Shift</th>
            {COLS.map(([, l]) => <th key={l} className="whitespace-nowrap px-2 text-right">{l}</th>)}<th className="whitespace-nowrap px-2 text-right">Conversion</th></tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.role} data-role={r.role} className="border-t border-slate-100">
              <td className="px-2 py-1.5 font-medium">{r.role}</td><td className="px-2 py-1.5 text-slate-600">{r.shift}</td>
              {COLS.map(([k]) => <td key={k} className="px-2 py-1.5 text-right tabular-nums">{r[k]}</td>)}
              <td className="px-2 py-1.5 text-right tabular-nums">{r.rate}%</td>
            </tr>
          ))}
          <tr className="border-t-2 border-slate-200 font-semibold">
            <td className="px-2 py-1.5">All roles</td><td />
            {COLS.map(([k]) => <td key={k} className="px-2 py-1.5 text-right tabular-nums">{sum(k)}</td>)}
            <td className="px-2 py-1.5 text-right tabular-nums">{total ? Math.round((converted / total) * 100) : 0}%</td>
          </tr>
        </tbody>
      </table>
    </div>
  );
}
