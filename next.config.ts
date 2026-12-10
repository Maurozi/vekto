import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  serverExternalPackages: ["svgo", "isomorphic-dompurify"],
  images: {
    unoptimized: true,
  },
};

export default nextConfig;
