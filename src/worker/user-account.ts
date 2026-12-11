import { DurableObject } from "cloudflare:workers";
import { validateDeck } from "../shared/cards";
import { STARTER_DECKS } from "../shared/starter-decks";
import type { DeckList } from "../shared/types";

const SESSION_TTL_MS = 1000 * 60 * 60 * 24 * 30; // 30 days
const PBKDF2_ITERATIONS = 100_000;

function toHex(bytes: Uint8Array): string {
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

function fromHex(hex: string): Uint8Array {
  const bytes = new Uint8Array(hex.length / 2);
  for (let i = 0; i < bytes.length; i++) {
    bytes[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  }
  return bytes;
}

function constantTimeEqual(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a[i] ^ b[i];
  }
  return diff === 0;
}

async function hashPassword(password: string, saltHex: string): Promise<string> {
  const enc = new TextEncoder();
  const keyMaterial = await crypto.subtle.importKey(
    "raw",
    enc.encode(password),
    "PBKDF2",
    false,
    ["deriveBits"]
  );
  const bits = await crypto.subtle.deriveBits(
    {
      name: "PBKDF2",
      salt: fromHex(saltHex),
      iterations: PBKDF2_ITERATIONS,
      hash: "SHA-256",
    },
    keyMaterial,
    256
  );
  return toHex(new Uint8Array(bits));
}

async function sha256Hex(value: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return toHex(new Uint8Array(digest));
}

function randomHex(byteLen: number): string {
  const buf = new Uint8Array(byteLen);
  crypto.getRandomValues(buf);
  return toHex(buf);
}

export class UserAccount extends DurableObject<Env> {
  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    ctx.blockConcurrencyWhile(async () => {
      this.ctx.storage.sql.exec(`
        CREATE TABLE IF NOT EXISTS account (
          id INTEGER PRIMARY KEY CHECK (id = 1),
          username TEXT NOT NULL,
          salt_hex TEXT NOT NULL,
          password_hash TEXT NOT NULL,
          created_at INTEGER NOT NULL
        );
        CREATE TABLE IF NOT EXISTS sessions (
          token_hash TEXT PRIMARY KEY,
          expires_at INTEGER NOT NULL
        );
        CREATE TABLE IF NOT EXISTS decks (
          id TEXT PRIMARY KEY,
          name TEXT NOT NULL,
          main_deck_json TEXT NOT NULL,
          equip_deck_json TEXT NOT NULL,
          updated_at INTEGER NOT NULL
        );
      `);
    });
  }

  private getAccountRow() {
    const rows = this.ctx.storage.sql
      .exec<{ username: string; salt_hex: string; password_hash: string; created_at: number }>(
        "SELECT username, salt_hex, password_hash, created_at FROM account WHERE id = 1"
      )
      .toArray();
    return rows[0] ?? null;
  }

  private async issueSession(usernameKey: string): Promise<string> {
    const rawSecret = randomHex(32);
    const token = `${usernameKey}.${rawSecret}`;
    const tokenHash = await sha256Hex(token);
    const now = Date.now();
    this.ctx.storage.sql.exec("DELETE FROM sessions WHERE expires_at < ?", now);
    this.ctx.storage.sql.exec(
      "INSERT INTO sessions (token_hash, expires_at) VALUES (?, ?)",
      tokenHash,
      now + SESSION_TTL_MS
    );
    return token;
  }

  private async verifyToken(token: string): Promise<boolean> {
    if (!token) return false;
    const tokenHash = await sha256Hex(token);
    const rows = this.ctx.storage.sql
      .exec<{ expires_at: number }>("SELECT expires_at FROM sessions WHERE token_hash = ?", tokenHash)
      .toArray();
    if (rows.length === 0) return false;
    if (rows[0].expires_at < Date.now()) {
      this.ctx.storage.sql.exec("DELETE FROM sessions WHERE token_hash = ?", tokenHash);
      return false;
    }
    return true;
  }

  private listDecksInternal(): DeckList[] {
    const rows = this.ctx.storage.sql
      .exec<{ id: string; name: string; main_deck_json: string; equip_deck_json: string }>(
        "SELECT id, name, main_deck_json, equip_deck_json FROM decks ORDER BY updated_at DESC"
      )
      .toArray();
    return rows.map((r) => ({
      id: r.id,
      name: r.name,
      mainDeck: JSON.parse(r.main_deck_json) as string[],
      equipDeck: JSON.parse(r.equip_deck_json) as string[],
    }));
  }

  async register(
    username: string,
    usernameKey: string,
    password: string
  ): Promise<{ ok: true; username: string; token: string; decks: DeckList[] } | { ok: false; error: string }> {
    const existing = this.getAccountRow();
    if (existing) {
      return { ok: false, error: "Dieser Benutzername ist bereits vergeben." };
    }

    const saltHex = randomHex(16);
    const passwordHash = await hashPassword(password, saltHex);
    const now = Date.now();

    this.ctx.storage.sql.exec(
      "INSERT INTO account (id, username, salt_hex, password_hash, created_at) VALUES (1, ?, ?, ?, ?)",
      username,
      saltHex,
      passwordHash,
      now
    );

    // Seed private starter decks for the new account
    for (let i = 0; i < STARTER_DECKS.length; i++) {
      const d = STARTER_DECKS[i];
      this.ctx.storage.sql.exec(
        "INSERT INTO decks (id, name, main_deck_json, equip_deck_json, updated_at) VALUES (?, ?, ?, ?, ?)",
        d.id,
        d.name,
        JSON.stringify(d.mainDeck),
        JSON.stringify(d.equipDeck),
        now - i
      );
    }

    const token = await this.issueSession(usernameKey);
    return { ok: true, username, token, decks: this.listDecksInternal() };
  }

  async login(
    usernameKey: string,
    password: string
  ): Promise<{ ok: true; username: string; token: string; decks: DeckList[] } | { ok: false; error: string }> {
    const acc = this.getAccountRow();
    if (!acc) {
      return { ok: false, error: "Benutzername oder Passwort/PIN falsch." };
    }

    const candidateHash = await hashPassword(password, acc.salt_hex);
    if (!constantTimeEqual(fromHex(candidateHash), fromHex(acc.password_hash))) {
      return { ok: false, error: "Benutzername oder Passwort/PIN falsch." };
    }

    const token = await this.issueSession(usernameKey);
    return { ok: true, username: acc.username, token, decks: this.listDecksInternal() };
  }

  async me(token: string): Promise<{ ok: true; username: string; decks: DeckList[] } | { ok: false; error: string }> {
    const acc = this.getAccountRow();
    if (!acc || !(await this.verifyToken(token))) {
      return { ok: false, error: "Nicht angemeldet oder Sitzung abgelaufen." };
    }
    return { ok: true, username: acc.username, decks: this.listDecksInternal() };
  }

  async logout(token: string): Promise<{ ok: true }> {
    if (token) {
      const tokenHash = await sha256Hex(token);
      this.ctx.storage.sql.exec("DELETE FROM sessions WHERE token_hash = ?", tokenHash);
    }
    return { ok: true };
  }

  async saveDeck(
    token: string,
    deck: DeckList
  ): Promise<{ ok: true; decks: DeckList[]; valid: boolean } | { ok: false; error: string }> {
    if (!(await this.verifyToken(token))) {
      return { ok: false, error: "Nicht autorisiert." };
    }
    if (!deck.id || !deck.name?.trim() || !Array.isArray(deck.mainDeck) || !Array.isArray(deck.equipDeck)) {
      return { ok: false, error: "Ungültige Deck-Daten." };
    }
    if (deck.mainDeck.length > 60 || deck.equipDeck.length > 30) {
      return { ok: false, error: "Deck überschreitet das maximale Limit (60 Main / 30 A-Deck)." };
    }
    const existingCount = this.ctx.storage.sql
      .exec<{ c: number }>("SELECT COUNT(*) as c FROM decks WHERE id != ?", deck.id)
      .one().c;
    if (existingCount >= 30) {
      return { ok: false, error: "Maximal 30 gespeicherte Decks pro Konto." };
    }

    const cleanName = deck.name.trim().slice(0, 48);
    this.ctx.storage.sql.exec(
      `INSERT INTO decks (id, name, main_deck_json, equip_deck_json, updated_at)
       VALUES (?, ?, ?, ?, ?)
       ON CONFLICT(id) DO UPDATE SET
         name = excluded.name,
         main_deck_json = excluded.main_deck_json,
         equip_deck_json = excluded.equip_deck_json,
         updated_at = excluded.updated_at`,
      deck.id.slice(0, 64),
      cleanName,
      JSON.stringify(deck.mainDeck),
      JSON.stringify(deck.equipDeck),
      Date.now()
    );

    const check = validateDeck(deck);
    return { ok: true, decks: this.listDecksInternal(), valid: check.valid };
  }

  async deleteDeck(
    token: string,
    deckId: string
  ): Promise<{ ok: true; decks: DeckList[] } | { ok: false; error: string }> {
    if (!(await this.verifyToken(token))) {
      return { ok: false, error: "Nicht autorisiert." };
    }
    const count = this.ctx.storage.sql.exec<{ c: number }>("SELECT COUNT(*) as c FROM decks").one().c;
    if (count <= 1) {
      return { ok: false, error: "Mindestens 1 Deck muss im Konto bleiben." };
    }
    this.ctx.storage.sql.exec("DELETE FROM decks WHERE id = ?", deckId);
    return { ok: true, decks: this.listDecksInternal() };
  }
}
