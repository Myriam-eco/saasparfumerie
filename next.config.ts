import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  experimental: {
    // Dépôt de documents fournisseurs (10 Mo) et import des fichiers de caisse
    serverActions: { bodySizeLimit: "12mb" },
    proxyClientMaxBodySize: "12mb",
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
