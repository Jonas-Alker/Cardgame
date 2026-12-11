import { describe, expect, it } from "vitest";
import { CARD_BY_NAME, CARD_CATALOG, validateDeck } from "./cards";
import { applyAction, createInitialGameState, getClientView } from "./engine";
import { STARTER_DECKS } from "./starter-decks";
import type { GameState } from "./types";

function fixedRng(val = 0.2) {
  return () => val;
}

function setupStartedGame(): GameState {
  const state = createInitialGameState("TEST01", "online", 3);
  expect(applyAction(state, 0, { type: "SET_DECK", deck: STARTER_DECKS[0], playerName: "Alice" }).ok).toBe(true);
  expect(applyAction(state, 1, { type: "SET_DECK", deck: STARTER_DECKS[1], playerName: "Bob" }).ok).toBe(true);
  expect(applyAction(state, 0, { type: "SET_READY", ready: true }, fixedRng(0.2)).ok).toBe(true);
  expect(applyAction(state, 1, { type: "SET_READY", ready: true }, fixedRng(0.2)).ok).toBe(true);
  expect(state.phase).toBe("SETUP_MULLIGAN");
  return state;
}

function advanceToTurn1Main(state: GameState) {
  expect(applyAction(state, 0, { type: "MULLIGAN", keep: true }, fixedRng(0.2)).ok).toBe(true);
  expect(applyAction(state, 1, { type: "MULLIGAN", keep: true }, fixedRng(0.2)).ok).toBe(true);
  expect(state.phase).toBe("SETUP_STARTER");
  expect(applyAction(state, state.starterChooserSeat, { type: "CHOOSE_STARTER", firstSeat: 0 }).ok).toBe(true);
  expect(state.phase).toBe("SETUP_ATTRIBUTES");
  expect(applyAction(state, 0, { type: "PICK_ATTRIBUTES", attributes: ["Feuer", "Wasser"] }).ok).toBe(true);
  expect(applyAction(state, 1, { type: "PICK_ATTRIBUTES", attributes: ["Kampf", "Dunkel"] }).ok).toBe(true);
  expect(state.phase).toBe("DRAW");
  // Turn 1: only 1 A-deck card drawn (started with 4M + 1A -> now 4M + 2A)
  expect(state.players[0].handM.length).toBe(4);
  expect(state.players[0].handA.length).toBe(2);
  // Opponent passes draw reaction window -> Main Phase
  expect(applyAction(state, 1, { type: "PASS_PRIORITY" }).ok).toBe(true);
  expect(state.phase).toBe("MAIN");
}

describe("Card Catalog & Banlist", () => {
  it("loads all characters, items, glossary and banlist entries", () => {
    expect(CARD_CATALOG.characters.length).toBeGreaterThanOrEqual(55);
    expect(CARD_CATALOG.items.length).toBeGreaterThanOrEqual(75);
    expect(CARD_CATALOG.glossary.length).toBeGreaterThanOrEqual(25);
    expect(CARD_CATALOG.banlist.length).toBe(15);
  });

  it("validates all starter decks as legal", () => {
    for (const deck of STARTER_DECKS) {
      const res = validateDeck(deck);
      expect(res.valid, `${deck.name}: ${res.errors.join("; ")}`).toBe(true);
    }
  });

  it("enforces banlist limits (e.g. Das Herz der Karten max 1)", () => {
    const heart = CARD_BY_NAME.get("das herz der karten")!;
    expect(heart.maxCopies).toBe(1);
    const illegalDeck = {
      ...STARTER_DECKS[0],
      mainDeck: [...STARTER_DECKS[0].mainDeck.slice(0, 38), heart.id, heart.id],
    };
    const res = validateDeck(illegalDeck);
    expect(res.valid).toBe(false);
    expect(res.errors.some((e) => e.includes("Das Herz der Karten"))).toBe(true);
  });
});

describe("Core Ruleset & Hybrid Engine", () => {
  it("runs mulligan, starter choice, attribute pick, and Turn 1 draw rules", () => {
    const state = setupStartedGame();
    // Player 0 mulligans -> gets 4 M-deck cards and 0 A-deck cards
    expect(applyAction(state, 0, { type: "MULLIGAN", keep: false }, fixedRng(0.2)).ok).toBe(true);
    expect(state.players[0].handM.length).toBe(4);
    expect(state.players[0].handA.length).toBe(0);
  });

  it("enforces 3-card A-Deck hand limit", () => {
    const state = setupStartedGame();
    advanceToTurn1Main(state);
    // Player 0 has 2 A-deck cards; draw 1 via sandbox -> 3, next draw blocked
    expect(applyAction(state, 0, { type: "SANDBOX_DRAW", deck: "A" }).ok).toBe(true);
    expect(state.players[0].handA.length).toBe(3);
    const blocked = applyAction(state, 0, { type: "SANDBOX_DRAW", deck: "A" });
    expect(blocked.ok).toBe(false);
    expect(state.players[0].handA.length).toBe(3);
  });

  it("supports free summon of chosen attribute and paid summon with 60 HP allowance + character HP", () => {
    const state = setupStartedGame();
    advanceToTurn1Main(state);

    // Put Natsu (Feuer, 90 HP) and Gray (Eis, 90 HP) into Player 0's hand
    const natsuId = CARD_BY_NAME.get("natsu")!.id;
    const grayId = CARD_BY_NAME.get("gray")!.id;
    state.players[0].handM.push({ instanceId: "test-natsu", cardId: natsuId, owner: 0 });
    state.players[0].handM.push({ instanceId: "test-gray", cardId: grayId, owner: 0 });

    // Free summon Natsu (Feuer matches chosenAttributes)
    expect(
      applyAction(state, 0, {
        type: "SUMMON_CHARACTER",
        instanceId: "test-natsu",
        zoneIndex: 0,
        useFreeSummon: true,
      }).ok
    ).toBe(true);
    expect(state.players[0].characters[0]?.currentHp).toBe(90);
    // Opponent passes reaction window
    expect(applyAction(state, 1, { type: "PASS_PRIORITY" }).ok).toBe(true);

    // Paid summon Gray (90 HP): 60 from allowance + 30 from Natsu (does not count as damage!)
    expect(
      applyAction(state, 0, {
        type: "SUMMON_CHARACTER",
        instanceId: "test-gray",
        zoneIndex: 1,
        useFreeSummon: false,
        hpPayments: [{ zoneIndex: 0, amount: 30 }],
      }).ok
    ).toBe(true);
    expect(state.players[0].hpAllowanceRemaining).toBe(0);
    expect(state.players[0].characters[0]?.currentHp).toBe(60);
    expect(state.players[0].characters[1]?.currentHp).toBe(90);
  });

  it("forbids attacks on Turn 1, allows direct attacks on Turn 2, and reduces LP", () => {
    const state = setupStartedGame();
    advanceToTurn1Main(state);

    const natsuId = CARD_BY_NAME.get("natsu")!.id;
    state.players[0].handM.push({ instanceId: "test-natsu", cardId: natsuId, owner: 0 });
    expect(
      applyAction(state, 0, {
        type: "SUMMON_CHARACTER",
        instanceId: "test-natsu",
        zoneIndex: 0,
        useFreeSummon: true,
      }).ok
    ).toBe(true);
    expect(applyAction(state, 1, { type: "PASS_PRIORITY" }).ok).toBe(true);

    // Enter Battle Phase on Turn 1
    expect(applyAction(state, 0, { type: "ADVANCE_PHASE", targetPhase: "BATTLE" }).ok).toBe(true);
    expect(applyAction(state, 1, { type: "PASS_PRIORITY" }).ok).toBe(true);

    // Attack on Turn 1 must fail!
    const turn1Atk = applyAction(state, 0, {
      type: "USE_MOVE",
      charZone: 0,
      moveIndex: 1, // Karyu no Tekken 40
      targetSeat: 1,
      targetZone: "DIRECT",
    });
    expect(turn1Atk.ok).toBe(false);

    // End Turn 1 -> Turn 2 (Player 1)
    expect(applyAction(state, 0, { type: "ADVANCE_PHASE", targetPhase: "END" }).ok).toBe(true);
    expect(applyAction(state, 1, { type: "PASS_PRIORITY" }).ok).toBe(true);
    expect(state.turnNumber).toBe(2);
    expect(state.activeSeat).toBe(1);

    // Player 0 passes draw window -> Player 1 Main
    expect(applyAction(state, 0, { type: "PASS_PRIORITY" }).ok).toBe(true);
    const luffyId = CARD_BY_NAME.get("luffy")!.id;
    state.players[1].handM.push({ instanceId: "test-luffy", cardId: luffyId, owner: 1 });
    expect(
      applyAction(state, 1, {
        type: "SUMMON_CHARACTER",
        instanceId: "test-luffy",
        zoneIndex: 0,
        useFreeSummon: true,
      }).ok
    ).toBe(true);
    expect(applyAction(state, 0, { type: "PASS_PRIORITY" }).ok).toBe(true);

    // Remove Player 0's Natsu so Player 1 can direct attack
    state.players[0].characters[0] = null;

    expect(applyAction(state, 1, { type: "ADVANCE_PHASE", targetPhase: "BATTLE" }).ok).toBe(true);
    expect(applyAction(state, 0, { type: "PASS_PRIORITY" }).ok).toBe(true);

    expect(
      applyAction(state, 1, {
        type: "USE_MOVE",
        charZone: 0,
        moveIndex: 0, // Gum-Gum Pistole 30
        targetSeat: 0,
        targetZone: "DIRECT",
      }).ok
    ).toBe(true);
    // Both pass chain -> resolves direct attack (-1 LP)
    expect(applyAction(state, 0, { type: "PASS_PRIORITY" }).ok).toBe(true);
    expect(applyAction(state, 1, { type: "PASS_PRIORITY" }).ok).toBe(true);
    expect(state.players[0].lp).toBe(5);
  });

  it("resolves LIFO reaction chains (Kakashi Kamui negates incoming attack) & shuffles Equip back into A-Deck on character destruction", () => {
    const state = setupStartedGame();
    advanceToTurn1Main(state);
    state.turnNumber = 2; // enable attacks

    const natsuId = CARD_BY_NAME.get("natsu")!.id;
    const kakashiId = CARD_BY_NAME.get("kakashi")!.id;
    const raidSuitId = CARD_BY_NAME.get("raid-suit")!.id;

    state.players[0].handM.push({ instanceId: "n1", cardId: natsuId, owner: 0 });
    expect(
      applyAction(state, 0, { type: "SUMMON_CHARACTER", instanceId: "n1", zoneIndex: 0, useFreeSummon: true }).ok
    ).toBe(true);
    expect(applyAction(state, 1, { type: "PASS_PRIORITY" }).ok).toBe(true);

    // Put Kakashi with an Equip on Player 1's board
    state.players[1].characters[0] = {
      instanceId: "k1",
      cardId: kakashiId,
      owner: 1,
      currentHp: 70,
      maxHp: 70,
      shields: 0,
      counters: 0,
      poisonTurns: 0,
      statuses: [],
      incurableStatuses: [],
      abilityUsed: false,
      abilityDisabled: false,
      movedThisTurn: false,
      interactedThisTurn: false,
      summonedTurn: 1,
      equips: [{ instanceId: "eq1", cardId: raidSuitId, owner: 1 }],
      extraAttributes: [],
      overrideAnime: null,
      bonusDamage: 0,
      notes: "",
    };

    expect(applyAction(state, 0, { type: "ADVANCE_PHASE", targetPhase: "BATTLE" }).ok).toBe(true);
    expect(applyAction(state, 1, { type: "PASS_PRIORITY" }).ok).toBe(true);

    // Natsu attacks Kakashi -> Kakashi chains Kamui!
    expect(
      applyAction(state, 0, {
        type: "USE_MOVE",
        charZone: 0,
        moveIndex: 1, // 40 dmg
        targetSeat: 1,
        targetZone: 0,
      }).ok
    ).toBe(true);
    expect(state.chain.length).toBe(1);
    expect(state.prioritySeat).toBe(1);

    // Player 1 chains Kamui
    expect(applyAction(state, 1, { type: "ACTIVATE_ABILITY", charZone: 0 }).ok).toBe(true);
    expect(state.chain.length).toBe(2);

    // Both pass -> LIFO resolves Kamui first (negates attack), Kakashi takes 0 damage!
    expect(applyAction(state, 0, { type: "PASS_PRIORITY" }).ok).toBe(true);
    expect(applyAction(state, 1, { type: "PASS_PRIORITY" }).ok).toBe(true);
    expect(state.players[1].characters[0]?.currentHp).toBe(70);
    expect(state.players[1].characters[0]?.abilityUsed).toBe(true);

    // Now destroy Kakashi -> Equip must shuffle back into Player 1's A-Deck!
    const prevADeckLen = state.players[1].equipDeck.length;
    expect(
      applyAction(state, 0, {
        type: "SANDBOX_DESTROY",
        targetSeat: 1,
        zoneKind: "character",
        zoneIndex: 0,
      }).ok
    ).toBe(true);
    expect(state.players[1].characters[0]).toBeNull();
    expect(state.players[1].equipDeck.length).toBe(prevADeckLen + 1);
    expect(state.players[1].equipDeck.some((c) => c.instanceId === "eq1")).toBe(true);
  });

  it("hides opponent hand and decks in ClientGameView unless revealed", () => {
    const state = setupStartedGame();
    const view0 = getClientView(state, 0);
    expect(view0.players[0].handM).not.toBeNull();
    expect(view0.players[1].handM).toBeNull();
    expect(view0.players[1].handMCount).toBe(4);
    expect(view0.players[1].mainDeck).toBeNull();

    // Reveal hand (Mirai Nikki)
    applyAction(state, 0, { type: "SANDBOX_TOGGLE_REVEAL_HAND", targetSeat: 1 });
    const revealedView0 = getClientView(state, 0);
    expect(revealedView0.players[1].handM).not.toBeNull();
  });
});
