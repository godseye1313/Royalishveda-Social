"use client";

import { useEffect, useState, useCallback } from "react";
import { createClient } from "@/lib/supabase/client";
import { cn } from "@/lib/utils/cn";
import { formatDistanceToNow } from "date-fns";
import {
  CheckCircle2, XCircle, Clock, Loader2,
  Instagram, Music2, Pin, ImageIcon, RefreshCw,
} from "lucide-react";
import type { Database } from "@/types/database";

type QueueItem = Database["public"]["Tables"]["approval_queue"]["Row"];

const PLATFORM_ICON: Record<string, React.ReactNode> = {
  instagram: <Instagram className="w-3.5 h-3.5" />,
  tiktok:    <Music2 className="w-3.5 h-3.5" />,
  pinterest: <Pin className="w-3.5 h-3.5" />,
};

const PLATFORM_COLOR: Record<string, string> = {
  instagram: "text-pink-400 bg-pink-400/10 border-pink-400/20",
  tiktok:    "text-sky-400 bg-sky-400/10 border-sky-400/20",
  pinterest: "text-red-400 bg-red-400/10 border-red-400/20",
};

interface Props {
  initialPending:  QueueItem[];
  initialReviewed: QueueItem[];
}

export default function ApprovalQueue({ initialPending, initialReviewed }: Props) {
  const [pending,  setPending]  = useState<QueueItem[]>(initialPending);
  const [reviewed, setReviewed] = useState<QueueItem[]>(initialReviewed);
  const [loading,  setLoading]  = useState<Record<string, "approve" | "reject" | null>>({});
  const supabase = createClient();

  // ── Supabase Realtime subscription ─────────────────────────────────────────
  useEffect(() => {
    const channel = supabase
      .channel("approval_queue_realtime")
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "approval_queue" },
        (payload) => {
          if (payload.eventType === "INSERT") {
            const newItem = payload.new as QueueItem;
            if (newItem.status === "pending") {
              setPending((prev) => [newItem, ...prev]);
            }
          } else if (payload.eventType === "UPDATE") {
            const updated = payload.new as QueueItem;
            setPending((prev)  => prev.filter((i) => i.id !== updated.id));
            setReviewed((prev) => [updated, ...prev.filter((i) => i.id !== updated.id)]);
          }
        }
      )
      .subscribe();

    return () => { supabase.removeChannel(channel); };
  }, [supabase]);

  // ── Approve / Reject actions ────────────────────────────────────────────────
  const handleAction = useCallback(async (
    id: string, action: "approve" | "reject"
  ) => {
    setLoading((prev) => ({ ...prev, [id]: action }));

    const newStatus = action === "approve" ? "approved" : "rejected";

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const { error } = await (supabase as any)
      .from("approval_queue")
      .update({ status: newStatus, reviewed_at: new Date().toISOString() })
      .eq("id", id);

    if (error) {
      console.error("[approval] failed:", error.message);
    }
    // Realtime will update the UI automatically via the subscription above
    setLoading((prev) => ({ ...prev, [id]: null }));
  }, [supabase]);

  return (
    <div className="flex-1 overflow-y-auto p-6">
      <div className="max-w-3xl mx-auto space-y-6">

        {/* ── Pending section ─────────────────────────────────── */}
        <section>
          <div className="flex items-center gap-2 mb-3">
            <p className="text-xs font-semibold text-ink-muted uppercase tracking-widest">
              Pending Review
            </p>
            {pending.length > 0 && (
              <span className="bg-status-warn/20 text-status-warn text-2xs font-bold px-2 py-0.5 rounded-full">
                {pending.length}
              </span>
            )}
          </div>

          {pending.length === 0 ? (
            <div className="card p-10 text-center">
              <CheckCircle2 className="w-10 h-10 text-status-ok mx-auto mb-3 opacity-50" />
              <p className="text-sm font-medium text-ink-secondary">Nothing to review</p>
              <p className="text-xs text-ink-muted mt-1">
                New posts from Priya will appear here in real time.
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {pending.map((item) => (
                <ApprovalCard
                  key={item.id}
                  item={item}
                  loadingState={loading[item.id] ?? null}
                  onApprove={() => handleAction(item.id, "approve")}
                  onReject={() => handleAction(item.id, "reject")}
                />
              ))}
            </div>
          )}
        </section>

        {/* ── Reviewed section ─────────────────────────────────── */}
        {reviewed.length > 0 && (
          <section>
            <p className="text-xs font-semibold text-ink-muted uppercase tracking-widest mb-3">
              Recently Reviewed
            </p>
            <div className="space-y-2">
              {reviewed.slice(0, 10).map((item) => (
                <div
                  key={item.id}
                  className={cn(
                    "card p-3 flex items-center gap-3 opacity-60",
                    item.status === "approved" && "border-status-ok/20",
                    item.status === "rejected" && "border-status-error/20"
                  )}
                >
                  {item.status === "approved"
                    ? <CheckCircle2 className="w-4 h-4 text-status-ok flex-shrink-0" />
                    : <XCircle className="w-4 h-4 text-status-error flex-shrink-0" />
                  }
                  <span className={cn(
                    "text-2xs font-semibold uppercase px-1.5 py-0.5 rounded border flex items-center gap-1",
                    PLATFORM_COLOR[item.platform] ?? "text-ink-muted bg-brand-surface2 border-brand-border"
                  )}>
                    {PLATFORM_ICON[item.platform]}
                    {item.platform}
                  </span>
                  <p className="text-xs text-ink-secondary flex-1 truncate">{item.caption ?? "—"}</p>
                  <span className="text-2xs text-ink-muted flex-shrink-0 flex items-center gap-1">
                    <Clock className="w-2.5 h-2.5" />
                    {item.reviewed_at
                      ? formatDistanceToNow(new Date(item.reviewed_at), { addSuffix: true })
                      : "—"
                    }
                  </span>
                </div>
              ))}
            </div>
          </section>
        )}
      </div>
    </div>
  );
}

// ── Individual approval card ──────────────────────────────────────────────────

function ApprovalCard({
  item, loadingState, onApprove, onReject,
}: {
  item:         QueueItem;
  loadingState: "approve" | "reject" | null;
  onApprove:    () => void;
  onReject:     () => void;
}) {
  const isLoading = loadingState !== null;

  return (
    <div className="card p-4 space-y-3 hover:border-brand-border-gold transition-colors duration-200">
      {/* ── Meta row ──────────────────────────────────────── */}
      <div className="flex items-center gap-2">
        <span className={cn(
          "text-2xs font-semibold uppercase px-2 py-0.5 rounded border flex items-center gap-1",
          PLATFORM_COLOR[item.platform] ?? "text-ink-muted bg-brand-surface2 border-brand-border"
        )}>
          {PLATFORM_ICON[item.platform]}
          {item.platform}
        </span>
        <span className="text-2xs text-ink-muted flex items-center gap-1">
          <Clock className="w-2.5 h-2.5" />
          {formatDistanceToNow(new Date(item.created_at), { addSuffix: true })}
        </span>
        <span className="ml-auto text-2xs bg-status-warn/15 text-status-warn border border-status-warn/20 px-2 py-0.5 rounded-full font-semibold">
          Pending
        </span>
      </div>

      {/* ── Media + caption ──────────────────────────────── */}
      <div className="flex gap-3">
        {/* Thumbnail */}
        <div className="w-20 h-20 rounded-lg bg-brand-surface2 border border-brand-border flex items-center justify-center flex-shrink-0 overflow-hidden">
          {item.media_url ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={item.media_url} alt="Asset preview" className="w-full h-full object-cover" />
          ) : (
            <ImageIcon className="w-6 h-6 text-ink-muted" />
          )}
        </div>

        {/* Caption */}
        <div className="flex-1 min-w-0">
          <p className="text-2xs font-medium text-ink-muted uppercase tracking-wider mb-1">Caption</p>
          <p className="text-xs text-ink-secondary leading-relaxed line-clamp-4">
            {item.caption ?? "No caption available."}
          </p>
        </div>
      </div>

      {/* ── Actions ──────────────────────────────────────── */}
      <div className="flex items-center gap-2 pt-1">
        <button
          onClick={onApprove}
          disabled={isLoading}
          className={cn(
            "flex-1 flex items-center justify-center gap-1.5 py-2 rounded-lg text-xs font-semibold",
            "bg-status-ok/10 text-status-ok border border-status-ok/30",
            "hover:bg-status-ok/20 transition-all duration-150",
            "disabled:opacity-50 disabled:cursor-not-allowed"
          )}
        >
          {loadingState === "approve"
            ? <Loader2 className="w-3.5 h-3.5 animate-spin" />
            : <CheckCircle2 className="w-3.5 h-3.5" />
          }
          Approve
        </button>
        <button
          onClick={onReject}
          disabled={isLoading}
          className={cn(
            "flex-1 flex items-center justify-center gap-1.5 py-2 rounded-lg text-xs font-semibold",
            "bg-status-error/10 text-status-error border border-status-error/30",
            "hover:bg-status-error/20 transition-all duration-150",
            "disabled:opacity-50 disabled:cursor-not-allowed"
          )}
        >
          {loadingState === "reject"
            ? <Loader2 className="w-3.5 h-3.5 animate-spin" />
            : <XCircle className="w-3.5 h-3.5" />
          }
          Reject
        </button>
      </div>
    </div>
  );
}
