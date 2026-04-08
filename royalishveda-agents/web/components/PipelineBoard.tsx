"use client";
import { useEffect, useRef, useState } from "react";
import { createBrowserClient } from "@/lib/supabase";
import { ALL_PLATFORMS, PIPELINE_STAGES, PLATFORM_META, STATUS_META, type ContentCard as ContentCardType, type PlatformId, type PostStatus } from "@/lib/types";
import ContentCard from "./ContentCard";

type Grouped = Record<PlatformId, Record<PostStatus, ContentCardType[]>>;

export default function PipelineBoard({ grouped: initial }: { grouped: Grouped }) {
  const [grouped, setGrouped] = useState<Grouped>(initial as Grouped);
  const supabase = useRef(createBrowserClient());

  // Supabase Realtime — subscribe to content_briefs + assets changes
  useEffect(() => {
    const client = supabase.current;
    const channel = client
      .channel("pipeline-board")
      .on("postgres_changes", { event: "*", schema: "public", table: "content_briefs" }, () => {
        // Reload page data (Server Component will re-fetch)
        window.location.reload();
      })
      .on("postgres_changes", { event: "*", schema: "public", table: "assets" }, () => {
        window.location.reload();
      })
      .on("postgres_changes", { event: "*", schema: "public", table: "approval_queue" }, () => {
        window.location.reload();
      })
      .subscribe();

    return () => { client.removeChannel(channel); };
  }, []);

  function handleCardAction(card: ContentCardType, action: "approve" | "reject") {
    setGrouped((prev) => {
      const next = { ...prev };
      const platform = card.platform;
      // Remove from review
      next[platform] = { ...next[platform] };
      next[platform]["review"] = next[platform]["review"].filter((c) => c.id !== card.id);
      // Add to new status
      const newStatus: PostStatus = action === "approve" ? "scheduled" : "rejected";
      const updatedCard = { ...card, status: newStatus };
      next[platform][newStatus] = [updatedCard, ...(next[platform][newStatus] ?? [])];
      return next;
    });
  }

  // Count all items in review across all platforms for a global badge
  const reviewCount = ALL_PLATFORMS.reduce(
    (sum, p) => sum + (grouped[p]?.["review"]?.length ?? 0), 0
  );

  return (
    <div className="h-full">
      {/* Column headers */}
      <div
        className="grid sticky top-0 z-10 bg-brand-bg border-b border-brand-border px-6 py-2"
        style={{ gridTemplateColumns: `140px repeat(${PIPELINE_STAGES.length}, 1fr)` }}
      >
        <div className="text-[10px] font-black uppercase tracking-widest text-brand-muted">Platform</div>
        {PIPELINE_STAGES.map((stage) => {
          const meta = STATUS_META[stage];
          const isReview = stage === "review";
          return (
            <div key={stage} className="flex items-center gap-1.5">
              <span className="w-1.5 h-1.5 rounded-full" style={{ backgroundColor: meta.hex }} />
              <span className="text-[10px] font-black uppercase tracking-widest" style={{ color: meta.hex }}>
                {meta.label}
              </span>
              {isReview && reviewCount > 0 && (
                <span className="w-4 h-4 rounded-full bg-brand-gold text-black text-[9px] font-black flex items-center justify-center animate-gold-pulse">
                  {reviewCount}
                </span>
              )}
            </div>
          );
        })}
      </div>

      {/* Rows — one per platform */}
      <div className="divide-y divide-brand-border">
        {ALL_PLATFORMS.map((platform) => {
          const meta = PLATFORM_META[platform];
          return (
            <div
              key={platform}
              className="grid min-h-[140px]"
              style={{ gridTemplateColumns: `140px repeat(${PIPELINE_STAGES.length}, 1fr)` }}
            >
              {/* Platform label */}
              <div className="flex flex-col items-center justify-center gap-1.5 py-4 border-r border-brand-border">
                <div
                  className="w-8 h-8 rounded-xl flex items-center justify-center text-lg"
                  style={{ backgroundColor: meta.hex + "22", border: `1px solid ${meta.hex}44` }}
                >
                  {meta.emoji}
                </div>
                <span className="text-[9px] font-black uppercase tracking-widest text-brand-muted text-center px-1">
                  {meta.label}
                </span>
              </div>

              {/* Stage columns */}
              {PIPELINE_STAGES.map((stage) => {
                const cards = grouped[platform]?.[stage] ?? [];
                return (
                  <div
                    key={stage}
                    className="p-2 border-r border-brand-border/50 overflow-y-auto max-h-80"
                  >
                    {cards.length === 0 ? (
                      <div className="h-full flex items-center justify-center">
                        <div className="w-5 h-5 rounded-full border border-dashed border-brand-border" />
                      </div>
                    ) : (
                      <div className="space-y-2">
                        {cards.slice(0, 4).map((card) => (
                          <ContentCard
                            key={card.id}
                            card={card}
                            onApprove={(c) => handleCardAction(c, "approve")}
                            onReject={(c) => handleCardAction(c, "reject")}
                          />
                        ))}
                        {cards.length > 4 && (
                          <div className="text-[9px] text-brand-muted text-center py-1">
                            +{cards.length - 4} more
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          );
        })}
      </div>
    </div>
  );
}
