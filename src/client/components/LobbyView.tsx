import { Cloud, Layers, Lock, LogIn, LogOut, Play, Server, Sparkles, Swords, UserPlus, Users } from "lucide-react";
import { useState } from "react";
import { ALL_CARDS, validateDeck } from "../../shared/cards";
import type { DeckList } from "../../shared/types";
import { getDefaultCloudServer, getServerOrigin, isDesktopApp, setServerOrigin } from "../lib/api";

interface LobbyViewProps {
  authUser: string | null;
  playerName: string;
  onChangePlayerName: (name: string) => void;
  decks: DeckList[];
  activeDeckId: string;
  onSelectDeck: (id: string) => void;
  onCreateRoom: (mode: "online" | "hotseat", bestOf: 1 | 3) => Promise<void>;
  onJoinRoom: (roomCode: string) => void;
  onOpenDeckBuilder: () => void;
  onOpenAuth: (mode: "login" | "register") => void;
  onLogout: () => void;
  error: string | null;
  loading: boolean;
}

export function LobbyView({
  authUser,
  playerName,
  onChangePlayerName,
  decks,
  activeDeckId,
  onSelectDeck,
  onCreateRoom,
  onJoinRoom,
  onOpenDeckBuilder,
  onOpenAuth,
  onLogout,
  error,
  loading,
}: LobbyViewProps) {
  const [joinCode, setJoinCode] = useState("");
  const [bestOf, setBestOf] = useState<1 | 3>(1);
  const desktop = isDesktopApp();
  const [serverInput, setServerInput] = useState<string>(() => getServerOrigin());
  const [serverSaved, setServerSaved] = useState(false);

  const activeDeck = decks.find((d) => d.id === activeDeckId) ?? decks[0];
  const validation = validateDeck(activeDeck);

  return (
    <div className="min-h-screen flex items-center justify-center p-4">
      <div className="w-full max-w-4xl space-y-6">
        {/* Account Status Bar */}
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-slate-800 bg-slate-900/80 px-4 py-2.5">
          {authUser ? (
            <>
              <div className="flex items-center gap-2 text-xs">
                <span className="inline-flex h-7 w-7 items-center justify-center rounded-full bg-emerald-500/20 text-emerald-300 border border-emerald-500/40">
                  <Lock className="h-3.5 w-3.5" />
                </span>
                <div>
                  <div className="font-bold text-white flex items-center gap-1.5">
                    {authUser}
                    <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 px-2 py-0.5 text-[10px] font-semibold text-emerald-300 border border-emerald-500/30">
                      <Cloud className="h-3 w-3" /> Private Cloud-Decks
                    </span>
                  </div>
                  <div className="text-[11px] text-slate-400">
                    Deine {decks.length} Decks sind privat in deinem Konto gespeichert.
                  </div>
                </div>
              </div>
              <button
                onClick={onLogout}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-800 px-3 py-1.5 text-xs font-semibold text-slate-200 hover:bg-slate-700 cursor-pointer"
              >
                <LogOut className="h-3.5 w-3.5" /> Abmelden
              </button>
            </>
          ) : (
            <>
              <div className="text-xs text-slate-300">
                <strong className="text-amber-300">Gast-Modus:</strong> Decks werden nur lokal in diesem Browser gespeichert. Erstelle ein Konto für private Cloud-Decks!
              </div>
              <div className="flex items-center gap-2">
                <button
                  onClick={() => onOpenAuth("login")}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-800 px-3 py-1.5 text-xs font-semibold text-slate-200 hover:bg-slate-700 cursor-pointer"
                >
                  <LogIn className="h-3.5 w-3.5" /> Anmelden
                </button>
                <button
                  onClick={() => onOpenAuth("register")}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-indigo-500 cursor-pointer"
                >
                  <UserPlus className="h-3.5 w-3.5" /> Konto erstellen
                </button>
              </div>
            </>
          )}
        </div>

        {/* Hero */}
        <div className="text-center space-y-2">
          <div className="inline-flex items-center gap-2 rounded-full border border-indigo-500/40 bg-indigo-500/10 px-3.5 py-1 text-xs font-semibold text-indigo-300">
            <Sparkles className="h-3.5 w-3.5" /> Hybrid Rules Engine • Cloudflare Online Multiplayer
          </div>
          <h1 className="text-4xl sm:text-5xl font-black tracking-tight text-white">
            Anime TCG{" "}
            <span className="bg-gradient-to-r from-indigo-400 via-sky-400 to-emerald-400 bg-clip-text text-transparent">
              Arena
            </span>
          </h1>
          <p className="text-sm text-slate-400 max-w-xl mx-auto">
            Alle {ALL_CARDS.length} Karten aus deinem Ruleset & Sheet – mit privaten Konten,
            übersichtlichem Deckbuilder, LIFO-Reaktionskette und Online-Multiplayer.
          </p>
        </div>

        {error && (
          <div className="rounded-xl border border-rose-500/50 bg-rose-950/60 px-4 py-3 text-sm text-rose-200 text-center">
            {error}
          </div>
        )}

        {/* Profile & Deck Card */}
        <div className="rounded-2xl border border-slate-800 bg-slate-900/75 p-5 shadow-xl">
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-slate-400 mb-1.5">
                Spielername im Match
              </label>
              <input
                type="text"
                value={playerName}
                onChange={(e) => onChangePlayerName(e.target.value)}
                maxLength={24}
                className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2.5 text-sm font-medium text-white focus:border-indigo-500 focus:outline-none"
                placeholder="Dein Name..."
              />
            </div>
            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-slate-400 mb-1.5">
                Aktives Deck {authUser ? "(privat im Konto)" : "(lokal)"}
              </label>
              <div className="flex gap-2">
                <select
                  value={activeDeck.id}
                  onChange={(e) => onSelectDeck(e.target.value)}
                  className="flex-1 rounded-xl border border-slate-700 bg-slate-950 px-3 py-2.5 text-sm font-medium text-white"
                >
                  {decks.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.name} ({d.mainDeck.length}M / {d.equipDeck.length}A)
                    </option>
                  ))}
                </select>
                <button
                  onClick={onOpenDeckBuilder}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-indigo-500/50 bg-indigo-500/15 px-3.5 py-2.5 text-sm font-semibold text-indigo-200 hover:bg-indigo-500/25 cursor-pointer"
                >
                  <Layers className="h-4 w-4" /> Deckbuilder
                </button>
              </div>
              {!validation.valid && (
                <p className="mt-1 text-xs text-rose-400">⚠️ {validation.errors[0]}</p>
              )}
            </div>
          </div>
        </div>

        {/* Play Mode Cards */}
        <div className="grid gap-4 md:grid-cols-3">
          {/* Create Online Match */}
          <div className="rounded-2xl border border-indigo-500/35 bg-gradient-to-b from-indigo-950/50 to-slate-900/90 p-5 flex flex-col justify-between gap-4">
            <div>
              <div className="inline-flex h-10 w-10 items-center justify-center rounded-xl bg-indigo-500/20 text-indigo-300 border border-indigo-500/40 mb-3">
                <Swords className="h-5 w-5" />
              </div>
              <h2 className="text-lg font-bold text-white">Online-Duell erstellen</h2>
              <p className="mt-1 text-xs text-slate-300 leading-relaxed">
                Erstellt einen geschützten Cloudflare-Raum mit 6-stelligem Code zum Teilen mit einem Freund.
              </p>
              <div className="mt-3 flex gap-2">
                <button
                  type="button"
                  onClick={() => setBestOf(1)}
                  className={`flex-1 rounded-lg py-1.5 text-xs font-semibold border cursor-pointer ${
                    bestOf === 1
                      ? "bg-indigo-600 border-indigo-400 text-white"
                      : "bg-slate-950 border-slate-700 text-slate-300"
                  }`}
                >
                  Best of 1
                </button>
                <button
                  type="button"
                  onClick={() => setBestOf(3)}
                  className={`flex-1 rounded-lg py-1.5 text-xs font-semibold border cursor-pointer ${
                    bestOf === 3
                      ? "bg-indigo-600 border-indigo-400 text-white"
                      : "bg-slate-950 border-slate-700 text-slate-300"
                  }`}
                >
                  Best of 3
                </button>
              </div>
            </div>
            <button
              disabled={loading || !validation.valid}
              onClick={() => onCreateRoom("online", bestOf)}
              className="w-full rounded-xl bg-indigo-600 py-2.5 text-sm font-bold text-white shadow-lg shadow-indigo-600/25 hover:bg-indigo-500 disabled:opacity-40 cursor-pointer"
            >
              {loading ? "Erstelle Raum..." : "Online-Raum erstellen"}
            </button>
          </div>

          {/* Join Online Match */}
          <div className="rounded-2xl border border-sky-500/35 bg-gradient-to-b from-sky-950/40 to-slate-900/90 p-5 flex flex-col justify-between gap-4">
            <div>
              <div className="inline-flex h-10 w-10 items-center justify-center rounded-xl bg-sky-500/20 text-sky-300 border border-sky-500/40 mb-3">
                <Users className="h-5 w-5" />
              </div>
              <h2 className="text-lg font-bold text-white">Raum beitreten</h2>
              <p className="mt-1 text-xs text-slate-300 leading-relaxed">
                Gib den 6-stelligen Raum-Code deines Gegners ein, um direkt ins Match zu springen.
              </p>
              <input
                type="text"
                value={joinCode}
                onChange={(e) => setJoinCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ""))}
                maxLength={10}
                placeholder="z.B. A7K9M2"
                className="mt-3 w-full rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2 text-center font-mono text-base font-bold tracking-widest text-white uppercase focus:border-sky-400 focus:outline-none"
              />
            </div>
            <button
              disabled={loading || joinCode.length < 4 || !validation.valid}
              onClick={() => onJoinRoom(joinCode)}
              className="w-full rounded-xl bg-sky-600 py-2.5 text-sm font-bold text-white shadow-lg shadow-sky-600/25 hover:bg-sky-500 disabled:opacity-40 cursor-pointer"
            >
              Beitreten
            </button>
          </div>

          {/* Solo / Hotseat Test Mode */}
          <div className="rounded-2xl border border-emerald-500/35 bg-gradient-to-b from-emerald-950/40 to-slate-900/90 p-5 flex flex-col justify-between gap-4">
            <div>
              <div className="inline-flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-500/20 text-emerald-300 border border-emerald-500/40 mb-3">
                <Play className="h-5 w-5" />
              </div>
              <h2 className="text-lg font-bold text-white">Solo-Test / Hotseat</h2>
              <p className="mt-1 text-xs text-slate-300 leading-relaxed">
                Steuere beide Spieler an einem Bildschirm – perfekt zum sofortigen Ausprobieren deiner Decks & Regeln!
              </p>
            </div>
            <button
              disabled={loading || !validation.valid}
              onClick={() => onCreateRoom("hotseat", bestOf)}
              className="w-full rounded-xl bg-emerald-600 py-2.5 text-sm font-bold text-white shadow-lg shadow-emerald-600/25 hover:bg-emerald-500 disabled:opacity-40 cursor-pointer"
            >
              Sofort lokal testen
            </button>
          </div>
        </div>

        {/* Desktop .exe Server URL Bar */}
        {desktop && (
          <div className="rounded-2xl border border-slate-800 bg-slate-900/70 px-4 py-3 flex flex-wrap items-center gap-2 text-xs">
            <span className="inline-flex items-center gap-1.5 font-bold text-slate-300">
              <Server className="h-3.5 w-3.5 text-sky-400" /> Server:
            </span>
            <input
              type="text"
              value={serverInput}
              onChange={(e) => setServerInput(e.target.value)}
              className="flex-1 min-w-[220px] rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1 text-xs text-slate-200 font-mono"
            />
            <button
              onClick={() => {
                setServerOrigin(serverInput);
                setServerSaved(true);
                setTimeout(() => setServerSaved(false), 1500);
              }}
              className="rounded-lg bg-slate-800 border border-slate-700 px-2.5 py-1 font-semibold text-white hover:bg-slate-700 cursor-pointer"
            >
              {serverSaved ? "✓ Gespeichert" : "Übernehmen"}
            </button>
            <button
              onClick={() => {
                const cloud = getDefaultCloudServer();
                setServerInput(cloud);
                setServerOrigin(cloud);
              }}
              className="rounded-lg bg-indigo-950 border border-indigo-700 px-2.5 py-1 font-semibold text-indigo-200 hover:bg-indigo-900 cursor-pointer"
            >
              Cloudflare Live
            </button>
            <button
              onClick={() => {
                const local = "http://localhost:5173";
                setServerInput(local);
                setServerOrigin(local);
              }}
              className="rounded-lg bg-slate-900 border border-slate-700 px-2.5 py-1 font-semibold text-slate-300 hover:bg-slate-800 cursor-pointer"
            >
              Lokal
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
