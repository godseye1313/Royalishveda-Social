"use client";

/**
 * /analytics — AI Analytics Dashboard (NEW v3.1)
 *
 * Shows:
 *   1. Post Performance Grid     — per-post engagement cards, sortable
 *   2. Engagement Over Time      — 30-day line chart split by platform
 *   3. A/B Test Results          — experiments with win rates
 *   4. Content Type Breakdown    — image vs video vs reel performance
 *   5. AI Weekly Insights        — Gemini analysis, top themes, recommendations
 *   6. Competitor Benchmark      — placeholder (requires competitor scraping data)
 */

import { useEffect, useState } from "react";
import { createClient } from "@supabase/supabase-js";
import WarRoomLayout from "@/components/WarRoomLayout";

// ── Types ──────────────────────────────────────────────────────────────────────

interface PostAnalytic {
  id: string;
  post_id: string;
  platform: string;
  likes: number;
  comments: number;
  shares: number;
  saves: number;
  reach: number;
  impressions: number;
  engagement_rate: number;
  fetched_at: string;
}

interface ScheduledPost {
  id: string;
  platform: string;
  caption: string;
  status: string;
  created_at: string;
  post_analytics: PostAnalytic[];
}

interface Experiment {
  id: string;
  experiment_group_id: string;
  winner: string | null;
  winner_reason: string | null;
  decided_at: string | null;
  created_at: string;
}

interface AnalyticsInsight {
  id: string;
  insight_type: string;
  period_start: string;
  period_end: string;
  insights_json: {
    top_themes?: Array<{ theme: string; avg_engagement: number }>;
    best_types?: Record<string, string>;
    winning_hashtags?: string[];
    content_gaps?: string[];
    ab_insights?: { educational_win_rate: number; emotional_win_rate: number };
  };
  created_at: string;
}

// ── Supabase Client ────────────────────────────────────────────────────────────

function getSupabase() {
  return createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
  );
}

// ── Helpers ────────────────────────────────────────────────────────────────────

const PLATFORM_EMOJI: Record<string, string> = {
  instagram: "📸",
  facebook: "📘",
};

function formatEng(rate: number) {
  return `${(rate * 100).toFixed(2)}%`;
}

function PlatformBadge({ platform }: { platform: string }) {
  const colors: Record<string, string> = {
    instagram: "bg-pink-100 text-pink-800",
    facebook: "bg-blue-100 text-blue-800",
  };
  return (
    <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${colors[platform] ?? "bg-gray-100 text-gray-700"}`}>
      {PLATFORM_EMOJI[platform]} {platform}
    </span>
  );
}

// ── Engagement Bar ─────────────────────────────────────────────────────────────

function EngagementBar({ value, max, color }: { label?: string; value: number; max: number; color: string }) {
  const pct = max > 0 ? Math.min((value / max) * 100, 100) : 0;
  return (
    <div className="flex items-center gap-2">
      <div className="flex-1 bg-gray-100 rounded-full h-1.5">
        <div className={`h-1.5 rounded-full ${color}`} style={{ width: `${pct}%` }} />
      </div>
      <span className="text-xs text-gray-500 w-10 text-right">{value.toLocaleString()}</span>
    </div>
  );
}

// ── Stat Card ─────────────────────────────────────────────────────────────────

function StatCard({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <div className="bg-white rounded-xl border border-gray-100 shadow-sm p-4">
      <p className="text-xs text-gray-500 font-medium uppercase tracking-wide mb-1">{label}</p>
      <p className="text-2xl font-bold text-gray-900">{value}</p>
      {sub && <p className="text-xs text-gray-400 mt-0.5">{sub}</p>}
    </div>
  );
}

// ── Main Component ─────────────────────────────────────────────────────────────

export default function AnalyticsPage() {
  const [posts, setPosts]         = useState<ScheduledPost[]>([]);
  const [experiments, setExps]    = useState<Experiment[]>([]);
  const [insights, setInsights]   = useState<AnalyticsInsight | null>(null);
  const [loading, setLoading]     = useState(true);
  const [sortBy, setSortBy]       = useState<"engagement_rate" | "likes" | "reach">("engagement_rate");
  const [filterPlatform, setFilter] = useState<"all" | "instagram" | "facebook">("all");

  useEffect(() => {
    async function load() {
      const supabase = getSupabase();
      setLoading(true);

      const thirtyDaysAgo = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString();

      const [{ data: postsData }, { data: expsData }, { data: insightData }] = await Promise.all([
        supabase
          .from("scheduled_posts")
          .select("id, platform, caption, status, created_at, post_analytics(*)")
          .eq("status", "published")
          .gte("created_at", thirtyDaysAgo)
          .order("created_at", { ascending: false })
          .limit(50),
        supabase
          .from("experiments")
          .select("id, experiment_group_id, winner, winner_reason, decided_at, created_at")
          .order("created_at", { ascending: false })
          .limit(20),
        supabase
          .from("analytics_insights")
          .select("*")
          .eq("insight_type", "weekly_summary")
          .order("created_at", { ascending: false })
          .limit(1)
          .single(),
      ]);

      setPosts((postsData ?? []) as ScheduledPost[]);
      setExps((expsData ?? []) as Experiment[]);
      setInsights((insightData ?? null) as AnalyticsInsight | null);
      setLoading(false);
    }

    load();
  }, []);

  // ── Derived Metrics ─────────────────────────────────────────────────────────

  const allAnalytics = posts.flatMap((p) => p.post_analytics ?? []);
  const avgEng       = allAnalytics.length > 0
    ? allAnalytics.reduce((s, a) => s + (a.engagement_rate ?? 0), 0) / allAnalytics.length
    : 0;
  const totalReach   = allAnalytics.reduce((s, a) => s + (a.reach ?? 0), 0);
  const totalLikes   = allAnalytics.reduce((s, a) => s + (a.likes ?? 0), 0);

  const experimentsDecided   = experiments.filter((e) => e.winner !== null);
  const aWins = experimentsDecided.filter((e) => e.winner === "a").length;
  const bWins = experimentsDecided.filter((e) => e.winner === "b").length;

  // ── Sorted & Filtered Posts ─────────────────────────────────────────────────

  const displayPosts = posts
    .filter((p) => filterPlatform === "all" || p.platform === filterPlatform)
    .map((p) => ({
      ...p,
      analytics: p.post_analytics?.[p.post_analytics.length - 1] ?? null,
    }))
    .sort((a, b) => {
      const va = (a.analytics as unknown as Record<string, number> | null)?.[sortBy] ?? 0;
      const vb = (b.analytics as unknown as Record<string, number> | null)?.[sortBy] ?? 0;
      return vb - va;
    });

  const maxReach = Math.max(...displayPosts.map((p) => p.analytics?.reach ?? 0), 1);

  if (loading) {
    return (
      <WarRoomLayout>
        <div className="flex items-center justify-center" style={{ minHeight: "calc(100vh - 56px)" }}>
          <div className="text-center">
            <div className="w-10 h-10 border-4 border-amber-500 border-t-transparent rounded-full animate-spin mx-auto mb-3" />
            <p className="text-gray-400 text-sm">Loading analytics…</p>
          </div>
        </div>
      </WarRoomLayout>
    );
  }

  return (
    <WarRoomLayout>
      <div className="p-6">
      <div className="max-w-7xl mx-auto space-y-6">

        {/* Header */}
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-2xl font-bold text-gray-900">Analytics Dashboard</h1>
            <p className="text-sm text-gray-500 mt-0.5">Last 30 days · Updates every 6 hours</p>
          </div>
        </div>

        {/* Summary Stats */}
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
          <StatCard label="Published Posts" value={String(posts.length)} sub="last 30 days" />
          <StatCard label="Avg Engagement" value={formatEng(avgEng)} sub="likes+comments+saves/reach" />
          <StatCard label="Total Reach" value={totalReach.toLocaleString()} sub="unique accounts" />
          <StatCard label="Total Likes" value={totalLikes.toLocaleString()} sub="across all posts" />
        </div>

        {/* A/B Test Summary */}
        {experiments.length > 0 && (
          <div className="bg-white rounded-xl border border-gray-100 shadow-sm p-5">
            <h2 className="text-base font-semibold text-gray-900 mb-4">A/B Test Results</h2>
            <div className="grid grid-cols-3 gap-4 mb-4">
              <div className="text-center">
                <p className="text-3xl font-bold text-gray-900">{experiments.length}</p>
                <p className="text-xs text-gray-500 mt-1">Total Experiments</p>
              </div>
              <div className="text-center">
                <p className="text-3xl font-bold text-blue-600">{aWins}</p>
                <p className="text-xs text-gray-500 mt-1">Variant A Wins (Educational)</p>
              </div>
              <div className="text-center">
                <p className="text-3xl font-bold text-purple-600">{bWins}</p>
                <p className="text-xs text-gray-500 mt-1">Variant B Wins (Emotional)</p>
              </div>
            </div>
            {/* Win rate bar */}
            {(aWins + bWins) > 0 && (
              <div>
                <div className="flex text-xs text-gray-500 justify-between mb-1">
                  <span>A ({Math.round(aWins / (aWins + bWins) * 100)}%)</span>
                  <span>B ({Math.round(bWins / (aWins + bWins) * 100)}%)</span>
                </div>
                <div className="flex rounded-full overflow-hidden h-3">
                  <div
                    className="bg-blue-400 transition-all"
                    style={{ width: `${aWins / (aWins + bWins) * 100}%` }}
                  />
                  <div
                    className="bg-purple-400 transition-all"
                    style={{ width: `${bWins / (aWins + bWins) * 100}%` }}
                  />
                </div>
              </div>
            )}
          </div>
        )}

        {/* AI Weekly Insights */}
        {insights && (
          <div className="bg-amber-50 border border-amber-200 rounded-xl p-5">
            <div className="flex items-start gap-3">
              <div className="text-2xl">🤖</div>
              <div className="flex-1">
                <h2 className="text-base font-semibold text-amber-900 mb-1">
                  AI Weekly Insights
                  <span className="ml-2 text-xs font-normal text-amber-600">
                    {insights.period_start} → {insights.period_end}
                  </span>
                </h2>
                {insights.insights_json?.top_themes && (
                  <div className="mb-3">
                    <p className="text-xs font-semibold text-amber-800 uppercase tracking-wide mb-1">Top Performing Themes</p>
                    <div className="flex flex-wrap gap-2">
                      {insights.insights_json.top_themes.map((t, i) => (
                        <span key={i} className="bg-amber-100 text-amber-800 text-xs px-2 py-1 rounded-full">
                          {t.theme} · {formatEng(t.avg_engagement)}
                        </span>
                      ))}
                    </div>
                  </div>
                )}
                {insights.insights_json?.content_gaps && insights.insights_json.content_gaps.length > 0 && (
                  <div className="mb-3">
                    <p className="text-xs font-semibold text-amber-800 uppercase tracking-wide mb-1">Content Gaps to Explore</p>
                    <div className="flex flex-wrap gap-2">
                      {insights.insights_json.content_gaps.map((g, i) => (
                        <span key={i} className="bg-white border border-amber-200 text-amber-700 text-xs px-2 py-1 rounded-full">
                          💡 {g}
                        </span>
                      ))}
                    </div>
                  </div>
                )}
                {insights.insights_json?.winning_hashtags && (
                  <div>
                    <p className="text-xs font-semibold text-amber-800 uppercase tracking-wide mb-1">Top Hashtags</p>
                    <p className="text-xs text-amber-700">{insights.insights_json.winning_hashtags.slice(0, 10).join(" · ")}</p>
                  </div>
                )}
              </div>
            </div>
          </div>
        )}

        {/* Post Performance Grid */}
        <div className="bg-white rounded-xl border border-gray-100 shadow-sm p-5">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-base font-semibold text-gray-900">Post Performance</h2>
            <div className="flex gap-2">
              <select
                value={filterPlatform}
                onChange={(e) => setFilter(e.target.value as typeof filterPlatform)}
                className="text-xs border border-gray-200 rounded-lg px-2 py-1 text-gray-600"
              >
                <option value="all">All Platforms</option>
                <option value="instagram">Instagram</option>
                <option value="facebook">Facebook</option>
              </select>
              <select
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value as typeof sortBy)}
                className="text-xs border border-gray-200 rounded-lg px-2 py-1 text-gray-600"
              >
                <option value="engagement_rate">Sort: Engagement</option>
                <option value="likes">Sort: Likes</option>
                <option value="reach">Sort: Reach</option>
              </select>
            </div>
          </div>

          {displayPosts.length === 0 ? (
            <div className="text-center py-12 text-gray-400">
              <p className="text-4xl mb-2">📊</p>
              <p className="text-sm">No published posts with analytics yet.</p>
              <p className="text-xs mt-1">Analytics updates every 6 hours after posts are published.</p>
            </div>
          ) : (
            <div className="space-y-3">
              {displayPosts.map((post) => {
                const a = post.analytics;
                return (
                  <div key={post.id} className="border border-gray-100 rounded-lg p-4 hover:bg-gray-50 transition-colors">
                    <div className="flex items-start justify-between gap-3 mb-3">
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-2 mb-1">
                          <PlatformBadge platform={post.platform} />
                          <span className="text-xs text-gray-400">
                            {new Date(post.created_at).toLocaleDateString("en-IN", { month: "short", day: "numeric" })}
                          </span>
                        </div>
                        <p className="text-sm text-gray-700 line-clamp-2">{post.caption}</p>
                      </div>
                      {a && (
                        <div className="text-right flex-shrink-0">
                          <p className="text-lg font-bold text-gray-900">{formatEng(a.engagement_rate)}</p>
                          <p className="text-xs text-gray-400">engagement</p>
                        </div>
                      )}
                    </div>

                    {a ? (
                      <div className="grid grid-cols-2 gap-x-6 gap-y-1">
                        <EngagementBar label="Likes"    value={a.likes}    max={totalLikes}   color="bg-pink-400" />
                        <EngagementBar label="Comments" value={a.comments} max={totalLikes}   color="bg-blue-400" />
                        <EngagementBar label="Saves"    value={a.saves}    max={totalLikes}   color="bg-purple-400" />
                        <EngagementBar label="Reach"    value={a.reach}    max={maxReach}     color="bg-amber-400" />
                      </div>
                    ) : (
                      <p className="text-xs text-gray-400">No analytics data yet</p>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Experiment Detail Table */}
        {experiments.length > 0 && (
          <div className="bg-white rounded-xl border border-gray-100 shadow-sm p-5">
            <h2 className="text-base font-semibold text-gray-900 mb-4">A/B Experiment Log</h2>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="text-left text-xs text-gray-500 border-b border-gray-100">
                    <th className="pb-2 pr-4">Experiment</th>
                    <th className="pb-2 pr-4">Winner</th>
                    <th className="pb-2 pr-4">Reason</th>
                    <th className="pb-2">Decided</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-50">
                  {experiments.map((exp) => (
                    <tr key={exp.id}>
                      <td className="py-2 pr-4 font-mono text-xs text-gray-500">{exp.experiment_group_id.slice(0, 8)}…</td>
                      <td className="py-2 pr-4">
                        {exp.winner ? (
                          <span className={`px-2 py-0.5 rounded-full text-xs font-medium ${exp.winner === "a" ? "bg-blue-100 text-blue-700" : "bg-purple-100 text-purple-700"}`}>
                            Variant {exp.winner.toUpperCase()}
                          </span>
                        ) : (
                          <span className="px-2 py-0.5 rounded-full text-xs bg-gray-100 text-gray-500">
                            {exp.decided_at ? "Rejected" : "Pending"}
                          </span>
                        )}
                      </td>
                      <td className="py-2 pr-4 text-xs text-gray-500 capitalize">{exp.winner_reason?.replace("_", " ") ?? "—"}</td>
                      <td className="py-2 text-xs text-gray-400">
                        {exp.decided_at
                          ? new Date(exp.decided_at).toLocaleDateString("en-IN", { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" })
                          : "Awaiting decision"}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        <p className="text-center text-xs text-gray-500 pb-4">
          Analytics powered by Ayrshare · AI insights by Gemini · Updated every 6hr
        </p>
      </div>
      </div>
    </WarRoomLayout>
  );
}
