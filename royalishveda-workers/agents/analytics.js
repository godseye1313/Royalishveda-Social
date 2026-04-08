/**
 * RoyalishVeda — Analytics Agent (v3.1 NEW — 5th Agent)
 *
 * Triggered every 6 hours via Vercel cron → QStash → POST /agents/analytics
 *
 * What it does:
 *   1. Fetches all published posts from the last 30 days
 *   2. Pulls engagement metrics for each via Ayrshare Analytics API
 *   3. Upserts into post_analytics (idempotent: unique on scheduled_post_id + date)
 *   4. On Sundays: runs Gemini weekly insight analysis → analytics_insights
 *   5. Research Agent reads research_weights from latest analytics_insights
 *      to prioritize high-performing topics next cycle
 *
 * Env vars required (Cloud Run):
 *   SUPABASE_URL + SUPABASE_SERVICE_ROLE_KEY
 *   AYRSHARE_API_KEY
 *   GEMINI_API_KEY
 *   SLACK_BOT_TOKEN + SLACK_CHANNEL_ID
 */

import { supabase } from "../lib/supabase.js";
import { handleAgentError } from "../lib/error-handler.js";

// ── Gemini Prompts ────────────────────────────────────────────────────────────

const WEEKLY_INSIGHT_PROMPT = `Analyze these social media metrics for the RoyalishVeda Ayurvedic wellness brand.

For each post you have: caption, hashtags, content_type, platform, likes, comments, shares, saves, reach, engagement_rate.

Identify:
1. Top 3 performing content themes (by engagement rate)
2. Best content type per platform (image vs video vs reel)
3. Top 10 winning hashtag combinations
4. Content gaps (topics not covered that could perform well)
5. A/B test insights (which variant style wins more often)
6. Optimal posting times based on engagement patterns

Return ONLY valid JSON:
{
  "top_themes": [{ "theme": "...", "avg_engagement": 0.0 }],
  "best_types": { "instagram": "...", "facebook": "..." },
  "winning_hashtags": ["...", "..."],
  "content_gaps": ["...", "..."],
  "ab_insights": { "educational_win_rate": 0.0, "emotional_win_rate": 0.0 },
  "research_weights": {
    "shilajit": 0.85,
    "ashwagandha": 0.72,
    "turmeric": 0.40
  }
}`;

// ── Ayrshare Analytics ────────────────────────────────────────────────────────

async function fetchAyrshareAnalytics(ayrsharePostId, platform) {
  const res = await fetch("https://app.ayrshare.com/api/analytics/post", {
    method:  "POST",
    headers: {
      "Content-Type":  "application/json",
      "Authorization": `Bearer ${process.env.AYRSHARE_API_KEY}`,
    },
    body: JSON.stringify({
      id:        ayrsharePostId,
      platforms: [platform],
    }),
  });

  if (!res.ok) {
    throw new Error(`Ayrshare API error: ${res.status} ${res.statusText}`);
  }

  return res.json();
}

// ── Gemini Weekly Insight ─────────────────────────────────────────────────────

async function runWeeklyInsightGeneration() {
  console.log("[analytics] Running weekly Gemini insight generation...");

  // Get last 30 days of posts with analytics
  const thirtyDaysAgo = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString();

  const { data: postsWithAnalytics } = await supabase
    .from("scheduled_posts")
    .select(`
      id, platform, caption, hashtags, status,
      assets ( asset_type, experiment_group_id ),
      post_analytics ( likes, comments, shares, saves, reach, engagement_rate )
    `)
    .eq("status", "published")
    .gte("created_at", thirtyDaysAgo);

  if (!postsWithAnalytics?.length) {
    console.log("[analytics] No posts with analytics for weekly insight");
    return;
  }

  // Format data for Gemini
  const analyticsData = postsWithAnalytics.map((p) => ({
    platform:        p.platform,
    caption:         (p.caption ?? "").slice(0, 200),
    hashtags:        p.hashtags ?? [],
    content_type:    p.assets?.asset_type ?? "image",
    likes:           p.post_analytics?.[0]?.likes ?? 0,
    comments:        p.post_analytics?.[0]?.comments ?? 0,
    shares:          p.post_analytics?.[0]?.shares ?? 0,
    saves:           p.post_analytics?.[0]?.saves ?? 0,
    reach:           p.post_analytics?.[0]?.reach ?? 0,
    engagement_rate: p.post_analytics?.[0]?.engagement_rate ?? 0,
  }));

  // Call Gemini
  const geminiRes = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/gemini-1.5-flash:generateContent?key=${process.env.GEMINI_API_KEY}`,
    {
      method:  "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        contents: [{
          parts: [{
            text: `${WEEKLY_INSIGHT_PROMPT}\n\nData:\n${JSON.stringify(analyticsData, null, 2)}`,
          }],
        }],
        generationConfig: {
          temperature:     0.3,
          maxOutputTokens: 2048,
        },
      }),
    }
  );

  const geminiData  = await geminiRes.json();
  const rawText     = geminiData.candidates?.[0]?.content?.parts?.[0]?.text ?? "{}";

  // Extract JSON (strip markdown fences if present)
  const jsonMatch   = rawText.match(/\{[\s\S]*\}/);
  const insightsJson = jsonMatch ? JSON.parse(jsonMatch[0]) : {};

  // Persist to analytics_insights
  const now          = new Date();
  const periodStart  = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);

  await supabase.from("analytics_insights").insert({
    insight_type:     "weekly_summary",
    period_start:     periodStart.toISOString().split("T")[0],
    period_end:       now.toISOString().split("T")[0],
    insights_json:    insightsJson,
    research_weights: insightsJson.research_weights ?? {},
  });

  console.log("[analytics] ✓ Weekly insight saved to analytics_insights");
}

// ── Main Entry Point ──────────────────────────────────────────────────────────

/**
 * Called by POST /agents/analytics (triggered by Vercel cron → QStash every 6hr)
 */
export async function runAnalyticsAgent(reqBody = {}) {
  console.log("[analytics] Starting agent run");

  // 1. Get all published posts from last 30 days with an Ayrshare post ID
  const thirtyDaysAgo = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString();

  const { data: posts, error: fetchErr } = await supabase
    .from("scheduled_posts")
    .select("id, ayrshare_post_id, platform")
    .eq("status", "published")
    .not("ayrshare_post_id", "is", null)
    .gte("created_at", thirtyDaysAgo);

  if (fetchErr) throw new Error(`Failed to fetch published posts: ${fetchErr.message}`);

  if (!posts?.length) {
    console.log("[analytics] No published posts with Ayrshare IDs to analyze");
    return { analyzed: 0 };
  }

  console.log(`[analytics] Analyzing ${posts.length} published posts`);

  let analyzed = 0;
  let errors   = 0;

  // 2. Pull analytics for each post from Ayrshare
  for (const post of posts) {
    try {
      const analyticsData = await fetchAyrshareAnalytics(post.ayrshare_post_id, post.platform);
      const platformData  = analyticsData[post.platform] ?? {};

      const likes         = platformData.likes         ?? 0;
      const comments      = platformData.comments      ?? 0;
      const shares        = platformData.shares        ?? 0;
      const saves         = platformData.saves         ?? 0;
      const reach         = platformData.reach         ?? 1; // avoid div/0
      const impressions   = platformData.impressions   ?? 0;
      const profileVisits = platformData.profileVisits ?? 0;
      const engagementRate = (likes + comments + shares + saves) / reach;

      // 3. Upsert (idempotent: unique on scheduled_post_id + date)
      const now = new Date();
      const { error: upsertErr } = await supabase.from("post_analytics").upsert({
        scheduled_post_id: post.id,
        platform:          post.platform,
        date:              now.toISOString().split("T")[0], // "YYYY-MM-DD" — used in unique index
        likes,
        comments,
        shares,
        saves,
        reach,
        impressions,
        profile_visits:    profileVisits,
        engagement_rate:   Math.round(engagementRate * 10000) / 10000,
        fetched_at:        now.toISOString(),
      }, {
        onConflict:       "scheduled_post_id,date",
        ignoreDuplicates: false,
      });

      if (upsertErr) {
        console.error(`[analytics] Upsert failed for post ${post.id}:`, upsertErr.message);
        errors++;
      } else {
        analyzed++;
      }

      // Rate-limit: avoid hammering Ayrshare
      await new Promise((r) => setTimeout(r, 300));

    } catch (postErr) {
      console.error(`[analytics] Error for post ${post.id}:`, postErr.message);
      errors++;
    }
  }

  console.log(`[analytics] Metrics pull complete — analyzed: ${analyzed}, errors: ${errors}`);

  // 4. Check if it's Sunday — run weekly Gemini analysis
  if (new Date().getDay() === 0) {
    try {
      await runWeeklyInsightGeneration();
    } catch (insightErr) {
      console.error("[analytics] Weekly insight generation failed:", insightErr.message);
    }
  }

  return { analyzed, errors };
}
