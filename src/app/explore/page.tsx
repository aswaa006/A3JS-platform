import { AlertTriangle, Globe } from "lucide-react";
import { Navbar } from "@/components/Navbar";
import { createClient } from "@/lib/supabase/server";
import {
  fetchPublicExploreProjects,
  type ExploreSupabaseLike,
  type PublicExploreProject,
} from "@/lib/projects/explore";

export default async function ExplorePage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = supabase ? await supabase.auth.getUser() : { data: { user: null } };

  let projects: PublicExploreProject[] = [];
  let loadError: string | null = null;
  if (supabase) {
    const result = await fetchPublicExploreProjects(supabase as unknown as ExploreSupabaseLike);
    projects = result.projects;
    loadError = result.error;
  }

  return (
    <div className="min-h-screen flex flex-col">
      <Navbar isAuthenticated={Boolean(user)} />
      <main className="mx-auto w-full max-w-6xl px-4 py-12 sm:px-6">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h1 className="text-3xl font-bold text-white">A3JS Explore</h1>
            <p className="mt-2 text-sm text-slate-400">
              Publicly shared A3JS projects. Viewing is read-only; full 3D viewer publishing arrives in Milestones 5–6.
            </p>
          </div>
        </div>

        {!supabase ? (
          <div className="mt-8 rounded-xl border border-amber-500/30 bg-amber-500/10 p-6 text-sm text-amber-200">
            Supabase environment variables are not configured yet. Configure{" "}
            <code className="font-mono">NEXT_PUBLIC_SUPABASE_URL</code> and{" "}
            <code className="font-mono">NEXT_PUBLIC_SUPABASE_ANON_KEY</code> to load public projects.
          </div>
        ) : loadError ? (
          <div className="mt-8 rounded-xl border border-red-500/30 bg-red-500/10 p-6 text-sm text-red-200 flex items-start gap-3">
            <AlertTriangle className="h-5 w-5 shrink-0 text-red-400 mt-0.5" />
            <div>
              <p className="font-semibold text-red-100">Unable to load public projects</p>
              <p className="mt-1 text-xs text-red-200/80">{loadError}</p>
            </div>
          </div>
        ) : projects.length === 0 ? (
          <div className="mt-10 rounded-xl border border-dashed border-slate-800 bg-[#0d1320] p-12 text-center">
            <Globe className="mx-auto h-8 w-8 text-slate-500" />
            <h2 className="mt-3 text-base font-semibold text-white">No public projects yet</h2>
            <p className="mt-1 text-sm text-slate-400">
              Projects marked as <span className="text-emerald-400">public</span> by developers will appear here.
            </p>
          </div>
        ) : (
          <div className="mt-8 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {projects.map((p) => (
              <div
                key={p.id}
                className="rounded-xl border border-slate-800 bg-[#0d1320] p-5 flex flex-col justify-between"
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="rounded bg-emerald-500/15 px-2 py-0.5 text-xs font-medium capitalize text-emerald-300">
                      {p.project_type}
                    </span>
                    <span className="text-xs text-slate-500">
                      @{p.profiles?.username ?? "developer"}
                    </span>
                  </div>
                  <h2 className="mt-3 text-lg font-semibold text-white">{p.name}</h2>
                  <p className="mt-2 text-sm text-slate-400 line-clamp-3">
                    {p.description || "No description provided."}
                  </p>
                </div>
                <p className="mt-4 text-xs text-slate-500">
                  Slug: <span className="font-mono">{p.slug}</span>
                </p>
              </div>
            ))}
          </div>
        )}
      </main>
    </div>
  );
}
