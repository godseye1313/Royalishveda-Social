"use client";

/**
 * Shared Navigation Component — used on all protected pages.
 * Shows links based on user role stored in session.
 */

import Link from "next/link";
import { usePathname } from "next/navigation";
import { signOut, useSession } from "next-auth/react";

const NAV_ITEMS = [
  { href: "/dashboard",         label: "Dashboard",    icon: "🏠", roles: ["owner","admin","approver","viewer"] },
  { href: "/approval",          label: "Approvals",    icon: "✅", roles: ["owner","admin","approver"] },
  { href: "/analytics",         label: "Analytics",    icon: "📊", roles: ["owner","admin","approver","viewer"] },
  { href: "/settings/research", label: "Competitors",  icon: "🔬", roles: ["owner","admin"] },
  { href: "/settings/team",     label: "Team",         icon: "👥", roles: ["owner","admin"] },
];

export default function Nav() {
  const pathname  = usePathname();
  const { data: session } = useSession();
  const role = (session?.user as { role?: string })?.role ?? "viewer";

  const visibleItems = NAV_ITEMS.filter((item) => item.roles.includes(role));

  return (
    <header className="border-b border-stone-200 bg-white sticky top-0 z-40 shadow-sm">
      <div className="mx-auto max-w-7xl px-6 flex items-center justify-between h-14 gap-6">
        {/* Brand */}
        <Link href="/dashboard" className="flex items-center gap-2 shrink-0">
          <span className="text-base font-bold tracking-tight text-stone-900">RoyalishVeda</span>
          <span className="hidden sm:block text-xs text-stone-400 font-normal">Agentic Social Media</span>
        </Link>

        {/* Nav Links */}
        <nav className="flex items-center gap-1">
          {visibleItems.map((item) => {
            const isActive = pathname === item.href || pathname.startsWith(item.href + "/");
            return (
              <Link
                key={item.href}
                href={item.href}
                className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm font-medium transition-colors ${
                  isActive
                    ? "bg-stone-900 text-white"
                    : "text-stone-600 hover:bg-stone-100 hover:text-stone-900"
                }`}
              >
                <span className="text-xs">{item.icon}</span>
                <span className="hidden sm:block">{item.label}</span>
              </Link>
            );
          })}
        </nav>

        {/* User Info */}
        <div className="flex items-center gap-3 shrink-0">
          {session?.user && (
            <>
              {session.user.image && (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={session.user.image}
                  alt={session.user.name ?? ""}
                  className="w-7 h-7 rounded-full border border-stone-200"
                />
              )}
              <div className="hidden sm:block text-right">
                <p className="text-xs font-medium text-stone-800 leading-tight">
                  {session.user.name ?? session.user.email}
                </p>
                <p className="text-xs text-stone-400 capitalize">{role}</p>
              </div>
              <button
                onClick={() => signOut({ callbackUrl: "/login" })}
                className="text-xs text-stone-400 hover:text-red-500 transition-colors ml-1"
                title="Sign out"
              >
                Sign out
              </button>
            </>
          )}
        </div>
      </div>
    </header>
  );
}
