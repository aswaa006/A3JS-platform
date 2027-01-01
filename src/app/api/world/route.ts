import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { loadOpenWorldState } from "@/lib/world/registry";

export async function GET() {
  const supabase = await createClient();
  try {
    const state = await loadOpenWorldState(supabase);
    return NextResponse.json(state);
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to load Open World state." },
      { status: 500 }
    );
  }
}
