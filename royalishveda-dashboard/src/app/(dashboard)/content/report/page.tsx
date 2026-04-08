import { createClient } from "@/lib/supabase/server";
import Header from "@/components/layout/header";
import KpiCard from "@/components/dashboard/kpi-card";
import { BarChart2, Calendar, CheckCircle2, Clock, FileText, Send } from "lucide-react";
import { formatDistanceToNow, format } from "date-fns";
import Link from "next/link";

export const revalidate = 60;

const PLATFORM_COLOR: Record<string, string> = {
  instagram: "text-pink-400  bg-pink-400/10  border-pink-400/20",
  tiktok:    "text-sky-400   bg-sky-400/10   border-sky-400/20",
  pinterest: "text-red-400   bg-red-400/10   border-red-400/20",
};

const STATUS_COLOR: Record<string, string> = {
  scheduled: "text-status-warn bg-status-warn/10 border-status-warn/20",
  posted:    "text-status-ok  bg-status-ok/10  border-status-ok/20",
  failed:    "text-status-error bg-status-error/10 border-status-error/20",
};

/* eslint-disable @typescript-eslint/no-explicit-any */
async function getWeeklyData() {
  const supabase = await createClient();
  const since = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString();

  const [postsRes, briefsRes, assetsRes] = await Promise.allSettled([
    (supabase as any)
      .from("scheduled_posts")
      .select("id, platform, caption, hashtags, status, scheduled_at, ayrshare_post_id, created_at")
      .gte("created_at", since)
      .order("scheduled_at", { ascending: false })
      .limit(30),
    (supabase as any)
      .from("content_briefs")
      .select("id, status, created_at")
      .gte("created_at", since),
    (supabase as any)
      .from("assets")
      .select("id, platform, approval_status, created_at")
      .gte("created_at", since),
  ]);

  const posts  = postsRes.status  === "fulfilled" ? (postsRes.value.data  ?? []) as any[] : [];
  const briefs = briefsRes.status === "fulfilled" ? (briefsRes.value.data ?? []) as any[] : [];
  const assets = assetsRes.status === "fulfilled" ? (assetsRes.value.data ?? []) as any[] : [];

  const byPlatform = posts.reduce((acc: Record<string, number>, p: any) => {
    acc[p.platform] = (acc[p.platform] ?? 0) + 1;
    return acc;
  }, {});

  return { posts, briefs, assets, byPlatform };
}
/* eslint-enable @typescript-eslint/no-explicit-any */

export default async function WeeklyReportPage() {
  const { posts, briefs, assets, byPlatform } = await getWeeklyData();

  const approvedAssets = assets.filter((a) => a.approval_status === "approved" || a.approval_status === "dispatched").length;

  return (
    <div className="flex flex-col flex-1 overflow-hidden">
      <Header title="Weekly Report" subtitle={`7-day pipeline summary · ${format(new Date(), "MMM d, yyyy")}`} />
      <div className="flex-1 overflow-y-auto p-6 space-y-6">

        {/* KPI row */}
        <section>
          <p className="text-xs font-semibold text-ink-muted uppercase tracking-widest mb-3">Last 7 Days</p>
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <KpiCard label="Briefs Created"   value={briefs.length}        icon={<FileText className="w-3.5 h-3.5" />}      accent="gold" />
            <KpiCard label="Assets Generated" value={assets.length}        icon={<BarChart2 className="w-3.5 h-3.5" />}     accent="teal" />
            <KpiCard label="Posts Approved"   value={approvedAssets}       icon={<CheckCircle2 className="w-3.5 h-3.5" />}  accent="ok" />
            <KpiCard label="Posts Scheduled"  value={posts.length}         icon={<Calendar className="w-3.5 h-3.5" />}      accent="warn" />
          </div>
        </section>

        {/* Platform breakdown */}
        {Object.keys(byPlatform).length > 0 && (
          <section>
            <p className="text-xs font-semibold text-ink-muted uppercase tracking-widest mb-3">Posts by Platform</p>
            <div className="flex gap-3 flex-wrap">
              {Object.entries(byPlatform).map(([platform, count]) => (
                <div key={platform} className={`flex items-center gap-2 px-4 py-2 rounded-xl border text-sm font-semibold ${PLATFORM_COLOR[platform] ?? "text-ink-muted bg-brand-surface2 border-brand-border"}`}>
                  <span className="capitalize">{platform}</span>
                  <span className="text-lg font-bold">{count as number}</span>
                </div>
              ))}
            </div>
          </section>
        )}

        {/* Scheduled posts timeline */}
        <section>
          <p className="text-xs font-semibold text-ink-muted uppercase tracking-widest mb-3">Post Timeline</p>
          {posts.length === 0 ? (
            <div className="card p-8 text-center">
              <Send className="w-8 h-8 text-ink-muted mx-auto mb-2 opacity-40" />
              <p className="text-sm font-medium text-ink-secondary">No posts dispatched this week</p>
              <p className="text-xs text-ink-muted mt-1">Posts will appear here after Dispatch processes approved assets.</p>
            </div>
          ) : (
            <div className="space-y-2">
              {/* eslint-disable-next-line @typescript-eslint/no-explicit-any */}
              {posts.map((post: any) => (
                <div key={post.id} className="card p-4">
                  <div className="flex items-start gap-4">
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2 mb-1.5">
                        <span className={`text-2xs font-semibold uppercase tracking-wider px-2 py-0.5 rounded border ${PLATFORM_COLOR[post.platform] ?? "text-ink-muted bg-brand-surface2 border-brand-border"}`}>
                          {post.platform}
                        </span>
                        <span className={`text-2xs font-semibold px-2 py-0.5 rounded border ${STATUS_COLOR[post.status] ?? "text-ink-muted bg-brand-surface2 border-brand-border"}`}>
                          {post.status}
                        </span>
                        <span className="text-2xs text-ink-muted flex items-center gap-1">
                          <Clock className="w-2.5 h-2.5" />
                          {post.scheduled_at
                            ? format(new Date(post.scheduled_at), "MMM d · h:mm a")
                            : formatDistanceToNow(new Date(post.created_at), { addSuffix: true })}
                        </span>
                      </div>
                      <p className="text-xs text-ink-secondary line-clamp-2">{post.caption ?? "No caption"}</p>
                      {post.hashtags?.length > 0 && (
                        <p className="text-2xs text-brand-gold mt-1">
                          {(post.hashtags as string[]).slice(0, 5).map(h => `#${h}`).join(" ")}
                        </p>
                      )}
                    </div>
                    {post.ayrshare_post_id && (
                      <code className="text-2xs text-ink-muted font-mono flex-shrink-0 hidden sm:block">
                        {post.ayrshare_post_id.slice(0, 12)}…
                      </code>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        <div className="text-center pt-2">
          <Link href="/content" className="text-xs text-ink-muted hover:text-brand-gold transition-colors">
            ← Back to Content Pipeline
          </Link>
        </div>
      </div>
    </div>
  );
}
