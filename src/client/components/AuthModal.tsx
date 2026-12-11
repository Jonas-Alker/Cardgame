import { Lock, ShieldCheck, UserPlus, X } from "lucide-react";
import { useState } from "react";
import type { DeckList } from "../../shared/types";
import { apiLogin, apiRegister } from "../lib/auth";

interface AuthModalProps {
  initialMode?: "login" | "register";
  onSuccess: (username: string, token: string, decks: DeckList[]) => void;
  onClose: () => void;
}

export function AuthModal({ initialMode = "login", onSuccess, onClose }: AuthModalProps) {
  const [mode, setMode] = useState<"login" | "register">(initialMode);
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      const res =
        mode === "register"
          ? await apiRegister(username, password)
          : await apiLogin(username, password);
      if (!res.ok || !res.token || !res.username || !res.decks) {
        setError(res.error || "Fehlgeschlagen.");
        setBusy(false);
        return;
      }
      onSuccess(res.username, res.token, res.decks);
    } catch {
      setError("Server nicht erreichbar.");
      setBusy(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
      <div className="w-full max-w-md rounded-2xl border border-slate-700 bg-slate-900 p-6 shadow-2xl space-y-5">
        <div className="flex items-start justify-between">
          <div>
            <h2 className="text-xl font-black text-white">
              {mode === "register" ? "Privates Konto erstellen" : "Anmelden"}
            </h2>
            <p className="mt-1 text-xs text-slate-400">
              Deine Decks werden privat & sicher in deinem Konto gespeichert.
            </p>
          </div>
          <button
            onClick={onClose}
            className="rounded-lg p-1 text-slate-400 hover:bg-slate-800 hover:text-white cursor-pointer"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Mode toggle */}
        <div className="grid grid-cols-2 gap-1.5 rounded-xl bg-slate-950 p-1 border border-slate-800">
          <button
            type="button"
            onClick={() => {
              setMode("login");
              setError(null);
            }}
            className={`rounded-lg py-2 text-xs font-bold cursor-pointer ${
              mode === "login" ? "bg-indigo-600 text-white" : "text-slate-400 hover:text-white"
            }`}
          >
            Anmelden
          </button>
          <button
            type="button"
            onClick={() => {
              setMode("register");
              setError(null);
            }}
            className={`rounded-lg py-2 text-xs font-bold cursor-pointer ${
              mode === "register" ? "bg-indigo-600 text-white" : "text-slate-400 hover:text-white"
            }`}
          >
            Neues Konto
          </button>
        </div>

        {error && (
          <div className="rounded-xl border border-rose-500/50 bg-rose-950/60 px-3 py-2 text-xs text-rose-200">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-3.5">
          <div>
            <label className="block text-xs font-semibold text-slate-300 mb-1">
              Benutzername
            </label>
            <input
              type="text"
              required
              minLength={3}
              maxLength={24}
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              placeholder="Benutzername eingeben"
              className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2.5 text-sm text-white focus:border-indigo-500 focus:outline-none"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-300 mb-1">
              Passwort oder PIN (mind. 4 Zeichen)
            </label>
            <input
              type="password"
              required
              minLength={4}
              maxLength={100}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="••••"
              className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2.5 text-sm text-white focus:border-indigo-500 focus:outline-none"
            />
          </div>

          <button
            type="submit"
            disabled={busy}
            className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-indigo-600 py-2.5 text-sm font-bold text-white hover:bg-indigo-500 disabled:opacity-50 cursor-pointer"
          >
            {mode === "register" ? <UserPlus className="h-4 w-4" /> : <Lock className="h-4 w-4" />}
            {busy
              ? "Bitte warten..."
              : mode === "register"
                ? "Konto erstellen & anmelden"
                : "Einloggen"}
          </button>
        </form>

        <div className="flex items-start gap-2 rounded-xl bg-emerald-950/30 border border-emerald-500/30 p-3 text-[11px] text-emerald-200">
          <ShieldCheck className="h-4 w-4 shrink-0 text-emerald-400 mt-0.5" />
          <span>
            Passwörter/PINs werden sicher mit PBKDF2-SHA256 gehasht. Deine Decks sind nur für dich nach dem Login sichtbar – niemals für andere Spieler.
          </span>
        </div>
      </div>
    </div>
  );
}
