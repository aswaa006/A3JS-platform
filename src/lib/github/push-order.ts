export type CompareStatus = "ahead" | "behind" | "identical" | "diverged" | "unknown";

export async function evaluatePushCommitOrder(params: {
  currentLatestSha: string | null;
  beforeSha: string | null;
  afterSha: string;
  compareCommits?: (baseSha: string, headSha: string) => Promise<CompareStatus>;
}): Promise<{ accept: boolean; reason: string }> {
  if (!params.currentLatestSha) {
    return { accept: true, reason: "initial_sync" };
  }
  if (params.afterSha === params.currentLatestSha) {
    return { accept: false, reason: "already_at_head" };
  }
  if (params.beforeSha && params.beforeSha === params.currentLatestSha) {
    return { accept: true, reason: "linear_fast_forward" };
  }
  if (!params.compareCommits) {
    return { accept: false, reason: "out_of_order_unverified" };
  }

  try {
    const status = await params.compareCommits(params.currentLatestSha, params.afterSha);
    if (status === "ahead") {
      return { accept: true, reason: "ahead_verified" };
    }
    return { accept: false, reason: `ignored_${status}` };
  } catch {
    return { accept: false, reason: "compare_failed" };
  }
}
