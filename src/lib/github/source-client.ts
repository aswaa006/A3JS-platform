import { gunzipSync } from "node:zlib";
import { fetchInstallationToken } from "./app-client.ts";

export interface SourceFileMap {
  [repoRelPath: string]: string;
}

const ALLOWED_EXTENSIONS = new Set([".ts", ".tsx", ".js", ".mjs", ".cjs", ".json"]);
const MAX_TOTAL_BYTES = 25 * 1024 * 1024;
const MAX_FILE_COUNT = 1500;

function hasAllowedExtension(filePath: string): boolean {
  const idx = filePath.lastIndexOf(".");
  if (idx === -1) return false;
  return ALLOWED_EXTENSIONS.has(filePath.slice(idx).toLowerCase());
}

/**
 * Pure in-memory POSIX USTAR tar extractor (zero disk writes, zero shell commands).
 * Strips the top-level GitHub archive directory and filters to safe source files.
 */
export function extractSourceFilesFromTarGz(tarGzBuffer: Buffer): {
  files: SourceFileMap;
  totalBytes: number;
} {
  const tarBuf = gunzipSync(tarGzBuffer);
  const files: SourceFileMap = {};
  let totalBytes = 0;
  let fileCount = 0;
  let offset = 0;

  while (offset + 512 <= tarBuf.length) {
    const header = tarBuf.subarray(offset, offset + 512);
    // Two consecutive zero blocks mark end of archive
    if (header.every((b) => b === 0)) break;

    const nameRaw = header.subarray(0, 100).toString("utf8").replace(/\0.*$/, "");
    const prefixRaw = header.subarray(345, 500).toString("utf8").replace(/\0.*$/, "");
    const fullPath = prefixRaw ? `${prefixRaw}/${nameRaw}` : nameRaw;

    const sizeOctal = header.subarray(124, 136).toString("utf8").replace(/\0.*$/, "").trim();
    const size = parseInt(sizeOctal || "0", 8) || 0;
    const typeFlag = String.fromCharCode(header[156] || 48);

    offset += 512;
    const dataBlocks = Math.ceil(size / 512) * 512;

    if ((typeFlag === "0" || typeFlag === "\0") && size > 0) {
      // Strip top-level GitHub tarball directory (e.g. "aswaa006-erhouse-1cb6f18/")
      const slashIdx = fullPath.indexOf("/");
      const relPath = slashIdx >= 0 ? fullPath.slice(slashIdx + 1) : fullPath;

      if (
        relPath &&
        !relPath.includes("..") &&
        !relPath.startsWith("/") &&
        !relPath.startsWith("node_modules/") &&
        !relPath.startsWith(".git/") &&
        !relPath.startsWith("dist/") &&
        hasAllowedExtension(relPath)
      ) {
        fileCount += 1;
        totalBytes += size;
        if (fileCount > MAX_FILE_COUNT) {
          throw new Error(`Repository exceeds maximum source file limit (${MAX_FILE_COUNT}).`);
        }
        if (totalBytes > MAX_TOTAL_BYTES) {
          throw new Error(`Repository source exceeds maximum size limit (${MAX_TOTAL_BYTES} bytes).`);
        }
        files[relPath] = tarBuf.subarray(offset, offset + size).toString("utf8");
      }
    }

    offset += dataBlocks;
  }

  return { files, totalBytes };
}

export async function fetchCommitSourceFiles(params: {
  installationId: number;
  repoFullName: string;
  commitSha: string;
}): Promise<{ files: SourceFileMap; totalBytes: number; commitSha: string }> {
  if (!/^[a-fA-F0-9]{7,40}$/.test(params.commitSha)) {
    throw new Error("Invalid commit SHA format.");
  }

  const token = await fetchInstallationToken(params.installationId);
  const tarballUrl = `https://api.github.com/repos/${params.repoFullName}/tarball/${encodeURIComponent(
    params.commitSha
  )}`;

  const res = await fetch(tarballUrl, {
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: "application/vnd.github+json",
      "User-Agent": "A3JS-Platform",
    },
  });

  if (!res.ok) {
    throw new Error(`Failed to fetch repository tarball (${res.status}) for ${params.repoFullName}@${params.commitSha}.`);
  }

  const buf = Buffer.from(await res.arrayBuffer());
  const extracted = extractSourceFilesFromTarGz(buf);
  return {
    files: extracted.files,
    totalBytes: extracted.totalBytes,
    commitSha: params.commitSha,
  };
}
