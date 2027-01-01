import Link from "next/link";
import { redirect } from "next/navigation";
import { ArrowRight, FolderPlus, Lock, Globe, Layers } from "lucide-react";
import { DashboardShell } from "@/components/DashboardShell";
import { createClient } from "@/lib/supabase/server";
import { isSyntheticInternalEmail } from "@/lib/auth/identity";

export default async function DashboardPage() {
  const supabase = await createClient();
  if (!supabase) redirect("/login?setup=missing");

  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const [{ data: profile }, { data: projects }, { count: submissionCount }] = await Promise.all([
    supabase.from("profiles").select("username, display_name, github_username").eq("id", user.id).single(),
    supabase
      .from("projects")
      .select("id, name, slug, project_type, visibility, status, updated_at")
      .eq("owner_id", user.id)
      .order("updated_at", { ascending: false }),
    supabase
      .from("component_submissions")
      .select("id", { count: "exact", head: true })
      .eq("user_id", user.id),
  ]);

  const list = projects ?? [];
  const publicCount = list.filter((p) => p.visibility === "public").length;
  const privateCount = list.filter((p) => p.visibility === "private").length;

  const publicIdentity = isSyntheticInternalEmail(user.email)
    ? `@${profile?.username ?? "developer"}`
    : (user.email ?? `@${profile?.username ?? "developer"}`);

  return (
    <DashboardShell userEmail={publicIdentity}>
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-white sm:text-3xl">
            Welcome back, {profile?.display_name || profile?.username || "Developer"}
          </h1>
          <p className="mt-1 text-sm text-slate-400">
            Developer ID: <span className="font-mono text-emerald-400">@{profile?.username ?? "developer"}</span> · Manage your A3JS projects and visibility.
          </p>
        </div>

        <Link
          href="/projects?create=1"
          className="inline-flex items-center gap-2 rounded-lg bg-emerald-500 px-4 py-2.5 text-sm font-semibold text-slate-950 hover:bg-emerald-400 transition-colors"
        >
          <FolderPlus className="h-4 w-4" />
          New Project
        </Link>
      </div>

      <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {[
          { label: "Total Projects", value: list.length, icon: Layers },
          { label: "Public Projects", value: publicCount, icon: Globe },
          { label: "Private Projects", value: privateCount, icon: Lock },
          { label: "Component Submissions", value: submissionCount ?? 0, icon: Layers },
        ].map((stat) => {
          const Icon = stat.icon;
          return (
            <div key={stat.label} className="rounded-xl border border-slate-800 bg-[#0d1320] p-5">
              <div className="flex items-center justify-between text-slate-400">
                <span className="text-xs font-medium uppercase tracking-wider">{stat.label}</span>
                <Icon className="h-4 w-4 text-emerald-400" />
              </div>
              <p className="mt-2 text-3xl font-bold text-white">{stat.value}</p>
            </div>
          );
        })}
      </div>

      <div className="mt-8 grid gap-6 lg:grid-cols-3">
        <div className="lg:col-span-2 rounded-xl border border-slate-800 bg-[#0d1320] p-6">
          <div className="flex items-center justify-between">
            <h2 className="text-lg font-semibold text-white">Recent Projects</h2>
            <Link href="/projects" className="text-xs text-emerald-400 hover:underline flex items-center gap-1">
              View all <ArrowRight className="h-3 w-3" />
            </Link>
          </div>

          {list.length === 0 ? (
            <div className="mt-6 rounded-lg border border-dashed border-slate-800 p-8 text-center">
              <p className="text-sm text-slate-400">You have not created any projects yet.</p>
              <Link
                href="/projects?create=1"
                className="mt-3 inline-block text-sm font-medium text-emerald-400 hover:underline"
              >
                Create your first A3JS project
              </Link>
            </div>
          ) : (
            <div className="mt-4 divide-y divide-slate-800">
              {list.slice(0, 5).map((project) => (
                <div key={project.id} className="flex items-center justify-between py-3 gap-4">
                  <div className="min-w-0">
                    <Link
                      href={`/projects/${project.id}`}
                      className="font-medium text-white hover:text-emerald-400 truncate block"
                    >
                      {project.name}
                    </Link>
                    <p className="text-xs text-slate-500 font-mono truncate">
                      {project.slug} · {project.project_type}
                    </p>
                  </div>
                  <span className="shrink-0 rounded bg-slate-800 px-2 py-0.5 text-xs capitalize text-slate-300">
                    {project.visibility}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="rounded-xl border border-slate-800 bg-[#0d1320] p-6">
          <h2 className="text-lg font-semibold text-white">GitHub Connection</h2>
          <p className="mt-2 text-sm text-slate-400">
            Status: <span className="text-amber-300">Not connected</span>
          </p>
          <p className="mt-2 text-xs text-slate-500">
            GitHub App repository linking and automated component submissions arrive in Milestone 4.
          </p>
          <Link
            href="/settings"
            className="mt-4 inline-flex items-center gap-1.5 rounded-lg border border-slate-700 px-3.5 py-2 text-xs font-medium text-slate-200 hover:border-slate-500"
          >
            View Integration Status
          </Link>
        </div>
      </div>
    </DashboardShell>
  );
}
