import { createHash } from "node:crypto";
import fs from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import * as esbuild from "esbuild";
import * as THREE from "three";

const require = createRequire(import.meta.url);

function getThreePackageRoot(): string {
  try {
    return path.dirname(require.resolve("three/package.json"));
  } catch {
    return path.resolve(process.cwd(), "node_modules", "three");
  }
}
import type { SourceFileMap } from "../github/source-client.ts";
import { validateHouseEntrySource } from "./entry-contract.ts";

const MAX_BUNDLE_BYTES = 5 * 1024 * 1024;

export interface BundledHouseModule {
  code: string;
  sha256: string;
  bytes: number;
  entryPath: string;
}

function normalizePosix(p: string): string {
  return path.posix.normalize(p).replace(/^\/+/, "");
}

function resolveInSourceMap(files: SourceFileMap, candidatePath: string): string | null {
  const clean = normalizePosix(candidatePath);
  if (clean.includes("..")) return null;

  const tryList = [
    clean,
    `${clean}.ts`,
    `${clean}.tsx`,
    `${clean}.js`,
    `${clean}.mjs`,
    `${clean}/index.ts`,
    `${clean}/index.tsx`,
    `${clean}/index.js`,
  ];

  for (const item of tryList) {
    if (files[item] !== undefined) return item;
  }
  return null;
}

function extractViteRootAliases(files: SourceFileMap): Array<{ prefix: string; target: string }> {
  const aliases: Array<{ prefix: string; target: string }> = [
    { prefix: "/house/scene/", target: "scene/" },
    { prefix: "/project/", target: "rooms/living-room/" },
    { prefix: "/bedroom/", target: "rooms/bedroom/" },
    { prefix: "/rooms/", target: "rooms/" },
    { prefix: "/runtime/", target: "runtime/" },
    { prefix: "@/", target: "src/" },
  ];

  const viteCfg = files["vite.config.ts"] ?? files["vite.config.js"] ?? "";
  if (viteCfg) {
    const regex = /find:\s*\/\^\\\/([^/]+)\\\/\(\.\*\)\/[^,]*replacement:\s*`[^`]*?resolve\([^,]+,\s*["']([^"']+)["']\)\}\/\$1`/g;
    let m: RegExpExecArray | null;
    while ((m = regex.exec(viteCfg)) !== null) {
      const prefix = `/${m[1].replace(/\\\//g, "/")}/`;
      const target = `${m[2].replace(/^\/+|\/+$/g, "")}/`;
      if (!aliases.some((a) => a.prefix === prefix)) {
        aliases.unshift({ prefix, target });
      }
    }
  }
  return aliases;
}

function buildThreeGlobalShim(): string {
  const validExports = Object.keys(THREE).filter(
    (k) => /^[A-Za-z_$][A-Za-z0-9_$]*$/.test(k) && k !== "default"
  );
  return `
    const THREE = globalThis.__A3JS_THREE__;
    if (!THREE) {
      throw new Error("A3JS shared Three.js runtime is not initialized.");
    }
    export default THREE;
    export const {
      ${validExports.join(",\n      ")}
    } = THREE;
  `;
}

/**
 * Bundles a developer's `a3js-world/entry.ts` from an in-memory GitHub source map
 * into a self-contained browser ESM module without executing any untrusted code on the server.
 */
export async function bundleHouseSourceModule(
  files: SourceFileMap,
  preferredEntryPath = "a3js-world/entry.ts"
): Promise<BundledHouseModule> {
  const entryCheck = validateHouseEntrySource(files, preferredEntryPath);
  if (!entryCheck.ok) {
    throw new Error(entryCheck.error);
  }

  const aliases = extractViteRootAliases(files);

  const virtualPlugin: esbuild.Plugin = {
    name: "a3js-virtual-fs",
    setup(build) {
      build.onResolve({ filter: /^three$/ }, () => ({
        path: "three",
        namespace: "a3js-three-shim",
      }));

      build.onResolve({ filter: /^three\/(examples\/jsm|addons)\/.+$/ }, (args) => {
        if (args.path.includes("..")) {
          return { errors: [{ text: `Unsafe Three.js addon path '${args.path}'.` }] };
        }
        const threeRoot = getThreePackageRoot();
        const jsmRoot = path.join(threeRoot, "examples", "jsm");
        const relSubpath = args.path.startsWith("three/addons/")
          ? args.path.slice("three/addons/".length)
          : args.path.slice("three/examples/jsm/".length);
        const resolved = path.resolve(jsmRoot, relSubpath);
        const withJs = resolved.endsWith(".js") ? resolved : `${resolved}.js`;
        const finalPath = fs.existsSync(resolved) ? resolved : withJs;
        if (!finalPath.startsWith(jsmRoot + path.sep) || !fs.existsSync(finalPath)) {
          return { errors: [{ text: `Three.js addon not found: '${args.path}'.` }] };
        }
        return { path: finalPath };
      });

      build.onLoad({ filter: /.*/, namespace: "a3js-three-shim" }, () => ({
        contents: buildThreeGlobalShim(),
        loader: "js",
      }));

      build.onResolve({ filter: /.*/ }, (args) => {
        if (args.kind === "entry-point") {
          return { path: entryCheck.entryPath, namespace: "a3js-vfs" };
        }

        // Handle relative imports
        if (args.path.startsWith("./") || args.path.startsWith("../")) {
          const importerDir = args.importer ? path.posix.dirname(args.importer) : "";
          const joined = path.posix.join(importerDir, args.path);
          const resolved = resolveInSourceMap(files, joined);
          if (!resolved) {
            return {
              errors: [{ text: `Unresolved relative import '${args.path}' from '${args.importer}'.` }],
            };
          }
          return { path: resolved, namespace: "a3js-vfs" };
        }

        // Handle root-relative or Vite-style aliases (e.g. /rooms/..., /house/scene/...)
        for (const alias of aliases) {
          if (args.path.startsWith(alias.prefix)) {
            const mapped = alias.target + args.path.slice(alias.prefix.length);
            const resolved = resolveInSourceMap(files, mapped);
            if (!resolved) {
              return {
                errors: [{ text: `Unresolved aliased import '${args.path}' (mapped to '${mapped}').` }],
              };
            }
            return { path: resolved, namespace: "a3js-vfs" };
          }
        }

        if (args.path.startsWith("/")) {
          const resolved = resolveInSourceMap(files, args.path);
          if (resolved) return { path: resolved, namespace: "a3js-vfs" };
        }

        return {
          errors: [
            {
              text: `Disallowed external dependency '${args.path}'. Only 'three' and local repository imports are permitted in A3JS Open World modules.`,
            },
          ],
        };
      });

      build.onLoad({ filter: /.*/, namespace: "a3js-vfs" }, (args) => {
        const contents = files[args.path];
        if (contents === undefined) {
          return { errors: [{ text: `Source file not found: ${args.path}` }] };
        }
        const ext = path.posix.extname(args.path).toLowerCase();
        const loader: esbuild.Loader =
          ext === ".tsx"
            ? "tsx"
            : ext === ".ts"
              ? "ts"
              : ext === ".json"
                ? "json"
                : "js";
        return { contents, loader };
      });
    },
  };

  const result = await esbuild.build({
    entryPoints: [entryCheck.entryPath],
    bundle: true,
    write: false,
    format: "esm",
    platform: "browser",
    target: "es2022",
    minify: true,
    plugins: [virtualPlugin],
  });

  const outFile = result.outputFiles?.[0];
  if (!outFile) {
    throw new Error("esbuild produced no output bundle.");
  }

  const code = outFile.text;
  const bytes = Buffer.byteLength(code, "utf8");
  if (bytes > MAX_BUNDLE_BYTES) {
    throw new Error(`Bundled module exceeds maximum allowed size (${MAX_BUNDLE_BYTES} bytes).`);
  }

  const sha256 = createHash("sha256").update(code, "utf8").digest("hex");
  return {
    code,
    sha256,
    bytes,
    entryPath: entryCheck.entryPath,
  };
}
