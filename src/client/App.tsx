import { useCallback, useEffect, useRef, useState } from "react";
import { applyAction, getClientView } from "../shared/engine";
import type { ClientGameView, DeckList, GameAction, GameState, PlayerSeat } from "../shared/types";
import { AuthModal } from "./components/AuthModal";
import { DeckBuilder } from "./components/DeckBuilder";
import { DuelArena } from "./components/DuelArena";
import { LobbyView } from "./components/LobbyView";
import { RulesetModal } from "./components/RulesetView";
import {
  applyTutorialPlayerAction,
  computeTutorialBotAction,
  createTutorialGameState,
} from "./lib/tutorial";
import {
  apiUrl,
  getDefaultCloudServer,
  getElectronAPI,
  isLanOrigin,
  normalizeLanHostUrl,
  wsUrl,
  type LanStatus,
} from "./lib/api";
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
  loadPlayerAvatar,
  loadPlayerName,
  saveActiveDeckId,
  saveDecks,
  savePlayerAvatar,
  savePlayerName,
} from "./lib/storage";

type Screen = "lobby" | "deckbuilder" | "duel";

export function App() {
  const [screen, setScreen] = useState<Screen>("lobby");
  const [decks, setDecks] = useState<DeckList[]>(() => loadDecks());
  const [activeDeckId, setActiveDeckId] = useState<string>(() => loadActiveDeckId(loadDecks()));
  const [playerName, setPlayerName] = useState<string>(() => loadPlayerName());
  const [playerAvatar, setPlayerAvatar] = useState<string>(() => loadPlayerAvatar());

  // Private Account state
  const [authToken, setAuthToken] = useState<string | null>(() => loadAuthToken());
  const [authUser, setAuthUser] = useState<string | null>(null);
  const [authEmail, setAuthEmail] = useState<string>("");
  const [authModalMode, setAuthModalMode] = useState<"login" | "register" | null>(null);
  const [showRuleset, setShowRuleset] = useState(false);
  const [syncStatus, setSyncStatus] = useState<"local" | "saving" | "saved" | "error">("local");
  const [localDecksPath, setLocalDecksPath] = useState<string | null>(null);
  const [lanStatus, setLanStatus] = useState<LanStatus | null>(null);

  const [roomCode, setRoomCode] = useState<string | null>(null);
  const [gameView, setGameView] = useState<ClientGameView | null>(null);
  const [isTutorialMode, setIsTutorialMode] = useState(false);
  const [deckBuilderAutoTour, setDeckBuilderAutoTour] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const wsRef = useRef<WebSocket | null>(null);
  const tutorialStateRef = useRef<GameState | null>(null);
  const saveTimerRef = useRef<number | null>(null);
  const activeDeck = decks.find((d) => d.id === activeDeckId) ?? decks[0];

  // 1. Desktop App: load persistent local decks.json from %APPDATA% (works Online, Offline & LAN!)
  useEffect(() => {
    const electron = getElectronAPI();
    if (!electron?.loadLocalDecks) return;
    electron
      .loadLocalDecks()
      .then((res) => {
        if (res.filePath) setLocalDecksPath(res.filePath);
        if (res.ok && res.decks && res.decks.length > 0) {
          setDecks(res.decks);
          saveDecks(res.decks);
          setActiveDeckId((prev) =>
            res.decks!.some((d) => d.id === prev) ? prev : res.decks![0].id
          );
        } else if (res.ok && res.decks === null) {
          // First run: persist current decks into decks.json immediately
          const initial = loadDecks();
          void electron.saveLocalDecks?.(initial);
        }
      })
      .catch(() => {});
  }, []);

  // 2. Refresh LAN host status when running in Desktop App or on a LAN server
  useEffect(() => {
    const electron = getElectronAPI();
    if (electron?.getLanStatus) {
      electron.getLanStatus().then(setLanStatus).catch(() => {});
    } else if (isLanOrigin()) {
      fetch(apiUrl("/api/lan-info"))
        .then((r) => (r.ok ? r.json() : null))
        .then((data) => {
          if (data && typeof data.running === "boolean") setLanStatus(data as LanStatus);
        })
        .catch(() => {});
    }
  }, []);

  // 3. Restore cloud session on boot (skipped on LAN server where cloud auth isn't present)
  useEffect(() => {
    if (isLanOrigin()) return;
    const token = loadAuthToken();
    if (!token) return;
    apiMe(token)
      .then((res) => {
        if (res.ok && res.username && res.decks && res.decks.length > 0) {
          setAuthUser(res.username);
          setAuthEmail(res.email || "");
          if (res.avatar !== undefined) {
            setPlayerAvatar(res.avatar || "");
            savePlayerAvatar(res.avatar || "");
          }
          setPlayerName(res.username);
          setDecks(res.decks);
          saveDecks(res.decks);
          void getElectronAPI()?.saveLocalDecks?.(res.decks);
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
        // Keep local decks.json fallback if offline
      });
  }, []);

  function handleSaveDeckChange(updatedDeck: DeckList, nextDecks: DeckList[]) {
    setDecks(nextDecks);
    saveDecks(nextDecks);
    void getElectronAPI()?.saveLocalDecks?.(nextDecks);
    if (!authToken || isLanOrigin()) {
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
    saveDecks(nextDecks);
    void getElectronAPI()?.saveLocalDecks?.(nextDecks);
    if (activeDeckId === deckId && nextDecks[0]) {
      handleSelectDeck(nextDecks[0].id);
    }
    if (!authToken || isLanOrigin()) {
      return;
    }
    setSyncStatus("saving");
    try {
      const res = await apiDeleteDeck(authToken, deckId);
      if (res.ok && res.decks) {
        setDecks(res.decks);
        saveDecks(res.decks);
        void getElectronAPI()?.saveLocalDecks?.(res.decks);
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

  function handleAuthSuccess(
    username: string,
    token: string,
    cloudDecks: DeckList[],
    email = "",
    avatar = ""
  ) {
    saveAuthToken(token);
    setAuthToken(token);
    setAuthUser(username);
    setAuthEmail(email);
    setPlayerAvatar(avatar);
    savePlayerAvatar(avatar);
    setPlayerName(username);
    savePlayerName(username);
    setDecks(cloudDecks);
    saveDecks(cloudDecks);
    void getElectronAPI()?.saveLocalDecks?.(cloudDecks);
    if (cloudDecks[0]) handleSelectDeck(cloudDecks[0].id);
    setSyncStatus("saved");
    setAuthModalMode(null);
  }

  function handleAvatarUpdated(nextAvatar: string) {
    setPlayerAvatar(nextAvatar);
    savePlayerAvatar(nextAvatar);
  }

  function handleTokenUpdated(nextToken: string) {
    saveAuthToken(nextToken);
    setAuthToken(nextToken);
  }

  async function handleLogout() {
    if (authToken) await apiLogout(authToken);
    saveAuthToken(null);
    setAuthToken(null);
    setAuthUser(null);
    setAuthEmail("");
    const localDecks = loadDecks();
    setDecks(localDecks);
    if (localDecks[0]) handleSelectDeck(localDecks[0].id);
    setSyncStatus("local");
  }

  const connectToRoom = useCallback(
    (code: string, mode: "online" | "hotseat" = "online", spectate = false) => {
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
      if (spectate) params.set("spectate", "1");
      const socketUrl = wsUrl(`/api/rooms/${normalized}/ws?${params.toString()}`);
      const ws = new WebSocket(socketUrl);
      wsRef.current = ws;

      ws.onopen = () => {
        setScreen("duel");
        setLoading(false);
        if (!spectate) {
          ws.send(
            JSON.stringify({
              type: "ACTION",
              action: {
                type: "SET_DECK",
                deck: activeDeck,
                playerName: playerName || "Duellant",
                avatar: playerAvatar,
              } satisfies GameAction,
            })
          );
        }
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
          setError(
            spectate
              ? "Raum nicht gefunden – prüfe den Raumcode."
              : "Raum konnte nicht betreten werden (evtl. bereits voll – nutze ‚Als Zuschauer beitreten‘)."
          );
          setScreen("lobby");
        }
      };
    },
    [activeDeck, playerName, gameView]
  );

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const inviteRoom = params.get("room");
    const wantSpectate = params.get("spectate") === "1";
    if (inviteRoom && !roomCode) {
      connectToRoom(inviteRoom, "online", wantSpectate);
      return;
    }
    if (params.get("lanHost") === "1" && !roomCode) {
      const bo: 1 | 3 = params.get("bestOf") === "3" ? 3 : 1;
      window.history.replaceState({}, "", "/");
      void handleCreateRoom("online", bo);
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

  async function handleHostLanGame(bestOf: 1 | 3) {
    const electron = getElectronAPI();
    if (!electron?.startLanHost) {
      setError("LAN-Hosting ist nur in der Windows PC-App (.exe) verfügbar.");
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const status = await electron.startLanHost(8787);
      if (!status.ok || !status.localUrl) {
        setError(status.error || "LAN-Server konnte nicht gestartet werden.");
        setLoading(false);
        return;
      }
      setLanStatus(status);
      // If already on the local LAN server origin, create room immediately; otherwise navigate to it!
      if (window.location.origin === status.localUrl) {
        await handleCreateRoom("online", bestOf);
      } else if (electron.navigateTo) {
        await electron.navigateTo(`${status.localUrl}/?lanHost=1&bestOf=${bestOf}`);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "LAN-Start fehlgeschlagen.");
      setLoading(false);
    }
  }

  async function handleJoinLanGame(hostInput: string, code: string) {
    const targetOrigin = normalizeLanHostUrl(hostInput);
    if (!targetOrigin) {
      setError("Ungültige LAN-IP (z. B. 192.168.178.42:8787).");
      return;
    }
    const cleanCode = code.trim().toUpperCase().replace(/[^A-Z0-9]/g, "");
    const targetUrl = cleanCode ? `${targetOrigin}/?room=${cleanCode}` : targetOrigin;
    const electron = getElectronAPI();
    if (electron?.navigateTo) {
      await electron.navigateTo(targetUrl);
    } else {
      window.location.href = targetUrl;
    }
  }

  async function handleStopLanAndReturnOnline() {
    const electron = getElectronAPI();
    await electron?.stopLanHost?.();
    setLanStatus({ running: false, port: null, ips: [], primaryUrl: null, localUrl: null });
    const cloud = getDefaultCloudServer();
    if (electron?.navigateTo) {
      await electron.navigateTo(cloud);
    } else {
      window.location.href = cloud;
    }
  }

  function handleStartTutorial() {
    wsRef.current?.close();
    wsRef.current = null;
    const state = createTutorialGameState(playerName || "Duellant", playerAvatar);
    tutorialStateRef.current = state;
    setError(null);
    setRoomCode("TUTORIAL");
    setIsTutorialMode(true);
    setGameView(getClientView(state, 0));
    setScreen("duel");
  }

  // Sensei Bot auto-pilot for local Interactive Tutorial Duel
  useEffect(() => {
    if (!isTutorialMode || !gameView || !tutorialStateRef.current) return;
    const state = tutorialStateRef.current;
    const botAction = computeTutorialBotAction(state);
    if (!botAction) return;

    const timer = window.setTimeout(() => {
      if (!tutorialStateRef.current) return;
      const cur = tutorialStateRef.current;
      const res = applyAction(cur, 1, botAction);
      if (!res.ok) {
        // Safe fallback so Sensei Bot can never stall even on edge-case board states
        const fallback = applyAction(cur, 1, { type: "ADVANCE_PHASE", targetPhase: "END" });
        if (!fallback.ok) {
          applyAction(cur, 1, { type: "PASS_PRIORITY" });
        }
      }
      setGameView(getClientView(cur, 0));
    }, 550);

    return () => window.clearTimeout(timer);
  }, [isTutorialMode, gameView]);

  function sendAction(action: GameAction, explicitSeat?: PlayerSeat) {
    if (isTutorialMode && tutorialStateRef.current) {
      const state = tutorialStateRef.current;
      const res = applyTutorialPlayerAction(state, explicitSeat ?? 0, action);
      if (!res.ok && res.error) {
        setError(res.error);
        setTimeout(() => setError(null), 4000);
      } else {
        setError(null);
      }
      setGameView(getClientView(state, 0));
      return;
    }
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
    tutorialStateRef.current = null;
    setIsTutorialMode(false);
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
          autoStartTour={deckBuilderAutoTour}
          onStartTutorialDuel={() => {
            setDeckBuilderAutoTour(false);
            handleStartTutorial();
          }}
          onSaveDeck={handleSaveDeckChange}
          onDeleteDeck={handleDeleteDeck}
          onSelectActiveDeck={handleSelectDeck}
          onOpenAuth={(mode) => setAuthModalMode(mode)}
          onBack={() => {
            setDeckBuilderAutoTour(false);
            setScreen("lobby");
          }}
        />
      ) : screen === "duel" && gameView ? (
        <DuelArena
          view={gameView}
          decks={decks}
          activeDeck={activeDeck}
          playerName={playerName}
          playerAvatar={playerAvatar}
          lanStatus={lanStatus}
          tutorialMode={isTutorialMode}
          onRestartTutorial={handleStartTutorial}
          onOpenDeckBuilderTour={() => {
            tutorialStateRef.current = null;
            setIsTutorialMode(false);
            setGameView(null);
            setRoomCode(null);
            setDeckBuilderAutoTour(true);
            setScreen("deckbuilder");
          }}
          error={error}
          onAction={sendAction}
          onSwitchHotseatSeat={switchHotseatSeat}
          onOpenRuleset={() => setShowRuleset(true)}
          onLeave={handleLeaveRoom}
        />
      ) : (
        <LobbyView
          authUser={authUser}
          authToken={authToken}
          authEmail={authEmail}
          onAuthEmailUpdated={setAuthEmail}
          playerAvatar={playerAvatar}
          onAvatarUpdated={handleAvatarUpdated}
          onTokenUpdated={handleTokenUpdated}
          playerName={playerName}
          onChangePlayerName={handleChangePlayerName}
          decks={decks}
          activeDeckId={activeDeck.id}
          onSelectDeck={handleSelectDeck}
          onCreateRoom={handleCreateRoom}
          onJoinRoom={(code) => connectToRoom(code, "online", false)}
          onSpectateRoom={(code) => connectToRoom(code, "online", true)}
          onHostLan={handleHostLanGame}
          onJoinLan={handleJoinLanGame}
          onStopLanAndReturnOnline={handleStopLanAndReturnOnline}
          lanStatus={lanStatus}
          localDecksPath={localDecksPath}
          onOpenDeckBuilder={() => {
            setDeckBuilderAutoTour(false);
            setScreen("deckbuilder");
          }}
          onStartTutorial={handleStartTutorial}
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
