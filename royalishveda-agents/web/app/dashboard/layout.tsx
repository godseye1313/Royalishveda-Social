"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";

const NAV = [
  { href: "/dashboard",             label: "Pipeline",    icon: "⚡" },
  { href: "/dashboard/activity",    label: "Activity",    icon: "📡" },
  { href: "/dashboard/approvals",   label: "Approvals",   icon: "🎨" },
  { href: "/dashboard/calendar",    label: "Calendar",    icon: "📅" },
  { href: "/dashboard/competitors", label: "Competitors", icon: "🔍" },
];

export default function DashboardLayout({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();

  return (
    <div className="flex min-h-screen bg-brand-bg">
      {/* ── Sidebar ── */}
      <aside className="w-56 shrink-0 border-r border-brand-border flex flex-col">
        {/* Logo */}
        <div className="p-5 border-b border-brand-border">
          <div className="flex items-center gap-2">
            <div className="w-7 h-7 rounded-full bg-gold-gradient flex items-center justify-center text-xs font-black text-black">
              R
            </div>
            <div>
              <div className="text-xs font-black uppercase tracking-widest text-brand-gold leading-none">
                RoyalishVeda
              </div>
              <div className="text-[10px] text-brand-muted leading-none mt-0.5">Content Ops</div>
            </div>
          </div>
        </div>

        {/* Nav */}
        <nav className="flex-1 p-3 space-y-1">
          {NAV.map((item) => {
            const active = pathname === item.href;
            return (
              <Link
                key={item.href}
                href={item.href}
                className={`flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors ${
                  active
                    ? "bg-brand-gold/10 text-brand-gold"
                    : "text-brand-muted hover:text-brand-text hover:bg-brand-card"
                }`}
              >
                <span className="text-base">{item.icon}</span>
                {item.label}
                {active && (
                  <div className="ml-auto w-1 h-4 rounded-full bg-brand-gold" />
                )}
              </Link>
            );
          })}
        </nav>

        {/* Footer */}
        <div className="p-4 border-t border-brand-border">
          <div className="text-[10px] text-brand-muted">
            <div className="font-medium text-brand-gold mb-0.5">System</div>
            <div>Cloud Run ✓</div>
            <div>Supabase ✓</div>
            <div>upload-post.com ✓</div>
          </div>
        </div>
      </aside>

      {/* ── Main ── */}
      <main className="flex-1 overflow-hidden">{children}</main>
    </div>
  );
}
