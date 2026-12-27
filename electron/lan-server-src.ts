import crypto from "node:crypto";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { WebSocket, WebSocketServer } from "ws";
import { applyAction, createInitialGameState, getClientView } from "../src/shared/engine";
import { STARTER_DECKS } from "../src/shared/starter-decks";
import type { GameAction, GameState, PlayerSeat } from "../src/shared/types";

interface ClientSocketMeta {
  ws: WebSocket;
  token: string;
  role: "player" | "spectator";
  seat: PlayerSeat | null;
  hotseatMode: boolean;
}

interface LanRoom {
  code: string;
  state: GameState;
  seatTokens: { 0: string | null; 1: string | null };
  sockets: Set<ClientSocketMeta>;
}

interface ClientMessage {
  type: "ACTION" | "PING" | "SWITCH_HOTSEAT_SEAT";
  action?: GameAction;
  seat?: PlayerSeat;
}

export interface LanServerStatus {
  running: boolean;
  port: number | null;
  ips: string[];
  primaryUrl: string | null;
  localUrl: string | null;
}

const MIME_TYPES: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".mjs": "application/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".svg": "image/svg+xml",
  ".ico": "image/x-icon",
  ".woff2": "font/woff2",
};

function getLanIps(): string[] {
  const nets = os.networkInterfaces();
  const candidates: string[] = [];
  for (const list of Object.values(nets)) {
    if (!list) continue;
    for (const net of list) {
      if (net.family === "IPv4" && !net.internal) {
        candidates.push(net.address);
      }
    }
  }
  // Prefer typical home/office Wi-Fi & Ethernet ranges (192.168.*, 10.*, 172.16-31.*)
  candidates.sort((a, b) => {
    const score = (ip: string) =>
      ip.startsWith("192.168.") ? 0 : ip.startsWith("10.") ? 1 : ip.startsWith("172.") ? 2 : 3;
    return score(a) - score(b);
  });
  return candidates;
}

function generateRoomCode(): string {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let out = "";
  const bytes = crypto.randomBytes(6);
  for (let i = 0; i < 6; i++) {
    out += chars[bytes[i] % chars.length];
  }
  return out;
}

function createRoom(code: string, mode: "online" | "hotseat", bestOf: 1 | 3): LanRoom {
  const state = createInitialGameState(code, mode, bestOf);
  applyAction(state, 0, {
    type: "SET_DECK",
    deck: STARTER_DECKS[0],
    playerName: "Spieler 1",
  });
  applyAction(state, 1, {
    type: "SET_DECK",
    deck: STARTER_DECKS[1],
    playerName: "Spieler 2",
  });
  if (mode === "hotseat") {
    state.players[0].connected = true;
    state.players[1].connected = true;
  }
  return {
    code,
    state,
    seatTokens: { 0: null, 1: null },
    sockets: new Set(),
  };
}

function countRoomSpectators(room: LanRoom): number {
  let count = 0;
  for (const m of room.sockets) {
    if (m.role === "spectator") count++;
  }
  return count;
}

function broadcastRoom(room: LanRoom) {
  const specCount = countRoomSpectators(room);
  for (const meta of room.sockets) {
    if (meta.ws.readyState !== WebSocket.OPEN) continue;
    const viewer = meta.role === "spectator" || meta.seat === null ? "SPECTATOR" : meta.seat;
    try {
      meta.ws.send(
        JSON.stringify({
          type: "STATE",
          state: getClientView(room.state, viewer, specCount),
        })
      );
    } catch {
      // ignore dead socket
    }
  }
}

let activeServer: http.Server | null = null;
let activeWss: WebSocketServer | null = null;
let activePort: number | null = null;
const rooms = new Map<string, LanRoom>();
const lanBugReports: Array<{ id: string; createdAt: number; payload: unknown }> = [];

export function getLanStatus(): LanServerStatus {
  if (!activeServer || activePort === null) {
    return { running: false, port: null, ips: [], primaryUrl: null, localUrl: null };
  }
  const ips = getLanIps();
  const primaryIp = ips[0] ?? "127.0.0.1";
  return {
    running: true,
    port: activePort,
    ips,
    primaryUrl: `http://${primaryIp}:${activePort}`,
    localUrl: `http://127.0.0.1:${activePort}`,
  };
}

export async function stopLanServer(): Promise<void> {
  rooms.clear();
  if (activeWss) {
    for (const client of activeWss.clients) {
      try {
        client.close();
      } catch {
        // ignore
      }
    }
    activeWss.close();
    activeWss = null;
  }
  if (activeServer) {
    await new Promise<void>((resolve) => {
      activeServer!.close(() => resolve());
    });
    activeServer = null;
  }
  activePort = null;
}

export async function startLanServer(opts: {
  port?: number;
  staticDir: string;
  version: string;
}): Promise<LanServerStatus> {
  if (activeServer && activePort !== null) {
    return getLanStatus();
  }

  const desiredPort = opts.port ?? 8787;
  const staticRoot = path.resolve(opts.staticDir);

  const server = http.createServer((req, res) => {
    const reqUrl = new URL(req.url || "/", `http://${req.headers.host || "localhost"}`);
    const pathname = reqUrl.pathname;

    // CORS headers
    res.setHeader("Access-Control-Allow-Origin", "*");
    res.setHeader("Access-Control-Allow-Methods", "GET, POST, PUT, DELETE, OPTIONS");
    res.setHeader("Access-Control-Allow-Headers", "Content-Type, Authorization");

    if (req.method === "OPTIONS") {
      res.writeHead(204);
      res.end();
      return;
    }

    if (pathname === "/api/health") {
      res.writeHead(200, { "Content-Type": "application/json; charset=utf-8" });
      res.end(JSON.stringify({ ok: true, lan: true, version: opts.version, rooms: rooms.size }));
      return;
    }

    if (pathname === "/api/version") {
      res.writeHead(200, {
        "Content-Type": "application/json; charset=utf-8",
        "Cache-Control": "no-store",
      });
      res.end(JSON.stringify({ version: opts.version, buildId: "dev", lan: true }));
      return;
    }

    if (pathname === "/api/lan-info") {
      res.writeHead(200, {
        "Content-Type": "application/json; charset=utf-8",
        "Cache-Control": "no-store",
      });
      res.end(JSON.stringify(getLanStatus()));
      return;
    }

    if (pathname === "/api/rooms" && req.method === "POST") {
      let body = "";
      req.on("data", (chunk) => {
        body += chunk;
        if (body.length > 65536) req.destroy();
      });
      req.on("end", () => {
        let mode: "online" | "hotseat" = "online";
        let bestOf: 1 | 3 = 1;
        try {
          const parsed = JSON.parse(body || "{}") as { mode?: string; bestOf?: number };
          if (parsed.mode === "hotseat") mode = "hotseat";
          if (parsed.bestOf === 3) bestOf = 3;
        } catch {
          // defaults
        }
        let code = generateRoomCode();
        while (rooms.has(code)) code = generateRoomCode();
        rooms.set(code, createRoom(code, mode, bestOf));
        res.writeHead(200, { "Content-Type": "application/json; charset=utf-8" });
        res.end(JSON.stringify({ roomCode: code }));
      });
      return;
    }

    if (pathname === "/api/bug-reports" && req.method === "POST") {
      let body = "";
      req.on("data", (chunk) => {
        body += chunk;
        if (body.length > 262144) req.destroy();
      });
      req.on("end", () => {
        const id = `LAN-BUG-${Date.now().toString(36).toUpperCase()}`;
        try {
          lanBugReports.unshift({ id, createdAt: Date.now(), payload: JSON.parse(body || "{}") });
          if (lanBugReports.length > 50) lanBugReports.length = 50;
        } catch {
          // ignore invalid json
        }
        res.writeHead(200, { "Content-Type": "application/json; charset=utf-8" });
        res.end(JSON.stringify({ ok: true, id }));
      });
      return;
    }

    if (pathname === "/api/bug-reports" && req.method === "GET") {
      res.writeHead(200, { "Content-Type": "application/json; charset=utf-8" });
      res.end(JSON.stringify({ reports: lanBugReports }));
      return;
    }

    if (pathname.startsWith("/api/")) {
      res.writeHead(404, { "Content-Type": "application/json; charset=utf-8" });
      res.end(JSON.stringify({ error: "Im LAN-Modus nicht verfügbar (Cloud-Konto erfordert Online-Server)." }));
      return;
    }

    // Serve static client files from dist/client/ so LAN peers can join via browser too!
    const safeRel = pathname === "/" ? "index.html" : pathname.replace(/^\/+/, "");
    let filePath = path.resolve(staticRoot, safeRel);
    if (!filePath.startsWith(staticRoot) || !fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
      filePath = path.join(staticRoot, "index.html");
    }
    if (!fs.existsSync(filePath)) {
      res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
      res.end("Client assets not found.");
      return;
    }
    const ext = path.extname(filePath).toLowerCase();
    res.writeHead(200, { "Content-Type": MIME_TYPES[ext] || "application/octet-stream" });
    fs.createReadStream(filePath).pipe(res);
  });

  const wss = new WebSocketServer({ noServer: true });

  server.on("upgrade", (request, socket, head) => {
    const reqUrl = new URL(request.url || "/", `http://${request.headers.host || "localhost"}`);
    const match = reqUrl.pathname.match(/^\/api\/rooms\/([A-Za-z0-9]{4,10})\/ws$/);
    if (!match) {
      socket.destroy();
      return;
    }

    const code = match[1].toUpperCase();
    const token = reqUrl.searchParams.get("token") || crypto.randomUUID();
    const playerName = (reqUrl.searchParams.get("name") || "").trim().slice(0, 24);
    const requestedMode = reqUrl.searchParams.get("mode") === "hotseat" ? "hotseat" : "online";
    const wantSpectate = reqUrl.searchParams.get("spectate") === "1";

    let room = rooms.get(code);
    if (!room) {
      if (wantSpectate) {
        socket.write("HTTP/1.1 404 Not Found\r\n\r\nRaum existiert nicht.");
        socket.destroy();
        return;
      }
      room = createRoom(code, requestedMode, 1);
      rooms.set(code, room);
    }

    let role: "player" | "spectator" = "player";
    let assignedSeat: PlayerSeat | null = null;
    if (wantSpectate) {
      role = "spectator";
      assignedSeat = null;
    } else if (room.state.mode === "hotseat") {
      assignedSeat = 0;
      room.state.players[0].connected = true;
      room.state.players[1].connected = true;
      if (playerName) room.state.players[0].name = playerName;
    } else {
      if (room.seatTokens[0] === token) assignedSeat = 0;
      else if (room.seatTokens[1] === token) assignedSeat = 1;
      else if (room.seatTokens[0] === null) {
        room.seatTokens[0] = token;
        assignedSeat = 0;
      } else if (room.seatTokens[1] === null) {
        room.seatTokens[1] = token;
        assignedSeat = 1;
      } else {
        socket.write("HTTP/1.1 409 Conflict\r\n\r\nRaum ist bereits voll (2/2 Spieler).");
        socket.destroy();
        return;
      }
      room.state.players[assignedSeat].connected = true;
      if (playerName) room.state.players[assignedSeat].name = playerName;
    }

    const finalRoom = room;
    const finalRole = role;
    const finalSeat = assignedSeat;

    wss.handleUpgrade(request, socket, head, (ws) => {
      const meta: ClientSocketMeta = {
        ws,
        token,
        role: finalRole,
        seat: finalSeat,
        hotseatMode: finalRoom.state.mode === "hotseat",
      };
      finalRoom.sockets.add(meta);
      broadcastRoom(finalRoom);

      ws.on("message", (raw) => {
        let parsed: ClientMessage;
        try {
          parsed = JSON.parse(String(raw)) as ClientMessage;
        } catch {
          ws.send(JSON.stringify({ type: "ERROR", error: "Ungültiges Nachrichtenformat." }));
          return;
        }

        if (parsed.type === "PING") {
          ws.send(JSON.stringify({ type: "PONG" }));
          return;
        }

        if (meta.role === "spectator" || meta.seat === null) {
          ws.send(JSON.stringify({ type: "ERROR", error: "Zuschauer können keine Spielaktionen ausführen." }));
          return;
        }

        if (
          parsed.type === "SWITCH_HOTSEAT_SEAT" &&
          finalRoom.state.mode === "hotseat" &&
          (parsed.seat === 0 || parsed.seat === 1)
        ) {
          meta.seat = parsed.seat;
          ws.send(
            JSON.stringify({
              type: "STATE",
              state: getClientView(finalRoom.state, meta.seat, countRoomSpectators(finalRoom)),
            })
          );
          return;
        }

        if (parsed.type === "ACTION" && parsed.action) {
          const actingSeat: PlayerSeat =
            finalRoom.state.mode === "hotseat" && (parsed.seat === 0 || parsed.seat === 1)
              ? parsed.seat
              : meta.seat;

          const res = applyAction(finalRoom.state, actingSeat, parsed.action);
          if (!res.ok) {
            ws.send(JSON.stringify({ type: "ERROR", error: res.error || "Aktion nicht erlaubt." }));
            return;
          }

          if (finalRoom.state.mode === "hotseat") {
            if (finalRoom.state.pendingChoice) meta.seat = finalRoom.state.pendingChoice.seat;
            else if (finalRoom.state.phase === "SETUP_STARTER") meta.seat = finalRoom.state.starterChooserSeat;
            else if (finalRoom.state.phase === "SETUP_ATTRIBUTES") meta.seat = finalRoom.state.attributePickerSeat;
            else if (finalRoom.state.prioritySeat !== null) meta.seat = finalRoom.state.prioritySeat;
          }

          broadcastRoom(finalRoom);
        }
      });

      ws.on("close", () => {
        finalRoom.sockets.delete(meta);
        if (meta.role === "spectator" || meta.seat === null) {
          broadcastRoom(finalRoom);
          return;
        }
        if (finalRoom.state.mode !== "hotseat") {
          const stillConnected = Array.from(finalRoom.sockets).some(
            (m) => m.role !== "spectator" && m.seat === meta.seat
          );
          if (!stillConnected) {
            finalRoom.state.players[meta.seat].connected = false;
            broadcastRoom(finalRoom);
          }
        }
      });
    });
  });

  // Try desiredPort, fallback to ephemeral OS port if busy
  const boundPort = await new Promise<number>((resolve, reject) => {
    const onError = (err: NodeJS.ErrnoException) => {
      if (err.code === "EADDRINUSE") {
        server.off("error", onError);
        server.listen(0, "0.0.0.0", () => {
          const addr = server.address();
          resolve(typeof addr === "object" && addr ? addr.port : desiredPort);
        });
      } else {
        reject(err);
      }
    };
    server.once("error", onError);
    server.listen(desiredPort, "0.0.0.0", () => {
      server.off("error", onError);
      const addr = server.address();
      resolve(typeof addr === "object" && addr ? addr.port : desiredPort);
    });
  });

  activeServer = server;
  activeWss = wss;
  activePort = boundPort;
  return getLanStatus();
}
