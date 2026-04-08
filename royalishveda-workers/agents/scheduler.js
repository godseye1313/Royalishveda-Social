/**
 * RoyalishVeda — Scheduler Agent
 *
 * Runs every 15 minutes (QStash cron → Cloud Run).
 *
 * Pipeline:
 *   1. Query `scheduled_posts` for posts due in the next 15 min
 *      (status = 'scheduled' AND scheduled_at <= NOW() + 15 min)
 *   2. For each due post, fetch linked asset (storage_url)
 *   3. Format for each platform (caption + hashtags + media URL)
 *   4. POST to Ayrshare API → get post ID
 *   5. Update scheduled_posts: status = 'posted', ayrshare_post_id, posted_at
 *   6. On failure: status = 'failed', error_message (retried on next run)
 *
 * Ayrshare supports: instagram, tiktok, facebook, pinterest, twitter/X, youtube
 */

import { supabase } from "../lib/supabase.js";

// ── Ayrshare client ───────────────────────────────────────────────────────────

const AYRSHARE_BASE = "https://app.ayrshare.com/api";

async function ayrsharePost({ platform, mediaUrl, caption, hashtags, assetType }) {
  if (!process.env.AYRSHARE_API_KEY) {
    throw new Error("AYRSHARE_API_KEY is not set");
  }

  // Combine caption and hashtags into post text
  const hashtagStr = hashtags?.length
    ? "\n\n" + hashtags.map(h => `#${h.replace(/^#/, "")}`).join(" ")
    : "";
  const postText = `${caption ?? ""}${hashtagStr}`.trim();

  // Ayrshare platform identifiers
  const platformMap = {
    instagram: "instagram",
    tiktok:    "tiktok",
    pinterest: "pinterest",
    facebook:  "facebook",
  };

  const ayrPlatform = platformMap[platform] ?? platform;

  // Build request body
  const body = {
    post: postText,
    platforms: [ayrPlatform],
    mediaUrls: mediaUrl ? [mediaUrl] : [],
  };

  // Pinterest needs a link/title
  if (platform === "pinterest") {
    body.title = caption?.slice(0, 100) ?? "RoyalishVeda";
    body.link  = "https://royalishveda.com";
  }

  // Video posts for TikTok need the video flag
  if (platform === "tiktok" && assetType === "video") {
    body.isVideo = true;
  }

  const response = await fetch(`${AYRSHARE_BASE}/post`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "Authorization": `Bearer ${process.env.AYRSHARE_API_KEY}`,
    },
    body: JSON.stringify(body),
  });

  const json = await response.json();

  if (!response.ok || json.status === "error") {
    throw new Error(
      `Ayrshare error (${response.status}): ${json.message ?? JSON.stringify(json)}`
    );
  }

  // Ayrshare returns postIds keyed by platform
  const postId = json.postIds?.[ayrPlatform] ?? json.id ?? null;
  return { postId, response: json };
}

// ── Main Agent ────────────────────────────────────────────────────────────────

/**
 * Run the Scheduler Agent.
 * Finds all posts due within the next 15 min and publishes them.
 *
 * @returns {{ attempted: number, posted: number, failed: number }}
 */
export async function runSchedulerAgent() {
  const now = new Date();
  const window = new Date(now.getTime() + 15 * 60 * 1000); // +15 min

  console.log(`[scheduler] Checking for posts due before ${window.toISOString()}`);

  // 1. Find all due posts with their asset data
  const { data: duePosts, error: fetchError } = await supabase
    .from("scheduled_posts")
    .select(`
      id,
      platform,
      scheduled_at,
      caption,
      hashtags,
      asset_id,
      assets (
        id,
        storage_url,
        asset_type,
        caption,
        hashtags
      )
    `)
    .eq("status", "scheduled")
    .in("platform", ["instagram", "facebook"])   // Phase 1: Instagram + Facebook only
    .lte("scheduled_at", window.toISOString())
    .order("scheduled_at", { ascending: true })
    .limit(20); // Safety cap — never hammer Ayrshare

  if (fetchError) {
    throw new Error(`Failed to fetch due posts: ${fetchError.message}`);
  }

  if (!duePosts || duePosts.length === 0) {
    console.log("[scheduler] No posts due in this window");
    return { attempted: 0, posted: 0, failed: 0 };
  }

  console.log(`[scheduler] Found ${duePosts.length} post(s) to publish`);

  let posted = 0;
  let failed = 0;

  for (const post of duePosts) {
    const asset = post.assets;

    // Skip if asset is missing or not ready
    if (!asset?.storage_url) {
      console.warn(`[scheduler] Post ${post.id} skipped — asset not ready (no storage_url)`);
      await supabase.from("scheduled_posts").update({
        status: "failed",
        error_message: "Asset not ready: missing storage_url",
      }).eq("id", post.id);
      failed++;
      continue;
    }

    // Mark as 'posting' to prevent double-processing
    await supabase.from("scheduled_posts")
      .update({ status: "posting" })
      .eq("id", post.id);

    try {
      // Caption + hashtags: prefer post-level, fall back to asset-level
      const caption  = post.caption  ?? asset.caption  ?? "";
      const hashtags = post.hashtags?.length ? post.hashtags : (asset.hashtags ?? []);

      console.log(`[scheduler] Publishing ${post.platform} post ${post.id} (${asset.asset_type})`);

      const { postId } = await ayrsharePost({
        platform:  post.platform,
        mediaUrl:  asset.storage_url,
        caption,
        hashtags,
        assetType: asset.asset_type,
      });

      // Success
      await supabase.from("scheduled_posts").update({
        status:           "posted",
        ayrshare_post_id: postId,
        posted_at:        new Date().toISOString(),
        error_message:    null,
      }).eq("id", post.id);

      console.log(`[scheduler] ✓ Posted ${post.platform} — Ayrshare ID: ${postId}`);
      posted++;

    } catch (err) {
      console.error(`[scheduler] Failed to post ${post.id} on ${post.platform}:`, err.message);

      // Revert to 'scheduled' so it can be retried on the next run,
      // but push scheduled_at forward 15 min to avoid immediate retry flood
      const retryAt = new Date(Date.now() + 15 * 60 * 1000).toISOString();

      await supabase.from("scheduled_posts").update({
        status:        "scheduled",
        scheduled_at:  retryAt,
        error_message: err.message,
      }).eq("id", post.id);

      failed++;
    }
  }

  console.log(`[scheduler] Run complete — posted: ${posted}, failed: ${failed}`);
  return { attempted: duePosts.length, posted, failed };
}
