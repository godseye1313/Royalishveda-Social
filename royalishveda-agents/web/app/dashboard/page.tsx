import { createServerClient } from "@/lib/supabase";
import { ALL_PLATFORMS, PLATFORM_META, PIPELINE_STAGES, type ContentCard, type PlatformId, type PostStatus } from "@/lib/types";
import PipelineBoard from "@/components/PipelineBoard";
import StatsBar from "@/components/StatsBar";
import TriggerBar from "@/components/TriggerBar";

export const dynamic = "force-dynamic";

async function fetchCards(): Promise<ContentCard[]> {
  const supabase = createServerClient();

  // Fetch briefs with their assets and approval queue
  const { data: briefs } = await supabase
    .from("content_briefs")
    .select(`
      id,
      platform,
      status,
      hook_angle,
      trend_summary,
      pillar,
      created_at,
      scheduled_for,
      competitor_insights,
      assets (
        id,
        asset_type,
        storage_url,
        approval_status,
        checkpoint_state,
        approval_queue ( id )
      )
    `)
    .order("created_at", { ascending: false })
    .limit(150);

  if (!briefs) return [];

  return briefs.map((brief): ContentCard => {
    const asset = Array.isArray(brief.assets) ? brief.assets[0] : brief.assets;
    const approvalEntry = asset?.approval_queue
      ? (Array.isArray(asset.approval_queue) ? asset.approval_queue[0] : asset.approval_queue)
      : null;

    // Determine display status
    let status: PostStatus = "pending";
    if (brief.status === "generating" || asset?.approval_status === "generating") {
      status = "generating";
    } else if (asset?.approval_status === "pending" && approvalEntry) {
      status = "review";
    } else if (asset?.approval_status === "approved" || asset?.approval_status === "dispatched") {
      status = "scheduled";
    } else if (asset?.approval_status === "posted" || asset?.approval_status === "live") {
      status = "live";
    } else if (asset?.approval_status === "rejected") {
      status = "rejected";
    } else if (brief.status === "completed" && asset) {
      status = "review";
    }

    const caption = (asset?.checkpoint_state as Record<string, { caption?: string }> | null)?.caption?.caption;

    return {
      id: asset?.id ?? brief.id,
      briefId: brief.id,
      platform: (brief.platform ?? "instagram") as PlatformId,
      status,
      pillar: brief.pillar ?? undefined,
      hookAngle: brief.hook_angle ?? undefined,
      trendSummary: brief.trend_summary ?? undefined,
      contentType: asset?.asset_type ?? undefined,
      thumbnailUrl: asset?.storage_url ?? null,
      caption: caption ?? undefined,
      scheduledAt: brief.scheduled_for ?? null,
      createdAt: brief.created_at,
      approvalId: approvalEntry?.id ?? null,
    };
  });
}

export default async function DashboardPage() {
  const cards = await fetchCards();

  // Group by platform → status
  const grouped: Record<PlatformId, Record<PostStatus, ContentCard[]>> = {} as never;
  for (const platform of ALL_PLATFORMS) {
    grouped[platform] = {} as Record<PostStatus, ContentCard[]>;
    for (const stage of PIPELINE_STAGES) {
      grouped[platform][stage] = [];
    }
    grouped[platform]["rejected"] = [];
  }

  for (const card of cards) {
    if (grouped[card.platform] && grouped[card.platform][card.status]) {
      grouped[card.platform][card.status].push(card);
    }
  }

  // Stats per platform
  const now = new Date();
  const weekAgo = new Date(now.getTime() - 7 * 86_400_000);

  const stats = ALL_PLATFORMS.map((platform) => {
    const platformCards = cards.filter((c) => c.platform === platform);
    return {
      platform,
      postsThisWeek: platformCards.filter((c) => new Date(c.createdAt) > weekAgo).length,
      postsLive: platformCards.filter((c) => c.status === "live").length,
      postsScheduled: platformCards.filter((c) => c.status === "scheduled").length,
      postsInReview: platformCards.filter((c) => c.status === "review").length,
      lastPostAt: platformCards.find((c) => c.status === "live")?.scheduledAt ?? null,
    };
  });

  return (
    <div className="flex flex-col h-screen overflow-hidden">
      {/* Header */}
      <div className="shrink-0 px-6 py-4 border-b border-brand-border flex items-center justify-between">
        <div>
          <h1 className="text-lg font-black uppercase tracking-wider text-brand-gold">
            Content Pipeline
          </h1>
          <p className="text-xs text-brand-muted mt-0.5">
            {cards.length} posts tracked across {ALL_PLATFORMS.length} platforms
          </p>
        </div>
        <TriggerBar />
      </div>

      {/* Stats Bar */}
      <div className="shrink-0 px-6 py-3 border-b border-brand-border">
        <StatsBar stats={stats} />
      </div>

      {/* Pipeline Board */}
      <div className="flex-1 overflow-auto">
        <PipelineBoard grouped={grouped} />
      </div>
    </div>
  );
}
