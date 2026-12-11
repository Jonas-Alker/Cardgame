import { CARD_BY_NAME, CARD_CATALOG } from "./cards";
import type { DeckList } from "./types";

function addCopies(target: string[], cardName: string, count: number) {
  const card = CARD_BY_NAME.get(cardName.toLowerCase());
  if (!card) return;
  const clamped = Math.min(count, card.maxCopies);
  for (let i = 0; i < clamped; i++) {
    target.push(card.id);
  }
}

function buildStarterDeck(
  id: string,
  name: string,
  mainSpec: [string, number][],
  equipSpec: [string, number][]
): DeckList {
  const mainDeck: string[] = [];
  const equipDeck: string[] = [];

  for (const [cardName, count] of mainSpec) {
    addCopies(mainDeck, cardName, count);
  }
  for (const [cardName, count] of equipSpec) {
    addCopies(equipDeck, cardName, count);
  }

  // Fill any remaining slots cleanly up to 40 M / 20 A using valid legal cards
  const mPool = [
    ...CARD_CATALOG.characters,
    ...CARD_CATALOG.items.filter((i) => i.deck === "M"),
  ];
  const aPool = CARD_CATALOG.items.filter((i) => i.deck === "A");

  const countOf = (arr: string[], cid: string) => arr.filter((x) => x === cid).length;

  for (const card of mPool) {
    if (mainDeck.length >= 40) break;
    while (mainDeck.length < 40 && countOf(mainDeck, card.id) < card.maxCopies) {
      mainDeck.push(card.id);
    }
  }
  for (const card of aPool) {
    if (equipDeck.length >= 20) break;
    while (equipDeck.length < 20 && countOf(equipDeck, card.id) < card.maxCopies) {
      equipDeck.push(card.id);
    }
  }

  return { id, name, mainDeck, equipDeck };
}

export const STARTER_DECKS: DeckList[] = [
  buildStarterDeck(
    "starter-fairy-tail",
    "Fairy Tail & Feuer/Wasser",
    [
      ["Natsu", 3],
      ["Gray", 3],
      ["Wendy", 3],
      ["Gajeel", 3],
      ["Juvia", 3],
      ["Lucy", 3],
      ["Noelle", 3],
      ["Sanji", 3],
      ["Tenrou Jima", 2],
      ["Meer", 2],
      ["Fairy Law", 2],
      ["Kansou", 3],
      ["Zeitsprung", 2],
      ["Das Herz der Karten", 1],
      ["Observationshaki", 2],
      ["Spuren der Schlacht", 2],
    ],
    [
      ["Star Dress", 3],
      ["Schlüssel: Leo", 2],
      ["Schlüssel: Taurus", 2],
      ["Schlüssel: Aquarius", 2],
      ["Schlüssel: Virgo", 2],
      ["Schlüssel: Sagittarius", 2],
      ["Schlüssel: Aries", 2],
      ["Blitzflammendrachenmodus", 2],
      ["Devil Slayer", 1],
      ["Refill", 2],
      ["Umwandlung", 2],
    ]
  ),
  buildStarterDeck(
    "starter-naruto-onepiece",
    "Shinobi & Piraten (Kampf/Blitz/Dunkel)",
    [
      ["Naruto", 3],
      ["Sasuke", 3],
      ["Sakura", 3],
      ["Kakashi", 3],
      ["Neji Hyuga", 3],
      ["Rock Lee", 3],
      ["Luffy", 3],
      ["Zorro", 3],
      ["Killua", 3],
      ["Die Kraft der Jugend", 3],
      ["Amaterasu", 3],
      ["Edo Tensei", 2],
      ["Room", 2],
      ["Zeitsprung", 2],
      ["Das Herz der Karten", 1],
    ],
    [
      ["Zorros Schwert", 3],
      ["Jutsu des Tausches", 3],
      ["Raid-Suit", 2],
      ["Reinkarnationsgürtel", 3],
      ["Befreiungsschlag", 3],
      ["Schwachpunktvisier", 2],
      ["Redirect", 2],
      ["Refill", 2],
      ["Eraserhead", 2],
    ]
  ),
  buildStarterDeck(
    "starter-clover-hunter",
    "Black Clover & Hunter x Hunter",
    [
      ["Asta", 2],
      ["Yami", 2],
      ["Yuno", 3],
      ["Noelle", 3],
      ["Charmy", 3],
      ["Gauche", 3],
      ["Gon", 3],
      ["Killua", 3],
      ["Kurapika", 3],
      ["Hisoka", 3],
      ["Sakatoki", 3],
      ["Komm in meinen Orden!", 3],
      ["Roter Faden des Schicksals", 2],
      ["Dr Blythe", 2],
      ["Tor des gefallenen Engels", 1],
      ["Das Herz der Karten", 1],
    ],
    [
      ["Grimoire", 3],
      ["Bell", 2],
      ["Cross Tail", 3],
      ["Mahapadma", 2],
      ["Notfallversorgung", 2],
      ["Verschrotten", 2],
      ["Item 36", 2],
      ["Refill", 2],
      ["Fanservice", 2],
      ["Eraserhead", 2],
    ]
  ),
];
