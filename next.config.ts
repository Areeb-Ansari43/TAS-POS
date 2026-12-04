import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Cache Components is left off: it hangs on Cloudflare Workers (OpenNext doesn't support it yet).
  // Every page reads the signed-in user's cookies, so pages render per request anyway.
  // Cloudflare has no Next.js image optimiser; the only images are small brand PNGs.
  images: { unoptimized: true },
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

