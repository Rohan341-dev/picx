import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import type { NextConfig } from "next";

/**
 * Next.js only reads .env from its own directory. picX keeps the canonical
 * environment file at picx-platform/.env — load NEXT_PUBLIC_* values from
 * there as a fallback so `pnpm dev:web` works with the workspace .env.
 */
function loadWorkspaceEnv(): void {
  const envPath = path.resolve(process.cwd(), "../../.env");
  if (!existsSync(envPath)) return;
  for (const line of readFileSync(envPath, "utf8").split("\n")) {
    const match = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)\s*$/);
    if (!match) continue;
    const [, key, rawValue] = match;
    if (key && process.env[key] === undefined && rawValue !== undefined) {
      process.env[key] = rawValue.replace(/^["']|["']$/g, "");
    }
  }
}

loadWorkspaceEnv();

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
