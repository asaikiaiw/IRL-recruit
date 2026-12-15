"use client";
import Link from "next/link";
import { useState } from "react";
import { Modal } from "./client";
import { Empty, tileStyle } from "./ui";

export type TileRow = { id: string; name: string; href?: string; detail?: string; value?: number | string };
export type Tile = {
  label: string; value: number | string;
  title: string; // heading of the list that opens
  column?: string; // heading of the value column
  ranked?: boolean;
  rows: TileRow[];
  link?: [href: string, text: string];
};

const MEDALS = ["🥇", "🥈", "🥉"];

// Dashboard tiles. Each one opens the list of people (or leads) behind its number.
export function DashboardTiles({ tiles }: { tiles: Tile[] }) {
  const [open, setOpen] = useState<number | null>(null);
  const tile = open === null ? null : tiles[open];
  return (
    <>
      <div className="mb-5 grid grid-cols-2 gap-3 md:grid-cols-4">
        {tiles.map((t, i) => (
          <button key={t.label} data-stat={t.label} onClick={() => setOpen(i)} aria-haspopup="dialog"
            style={tileStyle(i)} className="rounded-xl border-2 p-4 text-left shadow-sm transition hover:-translate-y-0.5 hover:shadow-md">
            <span className="block text-xs font-semibold text-slate-600">{t.label}</span>
            <span className="mt-1 block text-2xl font-bold text-slate-900">{t.value}</span>
            <span className="mt-1 block text-xs text-slate-500">View details →</span>
          </button>
        ))}
      </div>
      {tile && (
        <Modal title={tile.title} onClose={() => setOpen(null)}>
          {!tile.rows.length ? <Empty>Nothing to show yet.</Empty> : (
            <table className="w-full text-sm">
              <thead className="text-xs text-slate-500">
                <tr>{tile.ranked && <th className="w-10 py-1 text-left">Rank</th>}<th className="py-1 text-left">Name</th><th className="py-1 text-right">{tile.column}</th></tr>
              </thead>
              <tbody>
                {tile.rows.map((r, i) => (
                  <tr key={r.id} className="border-t border-slate-100">
                    {tile.ranked && <td className="py-2 font-semibold">{MEDALS[i] ?? i + 1}</td>}
                    <td className="py-2">
                      {r.href ? <Link href={r.href} className="font-medium text-blue-700 hover:underline">{r.name}</Link> : <span className="font-medium">{r.name}</span>}
                      {r.detail && <span className="block text-xs text-slate-500">{r.detail}</span>}
                    </td>
                    <td className="py-2 text-right text-base font-bold">{r.value}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          {tile.link && <Link href={tile.link[0]} className="mt-4 inline-block text-sm font-medium text-blue-700 hover:underline">{tile.link[1]} →</Link>}
        </Modal>
      )}
    </>
  );
}
