export interface PublicExploreProject {
  id: string;
  name: string;
  slug: string;
  description: string;
  project_type: string;
  status: string;
  updated_at: string;
  profiles: { username: string; display_name: string } | null;
}

export interface ExploreQueryResult {
  projects: PublicExploreProject[];
  error: string | null;
}

interface QueryResponse {
  data: unknown;
  error: { message: string } | null;
}

export interface ExploreSupabaseLike {
  from: (table: string) => {
    select: (columns: string) => {
      eq: (col: string, val: string) => {
        eq: (col: string, val: string) => {
          order: (col: string, opts: { ascending: boolean }) => {
            limit: (n: number) => PromiseLike<QueryResponse> | QueryResponse;
          };
        };
      };
    };
  };
}

export const EXPLORE_SELECT =
  "id, name, slug, description, project_type, status, updated_at, profiles!projects_owner_id_fkey(username, display_name)";

/**
 * Fetches public, published projects with disambiguated owner profile metadata.
 * Surfaces query errors explicitly instead of masking them as an empty list.
 */
export async function fetchPublicExploreProjects(
  supabase: ExploreSupabaseLike
): Promise<ExploreQueryResult> {
  const { data, error } = await supabase
    .from("projects")
    .select(EXPLORE_SELECT)
    .eq("visibility", "public")
    .eq("status", "published")
    .order("updated_at", { ascending: false })
    .limit(24);

  if (error) {
    return {
      projects: [],
      error: error.message || "Failed to load public projects.",
    };
  }

  return {
    projects: (data as PublicExploreProject[] | null) ?? [],
    error: null,
  };
}
