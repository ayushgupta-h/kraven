import crypto from "node:crypto";
import { cookies } from "next/headers";
import { dbGet, dbRun } from "@/lib/db";
import { generateOpaqueToken, hashSessionToken } from "./crypto";

export const SESSION_COOKIE_NAME = "internops_session";
const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000;

export interface AuthUser {
  id: string;
  email: string;
  name: string;
  createdAt: string;
}

interface SessionRow {
  session_id: string;
  user_id: string;
  email: string;
  name: string;
  user_created_at: string;
  expires_at: string;
}

export async function createSessionForUser(userId: string): Promise<string> {
  const token = generateOpaqueToken(32);
  const tokenHash = hashSessionToken(token);
  const id = crypto.randomUUID();
  const now = new Date();
  const expiresAt = new Date(now.getTime() + SESSION_TTL_MS);

  dbRun(
    `INSERT INTO sessions (id, user_id, token_hash, expires_at, created_at)
     VALUES (?, ?, ?, ?, ?)`,
    id,
    userId,
    tokenHash,
    expiresAt.toISOString(),
    now.toISOString()
  );

  const cookieStore = await cookies();
  cookieStore.set(SESSION_COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    expires: expiresAt,
  });

  return token;
}

export function getUserBySessionToken(token: string): AuthUser | null {
  if (!token) return null;
  const tokenHash = hashSessionToken(token);
  const row = dbGet<SessionRow>(
    `SELECT s.id AS session_id, s.user_id, s.expires_at,
            u.email, u.name, u.created_at AS user_created_at
     FROM sessions s
     JOIN users u ON u.id = s.user_id
     WHERE s.token_hash = ?`,
    tokenHash
  );

  if (!row) return null;
  if (new Date(row.expires_at).getTime() <= Date.now()) {
    dbRun(`DELETE FROM sessions WHERE id = ?`, row.session_id);
    return null;
  }

  return {
    id: row.user_id,
    email: row.email,
    name: row.name,
    createdAt: row.user_created_at,
  };
}

export async function getCurrentUser(): Promise<AuthUser | null> {
  const cookieStore = await cookies();
  const token = cookieStore.get(SESSION_COOKIE_NAME)?.value;
  if (!token) return null;
  return getUserBySessionToken(token);
}

export async function destroyCurrentSession(): Promise<void> {
  const cookieStore = await cookies();
  const token = cookieStore.get(SESSION_COOKIE_NAME)?.value;
  if (token) {
    dbRun(`DELETE FROM sessions WHERE token_hash = ?`, hashSessionToken(token));
  }
  cookieStore.delete(SESSION_COOKIE_NAME);
}

export async function requireUser(): Promise<AuthUser> {
  const user = await getCurrentUser();
  if (!user) {
    throw new UnauthorizedError();
  }
  return user;
}

export class UnauthorizedError extends Error {
  constructor(message = "Authentication required") {
    super(message);
    this.name = "UnauthorizedError";
  }
}
