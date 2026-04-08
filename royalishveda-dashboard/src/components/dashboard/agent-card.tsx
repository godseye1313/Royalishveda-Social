"use client";

import { cn } from "@/lib/utils/cn";
import type { AgentStatus } from "@/types/database";
import { Loader2, CheckCircle2, AlertTriangle, XCircle, Clock } from "lucide-react";

interface AgentCardProps {
  name: string;
  role: string;
  status: AgentStatus;
  lastRun?: string;
  jobsToday?: number;
  trigger?: string;
}

const STATUS_CONFIG: Record<AgentStatus, {
  label: string;
  color: string;
  bg: string;
  border: string;
  icon: React.ReactNode;
  pulse: boolean;
}> = {
  ok:      { label: "Active",  color: "text-status-ok",      bg: "bg-status-ok/10",      border: "border-status-ok/30",      icon: <CheckCircle2 className="w-3.5 h-3.5" />, pulse: false },
  running: { label: "Running", color: "text-status-running",  bg: "bg-status-running/10",  border: "border-status-running/30",  icon: <Loader2 className="w-3.5 h-3.5 animate-spin" />, pulse: true },
  warn:    { label: "Warning", color: "text-status-warn",     bg: "bg-status-warn/10",     border: "border-status-warn/30",     icon: <AlertTriangle className="w-3.5 h-3.5" />, pulse: false },
  error:   { label: "Error",   color: "text-status-error",    bg: "bg-status-error/10",    border: "border-status-error/30",    icon: <XCircle className="w-3.5 h-3.5" />, pulse: false },
  idle:    { label: "Idle",    color: "text-status-idle",     bg: "bg-brand-surface2",     border: "border-brand-border",       icon: <Clock className="w-3.5 h-3.5" />, pulse: false },
};

export default function AgentCard({
  name, role, status, lastRun, jobsToday = 0, trigger,
}: AgentCardProps) {
  const cfg = STATUS_CONFIG[status];

  return (
    <div className={cn(
      "card p-4 space-y-3 hover:border-brand-border-gold transition-colors duration-200",
      cfg.pulse && "animate-pulse-gold"
    )}>
      {/* Header */}
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="text-sm font-semibold text-ink-primary truncate">{name}</p>
          <p className="text-xs text-ink-muted truncate">{role}</p>
        </div>
        <span className={cn(
          "flex items-center gap-1 px-2 py-0.5 rounded-full text-2xs font-semibold flex-shrink-0",
          cfg.bg, cfg.color, `border ${cfg.border}`
        )}>
          {cfg.icon}
          {cfg.label}
        </span>
      </div>

      {/* Divider */}
      <div className="border-t border-brand-border" />

      {/* Stats */}
      <div className="grid grid-cols-2 gap-3">
        <div>
          <p className="text-2xs text-ink-muted uppercase tracking-wider mb-0.5">Jobs Today</p>
          <p className="text-sm font-semibold text-ink-primary">{jobsToday}</p>
        </div>
        <div>
          <p className="text-2xs text-ink-muted uppercase tracking-wider mb-0.5">Last Run</p>
          <p className="text-xs text-ink-secondary truncate">{lastRun ?? "—"}</p>
        </div>
      </div>

      {/* Trigger */}
      {trigger && (
        <div className="bg-brand-surface2 rounded-md px-2.5 py-1.5">
          <p className="text-2xs text-ink-muted font-mono truncate">{trigger}</p>
        </div>
      )}
    </div>
  );
}
