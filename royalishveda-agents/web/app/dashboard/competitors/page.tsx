import { createServerClient } from "@/lib/supabase";
import { PLATFORM_META } from "@/lib/types";
import CompetitorWindow from "@/components/CompetitorWindow";
import type { Competitor, CompetitorIntel } from "@/lib/types";

export const dynamic = "force-dynamic";

async function fetchData() {
  const supabase = createServerClient();

  const [{ data: competitors }, { data: intel }] = await Promise.all([
    supabase.from("competitors").select("*").order("created_at", { ascending: false }),
    supabase
      .from("competitor_intel")
      .select("id, competitor_id, platform, scraped_at, engagement_signals, ai_insights")
      .order("scraped_at", { ascending: false })
      .limit(50),
  ]);

  return {
    competitors: (competitors ?? []) as Competitor[],
    intel: (intel ?? []) as CompetitorIntel[],
  };
}

export default async function CompetitorsPage() {
  const { competitors, intel } = await fetchData();

  return (
    <div className="flex flex-col h-screen overflow-hidden">
      {/* Header */}
      <div className="shrink-0 px-6 py-4 border-b border-brand-border flex items-center justify-between">
        <div>
          <h1 className="text-lg font-black uppercase tracking-wider text-brand-gold">
            Competitor Intelligence
          </h1>
          <p className="text-xs text-brand-muted mt-0.5">
            {competitors.length} tracked · {intel.length} intel records
          </p>
        </div>
        <div className="flex items-center gap-2 text-[10px] text-brand-muted">
          <span>Research agent scrapes all active competitors every 6h</span>
        </div>
      </div>

      <div className="flex-1 overflow-auto">
        <CompetitorWindow competitors={competitors} intel={intel} />
      </div>
    </div>
  );
}
