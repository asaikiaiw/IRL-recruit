import type { ComponentProps, ReactNode } from "react";

const cx = (...c: (string | false | undefined)[]) => c.filter(Boolean).join(" ");

const buttons = {
  primary: "bg-blue-600 text-white hover:brightness-110",
  secondary: "border border-slate-300 bg-white text-slate-700 hover:bg-slate-50",
  danger: "border border-red-200 bg-white text-red-700 hover:bg-red-50",
  ghost: "text-blue-700 hover:bg-blue-50",
};
export function Button({ variant = "primary", className, ...p }: ComponentProps<"button"> & { variant?: keyof typeof buttons }) {
  return <button type="button" {...p} className={cx("inline-flex items-center justify-center gap-1.5 rounded-lg px-3 py-2 text-sm font-medium transition disabled:opacity-50", buttons[variant], className)} />;
}

const field = "w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100 disabled:bg-slate-100";
export const Input = ({ className, ...p }: ComponentProps<"input">) => <input {...p} className={cx(field, className)} />;
export const Select = ({ className, ...p }: ComponentProps<"select">) => <select {...p} className={cx(field, className)} />;
export const Textarea = ({ className, ...p }: ComponentProps<"textarea">) => <textarea {...p} className={cx(field, className)} />;
export const Field = ({ label, children }: { label: string; children: ReactNode }) => (
  <label className="block space-y-1"><span className="text-xs font-semibold text-slate-600">{label}</span>{children}</label>
);

export function Card({ title, action, children, className }: { title?: string; action?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={cx("min-w-0 rounded-xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5", className)}>
      {(title || action) && <div className="mb-3 flex items-center justify-between gap-3"><h2 className="text-sm font-semibold text-slate-900">{title}</h2>{action}</div>}
      {children}
    </section>
  );
}

export function PageHeader({ title, subtitle, children }: { title: string; subtitle?: string; children?: ReactNode }) {
  return (
    <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
      <div><h1 className="text-xl font-semibold text-slate-900">{title}</h1>{subtitle && <p className="text-sm text-slate-500">{subtitle}</p>}</div>
      <div className="flex gap-2">{children}</div>
    </div>
  );
}

const TILE_COLOURS = ["#2563eb", "#9333ea", "#0d9488", "#16a34a", "#ea580c", "#e11d48", "#d97706", "#0891b2"];
export const tileStyle = (i: number) => {
  const colour = TILE_COLOURS[i % TILE_COLOURS.length];
  return { borderColor: colour, background: `color-mix(in srgb, ${colour} 8%, var(--surface))` };
};

export function Stats({ items }: { items: [string, number | string][] }) {
  return (
    <div className="mb-5 grid grid-cols-2 gap-3 md:grid-cols-4">
      {items.map(([label, value], i) => (
        <div key={label} data-stat={label} style={tileStyle(i)} className="rounded-xl border-2 p-4 shadow-sm">
          <p className="text-xs font-medium text-slate-500">{label}</p>
          <p className="mt-1 text-2xl font-semibold text-slate-900">{value}</p>
        </div>
      ))}
    </div>
  );
}

const tones: Record<string, string> = {
  New: "bg-blue-50 text-blue-700", Contacted: "bg-indigo-50 text-indigo-700", Interested: "bg-teal-50 text-teal-700",
  "Follow-up Required": "bg-amber-50 text-amber-800", "Not Interested": "bg-rose-50 text-rose-700",
  "Invalid Number": "bg-rose-50 text-rose-700", "Converted / Successful": "bg-green-100 text-green-800",
  active: "bg-green-100 text-green-800", valid: "bg-green-100 text-green-800",
  duplicate: "bg-amber-50 text-amber-800", invalid: "bg-rose-50 text-rose-700",
};
// The hiring team's calling statuses keep the colours they have in their sheet: yellow (in progress), red (ended), green (moving forward or joined).
const SHEET_TONE: Record<string, string> = Object.fromEntries([
  ...["Yet to Reach", "Requested Call Back", "Yet To Offer"].map((s) => [s.toLowerCase(), "tone-yellow"]),
  ...["Candidate Not Interested", "Screening Reject", "Not Connected", "Round 1 Reject", "Round 1 No Show", "Training Stage No Show", "Training Reject",
    "Insufficient Document", "BGV Failed", "Offer Declined", "Round 2 Reject", "Round 2 No Show"].map((s) => [s.toLowerCase(), "tone-red"]),
  ...["Training Stage", "Document Stage", "Offered", "Joined", "Round 1 Pending", "Round 2 Pending"].map((s) => [s.toLowerCase(), "tone-green"]),
]);
// Other calling statuses come from the sheet, so colour unfamiliar ones by their wording.
function guessTone(s: string) {
  if (/(not (interested|selected|suitable|looking|eligible)|reject|invalid|wrong|declin|dropped)|^no$/i.test(s)) return tones.invalid;
  if (/follow|call ?back|later/i.test(s)) return tones["Follow-up Required"];
  if (/convert|selected|joined|hired|success|offer/i.test(s)) return tones["Converted / Successful"];
  if (/interested|shortlist|^yes$/i.test(s)) return tones.Interested;
}
export const Badge = ({ children }: { children: string }) => (
  <span className={cx("inline-block whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-medium", SHEET_TONE[children.toLowerCase()] ?? tones[children] ?? guessTone(children) ?? "bg-slate-100 text-slate-600")}>{children}</span>
);

export const Empty = ({ children }: { children: ReactNode }) => <p className="py-8 text-center text-sm text-slate-500">{children}</p>;
