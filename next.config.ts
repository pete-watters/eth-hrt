import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  reactStrictMode: true,
  // Lint runs as its own step (pnpm lint, and the CI workflow), with the flat
  // config in eslint.config.mjs. next build's own lint pass predates that
  // format and would only repeat it.
  eslint: { ignoreDuringBuilds: true },
};

export default nextConfig;
