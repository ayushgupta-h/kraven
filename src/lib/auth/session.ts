import type { User } from "@supabase/supabase-js";
import type { KravenDbClient } from "@/lib/db";
import { getDbClient } from "@/lib/db";
import { isInMemoryTestDb } from "@/lib/supabase/env";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export interface AuthUser {
  id: string;
  email: string;
  name: string;
  createdAt: string;
}

export class UnauthorizedError extends Error {
  constructor(message = "Authentication required") {
    super(message);
    this.name = "UnauthorizedError";
  }
}

export function mapSupabaseAuthUser(user: User): AuthUser {
  const email = user.email || "";
  const rawName =
    typeof user.user_metadata?.name === "string" ? user.user_metadata.name.trim() : "";
  return {
    id: user.id,
    email,
    name: rawName || (email.includes("@") ? email.split("@")[0] : "Student"),
    createdAt: user.created_at || new Date().toISOString(),
  };
}

export async function getCurrentUser(): Promise<AuthUser | null> {
  if (isInMemoryTestDb()) {
    return null;
  }
  try {
    const supabase = await createSupabaseServerClient();
    const {
      data: { user },
      error,
    } = await supabase.auth.getUser();
    if (error || !user) return null;
    return mapSupabaseAuthUser(user);
  } catch {
    return null;
  }
}

export async function requireUser(): Promise<AuthUser> {
  const user = await getCurrentUser();
  if (!user) throw new UnauthorizedError();
  return user;
}

export async function requireUserContext(): Promise<{
  user: AuthUser;
  db: KravenDbClient;
  accessToken?: string;
}> {
  if (isInMemoryTestDb()) {
    throw new UnauthorizedError();
  }
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
    error,
  } = await supabase.auth.getUser();
  if (error || !user) throw new UnauthorizedError();

  // Only read the session access_token after getUser() has verified the JWT with Supabase Auth.
  const {
    data: { session },
  } = await supabase.auth.getSession();

  return {
    user: mapSupabaseAuthUser(user),
    db: supabase,
    accessToken: session?.access_token,
  };
}

export async function destroyCurrentSession(): Promise<void> {
  if (isInMemoryTestDb()) return;
  try {
    const supabase = await createSupabaseServerClient();
    await supabase.auth.signOut();
  } catch {
    // ignore signout errors if cookies are already absent
  }
}

export async function ensureDbClient(accessToken?: string): Promise<KravenDbClient> {
  return await getDbClient(accessToken);
}
