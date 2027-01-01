import { notFound, redirect } from "next/navigation";
import { DashboardShell } from "@/components/DashboardShell";
import { ProjectDetailEditor } from "@/components/ProjectDetailEditor";
import { createClient } from "@/lib/supabase/server";

export default async function ProjectDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const supabase = await createClient();
  if (!supabase) redirect("/login?setup=missing");

  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const { data: project } = await supabase
    .from("projects")
    .select("id, owner_id, name, slug, description, project_type, visibility, status, created_at, updated_at")
    .eq("id", id)
    .single();

  if (!project) notFound();

  const isOwner = project.owner_id === user.id;

  return (
    <DashboardShell userEmail={user.email}>
      <ProjectDetailEditor project={project} isOwner={isOwner} />
    </DashboardShell>
  );
}
