"use client";

import { useState } from "react";
import { Github } from "lucide-react";

export function GitHubPlaceholder() {
  const [notice, setNotice] = useState(false);

  return (
    <div className="rounded-xl border border-slate-800 bg-[#0d1320] p-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-semibold text-white">GitHub App Integration</h2>
          <p className="mt-1 text-sm text-slate-400">
            Status: <span className="text-amber-300">Not connected</span> · Username: —
          </p>
        </div>

        <button
          type="button"
          onClick={() => setNotice(true)}
          className="inline-flex items-center gap-2 rounded-lg border border-slate-700 bg-slate-900 px-4 py-2 text-sm font-medium text-slate-200 hover:border-slate-500"
        >
          <Github className="h-4 w-4" />
          Connect GitHub
        </button>
      </div>

      {notice && (
        <div className="mt-4 rounded-lg border border-amber-500/30 bg-amber-500/10 p-3 text-sm text-amber-200">
          GitHub App OAuth, least-privilege repository linking, and webhook synchronization will be
          implemented in Milestone 4.
        </div>
      )}
    </div>
  );
}
