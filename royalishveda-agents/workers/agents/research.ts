/**
 * RoyalishVeda — Research Agent (v3.0 — Multi-Platform Competitor Intelligence)
 * ──────────────────────────────────────────────────────────────────────────────
 * Runs on Google Cloud Run (3600s timeout)
 * Triggered by: QStash message from /api/trigger-research
 *
 * Data sources (7 total):
 *   1. Reddit              — voice-of-customer from r/Supplements, r/Ayurveda etc.
 *   2. TikTok hashtags     — trending category content (#shilajit, #biohacking)
 *   3. Instagram comps     — top posts from all active competitors (DB-driven)
 *   4. TikTok comps        — top videos from competitor profiles (DB-driven)
 *   5. Facebook Ads Library— active ad creatives from competitor pages (DB-driven)
 *   6. Pinterest comps     — top pins from competitor profiles (DB-driven)
 *   7. YouTube comps       — top Shorts from competitor channels (DB-driven)
 *
 * Generates 15 briefs per run — 3 per platform (Instagram, TikTok, Pinterest, Facebook, YouTube)
 * Saves per-platform competitor_intel to DB for dashboard visibility.
 */

import { createClient } from "@supabase/supabase-js";
import { Client as QStashClient } from "@upstash/qstash";
import Anthropic from "@anthropic-ai/sdk";
import { ALL_PLATFORM_IDS, type PlatformId } from "./platform-config";

// ─── Clients ────────────────────────────────────────────────────────────────

const supabase = createClient(
  process.env.SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!
);

const qstash = new QStashClient({ token: process.env.QSTASH_TOKEN!, baseUrl: process.env.QSTASH_URL || "https://qstash.upstash.io" });

const anthropic = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY! });

// ─── Competitor Record (from DB) ─────────────────────────────────────────────

interface CompetitorRecord {
  id: string;
  name: string;
  niche: string;
  instagram_handle?: string;
  tiktok_handle?: string;
  pinterest_handle?: string;
  facebook_page_id?: string;
  facebook_page_slug?: string;
  youtube_channel?: string;
  notes?: string;
}

async function loadActiveCompetitors(): Promise<CompetitorRecord[]> {
  const { data, error } = await supabase
    .from("competitors")
    .select("*")
    .eq("active", true);

  if (error) {
    console.warn("[Research] Failed to load competitors from DB:", error.message);
    // Fallback to hardcoded defaults so agent doesn't break
    return [
      {
        id: "fallback-1",
        name: "BetterAlt USA",
        niche: "shilajit",
        instagram_handle: "thebetteralt",
        tiktok_handle: "@thebetteralt",
        facebook_page_slug: "betteraltusa",
        notes: "Main rival — targets women, retail-dependent, heavy discounting",
      },
      {
        id: "fallback-2",
        name: "Mountain Drop",
        niche: "shilajit",
        instagram_handle: "mountaindropshilajit",
        tiktok_handle: "@mountaindrop",
        notes: "Mid-tier competitor",
      },
      {
        id: "fallback-3",
        name: "Viking Shilajit",
        niche: "shilajit",
        instagram_handle: "vikingshilajit",
        tiktok_handle: "@vikingshilajit",
        notes: "Masculine branding, less scientific",
      },
    ];
  }

  return (data ?? []) as CompetitorRecord[];
}

// ─── Types ──────────────────────────────────────────────────────────────────

interface ApifyRedditPost {
  title: string;
  url: string;
  score: number;
  numComments: number;
  subreddit: string;
  createdAt: string;
}

interface ApifyTikTokPost {
  desc: string;
  playCount: number;
  diggCount: number;
  shareCount: number;
  authorMeta?: { name: string; fans?: number };
  hashtags?: Array<{ name: string }>;
}

interface ApifyInstagramPost {
  caption?: string;
  likesCount?: number;
  commentsCount?: number;
  videoViewCount?: number;
  type?: string;
  ownerUsername?: string;
  timestamp?: string;
  url?: string;
}

interface ApifyMetaAd {
  ad_creative_body?: string;
  ad_creative_link_title?: string;
  ad_creative_link_description?: string;
  page_name?: string;
  impressions?: { lower_bound?: string; upper_bound?: string };
  spend?: { lower_bound?: string; upper_bound?: string };
  ad_delivery_start_time?: string;
}

interface ApifyPinterestPin {
  title?: string;
  description?: string;
  repin_count?: number;
  ownerUsername?: string;
  url?: string;
}

interface ApifyFacebookPost {
  text?: string;
  likes?: number;
  shares?: number;
  pageName?: string;
  url?: string;
}

interface ApifyYouTubeVideo {
  title?: string;
  viewCount?: number;
  likeCount?: number;
  channelName?: string;
  description?: string;
}

interface ApifyFacebookAd {
  id?: string;
  snapshot?: {
    body?: { text?: string };
    title?: string;
    cta_text?: string;
    link_url?: string;
  };
  page_name?: string;
  ad_delivery_start_time?: string;
  // legacy fields from older actor versions
  ad_creative_body?: string;
  ad_creative_link_title?: string;
}

interface ContentBrief {
  trend_summary: string;
  hook_angle: string;
  platform: PlatformId;
  pillar?: string;
  keywords: string[];
  competitor_insights: Record<string, unknown>;
  priority: number;
  status: "pending";
  scheduled_for?: string;
}

// ─── Helper: Apify REST caller ───────────────────────────────────────────────

async function callApify<T>(
  actorSlug: string,
  input: Record<string, unknown>,
  timeoutMs = 120_000
): Promise<T[]> {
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

  return (await response.json()) as T[];
}

// ─── Scraper 1: Reddit (Voice of Customer) ───────────────────────────────────

async function scrapeRedditTrends(): Promise<ApifyRedditPost[]> {
  console.log("[Research] Scraping Reddit trends...");
  try {
    const posts = await callApify<ApifyRedditPost>("trudax~reddit-scraper", {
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
    console.warn("[Research] Reddit scrape failed (non-fatal):", (err as Error).message);
    return [];
  }
}

// ─── Scraper 2: TikTok Hashtag Trends ────────────────────────────────────────

async function scrapeTikTokTrends(): Promise<ApifyTikTokPost[]> {
  console.log("[Research] Scraping TikTok hashtag trends...");
  try {
    const posts = await callApify<ApifyTikTokPost>("clockworks~free-tiktok-scraper", {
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
    console.warn("[Research] TikTok hashtag scrape failed (non-fatal):", (err as Error).message);
    return [];
  }
}

// ─── Scraper 3: Meta / Facebook Ads Library ──────────────────────────────────

async function scrapeMetaAds(): Promise<ApifyMetaAd[]> {
  console.log("[Research] Scraping Meta Ads Library for competitor ads...");
  try {
    const ads = await callApify<ApifyMetaAd>("webdatalabs~meta-ad-library-scraper", {
      searchTerms: ["shilajit", "himalayan shilajit", "pure shilajit resin"],
      adType: "ALL",
      country: "US",
      limit: 40,
    }, 150_000);
    const filtered = ads.filter((a) => a.ad_creative_body || a.ad_creative_link_title).slice(0, 20);
    console.log(`[Research] Meta Ads: ${filtered.length} competitor ads found`);
    return filtered;
  } catch (err) {
    console.warn("[Research] Meta Ads scrape failed (non-fatal):", (err as Error).message);
    return [];
  }
}

// ─── Scraper 3: Instagram Competitor Posts (DB-driven) ───────────────────────

async function scrapeInstagramCompetitors(competitors: CompetitorRecord[]): Promise<ApifyInstagramPost[]> {
  const handles = competitors.map((c) => c.instagram_handle).filter(Boolean) as string[];
  if (handles.length === 0) return [];
  console.log(`[Research] Scraping Instagram: ${handles.join(", ")}`);
  try {
    const posts = await callApify<ApifyInstagramPost>("apify~instagram-scraper", {
      usernames: handles,
      resultsType: "posts",
      resultsLimit: 12,
      addParentData: false,
    }, 180_000);
    const sorted = posts
      .filter((p) => (p.likesCount ?? 0) > 0 || (p.videoViewCount ?? 0) > 0)
      .sort((a, b) =>
        ((b.likesCount ?? 0) + (b.videoViewCount ?? 0)) -
        ((a.likesCount ?? 0) + (a.videoViewCount ?? 0))
      )
      .slice(0, 20);
    console.log(`[Research] Instagram competitors: ${sorted.length} posts`);
    return sorted;
  } catch (err) {
    console.warn("[Research] Instagram scrape failed (non-fatal):", (err as Error).message);
    return [];
  }
}

// ─── Scraper 4: TikTok Competitor Videos (DB-driven) ─────────────────────────

async function scrapeTikTokCompetitors(competitors: CompetitorRecord[]): Promise<ApifyTikTokPost[]> {
  const profiles = competitors
    .map((c) => c.tiktok_handle)
    .filter(Boolean)
    .map((h) => h!.startsWith("@") ? `https://www.tiktok.com/${h}` : `https://www.tiktok.com/@${h}`) as string[];
  if (profiles.length === 0) return [];
  console.log(`[Research] Scraping TikTok: ${profiles.length} profiles`);
  try {
    const posts = await callApify<ApifyTikTokPost>("clockworks~free-tiktok-scraper", {
      profiles,
      resultsPerPage: 10,
      shouldDownloadVideos: false,
      shouldDownloadCovers: false,
    }, 150_000);
    const sorted = posts.sort((a, b) => b.playCount - a.playCount).slice(0, 15);
    console.log(`[Research] TikTok competitors: ${sorted.length} videos`);
    return sorted;
  } catch (err) {
    console.warn("[Research] TikTok competitor scrape failed (non-fatal):", (err as Error).message);
    return [];
  }
}

// ─── Scraper 5: Facebook Ads Library (per competitor page ID) ────────────────

async function scrapeFacebookAds(competitors: CompetitorRecord[]): Promise<ApifyFacebookAd[]> {
  // Collect all page IDs/slugs from competitors that have them
  const pageIds = competitors
    .map((c) => c.facebook_page_id ?? c.facebook_page_slug)
    .filter(Boolean) as string[];

  // Also run a keyword search for the niche regardless
  const allAds: ApifyFacebookAd[] = [];

  // 1. Keyword-based search (always runs)
  try {
    console.log("[Research] Scraping Facebook Ads Library (keyword search)...");
    const keywordAds = await callApify<ApifyFacebookAd>("apify~facebook-ads-scraper", {
      adType: "ALL",
      country: "US",
      searchTerms: ["shilajit", "himalayan shilajit", "pure shilajit resin"],
      limit: 30,
    }, 150_000);
    allAds.push(...keywordAds);
    console.log(`[Research] Facebook Ads (keyword): ${keywordAds.length} ads`);
  } catch (err) {
    console.warn("[Research] Facebook Ads keyword search failed (non-fatal):", (err as Error).message);
  }

  // 2. Per-competitor page scrape (if page IDs available)
  if (pageIds.length > 0) {
    try {
      console.log(`[Research] Scraping Facebook Ads for ${pageIds.length} competitor pages...`);
      const pageAds = await callApify<ApifyFacebookAd>("apify~facebook-ads-scraper", {
        adType: "ALL",
        country: "US",
        pageIds,
        limit: 20,
      }, 150_000);
      allAds.push(...pageAds);
      console.log(`[Research] Facebook Ads (per-page): ${pageAds.length} ads`);
    } catch (err) {
      console.warn("[Research] Facebook Ads per-page scrape failed (non-fatal):", (err as Error).message);
    }
  }

  return allAds.slice(0, 25);
}

// ─── Scraper 6: Pinterest Competitor Pins (DB-driven) ────────────────────────

async function scrapePinterestCompetitors(competitors: CompetitorRecord[]): Promise<ApifyPinterestPin[]> {
  const handles = competitors.map((c) => c.pinterest_handle).filter(Boolean) as string[];
  if (handles.length === 0) {
    // Fallback: search by keyword
    try {
      const pins = await callApify<ApifyPinterestPin>("apify~pinterest-scraper", {
        queries: ["himalayan shilajit", "pure shilajit", "ayurveda supplement"],
        maxResults: 20,
      }, 120_000);
      return pins.slice(0, 15);
    } catch { return []; }
  }
  try {
    console.log(`[Research] Scraping Pinterest: ${handles.join(", ")}`);
    const pins = await callApify<ApifyPinterestPin>("apify~pinterest-scraper", {
      userUrls: handles.map((h) => `https://www.pinterest.com/${h}/`),
      maxResults: 15,
    }, 120_000);
    console.log(`[Research] Pinterest: ${pins.length} pins`);
    return pins.slice(0, 15);
  } catch (err) {
    console.warn("[Research] Pinterest scrape failed (non-fatal):", (err as Error).message);
    return [];
  }
}

// ─── Scraper 7: YouTube Competitor Shorts (DB-driven) ────────────────────────

async function scrapeYouTubeCompetitors(competitors: CompetitorRecord[]): Promise<ApifyYouTubeVideo[]> {
  const channels = competitors.map((c) => c.youtube_channel).filter(Boolean) as string[];
  const queries = ["shilajit review", "himalayan shilajit benefits", "pure shilajit supplement"];
  try {
    console.log("[Research] Scraping YouTube competitors + keyword search...");
    const searchInput = channels.length > 0
      ? { channelHandles: channels, maxResults: 10 }
      : { searchKeywords: queries, maxResults: 15 };
    const videos = await callApify<ApifyYouTubeVideo>("streamers~youtube-scraper", {
      ...searchInput,
      shouldDownloadVideos: false,
    }, 120_000);
    console.log(`[Research] YouTube: ${videos.length} videos`);
    return videos.slice(0, 12);
  } catch (err) {
    console.warn("[Research] YouTube scrape failed (non-fatal):", (err as Error).message);
    return [];
  }
}

// ─── Save Competitor Intel to DB ──────────────────────────────────────────────

async function saveCompetitorIntel(
  competitors: CompetitorRecord[],
  instagram: ApifyInstagramPost[],
  tiktok: ApifyTikTokPost[],
  facebookAds: ApifyFacebookAd[],
  pinterest: ApifyPinterestPin[],
  youtube: ApifyYouTubeVideo[]
): Promise<void> {
  // Group Instagram posts by competitor handle
  for (const comp of competitors) {
    const compIgPosts = comp.instagram_handle
      ? instagram.filter((p) => p.ownerUsername?.toLowerCase() === comp.instagram_handle!.toLowerCase())
      : [];
    const compTtPosts = comp.tiktok_handle
      ? tiktok.filter((p) => p.authorMeta?.name?.toLowerCase().includes(
          (comp.tiktok_handle!.replace("@", "")).toLowerCase()
        ))
      : [];

    if (compIgPosts.length === 0 && compTtPosts.length === 0) continue;

    const intelRows = [
      compIgPosts.length > 0 && {
        competitor_id: comp.id.startsWith("fallback") ? null : comp.id,
        platform: "instagram",
        top_posts: compIgPosts,
        engagement_signals: {
          avgLikes: compIgPosts.reduce((s, p) => s + (p.likesCount ?? 0), 0) / compIgPosts.length,
          avgViews: compIgPosts.reduce((s, p) => s + (p.videoViewCount ?? 0), 0) / compIgPosts.length,
        },
      },
      compTtPosts.length > 0 && {
        competitor_id: comp.id.startsWith("fallback") ? null : comp.id,
        platform: "tiktok",
        top_posts: compTtPosts,
        engagement_signals: {
          avgPlays: compTtPosts.reduce((s, p) => s + p.playCount, 0) / compTtPosts.length,
        },
      },
    ].filter(Boolean);

    if (intelRows.length > 0) {
      await supabase.from("competitor_intel").insert(intelRows).then(() => {}, () => {});
    }
  }

  // Save global Facebook Ads intel (not per-competitor)
  if (facebookAds.length > 0) {
    await supabase.from("competitor_intel").insert({
      competitor_id: null,
      platform: "facebook_ads",
      ad_creatives: facebookAds,
      engagement_signals: { totalAdsFound: facebookAds.length },
    }).then(() => {}, () => {});
  }

  // Save YouTube intel
  if (youtube.length > 0) {
    await supabase.from("competitor_intel").insert({
      competitor_id: null,
      platform: "youtube",
      top_posts: youtube,
      engagement_signals: {
        avgViews: youtube.reduce((s, v) => s + (v.viewCount ?? 0), 0) / youtube.length,
      },
    }).then(() => {}, () => {});
  }

  // Save Pinterest intel
  if (pinterest.length > 0) {
    await supabase.from("competitor_intel").insert({
      competitor_id: null,
      platform: "pinterest",
      top_posts: pinterest,
      engagement_signals: {
        avgRepins: pinterest.reduce((s, p) => s + (p.repin_count ?? 0), 0) / pinterest.length,
      },
    }).then(() => {}, () => {});
  }

  console.log("[Research] Competitor intel saved to DB");
}

// ─── Claude Analysis (All 7 Sources → 15 Briefs across 5 Platforms) ──────────

async function analyzeTrendsWithClaude(
  redditPosts: ApifyRedditPost[],
  tiktokTrends: ApifyTikTokPost[],
  facebookAds: ApifyFacebookAd[],
  instagramPosts: ApifyInstagramPost[],
  tiktokCompPosts: ApifyTikTokPost[],
  pinterestPins: ApifyPinterestPin[],
  youtubeVideos: ApifyYouTubeVideo[],
  competitors: CompetitorRecord[]
): Promise<ContentBrief[]> {
  console.log("[Research] Analyzing all intelligence sources with Claude (15 briefs / 5 platforms)...");

  const competitorList = competitors.map((c) =>
    `• ${c.name} — ${c.notes ?? "no notes"}`
  ).join("\n");

  const redditSummary = redditPosts.length
    ? redditPosts.map((p) => `• [r/${p.subreddit}] "${p.title}" (${p.score} upvotes, ${p.numComments} comments)`).join("\n")
    : "No data.";

  const tiktokTrendSummary = tiktokTrends.length
    ? tiktokTrends.map((p) =>
        `• "${p.desc.slice(0, 100)}" — ${(p.playCount / 1000).toFixed(1)}K plays | ${p.hashtags?.map((h) => `#${h.name}`).join(" ") ?? ""}`
      ).join("\n")
    : "No data.";

  const fbAdsSummary = facebookAds.length
    ? facebookAds.map((a) => {
        const body = a.snapshot?.body?.text ?? a.ad_creative_body ?? "";
        const title = a.snapshot?.title ?? a.ad_creative_link_title ?? "";
        return `• [${a.page_name ?? "Unknown"}] Headline: "${title}" | Body: "${body.slice(0, 120)}"`;
      }).join("\n")
    : "No data.";

  const instagramSummary = instagramPosts.length
    ? instagramPosts.map((p) =>
        `• [@${p.ownerUsername ?? "unknown"}] "${(p.caption ?? "").slice(0, 100)}" — ${p.likesCount ?? 0} likes, ${p.videoViewCount ?? 0} views`
      ).join("\n")
    : "No data.";

  const tiktokCompSummary = tiktokCompPosts.length
    ? tiktokCompPosts.map((p) =>
        `• [@${p.authorMeta?.name ?? "unknown"}] "${p.desc.slice(0, 100)}" — ${(p.playCount / 1000).toFixed(1)}K plays`
      ).join("\n")
    : "No data.";

  const pinterestSummary = pinterestPins.length
    ? pinterestPins.map((p) =>
        `• [@${p.ownerUsername ?? "unknown"}] "${(p.title ?? p.description ?? "").slice(0, 100)}" — ${p.repin_count ?? 0} saves`
      ).join("\n")
    : "No data.";

  const youtubeSummary = youtubeVideos.length
    ? youtubeVideos.map((v) =>
        `• [@${v.channelName ?? "unknown"}] "${(v.title ?? "").slice(0, 100)}" — ${((v.viewCount ?? 0) / 1000).toFixed(1)}K views`
      ).join("\n")
    : "No data.";

  const prompt = `You are the Senior Content Strategist for RoyalishVeda, a premium Himalayan Shilajit brand targeting US health-conscious men (25–40 years old, gym-focused, biohackers, Ayurveda-curious).

BRAND IDENTITY:
- Manufacturer-owned (through Herbalfarm) — not a reseller/rebrand
- Uses Shodhana purification — authentic Rasayana therapy tradition
- Products: Pure Shilajit Resin + Shilajit Honey Sticks
- Voice: Premium, science-backed, ancient wisdom meets modern performance. Never bro-science.
- Key differentiator: We manufacture. Everyone else rebrands.
- Visual identity: Dark luxury (#111111 background, #FFBC00 gold accents)

ACTIVE COMPETITORS (from our DB):
${competitorList}

ROYALISHVEDA vs COMPETITOR ADVANTAGES:
✅ Male-targeted (competitors target women)
✅ Pure resin (competitors use gummies/powder)
✅ In-house manufacturing (competitors rebrand bulk)
✅ Lab-tested COA published (competitors hide this)
✅ Premium pricing — no panic discounting
✅ DTC model — better margins, customer ownership

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
SOURCE 1 — VOICE OF CUSTOMER (Reddit)
${redditSummary}

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
SOURCE 2 — TIKTOK CATEGORY TRENDS (#shilajit, #ayurveda, #biohacking)
${tiktokTrendSummary}

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
SOURCE 3 — COMPETITOR FACEBOOK ADS (Active right now — highest signal)
${fbAdsSummary}

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
SOURCE 4 — COMPETITOR INSTAGRAM (Top performing posts)
${instagramSummary}

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
SOURCE 5 — COMPETITOR TIKTOK (Top performing videos)
${tiktokCompSummary}

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
SOURCE 6 — COMPETITOR PINTEREST (Top performing pins)
${pinterestSummary}

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
SOURCE 7 — COMPETITOR YOUTUBE (Top performing videos/Shorts)
${youtubeSummary}

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

TASK: Generate exactly 15 content briefs — 3 per platform (instagram, tiktok, pinterest, facebook, youtube).

For each brief:
1. Identify a genuine trend or gap based on the intelligence above
2. Find the angle where competitors are WEAKEST that we can dominate
3. Use real consumer language from Reddit
4. Design a hook that outperforms what competitors are currently doing

PLATFORM-SPECIFIC RULES:
- instagram: Can be reel, carousel, or static. Pillars: PROOF/EDUCATION/RESULTS/PRODUCT/LIFESTYLE
- tiktok: Always short-form video. Lead with pattern-interrupt hook (1-2s). Pillars: HOOK/EDUCATION/PRODUCT/RESULTS
- pinterest: Static or carousel. SEO-rich, evergreen, keyword-dense. No urgency. Pillars: EVERGREEN/PRODUCT/LIFESTYLE
- facebook: Longer-form, conversational. Ends with engagement question. Pillars: EDUCATION/COMMUNITY/PRODUCT/RESULTS
- youtube: Educational authority. SEO title. Chapter markers. Pillars: EDUCATION/RESULTS/PRODUCT

Return ONLY a valid JSON array of exactly 15 brief objects. Each must match:
{
  "trend_summary": "2-3 sentence summary of the trend and why it's relevant now",
  "hook_angle": "Concrete specific hook — e.g. 'Show COA vs competitor blank page side-by-side'",
  "platform": "instagram" | "tiktok" | "pinterest" | "facebook" | "youtube",
  "pillar": "PROOF" | "EDUCATION" | "RESULTS" | "PRODUCT" | "LIFESTYLE" | "HOOK" | "COMMUNITY" | "EVERGREEN",
  "keywords": ["keyword1", "keyword2", "keyword3", "keyword4", "keyword5"],
  "competitor_insights": {
    "what_competitors_post": "What competitors do on this topic",
    "gap_we_exploit": "The specific gap we own",
    "our_differentiation": "How our story wins here"
  },
  "priority": 1 | 2 | 3
}

No markdown. No explanation. JSON array only.`;

  const message = await anthropic.messages.create({
    model: "claude-opus-4-6",
    max_tokens: 6000,
    messages: [{ role: "user", content: prompt }],
  });

  const rawText = message.content[0].type === "text" ? message.content[0].text : "";

  // Strip potential markdown code fences
  const cleaned = rawText.replace(/^```json\s*/i, "").replace(/```\s*$/i, "").trim();

  try {
    const briefs = JSON.parse(cleaned) as ContentBrief[];
    console.log(`[Research] Claude generated ${briefs.length} briefs`);
    return briefs.map((b) => ({ ...b, status: "pending" as const }));
  } catch (err) {
    console.error("[Research] Failed to parse Claude response:", err);
    console.error("[Research] Raw response (first 600 chars):", rawText.slice(0, 600));
    return [];
  }
}

// ─── Supabase Writer ─────────────────────────────────────────────────────────

async function saveBriefsToSupabase(briefs: ContentBrief[]): Promise<string[]> {
  console.log(`[Research] Saving ${briefs.length} briefs to Supabase...`);

  const { data, error } = await supabase
    .from("content_briefs")
    .insert(briefs)
    .select("id");

  if (error) {
    console.error("[Research] Supabase insert error:", error.message);
    throw new Error(`Supabase insert failed: ${error.message}`);
  }

  const ids = (data ?? []).map((row: { id: string }) => row.id);
  console.log(`[Research] Saved brief IDs: ${ids.join(", ")}`);
  return ids;
}

// ─── Queue Creative Agent Jobs ────────────────────────────────────────────────

async function queueCreativeJobs(briefIds: string[]): Promise<void> {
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

// ─── Main Export ─────────────────────────────────────────────────────────────

export async function runResearchAgent(): Promise<{
  briefsCreated: number;
  briefIds: string[];
  durationMs: number;
  sourcesCounts: Record<string, number>;
}> {
  const startTime = Date.now();
  console.log("[Research] Agent v2 (Competitor Intelligence) starting at", new Date().toISOString());

  // Log agent start
  await supabase.from("agent_events").insert({
    agent_name: "scout",
    event_type: "run_started",
    payload: { triggeredAt: new Date().toISOString() },
  }).then(() => {}, () => {});

  try {
    // Step 1: Load active competitors from DB
    const competitors = await loadActiveCompetitors();
    console.log(`[Research] Loaded ${competitors.length} active competitors`);

    // Step 2: Scrape all 7 sources in parallel
    const [redditPosts, tiktokTrends, facebookAds, instagramPosts, tiktokCompPosts, pinterestPins, youtubeVideos] =
      await Promise.all([
        scrapeRedditTrends(),
        scrapeTikTokTrends(),
        scrapeFacebookAds(competitors),
        scrapeInstagramCompetitors(competitors),
        scrapeTikTokCompetitors(competitors),
        scrapePinterestCompetitors(competitors),
        scrapeYouTubeCompetitors(competitors),
      ]);

    const sourcesCounts = {
      reddit: redditPosts.length,
      tiktokTrends: tiktokTrends.length,
      facebookAds: facebookAds.length,
      instagramCompetitors: instagramPosts.length,
      tiktokCompetitors: tiktokCompPosts.length,
      pinterestPins: pinterestPins.length,
      youtubeVideos: youtubeVideos.length,
    };
    console.log("[Research] Sources scraped:", sourcesCounts);

    // Step 3: Save competitor intel to DB (non-blocking)
    saveCompetitorIntel(competitors, instagramPosts, tiktokCompPosts, facebookAds, pinterestPins, youtubeVideos)
      .catch((err) => console.warn("[Research] Competitor intel save failed (non-fatal):", err));

    // Step 4: Analyze all sources with Claude → 15 briefs across 5 platforms
    const briefs = await analyzeTrendsWithClaude(
      redditPosts,
      tiktokTrends,
      facebookAds,
      instagramPosts,
      tiktokCompPosts,
      pinterestPins,
      youtubeVideos,
      competitors
    );

    if (briefs.length === 0) {
      throw new Error("Claude returned 0 briefs — check prompt or API key");
    }

    // Step 3: Save to Supabase
    const briefIds = await saveBriefsToSupabase(briefs);

    // Step 4: Queue Creative Agent for each brief
    await queueCreativeJobs(briefIds);

    const durationMs = Date.now() - startTime;
    console.log(
      `[Research] Agent completed in ${(durationMs / 1000).toFixed(1)}s. ${briefIds.length} briefs created.`
    );

    await supabase.from("agent_events").insert({
      agent_name: "scout",
      event_type: "run_completed",
      payload: { briefsCreated: briefIds.length, durationMs, sourcesCounts },
    }).then(() => {}, () => {});

    return { briefsCreated: briefIds.length, briefIds, durationMs, sourcesCounts };
  } catch (err) {
    await supabase.from("agent_events").insert({
      agent_name: "scout",
      event_type: "run_failed",
      payload: { error: String(err) },
    }).then(() => {}, () => {});
    console.error("[Research] Agent failed:", err);
    throw err;
  }
}
