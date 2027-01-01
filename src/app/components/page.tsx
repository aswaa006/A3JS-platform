import { readFile } from "node:fs/promises";
import path from "node:path";
import { Package } from "lucide-react";
import { Navbar } from "@/components/Navbar";
import { createClient } from "@/lib/supabase/server";

interface RegistryComponent {
  id: string;
  name: string;
  category: string;
  description: string;
  version: string;
}

async function loadLocalRegistryMetadata(): Promise<RegistryComponent[]> {
  const candidates = [
    path.resolve(process.cwd(), "..", "A3JS-components", "registry", "registry.json"),
    path.resolve(process.cwd(), "..", "img2threejs-components", "registry", "registry.json"),
  ];
  for (const p of candidates) {
    try {
      const raw = await readFile(p, "utf8");
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed.components)) {
        return parsed.components;
      }
    } catch {
      // Optional local sibling registry
    }
  }
  return [];
}

export default async function ComponentsPage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = supabase ? await supabase.auth.getUser() : { data: { user: null } };

  const components = await loadLocalRegistryMetadata();

  return (
    <div className="min-h-screen flex flex-col">
      <Navbar isAuthenticated={Boolean(user)} />
      <main className="mx-auto w-full max-w-6xl px-4 py-12 sm:px-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-3xl font-bold text-white">@a3js/components</h1>
            <p className="mt-2 text-sm text-slate-400">
              Official reusable procedural Three.js component library (managed in{" "}
              <a
                href="https://github.com/aswaa006/A3JS-components"
                target="_blank"
                rel="noreferrer"
                className="text-emerald-400 hover:underline"
              >
                aswaa006/A3JS-components
              </a>
              ). Source code is never duplicated into the platform database.
            </p>
          </div>
        </div>

        {components.length === 0 ? (
          <div className="mt-8 rounded-xl border border-slate-800 bg-[#0d1320] p-8">
            <Package className="h-7 w-7 text-emerald-400" />
            <h2 className="mt-3 text-lg font-semibold text-white">
              Component Registry Sync Arriving in Milestone 4
            </h2>
            <p className="mt-2 text-sm text-slate-400">
              In production, component metadata will sync from{" "}
              <code className="font-mono text-slate-200">A3JS-components/registry/registry.json</code>.
              Locally, place <code className="font-mono text-slate-200">img2threejs-components</code>{" "}
              or <code className="font-mono text-slate-200">A3JS-components</code> alongside{" "}
              <code className="font-mono text-slate-200">A3JS-platform</code> to preview the 30 official components.
            </p>
          </div>
        ) : (
          <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {components.map((comp) => (
              <div
                key={comp.id}
                className="rounded-xl border border-slate-800 bg-[#0d1320] p-4"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="rounded bg-slate-800 px-2 py-0.5 text-xs text-emerald-300">
                    {comp.category}
                  </span>
                  <span className="font-mono text-xs text-slate-500">v{comp.version}</span>
                </div>
                <h2 className="mt-2.5 font-semibold text-white">
                  {comp.name.replace(/^\ufeff#\s*/, "")}
                </h2>
                <p className="mt-1 text-xs font-mono text-slate-500">{comp.id}</p>
                <p className="mt-2 text-sm text-slate-400">{comp.description}</p>
              </div>
            ))}
          </div>
        )}
      </main>
    </div>
  );
}
