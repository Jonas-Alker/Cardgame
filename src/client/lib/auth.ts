import type { DeckList } from "../../shared/types";
import { apiUrl } from "./api";

const AUTH_TOKEN_KEY = "anime_tcg_auth_token_v1";

export function loadAuthToken(): string | null {
  return localStorage.getItem(AUTH_TOKEN_KEY);
}

export function saveAuthToken(token: string | null) {
  if (token) localStorage.setItem(AUTH_TOKEN_KEY, token);
  else localStorage.removeItem(AUTH_TOKEN_KEY);
}

export interface AuthResponse {
  ok: boolean;
  username?: string;
  email?: string;
  avatar?: string;
  token?: string;
  decks?: DeckList[];
  error?: string;
}

export async function apiRegister(
  username: string,
  password: string,
  email = ""
): Promise<AuthResponse> {
  const res = await fetch(apiUrl("/api/auth/register"), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ username, password, email }),
  });
  return (await res.json()) as AuthResponse;
}

export async function apiUpdateEmail(
  token: string,
  email: string
): Promise<{ ok: boolean; email?: string; error?: string }> {
  const res = await fetch(apiUrl("/api/auth/email"), {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({ email }),
  });
  return (await res.json()) as { ok: boolean; email?: string; error?: string };
}

export async function apiForgotPassword(
  identifier: string
): Promise<{ ok: boolean; maskedEmail?: string; error?: string }> {
  const res = await fetch(apiUrl("/api/auth/forgot-password"), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ identifier }),
  });
  return (await res.json()) as { ok: boolean; maskedEmail?: string; error?: string };
}

export async function apiResetPassword(
  identifier: string,
  code: string,
  newPassword: string
): Promise<AuthResponse> {
  const res = await fetch(apiUrl("/api/auth/reset-password"), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ identifier, code, newPassword }),
  });
  return (await res.json()) as AuthResponse;
}

export async function apiChangePassword(
  token: string,
  currentPassword: string,
  newPassword: string
): Promise<{ ok: boolean; token?: string; error?: string }> {
  const res = await fetch(apiUrl("/api/auth/change-password"), {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({ currentPassword, newPassword }),
  });
  return (await res.json()) as { ok: boolean; token?: string; error?: string };
}

export async function apiUpdateAvatar(
  token: string,
  avatar: string
): Promise<{ ok: boolean; avatar?: string; error?: string }> {
  const res = await fetch(apiUrl("/api/auth/avatar"), {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({ avatar }),
  });
  return (await res.json()) as { ok: boolean; avatar?: string; error?: string };
}

export async function apiLogin(username: string, password: string): Promise<AuthResponse> {
  const res = await fetch(apiUrl("/api/auth/login"), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ username, password }),
  });
  return (await res.json()) as AuthResponse;
}

export async function apiMe(token: string): Promise<AuthResponse> {
  const res = await fetch(apiUrl("/api/auth/me"), {
    headers: { Authorization: `Bearer ${token}` },
  });
  return (await res.json()) as AuthResponse;
}

export async function apiLogout(token: string): Promise<void> {
  await fetch(apiUrl("/api/auth/logout"), {
    method: "POST",
    headers: { Authorization: `Bearer ${token}` },
  }).catch(() => {});
}

export async function apiSaveDeck(
  token: string,
  deck: DeckList
): Promise<{ ok: boolean; decks?: DeckList[]; error?: string }> {
  const res = await fetch(apiUrl("/api/decks"), {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify(deck),
  });
  return (await res.json()) as { ok: boolean; decks?: DeckList[]; error?: string };
}

export async function apiDeleteDeck(
  token: string,
  deckId: string
): Promise<{ ok: boolean; decks?: DeckList[]; error?: string }> {
  const res = await fetch(apiUrl(`/api/decks/${encodeURIComponent(deckId)}`), {
    method: "DELETE",
    headers: { Authorization: `Bearer ${token}` },
  });
  return (await res.json()) as { ok: boolean; decks?: DeckList[]; error?: string };
}
