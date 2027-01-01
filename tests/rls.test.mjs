import test from "node:test";
import assert from "node:assert/strict";
import { createClient } from "@supabase/supabase-js";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

const configured = Boolean(url && anonKey && serviceKey && !url.includes("your-project-ref"));

test("RLS isolates private projects between two separate users", { skip: !configured }, async () => {
  const admin = createClient(url, serviceKey, { auth: { persistSession: false } });
  const suffix = Date.now();
  const emailA = `rls-a-${suffix}@example.com`;
  const emailB = `rls-b-${suffix}@example.com`;
  const password = "TestPassword!2027";

  const { data: uA, error: eA } = await admin.auth.admin.createUser({ email: emailA, password, email_confirm: true });
  assert.ifError(eA);
  const { data: uB, error: eB } = await admin.auth.admin.createUser({ email: emailB, password, email_confirm: true });
  assert.ifError(eB);

  try {
    const clientA = createClient(url, anonKey, { auth: { persistSession: false } });
    const clientB = createClient(url, anonKey, { auth: { persistSession: false } });
    await clientA.auth.signInWithPassword({ email: emailA, password });
    await clientB.auth.signInWithPassword({ email: emailB, password });

    const { data: privProj, error: insErr } = await clientA
      .from("projects")
      .insert({ owner_id: uA.user.id, name: "Private House", slug: `priv-${suffix}`, visibility: "private" })
      .select()
      .single();
    assert.ifError(insErr);

    const { data: bReads } = await clientB.from("projects").select("*").eq("id", privProj.id);
    assert.equal(bReads.length, 0, "User B must not read User A private project");

    const { data: bUpdates } = await clientB.from("projects").update({ name: "Hacked" }).eq("id", privProj.id).select();
    assert.equal(bUpdates.length, 0, "User B must not update User A project");

    const { data: bDeletes } = await clientB.from("projects").delete().eq("id", privProj.id).select();
    assert.equal(bDeletes.length, 0, "User B must not delete User A project");
  } finally {
    await admin.auth.admin.deleteUser(uA.user.id);
    await admin.auth.admin.deleteUser(uB.user.id);
  }
});
