const DEFAULT_CLOUD_SERVER = "https://anime-tcg-arena.jonas-alker1.workers.dev";
const SERVER_URL_KEY = "anime_tcg_server_url_v1";

export function isDesktopApp(): boolean {
  if (typeof window === "undefined") return false;
  return (
    window.location.protocol === "file:" ||
    Boolean((window as unknown as { electronAPI?: { isDesktop?: boolean } }).electronAPI?.isDesktop)
  );
}

export function getServerOrigin(): string {
  if (!isDesktopApp()) return "";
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
