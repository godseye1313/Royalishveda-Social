import Header from "@/components/layout/header";
import Link from "next/link";
import { Film, Instagram, Music2, Pin, FileText, BarChart2, ChevronRight } from "lucide-react";

const SUBSECTIONS = [
  { icon: Instagram, label: "Instagram",     href: "/content/instagram", color: "text-pink-400",          bg: "bg-pink-400/10",       border: "border-pink-400/20",       desc: "Reels, carousels, and static posts" },
  { icon: Music2,    label: "TikTok",        href: "/content/tiktok",    color: "text-sky-400",            bg: "bg-sky-400/10",        border: "border-sky-400/20",        desc: "Short-form video pipeline" },
  { icon: Pin,       label: "Pinterest",     href: "/content/pinterest", color: "text-red-400",            bg: "bg-red-400/10",        border: "border-red-400/20",        desc: "Static and video pins" },
  { icon: FileText,  label: "Brief Board",   href: "/content/briefs",    color: "text-brand-gold",         bg: "bg-brand-gold-muted",  border: "border-brand-border-gold", desc: "All content briefs from Scout" },
  { icon: BarChart2, label: "Weekly Report", href: "/content/report",    color: "text-brand-teal-light",   bg: "bg-brand-teal-muted",  border: "border-brand-teal-muted",  desc: "7-day pipeline summary" },
];

export default function ContentPage() {
  return (
    <div className="flex flex-col flex-1 overflow-hidden">
      <Header title="Content Pipeline" subtitle="All platforms · Managed by Scout + Priya" />
      <div className="flex-1 overflow-y-auto p-6">
        <div className="max-w-2xl">
          <div className="flex items-center gap-3 mb-6">
            <div className="w-10 h-10 rounded-xl bg-status-running/10 border border-status-running/20 flex items-center justify-center">
              <Film className="w-5 h-5 text-status-running" />
            </div>
            <div>
              <p className="text-sm font-semibold text-ink-primary">Content Command</p>
              <p className="text-xs text-ink-muted">Manage your cross-platform content pipeline</p>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            {SUBSECTIONS.map((s) => {
              const Icon = s.icon;
              return (
                <Link key={s.href} href={s.href}
                  className="card p-4 space-y-3 hover:border-brand-border-gold transition-colors duration-200 block group">
                  <div className="flex items-center justify-between">
                    <div className={`w-8 h-8 rounded-lg flex items-center justify-center ${s.bg} border ${s.border}`}>
                      <Icon className={`w-4 h-4 ${s.color}`} />
                    </div>
                    <ChevronRight className="w-3.5 h-3.5 text-ink-muted group-hover:text-brand-gold transition-colors" />
                  </div>
                  <div>
                    <p className="text-sm font-semibold text-ink-primary">{s.label}</p>
                    <p className="text-xs text-ink-muted mt-0.5">{s.desc}</p>
                  </div>
                </Link>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}
