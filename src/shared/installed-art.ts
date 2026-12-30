import { APP_VERSION, GIT_SHA } from "./version";

declare const __INSTALLED_CARD_ARTS__: Record<string, string> | undefined;

const ART_CACHE_KEY = encodeURIComponent(`${APP_VERSION}-${GIT_SHA}`);

/**
 * Automatically generated at build time from `public/cards/*.{png,jpg,jpeg,webp}`.
 * Maps cardId (e.g. "char-natsu") -> filename (e.g. "char-natsu.png").
 */
export const INSTALLED_CARD_ARTS: Record<string, string> =
  typeof __INSTALLED_CARD_ARTS__ !== "undefined" ? __INSTALLED_CARD_ARTS__ : {};

export const CARD_BACK_URL = `./card-back.jpg?v=${ART_CACHE_KEY}`;

export function getInstalledCardArtUrl(cardId: string): string | null {
  const filename = INSTALLED_CARD_ARTS[cardId];
  return filename ? `./cards/${filename}?v=${ART_CACHE_KEY}` : null;
}

export function normalizeCardArtKey(raw: string): string {
  return raw
    .replace(/^.*[/\\]/, "")
    .replace(/\.(png|jpe?g|webp|pdf)$/i, "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "");
}
