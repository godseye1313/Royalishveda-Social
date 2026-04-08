"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useSession, signOut } from "next-auth/react";

type NavSection = {
  label: string;
  items: NavItem[];
};

type NavItem = {
  href: string;
  label: string;
  icon: string;
  comingSoon?: boolean;
};

const NAV_SECTIONS: NavSection[] = [
  {
    label: "COMMAND",
    items: [
      { href: "/dashboard", label: "Dashboard", icon: "🏠" },
      { href: "/approval", label: "Approvals", icon: "✅" },
    ],
  },
  {
    label: "CONTENT",
    items: [
      { href: "/content/briefs", label: "Brief Board", icon: "📋", comingSoon: true },
      { href: "/content/instagram", label: "Instagram", icon: "📸", comingSoon: true },
      { href: "/content/tiktok", label: "TikTok", icon: "🎵", comingSoon: true },
    ],
  },
  {
    label: "INTELLIGENCE",
    items: [
      { href: "/intelligence", label: "Competitor Signals", icon: "🔬" },
      { href: "/intelligence/reports", label: "Research Reports", icon: "📊", comingSoon: true },
    ],
  },
  {
    label: "SETTINGS",
    items: [
      { href: "/settings/research", label: "Research Config", icon: "⚙️" },
      { href: "/settings/team", label: "Team", icon: "👥" },
    ],
  },
];

export default function Sidebar() {
  const pathname = usePathname();
  const { data: session } = useSession();

  const isActive = (href: string) => pathname === href || pathname.startsWith(href + "/");

  return (
    <aside className="w-56 h-screen bg-[#0a0a0a] border-r border-gray-800 flex flex-col fixed left-0 top-0 z-40">
      {/* Header */}
      <div className="p-6 border-b border-gray-800">
        <Link href="/dashboard" className="flex flex-col gap-1">
          <h1 className="text-lg font-bold text-white">RoyalishVeda</h1>
          <p className="text-xs text-gray-400">War Room v4.0</p>
        </Link>
      </div>

      {/* Navigation Sections */}
      <nav className="flex-1 overflow-y-auto px-3 py-6 space-y-8">
        {NAV_SECTIONS.map((section) => (
          <div key={section.label}>
            <p className="text-xs uppercase font-semibold text-gray-500 px-3 mb-3 tracking-widest">
              {section.label}
            </p>
            <div className="space-y-1">
              {section.items.map((item) => {
                const active = isActive(item.href);
                return (
                  <Link
                    key={item.href}
                    href={item.comingSoon ? "#" : item.href}
                    onClick={(e) => item.comingSoon && e.preventDefault()}
                    className={`flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-all ${
                      item.comingSoon
                        ? "text-gray-600 opacity-60 cursor-not-allowed"
                        : active
                        ? "bg-amber-400/10 text-amber-400 border-l-2 border-amber-400"
                        : "text-gray-400 hover:text-gray-200"
                    }`}
                  >
                    <span className="text-base">{item.icon}</span>
                    <span className="flex-1">{item.label}</span>
                    {item.comingSoon && <span className="text-xs text-gray-500">Soon</span>}
                  </Link>
                );
              })}
            </div>
          </div>
        ))}
      </nav>

      {/* Footer */}
      <div className="border-t border-gray-800 p-4 space-y-3">
        {session?.user && (
          <>
            <div className="px-3 py-2 bg-gray-900/50 rounded-lg">
              <p className="text-xs text-gray-400 truncate">
                {session.user.email}
              </p>
            </div>
            <button
              onClick={() => signOut({ callbackUrl: "/login" })}
              className="w-full text-xs text-gray-400 hover:text-amber-400 transition-colors py-2"
            >
              Sign out
            </button>
          </>
        )}
      </div>
    </aside>
  );
}
