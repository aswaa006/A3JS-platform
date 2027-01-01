"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, GitBranch, Github, RefreshCw, Trash2, Unplug } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { ProjectBuildPublishPanel } from "@/components/ProjectBuildPublishPanel";
import { ProjectVercelIntegrationPanel } from "@/components/ProjectVercelIntegrationPanel";
import {
  ProjectOpenWorldPanel,
  type ProjectWorldHouseSummary,
  type ProjectWorldRequestSummary,
} from "@/components/ProjectOpenWorldPanel";
import type { ProjectBuildRecord, ProjectDeploymentRecord } from "@/lib/builds/types";
import type { ProjectVercelLinkRecord } from "@/lib/vercel/sync-service";

interface ProjectDetail {
  id: string;
  owner_id: string;
  name: string;
  slug: string;
  description: string;
  project_type: string;
  visibility: string;
  status: string;
  active_deployment_id: string | null;
  created_at: string;
  updated_at: string;
}

interface ProjectRepoMapping {
  id: string;
  full_name: string;
  selected_branch: string;
  default_branch: string;
  visibility: string;
  latest_commit_sha: string | null;
  last_synced_at: string | null;
  connection_status: string;
}

interface AccessibleRepoOption {
  full_name: string;
  default_branch: string;
}

export function ProjectDetailEditor({
  project,
  isOwner,
  initialRepository,
  hasGitHubInstallation,
  isBuildWorkerConfigured,
  isVercelConnected,
  isVercelOAuthConfigured,
  initialVercelLink,
  initialWorldRequests,
  initialWorldHouse,
  initialBuilds,
  initialDeployments,
}: {
  project: ProjectDetail;
  isOwner: boolean;
  initialRepository: ProjectRepoMapping | null;
  hasGitHubInstallation: boolean;
  isBuildWorkerConfigured: boolean;
  isVercelConnected: boolean;
  isVercelOAuthConfigured: boolean;
  initialVercelLink: ProjectVercelLinkRecord | null;
  initialWorldRequests: ProjectWorldRequestSummary[];
  initialWorldHouse: ProjectWorldHouseSummary | null;
  initialBuilds: ProjectBuildRecord[];
  initialDeployments: ProjectDeploymentRecord[];
}) {
  const router = useRouter();
  const [name, setName] = useState(project.name);
  const [description, setDescription] = useState(project.description);
  const [projectType, setProjectType] = useState(project.project_type);
  const [visibility, setVisibility] = useState(project.visibility);
  const [status, setStatus] = useState(project.status);
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [repoMapping, setRepoMapping] = useState<ProjectRepoMapping | null>(initialRepository);
  const [repoOptions, setRepoOptions] = useState<AccessibleRepoOption[]>([]);
  const [selectedFullName, setSelectedFullName] = useState("");
  const [selectedBranch, setSelectedBranch] = useState("main");
  const [repoBusy, setRepoBusy] = useState(false);

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    if (!isOwner) return;
    setSaving(true);
    setError(null);
    setFeedback(null);
    try {
      const supabase = createClient();
      const { error: updateError } = await supabase
        .from("projects")
        .update({
          name: name.trim(),
          description: description.trim(),
          project_type: projectType,
          visibility,
          status,
        })
        .eq("id", project.id);

      if (updateError) {
        setError(updateError.message);
        return;
      }
      setFeedback("Project metadata saved.");
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save.");
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete() {
    if (!isOwner) return;
    if (!window.confirm(`Delete "${project.name}" permanently?`)) return;
    const supabase = createClient();
    const { error: delError } = await supabase.from("projects").delete().eq("id", project.id);
    if (delError) {
      setError(delError.message);
      return;
    }
    router.push("/projects");
    router.refresh();
  }

  async function handleLoadRepoOptions() {
    setRepoBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/github/repositories");
      const data = (await res.json()) as { repositories?: AccessibleRepoOption[]; error?: string };
      if (!res.ok) {
        setError(data.error || "Failed to load GitHub repositories.");
        return;
      }
      const list = data.repositories ?? [];
      setRepoOptions(list);
      if (list.length > 0) {
        setSelectedFullName(list[0].full_name);
        setSelectedBranch(list[0].default_branch);
      }
    } finally {
      setRepoBusy(false);
    }
  }

  async function handleLinkRepo(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedFullName) return;
    setRepoBusy(true);
    setError(null);
    setFeedback(null);
    try {
      const res = await fetch(`/api/projects/${project.id}/repository`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ fullName: selectedFullName, branch: selectedBranch }),
      });
      const data = (await res.json()) as { repository?: ProjectRepoMapping; error?: string };
      if (!res.ok) {
        setError(data.error || "Failed to link repository.");
        return;
      }
      setRepoMapping(data.repository ?? null);
      setFeedback("Repository linked and synchronised.");
      router.refresh();
    } finally {
      setRepoBusy(false);
    }
  }

  async function handleSyncRepo() {
    setRepoBusy(true);
    setError(null);
    setFeedback(null);
    try {
      const res = await fetch(`/api/projects/${project.id}/repository/sync`, { method: "POST" });
      const data = (await res.json()) as { repository?: ProjectRepoMapping; error?: string };
      if (!res.ok) {
        setError(data.error || "Sync failed.");
        return;
      }
      setRepoMapping(data.repository ?? null);
      setFeedback("Repository metadata refreshed.");
      router.refresh();
    } finally {
      setRepoBusy(false);
    }
  }

  async function handleUnlinkRepo() {
    if (!window.confirm("Disconnect this GitHub repository from the project?")) return;
    setRepoBusy(true);
    setError(null);
    try {
      const res = await fetch(`/api/projects/${project.id}/repository`, { method: "DELETE" });
      if (res.ok) {
        setRepoMapping(null);
        setFeedback("Repository disconnected.");
        router.refresh();
      }
    } finally {
      setRepoBusy(false);
    }
  }

  return (
    <div className="max-w-3xl">
      <Link
        href="/projects"
        className="inline-flex items-center gap-1.5 text-xs text-slate-400 hover:text-white"
      >
        <ArrowLeft className="h-3.5 w-3.5" /> Back to My Projects
      </Link>

      <div className="mt-4 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-white">{project.name}</h1>
          <p className="mt-1 text-xs font-mono text-slate-500">
            ID: {project.id} · Slug: {project.slug}
          </p>
        </div>

        {isOwner && (
          <button
            type="button"
            onClick={handleDelete}
            className="inline-flex items-center gap-1.5 rounded-lg border border-rose-500/40 px-3 py-2 text-xs font-medium text-rose-300 hover:bg-rose-500/10"
          >
            <Trash2 className="h-3.5 w-3.5" /> Delete Project
          </button>
        )}
      </div>

      {error && (
        <div className="mt-4 rounded-lg border border-rose-500/40 bg-rose-500/10 p-3 text-sm text-rose-200">
          {error}
        </div>
      )}
      {feedback && (
        <div className="mt-4 rounded-lg border border-emerald-500/40 bg-emerald-500/10 p-3 text-sm text-emerald-200">
          {feedback}
        </div>
      )}

      <form onSubmit={handleSave} className="mt-6 rounded-xl border border-slate-800 bg-[#0d1320] p-6 space-y-4">
        <div>
          <label className="block text-sm font-medium text-slate-300">Project Name</label>
          <input
            disabled={!isOwner}
            required
            value={name}
            onChange={(e) => setName(e.target.value)}
            className="mt-1.5 w-full rounded-lg border border-slate-700 bg-[#090d16] px-3.5 py-2 text-sm text-white disabled:opacity-60"
          />
        </div>

        <div className="grid gap-4 sm:grid-cols-3">
          <div>
            <label className="block text-sm font-medium text-slate-300">Type</label>
            <select
              disabled={!isOwner}
              value={projectType}
              onChange={(e) => setProjectType(e.target.value)}
              className="mt-1.5 w-full rounded-lg border border-slate-700 bg-[#090d16] px-3 py-2 text-sm text-white disabled:opacity-60"
            >
              {["object", "character", "room", "interior", "architecture", "environment", "other"].map((t) => (
                <option key={t} value={t}>{t}</option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-sm font-medium text-slate-300">Visibility</label>
            <select
              disabled={!isOwner}
              value={visibility}
              onChange={(e) => setVisibility(e.target.value)}
              className="mt-1.5 w-full rounded-lg border border-slate-700 bg-[#090d16] px-3 py-2 text-sm text-white disabled:opacity-60"
            >
              <option value="private">private</option>
              <option value="public">public</option>
              <option value="unlisted">unlisted</option>
            </select>
          </div>

          <div>
            <label className="block text-sm font-medium text-slate-300">Status</label>
            <select
              disabled={!isOwner}
              value={status}
              onChange={(e) => setStatus(e.target.value)}
              className="mt-1.5 w-full rounded-lg border border-slate-700 bg-[#090d16] px-3 py-2 text-sm text-white disabled:opacity-60"
            >
              <option value="draft">draft</option>
              <option value="active">active</option>
              <option value="published">published</option>
              <option value="archived">archived</option>
            </select>
          </div>
        </div>

        <div>
          <label className="block text-sm font-medium text-slate-300">Description</label>
          <textarea
            disabled={!isOwner}
            rows={4}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            className="mt-1.5 w-full rounded-lg border border-slate-700 bg-[#090d16] px-3.5 py-2 text-sm text-white disabled:opacity-60"
          />
        </div>

        {isOwner && (
          <button
            type="submit"
            disabled={saving}
            className="rounded-lg bg-emerald-500 px-5 py-2.5 text-sm font-semibold text-slate-950 hover:bg-emerald-400 disabled:opacity-50"
          >
            {saving ? "Saving..." : "Save Changes"}
          </button>
        )}
      </form>

      <div className="mt-6 rounded-xl border border-slate-800 bg-[#0d1320] p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-2">
            <Github className="h-5 w-5 text-white" />
            <h2 className="text-base font-semibold text-white">Connected GitHub Repository</h2>
          </div>
          {repoMapping && isOwner && (
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={repoBusy}
                onClick={handleSyncRepo}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 px-3 py-1.5 text-xs text-slate-200 hover:border-slate-500"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${repoBusy ? "animate-spin" : ""}`} />
                Refresh
              </button>
              <button
                type="button"
                disabled={repoBusy}
                onClick={handleUnlinkRepo}
                className="inline-flex items-center gap-1.5 rounded-lg border border-rose-500/40 px-3 py-1.5 text-xs text-rose-300 hover:bg-rose-500/10"
              >
                <Unplug className="h-3.5 w-3.5" />
                Unlink
              </button>
            </div>
          )}
        </div>

        {repoMapping ? (
          <div className="grid gap-3 rounded-lg border border-slate-800 bg-[#090d16] p-4 sm:grid-cols-2 text-xs">
            <div>
              <span className="text-slate-500">Repository</span>
              <p className="mt-0.5 font-mono text-sm text-white">{repoMapping.full_name}</p>
            </div>
            <div>
              <span className="text-slate-500">Status</span>
              <p className="mt-0.5 font-medium text-emerald-400">{repoMapping.connection_status}</p>
            </div>
            <div>
              <span className="text-slate-500">Selected Branch</span>
              <p className="mt-0.5 font-mono text-slate-200 flex items-center gap-1">
                <GitBranch className="h-3.5 w-3.5" /> {repoMapping.selected_branch}
              </p>
            </div>
            <div>
              <span className="text-slate-500">Latest Commit SHA</span>
              <p className="mt-0.5 font-mono text-slate-200">
                {repoMapping.latest_commit_sha ? repoMapping.latest_commit_sha.slice(0, 12) : "—"}
              </p>
            </div>
          </div>
        ) : isOwner && hasGitHubInstallation ? (
          <div className="space-y-3">
            {repoOptions.length === 0 ? (
              <button
                type="button"
                disabled={repoBusy}
                onClick={handleLoadRepoOptions}
                className="rounded-lg border border-slate-700 px-4 py-2 text-xs font-medium text-slate-200 hover:border-slate-500"
              >
                {repoBusy ? "Loading repositories..." : "Connect Repository"}
              </button>
            ) : (
              <form onSubmit={handleLinkRepo} className="grid gap-3 sm:grid-cols-3">
                <select
                  value={selectedFullName}
                  onChange={(e) => {
                    const val = e.target.value;
                    setSelectedFullName(val);
                    const found = repoOptions.find((r) => r.full_name === val);
                    if (found) setSelectedBranch(found.default_branch);
                  }}
                  className="rounded-lg border border-slate-700 bg-[#090d16] px-3 py-2 text-xs text-white sm:col-span-2"
                >
                  {repoOptions.map((r) => (
                    <option key={r.full_name} value={r.full_name}>
                      {r.full_name}
                    </option>
                  ))}
                </select>
                <div className="flex gap-2">
                  <input
                    value={selectedBranch}
                    onChange={(e) => setSelectedBranch(e.target.value)}
                    placeholder="main"
                    className="w-full rounded-lg border border-slate-700 bg-[#090d16] px-3 py-2 text-xs text-white"
                  />
                  <button
                    type="submit"
                    disabled={repoBusy}
                    className="shrink-0 rounded-lg bg-emerald-500 px-3 py-2 text-xs font-semibold text-slate-950 hover:bg-emerald-400"
                  >
                    Link
                  </button>
                </div>
              </form>
            )}
          </div>
        ) : (
          <p className="text-sm text-slate-400">
            Connect your GitHub account and A3JS App installation on{" "}
            <Link href="/github" className="text-emerald-400 hover:underline">
              GitHub Connections
            </Link>{" "}
            to link a repository.
          </p>
        )}

      </div>

      <div className="mt-6">
        <ProjectVercelIntegrationPanel
          projectId={project.id}
          projectSlug={project.slug}
          isOwner={isOwner}
          repoFullName={repoMapping?.full_name ?? null}
          selectedBranch={repoMapping?.selected_branch ?? null}
          isVercelConnected={isVercelConnected}
          isVercelOAuthConfigured={isVercelOAuthConfigured}
          initialLink={initialVercelLink}
        />
      </div>

      <div className="mt-6">
        <ProjectOpenWorldPanel
          projectId={project.id}
          isOwner={isOwner}
          initialRequests={initialWorldRequests}
          initialHouse={initialWorldHouse}
        />
      </div>

      <div className="mt-6">
        <ProjectBuildPublishPanel
          projectId={project.id}
          isOwner={isOwner}
          hasConnectedRepo={Boolean(repoMapping && repoMapping.connection_status === "connected")}
          isBuildWorkerConfigured={isBuildWorkerConfigured}
          latestCommitSha={repoMapping?.latest_commit_sha ?? null}
          initialBuilds={initialBuilds}
          initialDeployments={initialDeployments}
          activeDeploymentId={project.active_deployment_id}
        />
      </div>
    </div>
  );
}
