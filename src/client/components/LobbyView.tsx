import {
  BookOpen,
  Cloud,
  Download,
  Eye,
  FolderOpen,
  Layers,
  Lock,
  LogIn,
  LogOut,
  Mail,
  Play,
  RefreshCw,
  Server,
  Sparkles,
  Swords,
  Upload,
  UserPlus,
  Users,
  Volume2,
  VolumeX,
  Wifi,
} from "lucide-react";
import { useEffect, useState } from "react";
import { ALL_CARDS, validateDeck } from "../../shared/cards";
import { CHANGELOG } from "../../shared/changelog";
import { canAccessCardUploads } from "../../shared/upload-access";
import { APP_VERSION, GIT_SHA } from "../../shared/version";
import { CardUploadsModal } from "./CardUploadsModal";
import type { DeckList } from "../../shared/types";
import {
  applyAppUpdate,
  checkForAppUpdate,
  getDefaultCloudServer,
  getElectronAPI,
  getServerOrigin,
  isDesktopApp,
  isLanOrigin,
  setServerOrigin,
  type LanStatus,
  type UpdateCheckResult,
} from "../lib/api";
import { isSoundEnabled, playSound, setSoundEnabled } from "../lib/sound";
import { apiUpdateEmail } from "../lib/auth";

interface LobbyViewProps {
  authUser: string | null;
  authToken: string | null;
  authEmail: string;
  onAuthEmailUpdated: (email: string) => void;
  playerName: string;
  onChangePlayerName: (name: string) => void;
  decks: DeckList[];
  activeDeckId: string;
  onSelectDeck: (id: string) => void;
  onCreateRoom: (mode: "online" | "hotseat", bestOf: 1 | 3) => Promise<void>;
  onJoinRoom: (roomCode: string) => void;
  onSpectateRoom: (roomCode: string) => void;
  onHostLan: (bestOf: 1 | 3) => Promise<void>;
  onJoinLan: (hostIp: string, roomCode: string) => Promise<void>;
  onStopLanAndReturnOnline: () => Promise<void>;
  lanStatus: LanStatus | null;
  localDecksPath: string | null;
  onOpenDeckBuilder: () => void;
  onOpenRuleset: () => void;
  onOpenAuth: (mode: "login" | "register") => void;
  onLogout: () => void;
  error: string | null;
  loading: boolean;
}

export function LobbyView({
  authUser,
  authToken,
  authEmail,
  onAuthEmailUpdated,
  playerName,
  onChangePlayerName,
  decks,
  activeDeckId,
  onSelectDeck,
  onCreateRoom,
  onJoinRoom,
  onSpectateRoom,
  onHostLan,
  onJoinLan,
  onStopLanAndReturnOnline,
  lanStatus,
  localDecksPath,
  onOpenDeckBuilder,
  onOpenRuleset,
  onOpenAuth,
  onLogout,
  error,
  loading,
}: LobbyViewProps) {
  const [joinCode, setJoinCode] = useState("");
  const [lanHostIp, setLanHostIp] = useState("");
  const [lanJoinCode, setLanJoinCode] = useState("");
  const [bestOf, setBestOf] = useState<1 | 3>(1);
  const desktop = isDesktopApp();
  const inLanMode = isLanOrigin();
  const [serverInput, setServerInput] = useState<string>(() => getServerOrigin() || window.location.origin);
  const [serverSaved, setServerSaved] = useState(false);
  const [updateInfo, setUpdateInfo] = useState<UpdateCheckResult | null>(null);
  const [updateChecking, setUpdateChecking] = useState(false);
  const [updateNotice, setUpdateNotice] = useState<string | null>(null);
  const [soundOn, setSoundOn] = useState(() => isSoundEnabled());
  const [changelogOpen, setChangelogOpen] = useState(false);
  const [uploadsOpen, setUploadsOpen] = useState(false);
  const [emailModalOpen, setEmailModalOpen] = useState(false);
  const [emailDraft, setEmailDraft] = useState(authEmail);
  const [emailSaving, setEmailSaving] = useState(false);
  const [emailFeedback, setEmailFeedback] = useState<string | null>(null);
  const showCardUploadBtn = !inLanMode && !!authToken && canAccessCardUploads(authUser);

  async function runUpdateCheck(silent = false) {
    setUpdateChecking(true);
    if (!silent) setUpdateNotice(null);
    try {
      const res = await checkForAppUpdate();
      setUpdateInfo(res);
      if (!silent) {
        setUpdateNotice(
          res.hasUpdate
            ? `Update auf v${res.latestVersion} gefunden!`
            : `Alles aktuell (v${res.currentVersion})`
        );
        setTimeout(() => setUpdateNotice(null), 4000);
      }
    } catch {
      if (!silent) {
        setUpdateNotice("Update-Prüfung fehlgeschlagen (offline?)");
        setTimeout(() => setUpdateNotice(null), 4000);
      }
    } finally {
      setUpdateChecking(false);
    }
  }

  useEffect(() => {
    void runUpdateCheck(true);
    const id = window.setInterval(() => void runUpdateCheck(true), 180_000);
    return () => window.clearInterval(id);
  }, []);

  const activeDeck = decks.find((d) => d.id === activeDeckId) ?? decks[0];
  const validation = validateDeck(activeDeck);

  return (
    <div className="min-h-screen flex items-center justify-center p-4">
      <div className="w-full max-w-4xl space-y-6">
        {/* Live Update Banner when a newer Cloudflare deploy is detected */}
        {updateInfo?.hasUpdate && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-emerald-400/60 bg-emerald-950/60 px-4 py-3 shadow-lg">
            <div className="text-xs text-emerald-100">
              <strong className="text-emerald-300">✨ Neue Version verfügbar (v{updateInfo.latestVersion})!</strong>{" "}
              Ein Klick lädt sofort das neueste Update – ganz ohne neue `.exe`.
            </div>
            <button
              onClick={() => void applyAppUpdate()}
              className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 py-1.5 text-xs font-bold text-white hover:bg-emerald-500 cursor-pointer"
            >
              <Download className="h-3.5 w-3.5" /> Jetzt aktualisieren
            </button>
          </div>
        )}

        {/* Active LAN Session Banner */}
        {(inLanMode || lanStatus?.running) && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-400/60 bg-amber-950/50 px-4 py-3 shadow-lg">
            <div className="text-xs text-amber-100">
              <strong className="text-amber-300">🏠 LAN-Modus aktiv</strong>{" "}
              {lanStatus?.running && lanStatus.primaryUrl ? (
                <>
                  – Host erreichbar im WLAN unter{" "}
                  <code className="rounded bg-slate-950 px-1.5 py-0.5 font-mono text-amber-200">
                    {lanStatus.primaryUrl.replace(/^http:\/\//, "")}
                  </code>
                </>
              ) : (
                <>– Verbunden mit lokalem LAN-Server ({window.location.host})</>
              )}
            </div>
            <button
              onClick={() => void onStopLanAndReturnOnline()}
              className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-indigo-500 cursor-pointer"
            >
              <Cloud className="h-3.5 w-3.5" /> Zurück zum Online-Server
            </button>
          </div>
        )}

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
              <div className="flex flex-wrap items-center gap-2">
                {showCardUploadBtn && (
                  <button
                    type="button"
                    onClick={() => setUploadsOpen(true)}
                    title="Karten-Artwork hochladen (Ordner, PNG, JPG, PDF)"
                    className="inline-flex items-center gap-1.5 rounded-xl border border-indigo-400/50 bg-indigo-600/80 px-3 py-1.5 text-xs font-bold text-white hover:bg-indigo-500 cursor-pointer"
                  >
                    <Upload className="h-3.5 w-3.5" /> Karten-Upload
                  </button>
                )}
                {!inLanMode && authToken && (
                  <button
                    type="button"
                    onClick={() => {
                      setEmailDraft(authEmail);
                      setEmailFeedback(null);
                      setEmailModalOpen(true);
                    }}
                    title={
                      authEmail
                        ? `Reset-E-Mail: ${authEmail} (klicken zum Ändern)`
                        : "E-Mail für Passwort-Reset hinterlegen"
                    }
                    className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold cursor-pointer ${
                      authEmail
                        ? "border-emerald-500/40 bg-emerald-950/35 text-emerald-200 hover:bg-emerald-900/40"
                        : "border-amber-500/50 bg-amber-950/40 text-amber-200 hover:bg-amber-900/50"
                    }`}
                  >
                    <Mail className="h-3.5 w-3.5" />
                    {authEmail ? "Reset-E-Mail ✓" : "Reset-E-Mail setzen"}
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    const next = !soundOn;
                    setSoundOn(next);
                    setSoundEnabled(next);
                    if (next) playSound("uiClick");
                  }}
                  title={soundOn ? "Ton stummschalten" : "Ton einschalten"}
                  className="inline-flex items-center gap-1 rounded-xl border border-slate-700 bg-slate-800 px-2.5 py-1.5 text-xs font-semibold text-slate-200 hover:bg-slate-700 cursor-pointer"
                >
                  {soundOn ? <Volume2 className="h-3.5 w-3.5 text-sky-300" /> : <VolumeX className="h-3.5 w-3.5 text-slate-500" />}
                </button>
                <button
                  onClick={onLogout}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-800 px-3 py-1.5 text-xs font-semibold text-slate-200 hover:bg-slate-700 cursor-pointer"
                >
                  <LogOut className="h-3.5 w-3.5" /> Abmelden
                </button>
              </div>
            </>
          ) : (
            <>
              <div className="text-xs text-slate-300">
                <strong className="text-amber-300">Gast-Modus:</strong> Decks werden nur lokal in diesem Browser gespeichert. Erstelle ein Konto für private Cloud-Decks!
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {showCardUploadBtn && (
                  <button
                    type="button"
                    onClick={() => setUploadsOpen(true)}
                    title="Karten-Artwork hochladen (Ordner, PNG, JPG, PDF)"
                    className="inline-flex items-center gap-1.5 rounded-xl border border-indigo-400/50 bg-indigo-600/80 px-3 py-1.5 text-xs font-bold text-white hover:bg-indigo-500 cursor-pointer"
                  >
                    <Upload className="h-3.5 w-3.5" /> Karten-Upload
                  </button>
                )}
                {!inLanMode && authToken && (
                  <button
                    type="button"
                    onClick={() => {
                      setEmailDraft(authEmail);
                      setEmailFeedback(null);
                      setEmailModalOpen(true);
                    }}
                    title={
                      authEmail
                        ? `Reset-E-Mail: ${authEmail} (klicken zum Ändern)`
                        : "E-Mail für Passwort-Reset hinterlegen"
                    }
                    className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold cursor-pointer ${
                      authEmail
                        ? "border-emerald-500/40 bg-emerald-950/35 text-emerald-200 hover:bg-emerald-900/40"
                        : "border-amber-500/50 bg-amber-950/40 text-amber-200 hover:bg-amber-900/50"
                    }`}
                  >
                    <Mail className="h-3.5 w-3.5" />
                    {authEmail ? "Reset-E-Mail ✓" : "Reset-E-Mail setzen"}
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    const next = !soundOn;
                    setSoundOn(next);
                    setSoundEnabled(next);
                    if (next) playSound("uiClick");
                  }}
                  title={soundOn ? "Ton stummschalten" : "Ton einschalten"}
                  className="inline-flex items-center gap-1 rounded-xl border border-slate-700 bg-slate-800 px-2.5 py-1.5 text-xs font-semibold text-slate-200 hover:bg-slate-700 cursor-pointer"
                >
                  {soundOn ? <Volume2 className="h-3.5 w-3.5 text-sky-300" /> : <VolumeX className="h-3.5 w-3.5 text-slate-500" />}
                </button>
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
        <div className="rounded-2xl border border-slate-800 bg-slate-900/75 p-5 shadow-xl space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="min-w-0">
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
            <div className="min-w-0">
              <label className="block text-xs font-semibold uppercase tracking-wider text-slate-400 mb-1.5">
                Aktives Deck {authUser ? "(privat im Konto)" : "(lokal)"}
              </label>
              <select
                value={activeDeck.id}
                onChange={(e) => onSelectDeck(e.target.value)}
                className="w-full min-w-0 truncate rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2.5 text-sm font-medium text-white focus:border-indigo-500 focus:outline-none"
              >
                {decks.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name} ({d.mainDeck.length}M / {d.equipDeck.length}A)
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-800/90 pt-3.5">
            <div className="text-xs">
              {validation.valid ? (
                <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/15 border border-emerald-500/40 px-3 py-1 font-semibold text-emerald-300">
                  ✅ Turnierlegal • {activeDeck.mainDeck.length} Main / {activeDeck.equipDeck.length} A-Deck
                </span>
              ) : (
                <span className="inline-flex items-center gap-1.5 rounded-full bg-rose-500/15 border border-rose-500/40 px-3 py-1 font-semibold text-rose-300">
                  ⚠️ {validation.errors[0]}
                </span>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {desktop && localDecksPath && (
                <button
                  onClick={() => void getElectronAPI()?.openDecksFolder?.()}
                  title={`Lokale Deck-Datei: ${localDecksPath}`}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs font-semibold text-amber-200 hover:bg-slate-800 transition cursor-pointer shrink-0"
                >
                  <FolderOpen className="h-3.5 w-3.5 text-amber-400" /> Lokale Decks
                </button>
              )}
              <button
                onClick={onOpenRuleset}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-800 px-3.5 py-2 text-sm font-bold text-slate-200 hover:bg-slate-700 transition cursor-pointer shrink-0"
              >
                <BookOpen className="h-4 w-4 text-emerald-400" /> Regelwerk
              </button>
              <button
                onClick={onOpenDeckBuilder}
                className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-indigo-600 to-sky-600 px-4 py-2 text-sm font-bold text-white shadow-lg shadow-indigo-600/25 hover:brightness-110 transition cursor-pointer shrink-0"
              >
                <Layers className="h-4 w-4" /> Deckbuilder &amp; Karten ({ALL_CARDS.length})
              </button>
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
            <div className="space-y-2">
              <button
                disabled={loading || joinCode.length < 4 || !validation.valid}
                onClick={() => onJoinRoom(joinCode)}
                className="w-full rounded-xl bg-sky-600 py-2.5 text-sm font-bold text-white shadow-lg shadow-sky-600/25 hover:bg-sky-500 disabled:opacity-40 cursor-pointer"
              >
                Als Spieler beitreten
              </button>
              <button
                disabled={loading || joinCode.length < 4}
                onClick={() => onSpectateRoom(joinCode)}
                className="w-full inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-700 bg-slate-900 py-2 text-xs font-bold text-slate-200 hover:bg-slate-800 disabled:opacity-40 cursor-pointer"
              >
                <Eye className="h-3.5 w-3.5 text-sky-300" /> Als Zuschauer beitreten
              </button>
            </div>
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

        {/* Built-in LAN Multiplayer Panel (Desktop .exe only!) */}
        {desktop && (
          <div className="rounded-2xl border border-amber-500/35 bg-gradient-to-r from-amber-950/35 via-slate-900/90 to-slate-900/90 p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <div className="inline-flex h-9 w-9 items-center justify-center rounded-xl bg-amber-500/20 text-amber-300 border border-amber-500/40">
                  <Wifi className="h-5 w-5" />
                </div>
                <div>
                  <h2 className="text-base font-extrabold text-white">LAN-Multiplayer (Ohne Internet)</h2>
                  <p className="text-xs text-slate-300">
                    Direkt im selben WLAN/LAN gegeneinander spielen – Decks werden lokal in <code className="text-amber-200">decks.json</code> gespeichert.
                  </p>
                </div>
              </div>
              {lanStatus?.running && lanStatus.primaryUrl && (
                <span className="rounded-full bg-emerald-500/20 border border-emerald-400/50 px-3 py-1 text-xs font-mono font-bold text-emerald-200">
                  Host aktiv: {lanStatus.primaryUrl.replace(/^http:\/\//, "")}
                </span>
              )}
            </div>

            <div className="grid gap-3 md:grid-cols-2">
              {/* Host LAN */}
              <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-3.5 flex flex-col justify-between gap-3">
                <div className="text-xs text-slate-300 leading-relaxed">
                  <strong className="text-amber-200">1. LAN-Spiel hosten:</strong> Startet automatisch einen lokalen Spielserver (Port 8787) auf diesem PC. Freunde im WLAN können per PC-App <em>oder</em> Browser beitreten.
                </div>
                <button
                  disabled={loading || !validation.valid}
                  onClick={() => void onHostLan(bestOf)}
                  className="w-full rounded-xl bg-amber-600 py-2 text-xs font-extrabold text-white hover:bg-amber-500 disabled:opacity-40 cursor-pointer"
                >
                  🏠 LAN-Spiel hosten (Best of {bestOf})
                </button>
              </div>

              {/* Join LAN */}
              <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-3.5 space-y-2.5">
                <div className="text-xs text-slate-300">
                  <strong className="text-sky-200">2. LAN-Spiel beitreten:</strong> Host-IP + optional Raumcode eingeben.
                </div>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={lanHostIp}
                    onChange={(e) => setLanHostIp(e.target.value)}
                    placeholder="Host-IP (z.B. 192.168.178.42)"
                    className="flex-1 min-w-0 rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs font-mono text-white focus:border-sky-400 focus:outline-none"
                  />
                  <input
                    type="text"
                    value={lanJoinCode}
                    onChange={(e) => setLanJoinCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ""))}
                    maxLength={10}
                    placeholder="Code"
                    className="w-24 rounded-lg border border-slate-700 bg-slate-900 px-2 py-1.5 text-center text-xs font-mono font-bold text-white uppercase focus:border-sky-400 focus:outline-none"
                  />
                </div>
                <button
                  disabled={!lanHostIp.trim() || !validation.valid}
                  onClick={() => void onJoinLan(lanHostIp, lanJoinCode)}
                  className="w-full rounded-xl bg-sky-600 py-2 text-xs font-extrabold text-white hover:bg-sky-500 disabled:opacity-40 cursor-pointer"
                >
                  🔌 Per LAN verbinden
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Desktop .exe Server & Update Footer Bar */}
        <div className="rounded-2xl border border-slate-800 bg-slate-900/70 px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setChangelogOpen(true)}
              title="Changelog aller Versionen anzeigen"
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-800 bg-slate-950/70 px-2.5 py-1 font-semibold text-slate-300 hover:border-indigo-400/60 hover:text-white transition cursor-pointer"
            >
              <span>{desktop ? "🖥️ PC-App" : "🌐 Web-App"}</span>
              <strong className="text-indigo-300">v{APP_VERSION}</strong>
              <span className="font-mono text-[10px] text-slate-500">#{GIT_SHA}</span>
              <span className="rounded bg-indigo-500/20 px-1.5 py-0.5 text-[10px] font-bold text-indigo-200 border border-indigo-400/30">
                Changelog
              </span>
            </button>
            <button
              disabled={updateChecking}
              onClick={() => void runUpdateCheck(false)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800 px-2.5 py-1 font-semibold text-slate-200 hover:bg-slate-700 disabled:opacity-50 cursor-pointer"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${updateChecking ? "animate-spin" : ""}`} />
              {updateChecking ? "Prüfe..." : "Nach Updates suchen"}
            </button>
            {updateNotice && <span className="text-emerald-300 font-medium">{updateNotice}</span>}
          </div>

          {desktop && (
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="inline-flex items-center gap-1 font-semibold text-slate-400">
                <Server className="h-3.5 w-3.5 text-sky-400" />
              </span>
              <input
                type="text"
                value={serverInput}
                onChange={(e) => setServerInput(e.target.value)}
                className="w-56 rounded-lg border border-slate-700 bg-slate-950 px-2 py-1 text-[11px] text-slate-200 font-mono"
              />
              <button
                onClick={async () => {
                  setServerOrigin(serverInput);
                  setServerSaved(true);
                  const electron = getElectronAPI();
                  if (electron?.navigateTo && serverInput.startsWith("http")) {
                    await electron.navigateTo(serverInput);
                  }
                  setTimeout(() => setServerSaved(false), 1500);
                }}
                className="rounded-lg bg-slate-800 border border-slate-700 px-2 py-1 font-semibold text-white hover:bg-slate-700 cursor-pointer"
              >
                {serverSaved ? "✓" : "Verbinden"}
              </button>
              <button
                onClick={async () => {
                  const cloud = getDefaultCloudServer();
                  setServerInput(cloud);
                  setServerOrigin(cloud);
                  await getElectronAPI()?.navigateTo?.(cloud);
                }}
                className="rounded-lg bg-indigo-950 border border-indigo-700 px-2 py-1 font-semibold text-indigo-200 hover:bg-indigo-900 cursor-pointer"
              >
                Live
              </button>
              <button
                onClick={async () => {
                  const local = "http://localhost:5173";
                  setServerInput(local);
                  setServerOrigin(local);
                  await getElectronAPI()?.navigateTo?.(local);
                }}
                className="rounded-lg bg-slate-900 border border-slate-700 px-2 py-1 font-semibold text-slate-300 hover:bg-slate-800 cursor-pointer"
              >
                Lokal
              </button>
            </div>
          )}
        </div>
      </div>

      {uploadsOpen && authToken && authUser && (
        <CardUploadsModal
          authToken={authToken}
          authUser={authUser}
          onClose={() => setUploadsOpen(false)}
        />
      )}

      {/* RECOVERY EMAIL MODAL */}
      {emailModalOpen && authToken && (
        <div
          onClick={() => setEmailModalOpen(false)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-2xl border border-slate-700 bg-slate-900 p-5 shadow-2xl space-y-4"
          >
            <div className="flex items-start justify-between">
              <div>
                <h3 className="text-base font-black text-white">📧 E-Mail für Passwort-Reset</h3>
                <p className="mt-1 text-xs text-slate-400">
                  Wird ausschließlich genutzt, um dir bei vergessenem Passwort einen 6-stelligen Reset-Code zu senden.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEmailModalOpen(false)}
                className="rounded-lg bg-slate-800 px-2 py-1 text-xs font-bold text-slate-300 hover:bg-slate-700 cursor-pointer"
              >
                ✕
              </button>
            </div>
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                setEmailSaving(true);
                setEmailFeedback(null);
                try {
                  const res = await apiUpdateEmail(authToken, emailDraft);
                  if (!res.ok) {
                    setEmailFeedback(`⚠️ ${res.error || "Speichern fehlgeschlagen."}`);
                  } else {
                    onAuthEmailUpdated(res.email || "");
                    setEmailFeedback(
                      res.email ? `✅ Gespeichert: ${res.email}` : "✅ E-Mail-Adresse entfernt."
                    );
                  }
                } catch {
                  setEmailFeedback("⚠️ Server nicht erreichbar.");
                } finally {
                  setEmailSaving(false);
                }
              }}
              className="space-y-3"
            >
              <input
                type="email"
                value={emailDraft}
                onChange={(e) => setEmailDraft(e.target.value)}
                placeholder="name@beispiel.de (leer lassen zum Entfernen)"
                className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2.5 text-sm text-white focus:border-indigo-500 focus:outline-none"
                autoFocus
              />
              {emailFeedback && (
                <div className="rounded-lg border border-slate-700 bg-slate-950/70 px-3 py-2 text-xs text-slate-200">
                  {emailFeedback}
                </div>
              )}
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setEmailModalOpen(false)}
                  className="rounded-xl border border-slate-700 bg-slate-800 px-3 py-2 text-xs font-semibold text-slate-300 hover:bg-slate-700 cursor-pointer"
                >
                  Schließen
                </button>
                <button
                  type="submit"
                  disabled={emailSaving}
                  className="rounded-xl bg-indigo-600 px-4 py-2 text-xs font-bold text-white hover:bg-indigo-500 disabled:opacity-50 cursor-pointer"
                >
                  {emailSaving ? "Speichere..." : "Speichern"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* CHANGELOG MODAL */}
      {changelogOpen && (
        <div
          onClick={() => setChangelogOpen(false)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-2xl max-h-[85vh] flex flex-col rounded-2xl border border-indigo-500/50 bg-slate-900 shadow-2xl overflow-hidden"
          >
            <div className="flex items-center justify-between gap-2 border-b border-slate-800 px-5 py-4 bg-slate-950/70">
              <div>
                <div className="text-[11px] font-bold uppercase tracking-wider text-indigo-400">
                  Anime TCG Arena • Versionsverlauf
                </div>
                <h3 className="text-lg font-black text-white mt-0.5">
                  📋 Changelog (v0.1.0 – v{APP_VERSION})
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setChangelogOpen(false)}
                className="rounded-lg border border-slate-700 bg-slate-800 px-3 py-1.5 text-xs font-bold text-slate-200 hover:bg-slate-700 cursor-pointer"
              >
                Schließen ✕
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-5 space-y-4">
              {CHANGELOG.map((entry) => {
                const isCurrent = entry.version === APP_VERSION;
                return (
                  <div
                    key={entry.version}
                    className={`rounded-xl border p-4 space-y-2 ${
                      isCurrent
                        ? "border-indigo-500/60 bg-indigo-950/25"
                        : "border-slate-800 bg-slate-950/60"
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span className="rounded-lg bg-indigo-600/30 border border-indigo-400/50 px-2 py-0.5 font-mono text-xs font-extrabold text-indigo-200">
                          v{entry.version}
                        </span>
                        <h4 className="text-sm font-extrabold text-white">{entry.title}</h4>
                      </div>
                      <div className="flex items-center gap-1.5">
                        {entry.tag && (
                          <span className="rounded-full bg-slate-800 border border-slate-700 px-2 py-0.5 text-[10px] font-bold text-slate-300">
                            {entry.tag}
                          </span>
                        )}
                        {isCurrent && (
                          <span className="rounded-full bg-emerald-500/20 border border-emerald-400/50 px-2 py-0.5 text-[10px] font-bold text-emerald-300">
                            Aktuell
                          </span>
                        )}
                      </div>
                    </div>
                    <ul className="list-disc pl-5 space-y-1 text-xs text-slate-300 leading-relaxed">
                      {entry.changes.map((line, i) => (
                        <li key={i}>{line}</li>
                      ))}
                    </ul>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
