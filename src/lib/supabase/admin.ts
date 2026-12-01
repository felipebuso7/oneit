import "server-only";
import { createClient as createSupabaseClient } from "@supabase/supabase-js";

import { getPublicEnvironment } from "@/lib/env";

export function createAdminClient() {
  const url = getPublicEnvironment().NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!key) throw new Error("SUPABASE_SERVICE_ROLE_KEY_MISSING");
  return createSupabaseClient(url, key, { auth: { autoRefreshToken: false, persistSession: false } });
}
