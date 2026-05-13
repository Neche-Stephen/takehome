import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  transpilePackages: ["@app/shared"],
  images: {
    remotePatterns: [
      { protocol: "https", hostname: "cdn-files.eu.placewise.com" },
      { protocol: "https", hostname: "cdn-files.placewise.com" },
      { protocol: "https", hostname: "**.thepromenadeshopsatbriargate.com" },
    ],
  },
};

export default nextConfig;
