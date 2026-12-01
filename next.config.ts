import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  cacheComponents: true,
  partialPrefetching: true,
  // el motor de recorte (≈15 MB) y el modelo (6 MB) no cambian: que el navegador los guarde
  async headers() {
    const cache = [{ key: "Cache-Control", value: "public, max-age=2592000, stale-while-revalidate=86400" }];
    return [
      { source: "/mediapipe/:path*", headers: cache },
      { source: "/models/:path*", headers: cache },
      { source: "/photos/:path*", headers: cache },
      { source: "/thumbs/:path*", headers: cache },
    ];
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
