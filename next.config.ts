import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  reactStrictMode: true,
  serverExternalPackages: ["esbuild"],
  outputFileTracingIncludes: {
    "/api/projects/[id]/world": ["./node_modules/three/examples/jsm/**/*"],
  },
};

export default nextConfig;
