"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  Box,
  Compass,
  FolderKanban,
  GitPullRequest,
  LayoutDashboard,
  LogOut,
  Package,
  Rocket,
  Settings,
  User,
  BookOpen,
  Github,
} from "lucide-react";
import { createClient } from "@/lib/supabase/client";

const NAV_ITEMS = [
  { href: "/dashboard", label: "Overview", icon: LayoutDashboard },
  { href: "/projects", label: "My Projects", icon: FolderKanban },
  { href: "/explore", label: "A3JS Explore", icon: Compass },
  { href: "/world", label: "Open World", icon: Box },
  { href: "/admin/world", label: "World Admin", icon: Rocket },
  { href: "/components", label: "Components", icon: Package },
  { href: "/github", label: "GitHub Connections", icon: Github },
  { href: "/settings#contributions", label: "Contributions", icon: GitPullRequest, soon: true },
  { href: "/settings#deployments", label: "Deployments", icon: Rocket, soon: true },
  { href: "/docs", label: "Documentation", icon: BookOpen },
  { href: "/profile", label: "My Profile", icon: User },
  { href: "/settings", label: "Settings", icon: Settings },
];

export function DashboardShell({
  children,
  userEmail,
}: {
  children: React.ReactNode;
  userEmail?: string;
}) {
  const pathname = usePathname();
  const router = useRouter();

  async function handleSignOut() {
    try {
      const supabase = createClient();
      await supabase.auth.signOut();
    } finally {
      router.push("/login");
      router.refresh();
    }
  }

  return (
    <div className="min-h-screen bg-[#090d16] text-slate-100 lg:flex">
      <aside className="w-full border-b border-slate-800 bg-[#0d1320] lg:w-64 lg:shrink-0 lg:border-b-0 lg:border-r">
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-800">
          <Link href="/" className="flex items-center gap-2.5 font-semibold text-white">
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-emerald-500/15 text-emerald-400 ring-1 ring-emerald-500/30">
              <Box className="h-4 w-4" />
            </span>
            <span>A3JS Dashboard</span>
          </Link>
        </div>

        <nav className="flex gap-1 overflow-x-auto p-3 lg:flex-col">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = pathname === item.href || (item.href !== "/dashboard" && pathname.startsWith(item.href.split("#")[0]));
            return (
              <Link
                key={item.href + item.label}
                href={item.href}
                className={`flex items-center justify-between gap-2 whitespace-nowrap rounded-lg px-3 py-2 text-sm transition-colors ${
                  active
                    ? "bg-emerald-500/15 text-emerald-300 font-medium"
                    : "text-slate-300 hover:bg-slate-800/70 hover:text-white"
                }`}
              >
                <span className="flex items-center gap-2.5">
                  <Icon className="h-4 w-4 shrink-0" />
                  {item.label}
                </span>
                {item.soon && (
                  <span className="rounded bg-slate-800 px-1.5 py-0.5 text-[10px] uppercase tracking-wider text-slate-400">
                    Soon
                  </span>
                )}
              </Link>
            );
          })}
        </nav>

        <div className="border-t border-slate-800 p-4 mt-auto">
          {userEmail && (
            <p className="mb-2 truncate text-xs text-slate-400" title={userEmail}>
              {userEmail}
            </p>
          )}
          <button
            type="button"
            onClick={handleSignOut}
            className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-sm text-slate-300 hover:bg-slate-800 hover:text-white transition-colors"
          >
            <LogOut className="h-4 w-4" />
            Sign out
          </button>
        </div>
      </aside>

      <main className="flex-1 p-5 sm:p-8 max-w-6xl">{children}</main>
    </div>
  );
}
