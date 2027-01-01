import { redirect } from "next/navigation";
import { DashboardShell } from "@/components/DashboardShell";
import { ProfileForm } from "@/components/ProfileForm";
import { createClient } from "@/lib/supabase/server";

import { isSyntheticInternalEmail } from "@/lib/auth/identity";

export default async function ProfilePage() {
  const supabase = await createClient();
  if (!supabase) redirect("/login?setup=missing");

  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const { data: profile } = await supabase
    .from("profiles")
    .select("id, username, display_name, bio, github_username, website_url")
    .eq("id", user.id)
    .single();

  const publicIdentity = isSyntheticInternalEmail(user.email)
    ? `@${profile?.username ?? "developer"}`
    : (user.email ?? `@${profile?.username ?? "developer"}`);

  return (
    <DashboardShell userEmail={publicIdentity}>
      <ProfileForm
        userId={user.id}
        email={publicIdentity}
        initialProfile={
          profile ?? {
            id: user.id,
            username: "",
            display_name: "",
            bio: "",
            github_username: "",
            website_url: "",
          }
        }
      />
    </DashboardShell>
  );
}
