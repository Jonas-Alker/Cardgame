import { CARD_CATALOG } from "../shared/cards";
import {
  CARD_UPLOAD_MAX_FILE_BYTES,
  CARD_UPLOAD_MAX_TOTAL_BYTES,
  canAccessCardUploads,
  guessUploadMimeType,
  isAllowedCardUploadFilename,
  sanitizeRelativePath,
} from "../shared/upload-access";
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

function extractBearerToken(request: Request, url?: URL): { token: string; usernameKey: string } | null {
  const auth = request.headers.get("Authorization") || "";
  let token = "";
  if (auth.startsWith("Bearer ")) {
    token = auth.slice(7).trim();
  } else if (url) {
    token = (url.searchParams.get("token") || "").trim();
  }
  if (!token) return null;
  const dotIdx = token.indexOf(".");
  if (dotIdx <= 0) return null;
  const usernameKey = token.slice(0, dotIdx);
  if (!/^[a-z0-9_\-.]{3,32}$/.test(usernameKey)) return null;
  return { token, usernameKey };
}

async function verifyCardUploaderAuth(
  request: Request,
  url: URL,
  env: Env
): Promise<{ ok: true; username: string } | { ok: false; response: Response }> {
  const auth = extractBearerToken(request, url);
  if (!auth) {
    return { ok: false, response: jsonCors({ ok: false, error: "Bitte zuerst anmelden." }, 401) };
  }
  const stub = env.USER_ACCOUNT.getByName(auth.usernameKey);
  const me = await stub.me(auth.token);
  if (!me.ok) {
    return { ok: false, response: jsonCors({ ok: false, error: me.error || "Sitzung ungültig." }, 401) };
  }
  if (!canAccessCardUploads(me.username)) {
    return {
      ok: false,
      response: jsonCors({ ok: false, error: "Zugriff verweigert (nur für RedRacer & Jonas)." }, 403),
    };
  }
  return { ok: true, username: me.username };
}

let uploadsSchemaChecked = false;
async function ensureUploadsSchema(db: D1Database) {
  if (uploadsSchemaChecked) return;
  await db.batch([
    db.prepare(`
      CREATE TABLE IF NOT EXISTS card_uploads (
        id TEXT PRIMARY KEY,
        filename TEXT NOT NULL,
        relative_path TEXT NOT NULL,
        mime_type TEXT NOT NULL,
        size_bytes INTEGER NOT NULL,
        chunk_count INTEGER NOT NULL,
        uploaded_by TEXT NOT NULL,
        created_at INTEGER NOT NULL
      )
    `),
    db.prepare(`
      CREATE TABLE IF NOT EXISTS card_upload_chunks (
        upload_id TEXT NOT NULL,
        chunk_index INTEGER NOT NULL,
        data_base64 TEXT NOT NULL,
        PRIMARY KEY (upload_id, chunk_index),
        FOREIGN KEY (upload_id) REFERENCES card_uploads(id) ON DELETE CASCADE
      )
    `),
  ]);
  uploadsSchemaChecked = true;
}

function normalizeEmail(raw: string): string | null {
  const email = raw.trim().toLowerCase();
  if (!email) return "";
  if (email.length > 120) return null;
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) return null;
  return email;
}

function maskEmail(email: string): string {
  const [local, domain] = email.split("@");
  if (!local || !domain) return "***";
  const prefix = local.length <= 2 ? local[0] : local.slice(0, 2);
  return `${prefix}***@${domain}`;
}

async function sendResetEmail(
  env: Env,
  toEmail: string,
  username: string,
  code: string
): Promise<{ ok: true } | { ok: false; error: string }> {
  const safeUser = username.replace(/[<>&"]/g, "");
  const subject = "Anime TCG Arena – Dein Passwort-Reset-Code";
  const textContent = `Hallo ${username},\n\ndein 6-stelliger Passwort-Reset-Code für Anime TCG Arena lautet:\n\n${code}\n\nDer Code ist 15 Minuten gültig. Falls du keinen Reset angefordert hast, kannst du diese E-Mail einfach ignorieren.`;
  const htmlContent = `
        <div style="font-family:Arial,sans-serif;max-width:480px;margin:0 auto;padding:24px;background:#0f172a;color:#e2e8f0;border-radius:16px;">
          <h2 style="margin:0 0 8px;color:#fff;">Anime TCG Arena</h2>
          <p style="margin:0 0 16px;color:#94a3b8;font-size:14px;">Hallo <strong>${safeUser}</strong>, hier ist dein Code zum Zurücksetzen deines Passworts:</p>
          <div style="font-size:32px;font-weight:900;letter-spacing:8px;text-align:center;padding:16px;background:#1e293b;border:1px solid #6366f1;border-radius:12px;color:#a5b4fc;margin:16px 0;">
            ${code}
          </div>
          <p style="margin:12px 0 0;color:#94a3b8;font-size:12px;">Dieser Code ist <strong>15 Minuten</strong> gültig. Falls du keinen Passwort-Reset angefordert hast, ignoriere diese Nachricht einfach.</p>
        </div>
      `;

  // Primary: Google Apps Script Mail Webhook (sends directly via Google Gmail with genuine SPF/DKIM!)
  const webhookUrl = (env.MAIL_WEBHOOK_URL || "").trim();
  const webhookSecret = (env.MAIL_WEBHOOK_SECRET || "").trim();
  if (webhookUrl) {
    try {
      const res = await fetch(webhookUrl, {
        method: "POST",
        redirect: "follow",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          secret: webhookSecret,
          to: toEmail,
          username,
          subject,
          text: textContent,
          html: htmlContent,
        }),
      });
      const rawText = await res.text().catch(() => "");
      if (!res.ok) {
        return {
          ok: false,
          error: `Mail-Versand fehlgeschlagen (HTTP ${res.status}): ${rawText.slice(0, 140)}`,
        };
      }
      try {
        const parsed = JSON.parse(rawText) as { ok?: boolean; error?: string };
        if (parsed && parsed.ok === false) {
          return { ok: false, error: parsed.error || "Mail-Skript hat Versand abgelehnt." };
        }
      } catch {
        // Non-JSON 200 OK response from Apps Script -> treat as success unless HTML login page
        if (rawText.includes("ServiceLogin") || rawText.includes("accounts.google.com")) {
          return {
            ok: false,
            error: "Google Apps Script Web-App ist nicht öffentlich freigegeben (Zugriff muss auf 'Jeder' stehen).",
          };
        }
      }
      return { ok: true };
    } catch {
      return { ok: false, error: "Mail-Webhook nicht erreichbar." };
    }
  }

  // Optional Fallback: Brevo API (if custom domain is configured)
  const apiKey = (env.BREVO_API_KEY || "").trim();
  const senderEmail = (env.BREVO_SENDER_EMAIL || "").trim();
  const senderName = (env.BREVO_SENDER_NAME || "Anime TCG Arena").trim();
  if (!apiKey || !senderEmail) {
    return {
      ok: false,
      error: "E-Mail-Versand ist auf dem Server noch nicht konfiguriert (MAIL_WEBHOOK_URL fehlt).",
    };
  }

  const res = await fetch("https://api.brevo.com/v3/smtp/email", {
    method: "POST",
    headers: {
      "api-key": apiKey,
      "Content-Type": "application/json",
      Accept: "application/json",
    },
    body: JSON.stringify({
      sender: { name: senderName, email: senderEmail },
      to: [{ email: toEmail, name: username }],
      subject,
      textContent,
      htmlContent,
    }),
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => "");
    return {
      ok: false,
      error: `E-Mail-Versand fehlgeschlagen (${res.status}): ${errText.slice(0, 140)}`,
    };
  }
  return { ok: true };
}

function base64ToBytes(b64: string): Uint8Array {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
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
        const body = (await request.json()) as { username?: string; password?: string; email?: string };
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
        const email = normalizeEmail(String(body.email || ""));
        if (email === null) {
          return jsonCors({ ok: false, error: "Ungültige E-Mail-Adresse." }, 400);
        }
        const stub = env.USER_ACCOUNT.getByName(user.key);
        const result = await stub.register(user.display, user.key, password, email);
        if (result.ok && email) {
          await env.USER_ACCOUNT.getByName("__EMAIL_INDEX__").setEmailIndex(email, user.key);
        }
        return jsonCors(result, result.ok ? 201 : 409);
      } catch {
        return jsonCors({ ok: false, error: "Ungültige Anfrage." }, 400);
      }
    }

    if (url.pathname === "/api/auth/email" && request.method === "POST") {
      const auth = extractBearerToken(request);
      if (!auth) return jsonCors({ ok: false, error: "Bitte zuerst anmelden." }, 401);
      try {
        const body = (await request.json()) as { email?: string };
        const email = normalizeEmail(String(body.email || ""));
        if (email === null) {
          return jsonCors({ ok: false, error: "Bitte eine gültige E-Mail-Adresse eingeben (oder leer lassen zum Entfernen)." }, 400);
        }
        const stub = env.USER_ACCOUNT.getByName(auth.usernameKey);
        const result = await stub.setEmail(auth.token, email);
        if (result.ok) {
          await env.USER_ACCOUNT.getByName("__EMAIL_INDEX__").setEmailIndex(
            result.email,
            auth.usernameKey,
            result.previousEmail
          );
        }
        return jsonCors(result, result.ok ? 200 : 401);
      } catch {
        return jsonCors({ ok: false, error: "Ungültige Anfrage." }, 400);
      }
    }

    if (url.pathname === "/api/auth/avatar" && request.method === "POST") {
      const auth = extractBearerToken(request);
      if (!auth) return jsonCors({ ok: false, error: "Bitte zuerst anmelden." }, 401);
      try {
        const body = (await request.json()) as { avatar?: string };
        const stub = env.USER_ACCOUNT.getByName(auth.usernameKey);
        const result = await stub.setAvatar(auth.token, String(body.avatar || ""));
        return jsonCors(result, result.ok ? 200 : 400);
      } catch {
        return jsonCors({ ok: false, error: "Ungültiges Profilbild." }, 400);
      }
    }

    if (url.pathname === "/api/auth/change-password" && request.method === "POST") {
      const auth = extractBearerToken(request);
      if (!auth) return jsonCors({ ok: false, error: "Bitte zuerst anmelden." }, 401);
      try {
        const body = (await request.json()) as { currentPassword?: string; newPassword?: string };
        const currentPassword = String(body.currentPassword || "");
        const newPassword = String(body.newPassword || "");
        if (!currentPassword) {
          return jsonCors({ ok: false, error: "Bitte aktuelles Passwort eingeben." }, 400);
        }
        if (newPassword.length < 4 || newPassword.length > 100) {
          return jsonCors({ ok: false, error: "Neues Passwort/PIN muss mindestens 4 Zeichen lang sein." }, 400);
        }
        const stub = env.USER_ACCOUNT.getByName(auth.usernameKey);
        const result = await stub.changePassword(auth.token, auth.usernameKey, currentPassword, newPassword);
        return jsonCors(result, result.ok ? 200 : 400);
      } catch {
        return jsonCors({ ok: false, error: "Ungültige Anfrage." }, 400);
      }
    }

    if (url.pathname === "/api/auth/forgot-password" && request.method === "POST") {
      try {
        const body = (await request.json()) as { username?: string; identifier?: string };
        const raw = String(body.identifier || body.username || "").trim();
        let usernameKey: string | null = null;
        if (raw.includes("@")) {
          const email = normalizeEmail(raw);
          if (!email) {
            return jsonCors({ ok: false, error: "Bitte eine gültige E-Mail-Adresse eingeben." }, 400);
          }
          usernameKey = await env.USER_ACCOUNT.getByName("__EMAIL_INDEX__").lookupEmailIndex(email);
          if (!usernameKey) {
            return jsonCors(
              { ok: false, error: "Kein Konto mit dieser E-Mail-Adresse gefunden. (Tipp: Falls du die Mail gerade erst gesetzt hast, probiere es einmal mit deinem Benutzernamen.)" },
              404
            );
          }
        } else {
          const user = normalizeUsername(raw);
          if (!user) {
            return jsonCors({ ok: false, error: "Bitte Benutzernamen oder E-Mail-Adresse eingeben." }, 400);
          }
          usernameKey = user.key;
        }
        const stub = env.USER_ACCOUNT.getByName(usernameKey);
        const created = await stub.createPasswordReset();
        if (!created.ok) {
          return jsonCors({ ok: false, error: created.error }, created.status);
        }
        // Keep email index fresh
        if (created.email) {
          await env.USER_ACCOUNT.getByName("__EMAIL_INDEX__").setEmailIndex(created.email, usernameKey);
        }
        const sent = await sendResetEmail(env, created.email, created.username, created.code);
        if (!sent.ok) {
          return jsonCors({ ok: false, error: sent.error }, 502);
        }
        return jsonCors({ ok: true, maskedEmail: maskEmail(created.email) });
      } catch {
        return jsonCors({ ok: false, error: "Passwort-Reset fehlgeschlagen." }, 400);
      }
    }

    if (url.pathname === "/api/auth/reset-password" && request.method === "POST") {
      try {
        const body = (await request.json()) as {
          username?: string;
          identifier?: string;
          code?: string;
          newPassword?: string;
        };
        const raw = String(body.identifier || body.username || "").trim();
        let usernameKey: string | null = null;
        if (raw.includes("@")) {
          const email = normalizeEmail(raw);
          if (!email) return jsonCors({ ok: false, error: "Ungültige E-Mail-Adresse." }, 400);
          usernameKey = await env.USER_ACCOUNT.getByName("__EMAIL_INDEX__").lookupEmailIndex(email);
          if (!usernameKey) return jsonCors({ ok: false, error: "Kein Konto zu dieser E-Mail gefunden." }, 404);
        } else {
          const user = normalizeUsername(raw);
          if (!user) return jsonCors({ ok: false, error: "Ungültiger Benutzername." }, 400);
          usernameKey = user.key;
        }
        const newPassword = String(body.newPassword || "");
        if (newPassword.length < 4 || newPassword.length > 100) {
          return jsonCors({ ok: false, error: "Neues Passwort/PIN muss mindestens 4 Zeichen lang sein." }, 400);
        }
        const stub = env.USER_ACCOUNT.getByName(usernameKey);
        const result = await stub.resetPasswordWithCode(usernameKey, String(body.code || ""), newPassword);
        return jsonCors(result, result.ok ? 200 : 400);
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
        if (result.ok && result.email) {
          await env.USER_ACCOUNT.getByName("__EMAIL_INDEX__").setEmailIndex(result.email, user.key);
        }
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
      if (result.ok && result.email) {
        await env.USER_ACCOUNT.getByName("__EMAIL_INDEX__").setEmailIndex(result.email, auth.usernameKey);
      }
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

    // ==================== SEPARATE D1 CARD ARTWORK UPLOADS (RedRacer & Jonas) ====================
    if (url.pathname === "/api/card-uploads" && request.method === "GET") {
      const gate = await verifyCardUploaderAuth(request, url, env);
      if (!gate.ok) return gate.response;
      await ensureUploadsSchema(env.UPLOADS_DB);

      const listRes = await env.UPLOADS_DB.prepare(
        `SELECT id, filename, relative_path, mime_type, size_bytes, chunk_count, uploaded_by, created_at
         FROM card_uploads
         ORDER BY created_at DESC`
      ).all<{
        id: string;
        filename: string;
        relative_path: string;
        mime_type: string;
        size_bytes: number;
        chunk_count: number;
        uploaded_by: string;
        created_at: number;
      }>();

      const files = (listRes.results || []).map((r) => ({
        id: r.id,
        filename: r.filename,
        relativePath: r.relative_path,
        mimeType: r.mime_type,
        sizeBytes: r.size_bytes,
        chunkCount: r.chunk_count,
        uploadedBy: r.uploaded_by,
        createdAt: r.created_at,
      }));
      const usedBytes = files.reduce((sum, f) => sum + Number(f.sizeBytes || 0), 0);
      return jsonCors({
        ok: true,
        usedBytes,
        maxBytes: CARD_UPLOAD_MAX_TOTAL_BYTES,
        count: files.length,
        files,
      });
    }

    if (url.pathname === "/api/card-uploads/init" && request.method === "POST") {
      const gate = await verifyCardUploaderAuth(request, url, env);
      if (!gate.ok) return gate.response;
      await ensureUploadsSchema(env.UPLOADS_DB);

      try {
        const body = (await request.json()) as {
          filename?: string;
          relativePath?: string;
          mimeType?: string;
          sizeBytes?: number;
          chunkCount?: number;
        };
        const filename = String(body.filename || "").trim().slice(0, 180);
        if (!filename || !isAllowedCardUploadFilename(filename)) {
          return jsonCors(
            { ok: false, error: "Nur PNG, JPG, JPEG, WEBP und PDF sind erlaubt." },
            400
          );
        }
        const sizeBytes = Number(body.sizeBytes || 0);
        const chunkCount = Math.max(1, Math.min(60, Number(body.chunkCount || 1)));
        if (sizeBytes <= 0 || sizeBytes > CARD_UPLOAD_MAX_FILE_BYTES) {
          return jsonCors(
            { ok: false, error: "Datei muss zwischen 1 Byte und 25 MB groß sein." },
            400
          );
        }
        const relativePath = sanitizeRelativePath(String(body.relativePath || filename), filename);
        const mimeType = guessUploadMimeType(filename, body.mimeType);

        // Check total DB storage budget (excluding any existing file with same relativePath we're replacing)
        const existingRow = await env.UPLOADS_DB.prepare(
          "SELECT id, size_bytes FROM card_uploads WHERE relative_path = ?"
        )
          .bind(relativePath)
          .first<{ id: string; size_bytes: number }>();

        const totalRow = await env.UPLOADS_DB.prepare(
          "SELECT COALESCE(SUM(size_bytes), 0) AS total FROM card_uploads"
        ).first<{ total: number }>();

        const currentTotal = Number(totalRow?.total || 0) - Number(existingRow?.size_bytes || 0);
        if (currentTotal + sizeBytes > CARD_UPLOAD_MAX_TOTAL_BYTES) {
          return jsonCors(
            { ok: false, error: "Speicherlimit (480 MB) der Upload-Datenbank erreicht." },
            413
          );
        }

        if (existingRow) {
          await env.UPLOADS_DB.batch([
            env.UPLOADS_DB.prepare("DELETE FROM card_upload_chunks WHERE upload_id = ?").bind(existingRow.id),
            env.UPLOADS_DB.prepare("DELETE FROM card_uploads WHERE id = ?").bind(existingRow.id),
          ]);
        }

        const id = `UP-${Date.now().toString(36).toUpperCase()}-${crypto.randomUUID().slice(0, 6).toUpperCase()}`;
        await env.UPLOADS_DB.prepare(
          `INSERT INTO card_uploads (id, filename, relative_path, mime_type, size_bytes, chunk_count, uploaded_by, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
        )
          .bind(id, filename, relativePath, mimeType, sizeBytes, chunkCount, gate.username, Date.now())
          .run();

        return jsonCors({ ok: true, id, relativePath }, 201);
      } catch {
        return jsonCors({ ok: false, error: "Upload-Initialisierung fehlgeschlagen." }, 400);
      }
    }

    const uploadChunkMatch = url.pathname.match(/^\/api\/card-uploads\/([A-Za-z0-9_-]+)\/chunk$/);
    if (uploadChunkMatch && request.method === "POST") {
      const gate = await verifyCardUploaderAuth(request, url, env);
      if (!gate.ok) return gate.response;
      await ensureUploadsSchema(env.UPLOADS_DB);

      const uploadId = uploadChunkMatch[1];
      try {
        const body = (await request.json()) as { chunkIndex?: number; dataBase64?: string };
        const chunkIndex = Number(body.chunkIndex);
        const dataBase64 = String(body.dataBase64 || "");
        if (!Number.isInteger(chunkIndex) || chunkIndex < 0 || chunkIndex > 60 || !dataBase64) {
          return jsonCors({ ok: false, error: "Ungültiger Datei-Chunk." }, 400);
        }
        if (dataBase64.length > 900_000) {
          return jsonCors({ ok: false, error: "Chunk zu groß (max 512 KB Rohdaten)." }, 413);
        }
        await env.UPLOADS_DB.prepare(
          `INSERT OR REPLACE INTO card_upload_chunks (upload_id, chunk_index, data_base64)
           VALUES (?, ?, ?)`
        )
          .bind(uploadId, chunkIndex, dataBase64)
          .run();
        return jsonCors({ ok: true, uploadId, chunkIndex });
      } catch {
        return jsonCors({ ok: false, error: "Chunk konnte nicht gespeichert werden." }, 400);
      }
    }

    const uploadFileMatch = url.pathname.match(/^\/api\/card-uploads\/([A-Za-z0-9_-]+)\/file$/);
    if (uploadFileMatch && request.method === "GET") {
      const gate = await verifyCardUploaderAuth(request, url, env);
      if (!gate.ok) return gate.response;
      await ensureUploadsSchema(env.UPLOADS_DB);

      const uploadId = uploadFileMatch[1];
      const meta = await env.UPLOADS_DB.prepare(
        "SELECT filename, relative_path, mime_type, size_bytes FROM card_uploads WHERE id = ?"
      )
        .bind(uploadId)
        .first<{ filename: string; relative_path: string; mime_type: string; size_bytes: number }>();

      if (!meta) return jsonCors({ ok: false, error: "Datei nicht gefunden." }, 404);

      const chunksRes = await env.UPLOADS_DB.prepare(
        "SELECT data_base64 FROM card_upload_chunks WHERE upload_id = ? ORDER BY chunk_index ASC"
      )
        .bind(uploadId)
        .all<{ data_base64: string }>();

      const parts = (chunksRes.results || []).map((c) => base64ToBytes(c.data_base64));
      const totalLen = parts.reduce((sum, p) => sum + p.byteLength, 0);
      const merged = new Uint8Array(totalLen);
      let offset = 0;
      for (const p of parts) {
        merged.set(p, offset);
        offset += p.byteLength;
      }

      const download = url.searchParams.get("download") === "1";
      const safeName = meta.filename.replace(/["\r\n]/g, "_");
      return new Response(merged, {
        status: 200,
        headers: {
          ...CORS_HEADERS,
          "Content-Type": meta.mime_type || "application/octet-stream",
          "Content-Disposition": `${download ? "attachment" : "inline"}; filename="${safeName}"`,
          "Cache-Control": "private, max-age=300",
        },
      });
    }

    const deleteUploadMatch = url.pathname.match(/^\/api\/card-uploads\/([A-Za-z0-9_-]+)$/);
    if (deleteUploadMatch && request.method === "DELETE") {
      const gate = await verifyCardUploaderAuth(request, url, env);
      if (!gate.ok) return gate.response;
      await ensureUploadsSchema(env.UPLOADS_DB);

      const uploadId = deleteUploadMatch[1];
      await env.UPLOADS_DB.batch([
        env.UPLOADS_DB.prepare("DELETE FROM card_upload_chunks WHERE upload_id = ?").bind(uploadId),
        env.UPLOADS_DB.prepare("DELETE FROM card_uploads WHERE id = ?").bind(uploadId),
      ]);
      return jsonCors({ ok: true, id: uploadId });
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
