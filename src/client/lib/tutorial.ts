import { CARD_BY_NAME, CARD_CATALOG, getCard, getCharacterCard } from "../../shared/cards";
import {
  applyAction,
  canCharacterAttackDirect,
  createInitialGameState,
  getCharacterMoves,
  isCharacterUntargetable,
  startMatch,
} from "../../shared/engine";
import type {
  CardInstance,
  ClientGameView,
  DeckList,
  GameAction,
  GameState,
  PlayerSeat,
} from "../../shared/types";

export interface TutorialCoachStep {
  step: number;
  totalSteps: number;
  badge: string;
  title: string;
  body: string;
  task: string;
  tip?: string;
  completed?: boolean;
}

function addLegalCopies(target: string[], name: string, count: number) {
  const card = CARD_BY_NAME.get(name.toLowerCase());
  if (!card) return;
  const clamped = Math.min(count, card.maxCopies);
  for (let i = 0; i < clamped; i++) target.push(card.id);
}

function buildTutorialDeck(
  id: string,
  name: string,
  mainSpec: [string, number][],
  equipSpec: [string, number][]
): DeckList {
  const mainDeck: string[] = [];
  const equipDeck: string[] = [];
  for (const [cardName, count] of mainSpec) addLegalCopies(mainDeck, cardName, count);
  for (const [cardName, count] of equipSpec) addLegalCopies(equipDeck, cardName, count);

  const countOf = (arr: string[], cid: string) => arr.filter((x) => x === cid).length;
  const mPool = [...CARD_CATALOG.characters, ...CARD_CATALOG.items.filter((i) => i.deck === "M")];
  const aPool = CARD_CATALOG.items.filter((i) => i.deck === "A");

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

const PLAYER_TUTORIAL_DECK = buildTutorialDeck(
  "tutorial-player",
  "Tutorial: Wasser & Wind",
  [
    ["Noelle", 3],
    ["Wendy", 3],
    ["Kisame", 3],
    ["Juvia", 3],
    ["Gray", 3],
    ["Natsu", 3],
    ["Yuno", 3],
    ["Lucy", 2],
    ["Meer", 3],
    ["Das Herz der Karten", 1],
    ["Zeitsprung", 2],
    ["Kansou", 3],
    ["Sakatoki", 3],
    ["Haifischbecken", 2],
    ["Tor des gefallenen Engels", 1],
    ["Komm in meinen Orden!", 2],
  ],
  [
    ["Samehada", 3],
    ["Redirect", 3],
    ["Umwandlung", 3],
    ["Fanservice", 3],
    ["Jutsu des Tausches", 3],
    ["Eraserhead", 2],
    ["Cross Tail", 3],
  ]
);

const BOT_TUTORIAL_DECK = buildTutorialDeck(
  "tutorial-bot",
  "Sensei Bot: Metall & Gift",
  [
    ["Sekke", 3],
    ["Chelsea", 3],
    ["Gajeel", 3],
    ["Franky", 3],
    ["Reiju", 3],
    ["Rock Lee", 3],
    ["Charmy", 3],
    ["Gauche", 3],
    ["Sakatoki", 3],
    ["Komm in meinen Orden!", 3],
    ["Kansou", 3],
    ["Zeitsprung", 2],
    ["Gildenkrieg", 2],
    ["Die Kraft der Jugend", 3],
  ],
  [
    ["Cross Tail", 3],
    ["Umwandlung", 3],
    ["Redirect", 3],
    ["Fanservice", 3],
    ["Jutsu des Tausches", 3],
    ["Notfallversorgung", 3],
    ["Refill", 2],
  ]
);

/**
 * Reorders a player's combined hand+deck so desired cards appear in the opening hand
 * and right on top of the draw pile for a smooth, predictable tutorial experience.
 */
function arrangeOpeningCards(
  hand: CardInstance[],
  deck: CardInstance[],
  desiredHandIds: string[],
  desiredTopDeckIds: string[]
) {
  const pool = [...hand, ...deck];
  const take = (cardId: string): CardInstance | null => {
    const idx = pool.findIndex((c) => c.cardId === cardId);
    if (idx === -1) return null;
    return pool.splice(idx, 1)[0];
  };

  const nextHand: CardInstance[] = [];
  for (const cid of desiredHandIds) {
    const found = take(cid);
    if (found) nextHand.push(found);
  }
  while (nextHand.length < hand.length && pool.length > 0) {
    nextHand.push(pool.shift()!);
  }

  const topDeck: CardInstance[] = [];
  for (const cid of desiredTopDeckIds) {
    const found = take(cid);
    if (found) topDeck.push(found);
  }

  hand.splice(0, hand.length, ...nextHand);
  deck.splice(0, deck.length, ...topDeck, ...pool);
}

export function createTutorialGameState(playerName: string, playerAvatar: string): GameState {
  const state = createInitialGameState("TUTORIAL", "online", 1);

  state.players[0].name = playerName.trim() || "Duellant";
  state.players[0].avatar = playerAvatar || "";
  state.players[0].connected = true;
  state.players[0].ready = true;
  state.players[0].deckName = PLAYER_TUTORIAL_DECK.name;
  state.players[0].deckList = PLAYER_TUTORIAL_DECK;

  state.players[1].name = "Sensei Bot";
  state.players[1].avatar = "preset:dragon";
  state.players[1].connected = true;
  state.players[1].ready = true;
  state.players[1].deckName = BOT_TUTORIAL_DECK.name;
  state.players[1].deckList = BOT_TUTORIAL_DECK;

  startMatch(state);

  // Stack curated illustrated cards so the player sees crisp artworks & learns every rule smoothly
  arrangeOpeningCards(
    state.players[0].handM,
    state.players[0].mainDeck,
    ["char-noelle", "char-wendy", "item-meer", "item-das-herz-der-karten"],
    ["char-kisame", "char-juvia", "item-kansou", "item-zeitsprung"]
  );
  arrangeOpeningCards(
    state.players[0].handA,
    state.players[0].equipDeck,
    ["item-samehada"],
    ["item-umwandlung", "item-redirect", "item-fanservice"]
  );

  arrangeOpeningCards(
    state.players[1].handM,
    state.players[1].mainDeck,
    ["char-sekke", "char-chelsea", "item-sakatoki", "item-komm-in-meinen-orden"],
    ["char-gajeel", "char-franky", "item-kansou"]
  );
  arrangeOpeningCards(
    state.players[1].handA,
    state.players[1].equipDeck,
    ["item-cross-tail"],
    ["item-umwandlung", "item-redirect"]
  );

  // Ensure the player gets to choose who starts in Setup Step 2
  state.starterChooserSeat = 0;

  // Sensei Bot keeps its opening hand immediately so the player doesn't have to wait
  applyAction(state, 1, { type: "MULLIGAN", keep: true });

  return state;
}

/**
 * Applies a player action in Tutorial mode and keeps the Setup Starter coin-flip deterministic
 * so the player always gets to choose who goes first in Step 2.
 */
export function applyTutorialPlayerAction(
  state: GameState,
  seat: PlayerSeat,
  action: GameAction
): { ok: boolean; error?: string } {
  const res = applyAction(state, seat, action);
  if (res.ok && state.phase === "SETUP_STARTER") {
    state.starterChooserSeat = 0;
  }
  return res;
}

/**
 * Decides the next single legal action for Sensei Bot (Seat 1), or null if it's Seat 0's turn.
 */
export function computeTutorialBotAction(state: GameState): GameAction | null {
  if (state.phase === "GAME_OVER" || state.phase === "WAITING") return null;

  const bot = state.players[1];
  const human = state.players[0];

  // 1. Setup phases
  if (state.phase === "SETUP_MULLIGAN") {
    if (!bot.mulliganDone) return { type: "MULLIGAN", keep: true };
    return null;
  }
  if (state.phase === "SETUP_STARTER") {
    if (state.starterChooserSeat === 1) return { type: "CHOOSE_STARTER", firstSeat: 0 };
    return null;
  }
  if (state.phase === "SETUP_ATTRIBUTES") {
    if (state.attributePickerSeat === 1) {
      return { type: "PICK_ATTRIBUTES", attributes: ["Metall", "Gift"] };
    }
    return null;
  }

  // 2. Pending interactive choice for Bot
  if (state.pendingChoice) {
    if (state.pendingChoice.seat !== 1) return null;
    if (state.pendingChoice.allowTextInput) {
      return {
        type: "RESOLVE_CHOICE",
        choiceId: state.pendingChoice.id,
        optionId: "Noelle",
        textInput: "Noelle",
      };
    }
    const firstOpt = state.pendingChoice.options[0];
    if (firstOpt) {
      return {
        type: "RESOLVE_CHOICE",
        choiceId: state.pendingChoice.id,
        optionId: firstOpt.id,
      };
    }
    return null;
  }

  // 3. Only act when Bot holds priority
  if (state.prioritySeat !== 1) return null;

  // 4. Reaction / chain window on human's turn -> pass cleanly so player keeps control
  if (state.activeSeat !== 1) {
    return { type: "PASS_PRIORITY" };
  }

  // 5. Chain open on Bot's turn -> pass to resolve
  if (state.chain.length > 0) {
    return { type: "PASS_PRIORITY" };
  }

  // 6. Bot's DRAW phase
  if (state.phase === "DRAW") {
    if (!state.drawStepCompleted) return { type: "DRAW_PHASE_CARDS" };
    return { type: "PASS_PRIORITY" };
  }

  // 7. Bot's MAIN phase: summon up to 2 characters using free summon or 60 HP budget
  if (state.phase === "MAIN") {
    const botCharCount = bot.characters.filter(Boolean).length;
    const emptyZone = bot.characters.findIndex((c) => c === null);

    if (botCharCount < 2 && emptyZone !== -1 && !bot.cannotSummonThisTurn) {
      // Try Free Summon first (matching chosen attributes)
      if (!bot.freeSummonUsed) {
        const freeCandidate = bot.handM.find((inst) => {
          const card = getCard(inst.cardId);
          if (card.kind !== "character") return false;
          const attrs = [card.attribute, ...card.secondaryAttributes];
          return attrs.some((a) => bot.chosenAttributes.includes(a));
        });
        if (freeCandidate) {
          return {
            type: "SUMMON_CHARACTER",
            instanceId: freeCandidate.instanceId,
            zoneIndex: emptyZone,
            useFreeSummon: true,
          };
        }
      }

      // Otherwise try 60 HP allowance summon
      const budgetCandidate = bot.handM.find((inst) => {
        const card = getCharacterCard(inst.cardId);
        return card !== null && card.hp <= bot.hpAllowanceRemaining;
      });
      if (budgetCandidate) {
        return {
          type: "SUMMON_CHARACTER",
          instanceId: budgetCandidate.instanceId,
          zoneIndex: emptyZone,
          useFreeSummon: false,
          hpPayments: [],
        };
      }
    }

    return {
      type: "ADVANCE_PHASE",
      targetPhase:
        state.turnNumber > 1 && !bot.cannotAttackThisTurn && !bot.cannotUseMovesThisTurn ? "BATTLE" : "END",
    };
  }

  // 8. Bot's BATTLE phase: use 1 move per unmoved character
  if (state.phase === "BATTLE") {
    if (!bot.cannotUseMovesThisTurn) {
      for (let cz = 0; cz < bot.characters.length; cz++) {
        const ch = bot.characters[cz];
        if (!ch || ch.movedThisTurn) continue;
        if (ch.statuses.includes("Schlaf") || ch.statuses.includes("Vereisung") || ch.statuses.includes("Gesperrt")) {
          continue;
        }
        const moves = getCharacterMoves(ch);
        if (moves.length === 0) continue;

        // Prefer a damaging attack move if possible
        let moveIdx = moves.findIndex((m, i) => m.isAttack && !ch.lockedMoveIndices.includes(i));
        if (moveIdx === -1) {
          moveIdx = moves.findIndex((_, i) => !ch.lockedMoveIndices.includes(i));
        }
        if (moveIdx === -1) continue;

        const chosenMove = moves[moveIdx];
        if (chosenMove.isAttack) {
          // Find a valid targetable enemy character
          const targetZone = human.characters.findIndex(
            (hc) => hc !== null && !isCharacterUntargetable(state, 0, hc)
          );
          if (targetZone !== -1) {
            return {
              type: "USE_MOVE",
              charZone: cz,
              moveIndex: moveIdx,
              targetSeat: 0 as PlayerSeat,
              targetZone,
            };
          }
          if (canCharacterAttackDirect(human, state) && !ch.cannotDirectAttack) {
            return {
              type: "USE_MOVE",
              charZone: cz,
              moveIndex: moveIdx,
              targetSeat: 0 as PlayerSeat,
              targetZone: "DIRECT",
            };
          }
        } else {
          return {
            type: "USE_MOVE",
            charZone: cz,
            moveIndex: moveIdx,
            targetSeat: 1 as PlayerSeat,
            targetZone: cz,
          };
        }
      }
    }
    return { type: "ADVANCE_PHASE", targetPhase: "END" };
  }

  // 9. Bot's END phase
  if (state.phase === "END") {
    if (bot.handM.length > 5 && bot.handM[0]) {
      return { type: "DISCARD_END_PHASE", instanceId: bot.handM[0].instanceId };
    }
    return { type: "PASS_PRIORITY" };
  }

  return { type: "PASS_PRIORITY" };
}

/**
 * Computes the live step-by-step Tutorial Coach guidance purely from the current ClientGameView.
 */
export function getTutorialCoach(view: ClientGameView): TutorialCoachStep {
  const totalSteps = 8;
  const me = view.players[0];
  const opp = view.players[1];
  const myChars = me.characters.filter(Boolean);
  const myItems = me.items.filter(Boolean);
  const hasPriority = view.prioritySeat === 0;

  if (view.phase === "GAME_OVER") {
    return {
      step: 8,
      totalSteps,
      badge: "Abgeschlossen",
      title: view.winner === 0 ? "🏆 Glückwunsch – Tutorial-Duell gewonnen!" : "🎓 Tutorial-Duell abgeschlossen!",
      body: "Du kennst jetzt alle Grundmechaniken: Mulligan, Fokus-Attribute, Ziehstapel, Gratis- & HP-Beschwörung, Item-/Equip-Zonen, Battle Phase und die Reaktionskette.",
      task: "Schau dir als Nächstes den Deckbuilder mit Kurz-Tour an oder starte direkt ein Online- / Solo-Duell!",
      completed: true,
    };
  }

  if (view.phase === "SETUP_MULLIGAN") {
    return {
      step: 1,
      totalSteps,
      badge: "Schritt 1 / 8 • Starthand",
      title: "Starthand prüfen & Mulligan",
      body: "Zu Spielbeginn ziehst du 4 Karten vom Main-Deck (Charaktere & M-Items) und 1 Karte vom A-Deck (Ausrüstungen & Quick-Items). Gefällt dir deine Hand nicht, kannst du einmalig einen Mulligan machen.",
      task: "Klicke unten auf „✓ Hand behalten“ – Noelle, Wendy, Meer & Samehada sind eine starke Startkombi!",
      tip: "Fahre mit der Maus über jede Karte, um im rechten Inspektor alle Moves & Effekte in Ruhe zu lesen.",
    };
  }

  if (view.phase === "SETUP_STARTER") {
    return {
      step: 2,
      totalSteps,
      badge: "Schritt 2 / 8 • Zugreihenfolge",
      title: "Wer beginnt das Duell?",
      body: "Der Startspieler darf als Erstes sein Feld aufbauen, zieht im 1. Zug aber nur 1 A-Deck-Karte (keine M-Karte). Der zweite Spieler zieht ab seinem Zug von beiden Stapeln.",
      task: "Klicke auf „Ich beginne“, damit du direkt deinen ersten Zug spielst.",
    };
  }

  if (view.phase === "SETUP_ATTRIBUTES") {
    return {
      step: 3,
      totalSteps,
      badge: "Schritt 3 / 8 • Fokus-Attribute",
      title: "Wähle deine 2 Attribute",
      body: "In jeder deiner Main-Phasen darfst du 1 Charakter deiner 2 gewählten Attribute völlig kostenlos beschwören (Gratisbeschwörung) – egal wie hoch seine HP sind!",
      task: "Wähle „💧 Wasser“ und „🌪️ Wind“ (passend zu Noelle & Wendy) und klicke auf „✓ Attribute bestätigen“.",
    };
  }

  if (view.pendingChoice && view.pendingChoice.seat === 0) {
    return {
      step: 6,
      totalSteps,
      badge: "Karten-Auswahl",
      title: `Ziel wählen: ${view.pendingChoice.title}`,
      body: "Manche Items & Ausrüstungen (wie Samehada) öffnen ein Auswahlfenster, sobald du sie auf eine Item-Zone legst.",
      task: "Wähle im offenen Fenster einen deiner Charaktere aus, um den Effekt auszuführen.",
    };
  }

  if (view.chain.length > 0 && hasPriority) {
    return {
      step: 7,
      totalSteps,
      badge: "Reaktionskette (LIFO)",
      title: "Auf eine Aktion reagieren oder auflösen",
      body: "Immer wenn eine Karte oder ein Angriff gespielt wird, öffnet sich die Reaktionskette. Hier kannst du Quick-Items anketten (das zuletzt gespielte wirkt zuerst) – oder einfach passen.",
      task: "Klicke rechts im Command Dock auf „Nicht reagieren / Kette auflösen“ (oder spiele ein Quick-Item aus deiner A-Hand).",
    };
  }

  // Player's Draw Phase (Turn 1 or later)
  if (view.phase === "DRAW" && view.activeSeat === 0 && !view.drawStepCompleted) {
    return {
      step: 4,
      totalSteps,
      badge: "Schritt 4 / 8 • Draw Phase",
      title: "Karten vom Stapel ziehen",
      body:
        view.turnNumber === 1
          ? "In Zug 1 ziehst du als Startspieler 1 Karte vom A-Deck (blauer Stapel rechts). Ab Zug 2 ziehst du zusätzlich 1 Karte vom M-Deck (goldener Stapel)."
          : "Zu Beginn deines Zuges ziehst du 1 M-Karte und (falls unter 3 A-Handkarten) 1 A-Karte.",
      task: "Klicke rechts auf den grün leuchtenden Kartenstapel (oder auf den „Karten ziehen“-Button im Command Dock).",
    };
  }

  // Turn 1 Main Phase – Summon first character
  if (view.turnNumber === 1 && view.phase === "MAIN" && view.activeSeat === 0 && myChars.length === 0) {
    return {
      step: 5,
      totalSteps,
      badge: "Schritt 5 / 8 • Beschwören",
      title: "Beschwöre deinen ersten Charakter",
      body: "Pro Main-Phase hast du 2 Wege zum Beschwören: 1× Gratisbeschwörung (für deine 2 Attribute – z. B. Noelle mit 90 HP) UND 60 HP Beschwörungsbudget (z. B. Wendy mit 60 HP).",
      task: "Ziehe Noelle (oder Wendy) aus deiner Main-Hand per Drag & Drop auf Zone 1 – oder klicke erst die Karte, dann die Zone.",
      tip: "Du kannst danach sogar noch einen zweiten Charakter beschwören (Gratisbeschwörung + 60 HP Budget funktionieren zusammen!).",
    };
  }

  // Turn 1 Main Phase – Play an Item or Equip
  if (view.turnNumber === 1 && view.phase === "MAIN" && view.activeSeat === 0 && myItems.length === 0) {
    return {
      step: 6,
      totalSteps,
      badge: "Schritt 6 / 8 • Items & Ausrüstung",
      title: "Spiele ein Item oder rüste einen Charakter aus",
      body: "Items (wie „Meer“ aus der Main-Hand oder das Equip „Samehada“ aus der A-Hand) ziehst du zuerst in eine deiner 3 Item-Zonen. Bei Equips wählst du danach den Charakter aus.",
      task: "Ziehe „Meer“ oder „Samehada“ auf Item 1 – oder beende deinen ersten Zug rechts im Command Dock!",
      tip: "Du kannst zusätzlich noch deinen zweiten Charakter (z. B. Wendy für 60 HP) aufs Feld legen.",
    };
  }

  // Turn 1 Main Phase after Char + Item placed -> End Turn (no Battle Phase on Turn 1!)
  if (view.turnNumber === 1 && view.phase === "MAIN" && view.activeSeat === 0) {
    return {
      step: 6,
      totalSteps,
      badge: "Schritt 6 / 8 • Erster Zug fertig",
      title: "Zug 1 beenden (noch keine Battle Phase)",
      body: "Stark! Dein Feld steht. Da im allerersten Spielzug (Zug 1) noch nicht angegriffen werden darf, geht es nach der Main Phase direkt weiter zu Sensei Bot.",
      task: "Klicke rechts im Command Dock auf „Zug beenden“ – danach ist Sensei Bot dran, und in deinem nächsten Zug geht's in die Battle Phase!",
    };
  }

  // Turn 3 Main Phase -> guide player into Battle Phase!
  if (view.turnNumber === 3 && view.phase === "MAIN" && view.activeSeat === 0) {
    return {
      step: 7,
      totalSteps,
      badge: "Schritt 7 / 8 • Kampfbereit",
      title: "Ab in die Battle Phase!",
      body: "Ab Zug 2 gibt es in jedem Zug die Battle Phase. Beschwöre gern noch einen Charakter (z. B. Kisame) oder wechsle direkt in den Kampf!",
      task: "Klicke rechts im Command Dock auf „⚔️ Zur Battle Phase“.",
    };
  }

  // Player's Battle Phase
  if (view.phase === "BATTLE" && view.activeSeat === 0) {
    const canMoveAny = myChars.some((c) => c && !c.movedThisTurn);
    if (canMoveAny) {
      return {
        step: 7,
        totalSteps,
        badge: "Schritt 7 / 8 • Battle Phase",
        title: "Einen Move oder Angriff ausführen",
        body:
          opp.characters.filter(Boolean).length === 0
            ? "Jeder Charakter darf pro Battle Phase 1 Move nutzen. Da Sensei Bot keinen Charakter auf dem Feld hat, trifft ein Angriff direkt seine 6 Lebenspunkte (LP)!"
            : "Jeder Charakter darf pro Battle Phase 1 Move nutzen. Sinken die HP eines gegnerischen Charakters auf 0, wird er zerstört und der Gegner verliert 1 LP!",
        task: "Klicke auf einen grün markierten Charakter auf deinem Feld → wähle rechts seinen Move → bestätige das Ziel.",
      };
    }
    return {
      step: 7,
      totalSteps,
      badge: "Schritt 7 / 8 • Zug beenden",
      title: "Alle Moves ausgeführt!",
      body: "Deine Charaktere haben in dieser Runde bereits gehandelt. In der End Phase gilt das Handlimit von max. 5 M-Karten.",
      task: "Klicke rechts auf „Zug beenden“!",
    };
  }

  // Player's End Phase
  if (view.phase === "END" && view.activeSeat === 0) {
    const needDiscard = me.handMCount > 5;
    return {
      step: view.turnNumber === 1 ? 6 : 7,
      totalSteps,
      badge: "End Phase",
      title: needDiscard ? "Handlimit beachten (max. 5 M-Karten)" : "Zug abschließen",
      body: needDiscard
        ? "Am Ende deines Zuges darfst du höchstens 5 Karten auf der Main-Hand behalten."
        : "Dein Zug ist komplett fertig!",
      task: needDiscard
        ? "Klicke eine Karte aus deiner Main-Hand an, um sie auf den Friedhof abzuwerfen."
        : "Klicke rechts auf „Zug beenden“, um an Sensei Bot zu übergeben.",
    };
  }

  // Bot's turn (Turn 2, 4, ...)
  if (view.activeSeat === 1) {
    return {
      step: view.turnNumber <= 2 ? 6 : 8,
      totalSteps,
      badge: view.turnNumber <= 2 ? "Schritt 6 / 8 • Gegnerzug" : "Schritt 8 / 8 • Gegnerzug",
      title: "🤖 Sensei Bot ist am Zug",
      body: "Beobachte kurz, wie Sensei Bot zieht, beschwört und angreift. Wenn du ein Quick-Item auf der A-Hand hast, kannst du sogar in seinem Zug reagieren!",
      task: hasPriority
        ? "Du hast kurz Priorität – reagiere mit einem Quick-Item oder klicke rechts auf „Nicht reagieren“."
        : "Einen Moment – Sensei Bot führt seine Züge aus...",
    };
  }

  // Turn 5+ free practice against Sensei Bot
  return {
    step: 8,
    totalSteps,
    badge: "Schritt 8 / 8 • Freies Training",
    title: "🎉 Du hast alle Grundregeln drauf!",
    body: "Von hier an kannst du das Trainings-Duell gegen Sensei Bot frei weiterspielen (z. B. Fähigkeiten aktivieren, Kisame + Meer + Samehada testen) oder direkt zur Deckbuilder-Tour wechseln.",
    task: "Spiele weiter bis 0 LP oder klicke oben auf „Deckbuilder-Tour“ / „Beenden“.",
    completed: true,
  };
}
