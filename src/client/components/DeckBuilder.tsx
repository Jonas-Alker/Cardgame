import {
  ArrowLeft,
  BookOpen,
  ChevronLeft,
  ChevronRight,
  Cloud,
  Copy,
  Dices,
  Download,
  GraduationCap,
  Info,
  Lock,
  Plus,
  Search,
  ShieldAlert,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { ALL_ANIMES, ALL_CARDS, CARD_CATALOG, getCard, validateDeck } from "../../shared/cards";
import { getInstalledCardArtUrl } from "../../shared/installed-art";
import { ALL_ATTRIBUTES, type Attribute, type CardDefinition, type DeckList } from "../../shared/types";
import { ATTRIBUTE_STYLE, ITEM_STYLE } from "../lib/theme";
import { CardDetailPanel } from "./CardVisual";
import { RulesetContent } from "./RulesetView";

interface DeckBuilderProps {
  authUser: string | null;
  syncStatus: "local" | "saving" | "saved" | "error";
  decks: DeckList[];
  activeDeckId: string;
  autoStartTour?: boolean;
  onStartTutorialDuel?: () => void;
  onSaveDeck: (updatedDeck: DeckList, nextDecks: DeckList[]) => void;
  onDeleteDeck: (deckId: string, nextDecks: DeckList[]) => void;
  onSelectActiveDeck: (id: string) => void;
  onOpenAuth: (mode: "login" | "register") => void;
  onBack: () => void;
}

const DECKBUILDER_TOUR_KEY = "tcg_deckbuilder_tour_done_v1";

const DECKBUILDER_TOUR_STEPS = [
  {
    title: "1. Main-Deck vs. A-Deck Kategorien",
    body: "Jedes Deck besteht aus zwei Stapeln: Im Main-Deck (40–60 Karten) liegen deine 👤 Charaktere und 📜 Main-Items. Im Ausrüstungs-Deck / A-Deck (20–30 Karten) liegen deine ⚡ Equip- & Quick-Items.",
    target: "categories" as const,
  },
  {
    title: "2. Schnell filtern & suchen",
    body: "Wähle oben einen Anime oder ein Attribut aus, oder tippe direkt einen Namen, Move oder Effekt (z. B. „Heilen“ oder „Schild“) in die Suche ein.",
    target: "filters" as const,
  },
  {
    title: "3. Karten hinzufügen & Details ansehen",
    body: "Mit + und − legst du Karten in dein Deck. Banlist-Limits (Max 1 / Max 2) werden automatisch geprüft. Ein Klick auf das Artwork oder „Details“ zeigt alle Fähigkeiten & Moves.",
    target: "cards" as const,
  },
  {
    title: "4. Decks verwalten & 🎲 Zufalls-Deck",
    body: "Oben rechts wechselst du zwischen deinen Decks, erstellst ein leeres Deck oder klickst auf 🎲 für ein sofort spielbares, turnierlegales Zufalls-Deck (auch JSON Import/Export ist dabei).",
    target: "deckControls" as const,
  },
  {
    title: "5. Turnier-Check & automatische Speicherung",
    body: "Sobald die Balken grün sind (40–60 Main & 20–30 A-Deck), ist dein Deck startklar! Änderungen werden sofort im Konto (Cloud) bzw. in der PC-App zusätzlich lokal gespeichert.",
    target: "deckList" as const,
  },
];

type BrowseCategory = "characters" | "mainItems" | "equipItems";
const PAGE_SIZE = 9;

export function DeckBuilder({
  authUser,
  syncStatus,
  decks,
  activeDeckId,
  autoStartTour = false,
  onStartTutorialDuel,
  onSaveDeck,
  onDeleteDeck,
  onSelectActiveDeck,
  onOpenAuth,
  onBack,
}: DeckBuilderProps) {
  const [viewMode, setViewMode] = useState<"builder" | "rules" | "glossary" | "banlist">("builder");
  const [category, setCategory] = useState<BrowseCategory>("characters");
  const [selectedAnime, setSelectedAnime] = useState<string>(ALL_ANIMES[0] ?? "ALL");
  const [selectedAttr, setSelectedAttr] = useState<Attribute | "ALL">("ALL");
  const [selectedItemSubtype, setSelectedItemSubtype] = useState<"ALL" | "Normal" | "Perma" | "Quick" | "Equip">("ALL");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [deckListTab, setDeckListTab] = useState<"M" | "A">("M");
  const [detailCard, setDetailCard] = useState<CardDefinition | null>(null);
  const [importError, setImportError] = useState<string | null>(null);
  const [tourStep, setTourStep] = useState<number | null>(() => {
    if (autoStartTour) return 0;
    try {
      return localStorage.getItem(DECKBUILDER_TOUR_KEY) ? null : 0;
    } catch {
      return null;
    }
  });

  function finishTour() {
    setTourStep(null);
    try {
      localStorage.setItem(DECKBUILDER_TOUR_KEY, "1");
    } catch {
      // ignore
    }
  }

  const activeTour = viewMode === "builder" && tourStep !== null ? DECKBUILDER_TOUR_STEPS[tourStep] ?? null : null;

  const activeDeck = decks.find((d) => d.id === activeDeckId) ?? decks[0];
  const validation = useMemo(() => validateDeck(activeDeck), [activeDeck]);

  // Reset pagination whenever filters change
  useEffect(() => {
    setPage(1);
  }, [category, selectedAnime, selectedAttr, selectedItemSubtype, search]);

  // Sync right-hand deck tab with left-hand category for less mental overhead
  function switchCategory(next: BrowseCategory) {
    setCategory(next);
    setSelectedItemSubtype("ALL");
    setSearch("");
    if (next === "equipItems") setDeckListTab("A");
    else setDeckListTab("M");
  }

  const deckCopyCounts = useMemo(() => {
    const map = new Map<string, number>();
    for (const id of activeDeck.mainDeck) map.set(id, (map.get(id) ?? 0) + 1);
    for (const id of activeDeck.equipDeck) map.set(id, (map.get(id) ?? 0) + 1);
    return map;
  }, [activeDeck]);

  const animeCounts = useMemo(() => {
    const counts = new Map<string, number>();
    for (const c of CARD_CATALOG.characters) {
      counts.set(c.anime, (counts.get(c.anime) ?? 0) + 1);
    }
    return counts;
  }, []);

  const filteredCards = useMemo(() => {
    const q = search.trim().toLowerCase();

    // If user types a search query, search across the active category (ignoring Anime tab limit)
    if (category === "characters") {
      return CARD_CATALOG.characters.filter((c) => {
        if (!q && selectedAnime !== "ALL" && c.anime !== selectedAnime) return false;
        if (selectedAttr !== "ALL" && c.attribute !== selectedAttr && !c.secondaryAttributes.includes(selectedAttr)) {
          return false;
        }
        if (q) {
          const hay = `${c.name} ${c.anime} ${c.attribute} ${c.ability.raw} ${c.moves.map((m) => m.raw).join(" ")}`;
          return hay.toLowerCase().includes(q);
        }
        return true;
      });
    }

    if (category === "mainItems") {
      return CARD_CATALOG.items.filter((it) => {
        if (it.deck !== "M") return false;
        if (selectedItemSubtype !== "ALL" && it.itemType !== selectedItemSubtype) return false;
        if (q) {
          return `${it.name} ${it.artRef} ${it.effect}`.toLowerCase().includes(q);
        }
        return true;
      });
    }

    // equipItems (A-Deck)
    return CARD_CATALOG.items.filter((it) => {
      if (it.deck !== "A") return false;
      if (selectedItemSubtype !== "ALL" && it.itemType !== selectedItemSubtype) return false;
      if (q) {
        return `${it.name} ${it.artRef} ${it.effect}`.toLowerCase().includes(q);
      }
      return true;
    });
  }, [category, selectedAnime, selectedAttr, selectedItemSubtype, search]);

  const totalPages = Math.max(1, Math.ceil(filteredCards.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const pageCards = filteredCards.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE);

  function updateCurrentDeck(updater: (deck: DeckList) => DeckList) {
    const updated = updater(activeDeck);
    const nextDecks = decks.map((d) => (d.id === activeDeck.id ? updated : d));
    onSaveDeck(updated, nextDecks);
  }

  function addCard(card: CardDefinition) {
    const current = deckCopyCounts.get(card.id) ?? 0;
    if (current >= card.maxCopies) return;
    if (card.deck === "M" && activeDeck.mainDeck.length >= 60) return;
    if (card.deck === "A" && activeDeck.equipDeck.length >= 30) return;

    updateCurrentDeck((d) =>
      card.deck === "M"
        ? { ...d, mainDeck: [...d.mainDeck, card.id] }
        : { ...d, equipDeck: [...d.equipDeck, card.id] }
    );
  }

  function removeCard(card: CardDefinition) {
    updateCurrentDeck((d) => {
      const target = card.deck === "M" ? [...d.mainDeck] : [...d.equipDeck];
      const idx = target.lastIndexOf(card.id);
      if (idx === -1) return d;
      target.splice(idx, 1);
      return card.deck === "M" ? { ...d, mainDeck: target } : { ...d, equipDeck: target };
    });
  }

  function createNewDeck() {
    const id = `deck-${Date.now()}`;
    const newDeck: DeckList = {
      id,
      name: `Neues Deck ${decks.length + 1}`,
      mainDeck: [],
      equipDeck: [],
    };
    const nextDecks = [newDeck, ...decks];
    onSaveDeck(newDeck, nextDecks);
    onSelectActiveDeck(id);
  }

  function createRandomLegalDeck() {
    const pickRandom = <T,>(arr: T[]): T => arr[Math.floor(Math.random() * arr.length)];
    const shuffled = <T,>(arr: T[]): T[] => {
      const copy = [...arr];
      for (let i = copy.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [copy[i], copy[j]] = [copy[j], copy[i]];
      }
      return copy;
    };

    // Pick 2 synergizing primary attributes so the random deck plays well!
    const focusAttrs = shuffled([...ALL_ATTRIBUTES]).slice(0, 2);
    const counts = new Map<string, number>();
    const mainDeck: string[] = [];
    const equipDeck: string[] = [];

    const tryAdd = (card: CardDefinition, target: string[], limit: number): boolean => {
      if (target.length >= limit) return false;
      const cur = counts.get(card.id) ?? 0;
      if (cur >= card.maxCopies) return false;
      counts.set(card.id, cur + 1);
      target.push(card.id);
      return true;
    };

    const focusChars = CARD_CATALOG.characters.filter(
      (c) => focusAttrs.includes(c.attribute) || c.secondaryAttributes.some((a) => focusAttrs.includes(a))
    );
    const allChars = CARD_CATALOG.characters;
    const mainItems = CARD_CATALOG.items.filter((it) => it.deck === "M");
    const equipItems = CARD_CATALOG.items.filter((it) => it.deck === "A");

    // 1. Add ~16 focus-attribute characters (usually 2 copies each)
    for (const c of shuffled(focusChars)) {
      if (mainDeck.length >= 16) break;
      const copies = Math.min(c.maxCopies, Math.random() < 0.7 ? 2 : 3);
      for (let k = 0; k < copies && mainDeck.length < 18; k++) tryAdd(c, mainDeck, 40);
    }
    // 2. Top up to ~22 characters from entire pool
    let guard = 0;
    while (mainDeck.length < 22 && guard++ < 400) {
      const c = pickRandom(allChars);
      tryAdd(c, mainDeck, 40);
    }
    // 3. Fill remaining Main-Deck to 40 with random M-Items
    guard = 0;
    while (mainDeck.length < 40 && guard++ < 500) {
      const it = pickRandom(mainItems);
      tryAdd(it, mainDeck, 40);
    }
    // 4. Fill A-Deck to 22 legal Equip/A-Items
    guard = 0;
    while (equipDeck.length < 22 && guard++ < 500) {
      const it = pickRandom(equipItems);
      tryAdd(it, equipDeck, 22);
    }

    const id = `deck-rnd-${Date.now()}`;
    const randomDeck: DeckList = {
      id,
      name: `🎲 Zufall (${focusAttrs.join("/")})`,
      mainDeck,
      equipDeck,
    };
    const nextDecks = [randomDeck, ...decks];
    onSaveDeck(randomDeck, nextDecks);
    onSelectActiveDeck(id);
  }

  function duplicateDeck() {
    const id = `deck-${Date.now()}`;
    const copy: DeckList = {
      id,
      name: `${activeDeck.name} (Kopie)`,
      mainDeck: [...activeDeck.mainDeck],
      equipDeck: [...activeDeck.equipDeck],
    };
    const nextDecks = [copy, ...decks];
    onSaveDeck(copy, nextDecks);
    onSelectActiveDeck(id);
  }

  function handleDeleteCurrent() {
    if (decks.length <= 1) return;
    const remaining = decks.filter((d) => d.id !== activeDeck.id);
    onDeleteDeck(activeDeck.id, remaining);
  }

  function exportDeckJson() {
    const blob = new Blob([JSON.stringify(activeDeck, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${activeDeck.name.replace(/[^a-z0-9-_]+/gi, "_")}.json`;
    a.click();
    URL.revokeObjectURL(url);
  }

  function handleImportFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result)) as DeckList;
        if (!Array.isArray(parsed.mainDeck) || !Array.isArray(parsed.equipDeck)) {
          throw new Error("Ungültiges Deck-Format.");
        }
        const imported: DeckList = {
          id: `deck-${Date.now()}`,
          name: parsed.name || "Importiertes Deck",
          mainDeck: parsed.mainDeck,
          equipDeck: parsed.equipDeck,
        };
        const nextDecks = [imported, ...decks];
        onSaveDeck(imported, nextDecks);
        onSelectActiveDeck(imported.id);
        setImportError(null);
      } catch (err) {
        setImportError(err instanceof Error ? err.message : "Import fehlgeschlagen.");
      }
    };
    reader.readAsText(file);
  }

  const groupedActiveTab = useMemo(() => {
    const source = deckListTab === "M" ? activeDeck.mainDeck : activeDeck.equipDeck;
    const map = new Map<string, number>();
    for (const id of source) map.set(id, (map.get(id) ?? 0) + 1);
    return Array.from(map.entries())
      .map(([id, count]) => ({ card: getCard(id), count }))
      .sort((a, b) =>
        a.card.kind === b.card.kind
          ? a.card.name.localeCompare(b.card.name)
          : a.card.kind === "character"
            ? -1
            : 1
      );
  }, [activeDeck, deckListTab]);

  const mainPct = Math.min(100, Math.round((activeDeck.mainDeck.length / 40) * 100));
  const equipPct = Math.min(100, Math.round((activeDeck.equipDeck.length / 20) * 100));

  return (
    <div className="min-h-screen flex flex-col">
      {/* Clean Header */}
      <header className="sticky top-0 z-20 flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 bg-slate-950/95 px-4 py-3 backdrop-blur">
        <div className="flex items-center gap-3">
          <button
            onClick={onBack}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs font-semibold text-slate-200 hover:bg-slate-800 cursor-pointer"
          >
            <ArrowLeft className="h-4 w-4" /> Lobby
          </button>
          <div>
            <h1 className="text-base font-extrabold tracking-tight text-white">Deckbuilder</h1>
            <div className="text-[11px] text-slate-400">
              {authUser ? (
                <span className="inline-flex items-center gap-1 text-emerald-300">
                  <Cloud className="h-3 w-3" />
                  {syncStatus === "saving"
                    ? "Speichere privat im Konto..."
                    : syncStatus === "error"
                      ? "Speicherfehler"
                      : `Privat gespeichert (${authUser})`}
                </span>
              ) : (
                <button
                  onClick={() => onOpenAuth("register")}
                  className="inline-flex items-center gap-1 text-amber-300 hover:underline cursor-pointer"
                >
                  <Lock className="h-3 w-3" /> Gast-Modus (lokal) – Konto erstellen für private Cloud-Speicherung
                </button>
              )}
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={() => {
              setViewMode("builder");
              setTourStep(0);
            }}
            title="Interaktive Deckbuilder-Tour starten"
            className={`inline-flex items-center gap-1 rounded-xl px-3 py-1.5 text-xs font-bold cursor-pointer border ${
              activeTour
                ? "bg-amber-500 border-amber-300 text-slate-950"
                : "bg-amber-500/15 border-amber-400/50 text-amber-200 hover:bg-amber-500/25"
            }`}
          >
            <GraduationCap className="h-3.5 w-3.5" /> Tour
          </button>
          <button
            onClick={() => setViewMode("builder")}
            className={`rounded-xl px-3 py-1.5 text-xs font-bold cursor-pointer ${
              viewMode === "builder"
                ? "bg-indigo-600 text-white"
                : "bg-slate-900 text-slate-300 border border-slate-700"
            }`}
          >
            Karten &amp; Deck
          </button>
          <button
            onClick={() => setViewMode("rules")}
            className={`inline-flex items-center gap-1 rounded-xl px-3 py-1.5 text-xs font-bold cursor-pointer ${
              viewMode === "rules"
                ? "bg-emerald-600 text-white"
                : "bg-slate-900 text-slate-300 border border-slate-700"
            }`}
          >
            <BookOpen className="h-3.5 w-3.5" /> Regelwerk
          </button>
          <button
            onClick={() => setViewMode("banlist")}
            className={`inline-flex items-center gap-1 rounded-xl px-3 py-1.5 text-xs font-bold cursor-pointer ${
              viewMode === "banlist"
                ? "bg-rose-600 text-white"
                : "bg-slate-900 text-slate-300 border border-slate-700"
            }`}
          >
            <ShieldAlert className="h-3.5 w-3.5" /> Banlist ({CARD_CATALOG.banlist.length})
          </button>
          <button
            onClick={() => setViewMode("glossary")}
            className={`inline-flex items-center gap-1 rounded-xl px-3 py-1.5 text-xs font-bold cursor-pointer ${
              viewMode === "glossary"
                ? "bg-sky-600 text-white"
                : "bg-slate-900 text-slate-300 border border-slate-700"
            }`}
          >
            Glossar
          </button>
        </div>
      </header>

      {viewMode === "rules" ? (
        <div className="mx-auto w-full max-w-4xl p-6">
          <RulesetContent initialTab="rules" />
        </div>
      ) : viewMode === "glossary" ? (
        <div className="mx-auto w-full max-w-4xl p-6">
          <h2 className="text-xl font-bold text-white mb-4">Glossar & Spielbegriffe</h2>
          <div className="grid gap-3 sm:grid-cols-2">
            {CARD_CATALOG.glossary.map((g) => (
              <div key={g.term} className="rounded-xl border border-slate-800 bg-slate-900/70 p-3.5">
                <div className="text-sm font-bold text-indigo-300">{g.term}</div>
                <p className="mt-1 text-xs text-slate-300 leading-relaxed">{g.meaning}</p>
              </div>
            ))}
          </div>
        </div>
      ) : viewMode === "banlist" ? (
        <div className="mx-auto w-full max-w-4xl p-6">
          <h2 className="text-xl font-bold text-white mb-4">Aktuelle Banlist</h2>
          <div className="overflow-hidden rounded-xl border border-slate-800 bg-slate-900/70">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-800 bg-slate-950/70 text-xs uppercase text-slate-400">
                <tr>
                  <th className="px-4 py-3">Karte</th>
                  <th className="px-4 py-3">Typ</th>
                  <th className="px-4 py-3">Limit</th>
                  <th className="px-4 py-3">Grund</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70">
                {CARD_CATALOG.banlist.map((b) => (
                  <tr key={b.name} className="hover:bg-slate-800/40">
                    <td className="px-4 py-2.5 font-semibold text-white">{b.name}</td>
                    <td className="px-4 py-2.5 text-slate-300">{b.cardType}</td>
                    <td className="px-4 py-2.5">
                      <span
                        className={`rounded-full px-2.5 py-0.5 text-xs font-bold ${
                          b.maxCopies === 1
                            ? "bg-rose-500/25 text-rose-200 border border-rose-500/50"
                            : "bg-amber-500/25 text-amber-200 border border-amber-500/50"
                        }`}
                      >
                        Max {b.maxCopies}x
                      </span>
                    </td>
                    <td className="px-4 py-2.5 text-slate-300">{b.reason}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        <div className="mx-auto w-full max-w-[1440px] flex-1 flex flex-col gap-3 p-4">
          {/* Interactive DeckBuilder Guided Tour Banner */}
          {activeTour && tourStep !== null && (
            <div className="rounded-2xl border border-amber-400/70 bg-gradient-to-r from-indigo-950/95 via-slate-900/95 to-amber-950/70 p-4 shadow-xl space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className="rounded-full bg-amber-500/25 border border-amber-400/60 px-2.5 py-0.5 text-[10px] font-extrabold uppercase tracking-wider text-amber-200">
                    🎓 Deckbuilder-Tour • {tourStep + 1} / {DECKBUILDER_TOUR_STEPS.length}
                  </span>
                  <h3 className="text-sm font-black text-white">{activeTour.title}</h3>
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    disabled={tourStep === 0}
                    onClick={() => setTourStep((s) => (s !== null ? Math.max(0, s - 1) : null))}
                    className="rounded-lg border border-slate-700 bg-slate-800 px-2.5 py-1 text-xs font-semibold text-slate-200 hover:bg-slate-700 disabled:opacity-35 cursor-pointer"
                  >
                    ← Zurück
                  </button>
                  {tourStep < DECKBUILDER_TOUR_STEPS.length - 1 ? (
                    <button
                      type="button"
                      onClick={() => setTourStep((s) => (s !== null ? s + 1 : null))}
                      className="rounded-lg bg-amber-500 px-3 py-1 text-xs font-extrabold text-slate-950 hover:bg-amber-400 cursor-pointer"
                    >
                      Weiter →
                    </button>
                  ) : (
                    <>
                      {onStartTutorialDuel && (
                        <button
                          type="button"
                          onClick={() => {
                            finishTour();
                            onStartTutorialDuel();
                          }}
                          className="rounded-lg bg-indigo-600 px-3 py-1 text-xs font-extrabold text-white hover:bg-indigo-500 cursor-pointer"
                        >
                          ⚔️ Tutorial-Duell starten
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={finishTour}
                        className="rounded-lg bg-emerald-600 px-3 py-1 text-xs font-extrabold text-white hover:bg-emerald-500 cursor-pointer"
                      >
                        ✓ Fertig
                      </button>
                    </>
                  )}
                  <button
                    type="button"
                    onClick={finishTour}
                    className="rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1 text-xs font-semibold text-slate-400 hover:text-white cursor-pointer"
                  >
                    Schließen
                  </button>
                </div>
              </div>
              <p className="text-xs text-slate-200 leading-relaxed">{activeTour.body}</p>
            </div>
          )}

          <div className="flex-1 grid grid-cols-1 lg:grid-cols-12 gap-5">
          {/* LEFT: FOCUSED STEP-BY-STEP CARD BROWSER (8 cols) */}
          <div className="lg:col-span-8 flex flex-col gap-4">
            {/* Step 1: Category Tabs (Never show all 136 cards at once!) */}
            <div
              className={`grid grid-cols-3 gap-2 rounded-2xl transition ${
                activeTour?.target === "categories" ? "ring-2 ring-amber-400 p-1.5 bg-amber-500/10" : ""
              }`}
            >
              <button
                onClick={() => switchCategory("characters")}
                className={`rounded-2xl border p-3 text-left transition cursor-pointer ${
                  category === "characters"
                    ? "border-indigo-400 bg-indigo-600/20 shadow-lg shadow-indigo-500/10"
                    : "border-slate-800 bg-slate-900/60 hover:bg-slate-900"
                }`}
              >
                <div className="text-xs font-bold text-indigo-300">Main-Deck</div>
                <div className="text-sm font-black text-white mt-0.5">👤 Charaktere ({CARD_CATALOG.characters.length})</div>
              </button>
              <button
                onClick={() => switchCategory("mainItems")}
                className={`rounded-2xl border p-3 text-left transition cursor-pointer ${
                  category === "mainItems"
                    ? "border-amber-400 bg-amber-600/20 shadow-lg shadow-amber-500/10"
                    : "border-slate-800 bg-slate-900/60 hover:bg-slate-900"
                }`}
              >
                <div className="text-xs font-bold text-amber-300">Main-Deck</div>
                <div className="text-sm font-black text-white mt-0.5">
                  📜 Main-Items ({CARD_CATALOG.items.filter((i) => i.deck === "M").length})
                </div>
              </button>
              <button
                onClick={() => switchCategory("equipItems")}
                className={`rounded-2xl border p-3 text-left transition cursor-pointer ${
                  category === "equipItems"
                    ? "border-sky-400 bg-sky-600/20 shadow-lg shadow-sky-500/10"
                    : "border-slate-800 bg-slate-900/60 hover:bg-slate-900"
                }`}
              >
                <div className="text-xs font-bold text-sky-300">Ausrüstungs-Deck</div>
                <div className="text-sm font-black text-white mt-0.5">
                  ⚡ A-Deck Items ({CARD_CATALOG.items.filter((i) => i.deck === "A").length})
                </div>
              </button>
            </div>

            {/* Step 2: Clean Sub-Filter Pills (Anime pills for characters, Type pills for items) + Search */}
            <div
              className={`rounded-2xl border bg-slate-900/70 p-3.5 space-y-3 transition ${
                activeTour?.target === "filters"
                  ? "border-amber-400 ring-2 ring-amber-400 shadow-lg shadow-amber-500/15"
                  : "border-slate-800"
              }`}
            >
              <div className="flex flex-wrap items-center gap-2">
                <div className="relative flex-1 min-w-[200px]">
                  <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" />
                  <input
                    type="text"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder={
                      category === "characters"
                        ? "Charakter, Move oder Fähigkeit suchen..."
                        : "Item oder Effekt suchen..."
                    }
                    className="w-full rounded-xl border border-slate-700 bg-slate-950 pl-9 pr-3 py-2 text-sm text-white placeholder-slate-500 focus:border-indigo-500 focus:outline-none"
                  />
                </div>

                {category === "characters" && (
                  <select
                    value={selectedAttr}
                    onChange={(e) => setSelectedAttr(e.target.value as Attribute | "ALL")}
                    className="rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs font-semibold text-slate-200"
                  >
                    <option value="ALL">Alle Attribute</option>
                    {ALL_ATTRIBUTES.map((a) => (
                      <option key={a} value={a}>
                        {ATTRIBUTE_STYLE[a].icon} {a}
                      </option>
                    ))}
                  </select>
                )}
              </div>

              {/* Anime Pills (for Characters) */}
              {category === "characters" && (
                <div className="flex flex-wrap gap-1.5">
                  {ALL_ANIMES.map((anime) => {
                    const active = selectedAnime === anime && !search.trim();
                    return (
                      <button
                        key={anime}
                        onClick={() => {
                          setSelectedAnime(anime);
                          setSearch("");
                        }}
                        className={`rounded-full px-3 py-1 text-xs font-semibold border transition cursor-pointer ${
                          active
                            ? "bg-indigo-600 border-indigo-400 text-white"
                            : "bg-slate-950 border-slate-800 text-slate-300 hover:border-slate-600"
                        }`}
                      >
                        {anime} <span className="opacity-70">({animeCounts.get(anime) ?? 0})</span>
                      </button>
                    );
                  })}
                  <button
                    onClick={() => {
                      setSelectedAnime("ALL");
                      setSearch("");
                    }}
                    className={`rounded-full px-3 py-1 text-xs font-semibold border transition cursor-pointer ${
                      selectedAnime === "ALL" && !search.trim()
                        ? "bg-slate-700 border-slate-500 text-white"
                        : "bg-slate-950 border-slate-800 text-slate-400 hover:text-slate-200"
                    }`}
                  >
                    Alle Anime
                  </button>
                </div>
              )}

              {/* Subtype Pills (for Items) */}
              {category === "mainItems" && (
                <div className="flex flex-wrap gap-1.5">
                  {(["ALL", "Normal", "Perma"] as const).map((sub) => (
                    <button
                      key={sub}
                      onClick={() => setSelectedItemSubtype(sub)}
                      className={`rounded-full px-3 py-1 text-xs font-semibold border cursor-pointer ${
                        selectedItemSubtype === sub
                          ? "bg-amber-600 border-amber-400 text-white"
                          : "bg-slate-950 border-slate-800 text-slate-300 hover:border-slate-600"
                      }`}
                    >
                      {sub === "ALL" ? "Alle Main-Items" : `${sub}-Items`}
                    </button>
                  ))}
                </div>
              )}

              {category === "equipItems" && (
                <div className="flex flex-wrap gap-1.5">
                  {(["ALL", "Equip", "Quick"] as const).map((sub) => (
                    <button
                      key={sub}
                      onClick={() => setSelectedItemSubtype(sub)}
                      className={`rounded-full px-3 py-1 text-xs font-semibold border cursor-pointer ${
                        selectedItemSubtype === sub
                          ? "bg-sky-600 border-sky-400 text-white"
                          : "bg-slate-950 border-slate-800 text-slate-300 hover:border-slate-600"
                      }`}
                    >
                      {sub === "ALL" ? "Alle A-Deck Items" : `${sub}-Items`}
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* Step 3: Calm 3x3 Paginated Card Grid (Max 9 Cards at a time!) */}
            <div
              className={`grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-3 rounded-2xl transition ${
                activeTour?.target === "cards" ? "ring-2 ring-amber-400 p-2 bg-amber-500/5" : ""
              }`}
            >
              {pageCards.map((card) => {
                const count = deckCopyCounts.get(card.id) ?? 0;
                const atLimit = count >= card.maxCopies;
                const isChar = card.kind === "character";
                const artUrl = getInstalledCardArtUrl(card.id);

                return (
                  <div
                    key={card.id}
                    className={`flex flex-col justify-between rounded-2xl border p-3 transition bg-gradient-to-b ${
                      isChar
                        ? `${ATTRIBUTE_STYLE[card.attribute].bg} ${ATTRIBUTE_STYLE[card.attribute].border}`
                        : `${ITEM_STYLE[card.itemType].bg} ${ITEM_STYLE[card.itemType].border}`
                    } ${count > 0 ? "ring-1 ring-white/35" : ""}`}
                  >
                    {artUrl ? (
                      /* Option 1: Full-Bleed Designed Card (5:7) without duplicate text */
                      <button
                        type="button"
                        onClick={() => setDetailCard(card)}
                        className="group relative mx-auto block w-full max-w-[215px] aspect-[5/7] overflow-hidden rounded-xl border border-white/25 bg-slate-950 shadow-lg cursor-pointer"
                        title={`${card.name} – Klicken für Großansicht`}
                      >
                        <img
                          src={artUrl}
                          alt={card.name}
                          className="h-full w-full object-cover transition-transform duration-200 group-hover:scale-[1.02]"
                        />
                      </button>
                    ) : (
                      <div>
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <h3 className="truncate text-base font-extrabold text-white">{card.name}</h3>
                            <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[11px] text-slate-300">
                              {isChar ? (
                                <>
                                  <span
                                    className={`rounded px-1.5 py-0.5 font-semibold border ${ATTRIBUTE_STYLE[card.attribute].badge}`}
                                  >
                                    {ATTRIBUTE_STYLE[card.attribute].icon} {card.attribute}
                                  </span>
                                  <span className="truncate">{card.anime}</span>
                                </>
                              ) : (
                                <span
                                  className={`rounded px-1.5 py-0.5 font-semibold border ${ITEM_STYLE[card.itemType].badge}`}
                                >
                                  {ITEM_STYLE[card.itemType].label}
                                </span>
                              )}
                            </div>
                          </div>

                          {isChar && (
                            <span className="shrink-0 rounded-lg bg-slate-950/85 px-2 py-1 text-xs font-black text-emerald-300 border border-emerald-500/40">
                              {card.hp} HP
                            </span>
                          )}
                        </div>

                        {/* Clean readable preview */}
                        <p className="mt-2.5 line-clamp-3 text-xs leading-relaxed text-slate-200/90">
                          {isChar
                            ? `${card.ability.name}: ${card.ability.description || card.ability.raw}`
                            : card.effect}
                        </p>

                        {isChar && card.moves.length > 0 && (
                          <div className="mt-2 flex flex-wrap gap-1">
                            {card.moves.map((m, i) => (
                              <span
                                key={i}
                                className="rounded bg-slate-950/70 px-1.5 py-0.5 text-[10px] text-amber-200 border border-white/10"
                              >
                                {m.name} {m.damageFormula || (m.damage ? `${m.damage}` : "")}
                              </span>
                            ))}
                          </div>
                        )}
                      </div>
                    )}

                    {/* Footer: Details + Add/Remove */}
                    <div className="mt-3 flex items-center justify-between border-t border-white/10 pt-2.5">
                      <button
                        onClick={() => setDetailCard(card)}
                        className="inline-flex items-center gap-1 text-xs font-semibold text-slate-300 hover:text-white cursor-pointer"
                      >
                        <Info className="h-3.5 w-3.5" /> Details
                      </button>

                      <div className="flex items-center gap-2">
                        {card.maxCopies < 3 && (
                          <span className="rounded bg-rose-600/90 px-1.5 py-0.5 text-[10px] font-bold text-white">
                            Max {card.maxCopies}
                          </span>
                        )}
                        <div className="inline-flex items-center gap-1 rounded-xl bg-slate-950/80 p-1 border border-white/10">
                          <button
                            disabled={count === 0}
                            onClick={() => removeCard(card)}
                            className="h-6 w-6 rounded-lg bg-slate-800 text-sm font-bold text-rose-300 hover:bg-rose-900/60 disabled:opacity-30 cursor-pointer"
                          >
                            −
                          </button>
                          <span className="min-w-[34px] text-center text-xs font-extrabold text-white">
                            {count}/{card.maxCopies}
                          </span>
                          <button
                            disabled={atLimit}
                            onClick={() => addCard(card)}
                            className="h-6 w-6 rounded-lg bg-indigo-600 text-sm font-bold text-white hover:bg-indigo-500 disabled:opacity-30 cursor-pointer"
                          >
                            +
                          </button>
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })}

              {pageCards.length === 0 && (
                <div className="col-span-full rounded-2xl border border-slate-800 bg-slate-900/50 py-12 text-center text-sm text-slate-400">
                  Keine Karten für diesen Filter gefunden.
                </div>
              )}
            </div>

            {/* Pagination Footer */}
            {filteredCards.length > 0 && (
              <div className="flex items-center justify-between rounded-xl border border-slate-800 bg-slate-900/60 px-4 py-2.5 text-xs">
                <span className="text-slate-400">
                  Zeige {(safePage - 1) * PAGE_SIZE + 1}–{Math.min(safePage * PAGE_SIZE, filteredCards.length)} von{" "}
                  <strong className="text-white">{filteredCards.length}</strong> Karten
                </span>
                <div className="flex items-center gap-2">
                  <button
                    disabled={safePage <= 1}
                    onClick={() => setPage((p) => Math.max(1, p - 1))}
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-800 px-3 py-1 font-semibold text-white hover:bg-slate-700 disabled:opacity-35 cursor-pointer"
                  >
                    <ChevronLeft className="h-4 w-4" /> Zurück
                  </button>
                  <span className="font-bold text-indigo-300">
                    Seite {safePage} / {totalPages}
                  </span>
                  <button
                    disabled={safePage >= totalPages}
                    onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-800 px-3 py-1 font-semibold text-white hover:bg-slate-700 disabled:opacity-35 cursor-pointer"
                  >
                    Weiter <ChevronRight className="h-4 w-4" />
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* RIGHT: CLEAN DECK DRAWER (4 cols) */}
          <div className="lg:col-span-4 flex flex-col gap-3">
            <div
              className={`rounded-2xl border bg-slate-900/85 p-4 space-y-3 transition ${
                activeTour?.target === "deckControls"
                  ? "border-amber-400 ring-2 ring-amber-400 shadow-lg shadow-amber-500/15"
                  : "border-slate-800"
              }`}
            >
              {/* Deck Switcher + Actions */}
              <div className="flex items-center gap-1.5">
                <select
                  value={activeDeck.id}
                  onChange={(e) => onSelectActiveDeck(e.target.value)}
                  className="flex-1 min-w-0 rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm font-bold text-white"
                >
                  {decks.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.name}
                    </option>
                  ))}
                </select>
                <button
                  onClick={createNewDeck}
                  title="Neues leeres Deck"
                  className="rounded-xl border border-slate-700 bg-slate-800 p-2 text-slate-200 hover:bg-slate-700 cursor-pointer"
                >
                  <Plus className="h-4 w-4" />
                </button>
                <button
                  onClick={createRandomLegalDeck}
                  title="Turnierlegales Zufalls-Deck generieren"
                  className="rounded-xl border border-indigo-500/60 bg-indigo-600/80 p-2 text-white hover:bg-indigo-500 cursor-pointer"
                >
                  <Dices className="h-4 w-4" />
                </button>
                <button
                  onClick={duplicateDeck}
                  title="Duplizieren"
                  className="rounded-xl border border-slate-700 bg-slate-800 p-2 text-slate-200 hover:bg-slate-700 cursor-pointer"
                >
                  <Copy className="h-4 w-4" />
                </button>
                <button
                  onClick={exportDeckJson}
                  title="JSON Export"
                  className="rounded-xl border border-slate-700 bg-slate-800 p-2 text-slate-200 hover:bg-slate-700 cursor-pointer"
                >
                  <Download className="h-4 w-4" />
                </button>
                <label
                  title="JSON Import"
                  className="rounded-xl border border-slate-700 bg-slate-800 p-2 text-slate-200 hover:bg-slate-700 cursor-pointer"
                >
                  <Upload className="h-4 w-4" />
                  <input type="file" accept=".json" onChange={handleImportFile} className="hidden" />
                </label>
                {decks.length > 1 && (
                  <button
                    onClick={handleDeleteCurrent}
                    title="Deck löschen"
                    className="rounded-xl border border-rose-800 bg-rose-950/60 p-2 text-rose-300 hover:bg-rose-900 cursor-pointer"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                )}
              </div>

              <input
                type="text"
                value={activeDeck.name}
                onChange={(e) => updateCurrentDeck((d) => ({ ...d, name: e.target.value }))}
                className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-1.5 text-sm font-medium text-white"
                placeholder="Deckname..."
              />

              {importError && <div className="text-xs text-rose-400">{importError}</div>}

              {/* Visual Progress Bars */}
              <div className="space-y-2 pt-1">
                <div>
                  <div className="flex justify-between text-xs font-semibold mb-1">
                    <span className="text-amber-300">Main-Deck</span>
                    <span
                      className={
                        activeDeck.mainDeck.length >= 40 && activeDeck.mainDeck.length <= 60
                          ? "text-emerald-300"
                          : "text-rose-300"
                      }
                    >
                      {activeDeck.mainDeck.length} / 40–60
                    </span>
                  </div>
                  <div className="h-2 rounded-full bg-slate-950 overflow-hidden">
                    <div
                      className={`h-full transition-all ${
                        activeDeck.mainDeck.length >= 40 ? "bg-emerald-500" : "bg-amber-500"
                      }`}
                      style={{ width: `${mainPct}%` }}
                    />
                  </div>
                </div>

                <div>
                  <div className="flex justify-between text-xs font-semibold mb-1">
                    <span className="text-sky-300">Ausrüstungs-Deck (A-Deck)</span>
                    <span
                      className={
                        activeDeck.equipDeck.length >= 20 && activeDeck.equipDeck.length <= 30
                          ? "text-emerald-300"
                          : "text-rose-300"
                      }
                    >
                      {activeDeck.equipDeck.length} / 20–30
                    </span>
                  </div>
                  <div className="h-2 rounded-full bg-slate-950 overflow-hidden">
                    <div
                      className={`h-full transition-all ${
                        activeDeck.equipDeck.length >= 20 ? "bg-emerald-500" : "bg-sky-500"
                      }`}
                      style={{ width: `${equipPct}%` }}
                    />
                  </div>
                </div>
              </div>

              {/* Validation summary */}
              <div
                className={`rounded-xl px-3 py-2 text-xs border ${
                  validation.valid
                    ? "bg-emerald-950/40 border-emerald-500/40 text-emerald-200"
                    : "bg-rose-950/40 border-rose-500/40 text-rose-200"
                }`}
              >
                {validation.valid ? (
                  <span className="font-bold">✅ Spielbereit & Banlist-konform</span>
                ) : (
                  <div className="space-y-0.5">
                    <div className="font-bold">⚠️ Noch nicht spielbereit:</div>
                    {validation.errors.slice(0, 2).map((e, i) => (
                      <div key={i} className="text-[11px]">
                        • {e}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>

            {/* Single Clean Tabbed Deck Card List */}
            <div
              className={`rounded-2xl border bg-slate-900/80 p-3.5 flex flex-col flex-1 transition ${
                activeTour?.target === "deckList"
                  ? "border-amber-400 ring-2 ring-amber-400 shadow-lg shadow-amber-500/15"
                  : "border-slate-800"
              }`}
            >
              <div className="grid grid-cols-2 gap-1.5 rounded-xl bg-slate-950 p-1 border border-slate-800 mb-3">
                <button
                  onClick={() => setDeckListTab("M")}
                  className={`rounded-lg py-1.5 text-xs font-bold cursor-pointer ${
                    deckListTab === "M" ? "bg-amber-600 text-white" : "text-slate-400 hover:text-white"
                  }`}
                >
                  Main-Deck ({activeDeck.mainDeck.length})
                </button>
                <button
                  onClick={() => setDeckListTab("A")}
                  className={`rounded-lg py-1.5 text-xs font-bold cursor-pointer ${
                    deckListTab === "A" ? "bg-sky-600 text-white" : "text-slate-400 hover:text-white"
                  }`}
                >
                  A-Deck ({activeDeck.equipDeck.length})
                </button>
              </div>

              <div className="space-y-1.5 overflow-y-auto max-h-[52vh] pr-1">
                {groupedActiveTab.map(({ card, count }) => {
                  const thumbUrl = getInstalledCardArtUrl(card.id);
                  return (
                  <div
                    key={card.id}
                    className="flex items-center justify-between gap-2 rounded-xl border border-slate-800 bg-slate-950/80 px-2.5 py-2 hover:border-slate-700"
                  >
                    <button
                      onClick={() => setDetailCard(card)}
                      className="flex min-w-0 flex-1 items-center gap-2 text-left cursor-pointer"
                    >
                      {thumbUrl && (
                        <img
                          src={thumbUrl}
                          alt={card.name}
                          className="h-10 w-[29px] shrink-0 rounded border border-white/20 object-cover"
                        />
                      )}
                      <div className="min-w-0">
                        <div className="truncate text-xs font-bold text-white">
                          {card.kind === "character"
                            ? ATTRIBUTE_STYLE[card.attribute].icon
                            : card.itemType === "Equip"
                              ? "🗡️"
                              : card.itemType === "Quick"
                                ? "⚡"
                                : "📜"}{" "}
                          {card.name}
                        </div>
                        <div className="text-[10px] text-slate-400">
                          {card.kind === "character" ? `${card.anime} • ${card.hp} HP` : ITEM_STYLE[card.itemType].label}
                        </div>
                      </div>
                    </button>

                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        onClick={() => removeCard(card)}
                        className="h-6 w-6 rounded-lg bg-slate-800 text-xs font-bold text-rose-300 hover:bg-rose-950 cursor-pointer"
                      >
                        −
                      </button>
                      <span className="min-w-[24px] text-center text-xs font-extrabold text-indigo-300">
                        {count}x
                      </span>
                      <button
                        disabled={count >= card.maxCopies}
                        onClick={() => addCard(card)}
                        className="h-6 w-6 rounded-lg bg-slate-800 text-xs font-bold text-emerald-300 hover:bg-emerald-950 disabled:opacity-30 cursor-pointer"
                      >
                        +
                      </button>
                    </div>
                  </div>
                  );
                })}

                {groupedActiveTab.length === 0 && (
                  <div className="py-10 text-center text-xs text-slate-500">
                    Noch keine Karten im {deckListTab === "M" ? "Main-Deck" : "A-Deck"}. Füge links Karten mit <strong>+</strong> hinzu!
                  </div>
                )}
              </div>
            </div>
          </div>
          </div>
        </div>
      )}

      {/* Clean Card Detail Modal (only shown when user clicks "Details" or a card in their deck) */}
      {detailCard && (
        <div
          onClick={() => setDetailCard(null)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
        >
          <div onClick={(e) => e.stopPropagation()} className="w-full max-w-md space-y-3">
            <div className="flex justify-end">
              <button
                onClick={() => setDetailCard(null)}
                className="rounded-full bg-slate-900 border border-slate-700 p-1.5 text-slate-300 hover:text-white cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <CardDetailPanel card={detailCard} />
            <div className="flex items-center justify-between rounded-xl border border-slate-800 bg-slate-900 p-3">
              <span className="text-xs text-slate-300">
                Im Deck:{" "}
                <strong className="text-white">
                  {deckCopyCounts.get(detailCard.id) ?? 0} / {detailCard.maxCopies}
                </strong>
              </span>
              <div className="flex gap-2">
                <button
                  disabled={(deckCopyCounts.get(detailCard.id) ?? 0) === 0}
                  onClick={() => removeCard(detailCard)}
                  className="rounded-lg bg-rose-950 border border-rose-700 px-3 py-1.5 text-xs font-bold text-rose-200 disabled:opacity-35 cursor-pointer"
                >
                  − Entfernen
                </button>
                <button
                  disabled={(deckCopyCounts.get(detailCard.id) ?? 0) >= detailCard.maxCopies}
                  onClick={() => addCard(detailCard)}
                  className="rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-bold text-white disabled:opacity-35 cursor-pointer"
                >
                  + Ins Deck
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
