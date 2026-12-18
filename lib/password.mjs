// Password hashing for the local prototype's auth.users table.
// Plain .mjs (not .ts) so scripts/test.mjs and scripts/reset.mjs can import it directly with `node`,
// the same way lib/setup.mjs already does.
import { randomBytes, scryptSync, timingSafeEqual } from "node:crypto";

const KEYLEN = 64;

// A failed sign-in locks the account for this long, after this many attempts.
export const MAX_ATTEMPTS = 5;
export const LOCK_MINUTES = 15;

// Stored as "salt:hash", both hex. scrypt needs no extra dependency (bcrypt/argon2 would need one).
export function hashPassword(password) {
  const salt = randomBytes(16).toString("hex");
  const hash = scryptSync(password, salt, KEYLEN).toString("hex");
  return `${salt}:${hash}`;
}

export function verifyPassword(password, stored) {
  const [salt, hash] = (stored ?? "").split(":");
  if (!salt || !hash) return false;
  const candidate = scryptSync(password, salt, KEYLEN);
  const expected = Buffer.from(hash, "hex");
  if (candidate.length !== expected.length) return false;
  return timingSafeEqual(candidate, expected);
}

// A short, unambiguous temporary password: no 0/O/1/l/I, so it is easy to read aloud or retype.
const ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789";
export function randomPassword(length = 10) {
  return Array.from(randomBytes(length), (b) => ALPHABET[b % ALPHABET.length]).join("");
}