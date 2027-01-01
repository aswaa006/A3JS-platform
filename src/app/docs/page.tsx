import { Navbar } from "@/components/Navbar";
import { createClient } from "@/lib/supabase/server";

export default async function DocsPage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = supabase ? await supabase.auth.getUser() : { data: { user: null } };

  return (
    <div className="min-h-screen flex flex-col">
      <Navbar isAuthenticated={Boolean(user)} />
      <main className="mx-auto max-w-4xl px-4 py-12 sm:px-6">
        <h1 className="text-3xl font-bold text-white">A3JS Documentation</h1>
        <p className="mt-3 text-slate-300">
          Start building procedural Three.js objects and complete multi-room environments locally,
          then register projects in A3JS Dashboard.
        </p>

        <div className="mt-8 space-y-4">
          {[
            {
              title: "1. Clone Core Engine (A3JS)",
              body: "git clone https://github.com/aswaa006/A3JS.git && npm install",
            },
            {
              title: "2. Connect Official Component Library (A3JS-components)",
              body: "Clone A3JS-components alongside A3JS and query components with: python3 scripts/components/discover_components.py --query chair",
            },
            {
              title: "3. Generate Mode A & Mode B Assets",
              body: "Open A3JS in Antigravity, provide your workspace owner slug, attach reference photographs, and preview locally via node runtime/server/preview-server.mjs --owner <owner> --project <project>.",
            },
          ].map((step) => (
            <div key={step.title} className="rounded-xl border border-slate-800 bg-[#0d1320] p-5">
              <h2 className="font-semibold text-white">{step.title}</h2>
              <pre className="mt-2 overflow-x-auto rounded-lg bg-[#090d16] p-3 text-xs text-emerald-300">
                {step.body}
              </pre>
            </div>
          ))}
        </div>
      </main>
    </div>
  );
}
