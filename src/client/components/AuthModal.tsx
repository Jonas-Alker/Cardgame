import { KeyRound, Lock, Mail, ShieldCheck, UserPlus, X } from "lucide-react";
import { useState } from "react";
import type { DeckList } from "../../shared/types";
import { apiForgotPassword, apiLogin, apiRegister, apiResetPassword } from "../lib/auth";

interface AuthModalProps {
  initialMode?: "login" | "register";
  onSuccess: (username: string, token: string, decks: DeckList[], email?: string, avatar?: string) => void;
  onClose: () => void;
}

export function AuthModal({ initialMode = "login", onSuccess, onClose }: AuthModalProps) {
  const [mode, setMode] = useState<"login" | "register" | "forgot">(initialMode);
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [email, setEmail] = useState("");
  const [resetStep, setResetStep] = useState<"request" | "verify">("request");
  const [resetCode, setResetCode] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [maskedEmail, setMaskedEmail] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      if (mode === "forgot") {
        if (resetStep === "request") {
          const res = await apiForgotPassword(username);
          if (!res.ok) {
            setError(res.error || "Reset-Code konnte nicht gesendet werden.");
            setBusy(false);
            return;
          }
          setMaskedEmail(res.maskedEmail || "deine hinterlegte E-Mail");
          setResetStep("verify");
          setBusy(false);
          return;
        } else {
          const res = await apiResetPassword(username, resetCode, newPassword);
          if (!res.ok || !res.token || !res.username || !res.decks) {
            setError(res.error || "Zurücksetzen fehlgeschlagen.");
            setBusy(false);
            return;
          }
          onSuccess(res.username, res.token, res.decks, res.email, res.avatar);
          return;
        }
      }

      const res =
        mode === "register"
          ? await apiRegister(username, password, email)
          : await apiLogin(username, password);
      if (!res.ok || !res.token || !res.username || !res.decks) {
        setError(res.error || "Fehlgeschlagen.");
        setBusy(false);
        return;
      }
      onSuccess(res.username, res.token, res.decks, res.email, res.avatar);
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
              {mode === "register"
                ? "Privates Konto erstellen"
                : mode === "forgot"
                  ? "Passwort zurücksetzen"
                  : "Anmelden"}
            </h2>
            <p className="mt-1 text-xs text-slate-400">
              {mode === "forgot"
                ? "Wir senden dir einen 6-stelligen Reset-Code an deine hinterlegte E-Mail."
                : "Deine Decks werden privat & sicher in deinem Konto gespeichert."}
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
              setResetStep("request");
              setError(null);
            }}
            className={`rounded-lg py-2 text-xs font-bold cursor-pointer ${
              mode === "login" || mode === "forgot"
                ? "bg-indigo-600 text-white"
                : "text-slate-400 hover:text-white"
            }`}
          >
            Anmelden
          </button>
          <button
            type="button"
            onClick={() => {
              setMode("register");
              setResetStep("request");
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

        {mode === "forgot" && resetStep === "verify" && maskedEmail && (
          <div className="rounded-xl border border-emerald-500/50 bg-emerald-950/40 px-3 py-2 text-xs text-emerald-200">
            📧 Ein 6-stelliger Reset-Code wurde an <strong>{maskedEmail}</strong> gesendet (15 Min. gültig – ggf. Spam-Ordner prüfen).
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-3.5">
          <div>
            <label className="block text-xs font-semibold text-slate-300 mb-1">
              {mode === "forgot" ? "Benutzername oder E-Mail-Adresse" : "Benutzername"}
            </label>
            <input
              type="text"
              required
              minLength={3}
              maxLength={120}
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              disabled={mode === "forgot" && resetStep === "verify"}
              placeholder={mode === "forgot" ? "Benutzername oder E-Mail eingeben" : "Benutzername eingeben"}
              className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2.5 text-sm text-white focus:border-indigo-500 focus:outline-none disabled:opacity-60"
            />
          </div>

          {mode !== "forgot" && (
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
          )}

          {mode === "register" && (
            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-1">
                E-Mail für Passwort-Reset <span className="text-slate-500">(optional, empfohlen)</span>
              </label>
              <input
                type="email"
                maxLength={120}
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="name@beispiel.de"
                className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2.5 text-sm text-white focus:border-indigo-500 focus:outline-none"
              />
            </div>
          )}

          {mode === "forgot" && resetStep === "verify" && (
            <>
              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1">
                  6-stelliger Reset-Code aus der E-Mail
                </label>
                <input
                  type="text"
                  required
                  inputMode="numeric"
                  pattern="\d{6}"
                  maxLength={6}
                  value={resetCode}
                  onChange={(e) => setResetCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
                  placeholder="123456"
                  className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2.5 text-center font-mono text-lg tracking-widest text-white focus:border-indigo-500 focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1">
                  Neues Passwort oder PIN (mind. 4 Zeichen)
                </label>
                <input
                  type="password"
                  required
                  minLength={4}
                  maxLength={100}
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder="Neues Passwort"
                  className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2.5 text-sm text-white focus:border-indigo-500 focus:outline-none"
                />
              </div>
            </>
          )}

          <button
            type="submit"
            disabled={busy}
            className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-indigo-600 py-2.5 text-sm font-bold text-white hover:bg-indigo-500 disabled:opacity-50 cursor-pointer"
          >
            {mode === "register" ? (
              <UserPlus className="h-4 w-4" />
            ) : mode === "forgot" ? (
              resetStep === "request" ? (
                <Mail className="h-4 w-4" />
              ) : (
                <KeyRound className="h-4 w-4" />
              )
            ) : (
              <Lock className="h-4 w-4" />
            )}
            {busy
              ? "Bitte warten..."
              : mode === "register"
                ? "Konto erstellen & anmelden"
                : mode === "forgot"
                  ? resetStep === "request"
                    ? "Reset-Code per E-Mail senden"
                    : "Passwort ändern & anmelden"
                  : "Einloggen"}
          </button>

          {mode === "login" && (
            <div className="text-center">
              <button
                type="button"
                onClick={() => {
                  setMode("forgot");
                  setResetStep("request");
                  setError(null);
                }}
                className="text-xs font-semibold text-indigo-300 hover:text-indigo-200 underline underline-offset-2 cursor-pointer"
              >
                Passwort vergessen? Per E-Mail zurücksetzen
              </button>
            </div>
          )}

          {mode === "forgot" && (
            <div className="flex items-center justify-between text-xs">
              <button
                type="button"
                onClick={() => {
                  setMode("login");
                  setResetStep("request");
                  setError(null);
                }}
                className="text-slate-400 hover:text-white cursor-pointer"
              >
                ← Zurück zum Login
              </button>
              {resetStep === "verify" && (
                <button
                  type="button"
                  onClick={() => {
                    setResetStep("request");
                    setError(null);
                  }}
                  className="text-indigo-300 hover:text-indigo-200 cursor-pointer"
                >
                  Neuen Code anfordern
                </button>
              )}
            </div>
          )}
        </form>

        <div className="flex items-start gap-2 rounded-xl bg-emerald-950/30 border border-emerald-500/30 p-3 text-[11px] text-emerald-200">
          <ShieldCheck className="h-4 w-4 shrink-0 text-emerald-400 mt-0.5" />
          <span>
            Passwörter/PINs werden sicher mit PBKDF2-SHA256 gehasht. Deine E-Mail wird ausschließlich für Passwort-Resets genutzt.
          </span>
        </div>
      </div>
    </div>
  );
}
