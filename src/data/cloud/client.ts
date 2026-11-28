import { createClient, type SupabaseClient } from "@supabase/supabase-js";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;

/** Cloud sync + login are on when both public Supabase env vars are set; otherwise the app stays local-only. */
export const cloudEnabled = Boolean(url && key);

let client: SupabaseClient | null = null;

/** Browser Supabase client. Only the publishable key ships to the client; access is enforced by RLS. */
export function supabase(): SupabaseClient {
  if (!url || !key) throw new Error("Supabase is not configured (NEXT_PUBLIC_SUPABASE_URL / _PUBLISHABLE_KEY).");
  client ??= createClient(url, key, { auth: { persistSession: true, autoRefreshToken: true } });
  return client;
}
