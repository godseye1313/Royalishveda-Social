import { createClient } from "@/lib/supabase/server";
import Header from "@/components/layout/header";
import KpiCard from "@/components/dashboard/kpi-card";
import { DollarSign, TrendingUp, Zap, ShoppingBag, FlaskConical } from "lucide-react";

export const revalidate = 60;

const PLATFORM_COLOR: Record<string, string> = {
  instagram: "bg-pink-400/10  text-pink-400  border-pink-400/20",
  tiktok:    "bg-sky-400/10   text-sky-400   border-sky-400/20",
  pinterest: "bg-red-400/10   text-red-400   border-red-400/20",
};

/* eslint-disable @typescript-eslint/no-explicit-any */
async function getRevenueData() {
  const supabase = await createClient();
  const since = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString();

  const [perfRes] = await Promise.allSettled([
    (supabase as any)
      .from("performance_log")
      .select("platform, engagement_rate, likes, comments, shares, views, recorded_at, post_id")
      .gte("recorded_at", since)
      .order("engagement_rate", { ascending: false })
      .limit(20),
  ]);

  const perf = perfRes.status === "fulfilled" ? (perfRes.value.data ?? []) as any[] : [];

  const avgEngagement = perf.length > 0
    ? (perf.reduce((s: number, p: any) => s + (p.engagement_rate ?? 0), 0) / perf.length).toFixed(2)
    : "—";

  const totalLikes    = perf.reduce((s: number, p: any) => s + (p.likes    ?? 0), 0);
  const totalComments = perf.reduce((s: number, p: any) => s + (p.comments ?? 0), 0);
  const totalViews    = perf.reduce((s: number, p: any) => s + (p.views    ?? 0), 0);

  const byPlatform = perf.reduce((acc: Record<string, { count: number; engagement: number }>, p: any) => {
    if (!acc[p.platform]) acc[p.platform] = { count: 0, engagement: 0 };
    acc[p.platform].count++;
    acc[p.platform].engagement += p.engagement_rate ?? 0;
    return acc;
  }, {});

  return { perf, avgEngagement, totalLikes, totalComments, totalViews, byPlatform };
}
/* eslint-enable @typescript-eslint/no-explicit-any */

export default async function RevenuePage() {
  const { perf, avgEngagement, totalLikes, totalComments, totalViews, byPlatform } = await getRevenueData();
  const hasData = perf.length > 0;

  return (
    <div className="flex flex-col flex-1 overflow-hidden">
      <Header title="Revenue Intelligence" subtitle="Engagement tracking · Post performance · 7-day window" />
      <div className="flex-1 overflow-y-auto p-6 space-y-6">

        {/* KPIs */}
        <section>
          <p className="text-xs font-semibold text-ink-muted uppercase tracking-widest mb-3">Last 7 Days · Engagement</p>
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <KpiCard label="Avg Engagement" value={hasData ? avgEngagement : "—"} unit={hasData ? "%" : ""} icon={<Zap className="w-3.5 h-3.5" />}          accent="warn" />
            <KpiCard label="Total Likes"    value={totalLikes.toLocaleString()}                               icon={<TrendingUp className="w-3.5 h-3.5" />}  accent="ok" />
            <KpiCard label="Total Views"    value={totalViews.toLocaleString()}                               icon={<DollarSign className="w-3.5 h-3.5" />}  accent="gold" />
            <KpiCard label="Comments"       value={totalComments.toLocaleString()}                            icon={<ShoppingBag className="w-3.5 h-3.5" />} accent="teal" />
          </div>
        </section>

        {/* Platform breakdown */}
        {Object.keys(byPlatform).length > 0 && (
          <section>
            <p className="text-xs font-semibold text-ink-muted uppercase tracking-widest mb-3">By Platform</p>
            <div className="grid grid-cols-3 gap-3">
              {Object.entries(byPlatform).map(([platform, data]) => (
                <div key={platform} className={`card p-4 border ${PLATFORM_COLOR[platform] ?? "text-ink-muted bg-brand-surface2 border-brand-border"}`}>
                  <p className="text-xs font-semibold capitalize mb-1">{platform}</p>
                  <p className="text-2xl font-bold">{(data.engagement / data.count).toFixed(2)}<span className="text-xs font-normal ml-1">% avg</span></p>
                  <p className="text-2xs text-ink-muted mt-1">{data.count} posts tracked</p>
                </div>
              ))}
            </div>
          </section>
        )}

        {/* Top posts */}
        {perf.length > 0 ? (
          <section>
            <p className="text-xs font-semibold text-ink-muted uppercase tracking-widest mb-3">Top Posts by Engagement</p>
            <div className="space-y-2">
              {/* eslint-disable-next-line @typescript-eslint/no-explicit-any */}
              {perf.slice(0, 10).map((p: any, i: number) => (
                <div key={p.post_id ?? i} className="card p-4 flex items-center gap-4">
                  <span className="text-lg font-bold text-ink-muted w-6 text-center">{i + 1}</span>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 mb-1">
                      <span className={`text-2xs font-semibold capitalize px-2 py-0.5 rounded border ${PLATFORM_COLOR[p.platform] ?? "text-ink-muted bg-brand-surface2 border-brand-border"}`}>
                        {p.platform}
                      </span>
                      <span className="text-2xs text-ink-muted">{new Date(p.recorded_at).toLocaleDateString()}</span>
                    </div>
                    <div className="flex gap-4 text-xs text-ink-secondary">
                      <span>{p.likes ?? 0} likes</span>
                      <span>{p.comments ?? 0} comments</span>
                      {(p.views ?? 0) > 0 && <span>{(p.views as number).toLocaleString()} views</span>}
                    </div>
                  </div>
                  <div className="text-right flex-shrink-0">
                    <p className="text-lg font-bold text-brand-gold">{(p.engagement_rate ?? 0).toFixed(2)}%</p>
                    <p className="text-2xs text-ink-muted">engagement</p>
                  </div>
                </div>
              ))}
            </div>
          </section>
        ) : (
          <div className="card p-10 text-center">
            <FlaskConical className="w-10 h-10 text-ink-muted mx-auto mb-3 opacity-40" />
            <p className="text-sm font-medium text-ink-secondary">No performance data yet</p>
            <p className="text-xs text-ink-muted mt-1">Karma agent populates this daily. First data appears after posts go live.</p>
          </div>
        )}

        {/* Shopify coming soon */}
        <div className="card p-5 border-dashed opacity-60">
          <div className="flex items-center gap-3">
            <div className="w-8 h-8 rounded-lg bg-status-ok/10 border border-status-ok/20 flex items-center justify-center">
              <ShoppingBag className="w-4 h-4 text-status-ok" />
            </div>
            <div>
              <p className="text-sm font-semibold text-ink-primary">Shopify Revenue Attribution</p>
              <p className="text-xs text-ink-muted">UTM-based order tracking · Phase D</p>
            </div>
          </div>
        </div>

      </div>
    </div>
  );
}
