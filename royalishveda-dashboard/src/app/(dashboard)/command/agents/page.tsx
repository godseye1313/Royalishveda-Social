import { createClient } from "@/lib/supabase/server";
import Header from "@/components/layout/header";
import AgentCard from "@/components/dashboard/agent-card";
import { formatDistanceToNow } from "date-fns";
import type { AgentStatus, AgentName } from "@/types/database";

const AGENTS: { name: string; key: AgentName; role: string; trigger: string; description: string }[] = [
  { name: "Scout",    key: "scout",    role: "Research Agent",   trigger: "cron: every 6h",                description: "Scrapes Reddit & TikTok via Apify, identifies trending hooks, generates content briefs biased by Karma signals." },
  { name: "Priya",    key: "priya",    role: "Creative Agent",   trigger: "on: content_briefs INSERT",     description: "Generates captions via Gemini 1.5 Pro, scores via reflection pattern, runs guardrails, submits async Fal.ai media jobs." },
  { name: "Dispatch", key: "dispatch", role: "Scheduler Agent",  trigger: "on: approval_queue → approved", description: "Picks approved assets, formats per-platform, posts via Ayrshare at optimal times. Handles A/B variant tracking." },
  { name: "Nadia",    key: "nadia",    role: "Engagement Agent", trigger: "on: comment/DM webhook",        description: "RAG-powered responses using pgvector over brand_knowledge. Sentiment gating escalates negative comments to human." },
  { name: "Karma",    key: "karma",    role: "Analytics Agent",  trigger: "cron: daily 6am UTC",           description: "Pulls Ayrshare analytics, writes performance_log, distills performance_signals for Scout's flywheel loop." },
];

export const revalidate = 60;

export default async function AgentsPage() {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const supabase = await createClient() as any;
  const { data: events } = await supabase
    .from("agent_events")
    .select("agent_name, event_type, payload, created_at")
    .order("created_at", { ascending: false })
    .limit(100);

  const evts  = (events ?? []) as { agent_name: string; event_type: string; payload: unknown; created_at: string }[];
  const today = new Date().toDateString();

  const agentData = AGENTS.map((agent) => {
    const agentEvents  = evts.filter((e) => e.agent_name === agent.key);
    const latest       = agentEvents[0];
    const todayJobs    = agentEvents.filter((e) => new Date(e.created_at).toDateString() === today).length;
    const recentEvents = agentEvents.slice(0, 8);

    let status: AgentStatus = "idle";
    if (latest) {
      const minsAgo = (Date.now() - new Date(latest.created_at).getTime()) / 60000;
      if (latest.event_type.includes("error")) status = "error";
      else if (minsAgo < 2)                    status = "running";
      else                                      status = "ok";
    }

    return {
      ...agent,
      status,
      lastRun: latest ? formatDistanceToNow(new Date(latest.created_at), { addSuffix: true }) : "Never",
      jobsToday: todayJobs,
      recentEvents,
    };
  });

  return (
    <div className="flex flex-col flex-1 overflow-hidden">
      <Header title="Agent Workforce" subtitle="5 agents · Godseye v4.0" />

      <div className="flex-1 overflow-y-auto p-6 space-y-4">
        {agentData.map((agent) => (
          <div key={agent.key} className="card p-5 space-y-4">
            <AgentCard
              name={agent.name}
              role={agent.role}
              status={agent.status}
              lastRun={agent.lastRun}
              jobsToday={agent.jobsToday}
              trigger={agent.trigger}
            />
            <p className="text-xs text-ink-secondary leading-relaxed">{agent.description}</p>

            {agent.recentEvents.length > 0 && (
              <div>
                <p className="text-2xs font-semibold text-ink-muted uppercase tracking-wider mb-2">Recent Events</p>
                <div className="space-y-1 font-mono">
                  {agent.recentEvents.map((ev, i) => (
                    <div key={i} className="flex items-center gap-2 text-2xs">
                      <span className="text-ink-muted flex-shrink-0 w-24 truncate">
                        {formatDistanceToNow(new Date(ev.created_at), { addSuffix: true })}
                      </span>
                      <span className={[
                        "px-1.5 py-0.5 rounded",
                        ev.event_type.includes("error")
                          ? "bg-status-error/10 text-status-error"
                          : "bg-brand-surface2 text-ink-secondary",
                      ].join(" ")}>
                        {ev.event_type}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}
