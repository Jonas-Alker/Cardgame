import { STARTER_DECKS } from "../../shared/starter-decks";
import type { DeckList } from "../../shared/types";

const DECKS_KEY = "anime_tcg_decks_v1";
const ACTIVE_DECK_KEY = "anime_tcg_active_deck_v1";
const PLAYER_NAME_KEY = "anime_tcg_player_name_v1";
const PLAYER_AVATAR_KEY = "anime_tcg_player_avatar_v1";
const CLIENT_TOKEN_KEY = "anime_tcg_client_token_v1";

export function loadDecks(): DeckList[] {
  try {
    const raw = localStorage.getItem(DECKS_KEY);
    if (!raw) return [...STARTER_DECKS];
    const parsed = JSON.parse(raw) as DeckList[];
    if (!Array.isArray(parsed) || parsed.length === 0) return [...STARTER_DECKS];
    return parsed;
  } catch {
    return [...STARTER_DECKS];
  }
}

export function saveDecks(decks: DeckList[]) {
  localStorage.setItem(DECKS_KEY, JSON.stringify(decks));
}

export function loadActiveDeckId(decks: DeckList[]): string {
  const saved = localStorage.getItem(ACTIVE_DECK_KEY);
  if (saved && decks.some((d) => d.id === saved)) return saved;
  return decks[0]?.id ?? STARTER_DECKS[0].id;
}

export function saveActiveDeckId(id: string) {
  localStorage.setItem(ACTIVE_DECK_KEY, id);
}

export function loadPlayerName(): string {
  return localStorage.getItem(PLAYER_NAME_KEY) || "Duellant";
}

export function savePlayerName(name: string) {
  localStorage.setItem(PLAYER_NAME_KEY, name);
}

export function loadPlayerAvatar(): string {
  return localStorage.getItem(PLAYER_AVATAR_KEY) || "";
}

export function savePlayerAvatar(avatar: string) {
  if (avatar) localStorage.setItem(PLAYER_AVATAR_KEY, avatar);
  else localStorage.removeItem(PLAYER_AVATAR_KEY);
}

export function getClientToken(): string {
  let token = localStorage.getItem(CLIENT_TOKEN_KEY);
  if (!token) {
    token = crypto.randomUUID();
    localStorage.setItem(CLIENT_TOKEN_KEY, token);
  }
  return token;
}
