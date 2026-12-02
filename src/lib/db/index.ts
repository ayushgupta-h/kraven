import type { SupabaseClient } from "@supabase/supabase-js";
import { isInMemoryTestDb } from "@/lib/supabase/env";
import {
  getInMemorySupabase,
  resetInMemorySupabase,
  type InMemorySupabaseClient,
} from "@/lib/supabase/in-memory";
import {
  createSupabaseServerClient,
  createSupabaseTokenClient,
} from "@/lib/supabase/server";

export type KravenDbClient = SupabaseClient | InMemorySupabaseClient;

export async function getDbClient(accessToken?: string): Promise<KravenDbClient> {
  if (isInMemoryTestDb()) {
    return getInMemorySupabase();
  }
  if (accessToken) {
    return createSupabaseTokenClient(accessToken);
  }
  return await createSupabaseServerClient();
}

export function resetDbForTests(): void {
  resetInMemorySupabase();
}
