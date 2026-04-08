export type PlatformId = "instagram" | "tiktok" | "pinterest" | "facebook" | "youtube";
export type PostStatus = "pending" | "generating" | "review" | "scheduled" | "live" | "rejected";

export const PLATFORM_META: Record<PlatformId, {
  label: string;
  emoji: string;
  color: string;      // Tailwind class suffix
  hex: string;
}> = {
  instagram: { label: "Instagram",       emoji: "📸", color: "platform-instagram", hex: "#E1306C" },
  tiktok:    { label: "TikTok",          emoji: "🎵", color: "platform-tiktok",    hex: "#69C9D0" },
  pinterest: { label: "Pinterest",       emoji: "📌", color: "platform-pinterest",  hex: "#E60023" },
  facebook:  { label: "Facebook",        emoji: "📘", color: "platform-facebook",   hex: "#1877F2" },
  youtube:   { label: "YouTube Shorts",  emoji: "▶️", color: "platform-youtube",    hex: "#FF0000" },
};

export const STATUS_META: Record<PostStatus, {
  label: string;
  hex: string;
  dotClass: string;
}> = {
  pending:    { label: "Brief",     hex: "#888888", dotClass: "bg-status-pending"    },
  generating: { label: "Generating",hex: "#FFBC00", dotClass: "bg-status-generating" },
  review:     { label: "Review",    hex: "#FF9500", dotClass: "bg-status-review"     },
  scheduled:  { label: "Scheduled", hex: "#1877F2", dotClass: "bg-status-scheduled"  },
  live:       { label: "Live",      hex: "#22C55E", dotClass: "bg-status-live"       },
  rejected:   { label: "Rejected",  hex: "#EF4444", dotClass: "bg-status-rejected"   },
};

export const ALL_PLATFORMS: PlatformId[] = ["instagram", "tiktok", "pinterest", "facebook", "youtube"];
export const PIPELINE_STAGES: PostStatus[] = ["pending", "generating", "review", "scheduled", "live"];

export interface ContentCard {
  id: string;
  briefId: string;
  platform: PlatformId;
  status: PostStatus;
  pillar?: string;
  hookAngle?: string;
  trendSummary?: string;
  contentType?: string;
  thumbnailUrl?: string | null;
  caption?: string;
  scheduledAt?: string | null;
  createdAt: string;
  approvalId?: string | null;
}

export interface Competitor {
  id: string;
  name: string;
  niche: string;
  active: boolean;
  instagram_handle?: string | null;
  tiktok_handle?: string | null;
  pinterest_handle?: string | null;
  facebook_page_id?: string | null;
  facebook_page_slug?: string | null;
  youtube_channel?: string | null;
  facebook_ads_library_url?: string | null;
  notes?: string | null;
  created_at: string;
}

export interface CompetitorIntel {
  id: string;
  competitor_id: string | null;
  platform: string;
  scraped_at: string;
  top_posts: unknown[];
  ad_creatives: unknown[];
  engagement_signals: Record<string, unknown>;
  ai_insights?: string | null;
}

export interface PlatformStats {
  platform: PlatformId;
  postsThisWeek: number;
  postsLive: number;
  postsScheduled: number;
  postsInReview: number;
  lastPostAt: string | null;
}
