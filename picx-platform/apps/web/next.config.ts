import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  transpilePackages: [
    "@picx/api-types",
    "@picx/design-tokens",
    "@picx/shared-utils",
    "@picx/validation",
  ],
  reactStrictMode: true,
};

export default nextConfig;
