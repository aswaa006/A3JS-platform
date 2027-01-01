import { Navbar } from "@/components/Navbar";
import { createClient } from "@/lib/supabase/server";

export default async function AboutPage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = supabase ? await supabase.auth.getUser() : { data: { user: null } };

  return (
    <div className="min-h-screen flex flex-col">
      <Navbar isAuthenticated={Boolean(user)} />
      <main className="mx-auto max-w-4xl px-4 py-14 sm:px-6">
        <h1 className="text-3xl font-bold text-white">About A3JS</h1>
        <p className="mt-4 text-slate-300 leading-relaxed">
          A3JS is a three-repository procedural 3D creation ecosystem designed for developers
          building real-world objects, characters, rooms, and complete houses in Three.js.
        </p>

        <div className="mt-10 grid gap-6 sm:grid-cols-3">
          {[
            {
              name: "A3JS",
              role: "Core Engine",
              detail:
                "Runs locally with Antigravity to execute Mode A (individual objects) and Mode B (multi-view rooms) into editable TypeScript factories.",
            },
            {
              name: "A3JS-components",
              role: "@a3js/components",
              detail:
                "Community-contributed, maintainer-reviewed procedural Three.js components with strict TypeScript & manifest validation.",
            },
            {
              name: "A3JS-platform",
              role: "Dashboard & Explore",
              detail:
                "Authentication, developer profiles, project metadata ownership with Row Level Security, and future publishing & gallery workflows.",
            },
          ].map((repo) => (
            <div key={repo.name} className="rounded-xl border border-slate-800 bg-[#0d1320] p-5">
              <p className="text-xs font-medium uppercase tracking-wider text-emerald-400">
                {repo.role}
              </p>
              <h2 className="mt-1 text-lg font-semibold text-white">{repo.name}</h2>
              <p className="mt-2 text-sm text-slate-400">{repo.detail}</p>
            </div>
          ))}
        </div>
      </main>
    </div>
  );
}
