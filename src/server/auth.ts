import bcrypt from "bcryptjs";
import type { Executor } from "./db/index.js";
import { sign, verify } from "./signing.js";

export const TOKEN_TTL_MS = 12 * 60 * 60 * 1000;
const PURPOSE = "api_access";
const DUMMY_DIGEST = bcrypt.hashSync("unused", 10);

export interface AuthUser {
  id: number;
  username: string;
  password_digest: string;
  is_admin: boolean;
}

export function hashPassword(password: string): string {
  return bcrypt.hashSync(password, 10);
}

// The bcrypt salt is embedded in the digest, so binding to it revokes tokens on password change.
function passwordSalt(digest: string): string {
  return digest.slice(0, 29).slice(-10);
}

export async function findUserByUsername(db: Executor, username: string): Promise<AuthUser | undefined> {
  const row = await db.selectFrom("bookfall_users").selectAll().where("username", "=", username).executeTakeFirst();
  return row && { ...row, is_admin: Boolean(row.is_admin) };
}

export async function authenticate(db: Executor, username: unknown, password: unknown): Promise<AuthUser | undefined> {
  if (typeof username !== "string" || typeof password !== "string" || password === "") return undefined;
  const user = await findUserByUsername(db, username);
  const valid = await bcrypt.compare(password, user?.password_digest ?? DUMMY_DIGEST);
  return user && valid ? user : undefined;
}

export function generateToken(secret: string, user: AuthUser, now = Date.now()): string {
  return sign(secret, PURPOSE, { uid: user.id, exp: now + TOKEN_TTL_MS, salt: passwordSalt(user.password_digest) });
}

export async function userForToken(
  db: Executor,
  secret: string,
  token: string,
  now = Date.now(),
): Promise<AuthUser | undefined> {
  const payload = verify(secret, PURPOSE, token) as { uid?: unknown; exp?: unknown; salt?: unknown } | undefined;
  if (!payload || typeof payload.uid !== "number" || typeof payload.exp !== "number" || payload.exp <= now) {
    return undefined;
  }
  const row = await db.selectFrom("bookfall_users").selectAll().where("id", "=", payload.uid).executeTakeFirst();
  if (!row || passwordSalt(row.password_digest) !== payload.salt) return undefined;
  return { ...row, is_admin: Boolean(row.is_admin) };
}
