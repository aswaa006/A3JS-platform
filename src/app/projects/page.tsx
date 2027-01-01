import { redirect } from "next/navigation";
import { DashboardShell } from "@/components/DashboardShell";
import { ProjectsManager } from "@/components/ProjectsManager";
import { createClient } from "@/lib/supabase/server";

export default async function ProjectsPage() {
  const supabase = await createClient();
  if (!supabase) redirect("/login?setup=missing");

  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const { data: projects } = await supabase
    .from("projects")
    .select("id, name, slug, description, project_type, visibility, status, updated_at")
    .eq("owner_id", user.id)
    .order("updated_at", { ascending: false });

  return (
    <DashboardShell userEmail={user.email}>
      <ProjectsManager initialProjects={projects ?? []} userId={user.id} />
    </DashboardShell>
  );
}
