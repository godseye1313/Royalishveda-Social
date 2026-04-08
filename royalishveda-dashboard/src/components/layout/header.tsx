"use client";

import { Bell, RefreshCw } from "lucide-react";
import { cn } from "@/lib/utils/cn";
import { useState } from "react";

interface HeaderProps {
  title: string;
  subtitle?: string;
  actions?: React.ReactNode;
}

export default function Header({ title, subtitle, actions }: HeaderProps) {
  const [refreshing, setRefreshing] = useState(false);

  function handleRefresh() {
    setRefreshing(true);
    window.location.reload();
    setTimeout(() => setRefreshing(false), 1000);
  }

  return (
    <header className="h-14 bg-brand-surface border-b border-brand-border flex items-center px-6 gap-4 flex-shrink-0">
      {/* Title */}
      <div className="flex-1 min-w-0">
        <h1 className="text-sm font-semibold text-ink-primary truncate">{title}</h1>
        {subtitle && (
          <p className="text-xs text-ink-muted truncate">{subtitle}</p>
        )}
      </div>

      {/* Actions slot */}
      {actions && <div className="flex items-center gap-2">{actions}</div>}

      {/* Universal controls */}
      <div className="flex items-center gap-1.5 ml-auto">
        <button
          onClick={handleRefresh}
          className="w-7 h-7 rounded-md flex items-center justify-center text-ink-muted hover:text-ink-primary hover:bg-brand-surface2 transition-all duration-150"
          title="Refresh"
        >
          <RefreshCw className={cn("w-3.5 h-3.5", refreshing && "animate-spin")} />
        </button>
        <button className="w-7 h-7 rounded-md flex items-center justify-center text-ink-muted hover:text-ink-primary hover:bg-brand-surface2 transition-all duration-150 relative">
          <Bell className="w-3.5 h-3.5" />
        </button>
        <div className="w-7 h-7 rounded-full bg-brand-gold-muted border border-brand-border-gold flex items-center justify-center">
          <span className="text-gold-gradient text-2xs font-bold">S</span>
        </div>
      </div>
    </header>
  );
}
