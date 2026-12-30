declare const __INSTALLED_CARD_ARTS__: Record<string, string> | undefined;

/**
 * Automatically generated at build time from `public/cards/*.{png,jpg,jpeg,webp}`.
 * Maps cardId (e.g. "char-natsu") -> filename (e.g. "char-natsu.png").
 */
export const INSTALLED_CARD_ARTS: Record<string, string> =
  typeof __INSTALLED_CARD_ARTS__ !== "undefined" ? __INSTALLED_CARD_ARTS__ : {};

export function getInstalledCardArtUrl(cardId: string): string | null {
  const filename = INSTALLED_CARD_ARTS[cardId];
  return filename ? `./cards/${filename}` : null;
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
