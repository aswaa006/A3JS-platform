import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";

export async function GET(
  _request: Request,
  context: { params: Promise<{ houseId: string }> }
) {
  const { houseId } = await context.params;
  const supabase = await createClient();
  if (!supabase) {
    return new NextResponse("// Supabase not configured", {
      status: 503,
      headers: { "Content-Type": "application/javascript; charset=utf-8" },
    });
  }

  // RLS on world_houses ensures only published+public houses (or owner/admin) are readable
  const { data: house, error } = await supabase
    .from("world_houses")
    .select("id, prepared_module_path, prepared_module_code, prepared_module_hash, status")
    .eq("id", houseId)
    .maybeSingle();

  if (error || !house) {
    return new NextResponse("// World house module not found or unauthorized", {
      status: 404,
      headers: { "Content-Type": "application/javascript; charset=utf-8" },
    });
  }

  let moduleCode: string | null = house.prepared_module_code ?? null;

  if (!moduleCode && house.prepared_module_path) {
    const admin = createAdminClient();
    if (admin) {
      const { data: blob } = await admin.storage
        .from("world-modules")
        .download(house.prepared_module_path);
      if (blob) {
        moduleCode = await blob.text();
      }
    }
  }

  if (!moduleCode) {
    return new NextResponse("// Prepared module code unavailable", {
      status: 404,
      headers: { "Content-Type": "application/javascript; charset=utf-8" },
    });
  }

  return new NextResponse(moduleCode, {
    status: 200,
    headers: {
      "Content-Type": "application/javascript; charset=utf-8",
      "X-Content-Type-Options": "nosniff",
      "Cache-Control": house.prepared_module_hash
        ? "public, max-age=31536000, immutable"
        : "no-store",
    },
  });
}
