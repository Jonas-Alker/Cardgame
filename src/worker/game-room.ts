import { DurableObject } from "cloudflare:workers";
import { applyAction, createInitialGameState, getClientView } from "../shared/engine";
import { STARTER_DECKS } from "../shared/starter-decks";
import type { GameAction, GameState, PlayerSeat } from "../shared/types";

interface SocketAttachment {
  token: string;
  seat: PlayerSeat;
  hotseatMode: boolean;
}

interface SeatTokens {
  0: string | null;
  1: string | null;
}

interface ClientMessage {
  type: "ACTION" | "PING" | "SWITCH_HOTSEAT_SEAT";
  action?: GameAction;
  seat?: PlayerSeat;
}

export class GameRoom extends DurableObject<Env> {
  private state: GameState | null = null;
  private seatTokens: SeatTokens = { 0: null, 1: null };

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    ctx.blockConcurrencyWhile(async () => {
      this.ctx.storage.sql.exec(`
        CREATE TABLE IF NOT EXISTS room_state (
          id INTEGER PRIMARY KEY CHECK (id = 1),
          state_json TEXT NOT NULL,
          tokens_json TEXT NOT NULL,
          updated_at INTEGER NOT NULL
        )
      `);
      this.loadFromSql();
    });
  }

  private loadFromSql() {
    const rows = this.ctx.storage.sql
      .exec<{ state_json: string; tokens_json: string }>(
        "SELECT state_json, tokens_json FROM room_state WHERE id = 1"
      )
      .toArray();
    if (rows.length > 0) {
      this.state = JSON.parse(rows[0].state_json) as GameState;
      this.seatTokens = JSON.parse(rows[0].tokens_json) as SeatTokens;
    }
  }

  private persist() {
    if (!this.state) return;
    this.ctx.storage.sql.exec(
      `INSERT INTO room_state (id, state_json, tokens_json, updated_at)
       VALUES (1, ?, ?, ?)
       ON CONFLICT(id) DO UPDATE SET
         state_json = excluded.state_json,
         tokens_json = excluded.tokens_json,
         updated_at = excluded.updated_at`,
      JSON.stringify(this.state),
      JSON.stringify(this.seatTokens),
      Date.now()
    );
  }

  async initRoom(roomCode: string, mode: "online" | "hotseat", bestOf: 1 | 3): Promise<{ ok: true }> {
    if (!this.state) {
      this.state = createInitialGameState(roomCode, mode, bestOf);
      // Pre-load starter decks so players can jump straight in (they can still swap in lobby!)
      applyAction(this.state, 0, {
        type: "SET_DECK",
        deck: STARTER_DECKS[0],
        playerName: mode === "hotseat" ? "Spieler 1" : "Spieler 1",
      });
      applyAction(this.state, 1, {
        type: "SET_DECK",
        deck: STARTER_DECKS[1],
        playerName: mode === "hotseat" ? "Spieler 2" : "Spieler 2",
      });
      if (mode === "hotseat") {
        this.state.players[0].connected = true;
        this.state.players[1].connected = true;
      }
      this.persist();
    }
    return { ok: true };
  }

  async fetch(request: Request): Promise<Response> {
    const url = new URL(request.url);
    const upgradeHeader = request.headers.get("Upgrade");
    if (!upgradeHeader || upgradeHeader.toLowerCase() !== "websocket") {
      return Response.json({
        exists: this.state !== null,
        phase: this.state?.phase ?? null,
        mode: this.state?.mode ?? null,
      });
    }

    const roomCode = (url.searchParams.get("code") || "ROOM").toUpperCase();
    const token = url.searchParams.get("token") || crypto.randomUUID();
    const playerName = (url.searchParams.get("name") || "").trim().slice(0, 24);
    const requestedMode = url.searchParams.get("mode") === "hotseat" ? "hotseat" : "online";

    if (!this.state) {
      await this.initRoom(roomCode, requestedMode, 1);
    }

    const state = this.state!;
    let assignedSeat: PlayerSeat | null = null;

    if (state.mode === "hotseat") {
      assignedSeat = 0;
      state.players[0].connected = true;
      state.players[1].connected = true;
      if (playerName) state.players[0].name = playerName;
    } else {
      if (this.seatTokens[0] === token) {
        assignedSeat = 0;
      } else if (this.seatTokens[1] === token) {
        assignedSeat = 1;
      } else if (this.seatTokens[0] === null) {
        this.seatTokens[0] = token;
        assignedSeat = 0;
      } else if (this.seatTokens[1] === null) {
        this.seatTokens[1] = token;
        assignedSeat = 1;
      } else {
        // Room already has 2 players
        return new Response("Raum ist bereits voll (2/2 Spieler).", { status: 409 });
      }
      state.players[assignedSeat].connected = true;
      if (playerName) state.players[assignedSeat].name = playerName;
    }

    const pair = new WebSocketPair();
    const [client, server] = Object.values(pair);

    this.ctx.acceptWebSocket(server);
    const attachment: SocketAttachment = {
      token,
      seat: assignedSeat,
      hotseatMode: state.mode === "hotseat",
    };
    server.serializeAttachment(attachment);

    this.persist();
    this.broadcastState();

    return new Response(null, { status: 101, webSocket: client });
  }

  async webSocketMessage(ws: WebSocket, message: string | ArrayBuffer): Promise<void> {
    if (!this.state) this.loadFromSql();
    const state = this.state;
    if (!state) return;

    const attachment = ws.deserializeAttachment() as SocketAttachment | null;
    if (!attachment) return;

    let parsed: ClientMessage;
    try {
      const text = typeof message === "string" ? message : new TextDecoder().decode(message);
      parsed = JSON.parse(text) as ClientMessage;
    } catch {
      ws.send(JSON.stringify({ type: "ERROR", error: "Ungültiges Nachrichtenformat." }));
      return;
    }

    if (parsed.type === "PING") {
      ws.send(JSON.stringify({ type: "PONG" }));
      return;
    }

    if (parsed.type === "SWITCH_HOTSEAT_SEAT" && state.mode === "hotseat" && (parsed.seat === 0 || parsed.seat === 1)) {
      attachment.seat = parsed.seat;
      ws.serializeAttachment(attachment);
      ws.send(
        JSON.stringify({
          type: "STATE",
          state: getClientView(state, attachment.seat),
        })
      );
      return;
    }

    if (parsed.type === "ACTION" && parsed.action) {
      const actingSeat: PlayerSeat =
        state.mode === "hotseat" && (parsed.seat === 0 || parsed.seat === 1)
          ? parsed.seat
          : attachment.seat;

      const res = applyAction(state, actingSeat, parsed.action);
      if (!res.ok) {
        ws.send(JSON.stringify({ type: "ERROR", error: res.error || "Aktion nicht erlaubt." }));
        return;
      }

      // In hotseat mode, auto-follow seat when priority or choice shifts
      if (state.mode === "hotseat") {
        if (state.pendingChoice) attachment.seat = state.pendingChoice.seat;
        else if (state.phase === "SETUP_STARTER") attachment.seat = state.starterChooserSeat;
        else if (state.phase === "SETUP_ATTRIBUTES") attachment.seat = state.attributePickerSeat;
        else if (state.prioritySeat !== null) attachment.seat = state.prioritySeat;
        ws.serializeAttachment(attachment);
      }

      this.persist();
      this.broadcastState();
    }
  }

  async webSocketClose(ws: WebSocket): Promise<void> {
    if (!this.state) this.loadFromSql();
    const attachment = ws.deserializeAttachment() as SocketAttachment | null;
    if (!this.state || !attachment || this.state.mode === "hotseat") return;

    const stillConnected = this.ctx.getWebSockets().some((other) => {
      if (other === ws) return false;
      const att = other.deserializeAttachment() as SocketAttachment | null;
      return att?.seat === attachment.seat;
    });

    if (!stillConnected) {
      this.state.players[attachment.seat].connected = false;
      this.persist();
      this.broadcastState();
    }
  }

  async webSocketError(ws: WebSocket): Promise<void> {
    await this.webSocketClose(ws);
  }

  private broadcastState() {
    if (!this.state) return;
    for (const ws of this.ctx.getWebSockets()) {
      const attachment = ws.deserializeAttachment() as SocketAttachment | null;
      if (!attachment) continue;
      try {
        ws.send(
          JSON.stringify({
            type: "STATE",
            state: getClientView(this.state, attachment.seat),
          })
        );
      } catch {
        // Ignore closed socket
      }
    }
  }
}
