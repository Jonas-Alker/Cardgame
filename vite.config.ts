import { execSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { cloudflare } from "@cloudflare/vite-plugin";
import pkg from "./package.json" with { type: "json" };

const buildId = new Date().toISOString().replace(/[-:.TZ]/g, "").slice(0, 14);

function resolveGitSha(): string {
  const envSha =
    process.env.WORKERS_CI_COMMIT_SHA ||
    process.env.CF_PAGES_COMMIT_SHA ||
    process.env.GITHUB_SHA;
  if (envSha) return envSha.slice(0, 7);
  try {
    return execSync("git rev-parse --short HEAD", { stdio: ["ignore", "pipe", "ignore"] })
      .toString()
      .trim()
      .slice(0, 7);
  } catch {
    return buildId.slice(-6);
  }
}

function scanInstalledCardArts(): Record<string, string> {
  const dir = path.resolve(process.cwd(), "public", "cards");
  const map: Record<string, string> = {};
  if (!fs.existsSync(dir)) return map;
  for (const entry of fs.readdirSync(dir)) {
    if (!/\.(png|jpe?g|webp)$/i.test(entry)) continue;
    const base = entry.replace(/\.(png|jpe?g|webp)$/i, "");
    map[base] = entry;
  }
  return map;
}

const gitSha = resolveGitSha();
const installedCardArts = scanInstalledCardArts();

export default defineConfig({
  base: "./",
  define: {
    __APP_VERSION__: JSON.stringify(pkg.version),
    __BUILD_ID__: JSON.stringify(buildId),
    __GIT_SHA__: JSON.stringify(gitSha),
    __INSTALLED_CARD_ARTS__: JSON.stringify(installedCardArts),
  },
  plugins: [react(), tailwindcss(), cloudflare()],
});
