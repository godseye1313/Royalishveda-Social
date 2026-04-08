import { createClient, SupabaseClient } from "@supabase/supabase-js";

// Lazy singleton — env vars are only required at request time, not build time.
let _supabaseAdmin: SupabaseClient | null = null;

function getSupabaseAdmin(): SupabaseClient {
  if (_supabaseAdmin) return _supabaseAdmin;

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (!url) throw new Error("NEXT_PUBLIC_SUPABASE_URL is not set");
  if (!key) throw new Error("SUPABASE_SERVICE_ROLE_KEY is not set");

  _supabaseAdmin = createClient(url, key, { auth: { persistSession: false } });
  return _supabaseAdmin;
}

// Server-only admin client (service role — never expose to browser)
export const supabaseAdmin = new Proxy({} as SupabaseClient, {
  get(_target, prop) {
    return (getSupabaseAdmin() as unknown as Record<string | symbol, unknown>)[prop];
  },
});

// --- Type definitions matching Supabase schema ---

export type ContentBrief = {
  id: string;
  created_at: string;
  trend_summary: string;
  platform: "instagram" | "tiktok" | "pinterest";
  keywords: string[];
  competitor_insights: Record<string, unknown>;
  status: "pending" | "generating" | "done" | "failed";
};

export type Asset = {
  id: string;
  brief_id: string;
  asset_type: "video" | "image" | "caption";
  fal_request_id: string | null;
  storage_url: string | null;
  platform: string;
  file_size_mb: number | null;
  created_at: string;
};

export type ScheduledPost = {
  id: string;
  asset_id: string;
  platform: string;
  scheduled_at: string;
  caption: string | null;
  hashtags: string[];
  status: "scheduled" | "posted" | "failed";
  ayrshare_post_id: string | null;
};
