import { createClient } from "@/lib/supabase/server";
import Header from "@/components/layout/header";
import AgentCard from "@/components/dashboard/agent-card";
import KpiCard from "@/components/dashboard/kpi-card";
import type { AgentStatus } from "@/types/database";
import {
  FileText, CheckCircle2, Clock, Zap,
  BarChart2, ClipboardCheck,
} from "lucide-react";
import Link from "next/link";
import { formatDistanceToNow } from "date-fns";

// ── Agent definitions ────────────────────────────────────────────────────────

const AGENTS = [
  { name: "Scout",    key: "scout",    role: "Research Agent",   trigger: "cron: every 6h" },
  { name: "Priya",    key: "priya",    role: "Creative Agent",   trigger: "on: content_briefs insert" },
  { name: "Dispatch", key: "dispatch", role: "Scheduler Agent",  trigger: "on: approval → approved" },
  { name: "Nadia",    key: "nadia",    role: "Engagement Agent", trigger: "on: comment / DM webhook" },
  { name: "Karma",    key: "karma",    role: "Analytics Agent",  trigger: "cron: daily 6am" },
] as const;

// ── Fetch helpers ────────────────────────────────────────────────────────────

/* eslint-disable @typescript-eslint/no-explicit-any */
async function getDashboardData() {
  const supabase = await createClient();
  const since = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString();

  const [briefsRes, assetsRes, approvalRes, eventsRes, perfRes] = await Promise.allSettled([
    (supabase as any).from("content_briefs").select("id, status, created_at").gte("created_at", since),
    (supabase as any).from("assets").select("id, platform, approval_status, created_at").gte("created_at", since),
    (supabase as any).from("approval_queue").select("id, platform, caption, media_url, status, created_at").eq("status", "pending").order("created_at", { ascending: false }).limit(5),
    (supabase as any).from("agent_events").select("agent_name, event_type, created_at").order("created_at", { ascending: false }).limit(50),
    (supabase as any).from("performance_log").select("engagement_rate, platform, likes, recorded_at").gte("recorded_at", since),
  ]);

  const briefs  = briefsRes.status   === "fulfilled" ? (briefsRes.value.data   ?? []) : [];
  const assets  = assetsRes.status   === "fulfilled" ? (assetsRes.value.data   ?? []) : [];
  const pending = approvalRes.status === "fulfilled" ? (approvalRes.value.data ?? []) : [];
  const events  = eventsRes.status   === "fulfilled" ? (eventsRes.value.data   ?? []) : [];
  const perf    = perfRes.status     === "fulfilled" ? (perfRes.value.data     ?? []) : [];

  // Derive agent statuses from recent events
  const agentStatuses: Record<string, { status: AgentStatus; lastRun: string; jobsToday: number }> = {};
  const today = new Date().toDateString();

  for (const agent of AGENTS) {
    const agentEvents = (events as any[]).filter((e: any) => e.agent_name === agent.key);
    const latest      = agentEvents[0];
    const todayJobs   = agentEvents.filter((e: any) => new Date(e.created_at).toDateString() === today).length;

    let status: AgentStatus = "idle";
    if (latest) {
      const minsAgo = (Date.now() - new Date(latest.created_at).getTime()) / 60000;
      if (latest.event_type.includes("error")) status = "error";
      else if (minsAgo < 2)                    status = "running";
      else                                      status = "ok";
    }

    agentStatuses[agent.key] = {
      status,
      lastRun: latest ? formatDistanceToNow(new Date(latest.created_at), { addSuffix: true }) : "Never",
      jobsToday: todayJobs,
    };
  }

  const avgEngagement = (perf as any[]).length > 0
    ? ((perf as any[]).reduce((s: number, p: any) => s + (p.engagement_rate ?? 0), 0) / (perf as any[]).length).toFixed(2)
    : "0.00";

  return {
    briefsCount:   (briefs as any[]).length,
    assetsCount:   (assets as any[]).length,
    pendingCount:  (pending as any[]).length,
    approvedCount: (assets as any[]).filter((a: any) => a.approval_status === "approved").length,
    avgEngagement,
    pending: pending as any[],
    agentStatuses,
  };
}
/* eslint-enable @typescript-eslint/no-explicit-any */

// ── Page ─────────────────────────────────────────────────────────────────────

export const revalidate = 30;

export default async function CommandPage() {
  const data = await getDashboardData();

  return (
    <div className="flex flex-col flex-1 overflow-hidden">
      <Header title="Command Center" subtitle="Godseye v4.0 · System overview" />

      <div className="flex-1 overflow-y-auto p-6 space-y-6">

        {/* ── KPI Row ──────────────────────────────────────── */}
        <section>
          <p className="text-xs font-semibold text-ink-muted uppercase tracking-widest mb-3">
            Last 7 Days
          </p>
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <KpiCard label="Briefs Created"   value={data.briefsCount}   icon={<FileText className="w-3.5 h-3.5" />} accent="gold" />
            <KpiCard label="Assets Generated" value={data.assetsCount}   icon={<BarChart2 className="w-3.5 h-3.5" />} accent="teal" />
            <KpiCard label="Approved Posts"   value={data.approvedCount} icon={<CheckCircle2 className="w-3.5 h-3.5" />} accent="ok" />
            <KpiCard label="Avg Engagement"   value={data.avgEngagement} unit="%" icon={<Zap className="w-3.5 h-3.5" />} accent="warn" />
          </div>
        </section>

        {/* ── Agent Status Grid ─────────────────────────── */}
        <section>
          <div className="flex items-center justify-between mb-3">
            <p className="text-xs font-semibold text-ink-muted uppercase tracking-widest">Agent Workforce</p>
            <Link href="/command/agents" className="text-xs text-brand-gold hover:text-brand-gold-light transition-colors">
              View all →
            </Link>
          </div>
          <div className="grid grid-cols-2 lg:grid-cols-3 xl:grid-cols-5 gap-3">
            {AGENTS.map((agent) => {
              const s = data.agentStatuses[agent.key] ?? { status: "idle" as AgentStatus, lastRun: "Never", jobsToday: 0 };
              return (
                <AgentCard key={agent.key} name={agent.name} role={agent.role} trigger={agent.trigger}
                  status={s.status} lastRun={s.lastRun} jobsToday={s.jobsToday} />
              );
            })}
          </div>
        </section>

        {/* ── Approval Queue Preview ────────────────────── */}
        <section>
          <div className="flex items-center justify-between mb-3">
            <div className="flex items-center gap-2">
              <p className="text-xs font-semibold text-ink-muted uppercase tracking-widest">Approval Queue</p>
              {data.pendingCount > 0 && (
                <span className="bg-status-warn/20 text-status-warn text-2xs font-bold px-2 py-0.5 rounded-full">
                  {data.pendingCount} pending
                </span>
              )}
            </div>
            <Link href="/command/approval" className="text-xs text-brand-gold hover:text-brand-gold-light transition-colors">
              Review all →
            </Link>
          </div>

          {data.pending.length === 0 ? (
            <div className="card p-8 text-center">
              <CheckCircle2 className="w-8 h-8 text-status-ok mx-auto mb-2 opacity-60" />
              <p className="text-sm font-medium text-ink-secondary">All caught up!</p>
              <p className="text-xs text-ink-muted mt-1">No posts pending review.</p>
            </div>
          ) : (
            <div className="space-y-2">
              {data.pending.slice(0, 3).map((item) => (
                <div key={item.id} className="card p-4 flex items-start gap-4 hover:border-brand-border-gold transition-colors duration-200">
                  <div className="w-12 h-12 rounded-lg bg-brand-surface2 border border-brand-border flex items-center justify-center flex-shrink-0 overflow-hidden">
                    {item.media_url
                      // eslint-disable-next-line @next/next/no-img-element
                      ? <img src={item.media_url} alt="" className="w-full h-full object-cover" />
                      : <ClipboardCheck className="w-5 h-5 text-ink-muted" />
                    }
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 mb-1">
                      <span className="text-2xs font-semibold uppercase tracking-wider text-brand-gold">{item.platform}</span>
                      <span className="text-2xs text-ink-muted flex items-center gap-1">
                        <Clock className="w-2.5 h-2.5" />
                        {formatDistanceToNow(new Date(item.created_at), { addSuffix: true })}
                      </span>
                    </div>
                    <p className="text-xs text-ink-secondary line-clamp-2">{item.caption ?? "No caption"}</p>
                  </div>
                  <Link href="/command/approval"
                    className="flex-shrink-0 text-xs text-brand-gold hover:text-brand-gold-light border border-brand-border-gold rounded-lg px-3 py-1.5 hover:bg-brand-gold-muted transition-all duration-150">
                    Review
                  </Link>
                </div>
              ))}
            </div>
          )}
        </section>

      </div>
    </div>
  );
}
