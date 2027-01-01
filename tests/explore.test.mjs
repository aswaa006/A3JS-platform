import test from "node:test";
import assert from "node:assert/strict";
import { createClient } from "@supabase/supabase-js";
import {
  EXPLORE_SELECT,
  fetchPublicExploreProjects,
} from "../src/lib/projects/explore.ts";

test("EXPLORE_SELECT disambiguates owner profile relationship", () => {
  assert.ok(EXPLORE_SELECT.includes("profiles!projects_owner_id_fkey(username, display_name)"));
});

test("fetchPublicExploreProjects surfaces query errors explicitly and applies public+published filters", async () => {
  const filters = [];
  let selectedColumns = "";

  const mockErrorClient = {
    from: () => ({
      select: (cols) => {
        selectedColumns = cols;
        return {
          eq: (col, val) => {
            filters.push([col, val]);
            return {
              eq: (col2, val2) => {
                filters.push([col2, val2]);
                return {
                  order: () => ({
                    limit: async () => ({
                      data: null,
                      error: { message: "Simulated PostgREST error" },
                    }),
                  }),
                };
              },
            };
          },
        };
      },
    }),
  };

  const res = await fetchPublicExploreProjects(mockErrorClient);
  assert.equal(selectedColumns, EXPLORE_SELECT);
  assert.deepEqual(filters, [
    ["visibility", "public"],
    ["status", "published"],
  ]);
  assert.deepEqual(res.projects, []);
  assert.equal(res.error, "Simulated PostgREST error");
});

const url = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";
const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? "";
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY ?? "";
const liveConfigured = Boolean(url && anonKey && serviceKey && !url.includes("your-project-ref"));

test("Live Explore query returns public published Erode House with owner and hides private/unpublished projects", { skip: !liveConfigured }, async () => {
  const admin = createClient(url, serviceKey, { auth: { persistSession: false } });
  const anon = createClient(url, anonKey, { auth: { persistSession: false } });

  const suffix = Date.now();
  const { data: tempUser, error: userErr } = await admin.auth.admin.createUser({
    email: `explore-test-${suffix}@gmail.com`,
    password: "TestPassword!2027",
    email_confirm: true,
    user_metadata: { username: `exp${suffix}`, display_name: "Explore Tester" },
  });
  assert.ifError(userErr);

  try {
    const { data: privProj, error: privErr } = await admin
      .from("projects")
      .insert({
        owner_id: tempUser.user.id,
        name: "Hidden Private Project",
        slug: `priv-${suffix}`,
        visibility: "private",
        status: "published",
      })
      .select("id")
      .single();
    assert.ifError(privErr);

    const { data: draftProj, error: draftErr } = await admin
      .from("projects")
      .insert({
        owner_id: tempUser.user.id,
        name: "Unpublished Draft Project",
        slug: `draft-${suffix}`,
        visibility: "public",
        status: "draft",
      })
      .select("id")
      .single();
    assert.ifError(draftErr);

    const result = await fetchPublicExploreProjects(anon);
    assert.equal(result.error, null);

    const erodeHouse = result.projects.find((p) => p.id === "2b9a4115-7185-4725-b914-f04f063d213a");
    assert.ok(erodeHouse, "Erode House must appear in public published Explore results");
    assert.equal(erodeHouse.name, "Erode House");
    assert.equal(erodeHouse.status, "published");
    assert.ok(erodeHouse.profiles?.username, "Owner username must load");
    assert.ok(erodeHouse.profiles?.display_name, "Owner display_name must load");

    assert.equal(
      result.projects.some((p) => p.id === privProj.id),
      false,
      "Private project must remain hidden"
    );
    assert.equal(
      result.projects.some((p) => p.id === draftProj.id),
      false,
      "Unpublished public project must remain hidden"
    );
  } finally {
    if (tempUser?.user?.id) {
      await admin.auth.admin.deleteUser(tempUser.user.id);
    }
  }
});
