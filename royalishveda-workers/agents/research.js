/**
 * RoyalishVeda — Research Agent (v2 — 5-Source Competitor Intelligence)
 *
 * Runs every 6 hours (Vercel cron → QStash → Cloud Run).
 *
 * Data sources (5 total):
 *   1. Reddit            — voice-of-customer language from r/Supplements etc.
 *   2. TikTok hashtags   — trending category content (#shilajit, #biohacking)
 *   3. Meta Ads Library  — competitor ad copy + creative intelligence
 *   4. Instagram comps   — top posts/reels from rival accounts
 *   5. TikTok comps      — top videos from competitor profiles
 *
 * Output: rows in `content_briefs` with status = "pending"
 * These immediately trigger the Creative Agent pipeline.
 */

import Anthropic from "@anthropic-ai/sdk";
import { createClient } from "@supabase/supabase-js";
import { Client as QStashClient } from "@upstash/qstash";

// ─── Clients ─────────────────────────────────────────────────────────────────
const supabase = createClient(
  process.env.SUPABASE_URL,
  process.env.SUPABASE_SERVICE_ROLE_KEY
);
const qstash = new QStashClient({ token: process.env.QSTASH_TOKEN });
const anthropic = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY });

// ─── Competitor Accounts ──────────────────────────────────────────────────────
const INSTAGRAM_COMPETITORS = [
  "thebetteralt",
  "mountaindropshilajit",
  "vikingshilajit",
  "himalayan.shilajit.official",
];
const TIKTOK_COMPETITORS = [
  "https://www.tiktok.com/@thebetteralt",
  "https://www.tiktok.com/@vikingshilajit",
  "https://www.tiktok.com/@mountaindrop",
];

// ─── Helper: Apify REST caller ────────────────────────────────────────────────
async function callApify(actorSlug, input, timeoutMs = 120000) {
  const url = `https://api.apify.com/v2/acts/${actorSlug}/run-sync-get-dataset-items?token=${process.env.APIFY_TOKEN}`;
  const response = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(input),
    signal: AbortSignal.timeout(timeoutMs),
  });
  if (!response.ok) {
    const errText = await response.text().catch(() => response.statusText);
    throw new Error(`Apify ${actorSlug} failed (${response.status}): ${errText}`);
  }
  return response.json();
}

// ─── Scraper 1: Reddit (Voice of Customer) ────────────────────────────────────
async function scrapeRedditTrends() {
  console.log("[Research] Scraping Reddit trends...");
  try {
    const posts = await callApify("trudax~reddit-scraper", {
      startUrls: [
        { url: "https://www.reddit.com/r/Supplements/hot/" },
        { url: "https://www.reddit.com/r/Ayurveda/hot/" },
        { url: "https://www.reddit.com/r/Biohacking/hot/" },
        { url: "https://www.reddit.com/r/longevity/hot/" },
      ],
      maxItems: 30,
      skipComments: true,
    });
    const filtered = posts.filter((p) => p.score > 50 || p.numComments > 10).slice(0, 20);
    console.log(`[Research] Reddit: ${filtered.length} relevant posts`);
    return filtered;
  } catch (err) {
    console.warn("[Research] Reddit scrape failed (non-fatal):", err.message);
    return [];
  }
}

// ─── Scraper 2: TikTok Hashtag Trends ────────────────────────────────────────
async function scrapeTikTokTrends() {
  console.log("[Research] Scraping TikTok hashtag trends...");
  try {
    const posts = await callApify("clockworks~free-tiktok-scraper", {
      hashtags: ["shilajit", "ayurveda", "supplements", "biohacking", "himalayan"],
      resultsPerPage: 20,
      maxProfilesPerQuery: 5,
      shouldDownloadVideos: false,
      shouldDownloadCovers: false,
    });
    const filtered = posts
      .filter((p) => p.playCount > 5000)
      .sort((a, b) => b.playCount - a.playCount)
      .slice(0, 15);
    console.log(`[Research] TikTok hashtags: ${filtered.length} trending posts`);
    return filtered;
  } catch (err) {
    console.warn("[Research] TikTok hashtag scrape failed (non-fatal):", err.message);
    return [];
  }
}

// ─── Scraper 3: Meta Ads Library ─────────────────────────────────────────────
async function scrapeMetaAds() {
  console.log("[Research] Scraping Meta Ads Library for competitor ads...");
  try {
    const ads = await callApify(
      "webdatalabs~meta-ad-library-scraper",
      {
        searchTerms: ["shilajit", "himalayan shilajit", "pure shilajit resin"],
        adType: "ALL",
        country: "US",
        limit: 40,
      },
      150000
    );
    const filtered = ads
      .filter((a) => a.ad_creative_body || a.ad_creative_link_title)
      .slice(0, 20);
    console.log(`[Research] Meta Ads: ${filtered.length} competitor ads found`);
    return filtered;
  } catch (err) {
    console.warn("[Research] Meta Ads scrape failed (non-fatal):", err.message);
    return [];
  }
}

// ─── Scraper 4: Instagram Competitor Posts ────────────────────────────────────
async function scrapeInstagramCompetitors() {
  console.log("[Research] Scraping Instagram competitor profiles...");
  try {
    const posts = await callApify(
      "apify~instagram-scraper",
      {
        usernames: INSTAGRAM_COMPETITORS,
        resultsType: "posts",
        resultsLimit: 12,
        addParentData: false,
      },
      180000
    );
    const sorted = posts
      .filter((p) => (p.likesCount ?? 0) > 0 || (p.videoViewCount ?? 0) > 0)
      .sort(
        (a, b) =>
          ((b.likesCount ?? 0) + (b.videoViewCount ?? 0)) -
          ((a.likesCount ?? 0) + (a.videoViewCount ?? 0))
      )
      .slice(0, 20);
    console.log(`[Research] Instagram competitors: ${sorted.length} posts`);
    return sorted;
  } catch (err) {
    console.warn("[Research] Instagram scrape failed (non-fatal):", err.message);
    return [];
  }
}

// ─── Scraper 5: TikTok Competitor Videos ─────────────────────────────────────
async function scrapeTikTokCompetitors() {
  console.log("[Research] Scraping TikTok competitor profiles...");
  try {
    const posts = await callApify(
      "clockworks~free-tiktok-scraper",
      {
        profiles: TIKTOK_COMPETITORS,
        resultsPerPage: 10,
        shouldDownloadVideos: false,
        shouldDownloadCovers: false,
      },
      150000
    );
    const sorted = posts.sort((a, b) => b.playCount - a.playCount).slice(0, 15);
    console.log(`[Research] TikTok competitors: ${sorted.length} videos`);
    return sorted;
  } catch (err) {
    console.warn("[Research] TikTok competitor scrape failed (non-fatal):", err.message);
    return [];
  }
}

// ─── Claude Analysis (All 5 Sources) ─────────────────────────────────────────
async function analyzeTrendsWithClaude(
  redditPosts,
  tiktokTrends,
  metaAds,
  instagramPosts,
  tiktokCompPosts
) {
  console.log("[Research] Analyzing all intelligence sources with Claude...");

  const redditSummary = redditPosts.length
    ? redditPosts
        .map(
          (p) =>
            `• [r/${p.subreddit}] "${p.title}" (${p.score} upvotes, ${p.numComments} comments)`
        )
        .join("\n")
    : "No data.";

  const tiktokTrendSummary = tiktokTrends.length
    ? tiktokTrends
        .map(
          (p) =>
            `• "${p.desc.slice(0, 100)}" — ${(p.playCount / 1000).toFixed(1)}K plays | ${
              p.hashtags?.map((h) => `#${h.name}`).join(" ") ?? ""
            }`
        )
        .join("\n")
    : "No data.";

  const metaAdsSummary = metaAds.length
    ? metaAds
        .map(
          (a) =>
            `• [${a.page_name ?? "Unknown brand"}] Headline: "${
              a.ad_creative_link_title ?? ""
            }" | Body: "${(a.ad_creative_body ?? "").slice(0, 120)}"`
        )
        .join("\n")
    : "No data.";

  const instagramSummary = instagramPosts.length
    ? instagramPosts
        .map(
          (p) =>
            `• [@${p.ownerUsername ?? "unknown"}] "${(p.caption ?? "").slice(0, 100)}" — ${
              p.likesCount ?? 0
            } likes, ${p.videoViewCount ?? 0} views`
        )
        .join("\n")
    : "No data.";

  const tiktokCompSummary = tiktokCompPosts.length
    ? tiktokCompPosts
        .map(
          (p) =>
            `• [@${p.authorMeta?.name ?? "unknown"}] "${p.desc.slice(0, 100)}" — ${(
              p.playCount / 1000
            ).toFixed(1)}K plays`
        )
        .join("\n")
    : "No data.";

  const prompt = `You are the Senior Content Strategist for RoyalishVeda, a premium Himalayan Shilajit brand targeting US health-conscious consumers (28-45 years old, biohackers, fitness-focused, Ayurveda-curious).

BRAND IDENTITY:
- Manufacturer-owned (through Herbalfarm) - not a reseller/rebrand
- Uses Shodhana purification - authentic Rasayana therapy tradition
- Products: Pure Shilajit Resin + Shilajit Honey Sticks
- Voice: Premium, science-backed, ancient wisdom meets modern performance. Never bro-science.
- Key differentiator: We manufacture. Everyone else rebrands.

SOURCE 1 - VOICE OF CUSTOMER (Reddit)
Trending discussions in r/Supplements, r/Ayurveda, r/Biohacking:
${redditSummary}

SOURCE 2 - TIKTOK CATEGORY TRENDS
Top trending TikTok content (#shilajit, #ayurveda, #biohacking, #himalayan):
${tiktokTrendSummary}

SOURCE 3 - COMPETITOR AD INTELLIGENCE (Meta Ads Library)
What our competitors are running as Facebook/Instagram ads right now:
${metaAdsSummary}

SOURCE 4 - COMPETITOR INSTAGRAM CONTENT
Top performing posts from competitor Instagram accounts:
${instagramSummary}

SOURCE 5 - COMPETITOR TIKTOK CONTENT
Top performing videos from competitor TikTok profiles:
${tiktokCompSummary}

TASK: Generate exactly 9 content briefs - 3 per platform (Instagram, TikTok, Pinterest).

For each brief, use the intelligence above to:
1. Identify a genuine trend or gap in the market
2. Find an angle where competitors are WEAK or MISSING that we can own
3. Use real consumer language from Reddit (how they actually talk)
4. Design a hook that outperforms what competitors are currently doing

Return ONLY a valid JSON array of 9 brief objects, each matching this schema exactly:
{
  "trend_summary": "2-3 sentence summary of the trend and why it is relevant now",
  "hook_angle": "The specific creative hook - be concrete, not vague",
  "platform": "instagram" | "tiktok" | "pinterest",
  "keywords": ["keyword1", "keyword2", "keyword3", "keyword4", "keyword5"],
  "competitor_insights": {
    "what_competitors_post": "What we found competitors doing on this topic",
    "gap_we_exploit": "The specific angle competitors miss that we own",
    "our_differentiation": "How our manufacturing origin story wins here"
  },
  "priority": 1 | 2 | 3
}

No markdown. No explanation. JSON array only.`;

  const message = await anthropic.messages.create({
    model: "claude-opus-4-6",
    max_tokens: 6000,
    messages: [{ role: "user", content: prompt }],
  });

  const rawText =
    message.content[0].type === "text" ? message.content[0].text : "";
  const cleaned = rawText
    .replace(/^```json\s*/i, "")
    .replace(/```\s*$/i, "")
    .trim();

  try {
    const briefs = JSON.parse(cleaned);
    console.log(`[Research] Claude generated ${briefs.length} briefs`);
    return briefs.map((b) => ({ ...b, status: "pending" }));
  } catch (err) {
    console.error("[Research] Failed to parse Claude response:", err);
    console.error("[Research] Raw response (first 600 chars):", rawText.slice(0, 600));
    return [];
  }
}

// ─── Supabase Writer ──────────────────────────────────────────────────────────
async function saveBriefsToSupabase(briefs) {
  console.log(`[Research] Saving ${briefs.length} briefs to Supabase...`);
  const { data, error } = await supabase
    .from("content_briefs")
    .insert(briefs)
    .select("id");
  if (error) {
    console.error("[Research] Supabase insert error:", error.message);
    throw new Error(`Supabase insert failed: ${error.message}`);
  }
  const ids = (data ?? []).map((row) => row.id);
  console.log(`[Research] Saved brief IDs: ${ids.join(", ")}`);
  return ids;
}

// ─── Queue Creative Agent Jobs ────────────────────────────────────────────────
async function queueCreativeJobs(briefIds) {
  console.log(`[Research] Queuing ${briefIds.length} Creative Agent jobs...`);
  const jobs = briefIds.map((briefId) =>
    qstash.publishJSON({
      url: `${process.env.CLOUD_RUN_URL}/agents/creative`,
      body: { briefId, triggeredAt: new Date().toISOString() },
      retries: 3,
    })
  );
  const results = await Promise.allSettled(jobs);
  const failed = results.filter((r) => r.status === "rejected");
  if (failed.length > 0) {
    console.warn(`[Research] ${failed.length} QStash publishes failed`);
  } else {
    console.log("[Research] All Creative Agent jobs queued successfully");
  }
}

// ─── Main Export ──────────────────────────────────────────────────────────────
export async function runResearchAgent() {
  const startTime = Date.now();
  console.log(
    "[Research] Agent v2 (5-Source Competitor Intelligence) starting at",
    new Date().toISOString()
  );

  try {
    // Step 1: Scrape all 5 sources in parallel
    const [redditPosts, tiktokTrends, metaAds, instagramPosts, tiktokCompPosts] =
      await Promise.all([
        scrapeRedditTrends(),
        scrapeTikTokTrends(),
        scrapeMetaAds(),
        scrapeInstagramCompetitors(),
        scrapeTikTokCompetitors(),
      ]);

    const sourcesCounts = {
      reddit: redditPosts.length,
      tiktokTrends: tiktokTrends.length,
      metaAds: metaAds.length,
      instagramCompetitors: instagramPosts.length,
      tiktokCompetitors: tiktokCompPosts.length,
    };
    console.log("[Research] Sources scraped:", sourcesCounts);

    // Step 2: Analyze all sources with Claude
    const briefs = await analyzeTrendsWithClaude(
      redditPosts,
      tiktokTrends,
      metaAds,
      instagramPosts,
      tiktokCompPosts
    );

    if (briefs.length === 0) {
      throw new Error("Claude returned 0 briefs - check prompt or API key");
    }

    // Step 3: Save to Supabase
    const briefIds = await saveBriefsToSupabase(briefs);

    // Step 4: Queue Creative Agent for each brief
    await queueCreativeJobs(briefIds);

    const durationMs = Date.now() - startTime;
    console.log(
      `[Research] Agent completed in ${(durationMs / 1000).toFixed(1)}s. ${briefIds.length} briefs created.`
    );
    return { briefsCreated: briefIds.length, briefIds, durationMs, sourcesCounts };
  } catch (err) {
    console.error("[Research] Agent failed:", err);
    throw err;
  }
}
