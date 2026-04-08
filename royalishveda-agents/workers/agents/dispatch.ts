/**
 * RoyalishVeda — Dispatch Agent (v4.0)
 * ──────────────────────────────────────────────────────────────────
 * Runs on Google Cloud Run (3600s timeout)
 * Triggered by: QStash message from /api/trigger-scheduler after HITL approval
 *
 * Pipeline:
 *   load_asset → calculate_schedule_time → format_post → post_to_upload_post → save_and_log
 */

import { createClient } from "@supabase/supabase-js";

// ─── Clients ────────────────────────────────────────────────────────────────

function getSupabase() {
  return createClient(
    process.env.SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!
  );
}

// ─── Platform Schedule Config (UTC target hours) ─────────────────────────────
// instagram: 7:00 AM EST  → 12:00 UTC
// tiktok:    6:00 PM EST  → 23:00 UTC
// pinterest: 8:00 PM EDT  → 00:00 UTC (midnight, wraps to next day)
// facebook:  12:00 PM EST → 17:00 UTC
// youtube:   3:00 PM EST  → 20:00 UTC

const PLATFORM_SCHEDULE_UTC: Record<string, { hour: number; minute: number }> = {
  instagram: { hour: 12, minute: 0 },
  tiktok:    { hour: 23, minute: 0 },
  pinterest: { hour: 0,  minute: 0 },
  facebook:  { hour: 17, minute: 0 },
  youtube:   { hour: 20, minute: 0 },
};

// ─── Types ──────────────────────────────────────────────────────────────────

interface CaptionCheckpoint {
  caption: string;
  hashtags: string[];
  cta: string;
  alt_text?: string;
  image_prompt?: string;
  content_type?: string;
}

interface ContentBrief {
  checkpoint_state?: {
    caption?: CaptionCheckpoint;
  };
}

interface Asset {
  id: string;
  brief_id: string;
  platform: string;
  asset_type: string;
  storage_url: string | null;
  approval_status: string;
  content_briefs: ContentBrief | null;
}

export interface DispatchResult {
  status: "dispatched" | "skipped";
  assetId: string;
  platform?: string;
  reason?: string;
  // NOTE: field name kept for DB/backwards compat; now stores upload-post.com job_id or post_id
  ayrshare_post_id?: string;
  durationMs?: number;
}

// ─── upload-post.com API response types ──────────────────────────────────────

interface UploadPostScheduledResponse {
  success: boolean;
  job_id?: string;
  scheduled_date?: string;
  platforms?: string[];
  message?: string;
}

interface UploadPostSyncResponse {
  success: boolean;
  uploaded_posts?: Array<{ platform: string; url: string; post_id: string }>;
  message?: string;
  error?: string;
}

type UploadPostApiResponse = UploadPostScheduledResponse & UploadPostSyncResponse;

// ─── Node 1: Load Asset ───────────────────────────────────────────────────────

async function loadAsset(assetId: string): Promise<Asset> {
  const supabase = getSupabase();

  const { data, error } = await supabase
    .from("assets")
    .select(`
      id,
      brief_id,
      platform,
      asset_type,
      storage_url,
      approval_status,
      content_briefs (
        checkpoint_state
      )
    `)
    .eq("id", assetId)
    .single();

  if (error || !data) {
    throw new Error(`Asset not found: ${assetId} — ${error?.message ?? "no data"}`);
  }

  return data as unknown as Asset;
}

// ─── Node 2: Calculate Schedule Time ─────────────────────────────────────────

export function calculateScheduleTime(platform: string, now: Date): string | null {
  const window = PLATFORM_SCHEDULE_UTC[platform];
  if (!window) return null;

  // Build target UTC time for today
  const targetDate = new Date(now);
  targetDate.setUTCHours(window.hour, window.minute, 0, 0);

  // Pinterest targets midnight UTC (hour=0) — that's always the next UTC day
  // relative to a non-midnight now, so advance by 1 day.
  if (window.hour === 0) {
    targetDate.setUTCDate(targetDate.getUTCDate() + 1);
  } else if (now.getTime() >= targetDate.getTime()) {
    // Current time is already past today's window — schedule next day
    targetDate.setUTCDate(targetDate.getUTCDate() + 1);
  }

  return targetDate.toISOString();
}

// ─── Node 3 + 4: Format and Post to upload-post.com ──────────────────────────
//
// upload-post.com uses multipart/form-data.
// Endpoints:
//   POST https://api.uploadpost.com/upload         — videos
//   POST https://api.uploadpost.com/upload_photos  — images / carousels
//
// Required fields: user, platform[], title (post text), media (video / photos[])
// Schedule fields: scheduled_date (ISO-8601), timezone (IANA)

async function postToUploadPost(
  asset: Asset,
  caption: CaptionCheckpoint,
  scheduleDate: string | null
): Promise<string> {
  const isVideo = asset.asset_type === "video";
  const endpoint = isVideo ? "/upload" : "/upload_photos";

  const hashtagStr = caption.hashtags.map((h) => `#${h}`).join(" ");
  const fullText = `${caption.caption}\n\n${hashtagStr}\n\n${caption.cta}`;

  const fd = new FormData();
  fd.append("user", process.env.UPLOAD_POST_USER!);
  fd.append("platform[]", asset.platform);
  fd.append("title", fullText);

  // Media field
  if (isVideo) {
    fd.append("video", asset.storage_url!);
  } else {
    fd.append("photos[]", asset.storage_url!);
  }

  // Pinterest extras
  if (asset.platform === "pinterest") {
    fd.append("pinterest_link", "https://royalishveda.com");
    fd.append("pinterest_description", fullText);
    if (caption.alt_text) {
      fd.append("pinterest_alt_text", caption.alt_text);
    }
  }

  // Schedule
  if (scheduleDate) {
    fd.append("scheduled_date", scheduleDate);
    fd.append("timezone", "UTC");
  }

  const response = await fetch(`https://api.uploadpost.com${endpoint}`, {
    method: "POST",
    headers: {
      // NOTE: do NOT set Content-Type here — fetch sets it automatically
      // with the correct multipart boundary when body is FormData.
      "x-api-key": process.env.UPLOAD_POST_API_KEY!,
    },
    body: fd,
  });

  if (!response.ok) {
    throw new Error(`upload-post.com error: HTTP ${response.status}`);
  }

  const json = (await response.json()) as UploadPostApiResponse;

  if (!json.success) {
    throw new Error(`upload-post.com error: ${json.error ?? json.message ?? "unknown error"}`);
  }

  // Scheduled response → job_id
  if (json.job_id) {
    return json.job_id;
  }

  // Immediate/sync response → uploaded_posts[platform].post_id
  const posted =
    json.uploaded_posts?.find((p) => p.platform === asset.platform) ??
    json.uploaded_posts?.[0];
  return posted?.post_id ?? "unknown";
}

// ─── Node 5: Save and Log ─────────────────────────────────────────────────────

async function saveAndLog(
  asset: Asset,
  caption: CaptionCheckpoint,
  postId: string,
  scheduleDate: string | null
): Promise<void> {
  const supabase = getSupabase();
  const now = new Date().toISOString();

  const status = scheduleDate ? "scheduled" : "posted";

  // INSERT into scheduled_posts
  // NOTE: ayrshare_post_id column kept for DB compatibility; now stores upload-post job_id
  await supabase.from("scheduled_posts").insert({
    asset_id: asset.id,
    platform: asset.platform,
    scheduled_at: scheduleDate ?? now,
    caption: caption.caption,
    hashtags: caption.hashtags,
    status,
    ayrshare_post_id: postId,
  });

  // UPDATE assets.approval_status
  await supabase.from("assets").update({ approval_status: "dispatched" }).eq("id", asset.id);

  // INSERT agent_events
  await supabase.from("agent_events").insert({
    agent_name: "dispatch",
    event_type: "dispatch_complete",
    payload: {
      asset_id: asset.id,
      platform: asset.platform,
      post_id: postId,
      schedule_time: scheduleDate ?? now,
    },
    created_at: now,
  });
}

// ─── Main Entry Point ─────────────────────────────────────────────────────────

export async function runDispatchAgent(
  assetId: string,
  platform: string
): Promise<DispatchResult> {
  const startMs = Date.now();

  // Node 1: Load asset
  const asset = await loadAsset(assetId);

  // Guard: storage_url required
  if (!asset.storage_url) {
    console.warn(`[Dispatch] Skipping ${assetId}: storage_url missing`);
    return { status: "skipped", assetId, reason: "storage_url missing" };
  }

  // Guard: caption checkpoint required
  const caption = asset.content_briefs?.checkpoint_state?.caption;
  if (!caption) {
    console.warn(`[Dispatch] Skipping ${assetId}: caption checkpoint missing`);
    return { status: "skipped", assetId, reason: "caption or checkpoint missing" };
  }

  // Node 2: Calculate schedule time
  const scheduleDate = calculateScheduleTime(platform, new Date());

  // Nodes 3+4: Format and post to upload-post.com
  const postId = await postToUploadPost(asset, caption, scheduleDate);

  // Node 5: Save and log
  await saveAndLog(asset, caption, postId, scheduleDate);

  const durationMs = Date.now() - startMs;
  console.log(`[Dispatch] Dispatched ${assetId} to ${platform} — postId: ${postId} (${durationMs}ms)`);

  return {
    status: "dispatched",
    assetId,
    platform,
    ayrshare_post_id: postId,
    durationMs,
  };
}
