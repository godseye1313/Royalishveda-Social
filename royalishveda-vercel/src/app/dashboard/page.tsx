"use client";

import { useEffect, useState, useCallback } from "react";
import { useSession } from "next-auth/react";
import WarRoomLayout from "@/components/WarRoomLayout";

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

type AgentInfo = {
  name: string;
  endpoint: string;
  schedule: string;
  icon: string;
  lastRun: string | null;
};

type AgentStatus = {
  briefs: { pending: number; generating: number; done: number; failed: number };
  assets: { total: number; last24h: number };
  posts: { pending_approval: number; scheduled: number; posted_today: number; failed: number };
  recentBriefs: Brief[];
  upcomingPosts: ScheduledPost[];
  pendingApproval: ScheduledPost[];
  agents: AgentInfo[];
  failedJobs: number;
  fetchedAt: string;
};

type Brief = {
  id: string;
  created_at: string;
  trend_summary: string;
  platform: "instagram" | "facebook" | "tiktok" | "pinterest";
  keywords: string[];
  status: "pending" | "generating" | "done" | "failed";
};

type ScheduledPost = {
  id: string;
  platform: string;
  scheduled_at: string;
  caption: string | null;
  status: string;
  approval_status?: string;
};

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

const PLATFORM_EMOJI: Record<string, string> = {
  instagram: "📸", facebook: "📘", tiktok: "🎵", pinterest: "📌",
};

const STATUS_COLORS: Record<string, string> = {
  pending:          "bg-amber-100 text-amber-800",
  generating:       "bg-blue-100 text-blue-800",
  done:             "bg-emerald-100 text-emerald-800",
  failed:           "bg-red-100 text-red-800",
  scheduled:        "bg-slate-100 text-slate-700",
  posted:           "bg-emerald-100 text-emerald-800",
  pending_approval: "bg-amber-100 text-amber-800",
  approved:         "bg-emerald-100 text-emerald-800",
  rejected:         "bg-red-100 text-red-800",
};

const DASHBOARD_SECRET = process.env.NEXT_PUBLIC_DASHBOARD_SECRET ?? "";

const FALLBACK_AGENTS: AgentInfo[] = [
  { name: "Research Agent",  endpoint: "/agents/research",  schedule: "Daily cron",           icon: "🔍", lastRun: null },
  { name: "Creative Agent",  endpoint: "/agents/creative",  schedule: "Chained from Research", icon: "🎨", lastRun: null },
  { name: "Manager Agent",   endpoint: "/agents/manager",   schedule: "After Fal.ai webhook",  icon: "📋", lastRun: null },
  { name: "Scheduler Agent", endpoint: "/agents/scheduler", schedule: "Every 15 min",          icon: "📅", lastRun: null },
  { name: "Analytics Agent", endpoint: "/agents/analytics", schedule: "Every 6 hours",         icon: "📊", lastRun: null },
];

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function fmtDate(iso: string) {
  return new Date(iso).toLocaleString("en-IN", {
    timeZone: "Asia/Kolkata",
    month: "short", day: "numeric", hour: "2-digit", minute: "2-digit",
  });
}

function timeAgo(iso: string | null): string {
  if (!iso) return "Never";
  const diff  = Date.now() - new Date(iso).getTime();
  const mins  = Math.floor(diff / 60_000);
  const hours = Math.floor(diff / 3_600_000);
  const days  = Math.floor(diff / 86_400_000);
  if (mins < 1)   return "Just now";
  if (mins < 60)  return `${mins}m ago`;
  if (hours < 24) return `${hours}h ago`;
  return `${days}d ago`;
}

function isRecent(iso: string | null): boolean {
  if (!iso) return false;
  return Date.now() - new Date(iso).getTime() < 6 * 3_600_000;
}

async function apiFetch(path: string, options?: RequestInit) {
  return fetch(path, {
    ...options,
    headers: { "x-dashboard-secret": DASHBOARD_SECRET, "Content-Type": "application/json", ...(options?.headers ?? {}) },
  });
}

// ---------------------------------------------------------------------------
// Sub-components
// ---------------------------------------------------------------------------

function StatCard({ label, value, sub, accent, badge }: {
  label: string; value: number | string; sub?: string; accent?: string; badge?: boolean;
}) {
  return (
    <div className={`rounded-2xl border bg-gray-900 p-5 shadow-sm relative ${badge ? "border-amber-400 ring-1 ring-amber-400/30" : "border-gray-800"}`}>
      {badge && (
        <span className="absolute top-3 right-3 flex h-2.5 w-2.5">
          <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-amber-400 opacity-75" />
          <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-amber-500" />
        </span>
      )}
      <p className="text-xs font-medium uppercase tracking-widest text-gray-500">{label}</p>
      <p className={`mt-1 text-3xl font-bold ${accent ?? "text-gray-100"}`}>{value}</p>
      {sub && <p className="mt-0.5 text-xs text-gray-400">{sub}</p>}
    </div>
  );
}

function AgentCard({ agent }: { agent: AgentInfo }) {
  const active = isRecent(agent.lastRun);
  return (
    <div className={`rounded-xl border bg-gray-900 p-4 shadow-sm ${active ? "border-emerald-400 bg-emerald-400/5" : "border-gray-800"}`}>
      <div className="flex items-center gap-2 mb-3">
        <div className={`w-9 h-9 rounded-full flex items-center justify-center text-lg ${active ? "bg-emerald-400/20" : "bg-gray-800"}`}>
          {agent.icon}
        </div>
        <div className="flex-1 min-w-0">
          <p className="text-xs font-bold text-gray-100 truncate">{agent.name}</p>
          <div className="flex items-center gap-1 mt-0.5">
            <span className={`w-1.5 h-1.5 rounded-full inline-block ${active ? "bg-emerald-500 animate-pulse" : "bg-gray-600"}`} />
            <span className={`text-xs font-medium ${active ? "text-emerald-400" : "text-gray-400"}`}>
              {active ? "Active" : "Idle"}
            </span>
          </div>
        </div>
      </div>
      <p className="text-xs text-gray-400 mb-1">⏱ {agent.schedule}</p>
      <p className="text-xs text-gray-500">
        Last: <span className={active ? "text-emerald-400 font-semibold" : "text-gray-400"}>{timeAgo(agent.lastRun)}</span>
      </p>
    </div>
  );
}

function ApprovalCard({ post }: { post: ScheduledPost }) {
  const emoji   = PLATFORM_EMOJI[post.platform] ?? "🌐";
  const caption = post.caption ?? "(no caption)";
  const preview = caption.length > 150 ? caption.slice(0, 147) + "…" : caption;
  return (
    <div className="rounded-xl border border-amber-400 bg-amber-400/5 p-4 shadow-sm">
      <div className="flex items-start justify-between gap-2 mb-2">
        <div className="flex items-center gap-2">
          <span className="text-base">{emoji}</span>
          <span className="text-sm font-semibold text-amber-300">
            {post.platform.charAt(0).toUpperCase() + post.platform.slice(1)}
          </span>
        </div>
        <span className="shrink-0 rounded-full px-2 py-0.5 text-xs font-medium bg-amber-400/20 text-amber-300">⏳ Awaiting</span>
      </div>
      <p className="text-xs text-gray-300 leading-relaxed line-clamp-3">{preview}</p>
      <p className="mt-2 text-xs text-gray-400">📅 {fmtDate(post.scheduled_at)}</p>
      <p className="mt-1 text-xs text-gray-400 italic">👉 Check Slack to Approve or Reject</p>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Main Dashboard
// ---------------------------------------------------------------------------

export default function Dashboard() {
  useSession();
  const [status, setStatus]         = useState<AgentStatus | null>(null);
  const [loading, setLoading]       = useState(true);
  const [triggering, setTriggering] = useState<string | null>(null);
  const [toast, setToast]           = useState<{ msg: string; ok: boolean } | null>(null);

  const showToast = (msg: string, ok: boolean) => {
    setToast({ msg, ok });
    setTimeout(() => setToast(null), 3500);
  };

  const fetchStatus = useCallback(async () => {
    try {
      const res = await apiFetch("/api/agents/status");
      if (res.ok) setStatus(await res.json());
    } catch { /* silent */ } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchStatus();
    const interval = setInterval(fetchStatus, 30_000);
    return () => clearInterval(interval);
  }, [fetchStatus]);

  async function triggerAgent(agent: "research" | "scheduler") {
    setTriggering(agent);
    try {
      const res  = await apiFetch(`/api/trigger-${agent}`, { method: "POST" });
      const data = await res.json();
      if (res.ok) {
        showToast(`✅ ${agent} agent queued (${data.messageId?.slice(0, 8)}…)`, true);
        setTimeout(fetchStatus, 2000);
      } else {
        showToast(`❌ Failed: ${data.error}`, false);
      }
    } catch {
      showToast("❌ Network error", false);
    } finally {
      setTriggering(null);
    }
  }

  const pendingCount = status?.posts.pending_approval ?? 0;
  const agents       = status?.agents ?? FALLBACK_AGENTS;
  const activeCount  = agents.filter(a => isRecent(a.lastRun)).length;

  return (
    <WarRoomLayout>
      <div className="min-h-screen bg-gray-950 text-gray-100">
        {toast && (
          <div className={`fixed top-4 right-4 z-50 rounded-xl px-4 py-3 text-sm font-medium shadow-lg ${toast.ok ? "bg-emerald-600 text-white" : "bg-red-600 text-white"}`}>
            {toast.msg}
          </div>
        )}

        <main className="mx-auto max-w-7xl px-6 py-8 space-y-8">
        {/* Status bar */}
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <div className="flex h-2 w-2 rounded-full bg-emerald-500 shadow-[0_0_6px_#10b981]" />
            <span className="text-xs text-gray-400">
              {status ? `Updated ${fmtDate(status.fetchedAt)}` : "Connecting…"}
            </span>
          </div>
          <button onClick={fetchStatus} className="rounded-lg border border-gray-700 bg-gray-900 px-3 py-1.5 text-xs font-medium text-gray-300 hover:bg-gray-800 active:scale-95">
            Refresh
          </button>
        </div>

        {loading ? (
          <div className="flex items-center justify-center py-20 text-gray-400">Loading system status…</div>
        ) : (
          <>
            {/* Approval banner */}
            {pendingCount > 0 && (
              <div className="rounded-2xl border border-amber-400 bg-amber-400/10 px-6 py-4 flex items-center gap-4">
                <span className="text-2xl">⏳</span>
                <div>
                  <p className="font-semibold text-amber-300">{pendingCount} post{pendingCount > 1 ? "s" : ""} awaiting your approval</p>
                  <p className="text-sm text-amber-200/80 mt-0.5">Check Slack — approve or reject before the scheduled time</p>
                </div>
              </div>
            )}

            {/* System Overview */}
            <section>
              <h2 className="mb-4 text-xs font-semibold uppercase tracking-widest text-gray-500">System Overview</h2>
              <div className="grid grid-cols-2 gap-4 md:grid-cols-3 lg:grid-cols-5">
                <StatCard label="Awaiting Approval" value={pendingCount} sub="needs your OK in Slack"
                  accent={pendingCount > 0 ? "text-amber-600" : "text-stone-900"} badge={pendingCount > 0} />
                <StatCard label="Briefs Generating" value={status?.briefs.generating ?? 0}
                  sub={`${status?.briefs.pending ?? 0} pending`} accent="text-blue-600" />
                <StatCard label="Assets (24h)" value={status?.assets.last24h ?? 0} sub={`${status?.assets.total ?? 0} total`} />
                <StatCard label="Posts Today" value={status?.posts.posted_today ?? 0}
                  sub={`${status?.posts.scheduled ?? 0} scheduled`} accent="text-emerald-600" />
                <StatCard
                  label="Failed"
                  value={(status?.briefs.failed ?? 0) + (status?.posts.failed ?? 0) + (status?.failedJobs ?? 0)}
                  sub="briefs + posts + jobs"
                  accent={(status?.briefs.failed ?? 0) + (status?.posts.failed ?? 0) + (status?.failedJobs ?? 0) > 0 ? "text-red-600" : "text-stone-900"}
                />
              </div>
            </section>

            {/* Agent Workforce */}
            <section>
              <div className="flex items-center justify-between mb-4">
                <h2 className="text-xs font-semibold uppercase tracking-widest text-gray-500">Agent Workforce</h2>
                <span className="text-xs bg-gray-800 text-gray-400 rounded-full px-2.5 py-1 font-medium">
                  {activeCount} / {agents.length} active
                </span>
              </div>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-5">
                {agents.map((agent) => <AgentCard key={agent.name} agent={agent} />)}
              </div>
            </section>

            {/* Manual Controls */}
            <section>
              <h2 className="mb-4 text-xs font-semibold uppercase tracking-widest text-gray-500">Manual Controls</h2>
              <div className="flex flex-wrap gap-3">
                <button onClick={() => triggerAgent("research")} disabled={triggering === "research"}
                  className="rounded-xl bg-amber-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-amber-500 disabled:opacity-50 active:scale-95 transition-transform">
                  {triggering === "research" ? "Queuing…" : "🔍 Run Research Agent"}
                </button>
                <button onClick={() => triggerAgent("scheduler")} disabled={triggering === "scheduler"}
                  className="rounded-xl border border-gray-700 bg-gray-900 px-5 py-2.5 text-sm font-semibold text-gray-300 hover:bg-gray-800 disabled:opacity-50 active:scale-95 transition-transform">
                  {triggering === "scheduler" ? "Queuing…" : "📅 Run Scheduler"}
                </button>
                <div className="flex items-center gap-2 rounded-xl border border-gray-700 bg-gray-900 px-4 py-2.5">
                  <span className="text-sm text-gray-400">Platforms:</span>
                  <span className="text-sm font-semibold text-gray-300">📸 Instagram · 📘 Facebook</span>
                </div>
              </div>
            </section>

            {/* Pending Approval Queue */}
            {(status?.pendingApproval ?? []).length > 0 && (
              <section>
                <h2 className="mb-3 text-xs font-semibold uppercase tracking-widest text-gray-500">
                  Pending Approval ({status?.pendingApproval.length})
                </h2>
                <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-3">
                  {status?.pendingApproval.map((post) => <ApprovalCard key={post.id} post={post} />)}
                </div>
              </section>
            )}

            {/* Recent Briefs + Upcoming Posts */}
            <div className="grid gap-6 md:grid-cols-2">
              <section>
                <h2 className="mb-3 text-xs font-semibold uppercase tracking-widest text-gray-500">Recent Briefs</h2>
                <div className="space-y-2">
                  {(status?.recentBriefs ?? []).length === 0 ? (
                    <p className="text-sm text-gray-400 italic">No briefs yet</p>
                  ) : status?.recentBriefs.map((brief) => (
                    <div key={brief.id} className="rounded-xl border border-gray-800 bg-gray-900 p-4 shadow-sm">
                      <div className="flex items-start justify-between gap-2">
                        <p className="text-sm font-medium leading-snug line-clamp-2 text-gray-200">
                          {PLATFORM_EMOJI[brief.platform] ?? "🌐"} {brief.trend_summary}
                        </p>
                        <span className={`shrink-0 rounded-full px-2 py-0.5 text-xs font-medium ${STATUS_COLORS[brief.status] ?? ""}`}>{brief.status}</span>
                      </div>
                      {brief.keywords?.length > 0 && (
                        <div className="mt-2 flex flex-wrap gap-1">
                          {brief.keywords.slice(0, 4).map((kw) => (
                            <span key={kw} className="rounded-full bg-gray-800 px-2 py-0.5 text-xs text-gray-400">{kw}</span>
                          ))}
                        </div>
                      )}
                      <p className="mt-2 text-xs text-gray-400">{fmtDate(brief.created_at)}</p>
                    </div>
                  ))}
                </div>
              </section>

              <section>
                <h2 className="mb-3 text-xs font-semibold uppercase tracking-widest text-gray-500">Upcoming Posts</h2>
                <div className="space-y-2">
                  {(status?.upcomingPosts ?? []).length === 0 ? (
                    <p className="text-sm text-gray-400 italic">No posts scheduled</p>
                  ) : status?.upcomingPosts.map((post) => (
                    <div key={post.id} className="rounded-xl border border-gray-800 bg-gray-900 p-4 shadow-sm">
                      <div className="flex items-center justify-between">
                        <span className="text-sm font-semibold text-gray-200">
                          {PLATFORM_EMOJI[post.platform] ?? "🌐"} {post.platform.charAt(0).toUpperCase() + post.platform.slice(1)}
                        </span>
                        <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${STATUS_COLORS[post.status] ?? ""}`}>{post.status}</span>
                      </div>
                      {post.caption && <p className="mt-1 text-xs text-gray-400 line-clamp-2">{post.caption}</p>}
                      <p className="mt-2 text-xs font-medium text-gray-400">🕐 {fmtDate(post.scheduled_at)}</p>
                    </div>
                  ))}
                </div>
              </section>
            </div>
          </>
        )}
      </main>
      </div>
    </WarRoomLayout>
  );
}
