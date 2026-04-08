"use client";
import { PLATFORM_META, type PlatformId } from "@/lib/types";

interface PlatformStats {
  platform: PlatformId;
  postsThisWeek: number;
  postsLive: number;
  postsScheduled: number;
  postsInReview: number;
  lastPostAt: string | null;
}

export default function StatsBar({ stats }: { stats: PlatformStats[] }) {
  return (
    <div className="flex gap-3 overflow-x-auto pb-1">
      {stats.map((s) => {
        const meta = PLATFORM_META[s.platform];
        return (
          <div
            key={s.platform}
            className="shrink-0 flex items-center gap-3 bg-brand-card border border-brand-border rounded-lg px-4 py-2.5 min-w-[180px]"
          >
            {/* Platform badge */}
            <div
              className="w-8 h-8 rounded-lg flex items-center justify-center text-base shrink-0"
              style={{ backgroundColor: meta.hex + "22", border: `1px solid ${meta.hex}44` }}
            >
              {meta.emoji}
            </div>

            <div className="flex-1 min-w-0">
              <div className="text-xs font-bold text-brand-text truncate">{meta.label}</div>
              <div className="flex gap-2 mt-1">
                <Chip color="#22C55E" label={`${s.postsLive} live`} />
                <Chip color="#1877F2" label={`${s.postsScheduled} sched`} />
                {s.postsInReview > 0 && (
                  <Chip color="#FF9500" label={`${s.postsInReview} review`} pulse />
                )}
              </div>
            </div>

            {/* Posts this week */}
            <div className="text-right shrink-0">
              <div className="text-lg font-black text-brand-gold leading-none">{s.postsThisWeek}</div>
              <div className="text-[9px] text-brand-muted uppercase tracking-wider">this wk</div>
            </div>
          </div>
        );
      })}
    </div>
  );
}

function Chip({ color, label, pulse }: { color: string; label: string; pulse?: boolean }) {
  return (
    <span
      className={`inline-flex items-center gap-1 text-[9px] font-medium px-1.5 py-0.5 rounded-full ${pulse ? "animate-gold-pulse" : ""}`}
      style={{ backgroundColor: color + "22", color }}
    >
      <span
        className="w-1 h-1 rounded-full inline-block"
        style={{ backgroundColor: color }}
      />
      {label}
    </span>
  );
}
