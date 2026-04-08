import { createServerClient } from "@/lib/supabase";
import AgentActivity from "@/components/AgentActivity";

export const dynamic = "force-dynamic";

export type AgentEvent = {
  id: string;
  agent_name: string;
  event_type: string;
  payload: Record<string, unknown> | null;
  created_at: string;
};

export type PerformanceSignal = {
  signal_date: string;
  top_hook_patterns: string[];
  top_formats: string[];
  winning_platform: string | null;
  briefs_generated: number | null;
};

async function fetchActivityData() {
  const supabase = createServerClient();

  const [{ data: events }, { data: signal }, { data: perfRows }] = await Promise.all([
    supabase
      .from("agent_events")
      .select("id, agent_name, event_type, payload, created_at")
      .order("created_at", { ascending: false })
      .limit(150),
    supabase
      .from("performance_signals")
      .select("signal_date, top_hook_patterns, top_formats, winning_platform, briefs_generated")
      .order("signal_date", { ascending: false })
      .limit(1)
      .maybeSingle(),
    supabase
      .from("performance_log")
      .select("platform, engagement_rate, recorded_at")
      .order("recorded_at", { ascending: false })
      .limit(25),
  ]);

  return {
    events: (events ?? []) as AgentEvent[],
    signal: signal as PerformanceSignal | null,
    perfRows: perfRows ?? [],
  };
}

export default async function ActivityPage() {
  const { events, signal, perfRows } = await fetchActivityData();

  // Derive last-run info per agent from events
  const agentNames = ["scout", "priya", "dispatch", "karma", "manager"];
  const lastRunByAgent = Object.fromEntries(
    agentNames.map((name) => {
      const agentEvents = events.filter((e) => e.agent_name === name);
      const last = agentEvents[0] ?? null;
      const lastCompleted = agentEvents.find(
        (e) => e.event_type === "run_completed" || e.event_type === "dispatch_complete"
      ) ?? null;
      return [name, { last, lastCompleted }];
    })
  );

  const totalToday = events.filter((e) => {
    const d = new Date(e.created_at);
    const now = new Date();
    return d.toDateString() === now.toDateString();
  }).length;

  return (
    <div className="flex flex-col h-screen overflow-hidden">
      {/* Header */}
      <div className="shrink-0 px-6 py-4 border-b border-brand-border flex items-center justify-between">
        <div>
          <h1 className="text-lg font-black uppercase tracking-wider text-brand-gold">
            Agent Activity
          </h1>
          <p className="text-xs text-brand-muted mt-0.5">
            {events.length} events tracked · {totalToday} today
          </p>
        </div>
        <div className="flex items-center gap-2 text-[10px] text-brand-muted">
          <span className="w-1.5 h-1.5 rounded-full bg-green-500 inline-block animate-pulse" />
          Live feed
        </div>
      </div>

      <div className="flex-1 overflow-auto">
        <AgentActivity
          events={events}
          signal={signal}
          perfRows={perfRows}
          lastRunByAgent={lastRunByAgent}
        />
      </div>
    </div>
  );
}
