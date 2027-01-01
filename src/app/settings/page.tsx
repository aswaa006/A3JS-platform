import { redirect } from "next/navigation";
import { DashboardShell } from "@/components/DashboardShell";
import { GitHubPlaceholder } from "@/components/GitHubPlaceholder";
import { createClient } from "@/lib/supabase/server";
import { isSyntheticInternalEmail } from "@/lib/auth/identity";

export default async function SettingsPage() {
  const supabase = await createClient();
  if (!supabase) redirect("/login?setup=missing");

  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const { data: profile } = await supabase
    .from("profiles")
    .select("username")
    .eq("id", user.id)
    .maybeSingle();

  const publicIdentity = isSyntheticInternalEmail(user.email)
    ? `@${profile?.username ?? "developer"}`
    : (user.email ?? `@${profile?.username ?? "developer"}`);

  return (
    <DashboardShell userEmail={publicIdentity}>
      <div className="max-w-3xl space-y-6">
        <div>
          <h1 className="text-2xl font-bold text-white sm:text-3xl">Account & Integrations</h1>
          <p className="mt-1 text-sm text-slate-400">
            Developer ID: <span className="font-mono text-emerald-400">{publicIdentity}</span>
          </p>
        </div>

        <GitHubPlaceholder />

        <div id="contributions" className="rounded-xl border border-slate-800 bg-[#0d1320] p-6">
          <h2 className="text-lg font-semibold text-white">Component Contributions (Milestone 4)</h2>
          <p className="mt-2 text-sm text-slate-400">
            Automated detection of <code className="font-mono text-slate-200">component.manifest.json</code>{" "}
            and PR creation against <code className="font-mono text-slate-200">aswaa006/A3JS-components</code>{" "}
            will be enabled in Milestone 4.
          </p>
        </div>

        <div id="deployments" className="rounded-xl border border-slate-800 bg-[#0d1320] p-6">
          <h2 className="text-lg font-semibold text-white">3D Publishing & Deployments (Milestones 5–6)</h2>
          <p className="mt-2 text-sm text-slate-400">
            Isolated 3D scene compilation and publishing to A3JS Explore will be enabled in Milestones 5–6.
          </p>
        </div>
      </div>
    </DashboardShell>
  );
}
