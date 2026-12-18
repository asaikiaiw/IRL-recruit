import "server-only";
import { cache } from "react";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { createHash, randomBytes } from "node:crypto";
import { activeRole, getDb } from "./db";
import type { Role, SessionUser } from "./types";

export const COOKIE = "rlms_session";
export const hashToken = (t: string) => createHash("sha256").update(t).digest("hex");

// True once a reverse proxy (Caddy, Nginx, Cloudflare…) has terminated TLS in front of this app and
// forwards that fact via the standard header. Plain `next start` on 127.0.0.1 never sets it, so local
// use is unaffected; put a proxy in front before letting anyone reach this app over the internet.
export async function isHttps() {
  return (await headers()).get("x-forwarded-proto") === "https";
}

export async function createSession(userId: string) {
  const db = await getDb();
  const token = randomBytes(32).toString("base64url");
  await db.query("insert into auth.sessions (token_hash, user_id, expires_at) values ($1, $2, now() + interval '12 hours')",
    [hashToken(token), userId]);
  (await cookies()).set(COOKIE, token, { httpOnly: true, sameSite: "lax", secure: await isHttps(), path: "/", maxAge: 12 * 3600 });
}

export const getUser = cache(async (): Promise<SessionUser | null> => {
  const token = (await cookies()).get(COOKIE)?.value;
  if (!token) return null;
  const db = await getDb();
  const { rows } = await db.query<SessionUser & { extra_role: Role | null }>(
    `select p.id, p.name, p.email, p.phone, p.role, p.extra_role, p.avatar from auth.sessions s join profiles p on p.id = s.user_id
     where s.token_hash = $1 and s.expires_at > now() and p.status = 'active'`, [hashToken(token)]);
  if (!rows[0]) return null;
  const { extra_role, ...user } = rows[0];
  const roles = extra_role ? [user.role, extra_role] : [user.role];
  const chosen = await activeRole(); // the database applies the same check
  return { ...user, roles, role: roles.find((r) => r === chosen) ?? user.role };
});

export async function requireUser(...roles: Role[]) {
  const user = await getUser();
  if (!user) redirect("/login");
  if (roles.length && !roles.includes(user.role)) redirect("/dashboard");
  return user;
}