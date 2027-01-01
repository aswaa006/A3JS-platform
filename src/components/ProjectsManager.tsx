"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { FolderPlus, Trash2, ExternalLink } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { slugify } from "@/lib/slug";

export interface ProjectRow {
  id: string;
  name: string;
  slug: string;
  description: string;
  project_type: string;
  visibility: string;
  status: string;
  updated_at: string;
}

const PROJECT_TYPES = [
  "object",
  "character",
  "room",
  "interior",
  "architecture",
  "environment",
  "other",
] as const;

const VISIBILITIES = ["private", "public", "unlisted"] as const;

export function ProjectsManager({
  initialProjects,
  userId,
}: {
  initialProjects: ProjectRow[];
  userId: string;
}) {
  const router = useRouter();
  const [projects, setProjects] = useState<ProjectRow[]>(initialProjects);
  const [showForm, setShowForm] = useState(false);
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [projectType, setProjectType] = useState<string>("room");
  const [visibility, setVisibility] = useState<string>("private");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    const cleanName = name.trim();
    if (cleanName.length < 2) {
      setError("Project name must be at least 2 characters.");
      return;
    }

    const baseSlug = slugify(cleanName);
    const duplicate = projects.some((p) => p.slug === baseSlug);
    const slug = duplicate ? `${baseSlug}-${Math.random().toString(36).slice(2, 6)}` : baseSlug;

    setLoading(true);
    try {
      const supabase = createClient();
      const { data, error: insertError } = await supabase
        .from("projects")
        .insert({
          owner_id: userId,
          name: cleanName,
          slug,
          description: description.trim(),
          project_type: projectType,
          visibility,
          status: "draft",
        })
        .select("id, name, slug, description, project_type, visibility, status, updated_at")
        .single();

      if (insertError) {
        setError(insertError.message);
        return;
      }

      if (data) {
        setProjects((prev) => [data, ...prev]);
        setName("");
        setDescription("");
        setShowForm(false);
        router.push(`/projects/${data.id}`);
        router.refresh();
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to create project.");
    } finally {
      setLoading(false);
    }
  }

  async function handleDelete(project: ProjectRow) {
    if (!window.confirm(`Delete project "${project.name}"? This cannot be undone.`)) {
      return;
    }
    const supabase = createClient();
    const { error: delError } = await supabase.from("projects").delete().eq("id", project.id);
    if (delError) {
      setError(delError.message);
      return;
    }
    setProjects((prev) => prev.filter((p) => p.id !== project.id));
    router.refresh();
  }

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-white sm:text-3xl">My Projects</h1>
          <p className="mt-1 text-sm text-slate-400">
            Metadata & ownership registry. Source code stays in your local workspace or GitHub repository.
          </p>
        </div>

        <button
          type="button"
          onClick={() => setShowForm((v) => !v)}
          className="inline-flex items-center gap-2 rounded-lg bg-emerald-500 px-4 py-2.5 text-sm font-semibold text-slate-950 hover:bg-emerald-400 transition-colors"
        >
          <FolderPlus className="h-4 w-4" />
          {showForm ? "Cancel" : "Create Project"}
        </button>
      </div>

      {error && (
        <div className="mt-4 rounded-lg border border-rose-500/40 bg-rose-500/10 p-3 text-sm text-rose-200">
          {error}
        </div>
      )}

      {showForm && (
        <form
          onSubmit={handleCreate}
          className="mt-6 rounded-xl border border-slate-800 bg-[#0d1320] p-6 space-y-4"
        >
          <h2 className="text-lg font-semibold text-white">Create New Project</h2>
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="block text-sm font-medium text-slate-300" htmlFor="proj-name">
                Project Name
              </label>
              <input
                id="proj-name"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="mt-1.5 w-full rounded-lg border border-slate-700 bg-[#090d16] px-3.5 py-2 text-sm text-white focus:border-emerald-500 focus:outline-none"
                placeholder="My 3D House"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-sm font-medium text-slate-300" htmlFor="proj-type">
                  Type
                </label>
                <select
                  id="proj-type"
                  value={projectType}
                  onChange={(e) => setProjectType(e.target.value)}
                  className="mt-1.5 w-full rounded-lg border border-slate-700 bg-[#090d16] px-3 py-2 text-sm text-white focus:border-emerald-500 focus:outline-none"
                >
                  {PROJECT_TYPES.map((t) => (
                    <option key={t} value={t}>
                      {t}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-sm font-medium text-slate-300" htmlFor="proj-vis">
                  Visibility
                </label>
                <select
                  id="proj-vis"
                  value={visibility}
                  onChange={(e) => setVisibility(e.target.value)}
                  className="mt-1.5 w-full rounded-lg border border-slate-700 bg-[#090d16] px-3 py-2 text-sm text-white focus:border-emerald-500 focus:outline-none"
                >
                  {VISIBILITIES.map((v) => (
                    <option key={v} value={v}>
                      {v}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          </div>

          <div>
            <label className="block text-sm font-medium text-slate-300" htmlFor="proj-desc">
              Description
            </label>
            <textarea
              id="proj-desc"
              rows={3}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              className="mt-1.5 w-full rounded-lg border border-slate-700 bg-[#090d16] px-3.5 py-2 text-sm text-white focus:border-emerald-500 focus:outline-none"
              placeholder="Procedural Three.js environment..."
            />
          </div>

          <button
            type="submit"
            disabled={loading}
            className="rounded-lg bg-emerald-500 px-5 py-2.5 text-sm font-semibold text-slate-950 hover:bg-emerald-400 disabled:opacity-50"
          >
            {loading ? "Creating..." : "Create Project"}
          </button>
        </form>
      )}

      {projects.length === 0 ? (
        <div className="mt-8 rounded-xl border border-dashed border-slate-800 bg-[#0d1320] p-12 text-center">
          <p className="text-sm text-slate-400">No projects found. Click Create Project to get started.</p>
        </div>
      ) : (
        <div className="mt-6 grid gap-4 sm:grid-cols-2">
          {projects.map((p) => (
            <div
              key={p.id}
              className="rounded-xl border border-slate-800 bg-[#0d1320] p-5 flex flex-col justify-between"
            >
              <div>
                <div className="flex items-center justify-between gap-2">
                  <span className="rounded bg-slate-800 px-2 py-0.5 text-xs capitalize text-emerald-300">
                    {p.project_type}
                  </span>
                  <div className="flex items-center gap-2 text-xs">
                    <span className="rounded bg-slate-800 px-2 py-0.5 capitalize text-slate-300">
                      {p.visibility}
                    </span>
                    <span className="rounded bg-slate-800 px-2 py-0.5 capitalize text-slate-400">
                      {p.status}
                    </span>
                  </div>
                </div>
                <h2 className="mt-3 text-lg font-semibold text-white">{p.name}</h2>
                <p className="mt-1 text-xs font-mono text-slate-500">{p.slug}</p>
                <p className="mt-2 text-sm text-slate-400 line-clamp-2">
                  {p.description || "No description."}
                </p>
              </div>

              <div className="mt-5 flex items-center justify-between border-t border-slate-800 pt-3">
                <Link
                  href={`/projects/${p.id}`}
                  className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-400 hover:underline"
                >
                  Open Project <ExternalLink className="h-3.5 w-3.5" />
                </Link>
                <button
                  type="button"
                  onClick={() => handleDelete(p)}
                  className="inline-flex items-center gap-1 text-xs text-rose-400 hover:text-rose-300"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  Delete
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
