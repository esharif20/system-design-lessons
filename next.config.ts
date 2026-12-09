import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // src/content reads content/ from disk with computed paths, which file tracing cannot follow, so
  // ship the folder with every server route.
  outputFileTracingIncludes: { "/**": ["./content/**/*"] },
  cacheComponents: true,
  partialPrefetching: true,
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
