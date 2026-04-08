/**
 * Supabase admin client for Cloud Run workers.
 * Uses service role key — runs server-side only, never exposed.
 *
 * Lazy proxy pattern: client is created on first use, not at module load.
 * This prevents startup crashes when env vars aren't available yet.
 */

import { createClient } from "@supabase/supabase-js";

let _client = null;

function getSupabaseAdmin() {
  if (_client) return _client;
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url) throw new Error("SUPABASE_URL is not set");
  if (!key) throw new Error("SUPABASE_SERVICE_ROLE_KEY is not set");
  _client = createClient(url, key, { auth: { persistSession: false } });
  return _client;
}

// Proxy so callers use `supabase.from(...)` exactly as before —
// the real client is only instantiated on the first actual call.
export const supabase = new Proxy({}, {
  get(_target, prop) {
    return getSupabaseAdmin()[prop];
  },
});
