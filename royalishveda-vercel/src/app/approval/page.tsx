"use client";

/**
 * RoyalishVeda v4.0 — Approval Queue Page (Phase A3)
 *
 * Human-in-the-Loop gate: shows all posts waiting for approval before
 * Dispatch publishes them. Approve / Reject directly from the dashboard
 * (also available via Slack buttons — see /api/webhooks/approve/route.ts).
 *
 * Access: owner, admin, approver roles only.
 */

import { useEffect, useState, useCallback } from "react";
import { useSession } from "next-auth/react";
import { useRouter } from "next/navigation";
import WarRoomLayout from "@/components/WarRoomLayout";

// ─────────────────────────────────────────────────────────────────────────────
// Types
// ─────────────────────────────────────────────────────────────────────────────

type ApprovalStatus = "pending" | "approved" | "rejected" | "auto_approved";

type ApprovalItem = {
  id: string;
  asset_id: string;
  platform: "instagram" | "tiktok" | "pinterest";
  caption: string;
  media_url: string;
  thumbnail_url: string | null;
  scheduled_at: string | null;
  status: ApprovalStatus;
  reviewer_email: string | null;
  reviewed_at: string | null;
  rejection_reason: string | null;
  reflection_scores: {
    hook_score: number;
    brand_voice_score: number;
    cta_clarity_score: number;
    uniqueness_score: number;
    suggestions: string;
  } | null;
  created_at: string;
};

type FilterTab = "pending" | "approved" | "rejected" | "all";

// ─────────────────────────────────────────────────────────────────────────────
// Constants
// ─────────────────────────────────────────────────────────────────────────────

const PLATFORM_EMOJI: Record<string, string> = {
  instagram: "📸",
  tiktok: "🎵",
  pinterest: "📌",
};

const PLATFORM_COLOR: Record<string, string> = {
  instagram: "bg-pink-100 text-pink-700",
  tiktok: "bg-black text-white",
  pinterest: "bg-red-100 text-red-700",
};

const STATUS_COLOR: Record<ApprovalStatus, string> = {
  pending: "bg-amber-100 text-amber-700 border border-amber-200",
  approved: "bg-emerald-100 text-emerald-700 border border-emerald-200",
  rejected: "bg-red-100 text-red-700 border border-red-200",
  auto_approved: "bg-blue-100 text-blue-700 border border-blue-200",
};

const SCORE_COLOR = (score: number) => {
  if (score >= 8) return "text-emerald-600";
  if (score >= 7) return "text-amber-600";
  return "text-red-600";
};

// ─────────────────────────────────────────────────────────────────────────────
// Score Bar Component
// ─────────────────────────────────────────────────────────────────────────────

function ScoreBar({ label, score }: { label: string; score: number }) {
  const pct = (score / 10) * 100;
  const color = score >= 8 ? "bg-emerald-500" : score >= 7 ? "bg-amber-500" : "bg-red-500";
  return (
    <div className="flex items-center gap-2">
      <span className="text-xs text-stone-500 w-24 shrink-0">{label}</span>
      <div className="flex-1 h-1.5 bg-stone-100 rounded-full">
        <div className={`h-1.5 rounded-full ${color}`} style={{ width: `${pct}%` }} />
      </div>
      <span className={`text-xs font-bold w-5 text-right ${SCORE_COLOR(score)}`}>{score}</span>
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// Main Page
// ─────────────────────────────────────────────────────────────────────────────

export default function ApprovalQueuePage() {
  const { data: session, status: authStatus } = useSession();
  const router = useRouter();

  const [items, setItems] = useState<ApprovalItem[]>([]);
  const [filter, setFilter] = useState<FilterTab>("pending");
  const [loading, setLoading] = useState(true);
  const [actionLoading, setActionLoading] = useState<string | null>(null);
  const [rejectionModal, setRejectionModal] = useState<{
    id: string;
    caption: string;
  } | null>(null);
  const [rejectionReason, setRejectionReason] = useState("");
  const [expandedCaption, setExpandedCaption] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Role guard
  const role = (session?.user as { role?: string })?.role ?? "viewer";
  const canApprove = ["owner", "admin", "approver"].includes(role);

  useEffect(() => {
    if (authStatus === "unauthenticated") {
      router.replace("/login");
      return;
    }
    if (authStatus === "authenticated" && !canApprove) {
      router.replace("/dashboard");
    }
  }, [authStatus, canApprove, router]);

  // ── Fetch queue ─────────────────────────────────────────────────────────────
  const fetchQueue = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(`/api/approval?status=${filter}`);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const json = await res.json();
      setItems(json.items ?? []);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to load approval queue");
    } finally {
      setLoading(false);
    }
  }, [filter]);

  useEffect(() => {
    if (authStatus === "authenticated" && canApprove) {
      fetchQueue();
    }
  }, [authStatus, canApprove, fetchQueue]);

  // ── Approve ──────────────────────────────────────────────────────────────────
  const handleApprove = async (id: string) => {
    setActionLoading(id);
    try {
      const res = await fetch("/api/approval", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id, action: "approve" }),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      await fetchQueue();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Approval failed");
    } finally {
      setActionLoading(null);
    }
  };

  // ── Reject ───────────────────────────────────────────────────────────────────
  const handleRejectSubmit = async () => {
    if (!rejectionModal) return;
    setActionLoading(rejectionModal.id);
    try {
      const res = await fetch("/api/approval", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: rejectionModal.id,
          action: "reject",
          rejection_reason: rejectionReason || "Rejected by reviewer",
        }),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      setRejectionModal(null);
      setRejectionReason("");
      await fetchQueue();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Rejection failed");
    } finally {
      setActionLoading(null);
    }
  };

  // ── Render guards ────────────────────────────────────────────────────────────
  if (authStatus === "loading") {
    return (
      <WarRoomLayout>
        <div className="flex items-center justify-center min-h-screen">
          <div className="text-gray-500 text-sm">Loading…</div>
        </div>
      </WarRoomLayout>
    );
  }

  const pendingCount = items.filter((i) => i.status === "pending").length;

  const tabs: { key: FilterTab; label: string }[] = [
    { key: "pending",  label: `Pending${filter !== "pending" ? "" : ` (${pendingCount})`}` },
    { key: "approved", label: "Approved" },
    { key: "rejected", label: "Rejected" },
    { key: "all",      label: "All" },
  ];

  return (
    <WarRoomLayout>
      <main className="mx-auto max-w-7xl px-6 py-8">
        {/* Header */}
        <div className="mb-6 flex items-center justify-between flex-wrap gap-3">
          <div>
            <h1 className="text-2xl font-bold text-stone-900">Approval Queue</h1>
            <p className="text-sm text-stone-500 mt-0.5">
              Review and approve AI-generated posts before they go live
            </p>
          </div>
          <button
            onClick={fetchQueue}
            disabled={loading}
            className="text-sm px-4 py-2 rounded-lg bg-stone-900 text-white hover:bg-stone-700 transition-colors disabled:opacity-50"
          >
            {loading ? "Refreshing…" : "↻ Refresh"}
          </button>
        </div>

        {/* Error banner */}
        {error && (
          <div className="mb-4 px-4 py-3 bg-red-50 border border-red-200 rounded-lg text-sm text-red-700">
            ⚠ {error}
          </div>
        )}

        {/* Filter tabs */}
        <div className="flex gap-1 mb-6 border-b border-stone-200">
          {tabs.map((tab) => (
            <button
              key={tab.key}
              onClick={() => setFilter(tab.key)}
              className={`px-4 py-2 text-sm font-medium transition-colors border-b-2 -mb-px ${
                filter === tab.key
                  ? "border-stone-900 text-stone-900"
                  : "border-transparent text-stone-500 hover:text-stone-700"
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {/* Content */}
        {loading ? (
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
            {[1, 2, 3].map((n) => (
              <div key={n} className="bg-white rounded-xl border border-stone-200 p-4 animate-pulse">
                <div className="h-40 bg-stone-100 rounded-lg mb-3" />
                <div className="h-3 bg-stone-100 rounded w-2/3 mb-2" />
                <div className="h-3 bg-stone-100 rounded w-full mb-1" />
                <div className="h-3 bg-stone-100 rounded w-4/5" />
              </div>
            ))}
          </div>
        ) : items.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-20 text-center">
            <span className="text-5xl mb-4">✅</span>
            <p className="text-stone-600 font-medium">
              {filter === "pending" ? "No posts waiting for approval" : `No ${filter} posts`}
            </p>
            <p className="text-stone-400 text-sm mt-1">
              {filter === "pending" && "All caught up — new posts will appear here when agents generate content."}
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
            {items.map((item) => (
              <div
                key={item.id}
                className="bg-white rounded-xl border border-stone-200 shadow-sm flex flex-col overflow-hidden"
              >
                {/* Media preview */}
                <div className="relative aspect-video bg-stone-100 overflow-hidden">
                  {item.thumbnail_url || item.media_url ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={item.thumbnail_url ?? item.media_url}
                      alt="Content preview"
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <div className="w-full h-full flex items-center justify-center text-stone-300 text-4xl">
                      🖼
                    </div>
                  )}
                  {/* Status badge */}
                  <span
                    className={`absolute top-2 right-2 text-xs font-semibold px-2 py-0.5 rounded-full ${STATUS_COLOR[item.status]}`}
                  >
                    {item.status.replace("_", " ")}
                  </span>
                  {/* Platform badge */}
                  <span
                    className={`absolute top-2 left-2 text-xs font-bold px-2 py-0.5 rounded-full ${PLATFORM_COLOR[item.platform]}`}
                  >
                    {PLATFORM_EMOJI[item.platform]} {item.platform}
                  </span>
                </div>

                {/* Body */}
                <div className="p-4 flex flex-col gap-3 flex-1">
                  {/* Caption */}
                  <div>
                    <p
                      className={`text-xs text-stone-700 leading-relaxed ${
                        expandedCaption === item.id ? "" : "line-clamp-3"
                      }`}
                    >
                      {item.caption}
                    </p>
                    {item.caption.length > 150 && (
                      <button
                        onClick={() =>
                          setExpandedCaption(
                            expandedCaption === item.id ? null : item.id
                          )
                        }
                        className="text-xs text-stone-400 hover:text-stone-600 mt-1"
                      >
                        {expandedCaption === item.id ? "Show less ↑" : "Show more ↓"}
                      </button>
                    )}
                  </div>

                  {/* Reflection scores */}
                  {item.reflection_scores && (
                    <div className="bg-stone-50 rounded-lg p-3 space-y-1.5">
                      <p className="text-xs font-semibold text-stone-500 uppercase tracking-wide mb-2">
                        AI Quality Scores
                      </p>
                      <ScoreBar label="Hook" score={item.reflection_scores.hook_score} />
                      <ScoreBar label="Brand Voice" score={item.reflection_scores.brand_voice_score} />
                      <ScoreBar label="CTA Clarity" score={item.reflection_scores.cta_clarity_score} />
                      <ScoreBar label="Uniqueness" score={item.reflection_scores.uniqueness_score} />
                      {item.reflection_scores.suggestions && (
                        <p className="text-xs text-stone-400 italic pt-1">
                          💬 {item.reflection_scores.suggestions}
                        </p>
                      )}
                    </div>
                  )}

                  {/* Scheduled time */}
                  {item.scheduled_at && (
                    <p className="text-xs text-stone-400">
                      🕐 Scheduled:{" "}
                      {new Date(item.scheduled_at).toLocaleString("en-US", {
                        month: "short",
                        day: "numeric",
                        hour: "numeric",
                        minute: "2-digit",
                      })}
                    </p>
                  )}

                  {/* Reviewer info (for non-pending) */}
                  {item.status !== "pending" && item.reviewer_email && (
                    <p className="text-xs text-stone-400">
                      {item.status === "approved" ? "✅" : "❌"} {item.reviewer_email}
                      {item.reviewed_at &&
                        ` · ${new Date(item.reviewed_at).toLocaleDateString()}`}
                    </p>
                  )}
                  {item.rejection_reason && (
                    <p className="text-xs text-red-500 bg-red-50 px-2 py-1 rounded">
                      Reason: {item.rejection_reason}
                    </p>
                  )}

                  {/* Actions */}
                  {item.status === "pending" && canApprove && (
                    <div className="flex gap-2 mt-auto pt-2">
                      <button
                        onClick={() => handleApprove(item.id)}
                        disabled={actionLoading === item.id}
                        className="flex-1 py-2 rounded-lg bg-emerald-600 text-white text-sm font-semibold hover:bg-emerald-700 transition-colors disabled:opacity-50"
                      >
                        {actionLoading === item.id ? "…" : "✅ Approve"}
                      </button>
                      <button
                        onClick={() =>
                          setRejectionModal({ id: item.id, caption: item.caption })
                        }
                        disabled={actionLoading === item.id}
                        className="flex-1 py-2 rounded-lg bg-red-50 text-red-700 text-sm font-semibold border border-red-200 hover:bg-red-100 transition-colors disabled:opacity-50"
                      >
                        ❌ Reject
                      </button>
                    </div>
                  )}

                  {/* View full asset link */}
                  <a
                    href={item.media_url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-xs text-stone-400 hover:text-stone-700 text-center"
                  >
                    View full asset ↗
                  </a>
                </div>
              </div>
            ))}
          </div>
        )}
      </main>

      {/* Rejection modal */}
      {rejectionModal && (
        <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-md p-6">
            <h2 className="text-lg font-bold text-stone-900 mb-1">Reject Post</h2>
            <p className="text-sm text-stone-500 mb-4 line-clamp-2">
              {rejectionModal.caption}
            </p>
            <label className="text-xs font-medium text-stone-700 block mb-1">
              Reason (optional — helps Priya regenerate better)
            </label>
            <textarea
              value={rejectionReason}
              onChange={(e) => setRejectionReason(e.target.value)}
              placeholder="e.g. Caption is too generic, needs stronger hook"
              className="w-full text-sm border border-stone-200 rounded-lg p-3 resize-none h-24 focus:outline-none focus:ring-2 focus:ring-stone-400"
            />
            <div className="flex gap-3 mt-4">
              <button
                onClick={() => {
                  setRejectionModal(null);
                  setRejectionReason("");
                }}
                className="flex-1 py-2.5 rounded-lg border border-stone-200 text-sm text-stone-600 hover:bg-stone-50"
              >
                Cancel
              </button>
              <button
                onClick={handleRejectSubmit}
                disabled={!!actionLoading}
                className="flex-1 py-2.5 rounded-lg bg-red-600 text-white text-sm font-semibold hover:bg-red-700 disabled:opacity-50"
              >
                {actionLoading ? "Rejecting…" : "Confirm Reject"}
              </button>
            </div>
          </div>
        </div>
      )}
    </WarRoomLayout>
  );
}
