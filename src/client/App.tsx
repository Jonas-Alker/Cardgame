import { useCallback, useEffect, useRef, useState } from "react";
import type { ClientGameView, DeckList, GameAction, PlayerSeat } from "../shared/types";
import { AuthModal } from "./components/AuthModal";
import { DeckBuilder } from "./components/DeckBuilder";
import { DuelArena } from "./components/DuelArena";
import { LobbyView } from "./components/LobbyView";
import { RulesetModal } from "./components/RulesetView";
import { apiUrl, wsUrl } from "./lib/api";
import {
  apiDeleteDeck,
  apiLogout,
  apiMe,
  apiSaveDeck,
  loadAuthToken,
  saveAuthToken,
} from "./lib/auth";
import {
  getClientToken,
  loadActiveDeckId,
  loadDecks,
  loadPlayerName,
  saveActiveDeckId,
  saveDecks,
  savePlayerName,
} from "./lib/storage";

type Screen = "lobby" | "deckbuilder" | "duel";

export function App() {
  const [screen, setScreen] = useState<Screen>("lobby");
  const [decks, setDecks] = useState<DeckList[]>(() => loadDecks());
  const [activeDeckId, setActiveDeckId] = useState<string>(() => loadActiveDeckId(loadDecks()));
  const [playerName, setPlayerName] = useState<string>(() => loadPlayerName());

  // Private Account state
  const [authToken, setAuthToken] = useState<string | null>(() => loadAuthToken());
  const [authUser, setAuthUser] = useState<string | null>(null);
  const [authModalMode, setAuthModalMode] = useState<"login" | "register" | null>(null);
  const [showRuleset, setShowRuleset] = useState(false);
  const [syncStatus, setSyncStatus] = useState<"local" | "saving" | "saved" | "error">("local");

  const [roomCode, setRoomCode] = useState<string | null>(null);
  const [gameView, setGameView] = useState<ClientGameView | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const wsRef = useRef<WebSocket | null>(null);
  const saveTimerRef = useRef<number | null>(null);
  const activeDeck = decks.find((d) => d.id === activeDeckId) ?? decks[0];

  // Restore cloud session on boot
  useEffect(() => {
    const token = loadAuthToken();
    if (!token) return;
    apiMe(token)
      .then((res) => {
        if (res.ok && res.username && res.decks && res.decks.length > 0) {
          setAuthUser(res.username);
          setPlayerName(res.username);
          setDecks(res.decks);
          setActiveDeckId((prev) =>
            res.decks!.some((d) => d.id === prev) ? prev : res.decks![0].id
          );
          setSyncStatus("saved");
        } else {
          saveAuthToken(null);
          setAuthToken(null);
          setSyncStatus("local");
        }
      })
      .catch(() => {
        // Keep local fallback if offline
      });
  }, []);

  function handleSaveDeckChange(updatedDeck: DeckList, nextDecks: DeckList[]) {
    setDecks(nextDecks);
    if (!authToken) {
      saveDecks(nextDecks);
      setSyncStatus("local");
      return;
    }
    setSyncStatus("saving");
    if (saveTimerRef.current) window.clearTimeout(saveTimerRef.current);
    saveTimerRef.current = window.setTimeout(async () => {
      try {
        const res = await apiSaveDeck(authToken, updatedDeck);
        if (res.ok) {
          setSyncStatus("saved");
        } else {
          setSyncStatus("error");
          setError(res.error || "Deck konnte nicht gespeichert werden.");
        }
      } catch {
        setSyncStatus("error");
      }
    }, 350);
  }

  async function handleDeleteDeck(deckId: string, nextDecks: DeckList[]) {
    setDecks(nextDecks);
    if (activeDeckId === deckId && nextDecks[0]) {
      handleSelectDeck(nextDecks[0].id);
    }
    if (!authToken) {
      saveDecks(nextDecks);
      return;
    }
    setSyncStatus("saving");
    try {
      const res = await apiDeleteDeck(authToken, deckId);
      if (res.ok && res.decks) {
        setDecks(res.decks);
        setSyncStatus("saved");
      } else {
        setSyncStatus("error");
      }
    } catch {
      setSyncStatus("error");
    }
  }

  function handleSelectDeck(id: string) {
    setActiveDeckId(id);
    saveActiveDeckId(id);
  }

  function handleChangePlayerName(name: string) {
    setPlayerName(name);
    savePlayerName(name);
  }

  function handleAuthSuccess(username: string, token: string, cloudDecks: DeckList[]) {
    saveAuthToken(token);
    setAuthToken(token);
    setAuthUser(username);
    setPlayerName(username);
    savePlayerName(username);
    setDecks(cloudDecks);
    if (cloudDecks[0]) handleSelectDeck(cloudDecks[0].id);
    setSyncStatus("saved");
    setAuthModalMode(null);
  }

  async function handleLogout() {
    if (authToken) await apiLogout(authToken);
    saveAuthToken(null);
    setAuthToken(null);
    setAuthUser(null);
    const localDecks = loadDecks();
    setDecks(localDecks);
    if (localDecks[0]) handleSelectDeck(localDecks[0].id);
    setSyncStatus("local");
  }

  const connectToRoom = useCallback(
    (code: string, mode: "online" | "hotseat" = "online") => {
      if (wsRef.current) {
        wsRef.current.close();
        wsRef.current = null;
      }

      const normalized = code.trim().toUpperCase();
      setError(null);
      setRoomCode(normalized);

      const token = getClientToken();
      const params = new URLSearchParams({
        token,
        name: playerName || "Duellant",
        mode,
      });
      const socketUrl = wsUrl(`/api/rooms/${normalized}/ws?${params.toString()}`);
      const ws = new WebSocket(socketUrl);
      wsRef.current = ws;

      ws.onopen = () => {
        setScreen("duel");
        setLoading(false);
        ws.send(
          JSON.stringify({
            type: "ACTION",
            action: {
              type: "SET_DECK",
              deck: activeDeck,
              playerName: playerName || "Duellant",
            } satisfies GameAction,
          })
        );
      };

      ws.onmessage = (event) => {
        try {
          const msg = JSON.parse(String(event.data)) as
            | { type: "STATE"; state: ClientGameView }
            | { type: "ERROR"; error: string }
            | { type: "PONG" };
          if (msg.type === "STATE") {
            setGameView(msg.state);
          } else if (msg.type === "ERROR") {
            setError(msg.error);
            setTimeout(() => setError(null), 5000);
          }
        } catch {
          // ignore
        }
      };

      ws.onerror = () => {
        setError("Verbindung zum Spielserver fehlgeschlagen.");
        setLoading(false);
      };

      ws.onclose = (ev) => {
        if (ev.code === 1006 && !gameView) {
          setError("Raum konnte nicht betreten werden (evtl. bereits voll).");
          setScreen("lobby");
        }
      };
    },
    [activeDeck, playerName, gameView]
  );

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const inviteRoom = params.get("room");
    if (inviteRoom && !roomCode) {
      connectToRoom(inviteRoom, "online");
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    return () => {
      wsRef.current?.close();
    };
  }, []);

  async function handleCreateRoom(mode: "online" | "hotseat", bestOf: 1 | 3) {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(apiUrl("/api/rooms"), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ mode, bestOf }),
      });
      if (!res.ok) throw new Error(`Serverfehler (${res.status})`);
      const data = (await res.json()) as { roomCode: string };
      connectToRoom(data.roomCode, mode);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Raum konnte nicht erstellt werden.");
      setLoading(false);
    }
  }

  function sendAction(action: GameAction, explicitSeat?: PlayerSeat) {
    if (!wsRef.current || wsRef.current.readyState !== WebSocket.OPEN) {
      setError("Keine aktive Serververbindung.");
      return;
    }
    setError(null);
    wsRef.current.send(
      JSON.stringify({
        type: "ACTION",
        action,
        seat: explicitSeat,
      })
    );
  }

  function switchHotseatSeat(seat: PlayerSeat) {
    if (!wsRef.current || wsRef.current.readyState !== WebSocket.OPEN) return;
    wsRef.current.send(JSON.stringify({ type: "SWITCH_HOTSEAT_SEAT", seat }));
  }

  function handleLeaveRoom() {
    wsRef.current?.close();
    wsRef.current = null;
    setGameView(null);
    setRoomCode(null);
    setScreen("lobby");
    window.history.replaceState({}, "", "/");
  }

  return (
    <>
      {screen === "deckbuilder" ? (
        <DeckBuilder
          authUser={authUser}
          syncStatus={syncStatus}
          decks={decks}
          activeDeckId={activeDeck.id}
          onSaveDeck={handleSaveDeckChange}
          onDeleteDeck={handleDeleteDeck}
          onSelectActiveDeck={handleSelectDeck}
          onOpenAuth={(mode) => setAuthModalMode(mode)}
          onBack={() => setScreen("lobby")}
        />
      ) : screen === "duel" && gameView ? (
        <DuelArena
          view={gameView}
          decks={decks}
          activeDeck={activeDeck}
          playerName={playerName}
          error={error}
          onAction={sendAction}
          onSwitchHotseatSeat={switchHotseatSeat}
          onOpenRuleset={() => setShowRuleset(true)}
          onLeave={handleLeaveRoom}
        />
      ) : (
        <LobbyView
          authUser={authUser}
          playerName={playerName}
          onChangePlayerName={handleChangePlayerName}
          decks={decks}
          activeDeckId={activeDeck.id}
          onSelectDeck={handleSelectDeck}
          onCreateRoom={handleCreateRoom}
          onJoinRoom={(code) => connectToRoom(code, "online")}
          onOpenDeckBuilder={() => setScreen("deckbuilder")}
          onOpenRuleset={() => setShowRuleset(true)}
          onOpenAuth={(mode) => setAuthModalMode(mode)}
          onLogout={handleLogout}
          error={error}
          loading={loading}
        />
      )}

      {authModalMode && (
        <AuthModal
          initialMode={authModalMode}
          onSuccess={handleAuthSuccess}
          onClose={() => setAuthModalMode(null)}
        />
      )}

      {showRuleset && <RulesetModal onClose={() => setShowRuleset(false)} />}
    </>
  );
}
