import { createClient } from "@/lib/supabase/server";
import Header from "@/components/layout/header";
import { Brain, Trophy, Radar, BookOpen, TrendingUp, Zap } from "lucide-react";
import { formatDistanceToNow } from "date-fns";

export const revalidate = 60;

const PLATFORM_COLOR: Record<string, string> = {
  instagram: "text-pink-400  bg-pink-400/10  border-pink-400/20",
  tiktok:    "text-sky-400   bg-sky-400/10   border-sky-400/20",
  pinterest: "text-red-400   bg-red-400/10   border-red-400/20",
};

/* eslint-disable @typescript-eslint/no-explicit-any */
async function getIntelligenceData() {
  const supabase = await createClient();
  const since30d = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString();

  const [perfRes, eventsRes] = await Promise.allSettled([
    (supabase as any)
      .from("performance_log")
      .select("platform, engagement_rate, likes, comments, views, recorded_at, post_id")
      .gte("recorded_at", since30d)
      .order("engagement_rate", { ascending: false })
      .limit(30),
    (supabase as any)
      .from("agent_events")
      .select("agent_name, event_type, payload, created_at")
      .in("agent_name", ["karma", "scout"])
      .order("created_at", { ascending: false })
      .limit(20),
  ]);

  const perf   = perfRes.status   === "fulfilled" ? (perfRes.value.data   ?? []) as any[] : [];
  const events = eventsRes.status === "fulfilled" ? (eventsRes.value.data ?? []) as any[] : [];

  // Derive platform trends from top performers
  const platformStats = perf.reduce((acc: Record<string, { total: number; count: number; topRate: number }>, p: any) => {
    if (!acc[p.platform]) acc[p.platform] = { total: 0, count: 0, topRate: 0 };
    acc[p.platform].total += p.engagement_rate ?? 0;
    acc[p.platform].count++;
    if ((p.engagement_rate ?? 0) > acc[p.platform].topRate) acc[p.platform].topRate = p.engagement_rate;
    return acc;
  }, {});

  return { perf, events, platformStats };
}
/* eslint-enable @typescript-eslint/no-explicit-any */

export default async function IntelligencePage() {
  const { perf, events, platformStats } = await getIntelligenceData();

  return (
    <div className="flex flex-col flex-1 overflow-hidden">
      <Header title="Intelligence Hub" subtitle="Flywheel data · Karma signals · 30-day view" />
      <div className="flex-1 overflow-y-auto p-6 space-y-6">

        {/* Platform signal cards */}
        {Object.keys(platformStats).length > 0 ? (
          <section>
            <p className="text-xs font-semibold text-ink-muted uppercase tracking-widest mb-3">Platform Signals · 30d</p>
            <div className="grid grid-cols-3 gap-3">
              {Object.entries(platformStats).map(([platform, stats]) => (
                <div key={platform} className={`card p-4 border ${PLATFORM_COLOR[platform] ?? "text-ink-muted bg-brand-surface2 border-brand-border"}`}>
                  <p className="text-xs font-semibold capitalize mb-2">{platform}</p>
                  <p className="text-2xl font-bold">{(stats.total / stats.count).toFixed(2)}<span className="text-xs font-normal ml-1">% avg</span></p>
                  <div className="flex items-center gap-1 mt-1">
                    <TrendingUp className="w-3 h-3" />
                    <span className="text-2xs">Peak: {stats.topRate.toFixed(2)}%</span>
                  </div>
                  <p className="text-2xs text-ink-muted mt-0.5">{stats.count} data points</p>
                </div>
              ))}
            </div>
          </section>
        ) : null}

        {/* Top performers */}
        <section>
          <div className="flex items-center gap-2 mb-3">
            <Trophy className="w-4 h-4 text-brand-gold" />
            <p className="text-xs font-semibold text-ink-muted uppercase tracking-widest">Top Performers · 30d</p>
          </div>
          {perf.length === 0 ? (
            <div className="card p-8 text-center">
              <Trophy className="w-8 h-8 text-ink-muted mx-auto mb-2 opacity-40" />
              <p className="text-sm font-medium text-ink-secondary">No performance data yet</p>
              <p className="text-xs text-ink-muted mt-1">Karma logs data daily once posts are live.</p>
            </div>
          ) : (
            <div className="space-y-2">
              {/* eslint-disable-next-line @typescript-eslint/no-explicit-any */}
              {perf.slice(0, 8).map((p: any, i: number) => (
                <div key={p.post_id ?? i} className="card p-4 flex items-center gap-4">
                  <div className={`w-7 h-7 rounded-full flex items-center justify-center text-xs font-bold flex-shrink-0 ${i === 0 ? "bg-brand-gold text-black" : i === 1 ? "bg-brand-surface2 text-ink-primary" : "bg-brand-surface text-ink-muted"}`}>
                    {i + 1}
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2">
                      <span className={`text-2xs font-semibold capitalize px-2 py-0.5 rounded border ${PLATFORM_COLOR[p.platform] ?? "text-ink-muted bg-brand-surface2 border-brand-border"}`}>
                        {p.platform}
                      </span>
                      <span className="text-2xs text-ink-muted">
                        {formatDistanceToNow(new Date(p.recorded_at), { addSuffix: true })}
                      </span>
                    </div>
                    <div className="flex gap-3 text-2xs text-ink-muted mt-1">
                      {(p.likes ?? 0) > 0 && <span>{p.likes} likes</span>}
                      {(p.comments ?? 0) > 0 && <span>{p.comments} comments</span>}
                      {(p.views ?? 0) > 0 && <span>{(p.views as number).toLocaleString()} views</span>}
                    </div>
                  </div>
                  <div className="text-right flex-shrink-0">
                    <p className="text-base font-bold text-brand-gold">{(p.engagement_rate ?? 0).toFixed(2)}%</p>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Karma signal log */}
        {events.length > 0 && (
          <section>
            <div className="flex items-center gap-2 mb-3">
              <Zap className="w-4 h-4 text-brand-teal-light" />
              <p className="text-xs font-semibold text-ink-muted uppercase tracking-widest">Recent Agent Signals</p>
            </div>
            <div className="space-y-2">
              {/* eslint-disable-next-line @typescript-eslint/no-explicit-any */}
              {events.slice(0, 8).map((e: any, i: number) => (
                <div key={i} className="card p-3 flex items-center gap-3">
                  <div className="w-6 h-6 rounded-full bg-brand-teal-muted border border-brand-teal-muted flex items-center justify-center flex-shrink-0">
                    <Zap className="w-3 h-3 text-brand-teal-light" />
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="text-xs font-semibold text-ink-primary capitalize">{e.agent_name} · {e.event_type.replace(/_/g, " ")}</p>
                    {e.payload && typeof e.payload === "object" && (
                      <p className="text-2xs text-ink-muted truncate">
                        {Object.entries(e.payload).slice(0, 2).map(([k, v]) => `${k}: ${v}`).join(" · ")}
                      </p>
                    )}
                  </div>
                  <span className="text-2xs text-ink-muted flex-shrink-0">
                    {formatDistanceToNow(new Date(e.created_at), { addSuffix: true })}
                  </span>
                </div>
              ))}
            </div>
          </section>
        )}

        {/* Coming features */}
        <div className="space-y-2">
          {[
            { icon: Radar,    label: "Competitor Signals",  desc: "What competitor brands are posting · Phase D" },
            { icon: BookOpen, label: "Brand Knowledge Base", desc: "RAG memory for Nadia · FAQ · policies · Phase D" },
          ].map((item) => {
            const Icon = item.icon;
            return (
              <div key={item.label} className="card p-4 flex items-center gap-4 opacity-50 border-dashed">
                <div className="w-8 h-8 rounded-lg flex items-center justify-center bg-brand-teal-muted border border-brand-teal-muted">
                  <Icon className="w-4 h-4 text-brand-teal-light" />
                </div>
                <div>
                  <p className="text-sm font-semibold text-ink-primary">{item.label}</p>
                  <p className="text-xs text-ink-muted">{item.desc}</p>
                </div>
              </div>
            );
          })}
        </div>

      </div>
    </div>
  );
}
