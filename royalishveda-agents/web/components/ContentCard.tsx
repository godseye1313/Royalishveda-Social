"use client";
import Image from "next/image";
import { useState } from "react";
import { PLATFORM_META, STATUS_META, type ContentCard } from "@/lib/types";

interface Props {
  card: ContentCard;
  onApprove?: (card: ContentCard) => void;
  onReject?: (card: ContentCard) => void;
}

const PILLAR_COLORS: Record<string, string> = {
  EDUCATION: "#69C9D0",
  PROOF:     "#FFBC00",
  RESULTS:   "#22C55E",
  PRODUCT:   "#E1306C",
  LIFESTYLE: "#A78BFA",
  HOOK:      "#FF9500",
  COMMUNITY: "#1877F2",
  EVERGREEN: "#10B981",
};

export default function ContentCard({ card, onApprove, onReject }: Props) {
  const [expanded, setExpanded] = useState(false);
  const [actioning, setActioning] = useState(false);

  const platform = PLATFORM_META[card.platform];
  const status = STATUS_META[card.status];
  const pillarColor = card.pillar ? (PILLAR_COLORS[card.pillar] ?? "#888") : "#888";

  async function handleAction(action: "approve" | "reject") {
    if (!card.approvalId || actioning) return;
    setActioning(true);
    try {
      await fetch("/api/approval-action", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ approvalId: card.approvalId, action }),
      });
      if (action === "approve") onApprove?.(card);
      else onReject?.(card);
    } finally {
      setActioning(false);
    }
  }

  return (
    <div
      className="card-hover bg-brand-card border border-brand-border rounded-xl overflow-hidden cursor-pointer"
      onClick={() => setExpanded(!expanded)}
    >
      {/* Thumbnail */}
      {card.thumbnailUrl && (
        <div className="relative w-full h-28 bg-black overflow-hidden">
          <Image
            src={card.thumbnailUrl}
            alt={card.hookAngle ?? "Content"}
            fill
            className="object-cover opacity-90"
            sizes="200px"
          />
          {/* Status overlay */}
          {card.status === "generating" && (
            <div className="absolute inset-0 bg-black/60 flex items-center justify-center">
              <div className="flex flex-col items-center gap-1">
                <div className="w-5 h-5 border-2 border-brand-gold border-t-transparent rounded-full animate-spin" />
                <span className="text-[9px] text-brand-gold font-medium">Generating…</span>
              </div>
            </div>
          )}
          {/* Platform badge on image */}
          <div
            className="absolute top-2 left-2 w-6 h-6 rounded-md flex items-center justify-center text-xs"
            style={{ backgroundColor: platform.hex + "CC" }}
          >
            {platform.emoji}
          </div>
        </div>
      )}

      {/* No thumbnail placeholder */}
      {!card.thumbnailUrl && (
        <div
          className="w-full h-16 flex items-center justify-center"
          style={{ background: `linear-gradient(135deg, ${platform.hex}11, ${platform.hex}22)` }}
        >
          <span className="text-2xl">{platform.emoji}</span>
        </div>
      )}

      {/* Content */}
      <div className="p-3">
        {/* Header: pillar + status */}
        <div className="flex items-center justify-between mb-2">
          {card.pillar && (
            <span
              className="text-[9px] font-black uppercase tracking-widest px-1.5 py-0.5 rounded"
              style={{ backgroundColor: pillarColor + "22", color: pillarColor }}
            >
              {card.pillar}
            </span>
          )}
          <span className="flex items-center gap-1 text-[9px] font-medium ml-auto" style={{ color: status.hex }}>
            <span
              className={`w-1.5 h-1.5 rounded-full ${card.status === "generating" ? "animate-gold-pulse" : ""}`}
              style={{ backgroundColor: status.hex }}
            />
            {status.label}
          </span>
        </div>

        {/* Hook */}
        <p className="text-xs font-medium text-brand-text leading-snug line-clamp-2">
          {card.hookAngle ?? card.trendSummary ?? "Brief pending…"}
        </p>

        {/* Content type */}
        {card.contentType && (
          <div className="mt-1.5 text-[10px] text-brand-muted capitalize">
            {card.contentType}
          </div>
        )}

        {/* Expanded: caption + actions */}
        {expanded && (
          <div className="mt-3 pt-3 border-t border-brand-border space-y-3" onClick={(e) => e.stopPropagation()}>
            {card.caption && (
              <p className="text-[10px] text-brand-muted leading-relaxed line-clamp-4">
                {card.caption}
              </p>
            )}
            {card.scheduledAt && (
              <div className="text-[9px] text-brand-muted">
                🕐 {new Date(card.scheduledAt).toLocaleString("en-US", {
                  month: "short", day: "numeric", hour: "numeric", minute: "2-digit",
                })}
              </div>
            )}

            {/* Approve / Reject — only in review state */}
            {card.status === "review" && card.approvalId && (
              <div className="flex gap-2">
                <button
                  onClick={() => handleAction("approve")}
                  disabled={actioning}
                  className="flex-1 py-1.5 bg-green-900/40 border border-green-700 text-green-400 text-xs font-bold rounded-lg hover:bg-green-900/70 transition-colors disabled:opacity-50"
                >
                  {actioning ? "…" : "✓ Approve"}
                </button>
                <button
                  onClick={() => handleAction("reject")}
                  disabled={actioning}
                  className="flex-1 py-1.5 bg-red-900/40 border border-red-700 text-red-400 text-xs font-bold rounded-lg hover:bg-red-900/70 transition-colors disabled:opacity-50"
                >
                  {actioning ? "…" : "✕ Reject"}
                </button>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
