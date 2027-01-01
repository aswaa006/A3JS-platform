import { redirect } from "next/navigation";
import { DashboardShell } from "@/components/DashboardShell";
import { AdminWorldPanel } from "@/components/AdminWorldPanel";
import { createClient } from "@/lib/supabase/server";
import { isUserWorldAdmin } from "@/lib/world/admin";
import { loadOpenWorldState, isMissingWorldTableError } from "@/lib/world/registry";

export default async function AdminWorldPage() {
  const supabase = await createClient();
  if (!supabase) redirect("/login?setup=missing");

  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const isAdmin = await isUserWorldAdmin(supabase, user.id);
  if (!isAdmin) {
    return (
      <DashboardShell userEmail={user.email}>
        <div className="rounded-xl border border-red-500/30 bg-red-500/10 p-6 text-sm text-red-200">
          Forbidden: Open World placement moderation requires administrator access.
        </div>
      </DashboardShell>
    );
  }

  const [worldState, { data: requests, error: reqErr }] = await Promise.all([
    loadOpenWorldState(supabase),
    supabase
      .from("world_placement_requests")
      .select("*, world_plots(plot_code, label, zone, status)")
      .order("created_at", { ascending: false })
      .limit(100),
  ]);

  if (reqErr && !isMissingWorldTableError(reqErr)) {
    throw new Error(reqErr.message);
  }

  return (
    <DashboardShell userEmail={user.email}>
      <AdminWorldPanel
        initialRequests={requests ?? []}
        initialPlots={worldState.plots}
      />
    </DashboardShell>
  );
}
