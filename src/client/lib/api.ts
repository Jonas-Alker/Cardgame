import { APP_VERSION, BUILD_ID } from "../../shared/version";

const DEFAULT_CLOUD_SERVER = "https://anime-tcg-arena.jonas-alker1.workers.dev";
const SERVER_URL_KEY = "anime_tcg_server_url_v1";

export interface ElectronAPI {
  isDesktop?: boolean;
  platform?: string;
  shellVersion?: string;
  reloadFresh?: () => Promise<boolean>;
  navigateTo?: (url: string) => Promise<boolean>;
  openExternal?: (url: string) => Promise<void>;
}

export function getElectronAPI(): ElectronAPI | null {
  if (typeof window === "undefined") return null;
  return (window as unknown as { electronAPI?: ElectronAPI }).electronAPI ?? null;
}

export function isDesktopApp(): boolean {
  if (typeof window === "undefined") return false;
  return window.location.protocol === "file:" || Boolean(getElectronAPI()?.isDesktop);
}

export function getServerOrigin(): string {
  // When running from http/https (browser OR live-hosted Electron shell), use same-origin
  if (typeof window !== "undefined" && (window.location.protocol === "http:" || window.location.protocol === "https:")) {
    return "";
  }
  const saved = localStorage.getItem(SERVER_URL_KEY)?.trim();
  const base = saved || DEFAULT_CLOUD_SERVER;
  return base.replace(/\/+$/, "");
}

export function setServerOrigin(url: string) {
  const clean = url.trim().replace(/\/+$/, "");
  if (!clean) localStorage.removeItem(SERVER_URL_KEY);
  else localStorage.setItem(SERVER_URL_KEY, clean);
}

export function getDefaultCloudServer(): string {
  return DEFAULT_CLOUD_SERVER;
}

export function apiUrl(path: string): string {
  const origin = getServerOrigin();
  return `${origin}${path}`;
}

export function wsUrl(path: string): string {
  const origin = getServerOrigin();
  if (origin) {
    const u = new URL(origin);
    const proto = u.protocol === "https:" ? "wss:" : "ws:";
    return `${proto}//${u.host}${path}`;
  }
  const proto = window.location.protocol === "https:" ? "wss:" : "ws:";
  return `${proto}//${window.location.host}${path}`;
}

export function shareRoomUrl(roomCode: string): string {
  const origin = getServerOrigin() || window.location.origin;
  return `${origin}/?room=${roomCode}`;
}

export interface UpdateCheckResult {
  hasUpdate: boolean;
  currentVersion: string;
  currentBuildId: string;
  latestVersion: string;
  latestBuildId: string;
}

export async function checkForAppUpdate(): Promise<UpdateCheckResult> {
  const res = await fetch(apiUrl(`/api/version?t=${Date.now()}`), {
    cache: "no-store",
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const data = (await res.json()) as { version?: string; buildId?: string };
  const latestVersion = data.version || APP_VERSION;
  const latestBuildId = data.buildId || BUILD_ID;
  const hasUpdate =
    latestBuildId !== "dev" &&
    BUILD_ID !== "dev" &&
    (latestBuildId !== BUILD_ID || latestVersion !== APP_VERSION);

  return {
    hasUpdate,
    currentVersion: APP_VERSION,
    currentBuildId: BUILD_ID,
    latestVersion,
    latestBuildId,
  };
}

export async function applyAppUpdate(): Promise<void> {
  const electron = getElectronAPI();
  if (electron?.reloadFresh) {
    await electron.reloadFresh();
    return;
  }
  window.location.reload();
}
