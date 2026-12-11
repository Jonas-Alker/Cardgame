import rawCatalog from "./card-catalog.json";
import type {
  Attribute,
  BanlistEntry,
  CardDefinition,
  CharacterCard,
  DeckList,
  DeckValidationResult,
  GlossaryEntry,
  ItemCard,
} from "./types";

export interface CardCatalog {
  generatedAt: string;
  sourceSpreadsheetId: string;
  attributes: Attribute[];
  magicAttributes: Attribute[];
  glossary: GlossaryEntry[];
  banlist: BanlistEntry[];
  characters: CharacterCard[];
  items: ItemCard[];
}

export const CARD_CATALOG = rawCatalog as unknown as CardCatalog;

export const ALL_CARDS: CardDefinition[] = [
  ...CARD_CATALOG.characters,
  ...CARD_CATALOG.items,
];

export const CARD_BY_ID = new Map<string, CardDefinition>(
  ALL_CARDS.map((card) => [card.id, card])
);

export const CARD_BY_NAME = new Map<string, CardDefinition>(
  ALL_CARDS.map((card) => [card.name.toLowerCase(), card])
);

export const ALL_ANIMES: string[] = Array.from(
  new Set(CARD_CATALOG.characters.map((c) => c.anime).filter(Boolean))
).sort();

export function getCard(cardId: string): CardDefinition {
  const card = CARD_BY_ID.get(cardId);
  if (!card) throw new Error(`Unknown card ID: ${cardId}`);
  return card;
}

export function getCharacterCard(cardId: string): CharacterCard | null {
  const c = CARD_BY_ID.get(cardId);
  return c && c.kind === "character" ? c : null;
}

export function getItemCard(cardId: string): ItemCard | null {
  const c = CARD_BY_ID.get(cardId);
  return c && c.kind === "item" ? c : null;
}

export function validateDeck(deck: DeckList): DeckValidationResult {
  const errors: string[] = [];
  const mainCount = deck.mainDeck.length;
  const equipCount = deck.equipDeck.length;

  if (mainCount < 40 || mainCount > 60) {
    errors.push(`Main-Deck muss 40–60 Karten enthalten (aktuell: ${mainCount}).`);
  }
  if (equipCount < 20 || equipCount > 30) {
    errors.push(`Ausrüstungs-Deck (A-Deck) muss 20–30 Karten enthalten (aktuell: ${equipCount}).`);
  }

  const copyCounts = new Map<string, number>();

  for (const id of deck.mainDeck) {
    const card = CARD_BY_ID.get(id);
    if (!card) {
      errors.push(`Unbekannte Karte im Main-Deck: ${id}`);
      continue;
    }
    if (card.deck !== "M") {
      errors.push(`"${card.name}" gehört ins A-Deck, nicht ins Main-Deck.`);
    }
    copyCounts.set(id, (copyCounts.get(id) ?? 0) + 1);
  }

  for (const id of deck.equipDeck) {
    const card = CARD_BY_ID.get(id);
    if (!card) {
      errors.push(`Unbekannte Karte im A-Deck: ${id}`);
      continue;
    }
    if (card.deck !== "A") {
      errors.push(`"${card.name}" gehört ins Main-Deck, nicht ins A-Deck.`);
    }
    copyCounts.set(id, (copyCounts.get(id) ?? 0) + 1);
  }

  for (const [id, count] of copyCounts.entries()) {
    const card = CARD_BY_ID.get(id);
    if (!card) continue;
    const limit = card.maxCopies;
    if (count > limit) {
      errors.push(
        `"${card.name}" darf maximal ${limit}x im Deck sein (aktuell: ${count}x${limit < 3 ? ", Banlist" : ""}).`
      );
    }
  }

  return {
    valid: errors.length === 0,
    errors,
    mainCount,
    equipCount,
  };
}
