/**
 * RoyalishVeda — Karma: Analytics Agent (v4.0) — NEW AGENT
 * ─────────────────────────────────────────────────────────────────────────────
 * Trigger: Vercel cron daily at 6am → /api/trigger-karma → QStash → POST /agents/karma
 *
 * Pipeline:
 *   1. fetch_analytics     → pull upload-post.com analytics for past 24h
 *   2. write_performance_log → insert raw engagement rows
 *   3. identify_winners    → find top-performing posts (engagement_rate)
 *   4. distill_signals     → Claude Opus 4.6 extracts patterns → performance_signals
 *   5. generate_briefs     → 4 similar briefs + 1 experimental → content_briefs
 *   6. monthly_strategy    → (if month-end) deep analysis of top-10 monthly outliers
 *
 * This is the flywheel close: Karma → performance_signals → Scout → Priya → Dispatch → Karma
 */

import { createClient } from "@supabase/supabase-js";
import { Client as QStashClient } from "@upstash/qstash";
import Anthropic from "@anthropic-ai/sdk";
import axios from "axios";

// ─── Clients ─────────────────────────────────────────────────────────────────

const supabase = createClient(
  process.env.SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!
);

const qstash = new QStashClient({ token: process.env.QSTASH_TOKEN!, baseUrl: process.env.QSTASH_URL || "https://qstash.upstash.io" });

const anthropic = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY! });

// ─── Types ───────────────────────────────────────────────────────────────────

interface UploadPostItem {
  id: string;           // upload-post job_id (stored in scheduled_posts.ayrshare_post_id)
  platforms: string[];
  created: string;
  analytics?: {
    likes?: number;
    comments?: number;
    shares?: number;
    saves?: number;
    reach?: number;
    impressions?: number;
    views?: number;
  };
  postText?: string;
}

interface PerformanceRow {
  post_id: string;
  platform: string;
  asset_id?: string;
  likes: number;
  comments: number;
  shares: number;
  saves: number;
  reach: number;
  engagement_rate: number;
}

// ─── upload-post.com API helpers ─────────────────────────────────────────────

async function fetchUploadPostAnalytics(
  daysBack = 1
): Promise<UploadPostItem[]> {
  console.log(`[Karma] Fetching upload-post.com analytics for last ${daysBack} days...`);

  const since = new Date(Date.now() - daysBack * 24 * 60 * 60 * 1000).toISOString();

  // Step 1: Pull recent dispatched posts from our own DB
  const { data: dbPosts, error: dbErr } = await supabase
    .from("scheduled_posts")
    .select("ayrshare_post_id, platform, caption, scheduled_at")
    .gte("scheduled_at", since)
    .in("status", ["posted", "scheduled"]);

  if (dbErr) {
    console.warn("[Karma] DB fetch failed:", dbErr.message);
  }

  if (!dbPosts?.length) {
    console.log("[Karma] No dispatched posts found in DB for period");
    return [];
  }

  // Step 2: Fetch platform-level analytics from upload-post.com
  const platformAnalytics: Record<string, {
    engagement?: number;
    reach?: number;
    impressions?: number;
    views?: number;
  }> = {};

  try {
    const response = await axios.get(
      `https://api.uploadpost.com/analytics/${process.env.UPLOAD_POST_USER}`,
      {
        headers: {
          "x-api-key": process.env.UPLOAD_POST_API_KEY,
        },
        timeout: 30_000,
      }
    );
    // Response shape: { instagram: { followers, total_posts, engagement, ... }, tiktok: {...} }
    Object.assign(platformAnalytics, response.data ?? {});
    console.log(`[Karma] Fetched platform analytics for: ${Object.keys(platformAnalytics).join(", ")}`);
  } catch (err) {
    console.warn("[Karma] upload-post.com analytics fetch failed:", (err as Error).message);
  }

  // Step 3: Map DB posts + platform analytics into UploadPostItem[]
  // Since upload-post.com doesn't expose per-post engagement, we use
  // platform-level aggregates as a proxy signal for the Karma pipeline.
  const items: UploadPostItem[] = (dbPosts ?? []).map((post) => {
    const pa = platformAnalytics[post.platform] ?? {};
    return {
      id: post.ayrshare_post_id,
      platforms: [post.platform],
      created: post.scheduled_at,
      postText: post.caption,
      analytics: {
        likes: pa.engagement ? Math.round(pa.engagement) : 0,
        comments: 0,
        shares: 0,
        saves: 0,
        reach: pa.reach ?? pa.impressions ?? 0,
        impressions: pa.impressions ?? 0,
        views: pa.views ?? 0,
      },
    };
  });

  console.log(`[Karma] Mapped ${items.length} posts from DB + upload-post analytics`);
  return items;
}

// ─── STEP 1: Fetch Analytics ──────────────────────────────────────────────────

async function fetchAnalytics(daysBack: number): Promise<UploadPostItem[]> {
  return fetchUploadPostAnalytics(daysBack);
}

// ─── STEP 2: Write Performance Log ───────────────────────────────────────────

async function writePerformanceLog(posts: UploadPostItem[]): Promise<PerformanceRow[]> {
  if (!posts.length) {
    console.log("[Karma] No posts to log");
    return [];
  }

  const rows: PerformanceRow[] = [];

  for (const post of posts) {
    const analytics = post.analytics ?? {};
    const platform = post.platforms?.[0] ?? "unknown";

    const likes = analytics.likes ?? 0;
    const comments = analytics.comments ?? 0;
    const shares = analytics.shares ?? 0;
    const saves = analytics.saves ?? 0;
    const reach = analytics.reach ?? analytics.impressions ?? 0;

    // Engagement rate = (likes + comments + shares + saves) / reach * 100
    const engagementRate =
      reach > 0
        ? ((likes + comments + shares + saves) / reach) * 100
        : 0;

    // Look up asset_id from scheduled_posts
    const { data: scheduledPost } = await supabase
      .from("scheduled_posts")
      .select("asset_id")
      .eq("ayrshare_post_id", post.id)
      .single();

    rows.push({
      post_id: post.id,
      platform,
      asset_id: scheduledPost?.asset_id,
      likes,
      comments,
      shares,
      saves,
      reach,
      engagement_rate: parseFloat(engagementRate.toFixed(4)),
    });
  }

  // Batch insert — upsert to avoid duplicates
  const { error } = await supabase
    .from("performance_log")
    .upsert(rows, { onConflict: "post_id,platform" });

  if (error) {
    console.warn("[Karma] Performance log insert warning:", error.message);
  } else {
    console.log(`[Karma] Logged ${rows.length} performance records`);
  }

  return rows;
}

// ─── STEP 3: Identify Winners ─────────────────────────────────────────────────

function identifyWinners(rows: PerformanceRow[], topN = 5): PerformanceRow[] {
  return [...rows]
    .sort((a, b) => b.engagement_rate - a.engagement_rate)
    .slice(0, topN);
}

// ─── STEP 4: Distill Signals with Claude ─────────────────────────────────────

async function distillSignals(
  recentRows: PerformanceRow[],
  winnerPosts: UploadPostItem[],
  signalDate: string
): Promise<void> {
  if (!recentRows.length) {
    console.log("[Karma] No data to distill signals from");
    return;
  }

  console.log("[Karma] Distilling performance signals with Claude Opus 4.6...");

  // Build winner context
  const winnerContext = winnerPosts
    .slice(0, 5)
    .map(
      (p, i) =>
        `Post ${i + 1}: "${(p.postText ?? "").slice(0, 150)}" | ` +
        `Platform: ${p.platforms?.[0]} | ` +
        `Engagement: ${((p.analytics?.likes ?? 0) + (p.analytics?.comments ?? 0) + (p.analytics?.saves ?? 0) + (p.analytics?.shares ?? 0)).toLocaleString()} interactions | ` +
        `Reach: ${(p.analytics?.reach ?? 0).toLocaleString()}`
    )
    .join("\n");

  // Aggregate stats
  const avgEngagement =
    recentRows.reduce((sum, r) => sum + r.engagement_rate, 0) /
    recentRows.length;
  const topPlatform = recentRows.reduce(
    (acc, r) => {
      acc[r.platform] = (acc[r.platform] ?? 0) + r.engagement_rate;
      return acc;
    },
    {} as Record<string, number>
  );

  const prompt = `You are Karma, the RoyalishVeda Analytics Agent.

Today's date: ${signalDate}
Total posts analyzed: ${recentRows.length}
Average engagement rate: ${avgEngagement.toFixed(2)}%

PLATFORM PERFORMANCE:
${Object.entries(topPlatform)
  .sort(([, a], [, b]) => b - a)
  .map(([p, e]) => `${p}: ${e.toFixed(2)}% total engagement`)
  .join("\n")}

TOP PERFORMING POSTS:
${winnerContext || "No post text available"}

UNDERPERFORMERS (bottom 3 by engagement):
${recentRows
  .sort((a, b) => a.engagement_rate - b.engagement_rate)
  .slice(0, 3)
  .map((r) => `Platform: ${r.platform}, Rate: ${r.engagement_rate.toFixed(2)}%, Likes: ${r.likes}, Reach: ${r.reach}`)
  .join("\n")}

TASK: Analyze the above and extract actionable content signals for the Scout Agent.

Return ONLY valid JSON:
{
  "top_hook_patterns": ["pattern1", "pattern2", "pattern3"],
  "top_formats": ["format1 e.g. 'before/after reel'", "format2"],
  "winning_platforms": ["platform1", "platform2"],
  "avoid_patterns": ["what_to_avoid1", "what_to_avoid2"],
  "raw_summary": {
    "avg_engagement_rate": <number>,
    "best_platform": "<string>",
    "key_insight": "<2 sentence insight>",
    "recommended_content_shift": "<concrete recommendation for Scout>"
  }
}`;

  const msg = await anthropic.messages.create({
    model: "claude-opus-4-6",
    max_tokens: 1024,
    messages: [{ role: "user", content: prompt }],
  });

  const raw = msg.content[0].type === "text" ? msg.content[0].text : "{}";
  const cleaned = raw.replace(/^```json\s*/i, "").replace(/```\s*$/i, "").trim();
  const signals = JSON.parse(cleaned);

  await supabase.from("performance_signals").insert({
    signal_date: signalDate,
    top_hook_patterns: signals.top_hook_patterns ?? [],
    top_formats: signals.top_formats ?? [],
    winning_platforms: signals.winning_platforms ?? [],
    avoid_patterns: signals.avoid_patterns ?? [],
    raw_summary: signals.raw_summary ?? {},
  });

  console.log("[Karma] Performance signals distilled and saved");
}

// ─── STEP 5: Generate Winner-Inspired Briefs ─────────────────────────────────

async function generateWinnerBriefs(
  winners: PerformanceRow[],
  winnerPosts: UploadPostItem[],
  signals: { top_hook_patterns: string[]; top_formats: string[] }
): Promise<void> {
  if (!winners.length) return;

  console.log("[Karma] Generating winner-inspired briefs...");

  const platforms = ["instagram", "tiktok", "pinterest"] as const;
  const briefs = [];

  // 4 similar briefs (based on top winner format)
  for (let i = 0; i < 4; i++) {
    const post = winnerPosts[i % winnerPosts.length];
    const platform = platforms[i % 3];

    briefs.push({
      trend_summary: `High-performing format revival: "${(signals.top_hook_patterns[0] ?? "proven hook pattern")}" — based on top post with ${((winners[0]?.engagement_rate ?? 0) * 100).toFixed(1)}% engagement. Reproduce the formula with fresh creative.`,
      hook_angle: signals.top_hook_patterns[Math.floor(i / 2)] ?? "proven hook",
      platform,
      keywords: ["royalishveda", "shilajit", "himalayan", "ayurveda", "performance"],
      competitor_insights: {
        what_competitors_post: "Standard product shots",
        gap_we_exploit: "Manufacturing origin story (we own this)",
        our_differentiation: "Herbalfarm direct-source authenticity",
      },
      status: "pending",
      source: "karma_winner_replay",
    });
  }

  // 1 experimental brief (new idea based on gap in avoid_patterns)
  briefs.push({
    trend_summary: `Experimental: Avoid the patterns that underperformed (${(signals as any)?.avoid_patterns?.[0] ?? "generic wellness claims"}) and try something structurally different based on competitor analysis.`,
    hook_angle: "Experimental — try completely new angle",
    platform: "tiktok",
    keywords: ["shilajit", "biohacking", "himalayan", "supplement", "ancient"],
    competitor_insights: {
      what_competitors_post: "Me-too wellness content",
      gap_we_exploit: "Educational content about Shodhana purification",
      our_differentiation: "We're the only brand that can show the actual manufacturing",
    },
    status: "pending",
    source: "karma_experiment",
  });

  const { data: inserted, error } = await supabase
    .from("content_briefs")
    .insert(briefs)
    .select("id");

  if (error) {
    console.error("[Karma] Brief insert failed:", error.message);
    return;
  }

  const briefIds = (inserted ?? []).map((r: { id: string }) => r.id);

  // Queue Creative Agent for each brief
  const jobs = briefIds.map((briefId) =>
    qstash.publishJSON({
      url: `${process.env.CLOUD_RUN_URL}/agents/creative`,
      body: { briefId, triggeredAt: new Date().toISOString(), source: "karma" },
      retries: 3,
    })
  );

  await Promise.allSettled(jobs);
  console.log(`[Karma] Generated ${briefs.length} winner-inspired briefs and queued Priya`);
}

// ─── STEP 6: Monthly Strategy (month-end only) ────────────────────────────────

async function runMonthlyStrategy(signalDate: string): Promise<void> {
  const today = new Date(signalDate);
  const lastDayOfMonth = new Date(
    today.getFullYear(),
    today.getMonth() + 1,
    0
  ).getDate();

  if (today.getDate() !== lastDayOfMonth) return; // Only run on last day of month

  console.log("[Karma] Running monthly strategy analysis...");

  // Get top 10 posts by engagement_rate in the past 30 days
  const since = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString();

  const { data: monthlyTop } = await supabase
    .from("performance_log")
    .select("*")
    .gte("recorded_at", since)
    .order("engagement_rate", { ascending: false })
    .limit(10);

  if (!monthlyTop?.length) return;

  const prompt = `You are Karma, the RoyalishVeda Analytics Agent performing end-of-month analysis.

TOP 10 POSTS THIS MONTH (by engagement rate):
${monthlyTop
  .map(
    (p, i) =>
      `${i + 1}. Platform: ${p.platform} | ER: ${p.engagement_rate.toFixed(2)}% | Likes: ${p.likes} | Saves: ${p.saves} | Reach: ${p.reach}`
  )
  .join("\n")}

Generate a strategic brief for NEXT MONTH's content direction. What formats, hooks, and platforms should be prioritized based on what actually performed this month?

Return as a JSON content brief:
{
  "trend_summary": "<monthly performance insight + next month strategy>",
  "hook_angle": "<best-performing hook style to replicate>",
  "platform": "instagram|tiktok|pinterest",
  "keywords": ["..."],
  "competitor_insights": {
    "what_competitors_post": "...",
    "gap_we_exploit": "...",
    "our_differentiation": "..."
  }
}`;

  const msg = await anthropic.messages.create({
    model: "claude-opus-4-6",
    max_tokens: 1024,
    messages: [{ role: "user", content: prompt }],
  });

  const raw = msg.content[0].type === "text" ? msg.content[0].text : "{}";
  const cleaned = raw.replace(/^```json\s*/i, "").replace(/```\s*$/i, "").trim();
  const monthlyBrief = JSON.parse(cleaned);

  await supabase.from("content_briefs").insert({
    ...monthlyBrief,
    status: "pending",
    source: "karma_monthly_strategy",
  });

  console.log("[Karma] Monthly strategy brief created");
}

// ─── Main Entry Point ─────────────────────────────────────────────────────────

export async function runKarmaAgent(daysBack = 1): Promise<{
  postsAnalyzed: number;
  winnersFound: number;
  signalsDistilled: boolean;
  briefsGenerated: number;
  durationMs: number;
}> {
  const startTime = Date.now();
  const signalDate = new Date().toISOString().split("T")[0];

  console.log(
    `[Karma] Analytics Agent starting for ${signalDate} (${daysBack}d lookback)`
  );

  // Log start
  await supabase.from("agent_events").insert({
    agent_name: "karma",
    event_type: "run_started",
    payload: { signal_date: signalDate, days_back: daysBack },
  });

  try {
    // Step 1: Fetch upload-post.com analytics
    const posts = await fetchAnalytics(daysBack);

    // Step 2: Write performance log
    const performanceRows = await writePerformanceLog(posts);

    // Step 3: Identify winners
    const winners = identifyWinners(performanceRows, 5);
    const winnerPostIds = winners.map((w) => w.post_id);
    const winnerPosts = posts.filter((p) => winnerPostIds.includes(p.id));

    console.log(
      `[Karma] Winners: ${winners.map((w) => `${w.platform}:${w.engagement_rate.toFixed(2)}%`).join(", ")}`
    );

    // Step 4: Distill signals
    let signalsDistilled = false;
    if (performanceRows.length > 0) {
      const { data: latestSignal } = await supabase
        .from("performance_signals")
        .select("id")
        .eq("signal_date", signalDate)
        .single();

      if (!latestSignal) {
        await distillSignals(performanceRows, winnerPosts, signalDate);
        signalsDistilled = true;
      } else {
        console.log("[Karma] Signals already distilled for today — skipping");
      }
    }

    // Step 5: Generate winner-inspired briefs (only if we have winners)
    let briefsGenerated = 0;
    if (winners.length > 0) {
      const { data: latestSignalData } = await supabase
        .from("performance_signals")
        .select("top_hook_patterns, top_formats")
        .eq("signal_date", signalDate)
        .single();

      await generateWinnerBriefs(
        winners,
        winnerPosts,
        latestSignalData ?? { top_hook_patterns: [], top_formats: [] }
      );
      briefsGenerated = 5; // 4 similar + 1 experimental
    }

    // Step 6: Monthly strategy (no-op if not month-end)
    await runMonthlyStrategy(signalDate);

    const durationMs = Date.now() - startTime;

    await supabase.from("agent_events").insert({
      agent_name: "karma",
      event_type: "run_completed",
      payload: {
        signal_date: signalDate,
        posts_analyzed: performanceRows.length,
        winners_found: winners.length,
        signals_distilled: signalsDistilled,
        briefs_generated: briefsGenerated,
        duration_ms: durationMs,
      },
    });

    console.log(
      `[Karma] Complete in ${(durationMs / 1000).toFixed(1)}s — ` +
        `${performanceRows.length} posts analyzed, ${briefsGenerated} briefs generated`
    );

    return {
      postsAnalyzed: performanceRows.length,
      winnersFound: winners.length,
      signalsDistilled,
      briefsGenerated,
      durationMs,
    };
  } catch (err) {
    console.error("[Karma] Agent failed:", (err as Error).message);

    await supabase.from("agent_events").insert({
      agent_name: "karma",
      event_type: "run_failed",
      payload: { error: (err as Error).message, signal_date: signalDate },
    });

    throw err;
  }
}
