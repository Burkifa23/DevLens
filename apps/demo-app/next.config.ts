import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // The SDK packages ship TypeScript source (their package.json points at src/*.ts),
  // so Next.js must compile them like app code.
  transpilePackages: ["@devlens/sdk-browser", "@devlens/sdk-node", "@devlens/shared"],
  experimental: {
    // Keep source maps for server code so that, with NODE_OPTIONS=--enable-source-maps,
    // error stacks (and so span `source` locations) point at the .ts files, not the bundle.
    serverSourceMaps: true,
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
