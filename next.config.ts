import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // 生产部署用 standalone 产物：服务器无需 npm install，镜像更小
  output: "standalone",
  serverExternalPackages: ["pg"],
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
