import { createServerClient } from "@/lib/supabase";
import { PLATFORM_META, type PlatformId } from "@/lib/types";

export const dynamic = "force-dynamic";

const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

const WEEKLY_PLAN: Record<PlatformId, Array<{ day: number; pillar: string; format: string }>> = {
  instagram: [
    { day: 1, pillar: "EDUCATION", format: "Reel 30-45s" },
    { day: 2, pillar: "PROOF",     format: "Carousel 5-7" },
    { day: 3, pillar: "PRODUCT",   format: "Reel 15-30s" },
    { day: 4, pillar: "LIFESTYLE", format: "Static" },
    { day: 5, pillar: "RESULTS",   format: "Reel 45-60s" },
    { day: 6, pillar: "EDUCATION", format: "Story" },
    { day: 0, pillar: "PROOF",     format: "Carousel" },
  ],
  tiktok: [
    { day: 1, pillar: "HOOK",      format: "Video 15-30s" },
    { day: 2, pillar: "EDUCATION", format: "Video 30-45s" },
    { day: 3, pillar: "PRODUCT",   format: "ASMR 15-20s" },
    { day: 5, pillar: "RESULTS",   format: "Video 45-60s" },
    { day: 0, pillar: "HOOK",      format: "Video 20-30s" },
  ],
  pinterest: [
    { day: 1, pillar: "EVERGREEN", format: "Static" },
    { day: 2, pillar: "PRODUCT",   format: "Static" },
    { day: 3, pillar: "LIFESTYLE", format: "Static" },
    { day: 4, pillar: "EVERGREEN", format: "Carousel" },
    { day: 5, pillar: "PRODUCT",   format: "Static" },
    { day: 6, pillar: "LIFESTYLE", format: "Carousel" },
    { day: 0, pillar: "EVERGREEN", format: "Static" },
  ],
  facebook: [
    { day: 2, pillar: "EDUCATION", format: "Video 45-90s" },
    { day: 4, pillar: "PROOF",     format: "Carousel" },
    { day: 6, pillar: "COMMUNITY", format: "Video 30-60s" },
  ],
  youtube: [
    { day: 1, pillar: "EDUCATION", format: "Short 45-60s" },
    { day: 3, pillar: "PRODUCT",   format: "Short 30-45s" },
    { day: 5, pillar: "RESULTS",   format: "Short 45-60s" },
  ],
};

const PILLAR_COLORS: Record<string, string> = {
  EDUCATION: "#69C9D0",
  PROOF:     "#FFBC00",
  RESULTS:   "#22C55E",
  PRODUCT:   "#E1306C",
  LIFESTYLE: "#A78BFA",
  HOOK:      "#FF9500",
  COMMUNITY: "#1877F2",
  EVERGREEN: "#10B981",
};

async function fetchScheduledPosts() {
  const supabase = createServerClient();
  const weekStart = new Date();
  weekStart.setUTCHours(0, 0, 0, 0);
  weekStart.setUTCDate(weekStart.getUTCDate() - weekStart.getUTCDay()); // Sunday

  const { data } = await supabase
    .from("scheduled_posts")
    .select("id, platform, scheduled_at, status, caption")
    .gte("scheduled_at", weekStart.toISOString())
    .lte("scheduled_at", new Date(weekStart.getTime() + 7 * 86_400_000).toISOString())
    .order("scheduled_at");

  return data ?? [];
}

export default async function CalendarPage() {
  const scheduledPosts = await fetchScheduledPosts();

  // Get current week's Sunday
  const today = new Date();
  const sunday = new Date(today);
  sunday.setUTCDate(sunday.getUTCDate() - sunday.getUTCDay());

  const weekDates = Array.from({ length: 7 }, (_, i) => {
    const d = new Date(sunday);
    d.setUTCDate(d.getUTCDate() + i);
    return d;
  });

  return (
    <div className="flex flex-col h-screen overflow-hidden">
      {/* Header */}
      <div className="shrink-0 px-6 py-4 border-b border-brand-border flex items-center justify-between">
        <div>
          <h1 className="text-lg font-black uppercase tracking-wider text-brand-gold">
            Weekly Content Calendar
          </h1>
          <p className="text-xs text-brand-muted mt-0.5">
            {weekDates[0].toLocaleDateString("en-US", { month: "short", day: "numeric" })} —{" "}
            {weekDates[6].toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })}
          </p>
        </div>
        <div className="flex gap-2">
          {/* Pillar legend */}
          {Object.entries(PILLAR_COLORS).slice(0, 5).map(([pillar, color]) => (
            <span
              key={pillar}
              className="text-[9px] font-bold px-2 py-0.5 rounded-full"
              style={{ backgroundColor: color + "22", color }}
            >
              {pillar}
            </span>
          ))}
        </div>
      </div>

      {/* Calendar Grid */}
      <div className="flex-1 overflow-auto p-6">
        {/* Day headers */}
        <div className="grid grid-cols-8 gap-2 mb-2">
          <div /> {/* platform column */}
          {weekDates.map((date, i) => {
            const isToday = date.toDateString() === today.toDateString();
            return (
              <div key={i} className="text-center">
                <div className={`text-[10px] uppercase tracking-wider ${isToday ? "text-brand-gold font-black" : "text-brand-muted"}`}>
                  {DAYS[i]}
                </div>
                <div className={`text-sm font-black mt-0.5 ${isToday ? "text-brand-gold" : "text-brand-text"}`}>
                  {date.getUTCDate()}
                </div>
                {isToday && <div className="w-1 h-1 rounded-full bg-brand-gold mx-auto mt-0.5" />}
              </div>
            );
          })}
        </div>

        {/* Platform rows */}
        {(Object.keys(WEEKLY_PLAN) as PlatformId[]).map((platform) => {
          const meta = PLATFORM_META[platform];
          const plan = WEEKLY_PLAN[platform];

          return (
            <div key={platform} className="grid grid-cols-8 gap-2 mb-2">
              {/* Platform label */}
              <div
                className="flex items-center gap-2 bg-brand-card border border-brand-border rounded-xl px-3 py-3"
                style={{ borderLeftColor: meta.hex, borderLeftWidth: 3 }}
              >
                <span className="text-base">{meta.emoji}</span>
                <span className="text-[10px] font-black text-brand-text truncate">{meta.label}</span>
              </div>

              {/* Day cells */}
              {weekDates.map((date, dayIdx) => {
                const dow = date.getUTCDay();
                const planned = plan.find((p) => p.day === dow);
                const posted = scheduledPosts.filter(
                  (sp) =>
                    sp.platform === platform &&
                    new Date(sp.scheduled_at).getUTCDay() === dow
                );
                const isToday = date.toDateString() === today.toDateString();

                return (
                  <div
                    key={dayIdx}
                    className={`min-h-[72px] rounded-xl border p-2 ${
                      isToday ? "border-brand-gold/30 bg-brand-gold/5" : "border-brand-border bg-brand-card"
                    }`}
                  >
                    {/* Planned slot */}
                    {planned && (
                      <div className="mb-1">
                        <div
                          className="text-[9px] font-black px-1.5 py-0.5 rounded mb-1 inline-block"
                          style={{
                            backgroundColor: (PILLAR_COLORS[planned.pillar] ?? "#888") + "22",
                            color: PILLAR_COLORS[planned.pillar] ?? "#888",
                          }}
                        >
                          {planned.pillar}
                        </div>
                        <div className="text-[9px] text-brand-muted">{planned.format}</div>
                      </div>
                    )}

                    {/* Actual scheduled posts */}
                    {posted.map((sp) => (
                      <div
                        key={sp.id}
                        className="mt-1 text-[8px] px-1.5 py-0.5 rounded flex items-center gap-1"
                        style={{
                          backgroundColor: sp.status === "posted" ? "#22C55E22" : "#1877F222",
                          color: sp.status === "posted" ? "#22C55E" : "#60A5FA",
                        }}
                      >
                        <span className="w-1 h-1 rounded-full inline-block" style={{ backgroundColor: sp.status === "posted" ? "#22C55E" : "#60A5FA" }} />
                        {sp.status === "posted" ? "Live" : "Sched"}
                      </div>
                    ))}

                    {/* Empty slot */}
                    {!planned && posted.length === 0 && (
                      <div className="h-full flex items-center justify-center opacity-20">
                        <div className="w-3 h-3 border border-dashed border-brand-muted rounded" />
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          );
        })}
      </div>
    </div>
  );
}
