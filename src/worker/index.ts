import { CARD_CATALOG } from "../shared/cards";
import { APP_VERSION, BUILD_ID } from "../shared/version";
import type { DeckList } from "../shared/types";
import { GameRoom } from "./game-room";
import { UserAccount } from "./user-account";

export { GameRoom, UserAccount };

function generateRoomCode(): string {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const bytes = new Uint8Array(6);
  crypto.getRandomValues(bytes);
  let code = "";
  for (let i = 0; i < 6; i++) {
    code += chars[bytes[i] % chars.length];
  }
  return code;
}

function normalizeUsername(raw: string): { display: string; key: string } | null {
  const display = raw.trim();
  if (display.length < 3 || display.length > 24) return null;
  if (!/^[a-zA-Z0-9_\-. ]+$/.test(display)) return null;
  const key = display.toLowerCase().replace(/\s+/g, "_");
  return { display, key };
}

function extractBearerToken(request: Request): { token: string; usernameKey: string } | null {
  const auth = request.headers.get("Authorization") || "";
  if (!auth.startsWith("Bearer ")) return null;
  const token = auth.slice(7).trim();
  const dotIdx = token.indexOf(".");
  if (dotIdx <= 0) return null;
  const usernameKey = token.slice(0, dotIdx);
  if (!/^[a-z0-9_\-.]{3,32}$/.test(usernameKey)) return null;
  return { token, usernameKey };
}

const CORS_HEADERS: Record<string, string> = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, DELETE, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization",
};

function jsonCors(data: unknown, status = 200): Response {
  return Response.json(data, { status, headers: CORS_HEADERS });
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);

    if (url.pathname.startsWith("/api/") && request.method === "OPTIONS") {
      return new Response(null, { status: 204, headers: CORS_HEADERS });
    }

    if (url.pathname === "/api/health") {
      return jsonCors({
        ok: true,
        version: APP_VERSION,
        buildId: BUILD_ID,
        characters: CARD_CATALOG.characters.length,
        items: CARD_CATALOG.items.length,
        banlist: CARD_CATALOG.banlist.length,
      });
    }

    if (url.pathname === "/api/version") {
      return Response.json(
        {
          ok: true,
          version: APP_VERSION,
          buildId: BUILD_ID,
        },
        {
          status: 200,
          headers: {
            ...CORS_HEADERS,
            "Cache-Control": "no-store, no-cache, must-revalidate",
          },
        }
      );
    }

    if (url.pathname === "/api/bug-reports" && request.method === "POST") {
      try {
        const body = (await request.json()) as {
          roomCode?: string;
          appVersion?: string;
          reporter?: string;
          reporterName?: string;
          description?: string;
          phase?: string;
          turnNumber?: number;
          log?: unknown[];
          snapshot?: unknown;
          stateSnapshot?: unknown;
        };
        const desc = String(body.description || "").trim();
        if (desc.length < 3) {
          return jsonCors({ ok: false, error: "Bitte beschreibe den Fehler kurz (mind. 3 Zeichen)." }, 400);
        }
        const stub = env.GAME_ROOM.getByName("__BUG_REPORTS__");
        const saved = await stub.saveBugReport({
          roomCode: body.roomCode || "",
          appVersion: body.appVersion || APP_VERSION,
          reporter: body.reporter || body.reporterName || "Anonym",
          description: desc,
          phase: body.phase || "",
          turnNumber: Number(body.turnNumber || 0),
          logJson: JSON.stringify(Array.isArray(body.log) ? body.log.slice(-250) : []),
          snapshotJson: JSON.stringify(body.snapshot ?? body.stateSnapshot ?? null),
        });
        return jsonCors(saved, 201);
      } catch {
        return jsonCors({ ok: false, error: "Bug-Report konnte nicht gespeichert werden." }, 400);
      }
    }

    if (url.pathname === "/api/bug-reports" && request.method === "GET") {
      const limit = Number(url.searchParams.get("limit") || 30);
      const stub = env.GAME_ROOM.getByName("__BUG_REPORTS__");
      const rawReports = await stub.listBugReports(limit);
      const reports = rawReports.map((r) => ({
        id: r.id,
        createdAt: r.createdAt,
        roomCode: r.roomCode,
        appVersion: r.appVersion,
        reporter: r.reporter,
        description: r.description,
        phase: r.phase,
        turnNumber: r.turnNumber,
        log: JSON.parse(r.logJson || "[]"),
        snapshot: JSON.parse(r.snapshotJson || "null"),
      }));
      return jsonCors({ ok: true, count: reports.length, reports });
    }

    // ==================== PRIVATE USER ACCOUNT & DECK API ====================
    if (url.pathname === "/api/auth/register" && request.method === "POST") {
      try {
        const body = (await request.json()) as { username?: string; password?: string };
        const user = normalizeUsername(body.username || "");
        if (!user) {
          return jsonCors(
            { ok: false, error: "Benutzername muss 3–24 Zeichen haben (Buchstaben, Zahlen, _ - .)." },
            400
          );
        }
        const password = String(body.password || "");
        if (password.length < 4 || password.length > 100) {
          return jsonCors({ ok: false, error: "Passwort/PIN muss mindestens 4 Zeichen lang sein." }, 400);
        }
        const stub = env.USER_ACCOUNT.getByName(user.key);
        const result = await stub.register(user.display, user.key, password);
        return jsonCors(result, result.ok ? 201 : 409);
      } catch {
        return jsonCors({ ok: false, error: "Ungültige Anfrage." }, 400);
      }
    }

    if (url.pathname === "/api/auth/login" && request.method === "POST") {
      try {
        const body = (await request.json()) as { username?: string; password?: string };
        const user = normalizeUsername(body.username || "");
        if (!user || !body.password) {
          return jsonCors({ ok: false, error: "Benutzername und Passwort/PIN angeben." }, 400);
        }
        const stub = env.USER_ACCOUNT.getByName(user.key);
        const result = await stub.login(user.key, String(body.password));
        return jsonCors(result, result.ok ? 200 : 401);
      } catch {
        return jsonCors({ ok: false, error: "Ungültige Anfrage." }, 400);
      }
    }

    if (url.pathname === "/api/auth/me" && request.method === "GET") {
      const auth = extractBearerToken(request);
      if (!auth) return jsonCors({ ok: false, error: "Nicht angemeldet." }, 401);
      const stub = env.USER_ACCOUNT.getByName(auth.usernameKey);
      const result = await stub.me(auth.token);
      return jsonCors(result, result.ok ? 200 : 401);
    }

    if (url.pathname === "/api/auth/logout" && request.method === "POST") {
      const auth = extractBearerToken(request);
      if (auth) {
        const stub = env.USER_ACCOUNT.getByName(auth.usernameKey);
        await stub.logout(auth.token);
      }
      return jsonCors({ ok: true });
    }

    if (url.pathname === "/api/decks" && request.method === "POST") {
      const auth = extractBearerToken(request);
      if (!auth) return jsonCors({ ok: false, error: "Bitte zuerst anmelden." }, 401);
      try {
        const deck = (await request.json()) as DeckList;
        const stub = env.USER_ACCOUNT.getByName(auth.usernameKey);
        const result = await stub.saveDeck(auth.token, deck);
        return jsonCors(result, result.ok ? 200 : 400);
      } catch {
        return jsonCors({ ok: false, error: "Ungültige Deck-Daten." }, 400);
      }
    }

    const deleteDeckMatch = url.pathname.match(/^\/api\/decks\/([^/]+)$/);
    if (deleteDeckMatch && request.method === "DELETE") {
      const auth = extractBearerToken(request);
      if (!auth) return jsonCors({ ok: false, error: "Bitte zuerst anmelden." }, 401);
      const deckId = decodeURIComponent(deleteDeckMatch[1]);
      const stub = env.USER_ACCOUNT.getByName(auth.usernameKey);
      const result = await stub.deleteDeck(auth.token, deckId);
      return jsonCors(result, result.ok ? 200 : 400);
    }

    // ==================== MULTIPLAYER GAME ROOM API ====================
    if (url.pathname === "/api/rooms" && request.method === "POST") {
      let body: { mode?: "online" | "hotseat"; bestOf?: 1 | 3 } = {};
      try {
        body = (await request.json()) as { mode?: "online" | "hotseat"; bestOf?: 1 | 3 };
      } catch {
        // default body
      }
      const roomCode = generateRoomCode();
      const mode = body.mode === "hotseat" ? "hotseat" : "online";
      const bestOf = body.bestOf === 3 ? 3 : 1;
      const stub = env.GAME_ROOM.getByName(roomCode);
      await stub.initRoom(roomCode, mode, bestOf);
      return jsonCors({ roomCode, mode, bestOf });
    }

    const wsMatch = url.pathname.match(/^\/api\/rooms\/([A-Za-z0-9]{4,12})\/ws$/);
    if (wsMatch) {
      const code = wsMatch[1].toUpperCase();
      const stub = env.GAME_ROOM.getByName(code);
      const forwardUrl = new URL(request.url);
      forwardUrl.searchParams.set("code", code);
      return stub.fetch(new Request(forwardUrl.toString(), request));
    }

    const roomInfoMatch = url.pathname.match(/^\/api\/rooms\/([A-Za-z0-9]{4,12})$/);
    if (roomInfoMatch && request.method === "GET") {
      const code = roomInfoMatch[1].toUpperCase();
      const stub = env.GAME_ROOM.getByName(code);
      return stub.fetch(new Request(request.url));
    }

    return env.ASSETS.fetch(request);
  },
} satisfies ExportedHandler<Env>;
