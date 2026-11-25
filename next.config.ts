import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /* config options here */
  output: "standalone",
  cacheComponents: true,
  partialPrefetching: true,
  serverExternalPackages: ["@electric-sql/pglite"],
  // Standalone 배포에 SQL 마이그레이션 포함 (Postgres 기동 시 적용)
  outputFileTracingIncludes: {
    "/*": ["./migrations/**/*"],
    "/api/*": ["./migrations/**/*"],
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
