"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/utils/cn";
import {
  Zap, Film, DollarSign, Brain,
  LayoutDashboard, Bot, ClipboardCheck,
  Instagram, Music2, Pin, FileText, BarChart2,
  ShoppingBag, FlaskConical, TrendingUp,
  BookOpen, Trophy, Radar,
  ChevronDown, ChevronRight,
  LogOut,
} from "lucide-react";
import { useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { useRouter } from "next/navigation";

// ── Navigation structure ─────────────────────────────────────────────────────

const NAV_SECTIONS = [
  {
    id: "command",
    label: "COMMAND",
    icon: Zap,
    color: "text-brand-gold",
    bgColor: "bg-brand-gold-muted",
    items: [
      { href: "/command",          label: "Dashboard",      icon: LayoutDashboard },
      { href: "/command/agents",   label: "Agents",         icon: Bot },
      { href: "/command/approval", label: "Approval Queue", icon: ClipboardCheck, badge: "pending" },
    ],
  },
  {
    id: "content",
    label: "CONTENT",
    icon: Film,
    color: "text-status-running",
    bgColor: "bg-status-running/10",
    items: [
      { href: "/content/instagram", label: "Instagram",      icon: Instagram },
      { href: "/content/tiktok",    label: "TikTok",         icon: Music2 },
      { href: "/content/pinterest", label: "Pinterest",      icon: Pin },
      { href: "/content/briefs",    label: "Brief Board",    icon: FileText },
      { href: "/content/report",    label: "Weekly Report",  icon: BarChart2 },
    ],
  },
  {
    id: "revenue",
    label: "REVENUE",
    icon: DollarSign,
    color: "text-status-ok",
    bgColor: "bg-status-ok/10",
    items: [
      { href: "/revenue/shopify",    label: "Shopify Feed",   icon: ShoppingBag },
      { href: "/revenue/attribution",label: "Attribution",    icon: TrendingUp },
      { href: "/revenue/ab-tests",   label: "A/B Tests",      icon: FlaskConical },
    ],
  },
  {
    id: "intelligence",
    label: "INTELLIGENCE",
    icon: Brain,
    color: "text-brand-teal-light",
    bgColor: "bg-brand-teal-muted",
    items: [
      { href: "/intelligence/performers", label: "Top Performers",    icon: Trophy },
      { href: "/intelligence/signals",    label: "Competitor Signals",icon: Radar },
      { href: "/intelligence/knowledge",  label: "Brand Knowledge",   icon: BookOpen },
    ],
  },
] as const;

// ── Types ────────────────────────────────────────────────────────────────────

interface SidebarProps {
  pendingCount?: number;
}

// ── Component ────────────────────────────────────────────────────────────────

export default function Sidebar({ pendingCount = 0 }: SidebarProps) {
  const pathname = usePathname();
  const router   = useRouter();
  const supabase = createClient();

  // Track which sections are open (default: all open)
  const [open, setOpen] = useState<Record<string, boolean>>({
    command: true, content: true, revenue: false, intelligence: false,
  });

  function toggle(id: string) {
    setOpen((prev) => ({ ...prev, [id]: !prev[id] }));
  }

  async function handleSignOut() {
    await supabase.auth.signOut();
    router.push("/login");
  }

  return (
    <aside className="fixed left-0 top-0 h-screen w-56 bg-brand-surface border-r border-brand-border flex flex-col z-50">
      {/* ── Logo ──────────────────────────────────────────────── */}
      <div className="px-4 py-5 border-b border-brand-border flex items-center gap-3">
        <div className="w-8 h-8 rounded-lg bg-brand-gold-muted border border-brand-border-gold flex items-center justify-center shadow-gold-glow flex-shrink-0">
          <span className="text-gold-gradient text-sm font-bold">RV</span>
        </div>
        <div className="min-w-0">
          <p className="text-xs font-semibold text-ink-primary truncate leading-tight">RoyalishVeda</p>
          <p className="text-2xs text-ink-muted truncate">War Room · v4.0</p>
        </div>
      </div>

      {/* ── Navigation ────────────────────────────────────────── */}
      <nav className="flex-1 overflow-y-auto py-3 space-y-0.5 px-2">
        {NAV_SECTIONS.map((section) => {
          const SectionIcon = section.icon;
          const isOpen      = open[section.id];
          const isActive    = pathname.startsWith(`/${section.id}`);

          return (
            <div key={section.id}>
              {/* Section header */}
              <button
                onClick={() => toggle(section.id)}
                className={cn(
                  "w-full flex items-center gap-2.5 px-2 py-1.5 rounded-lg text-left",
                  "hover:bg-brand-surface2 transition-colors duration-100 group",
                  isActive && "bg-brand-surface2"
                )}
              >
                <div className={cn("w-6 h-6 rounded-md flex items-center justify-center flex-shrink-0", section.bgColor)}>
                  <SectionIcon className={cn("w-3.5 h-3.5", section.color)} />
                </div>
                <span className={cn(
                  "text-2xs font-semibold tracking-widest uppercase flex-1",
                  isActive ? "text-ink-secondary" : "text-ink-muted"
                )}>
                  {section.label}
                </span>
                {isOpen
                  ? <ChevronDown className="w-3 h-3 text-ink-muted" />
                  : <ChevronRight className="w-3 h-3 text-ink-muted" />
                }
              </button>

              {/* Section items */}
              {isOpen && (
                <div className="mt-0.5 space-y-0.5 animate-slide-in">
                  {section.items.map((item) => {
                    const ItemIcon  = item.icon;
                    const isItemActive = pathname === item.href || pathname.startsWith(item.href + "/");
                    const showBadge = "badge" in item && item.badge === "pending" && pendingCount > 0;

                    return (
                      <Link
                        key={item.href}
                        href={item.href}
                        className={cn(
                          "flex items-center gap-2.5 pl-9 pr-2 py-1.5 rounded-lg text-sm",
                          "hover:bg-brand-surface2 transition-colors duration-100",
                          isItemActive
                            ? "bg-brand-gold-muted text-brand-gold-light border border-brand-border-gold"
                            : "text-ink-secondary hover:text-ink-primary"
                        )}
                      >
                        <ItemIcon className={cn("w-3.5 h-3.5 flex-shrink-0", isItemActive ? "text-brand-gold" : "text-ink-muted")} />
                        <span className="flex-1 text-xs font-medium truncate">{item.label}</span>
                        {showBadge && (
                          <span className="ml-auto bg-status-warn/20 text-status-warn text-2xs font-bold px-1.5 py-0.5 rounded-full min-w-[18px] text-center">
                            {pendingCount}
                          </span>
                        )}
                      </Link>
                    );
                  })}
                </div>
              )}
            </div>
          );
        })}
      </nav>

      {/* ── Footer ────────────────────────────────────────────── */}
      <div className="px-3 py-3 border-t border-brand-border">
        <button
          onClick={handleSignOut}
          className="w-full flex items-center gap-2.5 px-2 py-1.5 rounded-lg text-ink-muted hover:text-status-error hover:bg-status-error/10 transition-all duration-150 text-xs"
        >
          <LogOut className="w-3.5 h-3.5" />
          Sign Out
        </button>
      </div>
    </aside>
  );
}
