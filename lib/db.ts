import "server-only";
import { PGlite, type Transaction } from "@electric-sql/pglite";
import { mkdirSync } from "node:fs";
import { cookies } from "next/headers";
import { setup, asUser } from "./setup.mjs";

export type Tx = Transaction;
const g = globalThis as unknown as { rlmsDb?: Promise<PGlite> };

export const ROLE_COOKIE = "rlms_role";
export const activeRole = async () => (await cookies()).get(ROLE_COOKIE)?.value ?? "";

export function getDb() {
  g.rlmsDb ??= (async () => {
    mkdirSync(".data", { recursive: true });
    const db = new PGlite(".data/pglite");
    await setup(db);
    return db;
  })().catch((e) => { g.rlmsDb = undefined; throw e; });
  return g.rlmsDb;
}

// Every application query goes through here, so Row Level Security always applies.
export async function runAs<T>(userId: string, fn: (tx: Tx) => Promise<T>): Promise<T> {
  return asUser(await getDb(), userId, fn, await activeRole()) as Promise<T>;
}
