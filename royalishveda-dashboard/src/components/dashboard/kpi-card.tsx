import { cn } from "@/lib/utils/cn";
import { TrendingUp, TrendingDown, Minus } from "lucide-react";

interface KpiCardProps {
  label: string;
  value: string | number;
  unit?: string;
  change?: number;      // percentage delta vs previous period
  changeLabel?: string; // e.g. "vs last 7 days"
  icon?: React.ReactNode;
  accent?: "gold" | "teal" | "ok" | "warn" | "error";
}

const ACCENT_MAP = {
  gold:  "text-brand-gold",
  teal:  "text-brand-teal-light",
  ok:    "text-status-ok",
  warn:  "text-status-warn",
  error: "text-status-error",
};

export default function KpiCard({
  label, value, unit, change, changeLabel, icon, accent = "gold",
}: KpiCardProps) {
  const accentColor = ACCENT_MAP[accent];
  const isPositive  = change !== undefined && change > 0;
  const isNegative  = change !== undefined && change < 0;

  return (
    <div className="card p-4 space-y-3 hover:border-brand-border-gold transition-colors duration-200">
      {/* Header */}
      <div className="flex items-center justify-between">
        <p className="text-xs font-medium text-ink-muted uppercase tracking-wider">{label}</p>
        {icon && (
          <div className={cn("w-7 h-7 rounded-lg bg-brand-surface2 flex items-center justify-center", accentColor)}>
            {icon}
          </div>
        )}
      </div>

      {/* Value */}
      <div className="flex items-baseline gap-1">
        <span className={cn("text-2xl font-bold tracking-tight", accentColor)}>{value}</span>
        {unit && <span className="text-sm text-ink-muted">{unit}</span>}
      </div>

      {/* Change */}
      {change !== undefined && (
        <div className="flex items-center gap-1.5">
          {isPositive && <TrendingUp className="w-3.5 h-3.5 text-status-ok" />}
          {isNegative && <TrendingDown className="w-3.5 h-3.5 text-status-error" />}
          {!isPositive && !isNegative && <Minus className="w-3.5 h-3.5 text-status-idle" />}
          <span className={cn(
            "text-xs font-medium",
            isPositive && "text-status-ok",
            isNegative && "text-status-error",
            !isPositive && !isNegative && "text-status-idle"
          )}>
            {isPositive ? "+" : ""}{change}%
          </span>
          {changeLabel && <span className="text-2xs text-ink-muted">{changeLabel}</span>}
        </div>
      )}
    </div>
  );
}
