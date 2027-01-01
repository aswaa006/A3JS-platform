import { Navbar } from "@/components/Navbar";
import { OpenWorldViewport } from "@/components/OpenWorldViewport";
import { createClient } from "@/lib/supabase/server";
import { loadOpenWorldState } from "@/lib/world/registry";

export default async function OpenWorldPage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = supabase ? await supabase.auth.getUser() : { data: { user: null } };

  const worldState = await loadOpenWorldState(supabase);

  let userProjects: Array<{
    id: string;
    name: string;
    slug: string;
    visibility: string;
    status: string;
    deploymentUrl: string;
  }> = [];

  if (supabase && user) {
    const { data: projs } = await supabase
      .from("projects")
      .select("id, name, slug, visibility, status, deployments(deployment_url, deployment_status)")
      .eq("owner_id", user.id)
      .order("updated_at", { ascending: false });

    userProjects = (projs ?? []).map((p) => {
      const deps = (p.deployments as Array<{ deployment_url: string | null; deployment_status: string }> | null) ?? [];
      const ready = deps.find((d) => d.deployment_status === "ready" && d.deployment_url);
      return {
        id: p.id,
        name: p.name,
        slug: p.slug,
        visibility: p.visibility,
        status: p.status,
        deploymentUrl: ready?.deployment_url ?? "",
      };
    });
  }

  return (
    <div className="min-h-screen flex flex-col">
      <Navbar isAuthenticated={Boolean(user)} />
      <OpenWorldViewport
        config={worldState.config}
        initialPlots={worldState.plots}
        initialHouses={worldState.houses}
        migrationReady={worldState.migrationReady}
        isAuthenticated={Boolean(user)}
        userProjects={userProjects}
      />
    </div>
  );
}
