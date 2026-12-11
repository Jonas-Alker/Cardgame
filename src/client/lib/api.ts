import { APP_VERSION, BUILD_ID } from "../../shared/version";
import type { DeckList } from "../../shared/types";

const DEFAULT_CLOUD_SERVER = "https://anime-tcg-arena.jonas-alker1.workers.dev";
const SERVER_URL_KEY = "anime_tcg_server_url_v1";

export interface LanStatus {
  running: boolean;
  port: number | null;
  ips: string[];
  primaryUrl: string | null;
  localUrl: string | null;
}

export interface ElectronAPI {
  isDesktop?: boolean;
  platform?: string;
  shellVersion?: string;
  reloadFresh?: () => Promise<boolean>;
  navigateTo?: (url: string) => Promise<boolean>;
  openExternal?: (url: string) => Promise<void>;
  loadLocalDecks?: () => Promise<{ ok: boolean; decks: DeckList[] | null; filePath?: string; error?: string }>;
  saveLocalDecks?: (decks: DeckList[]) => Promise<{ ok: boolean; filePath?: string; error?: string }>;
  openDecksFolder?: () => Promise<boolean>;
  startLanHost?: (port?: number) => Promise<LanStatus & { ok: boolean; error?: string }>;
  stopLanHost?: () => Promise<{ ok: boolean; error?: string }>;
  getLanStatus?: () => Promise<LanStatus>;
}

export function isLanOrigin(): boolean {
  if (typeof window === "undefined") return false;
  const h = window.location.hostname;
  return (
    h === "127.0.0.1" ||
    h === "localhost" ||
    h.startsWith("192.168.") ||
    h.startsWith("10.") ||
    /^172\.(1[6-9]|2\d|3[01])\./.test(h)
  );
}

export function normalizeLanHostUrl(raw: string): string | null {
  const cleaned = raw.trim().replace(/\/+$/, "");
  if (!cleaned) return null;
  const withProto = /^https?:\/\//i.test(cleaned) ? cleaned : `http://${cleaned}`;
  try {
    const u = new URL(withProto);
    if (!u.port && u.protocol === "http:") {
      u.port = "8787";
    }
    return u.origin;
  } catch {
    return null;
  }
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

export function shareRoomUrl(roomCode: string, explicitOrigin?: string | null): string {
  const origin = explicitOrigin || getServerOrigin() || window.location.origin;
  return `${origin.replace(/\/+$/, "")}/?room=${roomCode}`;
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
