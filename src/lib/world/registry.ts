import type { SupabaseClient } from "@supabase/supabase-js";
import type { A3JSScenePackage } from "./scene-package.ts";

export interface WorldConfigRecord {
  id: string;
  slug: string;
  name: string;
  description: string;
  ground_width: number;
  ground_depth: number;
  spawn_x: number;
  spawn_y: number;
  spawn_z: number;
}

export type PlotStatus = "available" | "pending_approval" | "approved" | "occupied" | "unavailable";

export interface WorldPlotRecord {
  id: string;
  world_id: string;
  plot_code: string;
  label: string;
  zone: string;
  pos_x: number;
  pos_y: number;
  pos_z: number;
  rotation_y: number;
  width: number;
  depth: number;
  max_height: number;
  status: PlotStatus;
  assigned_project_id: string | null;
  assigned_owner_id: string | null;
}

export interface WorldHouseRecord {
  id: string;
  world_id: string;
  plot_id: string;
  project_id: string;
  owner_id: string;
  request_id: string;
  title: string;
  developer_username: string;
  standalone_url: string;
  scene_package_version: string;
  scene_package: A3JSScenePackage;
  repo_full_name?: string | null;
  commit_sha?: string | null;
  entry_path?: string | null;
  prepared_module_hash?: string | null;
  prepared_module_bytes?: number | null;
  build_status?: string | null;
  status: "published" | "removed" | "revoked";
  published_at: string;
}

export function isMissingWorldTableError(err: { code?: string; message?: string } | null): boolean {
  if (!err) return false;
  return (
    err.code === "42P01" ||
    err.code === "PGRST205" ||
    Boolean(err.message?.includes("does not exist")) ||
    Boolean(err.message?.includes("Could not find the table"))
  );
}

const FALLBACK_CONFIG: WorldConfigRecord = {
  id: "default-neighbourhood",
  slug: "default-neighbourhood",
  name: "A3JS Neighbourhood",
  description: "Shared interactive 3D neighbourhood where A3JS developers place procedural Three.js houses.",
  ground_width: 160,
  ground_depth: 160,
  spawn_x: 0,
  spawn_y: 0,
  spawn_z: 14,
};

const FALLBACK_PLOTS: WorldPlotRecord[] = [
  ["PLOT-A1", "Maple Street 01", "West Avenue", -36, -18, 0],
  ["PLOT-A2", "Maple Street 02", "West Avenue", -14, -18, 0],
  ["PLOT-A3", "Maple Street 03", "Central Avenue", 14, -18, 0],
  ["PLOT-A4", "Maple Street 04", "East Avenue", 36, -18, 0],
  ["PLOT-B1", "Cedar Lane 01", "West Avenue", -36, 18, Math.PI],
  ["PLOT-B2", "Cedar Lane 02", "West Avenue", -14, 18, Math.PI],
  ["PLOT-B3", "Cedar Lane 03", "Central Avenue", 14, 18, Math.PI],
  ["PLOT-B4", "Cedar Lane 04", "East Avenue", 36, 18, Math.PI],
  ["PLOT-C1", "Parkview 01", "North Crescent", -24, -44, 0],
  ["PLOT-C2", "Parkview 02", "North Crescent", 0, -44, 0],
  ["PLOT-C3", "Parkview 03", "North Crescent", 24, -44, 0],
  ["PLOT-C4", "Southgate 01", "South Boulevard", 24, 44, Math.PI],
].map(([code, label, zone, x, z, rot]) => ({
  id: String(code),
  world_id: "default-neighbourhood",
  plot_code: String(code),
  label: String(label),
  zone: String(zone),
  pos_x: Number(x),
  pos_y: 0,
  pos_z: Number(z),
  rotation_y: Number(rot),
  width: 16,
  depth: 16,
  max_height: 14,
  status: "available" as PlotStatus,
  assigned_project_id: null,
  assigned_owner_id: null,
}));

export async function loadOpenWorldState(supabase: SupabaseClient | null): Promise<{
  config: WorldConfigRecord;
  plots: WorldPlotRecord[];
  houses: WorldHouseRecord[];
  migrationReady: boolean;
}> {
  if (!supabase) {
    return { config: FALLBACK_CONFIG, plots: FALLBACK_PLOTS, houses: [], migrationReady: false };
  }

  const [{ data: cfg, error: cfgErr }, { data: plots, error: plotsErr }, { data: houses, error: housesErr }] =
    await Promise.all([
      supabase.from("world_configs").select("*").eq("slug", "default-neighbourhood").maybeSingle(),
      supabase.from("world_plots").select("*").order("plot_code", { ascending: true }),
      supabase.from("world_houses").select("*").eq("status", "published").order("published_at", { ascending: true }),
    ]);

  if (
    isMissingWorldTableError(cfgErr) ||
    isMissingWorldTableError(plotsErr) ||
    isMissingWorldTableError(housesErr)
  ) {
    return { config: FALLBACK_CONFIG, plots: FALLBACK_PLOTS, houses: [], migrationReady: false };
  }

  if (cfgErr) throw new Error(cfgErr.message);
  if (plotsErr) throw new Error(plotsErr.message);
  if (housesErr) throw new Error(housesErr.message);

  return {
    config: (cfg as WorldConfigRecord | null) ?? FALLBACK_CONFIG,
    plots: ((plots as WorldPlotRecord[] | null) ?? []).map((p) => ({
      ...p,
      pos_x: Number(p.pos_x),
      pos_y: Number(p.pos_y),
      pos_z: Number(p.pos_z),
      rotation_y: Number(p.rotation_y),
      width: Number(p.width),
      depth: Number(p.depth),
      max_height: Number(p.max_height),
    })),
    houses: ((houses as Array<WorldHouseRecord & { prepared_module_code?: unknown; previous_module_code?: unknown }> | null) ?? []).map(
      ({ prepared_module_code: _pmc, previous_module_code: _prev, ...rest }) => rest
    ),
    migrationReady: true,
  };
}
