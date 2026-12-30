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
  Attribute,
  CardInstance,
  ClientGameView,
  DeckList,
  GameAction,
  GameState,
  PlayerSeat,
} from "../../shared/types";

export interface TutorialHighlight {
  button?:
    | "mulligan_keep"
    | "starter_self"
    | "attr_confirm"
    | "draw_pile"
    | "phase_battle"
    | "phase_end"
    | "pass_priority"
    | "ability_btn"
    | "move_btn"
    | "direct_attack"
    | "choice_option";
  handCardId?: string;
  myCharZone?: number;
  myItemZone?: number;
  oppCharZone?: number;
  attrs?: Attribute[];
  preferredChoiceMatch?: string;
  preferredMoveIndex?: number;
  pointerLabel?: string;
}

export interface TutorialUiContext {
  pendingKind?: "SUMMON" | "PLAY_ITEM" | "USE_MOVE" | "SWAP_CHAR" | null;
  pendingCardId?: string | null;
  selectedBoardChar?: { seat: PlayerSeat; zone: number } | null;
  pickedAttrs?: Attribute[];
}

export interface TutorialCoachStep {
  step: number;
  totalSteps: number;
  roundLabel: string;
  badge: string;
  title: string;
  body: string;
  task: string;
  tip?: string;
  completed?: boolean;
  highlight?: TutorialHighlight;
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
 * Reorders a player's combined hand+deck so the opening hand and the next draws
 * across Rounds 1-3 are 100% deterministic for both the player and Sensei Bot.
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

  // Scripted Player (Seat 0) hand + exact draws for Rounds 1–3:
  // Opening M: Noelle (90, Wasser), Wendy (60, Wind), Meer (Perma), Das Herz der Karten (Normal)
  // Opening A: Redirect (Equip – works on Noelle!)
  // Turn 1 A-draw: Umwandlung (Quick)
  // Turn 3 M+A draw: Kisame (90, Wasser) + Samehada (Equip – Kisame + Meer + Samehada combo!)
  // Turn 5 M+A draw: Juvia (80, Wasser) + Fanservice (Quick)
  // Turn 7 M+A draw: Kansou + Jutsu des Tausches
  arrangeOpeningCards(
    state.players[0].handM,
    state.players[0].mainDeck,
    ["char-noelle", "char-wendy", "item-meer", "item-das-herz-der-karten"],
    ["char-kisame", "char-juvia", "item-kansou", "item-zeitsprung", "char-noelle"]
  );
  arrangeOpeningCards(
    state.players[0].handA,
    state.players[0].equipDeck,
    ["item-redirect"],
    ["item-umwandlung", "item-samehada", "item-fanservice", "item-jutsu-des-tausches"]
  );

  // Scripted Sensei Bot (Seat 1) hand + exact draws for Rounds 1–3:
  // Opening M: Sekke (80, Metall), Chelsea (60, Gift), Sakatoki, Komm in meinen Orden!
  // Opening A: Cross Tail (Quick)
  // Turn 2 M+A draw: Gajeel (90, Metall) + Redirect (Equip)
  // Turn 4 M+A draw: Franky (80, Metall) + Umwandlung (Quick)
  // Turn 6 M+A draw: Chelsea (60, Gift) + Fanservice (Quick)
  arrangeOpeningCards(
    state.players[1].handM,
    state.players[1].mainDeck,
    ["char-sekke", "char-chelsea", "item-sakatoki", "item-komm-in-meinen-orden"],
    ["char-gajeel", "char-franky", "char-chelsea", "item-kansou"]
  );
  arrangeOpeningCards(
    state.players[1].handA,
    state.players[1].equipDeck,
    ["item-cross-tail"],
    ["item-redirect", "item-umwandlung", "item-fanservice"]
  );

  state.starterChooserSeat = 0;

  // Sensei Bot keeps its opening hand immediately
  applyAction(state, 1, { type: "MULLIGAN", keep: true });

  return state;
}

/**
 * Applies a player action in Tutorial mode and keeps the Setup Starter coin-flip deterministic
 * so the player always chooses who goes first in Step 2.
 */
export function applyTutorialPlayerAction(
  state: GameState,
  seat: PlayerSeat,
  action: GameAction
): { ok: boolean; error?: string } {
  if (seat === 0) {
    if (action.type === "MULLIGAN" && !action.keep) {
      return { ok: false, error: "Im Tutorial behalten wir die vorbereitete Starthand!" };
    }
    if (action.type === "CHOOSE_STARTER" && action.firstSeat !== 0) {
      return { ok: false, error: "Im Tutorial beginnst du zuerst!" };
    }
    if (
      action.type === "PICK_ATTRIBUTES" &&
      !(action.attributes.includes("Wasser") && action.attributes.includes("Wind"))
    ) {
      return { ok: false, error: "Wähle im Tutorial bitte Wasser & Wind!" };
    }
  }
  const res = applyAction(state, seat, action);
  if (res.ok && state.phase === "SETUP_STARTER") {
    state.starterChooserSeat = 0;
  }
  return res;
}

/**
 * Scripted & smart Sensei Bot AI (Seat 1) for Rounds 1–3 (and free practice afterwards).
 * Guarantees realistic showcase of summons, shields, status effects, and attacks without stalling.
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

  // 4. Reaction / chain window on human's turn -> pass cleanly so player keeps flow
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

  // 7. Bot's MAIN phase (scripted priority for Rounds 1–3!)
  if (state.phase === "MAIN") {
    const botCharCount = bot.characters.filter(Boolean).length;
    const emptyZone = bot.characters.findIndex((c) => c === null);

    if (emptyZone !== -1 && !bot.cannotSummonThisTurn) {
      // Turn 2 (Round 1 Bot): Summon Sekke (free, Metall) AND Chelsea (60 HP allowance)
      if (state.turnNumber === 2) {
        if (!bot.freeSummonUsed) {
          const sekke = bot.handM.find((c) => c.cardId === "char-sekke");
          if (sekke) {
            return {
              type: "SUMMON_CHARACTER",
              instanceId: sekke.instanceId,
              zoneIndex: emptyZone,
              useFreeSummon: true,
            };
          }
        }
        const chelsea = bot.handM.find((c) => c.cardId === "char-chelsea");
        if (chelsea && bot.hpAllowanceRemaining >= 60) {
          return {
            type: "SUMMON_CHARACTER",
            instanceId: chelsea.instanceId,
            zoneIndex: emptyZone,
            useFreeSummon: false,
            hpPayments: [],
          };
        }
      }

      // Turn 4 (Round 2 Bot): Summon Gajeel (free, Metall)
      if (state.turnNumber === 4 && !bot.freeSummonUsed) {
        const gajeel = bot.handM.find((c) => c.cardId === "char-gajeel");
        if (gajeel) {
          return {
            type: "SUMMON_CHARACTER",
            instanceId: gajeel.instanceId,
            zoneIndex: emptyZone,
            useFreeSummon: true,
          };
        }
      }

      // General summon logic for Turn 6+ (max 2 chars on board to stay fun & beatable)
      if (botCharCount < 2) {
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
    }

    return {
      type: "ADVANCE_PHASE",
      targetPhase:
        state.turnNumber > 1 && !bot.cannotAttackThisTurn && !bot.cannotUseMovesThisTurn ? "BATTLE" : "END",
    };
  }

  // 8. Bot's BATTLE phase: showcase status effects (Chelsea poison) & shields (Sekke Cannon Ball) in Turn 2!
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

        // Turn 2 scripted Sekke: use Move 2 ("Sekke Magnum Cannon Ball" -> gains 🛡️1 Shield so player learns shields!)
        if (state.turnNumber === 2 && ch.cardId === "char-sekke") {
          const shieldIdx = moves.findIndex((m) => m.name.toLowerCase().includes("cannon"));
          if (shieldIdx !== -1 && !ch.lockedMoveIndices.includes(shieldIdx)) {
            return {
              type: "USE_MOVE",
              charZone: cz,
              moveIndex: shieldIdx,
              targetSeat: 1 as PlayerSeat,
              targetZone: cz,
            };
          }
        }

        // Turn 2 scripted Chelsea: attack Noelle (forced by Redirect!) or Wendy so player sees Redirect + Poison!
        if (state.turnNumber === 2 && ch.cardId === "char-chelsea") {
          const redirectZone = human.characters.findIndex(
            (hc) =>
              hc !== null &&
              hc.equips.some((e) => getCard(e.cardId).name === "Redirect") &&
              !isCharacterUntargetable(state, 0, hc)
          );
          const fallbackZone = human.characters.findIndex(
            (hc) => hc !== null && !isCharacterUntargetable(state, 0, hc)
          );
          const tZone = redirectZone !== -1 ? redirectZone : fallbackZone;
          if (tZone !== -1) {
            return {
              type: "USE_MOVE",
              charZone: cz,
              moveIndex: 0,
              targetSeat: 0 as PlayerSeat,
              targetZone: tZone,
            };
          }
        }

        // Default Bot Battle AI
        let moveIdx = moves.findIndex((m, i) => m.isAttack && !ch.lockedMoveIndices.includes(i));
        if (moveIdx === -1) {
          moveIdx = moves.findIndex((_, i) => !ch.lockedMoveIndices.includes(i));
        }
        if (moveIdx === -1) continue;

        const chosenMove = moves[moveIdx];
        if (chosenMove.isAttack) {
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
 * Computes deep, step-by-step Tutorial Coach guidance AND exact UI Spotlight Highlights
 * across Setup + Rounds 1–3 (12 guided milestones).
 */
export function getTutorialCoach(
  view: ClientGameView,
  ui: TutorialUiContext = {}
): TutorialCoachStep {
  const totalSteps = 12;
  const me = view.players[0];
  const opp = view.players[1];
  const myChars = me.characters;
  const myItems = me.items;
  const hasPriority = view.prioritySeat === 0;
  const firstEmptyCharZone = myChars.findIndex((c) => c === null);
  const firstEmptyItemZone = myItems.findIndex((it) => it === null);
  const roundNum = Math.max(1, Math.ceil(view.turnNumber / 2));

  // Game Over
  if (view.phase === "GAME_OVER") {
    return {
      step: 12,
      totalSteps,
      roundLabel: "Abschluss",
      badge: "Tutorial geschafft",
      title: view.winner === 0 ? "🏆 Sieg! Du beherrschst Anime TCG Arena!" : "🎓 Tutorial-Duell abgeschlossen!",
      body: "Du hast alle Kernmechaniken selbst durchgespielt: Mulligan, Fokus-Attribute, Gratis- & 60-HP-Beschwörung, Perma- & Equip-Items, aktive Fähigkeiten, Schilde, Status-Effekte, K.O. → LP-Verlust und die LIFO-Reaktionskette.",
      task: "Wechsle jetzt in die Deckbuilder-Tour oder starte direkt ein echtes Online- / Solo-Duell!",
      completed: true,
    };
  }

  // STEP 1: Mulligan
  if (view.phase === "SETUP_MULLIGAN") {
    return {
      step: 1,
      totalSteps,
      roundLabel: "Vorbereitung",
      badge: "Schritt 1 / 12 • Starthand",
      title: "Starthand prüfen & Mulligan",
      body: "Du startest mit 4 Main-Deck-Karten (Charaktere & M-Items) und 1 A-Deck-Karte (Ausrüstung / Quick-Item). Einmalig dürftest du alle Karten zurückmischen (Mulligan) – aber deine geskriptete Hand ist perfekt!",
      task: "Klicke unten auf den golden markierten Button „✓ Hand behalten“.",
      tip: "Deine Hand: Noelle (90 HP, Wasser), Wendy (60 HP, Wind), Meer (Perma), Das Herz der Karten & Redirect (Equip).",
      highlight: { button: "mulligan_keep", pointerLabel: "👆 Hand behalten" },
    };
  }

  // STEP 2: Starter choice
  if (view.phase === "SETUP_STARTER") {
    return {
      step: 2,
      totalSteps,
      roundLabel: "Vorbereitung",
      badge: "Schritt 2 / 12 • Startspieler",
      title: "Wer beginnt das Duell?",
      body: "Der Startspieler darf als Erstes sein Spielfeld aufbauen – dafür zieht er im 1. Zug nur 1 A-Karte (keine M-Karte) und hat im 1. Zug noch keine Battle-Phase.",
      task: "Klicke auf „Ich beginne“, um Runde 1 zu eröffnen.",
      highlight: { button: "starter_self", pointerLabel: "👆 Ich beginne" },
    };
  }

  // STEP 3: Pick 2 focus attributes
  if (view.phase === "SETUP_ATTRIBUTES") {
    const picked = ui.pickedAttrs ?? [];
    const readyToConfirm = picked.length === 2;
    return {
      step: 3,
      totalSteps,
      roundLabel: "Vorbereitung",
      badge: "Schritt 3 / 12 • Fokus-Attribute",
      title: "Wähle deine 2 Gratis-Attribute",
      body: "In JEDER deiner Main-Phasen darfst du 1 Charakter dieser 2 Attribute völlig kostenlos (ohne HP-Kosten!) beschwören. Für unser Tutorial-Deck sind 💧 Wasser (Noelle, Kisame, Juvia) & 🌪️ Wind (Wendy) ideal!",
      task: readyToConfirm
        ? "Perfekt! Klicke jetzt auf „✓ Attribute bestätigen“."
        : "Klicke auf die markierten Attribute „💧 Wasser“ und „🌪️ Wind“.",
      highlight: readyToConfirm
        ? { button: "attr_confirm", attrs: ["Wasser", "Wind"], pointerLabel: "👆 Bestätigen" }
        : { attrs: ["Wasser", "Wind"], pointerLabel: "👆 Wählen" },
    };
  }

  // Interactive Choice Modal (e.g. Redirect Equip target, Das Herz der Karten, etc.)
  if (view.pendingChoice && view.pendingChoice.seat === 0) {
    if (view.pendingChoice.allowTextInput) {
      return {
        step: 11,
        totalSteps,
        roundLabel: `Runde ${roundNum} • Zug ${view.turnNumber}`,
        badge: "Wunsch-Karte nennen",
        title: `Karte nennen: ${view.pendingChoice.title}`,
        body: "Bei „Das Herz der Karten“ tippst du den exakten Namen einer Karte aus deinem Deck ein und ziehst sie direkt auf die Hand!",
        task: "Tippe z. B. „Zeitsprung“ oder „Natsu“ ein (oder wähle aus der Vorschlagsliste) und klicke auf „✓ Karte nennen & ziehen“.",
      };
    }
    const isEquipNoelle = view.pendingChoice.options.some((o) => o.label.includes("Noelle"));
    return {
      step: view.turnNumber === 1 ? 7 : 11,
      totalSteps,
      roundLabel: `Runde ${roundNum} • Zug ${view.turnNumber}`,
      badge: "Auswahlfenster",
      title: `Ziel wählen: ${view.pendingChoice.title}`,
      body: isEquipNoelle
        ? "Equip-Items werden immer zuerst auf eine Item-Zone gelegt – und danach wählst du hier den Charakter aus, der ausgerüstet wird. Stirbt der Charakter später, wird das Equip mitzerstört!"
        : "Wähle eine Option im offenen Fenster, um den Karteneffekt auszuführen.",
      task: isEquipNoelle
        ? "Klicke auf die golden markierte Option „Noelle“, um ihr Redirect anzulegen!"
        : "Wähle die gewünschte Option im Fenster aus.",
      highlight: {
        button: "choice_option",
        preferredChoiceMatch: isEquipNoelle ? "Noelle" : undefined,
        pointerLabel: "👆 Auswählen",
      },
    };
  }

  // Chain / Reaction Window when Player has priority
  if (hasPriority && (view.chain.length > 0 || view.activeSeat !== 0)) {
    const isBotAttack = view.activeSeat === 1 && view.chain.length > 0;
    return {
      step: view.turnNumber <= 2 ? 8 : 10,
      totalSteps,
      roundLabel: `Runde ${roundNum} • Zug ${view.turnNumber}`,
      badge: "Reaktionskette (LIFO)",
      title: isBotAttack ? "⚡ Sensei Bot greift an – Reaktionsfenster!" : "⚡ Reaktionskette auflösen",
      body: isBotAttack
        ? "Immer wenn eine Karte oder ein Angriff gespielt wird, öffnet sich die LIFO-Reaktionskette (zuletzt gespielt wirkt zuerst). Du könntest hier ein Quick-Item (z. B. Umwandlung) anketten – oder einfach passieren lassen."
        : "Eine Aktion liegt auf der Reaktionskette. Wenn du nichts weiter anketten möchtest, löse die Kette einfach auf.",
      task: "Klicke rechts auf den golden markierten Button „✓ Nicht reagieren / Weiter“.",
      tip: "In echten Duellen kannst du hier jederzeit mit Quick-Items aus der A-Hand kontern!",
      highlight: { button: "pass_priority", pointerLabel: "👆 Weiter / Auflösen" },
    };
  }

  // DRAW PHASE (Player's turn 1, 3, 5)
  if (view.phase === "DRAW" && view.activeSeat === 0 && !view.drawStepCompleted) {
    if (view.turnNumber === 1) {
      return {
        step: 4,
        totalSteps,
        roundLabel: "Runde 1 • Zug 1",
        badge: "Schritt 4 / 12 • Draw Phase",
        title: "Erster Zug: 1 A-Deck-Karte ziehen",
        body: "Als Startspieler ziehst du im 1. Zug 1 Karte vom blauen A-Deck (Quick-/Equip-Karten). Du ziehst gleich das Quick-Item „Umwandlung“!",
        task: "Klicke auf deinen leuchtenden A-Deck Stapel rechts (oder den „Ziehen“-Button im Command Dock).",
        highlight: { button: "draw_pile", pointerLabel: "👆 Ziehen!" },
      };
    }
    if (view.turnNumber === 3) {
      return {
        step: 9,
        totalSteps,
        roundLabel: "Runde 2 • Zug 3",
        badge: "Schritt 9 / 12 • Runde 2 Draw",
        title: "Runde 2: M-Deck + A-Deck ziehen",
        body: "Ab deinem 2. Zug ziehst du jede Runde 1 M-Karte + 1 A-Karte (bis max. 3 A-Handkarten). Du ziehst jetzt „Kisame“ (90 HP, Wasser) und sein Signatur-Schwert „Samehada“!",
        task: "Klicke auf deinen leuchtenden Kartenstapel (oder „Karten ziehen“ rechts).",
        highlight: { button: "draw_pile", pointerLabel: "👆 Ziehen!" },
      };
    }
    if (view.turnNumber === 5) {
      return {
        step: 11,
        totalSteps,
        roundLabel: "Runde 3 • Zug 5",
        badge: "Schritt 11 / 12 • Runde 3 Draw",
        title: "Runde 3: Verstärkung ziehen!",
        body: "Du ziehst jetzt „Juvia“ (80 HP, Wasser – profitiert direkt von deinem liegenden „Meer“!) und „Fanservice“.",
        task: "Klicke auf deinen leuchtenden Kartenstapel, um Runde 3 zu starten.",
        highlight: { button: "draw_pile", pointerLabel: "👆 Ziehen!" },
      };
    }
  }

  // ==================== ROUND 1 / TURN 1 (SETUP BOARD) ====================
  if (view.turnNumber === 1 && view.phase === "MAIN" && view.activeSeat === 0) {
    const hasNoelleInHand = (me.handM ?? []).some((c) => c.cardId === "char-noelle");
    const hasWendyInHand = (me.handM ?? []).some((c) => c.cardId === "char-wendy");
    const hasMeerInHand = (me.handM ?? []).some((c) => c.cardId === "item-meer");
    const hasRedirectInHand = (me.handA ?? []).some((c) => c.cardId === "item-redirect");

    // Step 5: Summon Noelle via Free Summon
    if (hasNoelleInHand && !me.freeSummonUsed && firstEmptyCharZone !== -1) {
      const selectedNoelle = ui.pendingKind === "SUMMON" && ui.pendingCardId === "char-noelle";
      return {
        step: 5,
        totalSteps,
        roundLabel: "Runde 1 • Zug 1",
        badge: "Schritt 5 / 12 • Gratisbeschwörung",
        title: "Noelle kostenlos beschwören (90 HP!)",
        body: "Noelle hat 90 HP – eigentlich mehr als dein 60-HP-Budget. Aber weil du 💧 Wasser gewählt hast, kannst du sie mit deiner 1× Gratisbeschwörung pro Zug völlig kostenlos aufs Feld legen!",
        task: selectedNoelle
          ? `Super! Klicke jetzt auf die markierte Charakter-Zone ${firstEmptyCharZone + 1}!`
          : `Ziehe „Noelle“ aus deiner Main-Hand per Drag & Drop auf Zone ${firstEmptyCharZone + 1} (oder klicke erst Noelle, dann Zone ${firstEmptyCharZone + 1}).`,
        highlight: selectedNoelle
          ? { myCharZone: firstEmptyCharZone, pointerLabel: "👆 Hier ablegen!" }
          : { handCardId: "char-noelle", myCharZone: firstEmptyCharZone, pointerLabel: "👆 Gratis beschwören!" },
      };
    }

    // Step 6: Summon Wendy via 60 HP Allowance
    if (hasWendyInHand && me.hpAllowanceRemaining >= 60 && firstEmptyCharZone !== -1) {
      const selectedWendy = ui.pendingKind === "SUMMON" && ui.pendingCardId === "char-wendy";
      return {
        step: 6,
        totalSteps,
        roundLabel: "Runde 1 • Zug 1",
        badge: "Schritt 6 / 12 • 60-HP-Budget",
        title: "Zweiter Charakter mit dem 60-HP-Budget!",
        body: "Zusätzlich zur Gratisbeschwörung bekommst du JEDEN Zug 60 HP Beschwörungsbudget. Wendy hat genau 60 HP – damit legst du im selben Zug noch einen zweiten Charakter (mit Heilmagie!) aufs Feld!",
        task: selectedWendy
          ? `Klicke jetzt auf Zone ${firstEmptyCharZone + 1}, um Wendy zu beschwören!`
          : `Ziehe „Wendy“ (60 HP) aus deiner Main-Hand auf Zone ${firstEmptyCharZone + 1}.`,
        tip: "Für Charaktere über 60 HP (wenn Gratis verbraucht ist) kannst du fehlende HP von eigenen Feld-Charakteren bezahlen.",
        highlight: selectedWendy
          ? { myCharZone: firstEmptyCharZone, pointerLabel: "👆 Hier ablegen!" }
          : { handCardId: "char-wendy", myCharZone: firstEmptyCharZone, pointerLabel: "👆 60 HP Budget!" },
      };
    }

    // Step 7a: Play Perma-Item Meer
    if (hasMeerInHand && firstEmptyItemZone !== -1) {
      const selectedMeer = ui.pendingKind === "PLAY_ITEM" && ui.pendingCardId === "item-meer";
      return {
        step: 7,
        totalSteps,
        roundLabel: "Runde 1 • Zug 1",
        badge: "Schritt 7 / 12 • Perma-Item",
        title: "Perma-Item „Meer“ ausspielen",
        body: "Perma-Items bleiben dauerhaft in einer deiner 3 Item-Zonen liegen. „Meer“ macht Noelle während Valkyrie Dress unaufhaltbar – und Juvia später komplett unangreifbar!",
        task: selectedMeer
          ? `Klicke jetzt auf Item-Zone ${firstEmptyItemZone + 1}!`
          : `Ziehe „Meer“ aus deiner Main-Hand auf Item ${firstEmptyItemZone + 1}.`,
        highlight: selectedMeer
          ? { myItemZone: firstEmptyItemZone, pointerLabel: "👆 Auf Item-Zone!" }
          : { handCardId: "item-meer", myItemZone: firstEmptyItemZone, pointerLabel: "👆 Spielen!" },
      };
    }

    // Step 7b: Play Equip-Item Redirect from A-Hand (equips onto Noelle to protect Wendy!)
    if (hasRedirectInHand && firstEmptyItemZone !== -1 && myChars.some(Boolean)) {
      const selectedRedirect = ui.pendingKind === "PLAY_ITEM" && ui.pendingCardId === "item-redirect";
      return {
        step: 7,
        totalSteps,
        roundLabel: "Runde 1 • Zug 1",
        badge: "Schritt 7 / 12 • Equip-Item",
        title: "Ausrüstung „Redirect“ anlegen",
        body: "Ausrüstungen aus deiner blauen A-Hand legst du IMMER zuerst auf eine freie Item-Zone – danach wählst du den Charakter aus. „Redirect“ auf Noelle zwingt gegnerische Angriffe auf deine tankige 90-HP-Noelle!",
        task: selectedRedirect
          ? `Klicke jetzt auf Item-Zone ${firstEmptyItemZone + 1} (danach wählst du Noelle)!`
          : `Ziehe „Redirect“ aus deiner A-Hand auf Item ${firstEmptyItemZone + 1}.`,
        highlight: selectedRedirect
          ? { myItemZone: firstEmptyItemZone, pointerLabel: "👆 Zuerst hier!" }
          : { handCardId: "item-redirect", myItemZone: firstEmptyItemZone, pointerLabel: "👆 Ausrüsten!" },
      };
    }

    // End Turn 1
    return {
      step: 8,
      totalSteps,
      roundLabel: "Runde 1 • Zug 1",
      badge: "Schritt 8 / 12 • Zug 1 beenden",
      title: "Perfekter Start! Jetzt Zug 1 beenden",
      body: "Dein Feld steht (Noelle + Wendy + Meer + Redirect). Weil der Startspieler im 1. Zug noch nicht angreift, beenden wir jetzt Zug 1 – danach ist Sensei Bot dran!",
      task: "Klicke rechts auf den markierten Button „Zug beenden →“.",
      highlight: { button: "phase_end", pointerLabel: "👆 Zug beenden" },
    };
  }

  // ==================== ROUND 1 / TURN 2 (SENSEI BOT) ====================
  if (view.turnNumber === 2 && view.activeSeat === 1) {
    return {
      step: 8,
      totalSteps,
      roundLabel: "Runde 1 • Zug 2",
      badge: "Schritt 8 / 12 • Gegnerzug",
      title: "🤖 Sensei Bot ist am Zug!",
      body: "Schau genau hin: Sensei Bot beschwört Sekke (erhält 🛡️1 Schild!) und Chelsea (muss wegen Redirect deine Noelle angreifen und vergiftet sie!). Gleich in Runde 2 schlägst du zurück!",
      task: "Einen Moment – Sensei Bot führt seinen Zug aus...",
    };
  }

  // ==================== ROUND 2 / TURN 3 (ABILITY + KISAME + BATTLE!) ====================
  if (view.turnNumber === 3 && view.phase === "MAIN" && view.activeSeat === 0) {
    const noelleZone = myChars.findIndex((c) => c !== null && c.cardId === "char-noelle");
    const noelleObj = noelleZone !== -1 ? myChars[noelleZone] : null;
    const hasKisameInHand = (me.handM ?? []).some((c) => c.cardId === "char-kisame");

    // Step 9a: Activate Noelle's Active Ability (Valkyrie Dress)!
    if (noelleObj && !noelleObj.abilityUsed && !noelleObj.abilityDisabled) {
      const noelleSelected =
        ui.selectedBoardChar?.seat === 0 && ui.selectedBoardChar?.zone === noelleZone;
      return {
        step: 9,
        totalSteps,
        roundLabel: "Runde 2 • Zug 3",
        badge: "Schritt 9 / 12 • Aktive Fähigkeit",
        title: "Aktiviere Noelles Fähigkeit: Valkyrie Dress!",
        body: "Viele Charaktere haben eine aktive Fähigkeit (1× pro Spiel). Valkyrie Dress gibt Noelle +10 Schaden für 2 Runden – und dank deinem „Meer“ wird sie dadurch sogar UNAUFHALTBAR!",
        task: noelleSelected
          ? "Klicke jetzt rechts in der Sidebar auf den golden markierten Button „✨ Fähigkeit: Valkyrie Dress“!"
          : `Klicke auf deine „Noelle“ auf Zone ${noelleZone + 1}, um ihre Aktionen rechts zu öffnen.`,
        highlight: noelleSelected
          ? { button: "ability_btn", pointerLabel: "👆 Aktivieren!" }
          : { myCharZone: noelleZone, pointerLabel: "👆 Noelle klicken!" },
      };
    }

    // Step 9b: Free-Summon Kisame!
    if (hasKisameInHand && !me.freeSummonUsed && firstEmptyCharZone !== -1) {
      const selectedKisame = ui.pendingKind === "SUMMON" && ui.pendingCardId === "char-kisame";
      return {
        step: 9,
        totalSteps,
        roundLabel: "Runde 2 • Zug 3",
        badge: "Schritt 9 / 12 • Verstärkung",
        title: "Kisame (90 HP) gratis beschwören!",
        body: "Jeden Zug erneuert sich deine Gratisbeschwörung! Da Kisame das Attribut 💧 Wasser hat, kommt er mit 90 HP gratis aufs Feld.",
        task: selectedKisame
          ? `Klicke auf Zone ${firstEmptyCharZone + 1}, um Kisame zu beschwören!`
          : `Ziehe „Kisame“ aus deiner Hand auf Zone ${firstEmptyCharZone + 1}.`,
        highlight: selectedKisame
          ? { myCharZone: firstEmptyCharZone, pointerLabel: "👆 Hier ablegen!" }
          : { handCardId: "char-kisame", myCharZone: firstEmptyCharZone, pointerLabel: "👆 Gratis beschwören!" },
      };
    }

    // Step 10a: Enter Battle Phase!
    return {
      step: 10,
      totalSteps,
      roundLabel: "Runde 2 • Zug 3",
      badge: "Schritt 10 / 12 • Battle Phase",
      title: "Ab in die Battle-Phase – Gegenschlag!",
      body: "Noelle ist gebufft (👗Valk), Kisame ist kampfbereit und Wendy kann ihre Vergiftung heilen oder Flächenschaden machen!",
      task: "Klicke rechts auf den golden markierten Button „⚔️ Battle-Phase“!",
      highlight: { button: "phase_battle", pointerLabel: "👆 In den Kampf!" },
    };
  }

  // ==================== BATTLE PHASE GUIDANCE (ROUNDS 2 & 3) ====================
  if (view.phase === "BATTLE" && view.activeSeat === 0 && view.turnNumber <= 6) {
    const isRound2 = view.turnNumber <= 4;
    const meerOnBoard =
      me.items.some((it) => it && getCard(it.cardId).name === "Meer") ||
      opp.items.some((it) => it && getCard(it.cardId).name === "Meer");

    const isEnemyUntargetableFor = (
      attacker: NonNullable<(typeof myChars)[number]>,
      enemy: NonNullable<(typeof opp.characters)[number]>
    ): boolean => {
      const atkCard = getCard(attacker.cardId);
      const atkUnstoppable =
        attacker.statuses.includes("Unaufhaltbar") ||
        (atkCard.name === "Noelle" &&
          meerOnBoard &&
          attacker.timedEffects.some((e) => e.kind === "VALKYRIE_DRESS")) ||
        (atkCard.name === "Kisame" &&
          meerOnBoard &&
          attacker.equips.some((e) => getCard(e.cardId).name === "Samehada"));
      if (atkUnstoppable) return false;
      if (enemy.statuses.includes("Unangreifbar") || enemy.statuses.includes("Unberührt")) return true;
      const eCard = getCard(enemy.cardId);
      if (meerOnBoard && (eCard.name === "Juvia" || eCard.name === "Chelsea")) return true;
      return false;
    };

    type BattlePlan = {
      charZone: number;
      moveIndex: number;
      moveName: string;
      targetSeat: PlayerSeat | "DIRECT";
      targetZone: number;
      isHeal?: boolean;
      isUnstoppableShowcase?: boolean;
    };

    const pickPlanForZone = (cz: number): BattlePlan | null => {
      const ch = myChars[cz];
      if (
        !ch ||
        ch.movedThisTurn ||
        ch.statuses.includes("Schlaf") ||
        ch.statuses.includes("Vereisung") ||
        ch.statuses.includes("Gesperrt")
      ) {
        return null;
      }
      const moves = getCharacterMoves(ch);
      const card = getCard(ch.cardId);

      // Wendy: if an ally (e.g. Noelle) is poisoned or damaged, showcase Move 2 "Heilmagie (30/E)"!
      if (card.name === "Wendy") {
        const healIdx = moves.findIndex(
          (m, i) => m.name.toLowerCase().includes("heil") && !ch.lockedMoveIndices.includes(i)
        );
        const injuredAlly = myChars.findIndex(
          (ally) => ally !== null && (ally.statuses.includes("Vergiftung") || ally.currentHp < ally.maxHp)
        );
        if (healIdx !== -1 && injuredAlly !== -1) {
          return {
            charZone: cz,
            moveIndex: healIdx,
            moveName: moves[healIdx].name,
            targetSeat: 0,
            targetZone: injuredAlly,
            isHeal: true,
          };
        }
      }

      // Otherwise pick the first attack move that actually has a legal target!
      for (let mi = 0; mi < moves.length; mi++) {
        const m = moves[mi];
        if (!m.isAttack || ch.lockedMoveIndices.includes(mi)) continue;

        const hasAnyOpp = opp.characters.some(Boolean);
        if (!hasAnyOpp) {
          if (!ch.cannotDirectAttack) {
            return {
              charZone: cz,
              moveIndex: mi,
              moveName: m.name,
              targetSeat: "DIRECT",
              targetZone: -1,
            };
          }
          continue;
        }

        const atkUnstoppable =
          ch.statuses.includes("Unaufhaltbar") ||
          m.unstoppable ||
          (card.name === "Noelle" && meerOnBoard && ch.timedEffects.some((e) => e.kind === "VALKYRIE_DRESS"));

        // Find all legally attackable enemy zones
        const legalEnemyZones: number[] = [];
        for (let ez = 0; ez < opp.characters.length; ez++) {
          const enemy = opp.characters[ez];
          if (!enemy) continue;
          if (m.hitsOpposite && !atkUnstoppable && ez !== cz) continue;
          if (isEnemyUntargetableFor(ch, enemy)) continue;
          legalEnemyZones.push(ez);
        }

        if (legalEnemyZones.length > 0) {
          // Prefer Chelsea (for Noelle unstoppable showcase!) or lowest HP enemy
          const chelseaZ = legalEnemyZones.find((ez) => opp.characters[ez]?.cardId === "char-chelsea");
          const chosenZ = chelseaZ !== undefined ? chelseaZ : legalEnemyZones[0];
          const chosenEnemy = opp.characters[chosenZ]!;
          return {
            charZone: cz,
            moveIndex: mi,
            moveName: m.name,
            targetSeat: 1,
            targetZone: chosenZ,
            isUnstoppableShowcase:
              meerOnBoard && getCard(chosenEnemy.cardId).name === "Chelsea" && atkUnstoppable,
          };
        }
      }

      // Fallback: if Wendy has no opposite enemy to hit with Tenryu no Hoko, let her heal herself/ally so she can still act
      if (card.name === "Wendy") {
        const healIdx = moves.findIndex(
          (m, i) => m.name.toLowerCase().includes("heil") && !ch.lockedMoveIndices.includes(i)
        );
        if (healIdx !== -1) {
          return {
            charZone: cz,
            moveIndex: healIdx,
            moveName: moves[healIdx].name,
            targetSeat: 0,
            targetZone: cz,
            isHeal: true,
          };
        }
      }

      return null;
    };

    let plan: BattlePlan | null = null;
    for (let cz = 0; cz < myChars.length; cz++) {
      const candidate = pickPlanForZone(cz);
      if (candidate) {
        plan = candidate;
        break;
      }
    }

    if (plan) {
      const attacker = myChars[plan.charZone]!;
      const attackerName = getCard(attacker.cardId).name;
      const isSelected =
        ui.selectedBoardChar?.seat === 0 && ui.selectedBoardChar?.zone === plan.charZone;

      // Substep C: Move chosen -> pick target (enemy, ally heal, or Direct Attack!)
      if (ui.pendingKind === "USE_MOVE") {
        if (plan.isHeal) {
          const allyName = myChars[plan.targetZone] ? getCard(myChars[plan.targetZone]!.cardId).name : "deinen Charakter";
          return {
            step: isRound2 ? 10 : 12,
            totalSteps,
            roundLabel: `Runde ${roundNum} • Zug ${view.turnNumber}`,
            badge: `Schritt ${isRound2 ? 10 : 12} / 12 • Heilung & Reinigen`,
            title: `Heile ${allyName} mit Heilmagie (30/E)!`,
            body: "„30/E“ bedeutet: heilt 30 HP UND entfernt negative Effekte (wie Vergiftung)! So machst du Noelle sofort wieder topfit.",
            task: `Klicke unten auf deine markierte „${allyName}“ (Zone ${plan.targetZone + 1})!`,
            highlight: { myCharZone: plan.targetZone, pointerLabel: "💚 Hier heilen!" },
          };
        }

        if (plan.targetSeat === 1 && opp.characters[plan.targetZone]) {
          const targetName = getCard(opp.characters[plan.targetZone]!.cardId).name;
          return {
            step: isRound2 ? 10 : 12,
            totalSteps,
            roundLabel: `Runde ${roundNum} • Zug ${view.turnNumber}`,
            badge: `Schritt ${isRound2 ? 10 : 12} / 12 • Ziel wählen`,
            title: `Greife ${targetName} an!`,
            body: plan.isUnstoppableShowcase
              ? "Profi-Regel: Chelsea kopiert dein „Meer“ (Gaea Foundation) und ist dadurch Unangreifbar – aber Noelle ist dank Valkyrie Dress + Meer UNAUFHALTBAR und durchbricht das!"
              : targetName === "Sekke"
                ? "Normalerweise darfst du aus jeder Zone jeden gegnerischen Slot angreifen! Ein Treffer auf Sekke bricht zuerst seinen 🛡️ Schild."
                : "Sinken die HP eines gegnerischen Charakters auf 0, wird er zerstört – und der Gegner verliert sofort 1 Lebenspunkt (❤️ LP)!",
            task: `Klicke oben auf den markierten Gegner „${targetName}“!`,
            highlight: { oppCharZone: plan.targetZone, pointerLabel: "🎯 Angreifen!" },
          };
        }

        return {
          step: isRound2 ? 10 : 12,
          totalSteps,
          roundLabel: `Runde ${roundNum} • Zug ${view.turnNumber}`,
          badge: `Schritt ${isRound2 ? 10 : 12} / 12 • Direktangriff`,
          title: "💥 Freie Bahn – Direkter Angriff auf LP!",
          body: "Sensei Bot hat keinen Charakter mehr auf dem Feld! Jeder direkte Angriff zieht sofort 1 Lebenspunkt (❤️ LP) ab. Bei 0 LP gewinnst du!",
          task: "Klicke rechts auf den markierten Button „💥 Direkter Angriff“!",
          highlight: { button: "direct_attack", pointerLabel: "💥 Direktangriff!" },
        };
      }

      // Substep B: Character selected -> click the highlighted Move in right sidebar!
      if (isSelected) {
        return {
          step: isRound2 ? 10 : 12,
          totalSteps,
          roundLabel: `Runde ${roundNum} • Zug ${view.turnNumber}`,
          badge: `Schritt ${isRound2 ? 10 : 12} / 12 • Move wählen`,
          title: `Wähle „${plan.moveName}“ für ${attackerName}`,
          body: plan.isHeal
            ? "Noelle wurde vergiftet (und Chelsea ist wegen Meer unangreifbar für Wendy). Nutze Wendys „Heilmagie (30/E)“, um Noelle zu heilen & die Vergiftung zu entfernen!"
            : "Jeder deiner Charaktere darf in der Battle-Phase genau 1 Move einsetzen. (Nur Moves mit „greift gegenüberliegenden Charakter an“ sind an den direkten Gegenüber-Slot gebunden!)",
          task: `Klicke rechts in der Sidebar auf den gold markierten Move „${plan.moveName}“!`,
          highlight: {
            button: "move_btn",
            preferredMoveIndex: plan.moveIndex,
            pointerLabel: "👆 Move wählen!",
          },
        };
      }

      // Substep A: Click character on board!
      return {
        step: isRound2 ? 10 : 12,
        totalSteps,
        roundLabel: `Runde ${roundNum} • Zug ${view.turnNumber}`,
        badge: `Schritt ${isRound2 ? 10 : 12} / 12 • Kampf`,
        title: plan.isHeal ? `Heilung mit ${attackerName}!` : `Angriff mit ${attackerName}!`,
        body: plan.isHeal
          ? "Wendy kann mit „Heilmagie (30/E)“ verletzte oder vergiftete Verbündete wieder heilen."
          : "Alle grün umrandeten Charaktere auf deinem Feld können in dieser Battle-Phase noch 1 Move ausführen.",
        task: `Klicke auf „${attackerName}“ (Zone ${plan.charZone + 1}), um rechts seine Moves auszuwählen.`,
        highlight: { myCharZone: plan.charZone, pointerLabel: "👆 Klicken!" },
      };
    }

    // All legal moves done -> End Battle Phase
    return {
      step: isRound2 ? 10 : 12,
      totalSteps,
      roundLabel: `Runde ${roundNum} • Zug ${view.turnNumber}`,
      badge: `Schritt ${isRound2 ? 10 : 12} / 12 • Battle beenden`,
      title: "Alle Moves dieser Battle-Phase ausgeführt!",
      body: "Alle möglichen Moves sind erledigt. Beende jetzt die Battle-Phase, um an Sensei Bot zu übergeben.",
      task: "Klicke rechts auf „Battle beenden → End-Phase“.",
      highlight: { button: "phase_end", pointerLabel: "👆 Zug beenden" },
    };
  }

  // ==================== ROUND 3 / TURN 5 (NORMAL-ITEM + JUVIA + HP-OPFER) ====================
  if (view.turnNumber === 5 && view.phase === "MAIN" && view.activeSeat === 0) {
    const hasHerz = (me.handM ?? []).some((c) => c.cardId === "item-das-herz-der-karten");
    const hasJuvia = (me.handM ?? []).some((c) => c.cardId === "char-juvia");

    if (hasHerz && firstEmptyItemZone !== -1) {
      const selHerz = ui.pendingKind === "PLAY_ITEM" && ui.pendingCardId === "item-das-herz-der-karten";
      return {
        step: 11,
        totalSteps,
        roundLabel: "Runde 3 • Zug 5",
        badge: "Schritt 11 / 12 • Normal-Item",
        title: "Normal-Item „Das Herz der Karten“!",
        body: "Normal-Items lösen sofort ihren Effekt aus und wandern danach auf den Friedhof (halten also keinen dauerhaften Slot belegt). Damit darfst du dir eine Wunsch-Karte aus dem Deck suchen!",
        task: selHerz
          ? `Klicke auf Item ${firstEmptyItemZone + 1} (oder rechts auf „Direkt aktivieren“)!`
          : `Spiele „Das Herz der Karten“ aus deiner Hand auf Item ${firstEmptyItemZone + 1} (oder überspringe direkt zur Battle-Phase).`,
        highlight: selHerz
          ? { myItemZone: firstEmptyItemZone, pointerLabel: "👆 Aktivieren!" }
          : { handCardId: "item-das-herz-der-karten", myItemZone: firstEmptyItemZone, pointerLabel: "👆 Spielen!" },
      };
    }

    if (hasJuvia && !me.freeSummonUsed && firstEmptyCharZone !== -1) {
      const selJuvia = ui.pendingKind === "SUMMON" && ui.pendingCardId === "char-juvia";
      return {
        step: 11,
        totalSteps,
        roundLabel: "Runde 3 • Zug 5",
        badge: "Schritt 11 / 12 • Synergie",
        title: "Juvia (80 HP) aufs Feld – unangreifbar dank Meer!",
        body: "Weil dein Perma-Item „Meer“ noch liegt, ist Juvia auf dem Feld komplett unangreifbar! Mit deiner Gratisbeschwörung (Wasser) kommt sie direkt dazu.",
        task: selJuvia
          ? `Klicke auf Zone ${firstEmptyCharZone + 1}!`
          : `Ziehe „Juvia“ aus deiner Hand auf Zone ${firstEmptyCharZone + 1}.`,
        highlight: selJuvia
          ? { myCharZone: firstEmptyCharZone, pointerLabel: "👆 Hier ablegen!" }
          : { handCardId: "char-juvia", myCharZone: firstEmptyCharZone, pointerLabel: "👆 Beschwören!" },
      };
    }

    return {
      step: 12,
      totalSteps,
      roundLabel: "Runde 3 • Zug 5",
      badge: "Schritt 12 / 12 • Finale Battle-Phase",
      title: "Auf in Runde 3 – volle Offensive!",
      body: "Dein komplettes Wasser/Wind-Team steht! Räume Sensei Bots Feld ab und lande direkte Treffer auf seine LP.",
      task: "Klicke rechts auf „⚔️ Battle-Phase“!",
      highlight: { button: "phase_battle", pointerLabel: "👆 In den Kampf!" },
    };
  }

  // END PHASE (Discard if > 5 M cards)
  if (view.phase === "END" && view.activeSeat === 0) {
    const needDiscard = me.handMCount > 5;
    return {
      step: Math.min(12, view.turnNumber <= 2 ? 8 : view.turnNumber <= 4 ? 10 : 12),
      totalSteps,
      roundLabel: `Runde ${roundNum} • Zug ${view.turnNumber}`,
      badge: "End-Phase",
      title: needDiscard ? "Handlimit beachten (max. 5 M-Karten)" : "Zug abschließen",
      body: needDiscard
        ? "Am Ende deines Zuges darfst du höchstens 5 Karten auf deiner Main-Hand behalten."
        : "Dein Zug ist fertig!",
      task: needDiscard
        ? "Klicke eine überzählige Karte in deiner Main-Hand an, um sie abzuwerfen."
        : "Klicke rechts auf Weiter.",
    };
  }

  // Sensei Bot turns 4 & 6
  if (view.activeSeat === 1 && view.turnNumber <= 6) {
    return {
      step: view.turnNumber === 4 ? 10 : 12,
      totalSteps,
      roundLabel: `Runde ${roundNum} • Zug ${view.turnNumber}`,
      badge: "Gegnerzug",
      title: "🤖 Sensei Bot ist am Zug",
      body: "Sensei Bot zieht seine geskripteten Karten, ruft Verstärkung und greift an. Beobachte, wie deine Ausrüstung & Effekte wirken!",
      task: "Einen Moment – Sensei Bot handelt...",
    };
  }

  // Turn 7+ (Round 4+): Free practice completed!
  return {
    step: 12,
    totalSteps,
    roundLabel: `Runde ${roundNum} • Freies Training`,
    badge: "Alle 3 Tutorial-Runden geschafft!",
    title: "🎉 Du beherrschst jetzt alle Regeln!",
    body: "Die 3 geführten Runden sind abgeschlossen. Spiele das Match gern frei gegen Sensei Bot zu Ende (bis 0 LP) oder schau dir jetzt die Deckbuilder-Tour an!",
    task: "Spiele frei weiter oder klicke oben auf „📚 Deckbuilder-Tour“.",
    completed: true,
  };
}
