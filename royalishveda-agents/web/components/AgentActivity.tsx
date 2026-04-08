"use client";
import { useEffect, useRef, useState } from "react";
import { createBrowserClient } from "@/lib/supabase";
import type { AgentEvent, PerformanceSignal } from "@/app/dashboard/activity/page";

// ── Agent metadata ──────────────────────────────────────────────────────────
const AGENTS: Record<string, { label: string; emoji: string; hex: string; role: string; comingSoon?: boolean }> = {
  scout:    { label: "Scout",    emoji: "🔍", hex: "#FFBC00", role: "Research & Intel"   },
  priya:    { label: "Priya",    emoji: "🎨", hex: "#E1306C", role: "Creative Generation" },
  dispatch: { label: "Dispatch", emoji: "📤", hex: "#1877F2", role: "Social Scheduler"   },
  karma:    { label: "Karma",    emoji: "📊", hex: "#22C55E", role: "Analytics Flywheel"  },
  nadia:    { label: "Nadia",    emoji: "💬", hex: "#A78BFA", role: "Engagement Ops", comingSoon: true },
  manager:  { label: "Manager",  emoji: "✅", hex: "#F97316", role: "HITL Approval"       },
};

// ── Event label formatter ───────────────────────────────────────────────────
function formatEventType(type: string): string {
  return type.replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
}

// ── Extract key metric from payload ────────────────────────────────────────
function getPayloadSummary(agentName: string, eventType: string, payload: Record<string, unknown> | null): string {
  if (!payload) return "";
  if (agentName === "scout") {
    if (payload.briefsCreated !== undefined) return `${payload.briefsCreated} briefs created`;
    if (payload.durationMs !== undefined) return `${Math.round((payload.durationMs as number) / 1000)}s`;
  }
  if (agentName === "priya") {
    if (payload.score !== undefined) return `Score ${payload.score}`;
    if (payload.platform !== undefined) return `${payload.platform}`;
    if (payload.assetId !== undefined) return `Asset ready`;
  }
  if (agentName === "dispatch") {
    if (payload.platform !== undefined) return `→ ${payload.platform}`;
    if (payload.postId !== undefined) return `Posted`;
  }
  if (agentName === "karma") {
    const parts: string[] = [];
    if (payload.posts_analyzed) parts.push(`${payload.posts_analyzed} posts`);
    if (payload.briefs_generated) parts.push(`${payload.briefs_generated} briefs`);
    if (payload.winners_found) parts.push(`${payload.winners_found} winners`);
    return parts.join(" · ");
  }
  if (agentName === "manager") {
    if (payload.platform) return `${payload.platform}`;
  }
  return "";
}

// ── Status from last event ──────────────────────────────────────────────────
function getAgentStatus(lastEvent: AgentEvent | null): "running" | "idle" | "error" | "standby" {
  if (!lastEvent) return "standby";
  if (lastEvent.event_type === "run_started") return "running";
  if (lastEvent.event_type.includes("failed") || lastEvent.event_type.includes("error")) return "error";
  return "idle";
}

const STATUS_DOT: Record<string, string> = {
  running: "bg-yellow-400 animate-pulse",
  idle:    "bg-green-500",
  error:   "bg-red-500",
  standby: "bg-brand-muted",
};

const STATUS_LABEL: Record<string, string> = {
  running: "Running",
  idle:    "Idle",
  error:   "Error",
  standby: "Standby",
};

// ── Relative time ───────────────────────────────────────────────────────────
function relativeTime(iso: string): string {
  const diff = Date.now() - new Date(iso).getTime();
  const mins = Math.floor(diff / 60000);
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  return `${Math.floor(hrs / 24)}d ago`;
}

// ── Props ───────────────────────────────────────────────────────────────────
type LastRunInfo = { last: AgentEvent | null; lastCompleted: AgentEvent | null };

interface Props {
  events: AgentEvent[];
  signal: PerformanceSignal | null;
  perfRows: { platform: string; engagement_rate: number; recorded_at: string }[];
  lastRunByAgent: Record<string, LastRunInfo>;
}

export default function AgentActivity({ events: initial, signal, perfRows, lastRunByAgent: initialLastRun }: Props) {
  const [events, setEvents] = useState<AgentEvent[]>(initial);
  const [lastRunByAgent, setLastRunByAgent] = useState(initialLastRun);
  const supabase = useRef(createBrowserClient());
  const [, setTick] = useState(0);

  // Tick every 30s to refresh relative times
  useEffect(() => {
    const t = setInterval(() => setTick((n) => n + 1), 30000);
    return () => clearInterval(t);
  }, []);

  // Realtime subscription
  useEffect(() => {
    const client = supabase.current;
    const channel = client
      .channel("agent-activity")
      .on(
        "postgres_changes",
        { event: "INSERT", schema: "public", table: "agent_events" },
        (payload) => {
          const newEvent = payload.new as AgentEvent;
          setEvents((prev) => [newEvent, ...prev.slice(0, 149)]);
          setLastRunByAgent((prev) => {
            const name = newEvent.agent_name;
            const cur = prev[name] ?? { last: null, lastCompleted: null };
            const isCompleted =
              newEvent.event_type === "run_completed" || newEvent.event_type === "dispatch_complete";
            return {
              ...prev,
              [name]: {
                last: newEvent,
                lastCompleted: isCompleted ? newEvent : cur.lastCompleted,
              },
            };
          });
        }
      )
      .subscribe();
    return () => { client.removeChannel(channel); };
  }, []);

  // Main 5 agents to show as cards (manager shown in feed only)
  const cardAgents = ["scout", "priya", "dispatch", "karma", "nadia"];

  return (
    <div className="p-6 space-y-6">
      {/* ── Agent Cards ── */}
      <div className="grid grid-cols-5 gap-3">
        {cardAgents.map((name) => {
          const meta = AGENTS[name];
          const info = lastRunByAgent[name] ?? { last: null, lastCompleted: null };
          const status = meta.comingSoon ? "standby" : getAgentStatus(info.last);
          const completedPayload = info.lastCompleted?.payload ?? null;
          const summary = meta.comingSoon
            ? ""
            : getPayloadSummary(name, info.lastCompleted?.event_type ?? "", completedPayload);

          return (
            <div
              key={name}
              className="bg-brand-card border border-brand-border rounded-xl p-4 flex flex-col gap-3"
              style={{ borderTopColor: meta.hex, borderTopWidth: 2 }}
            >
              {/* Header */}
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <span className="text-xl">{meta.emoji}</span>
                  <span className="text-sm font-black text-brand-text">{meta.label}</span>
                </div>
                {meta.comingSoon ? (
                  <span className="text-[9px] px-1.5 py-0.5 rounded-full border border-brand-border text-brand-muted">
                    SOON
                  </span>
                ) : (
                  <div className="flex items-center gap-1">
                    <div className={`w-1.5 h-1.5 rounded-full ${STATUS_DOT[status]}`} />
                    <span className="text-[9px] text-brand-muted">{STATUS_LABEL[status]}</span>
                  </div>
                )}
              </div>

              {/* Role */}
              <div className="text-[10px] text-brand-muted">{meta.role}</div>

              {/* Metric */}
              {meta.comingSoon ? (
                <div className="text-[10px] text-brand-muted italic">Engagement optimization agent — coming soon</div>
              ) : (
                <div className="mt-auto">
                  {summary ? (
                    <div className="text-[11px] font-semibold" style={{ color: meta.hex }}>
                      {summary}
                    </div>
                  ) : (
                    <div className="text-[10px] text-brand-muted">No runs yet</div>
                  )}
                  {info.last && (
                    <div className="text-[9px] text-brand-muted mt-0.5">
                      {relativeTime(info.last.created_at)}
                    </div>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* ── Bottom grid: Feed + Karma Signals ── */}
      <div className="grid grid-cols-3 gap-4">
        {/* Event Feed (2/3 width) */}
        <div className="col-span-2 bg-brand-card border border-brand-border rounded-xl overflow-hidden">
          <div className="px-4 py-3 border-b border-brand-border flex items-center justify-between">
            <span className="text-[11px] font-black uppercase tracking-wider text-brand-gold">Live Feed</span>
            <span className="text-[10px] text-brand-muted">{events.length} events</span>
          </div>
          <div className="overflow-y-auto max-h-[480px] divide-y divide-brand-border/50">
            {events.length === 0 ? (
              <div className="py-12 text-center text-brand-muted text-xs">No agent events yet. Run Scout to start.</div>
            ) : (
              events.map((event) => {
                const meta = AGENTS[event.agent_name] ?? { label: event.agent_name, emoji: "🤖", hex: "#888" };
                const summary = getPayloadSummary(event.agent_name, event.event_type, event.payload);
                const isError = event.event_type.includes("failed") || event.event_type.includes("error");
                const isRunning = event.event_type === "run_started";
                const isComplete = event.event_type.includes("completed") || event.event_type.includes("complete");

                return (
                  <div key={event.id} className="flex items-start gap-3 px-4 py-2.5 hover:bg-brand-border/20 transition-colors">
                    {/* Status dot */}
                    <div className="shrink-0 mt-1.5">
                      <div
                        className={`w-1.5 h-1.5 rounded-full ${
                          isError ? "bg-red-500" : isRunning ? "bg-yellow-400" : isComplete ? "bg-green-500" : "bg-brand-muted"
                        }`}
                      />
                    </div>

                    {/* Agent badge */}
                    <div
                      className="shrink-0 text-[9px] font-black px-1.5 py-0.5 rounded"
                      style={{ backgroundColor: meta.hex + "22", color: meta.hex }}
                    >
                      {meta.emoji} {meta.label.toUpperCase()}
                    </div>

                    {/* Event info */}
                    <div className="flex-1 min-w-0">
                      <span className="text-[11px] text-brand-text">{formatEventType(event.event_type)}</span>
                      {summary && (
                        <span className="text-[10px] text-brand-muted ml-2">· {summary}</span>
                      )}
                    </div>

                    {/* Time */}
                    <div className="shrink-0 text-[10px] text-brand-muted whitespace-nowrap">
                      {relativeTime(event.created_at)}
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>

        {/* Right panel: Karma Signals + Platform Performance */}
        <div className="flex flex-col gap-4">
          {/* Karma Signals */}
          <div className="bg-brand-card border border-brand-border rounded-xl overflow-hidden">
            <div className="px-4 py-3 border-b border-brand-border">
              <span className="text-[11px] font-black uppercase tracking-wider text-brand-gold">
                📊 Karma Signals
              </span>
            </div>
            <div className="p-4 space-y-3">
              {!signal ? (
                <div className="text-[11px] text-brand-muted">No signals yet. Karma runs daily at 6am UTC.</div>
              ) : (
                <>
                  <div className="text-[9px] text-brand-muted uppercase tracking-wider">
                    {signal.signal_date}
                  </div>
                  {signal.winning_platform && (
                    <div className="flex items-center justify-between">
                      <span className="text-[10px] text-brand-muted">Top Platform</span>
                      <span className="text-[11px] font-bold text-green-400 capitalize">{signal.winning_platform}</span>
                    </div>
                  )}
                  {signal.briefs_generated != null && (
                    <div className="flex items-center justify-between">
                      <span className="text-[10px] text-brand-muted">Briefs Generated</span>
                      <span className="text-[11px] font-bold text-brand-gold">{signal.briefs_generated}</span>
                    </div>
                  )}
                  {signal.top_hook_patterns?.length > 0 && (
                    <div>
                      <div className="text-[9px] text-brand-muted uppercase tracking-wider mb-1.5">Top Hooks</div>
                      {signal.top_hook_patterns.slice(0, 3).map((h, i) => (
                        <div key={i} className="text-[10px] text-brand-text py-0.5 flex gap-1.5">
                          <span className="text-brand-gold">→</span>
                          <span className="truncate">{h}</span>
                        </div>
                      ))}
                    </div>
                  )}
                  {signal.top_formats?.length > 0 && (
                    <div>
                      <div className="text-[9px] text-brand-muted uppercase tracking-wider mb-1.5">Top Formats</div>
                      <div className="flex flex-wrap gap-1">
                        {signal.top_formats.slice(0, 4).map((f, i) => (
                          <span key={i} className="text-[9px] px-1.5 py-0.5 rounded bg-green-500/10 text-green-400 border border-green-500/20">
                            {f}
                          </span>
                        ))}
                      </div>
                    </div>
                  )}
                </>
              )}
            </div>
          </div>

          {/* Platform Performance */}
          <div className="bg-brand-card border border-brand-border rounded-xl overflow-hidden">
            <div className="px-4 py-3 border-b border-brand-border">
              <span className="text-[11px] font-black uppercase tracking-wider text-brand-gold">
                📈 Platform Performance
              </span>
            </div>
            <div className="p-4 space-y-2.5">
              {perfRows.length === 0 ? (
                <div className="text-[11px] text-brand-muted">No analytics yet. Connect upload-post.com accounts.</div>
              ) : (
                (() => {
                  // Average engagement per platform
                  const byPlatform: Record<string, number[]> = {};
                  perfRows.forEach((r) => {
                    if (!byPlatform[r.platform]) byPlatform[r.platform] = [];
                    byPlatform[r.platform].push(r.engagement_rate);
                  });
                  return Object.entries(byPlatform).map(([platform, rates]) => {
                    const avg = rates.reduce((a, b) => a + b, 0) / rates.length;
                    const pct = Math.min(avg * 10, 100); // scale for bar
                    return (
                      <div key={platform}>
                        <div className="flex justify-between mb-0.5">
                          <span className="text-[10px] text-brand-text capitalize">{platform}</span>
                          <span className="text-[10px] text-brand-gold">{(avg * 100).toFixed(1)}%</span>
                        </div>
                        <div className="h-1 bg-brand-border rounded-full">
                          <div
                            className="h-full rounded-full bg-brand-gold"
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                      </div>
                    );
                  });
                })()
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
