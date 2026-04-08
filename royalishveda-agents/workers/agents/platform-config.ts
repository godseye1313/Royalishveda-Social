/**
 * RoyalishVeda — Platform Configuration
 * ──────────────────────────────────────────────────────────────────────────────
 * Single source of truth for all 5 social platforms.
 * Used by: research.ts, creative.ts, dispatch.ts, karma.ts, dashboard
 *
 * Content strategy derived from BetterAlt USA competitive analysis (March 2026)
 * and RoyalishVeda brand positioning for male 25-40 Shilajit buyers.
 */

export type PlatformId = "instagram" | "tiktok" | "pinterest" | "facebook" | "youtube";

export type ContentPillar =
  | "EDUCATION"
  | "PROOF"
  | "RESULTS"
  | "PRODUCT"
  | "LIFESTYLE"
  | "HOOK"
  | "COMMUNITY"
  | "EVERGREEN";

export type ContentFormat = "reel" | "carousel" | "static" | "story" | "video" | "short";

export interface ScheduleSlot {
  dayOfWeek: 0 | 1 | 2 | 3 | 4 | 5 | 6; // 0=Sun, 1=Mon … 6=Sat
  hourUTC: number;
  minuteUTC: number;
  pillar: ContentPillar;
  format: ContentFormat;
  durationHint?: string; // e.g. "30-45s"
}

export interface PillarWeight {
  pillar: ContentPillar;
  weight: number; // 0–1, must sum to 1.0
  preferredFormats: ContentFormat[];
}

export interface PlatformConfig {
  id: PlatformId;
  displayName: string;
  emoji: string;
  color: string; // hex — used in dashboard UI
  postsPerWeek: number;
  schedule: ScheduleSlot[];
  pillars: PillarWeight[];
  primaryFormat: ContentFormat;
  aspectRatio: string; // e.g. "9:16"
  maxVideoDurationSecs?: number;
  captionStyle: string;
  captionMaxChars: number;
  hashtagCount: string; // e.g. "5-8"
  uploadPostPlatform: string; // field value for upload-post.com API
  apifyActors: {
    posts?: string;
    ads?: string;
  };
}

// ─── Platform Configs ────────────────────────────────────────────────────────

export const PLATFORM_CONFIGS: Record<PlatformId, PlatformConfig> = {

  // ── Instagram ────────────────────────────────────────────────────────────
  instagram: {
    id: "instagram",
    displayName: "Instagram",
    emoji: "📸",
    color: "#E1306C",
    postsPerWeek: 7,
    primaryFormat: "reel",
    aspectRatio: "9:16",
    maxVideoDurationSecs: 60,
    captionMaxChars: 220,
    hashtagCount: "5-8",
    uploadPostPlatform: "instagram",
    captionStyle:
      "Hook in line 1 (max 125 chars visible before 'more'). 150-220 chars total. " +
      "4-6 emojis. 5-8 hashtags at end. Premium authoritative tone — ancient wisdom meets modern science. " +
      "Never generic wellness. Never discount-language. End with CTA linking to royalishveda.com.",
    pillars: [
      { pillar: "PROOF",     weight: 0.25, preferredFormats: ["carousel", "reel"] },
      { pillar: "EDUCATION", weight: 0.25, preferredFormats: ["reel", "carousel"] },
      { pillar: "RESULTS",   weight: 0.20, preferredFormats: ["reel"] },
      { pillar: "PRODUCT",   weight: 0.20, preferredFormats: ["reel", "static"] },
      { pillar: "LIFESTYLE", weight: 0.10, preferredFormats: ["static"] },
    ],
    schedule: [
      { dayOfWeek: 1, hourUTC: 12, minuteUTC: 0, pillar: "EDUCATION", format: "reel",     durationHint: "30-45s" },
      { dayOfWeek: 2, hourUTC: 12, minuteUTC: 0, pillar: "PROOF",     format: "carousel"  },
      { dayOfWeek: 3, hourUTC: 12, minuteUTC: 0, pillar: "PRODUCT",   format: "reel",     durationHint: "15-30s" },
      { dayOfWeek: 4, hourUTC: 12, minuteUTC: 0, pillar: "LIFESTYLE", format: "static"    },
      { dayOfWeek: 5, hourUTC: 12, minuteUTC: 0, pillar: "RESULTS",   format: "reel",     durationHint: "45-60s" },
      { dayOfWeek: 6, hourUTC: 20, minuteUTC: 0, pillar: "EDUCATION", format: "story"     },
      { dayOfWeek: 0, hourUTC: 12, minuteUTC: 0, pillar: "PROOF",     format: "carousel"  },
    ],
    apifyActors: {
      posts: "apify/instagram-scraper",
    },
  },

  // ── TikTok ───────────────────────────────────────────────────────────────
  tiktok: {
    id: "tiktok",
    displayName: "TikTok",
    emoji: "🎵",
    color: "#69C9D0",
    postsPerWeek: 5,
    primaryFormat: "reel",
    aspectRatio: "9:16",
    maxVideoDurationSecs: 60,
    captionMaxChars: 80,
    hashtagCount: "3-5",
    uploadPostPlatform: "tiktok",
    captionStyle:
      "Ultra-short hook (50-80 chars). Pattern interrupt first line — no fluff. " +
      "1-2 line max caption. 3-5 hashtags only. Suggest trending audio style in image_prompt field. " +
      "Tone: direct, confident, slightly provocative. TikTok audience is fast-scroll — hook must land in 1-2s.",
    pillars: [
      { pillar: "HOOK",      weight: 0.35, preferredFormats: ["reel"] },
      { pillar: "EDUCATION", weight: 0.30, preferredFormats: ["reel"] },
      { pillar: "PRODUCT",   weight: 0.20, preferredFormats: ["reel"] },
      { pillar: "RESULTS",   weight: 0.15, preferredFormats: ["reel"] },
    ],
    schedule: [
      { dayOfWeek: 1, hourUTC: 23, minuteUTC: 0, pillar: "HOOK",      format: "reel", durationHint: "15-30s" },
      { dayOfWeek: 2, hourUTC: 23, minuteUTC: 0, pillar: "EDUCATION", format: "reel", durationHint: "30-45s" },
      { dayOfWeek: 3, hourUTC: 23, minuteUTC: 0, pillar: "PRODUCT",   format: "reel", durationHint: "15-20s" },
      { dayOfWeek: 5, hourUTC: 23, minuteUTC: 0, pillar: "RESULTS",   format: "reel", durationHint: "45-60s" },
      { dayOfWeek: 0, hourUTC: 23, minuteUTC: 0, pillar: "HOOK",      format: "reel", durationHint: "20-30s" },
    ],
    apifyActors: {
      posts: "clockworks/tiktok-scraper",
    },
  },

  // ── Pinterest ────────────────────────────────────────────────────────────
  pinterest: {
    id: "pinterest",
    displayName: "Pinterest",
    emoji: "📌",
    color: "#E60023",
    postsPerWeek: 7,
    primaryFormat: "static",
    aspectRatio: "2:3",
    captionMaxChars: 300,
    hashtagCount: "10-15",
    uploadPostPlatform: "pinterest",
    captionStyle:
      "SEO-rich description (200-300 chars). Start with primary keyword (Himalayan Shilajit, pure resin, etc.). " +
      "Include royalishveda.com URL. 10-15 hashtags. Evergreen tone — this pin lives forever. " +
      "No urgency language. No emojis. Keyword-dense, descriptive, helpful.",
    pillars: [
      { pillar: "EVERGREEN", weight: 0.40, preferredFormats: ["static", "carousel"] },
      { pillar: "PRODUCT",   weight: 0.35, preferredFormats: ["static"] },
      { pillar: "LIFESTYLE", weight: 0.25, preferredFormats: ["static", "carousel"] },
    ],
    schedule: [
      { dayOfWeek: 1, hourUTC: 0,  minuteUTC: 0, pillar: "EVERGREEN", format: "static"   },
      { dayOfWeek: 2, hourUTC: 0,  minuteUTC: 0, pillar: "PRODUCT",   format: "static"   },
      { dayOfWeek: 3, hourUTC: 0,  minuteUTC: 0, pillar: "LIFESTYLE", format: "static"   },
      { dayOfWeek: 4, hourUTC: 0,  minuteUTC: 0, pillar: "EVERGREEN", format: "carousel" },
      { dayOfWeek: 5, hourUTC: 0,  minuteUTC: 0, pillar: "PRODUCT",   format: "static"   },
      { dayOfWeek: 6, hourUTC: 0,  minuteUTC: 0, pillar: "LIFESTYLE", format: "carousel" },
      { dayOfWeek: 0, hourUTC: 0,  minuteUTC: 0, pillar: "EVERGREEN", format: "static"   },
    ],
    apifyActors: {
      posts: "apify/pinterest-scraper",
    },
  },

  // ── Facebook ─────────────────────────────────────────────────────────────
  facebook: {
    id: "facebook",
    displayName: "Facebook",
    emoji: "📘",
    color: "#1877F2",
    postsPerWeek: 3,
    primaryFormat: "video",
    aspectRatio: "9:16",
    maxVideoDurationSecs: 90,
    captionMaxChars: 500,
    hashtagCount: "2-3",
    uploadPostPlatform: "facebook",
    captionStyle:
      "Conversational, warm authority tone (300-500 chars). " +
      "Start with an insight or surprising fact — not a hard sell. " +
      "2-3 paragraphs. Only 2-3 hashtags. End with an open question to drive comments. " +
      "Slightly longer-form than Instagram — Facebook audience reads more. " +
      "Reinforce: manufactured in-house, lab tested, Himalayan sourcing, men's health.",
    pillars: [
      { pillar: "EDUCATION", weight: 0.35, preferredFormats: ["video", "carousel"] },
      { pillar: "COMMUNITY", weight: 0.30, preferredFormats: ["video", "static"]   },
      { pillar: "PRODUCT",   weight: 0.20, preferredFormats: ["carousel", "static"] },
      { pillar: "RESULTS",   weight: 0.15, preferredFormats: ["video"] },
    ],
    schedule: [
      { dayOfWeek: 2, hourUTC: 17, minuteUTC: 0, pillar: "EDUCATION", format: "video",    durationHint: "45-90s" },
      { dayOfWeek: 4, hourUTC: 17, minuteUTC: 0, pillar: "PROOF",     format: "carousel"  },
      { dayOfWeek: 6, hourUTC: 17, minuteUTC: 0, pillar: "COMMUNITY", format: "video",    durationHint: "30-60s" },
    ],
    apifyActors: {
      posts: "apify/facebook-pages-scraper",
      ads:   "apify/facebook-ads-scraper",
    },
  },

  // ── YouTube Shorts ───────────────────────────────────────────────────────
  youtube: {
    id: "youtube",
    displayName: "YouTube Shorts",
    emoji: "▶️",
    color: "#FF0000",
    postsPerWeek: 3,
    primaryFormat: "short",
    aspectRatio: "9:16",
    maxVideoDurationSecs: 60,
    captionMaxChars: 300,
    hashtagCount: "3-5",
    uploadPostPlatform: "youtube",
    captionStyle:
      "SEO-optimised title (60 chars max) as first line. " +
      "Description: 200-300 chars with primary keyword in first sentence. " +
      "Include royalishveda.com link. 3-5 hashtags. " +
      "Chapter markers if > 30s: '0:00 Hook | 0:05 Problem | 0:20 Solution | 0:45 CTA'. " +
      "Tone: educational authority — slightly more composed than TikTok, still punchy hook.",
    pillars: [
      { pillar: "EDUCATION", weight: 0.40, preferredFormats: ["short"] },
      { pillar: "RESULTS",   weight: 0.30, preferredFormats: ["short"] },
      { pillar: "PRODUCT",   weight: 0.30, preferredFormats: ["short"] },
    ],
    schedule: [
      { dayOfWeek: 1, hourUTC: 20, minuteUTC: 0, pillar: "EDUCATION", format: "short", durationHint: "45-60s" },
      { dayOfWeek: 3, hourUTC: 20, minuteUTC: 0, pillar: "PRODUCT",   format: "short", durationHint: "30-45s" },
      { dayOfWeek: 5, hourUTC: 20, minuteUTC: 0, pillar: "RESULTS",   format: "short", durationHint: "45-60s" },
    ],
    apifyActors: {
      posts: "streamers/youtube-scraper",
    },
  },
};

// ─── Helpers ─────────────────────────────────────────────────────────────────

export const ALL_PLATFORM_IDS: PlatformId[] = [
  "instagram", "tiktok", "pinterest", "facebook", "youtube",
];

/**
 * Get the next scheduled slot for a platform relative to a given date.
 * Returns the UTC ISO string of the next occurrence.
 */
export function getNextScheduledTime(platformId: PlatformId, from: Date = new Date()): string | null {
  const config = PLATFORM_CONFIGS[platformId];
  if (!config) return null;

  const fromMs = from.getTime();

  // Build candidate datetimes for the next 14 days
  const candidates: Date[] = [];
  for (let dayOffset = 0; dayOffset <= 14; dayOffset++) {
    const d = new Date(fromMs + dayOffset * 86_400_000);
    const dow = d.getUTCDay() as 0|1|2|3|4|5|6;
    for (const slot of config.schedule) {
      if (slot.dayOfWeek === dow) {
        const candidate = new Date(Date.UTC(
          d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate(),
          slot.hourUTC, slot.minuteUTC, 0, 0
        ));
        if (candidate.getTime() > fromMs) {
          candidates.push(candidate);
        }
      }
    }
  }

  if (candidates.length === 0) return null;
  candidates.sort((a, b) => a.getTime() - b.getTime());
  return candidates[0].toISOString();
}

/**
 * Get the content pillar for a given platform on a given day-of-week.
 * Returns the FIRST matching slot (deterministic).
 */
export function getPillarForDay(platformId: PlatformId, dayOfWeek: number): ContentPillar | null {
  const config = PLATFORM_CONFIGS[platformId];
  const slot = config?.schedule.find(s => s.dayOfWeek === dayOfWeek);
  return slot?.pillar ?? null;
}

/**
 * For a given platform, return total posts scheduled this week
 * (Mon–Sun from the given anchor date).
 */
export function getWeeklySchedule(platformId: PlatformId): ScheduleSlot[] {
  return PLATFORM_CONFIGS[platformId]?.schedule ?? [];
}
