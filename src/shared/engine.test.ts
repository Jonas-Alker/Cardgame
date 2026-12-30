import { describe, expect, it } from "vitest";
import { CARD_BY_NAME, CARD_CATALOG, validateDeck } from "./cards";
import { applyAction, createInitialGameState, getClientView } from "./engine";
import { STARTER_DECKS } from "./starter-decks";
import type { BoardCharacter, GameState } from "./types";

function makeBoardChar(state: GameState, seat: 0 | 1, name: string, instanceId?: string): BoardCharacter {
  const def = CARD_BY_NAME.get(name.toLowerCase())!;
  if (def.kind !== "character") throw new Error(`Not a character: ${name}`);
  return {
    instanceId: instanceId ?? `c-${seat}-${name}-${Math.random().toString(36).slice(2, 6)}`,
    cardId: def.id,
    owner: seat,
    currentHp: def.hp,
    maxHp: def.hp,
    shields: 0,
    counters: 0,
    samehadaCounters: 0,
    orakelHits: 0,
    poisonTurns: 0,
    statuses: [],
    incurableStatuses: [],
    statusExpiries: {},
    lockedByInstanceId: null,
    kurapikaAttribute: null,
    gonChargedTurn: null,
    starDressForm: null,
    extraMoves: [],
    lockedMoveIndices: [],
    stolenFromInstanceId: null,
    geassUsedTargets: [],
    hidanLastAttackedId: null,
    cursedByHidanId: null,
    uravityTouchedTurn: null,
    damageTakenThisRound: 0,
    damageTakenLastRound: 0,
    crazySlotsMultiplier: null,
    bountyMarked: false,
    cannotDirectAttack: false,
    cannotPayHp: false,
    abilityUsed: false,
    sasukeAmaterasuUsed: false,
    sasukeMoveBurnUsedRound: -1,
    takemichiUsedRound: -1,
    abilityDisabled: false,
    abilityDisabledUntilTurn: null,
    magicAttacksBlockedUntilTurn: null,
    movesUsedThisTurn: 0,
    movedThisTurn: false,
    interactedThisTurn: false,
    summonedTurn: state.turnNumber,
    equips: [],
    extraAttributes: [],
    overrideAnime: null,
    bonusDamage: 0,
    timedEffects: [],
    notes: "",
  };
}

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
  expect(state.drawStepCompleted).toBe(false);
  expect(state.prioritySeat).toBe(0);
  // Active player manually draws Turn 1 card (1 A-deck card: 4M + 1A -> 4M + 2A)
  expect(applyAction(state, 0, { type: "DRAW_PHASE_CARDS" }).ok).toBe(true);
  expect(state.drawStepCompleted).toBe(true);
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

    // Player 1 manually draws for Turn 2, then Player 0 passes draw window -> Player 1 Main
    expect(applyAction(state, 1, { type: "DRAW_PHASE_CARDS" }).ok).toBe(true);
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
        moveIndex: 0, // Gum-Gum Pistole 30 -> triggers Gear Switch choice!
        targetSeat: 0,
        targetZone: "DIRECT",
      }).ok
    ).toBe(true);
    expect(state.pendingChoice?.kind).toBe("LUFFY_GEAR");
    expect(
      applyAction(state, 1, {
        type: "RESOLVE_CHOICE",
        choiceId: state.pendingChoice!.id,
        optionId: "GEAR2",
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
    const kakashiBoard = makeBoardChar(state, 1, "Kakashi", "k1");
    kakashiBoard.equips = [{ instanceId: "eq1", cardId: raidSuitId, owner: 1 }];
    state.players[1].characters[0] = kakashiBoard;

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

describe("Paket A: Timers, Equip Restrictions, Benötigt, AOE & Turn Locks", () => {
  function placeChar(state: GameState, seat: 0 | 1, zone: number, name: string) {
    state.players[seat].characters[zone] = makeBoardChar(state, seat, name, `c-${seat}-${zone}-${name}`);
  }

  it("enforces equip restrictions with Chelsea & Mei Hatsume exceptions", () => {
    const state = setupStartedGame();
    advanceToTurn1Main(state);

    placeChar(state, 0, 0, "Natsu");
    placeChar(state, 0, 1, "Chelsea");
    placeChar(state, 0, 2, "Mei Hatsume");

    const murasame = CARD_BY_NAME.get("murasame")!;
    const grimoire = CARD_BY_NAME.get("grimoire")!;
    state.players[0].handA.push({ instanceId: "m1", cardId: murasame.id, owner: 0 });
    state.players[0].handA.push({ instanceId: "g1", cardId: grimoire.id, owner: 0 });

    // Murasame on Natsu -> blocked!
    const bad = applyAction(state, 0, {
      type: "PLAY_ITEM",
      instanceId: "m1",
      fromHand: "A",
      equipTargetZone: 0,
    });
    expect(bad.ok).toBe(false);

    // Murasame on Chelsea (Gaea Foundation) -> allowed!
    const chelseaOk = applyAction(state, 0, {
      type: "PLAY_ITEM",
      instanceId: "m1",
      fromHand: "A",
      equipTargetZone: 1,
    });
    expect(chelseaOk.ok).toBe(true);
    applyAction(state, 1, { type: "PASS_PRIORITY" });

    // Grimoire on Mei Hatsume (ignores Anime restriction & allows 2 equips) -> allowed!
    const meiOk = applyAction(state, 0, {
      type: "PLAY_ITEM",
      instanceId: "g1",
      fromHand: "A",
      equipTargetZone: 2,
    });
    expect(meiOk.ok).toBe(true);
  });

  it("enforces Benötigt (Akame Murasame) and opposite-zone rule (Natsu Karyu no Hoko)", () => {
    const state = setupStartedGame();
    advanceToTurn1Main(state);
    state.turnNumber = 2;

    placeChar(state, 0, 0, "Akame");
    placeChar(state, 0, 1, "Natsu");
    placeChar(state, 1, 0, "Luffy");
    placeChar(state, 1, 1, "Zorro");

    applyAction(state, 0, { type: "ADVANCE_PHASE", targetPhase: "BATTLE" });
    applyAction(state, 1, { type: "PASS_PRIORITY" });

    // Akame Move 1 (Murasame) without Murasame equipped -> blocked!
    const noEquip = applyAction(state, 0, {
      type: "USE_MOVE",
      charZone: 0,
      moveIndex: 0,
      targetSeat: 1,
      targetZone: 0,
    });
    expect(noEquip.ok).toBe(false);

    // Natsu in zone 1 using Karyu no Hoko (hitsOpposite) against zone 0 -> blocked!
    const wrongZone = applyAction(state, 0, {
      type: "USE_MOVE",
      charZone: 1,
      moveIndex: 0,
      targetSeat: 1,
      targetZone: 0,
    });
    expect(wrongZone.ok).toBe(false);

    // Natsu in zone 1 against opposite zone 1 -> allowed!
    const rightZone = applyAction(state, 0, {
      type: "USE_MOVE",
      charZone: 1,
      moveIndex: 0,
      targetSeat: 1,
      targetZone: 1,
    });
    expect(rightZone.ok).toBe(true);
  });

  it("enforces Turn Locks (Das Herz der Karten & Death Note) and Fehltritt zone trap", () => {
    const state = setupStartedGame();
    advanceToTurn1Main(state);

    const heart = CARD_BY_NAME.get("das herz der karten")!;
    state.players[0].handM.push({ instanceId: "h1", cardId: heart.id, owner: 0 });
    expect(
      applyAction(state, 0, { type: "PLAY_ITEM", instanceId: "h1", fromHand: "M" }).ok
    ).toBe(true);
    applyAction(state, 1, { type: "PASS_PRIORITY" });
    applyAction(state, 0, { type: "PASS_PRIORITY" });

    // Further M-Deck draw blocked this turn!
    expect(state.players[0].cannotDrawMainThisTurn).toBe(true);
    expect(applyAction(state, 0, { type: "SANDBOX_DRAW", deck: "M" }).ok).toBe(false);

    // Fehltritt trap on Player 0's zone 2 -> summoning triggers Gesperrt for 1 round!
    state.players[0].trappedCharZones.push(2);
    const natsu = CARD_BY_NAME.get("natsu")!;
    state.players[0].handM.push({ instanceId: "n-trap", cardId: natsu.id, owner: 0 });
    expect(
      applyAction(state, 0, {
        type: "SUMMON_CHARACTER",
        instanceId: "n-trap",
        zoneIndex: 2,
        useFreeSummon: true,
      }).ok
    ).toBe(true);
    expect(state.players[0].characters[2]?.statuses).toContain("Gesperrt");
    expect(state.players[0].characters[2]?.statusExpiries["Gesperrt"]).toBe(state.turnNumber + 1);
  });

  it("auto-expires timed statuses and releases linked locks (Juvia Water Lock) when caster dies", () => {
    const state = setupStartedGame();
    advanceToTurn1Main(state);
    state.turnNumber = 2;

    placeChar(state, 0, 0, "Juvia");
    placeChar(state, 1, 0, "Natsu");

    applyAction(state, 0, { type: "ADVANCE_PHASE", targetPhase: "BATTLE" });
    applyAction(state, 1, { type: "PASS_PRIORITY" });

    // Juvia uses Water Lock (moveIndex 1) on Natsu
    expect(
      applyAction(state, 0, {
        type: "USE_MOVE",
        charZone: 0,
        moveIndex: 1,
        targetSeat: 1,
        targetZone: 0,
      }).ok
    ).toBe(true);
    applyAction(state, 1, { type: "PASS_PRIORITY" });
    applyAction(state, 0, { type: "PASS_PRIORITY" });
    expect(state.players[1].characters[0]?.statuses).toContain("Gesperrt");

    // Destroying Juvia immediately releases Natsu's lock!
    applyAction(state, 1, {
      type: "SANDBOX_DESTROY",
      targetSeat: 0,
      zoneKind: "character",
      zoneIndex: 0,
    });
    expect(state.players[1].characters[0]?.statuses).not.toContain("Gesperrt");
  });

  it("blocks magic attacks after Asta Black Slash and scales Mine Pumpkin counters automatically", () => {
    const state = setupStartedGame();
    advanceToTurn1Main(state);
    state.turnNumber = 2;

    placeChar(state, 0, 0, "Asta");
    placeChar(state, 1, 0, "Natsu");
    placeChar(state, 0, 1, "Mine");
    state.players[0].characters[1]!.currentHp = 20; // <30 HP => 2 counters
    state.players[0].characters[1]!.statuses.push("Verbrennung"); // +1 counter => 3 total!

    applyAction(state, 0, { type: "ADVANCE_PHASE", targetPhase: "BATTLE" });
    applyAction(state, 1, { type: "PASS_PRIORITY" });

    // Asta Black Slash (moveIndex 1) hits Natsu -> blocks magic attacks for 1 round
    expect(
      applyAction(state, 0, {
        type: "USE_MOVE",
        charZone: 0,
        moveIndex: 1,
        targetSeat: 1,
        targetZone: 0,
      }).ok
    ).toBe(true);
    applyAction(state, 1, { type: "PASS_PRIORITY" });
    applyAction(state, 0, { type: "PASS_PRIORITY" });
    expect(state.players[1].characters[0]?.magicAttacksBlockedUntilTurn).toBe(3);

    // Mine uses Energieschuss (40 + 10x3 = 70, -10 Verbrennung = 60 dmg!) on Natsu (was 70 HP -> 10 HP)
    expect(
      applyAction(state, 0, {
        type: "USE_MOVE",
        charZone: 1,
        moveIndex: 0,
        targetSeat: 1,
        targetZone: 0,
      }).ok
    ).toBe(true);
    applyAction(state, 1, { type: "PASS_PRIORITY" });
    applyAction(state, 0, { type: "PASS_PRIORITY" });
    expect(state.players[1].characters[0]?.currentHp).toBe(10);
  });
});

describe("Paket B: Interactive Choices, Deck/Grave Searches & Semicolon Costs", () => {
  function placeCharB(state: GameState, seat: 0 | 1, zone: number, name: string) {
    state.players[seat].characters[zone] = makeBoardChar(state, seat, name, `cb-${seat}-${zone}-${name}`);
  }

  it("opens Zeitsprung choice modal on resolution and hides private options from opponent", () => {
    const state = setupStartedGame();
    advanceToTurn1Main(state);

    const zeit = CARD_BY_NAME.get("zeitsprung")!;
    state.players[0].handM.push({ instanceId: "z1", cardId: zeit.id, owner: 0 });
    const prevHandLen = state.players[0].handM.length - 1;

    expect(applyAction(state, 0, { type: "PLAY_ITEM", instanceId: "z1", fromHand: "M" }).ok).toBe(true);
    applyAction(state, 1, { type: "PASS_PRIORITY" });
    applyAction(state, 0, { type: "PASS_PRIORITY" });

    expect(state.pendingChoice?.kind).toBe("ZEITSPRUNG");
    const oppView = getClientView(state, 1);
    expect(oppView.pendingChoice).toBeNull();
    expect(oppView.pendingChoiceWaiting?.title).toContain("Zeitsprung");

    // Choose DRAW -> draws 1 M-Deck card
    expect(
      applyAction(state, 0, {
        type: "RESOLVE_CHOICE",
        choiceId: state.pendingChoice!.id,
        optionId: "DRAW",
      }).ok
    ).toBe(true);
    expect(state.pendingChoice).toBeNull();
    expect(state.players[0].handM.length).toBe(prevHandLen + 1);
  });

  it("triggers Luffy Gear Switch modal (Gear 3 adds +10 DMG)", () => {
    const state = setupStartedGame();
    advanceToTurn1Main(state);
    state.turnNumber = 2;

    placeCharB(state, 0, 0, "Luffy");
    placeCharB(state, 1, 0, "Natsu"); // 90 HP

    applyAction(state, 0, { type: "ADVANCE_PHASE", targetPhase: "BATTLE" });
    applyAction(state, 1, { type: "PASS_PRIORITY" });

    // Declare Gum-Gum Pistole (30 dmg) -> opens Gear Switch modal
    expect(
      applyAction(state, 0, {
        type: "USE_MOVE",
        charZone: 0,
        moveIndex: 0,
        targetSeat: 1,
        targetZone: 0,
      }).ok
    ).toBe(true);
    expect(state.pendingChoice?.kind).toBe("LUFFY_GEAR");

    // Choose Gear 3 (+10 dmg -> 40 total!)
    expect(
      applyAction(state, 0, {
        type: "RESOLVE_CHOICE",
        choiceId: state.pendingChoice!.id,
        optionId: "GEAR3",
      }).ok
    ).toBe(true);
    applyAction(state, 1, { type: "PASS_PRIORITY" });
    applyAction(state, 0, { type: "PASS_PRIORITY" });
    expect(state.players[1].characters[0]?.currentHp).toBe(50);
  });

  it("pays Gray Iced Shell ';' cost immediately before opponent reacts", () => {
    const state = setupStartedGame();
    advanceToTurn1Main(state);

    placeCharB(state, 0, 0, "Gray");
    placeCharB(state, 1, 0, "Natsu"); // Feuer (normally immune to Vereisung, but Iced Shell bypasses!)

    expect(
      applyAction(state, 0, {
        type: "ACTIVATE_ABILITY",
        charZone: 0,
        targetSeat: 1,
        targetZone: 0,
      }).ok
    ).toBe(true);

    // Gray is ALREADY destroyed BEFORE opponent even reacts!
    expect(state.players[0].characters[0]).toBeNull();
    expect(state.prioritySeat).toBe(1);

    // Resolve chain -> Natsu is incurably frozen despite being Feuer!
    applyAction(state, 1, { type: "PASS_PRIORITY" });
    applyAction(state, 0, { type: "PASS_PRIORITY" });
    expect(state.players[1].characters[0]?.statuses).toContain("Vereisung");
    expect(state.players[1].characters[0]?.incurableStatuses).toContain("Vereisung");
  });

  it("runs multi-step Gambler coin flips (double or nothing -> 3 cards)", () => {
    const state = setupStartedGame();
    advanceToTurn1Main(state);

    const gambler = CARD_BY_NAME.get("gambler")!;
    state.players[0].handM.push({ instanceId: "gamb1", cardId: gambler.id, owner: 0 });
    const startHand = state.players[0].handM.length - 1;

    applyAction(state, 0, { type: "PLAY_ITEM", instanceId: "gamb1", fromHand: "M" });
    applyAction(state, 1, { type: "PASS_PRIORITY" });
    applyAction(state, 0, { type: "PASS_PRIORITY" });

    // fixedRng(0.2) < 0.5 => "Kopf"
    expect(state.pendingChoice?.kind).toBe("GAMBLER_GUESS_1");
    applyAction(
      state,
      0,
      { type: "RESOLVE_CHOICE", choiceId: state.pendingChoice!.id, optionId: "Kopf" },
      fixedRng(0.2)
    );
    expect(state.pendingChoice?.kind).toBe("GAMBLER_CONTINUE");
    applyAction(state, 0, { type: "RESOLVE_CHOICE", choiceId: state.pendingChoice!.id, optionId: "DOUBLE" });
    expect(state.pendingChoice?.kind).toBe("GAMBLER_GUESS_2");
    applyAction(
      state,
      0,
      { type: "RESOLVE_CHOICE", choiceId: state.pendingChoice!.id, optionId: "Kopf" },
      fixedRng(0.2)
    );
    expect(state.players[0].handM.length).toBe(startHand + 3);
  });

  it("runs Edo Tensei graveyard summon replacing Free Summon", () => {
    const state = setupStartedGame();
    advanceToTurn1Main(state);

    const naruto = CARD_BY_NAME.get("naruto")!;
    const edo = CARD_BY_NAME.get("edo tensei")!;
    state.players[0].graveyard.push({ instanceId: "grave-naruto", cardId: naruto.id, owner: 0 });
    state.players[0].handM.push({ instanceId: "edo1", cardId: edo.id, owner: 0 });

    expect(applyAction(state, 0, { type: "PLAY_ITEM", instanceId: "edo1", fromHand: "M" }).ok).toBe(true);
    // Free summon consumed immediately!
    expect(state.players[0].freeSummonUsed).toBe(true);

    applyAction(state, 1, { type: "PASS_PRIORITY" });
    applyAction(state, 0, { type: "PASS_PRIORITY" });
    expect(state.pendingChoice?.kind).toBe("GRAVE_SUMMON");

    expect(
      applyAction(state, 0, {
        type: "RESOLVE_CHOICE",
        choiceId: state.pendingChoice!.id,
        optionId: "grave-naruto",
      }).ok
    ).toBe(true);
    // Now asks which free zone (1-4) to place Naruto into!
    expect(state.pendingChoice?.kind).toBe("PICK_SUMMON_ZONE");
    expect(
      applyAction(state, 0, {
        type: "RESOLVE_CHOICE",
        choiceId: state.pendingChoice!.id,
        optionId: "0",
      }).ok
    ).toBe(true);
    expect(state.players[0].characters[0]?.cardId).toBe(naruto.id);
  });
});

describe("Paket C: Boss Cards, Dynamic Moves & Triggers", () => {
  it("protects Akatsuki-Versammlung via discard and wins when all 6 Akatsuki cards are played", () => {
    const state = setupStartedGame();
    advanceToTurn1Main(state);

    const akatsuki = CARD_BY_NAME.get("akatsuki-versammlung")!;
    const hidan = CARD_BY_NAME.get("hidan")!;

    // Place Akatsuki-Versammlung on board + 1 spare copy in hand
    state.players[0].items[0] = {
      instanceId: "ak-board",
      cardId: akatsuki.id,
      owner: 0,
      itemType: "Perma",
      counters: 0,
      interactedThisTurn: false,
    };
    state.players[0].handM.push({ instanceId: "ak-spare", cardId: akatsuki.id, owner: 0 });

    // Try to destroy Akatsuki -> protected by discarding spare copy!
    applyAction(state, 1, {
      type: "SANDBOX_DESTROY",
      targetSeat: 0,
      zoneKind: "item",
      zoneIndex: 0,
    });
    expect(state.players[0].items[0]?.instanceId).toBe("ak-board");
    expect(state.players[0].handM.some((c) => c.instanceId === "ak-spare")).toBe(false);

    // Pre-mark 5 of 6 required cards as played, then summon Hidan via Akatsuki 1-LP free summon -> instant win!
    state.players[0].playedCardNamesAllGame = [
      "Kisame",
      "Amaterasu",
      "Kopfgeld",
      "Menschenmarionette",
      "Kunst der Explosion",
    ];
    state.players[0].handM.push({ instanceId: "hidan-1", cardId: hidan.id, owner: 0 });
    expect(
      applyAction(state, 0, {
        type: "SUMMON_CHARACTER",
        instanceId: "hidan-1",
        zoneIndex: 0,
        useFreeSummon: true,
      }).ok
    ).toBe(true);

    expect(state.players[0].lp).toBe(5); // Paid 1 LP for Hidan via Akatsuki-Versammlung
    expect(state.phase).toBe("GAME_OVER");
    expect(state.winner).toBe(0);
    expect(state.winReason).toContain("Akatsuki-Versammlung");
  });

  it("auto-equips Star Dress on solo Fairy Tail Lucy and activates Taurus/Leo Star Dress forms", () => {
    const state = setupStartedGame();
    advanceToTurn1Main(state);
    state.turnNumber = 2;

    const lucy = CARD_BY_NAME.get("lucy")!;
    const starDress = CARD_BY_NAME.get("star dress")!;
    const taurus = CARD_BY_NAME.get("schlüssel: taurus")!;
    const leo = CARD_BY_NAME.get("schlüssel: leo")!;

    state.players[0].chosenAttributes = ["Licht", "Feuer"];
    state.players[0].handM.push({ instanceId: "lucy-1", cardId: lucy.id, owner: 0 });
    state.players[0].equipDeck.push({ instanceId: "sd-1", cardId: starDress.id, owner: 0 });
    state.players[0].handA.push({ instanceId: "key-taurus", cardId: taurus.id, owner: 0 });
    state.players[0].handA.push({ instanceId: "key-leo", cardId: leo.id, owner: 0 });
    state.players[1].characters[0] = makeBoardChar(state, 1, "Natsu", "opp-natsu");

    // Summon Lucy alone -> triggers STAR_DRESS_AUTO_EQUIP choice!
    expect(
      applyAction(state, 0, {
        type: "SUMMON_CHARACTER",
        instanceId: "lucy-1",
        zoneIndex: 0,
        useFreeSummon: true,
      }).ok
    ).toBe(true);
    expect(state.pendingChoice?.kind).toBe("STAR_DRESS_AUTO_EQUIP");
    expect(
      applyAction(state, 0, {
        type: "RESOLVE_CHOICE",
        choiceId: state.pendingChoice!.id,
        optionId: "YES",
      }).ok
    ).toBe(true);
    expect(state.players[0].characters[0]?.equips.some((e) => e.cardId === starDress.id)).toBe(true);
    applyAction(state, 1, { type: "PASS_PRIORITY" });

    // Play Schlüssel: Taurus -> 40 DMG to Natsu + Lucy gains Star Dress Taurus (extra move Erdwelle!)
    expect(
      applyAction(state, 0, {
        type: "PLAY_ITEM",
        instanceId: "key-taurus",
        fromHand: "A",
        targetSeat: 1,
        targetZone: 0,
      }).ok
    ).toBe(true);
    applyAction(state, 1, { type: "PASS_PRIORITY" });
    applyAction(state, 0, { type: "PASS_PRIORITY" });

    expect(state.players[1].characters[0]?.currentHp).toBe(50);
    expect(state.players[0].characters[0]?.starDressForm).toBe("Taurus");
    expect(state.players[0].characters[0]?.extraMoves.some((m) => m.name === "Erdwelle")).toBe(true);

    // Play Schlüssel: Leo -> overwrites Star Dress to Leo (+10 DMG on Lucy-Kick, Erdwelle removed)
    expect(
      applyAction(state, 0, {
        type: "PLAY_ITEM",
        instanceId: "key-leo",
        fromHand: "A",
        targetSeat: 1,
        targetZone: 0,
      }).ok
    ).toBe(true);
    applyAction(state, 1, { type: "PASS_PRIORITY" });
    applyAction(state, 0, { type: "PASS_PRIORITY" });
    expect(state.players[0].characters[0]?.starDressForm).toBe("Leo");
    expect(state.players[0].characters[0]?.extraMoves.length).toBe(0);
  });

  it("enforces Hidan Yashin (cursed enemy mirrors damage & Hidan is indestructible while cursed)", () => {
    const state = setupStartedGame();
    advanceToTurn1Main(state);
    state.turnNumber = 2;

    state.players[0].characters[0] = makeBoardChar(state, 0, "Hidan", "hidan-b");
    state.players[1].characters[0] = makeBoardChar(state, 1, "Natsu", "natsu-b"); // 90 HP

    // Battle Phase: Hidan hits Natsu with Sensenhieb (30 dmg -> 60 HP), then next battle uses Fluch
    applyAction(state, 0, { type: "ADVANCE_PHASE", targetPhase: "BATTLE" });
    applyAction(state, 1, { type: "PASS_PRIORITY" });
    expect(
      applyAction(state, 0, { type: "USE_MOVE", charZone: 0, moveIndex: 0, targetSeat: 1, targetZone: 0 }).ok
    ).toBe(true);
    applyAction(state, 1, { type: "PASS_PRIORITY" });
    applyAction(state, 0, { type: "PASS_PRIORITY" });
    expect(state.players[1].characters[0]?.currentHp).toBe(60);
    expect(state.players[0].characters[0]?.hidanLastAttackedId).toBe("natsu-b");

    // Reset Hidan's moved flag for test and use Fluch (moveIndex 1)
    state.players[0].characters[0]!.movedThisTurn = false;
    state.players[0].characters[0]!.movesUsedThisTurn = 0;
    expect(
      applyAction(state, 0, { type: "USE_MOVE", charZone: 0, moveIndex: 1, targetSeat: 1, targetZone: 0 }).ok
    ).toBe(true);
    applyAction(state, 1, { type: "PASS_PRIORITY" });
    applyAction(state, 0, { type: "PASS_PRIORITY" });
    expect(state.players[1].characters[0]?.cursedByHidanId).toBe("hidan-b");

    // Now end turn -> Player 1 attacks Hidan for 40 dmg: Hidan mirrors 40 dmg onto cursed Natsu (60 -> 20 HP)!
    applyAction(state, 0, { type: "ADVANCE_PHASE", targetPhase: "END" });
    applyAction(state, 1, { type: "PASS_PRIORITY" }); // Turn 3 (Player 1)
    applyAction(state, 1, { type: "DRAW_PHASE_CARDS" });
    applyAction(state, 0, { type: "PASS_PRIORITY" }); // Main
    applyAction(state, 1, { type: "ADVANCE_PHASE", targetPhase: "BATTLE" });
    applyAction(state, 0, { type: "PASS_PRIORITY" });

    // Lower Hidan to 20 HP first so 40 dmg would normally kill him -> Yashin keeps him alive & mirrors 40 dmg to Natsu!
    state.players[0].characters[0]!.currentHp = 20;
    expect(
      applyAction(state, 1, { type: "USE_MOVE", charZone: 0, moveIndex: 1, targetSeat: 0, targetZone: 0 }).ok
    ).toBe(true);
    applyAction(state, 0, { type: "PASS_PRIORITY" });
    applyAction(state, 1, { type: "PASS_PRIORITY" });

    expect(state.players[0].characters[0]).not.toBeNull(); // Hidan survived thanks to Yashin!
    expect(state.players[1].characters[0]?.currentHp).toBe(20); // 60 - 40 mirrored!
  });

  it("handles Uravity touch/release damage, Chrollo Skill Hunter steal+lock, and Kopfgeld +2 draw", () => {
    const state = setupStartedGame();
    advanceToTurn1Main(state);
    state.turnNumber = 2;

    state.players[0].characters[0] = makeBoardChar(state, 0, "Uravity", "urav-1");
    state.players[0].characters[1] = makeBoardChar(state, 0, "Chrollo", "chrollo-1");
    state.players[1].characters[0] = makeBoardChar(state, 1, "Natsu", "natsu-target");
    state.players[1].characters[0]!.bountyMarked = true; // Simulate Kopfgeld mark

    // Turn 2: Uravity touches Natsu with Sanfte Berührung (moveIndex 0)
    applyAction(state, 0, { type: "ADVANCE_PHASE", targetPhase: "BATTLE" });
    applyAction(state, 1, { type: "PASS_PRIORITY" });
    expect(
      applyAction(state, 0, { type: "USE_MOVE", charZone: 0, moveIndex: 0, targetSeat: 1, targetZone: 0 }).ok
    ).toBe(true);
    applyAction(state, 1, { type: "PASS_PRIORITY" });
    applyAction(state, 0, { type: "PASS_PRIORITY" });
    expect(state.players[1].characters[0]?.uravityTouchedTurn).toBe(2);

    // Advance turn counter to 6 (4 turns elapsed -> 40 DMG on Aufhebung!)
    state.turnNumber = 6;
    expect(applyAction(state, 0, { type: "ACTIVATE_ABILITY", charZone: 0 }).ok).toBe(true);
    applyAction(state, 1, { type: "PASS_PRIORITY" });
    applyAction(state, 0, { type: "PASS_PRIORITY" });
    expect(state.players[1].characters[0]?.currentHp).toBe(50); // 90 - 40!

    // Chrollo activates Skill Hunter -> steals Uravity's Sanfte Berührung & locks it on Uravity!
    expect(applyAction(state, 0, { type: "ACTIVATE_ABILITY", charZone: 1 }).ok).toBe(true);
    applyAction(state, 1, { type: "PASS_PRIORITY" });
    applyAction(state, 0, { type: "PASS_PRIORITY" });
    expect(state.pendingChoice?.kind).toBe("CHROLLO_STEAL_MOVE");
    expect(
      applyAction(state, 0, {
        type: "RESOLVE_CHOICE",
        choiceId: state.pendingChoice!.id,
        optionId: "urav-1:0",
      }).ok
    ).toBe(true);
    expect(state.players[0].characters[1]?.extraMoves.length).toBe(1);
    expect(state.players[0].characters[0]?.lockedMoveIndices).toContain(0);

    // Destroying bounty-marked Natsu lets Player 0 draw 2 cards!
    const prevHand = state.players[0].handM.length;
    applyAction(state, 0, {
      type: "SANDBOX_DESTROY",
      targetSeat: 1,
      zoneKind: "character",
      zoneIndex: 0,
    });
    expect(state.players[0].handM.length).toBe(prevHand + 2);
  });

  it("runs Momobami automatic double dice roll in Draw-Phase", () => {
    const state = setupStartedGame();
    advanceToTurn1Main(state);
    state.players[0].characters[0] = makeBoardChar(state, 0, "Momobami", "momo-1");

    // End Turn 1 -> Turn 2 Draw-Phase runs Momobami dice on draw with fixedRng(0.2):
    // Math.floor(0.2 * 6) + 1 = 2 (even => owner seat 0), d2 = 2 (even => +1 LP)!
    applyAction(state, 0, { type: "ADVANCE_PHASE", targetPhase: "END" }, fixedRng(0.2));
    applyAction(state, 1, { type: "PASS_PRIORITY" }, fixedRng(0.2));
    applyAction(state, 1, { type: "DRAW_PHASE_CARDS" }, fixedRng(0.2));
    expect(state.players[0].lp).toBe(7);
  });

  it("lets starter draw manually in hotseat mode and then skips empty Draw reaction window straight to Main Phase", () => {
    const state = createInitialGameState("HOT01", "hotseat", 1);
    applyAction(state, 0, { type: "SET_DECK", deck: STARTER_DECKS[0], playerName: "Alice" });
    applyAction(state, 1, { type: "SET_DECK", deck: STARTER_DECKS[1], playerName: "Bob" });
    applyAction(state, 0, { type: "SET_READY", ready: true }, fixedRng(0.2));
    applyAction(state, 1, { type: "SET_READY", ready: true }, fixedRng(0.2));
    applyAction(state, 0, { type: "MULLIGAN", keep: true }, fixedRng(0.2));
    applyAction(state, 1, { type: "MULLIGAN", keep: true }, fixedRng(0.2));
    applyAction(state, state.starterChooserSeat, { type: "CHOOSE_STARTER", firstSeat: 0 });
    applyAction(state, 0, { type: "PICK_ATTRIBUTES", attributes: ["Feuer", "Wasser"] });
    applyAction(state, 1, { type: "PICK_ATTRIBUTES", attributes: ["Kampf", "Dunkel"] });

    // Starter (seat 0) is prompted to manually draw first (no flip to opponent!)
    expect(state.turnNumber).toBe(1);
    expect(state.phase).toBe("DRAW");
    expect(state.drawStepCompleted).toBe(false);
    expect(state.prioritySeat).toBe(0);

    // Clicking deck draws Turn 1 card and auto-skips empty opponent Draw reaction window -> straight to MAIN!
    expect(applyAction(state, 0, { type: "DRAW_PHASE_CARDS" }).ok).toBe(true);
    expect(state.phase).toBe("MAIN");
    expect(state.activeSeat).toBe(0);
    expect(state.prioritySeat).toBe(0);
  });

  it("hides both hands, decks, and private choices from spectators by default, with per-player opt-in", () => {
    const state = setupStartedGame();
    advanceToTurn1Main(state);

    // Open a private choice for Player 0 (Zeitsprung)
    const zeit = CARD_BY_NAME.get("zeitsprung")!;
    state.players[0].handM.push({ instanceId: "spec-z", cardId: zeit.id, owner: 0 });
    applyAction(state, 0, { type: "PLAY_ITEM", instanceId: "spec-z", fromHand: "M" });
    applyAction(state, 1, { type: "PASS_PRIORITY" });
    applyAction(state, 0, { type: "PASS_PRIORITY" });

    // Fair-Play default: spectator sees neither hand, neither deck, and no private choice options!
    const specView = getClientView(state, "SPECTATOR", 2);
    expect(specView.viewerRole).toBe("spectator");
    expect(specView.spectatorCount).toBe(2);
    expect(specView.players[0].handM).toBeNull();
    expect(specView.players[1].handM).toBeNull();
    expect(specView.players[0].mainDeck).toBeNull();
    expect(specView.players[1].mainDeck).toBeNull();
    expect(specView.pendingChoice).toBeNull();
    expect(specView.pendingChoiceWaiting?.title).toContain("Zeitsprung");

    // Player 0 opts in to show their hand to spectators -> only Player 0's hand becomes visible, decks stay hidden!
    expect(applyAction(state, 0, { type: "SET_SPECTATOR_HAND", allow: true }).ok).toBe(true);
    const optInView = getClientView(state, "SPECTATOR", 2);
    expect(optInView.players[0].handM).not.toBeNull();
    expect(optInView.players[1].handM).toBeNull();
    expect(optInView.players[0].mainDeck).toBeNull();
  });
});

describe("v0.4.0 Playtest Bugfix Regression Suite (24 fixes)", () => {
  it("#2 & #23: rejects activating passive abilities and keeps Eraserhead-disabled abilities locked while Shutdown is active", () => {
    const state = setupStartedGame();
    advanceToTurn1Main(state);

    state.players[0].characters[0] = makeBoardChar(state, 0, "Leone", "leo-p");
    // Passive ability cannot be manually activated (#2)
    const passiveRes = applyAction(state, 0, { type: "ACTIVATE_ABILITY", charZone: 0 });
    expect(passiveRes.ok).toBe(false);

    // Eraserhead disables Leone's ability until turn 2, while Shutdown stays on board (#23)
    const shutdown = CARD_BY_NAME.get("shutdown")!;
    state.players[0].characters[0]!.abilityDisabled = true;
    state.players[0].characters[0]!.abilityDisabledUntilTurn = 1;
    state.players[1].items[0] = {
      instanceId: "sd-1",
      cardId: shutdown.id,
      owner: 1,
      itemType: "Perma",
      counters: 0,
      interactedThisTurn: false,
    };

    // Advance into Turn 2 -> normally expires at >1, but Shutdown keeps it disabled!
    applyAction(state, 0, { type: "ADVANCE_PHASE", targetPhase: "END" });
    applyAction(state, 1, { type: "PASS_PRIORITY" });
    expect(state.turnNumber).toBe(2);
    expect(state.players[0].characters[0]?.abilityDisabled).toBe(true);

    // Destroy Shutdown -> Leone's expired ability immediately reactivates!
    applyAction(state, 0, {
      type: "SANDBOX_DESTROY",
      targetSeat: 1,
      zoneKind: "item",
      zoneIndex: 0,
    });
    expect(state.players[0].characters[0]?.abilityDisabled).toBe(false);
  });

  it("#3 & #4: hides opponent deck name online and sorts own deck alphabetically without revealing draw order", () => {
    const state = setupStartedGame();
    const view0 = getClientView(state, 0);
    expect(view0.players[0].deckName).toBe(STARTER_DECKS[0].name);
    expect(view0.players[1].deckName).toBe(""); // Hidden online (#3)

    const deckNames = (view0.players[0].mainDeck ?? []).map((c) => CARD_CATALOG.characters.find((x) => x.id === c.cardId)?.name ?? CARD_CATALOG.items.find((x) => x.id === c.cardId)?.name ?? "");
    const sorted = [...deckNames].sort((a, b) => a.localeCompare(b, "de"));
    expect(deckNames).toEqual(sorted); // Alphabetical order (#4)
  });

  it("#5, #9 & #19: places Equips in Item-Zones first (destroyed with char), prompts target for Items, and lets Verschrotten target own items", () => {
    const state = setupStartedGame();
    advanceToTurn1Main(state);

    state.players[0].characters[0] = makeBoardChar(state, 0, "Natsu", "n-eq");
    const redirect = CARD_BY_NAME.get("redirect")!;
    state.players[0].handA.push({ instanceId: "red-1", cardId: redirect.id, owner: 0 });

    // Place Redirect into Item-Zone 2 first (#5) -> opens EQUIP_TARGET modal
    expect(applyAction(state, 0, { type: "PLAY_ITEM", instanceId: "red-1", fromHand: "A", itemZone: 1 }).ok).toBe(true);
    expect(state.pendingChoice?.kind).toBe("EQUIP_TARGET");
    expect(
      applyAction(state, 0, { type: "RESOLVE_CHOICE", choiceId: state.pendingChoice!.id, optionId: "0" }).ok
    ).toBe(true);
    applyAction(state, 1, { type: "PASS_PRIORITY" });
    applyAction(state, 0, { type: "PASS_PRIORITY" });

    expect(state.players[0].items[1]?.equippedToInstanceId).toBe("n-eq");
    expect(state.players[0].characters[0]?.equips.length).toBe(1);

    // Verschrotten (Equip on ally in Zone 1) triggers on kill and can target own Item-Zone 2 ("0:1") (#19)!
    state.players[0].characters[1] = makeBoardChar(state, 0, "Leone", "leo-v");
    const vers = CARD_BY_NAME.get("verschrotten")!;
    state.players[0].handA.push({ instanceId: "vers-1", cardId: vers.id, owner: 0 });
    expect(applyAction(state, 0, { type: "PLAY_ITEM", instanceId: "vers-1", fromHand: "A", itemZone: 0 }).ok).toBe(true);
    expect(state.pendingChoice?.kind).toBe("EQUIP_TARGET");
    applyAction(state, 0, { type: "RESOLVE_CHOICE", choiceId: state.pendingChoice!.id, optionId: "1" });
    applyAction(state, 1, { type: "PASS_PRIORITY" });
    applyAction(state, 0, { type: "PASS_PRIORITY" });

    // Leone destroys a 10-HP enemy char in Battle -> Verschrotten modal offers own Item-Zone 2 ("0:1")!
    state.turnNumber = 2;
    state.players[1].characters[0] = makeBoardChar(state, 1, "Natsu", "opp-v");
    state.players[1].characters[0]!.currentHp = 10;
    applyAction(state, 0, { type: "ADVANCE_PHASE", targetPhase: "BATTLE" });
    applyAction(state, 1, { type: "PASS_PRIORITY" });
    expect(
      applyAction(state, 0, { type: "USE_MOVE", charZone: 1, moveIndex: 0, targetSeat: 1, targetZone: 0 }).ok
    ).toBe(true);
    applyAction(state, 1, { type: "PASS_PRIORITY" });
    applyAction(state, 0, { type: "PASS_PRIORITY" });
    expect(state.pendingChoice?.kind).toBe("VERSCHROTTEN_TARGET");
    expect(state.pendingChoice?.options.some((o) => o.id === "0:1")).toBe(true);
    applyAction(state, 0, { type: "RESOLVE_CHOICE", choiceId: state.pendingChoice!.id, optionId: "0:1" });
    expect(state.players[0].items[1]).toBeNull();
    expect(state.players[0].characters[0]?.equips.length).toBe(0); // Redirect destroyed & detached!
  });

  it("#7 & #8: Leone heals on round end (not summon turn) and Toge self-destructs at 4 counters (including Sleep)", () => {
    const state = setupStartedGame();
    advanceToTurn1Main(state);

    // Summon Leone on turn 1 with 50/80 HP -> should NOT heal at end of turn 1!
    state.players[0].characters[0] = makeBoardChar(state, 0, "Leone", "leo-7");
    state.players[0].characters[0]!.currentHp = 50;
    applyAction(state, 0, { type: "ADVANCE_PHASE", targetPhase: "END" });
    expect(state.players[0].characters[0]?.currentHp).toBe(50);

    // Advance to Turn 2 (Player 1) and end Turn 2 -> Leone heals +20 HP (50 -> 70)!
    applyAction(state, 1, { type: "PASS_PRIORITY" });
    applyAction(state, 1, { type: "DRAW_PHASE_CARDS" });
    applyAction(state, 0, { type: "PASS_PRIORITY" });
    applyAction(state, 1, { type: "ADVANCE_PHASE", targetPhase: "END" });
    expect(state.players[0].characters[0]?.currentHp).toBe(70);

    // Toge reaches 4 counters via Sleep (+1 move +1 Sleep = +2 from 2 -> 4) -> immediately destroyed (#8)!
    applyAction(state, 0, { type: "PASS_PRIORITY" }); // Turn 3 (Player 0)
    applyAction(state, 0, { type: "DRAW_PHASE_CARDS" });
    applyAction(state, 1, { type: "PASS_PRIORITY" });
    state.players[0].characters[1] = makeBoardChar(state, 0, "Toge", "toge-8");
    state.players[0].characters[1]!.counters = 2;
    state.players[1].characters[0] = makeBoardChar(state, 1, "Natsu", "n-8");

    applyAction(state, 0, { type: "ADVANCE_PHASE", targetPhase: "BATTLE" });
    applyAction(state, 1, { type: "PASS_PRIORITY" });
    expect(
      applyAction(state, 0, { type: "USE_MOVE", charZone: 1, moveIndex: 1, targetSeat: 1, targetZone: 0 }).ok
    ).toBe(true);
    applyAction(state, 1, { type: "PASS_PRIORITY" });
    applyAction(state, 0, { type: "PASS_PRIORITY" });
    expect(state.players[0].characters[1]).toBeNull();
  });

  it("#11, #12 & #13: Sekke shield self-only + 10 DMG reflect, Gesperrt blocks HP summon payment, Death Note blocks Edo Tensei", () => {
    const state = setupStartedGame();
    advanceToTurn1Main(state);
    state.turnNumber = 2;

    // #12 Gesperrt blocks paying HP for summoning
    state.players[0].characters[0] = makeBoardChar(state, 0, "Natsu", "n-lock");
    state.players[0].characters[0]!.statuses.push("Gesperrt");
    const bigChar = CARD_BY_NAME.get("natsu")!;
    state.players[0].handM.push({ instanceId: "n-big", cardId: bigChar.id, owner: 0 });
    const payRes = applyAction(state, 0, {
      type: "SUMMON_CHARACTER",
      instanceId: "n-big",
      zoneIndex: 1,
      useFreeSummon: false,
      hpPayments: [{ zoneIndex: 0, amount: 30 }],
    });
    expect(payRes.ok).toBe(false);

    // #13 Death Note blocks indirect Edo Tensei summon
    state.players[0].cannotSummonThisTurn = true;
    const edo = CARD_BY_NAME.get("edo tensei")!;
    state.players[0].graveyard.push({ instanceId: "g-n", cardId: bigChar.id, owner: 0 });
    state.players[0].handM.push({ instanceId: "edo-dn", cardId: edo.id, owner: 0 });
    expect(applyAction(state, 0, { type: "PLAY_ITEM", instanceId: "edo-dn", fromHand: "M" }).ok).toBe(false);
    state.players[0].cannotSummonThisTurn = false;

    // #11 Sekke shield only targets Sekke and deals 10 DMG back when broken
    state.players[0].characters[0] = makeBoardChar(state, 0, "Sekke", "sekke-11");
    state.players[0].characters[1] = makeBoardChar(state, 0, "Natsu", "ally-11");
    state.players[1].characters[0] = makeBoardChar(state, 1, "Natsu", "opp-11"); // 90 HP

    applyAction(state, 0, { type: "ADVANCE_PHASE", targetPhase: "BATTLE" });
    applyAction(state, 1, { type: "PASS_PRIORITY" });
    // Cannot target ally with Sekke Magnum Cannon Ball
    expect(
      applyAction(state, 0, { type: "USE_MOVE", charZone: 0, moveIndex: 1, targetSeat: 0, targetZone: 1 }).ok
    ).toBe(false);
    // Targeting self works
    expect(
      applyAction(state, 0, { type: "USE_MOVE", charZone: 0, moveIndex: 1, targetSeat: 0, targetZone: 0 }).ok
    ).toBe(true);
    applyAction(state, 1, { type: "PASS_PRIORITY" });
    applyAction(state, 0, { type: "PASS_PRIORITY" });
    expect(state.players[0].characters[0]?.shields).toBe(1);

    // Opponent attacks Sekke -> shield blocks & reflects 10 DMG to attacker (90 -> 80 HP)!
    state.players[0].handM = state.players[0].handM.slice(0, 4); // Avoid End-Phase hand-limit pause
    applyAction(state, 0, { type: "ADVANCE_PHASE", targetPhase: "END" });
    applyAction(state, 1, { type: "PASS_PRIORITY" });
    applyAction(state, 1, { type: "DRAW_PHASE_CARDS" });
    applyAction(state, 0, { type: "PASS_PRIORITY" });
    applyAction(state, 1, { type: "ADVANCE_PHASE", targetPhase: "BATTLE" });
    applyAction(state, 0, { type: "PASS_PRIORITY" });
    expect(
      applyAction(state, 1, { type: "USE_MOVE", charZone: 0, moveIndex: 0, targetSeat: 0, targetZone: 0 }).ok
    ).toBe(true);
    applyAction(state, 0, { type: "PASS_PRIORITY" });
    applyAction(state, 1, { type: "PASS_PRIORITY" });
    expect(state.players[0].characters[0]?.shields).toBe(0);
    expect(state.players[1].characters[0]?.currentHp).toBe(80);
  });

  it("#14, #15, #16, #17, #20, #21 & #24: Chelsea named-effect, Gildenkrieg, Einseitiger Kampf, Noelle stacking+dynamic Valkyrie, Leorio, Sasuke Enton", () => {
    const state = setupStartedGame();
    advanceToTurn1Main(state);
    state.turnNumber = 2;

    // #14 Chelsea triggers named-character effect on Meer (Juvia is Unangreifbar under Meer -> Chelsea too!)
    state.players[0].characters[0] = makeBoardChar(state, 0, "Chelsea", "chel-14");
    state.players[1].characters[0] = makeBoardChar(state, 1, "Natsu", "opp-14");
    const meer = CARD_BY_NAME.get("meer")!;
    state.players[0].handM.push({ instanceId: "meer-14", cardId: meer.id, owner: 0 });
    applyAction(state, 0, { type: "PLAY_ITEM", instanceId: "meer-14", fromHand: "M", itemZone: 0 });
    applyAction(state, 1, { type: "PASS_PRIORITY" });
    applyAction(state, 0, { type: "PASS_PRIORITY" });
    // Verify Chelsea counts as Juvia under Meer (so Player 1's direct attack check sees Chelsea as untargetable!)
    expect(
      applyAction(state, 0, {
        type: "PLAY_ITEM",
        instanceId: "nonexistent",
        fromHand: "M",
      }).ok
    ).toBe(false);
    // Test directly via opponent trying to attack Chelsea on their turn:
    state.players[0].handM = state.players[0].handM.slice(0, 4);
    applyAction(state, 0, { type: "ADVANCE_PHASE", targetPhase: "END" });
    applyAction(state, 1, { type: "PASS_PRIORITY" });
    applyAction(state, 1, { type: "DRAW_PHASE_CARDS" });
    applyAction(state, 0, { type: "PASS_PRIORITY" });
    applyAction(state, 1, { type: "ADVANCE_PHASE", targetPhase: "BATTLE" });
    applyAction(state, 0, { type: "PASS_PRIORITY" });
    // Natsu cannot target Chelsea while Meer is active because Gaea Foundation makes Chelsea count as Juvia!
    expect(
      applyAction(state, 1, { type: "USE_MOVE", charZone: 0, moveIndex: 0, targetSeat: 0, targetZone: 0 }).ok
    ).toBe(false);
    // Return to Player 0's Main Phase
    applyAction(state, 1, { type: "ADVANCE_PHASE", targetPhase: "END" });
    applyAction(state, 0, { type: "PASS_PRIORITY" });
    applyAction(state, 0, { type: "DRAW_PHASE_CARDS" });
    applyAction(state, 1, { type: "PASS_PRIORITY" });

    // #15 Gildenkrieg forces opponent with 2 attributes to choose 1 to keep and discards the other
    state.players[1].characters[0] = makeBoardChar(state, 1, "Natsu", "gk-n"); // Feuer
    state.players[1].characters[1] = makeBoardChar(state, 1, "Juvia", "gk-j"); // Wasser
    const gk = CARD_BY_NAME.get("gildenkrieg")!;
    state.players[0].handM.push({ instanceId: "gk-1", cardId: gk.id, owner: 0 });
    applyAction(state, 0, { type: "PLAY_ITEM", instanceId: "gk-1", fromHand: "M", itemZone: 1 });
    applyAction(state, 1, { type: "PASS_PRIORITY" });
    applyAction(state, 0, { type: "PASS_PRIORITY" });
    expect(state.pendingChoice?.kind).toBe("GILDENKRIEG_KEEP_ATTR");
    expect(state.pendingChoice?.seat).toBe(1);
    applyAction(state, 1, { type: "RESOLVE_CHOICE", choiceId: state.pendingChoice!.id, optionId: "Feuer" });
    expect(state.players[1].characters[0]).not.toBeNull();
    expect(state.players[1].characters[1]).toBeNull();

    // #16 Einseitiger Kampf opens choice and blocks chosen attribute from attacking
    const ek = CARD_BY_NAME.get("einseitiger kampf")!;
    state.players[0].handM.push({ instanceId: "ek-1", cardId: ek.id, owner: 0 });
    applyAction(state, 0, { type: "PLAY_ITEM", instanceId: "ek-1", fromHand: "M", itemZone: 2 });
    applyAction(state, 1, { type: "PASS_PRIORITY" });
    applyAction(state, 0, { type: "PASS_PRIORITY" });
    expect(state.pendingChoice?.kind).toBe("EINSEITIGER_KAMPF_ATTR");
    applyAction(state, 0, { type: "RESOLVE_CHOICE", choiceId: state.pendingChoice!.id, optionId: "Feuer" });
    expect(state.players[0].items[2]?.blockedAttribute).toBe("Feuer");
    expect(state.players[0].items[2]?.forcedAttribute).toBe("Wasser");

    // Clear items for next sub-checks
    state.players[0].items = [null, null, null];

    // #17 & #20 Noelle: 2 stacked Nest des Wasserdrachen + retroactive Valkyrie Dress => 2 * 20 = 40 DMG reduction!
    const noelle1 = makeBoardChar(state, 0, "Noelle", "noe-1");
    const noelle2 = makeBoardChar(state, 0, "Noelle", "noe-2");
    noelle1.timedEffects.push({ kind: "VALKYRIE_DRESS", expiresAfterTurn: 10 }); // Retroactive on noelle1!
    noelle1.timedEffects.push({ kind: "NEST_SHIELD", expiresAfterTurn: 10, sourceInstanceId: "noe-1" }); // 20 reduction
    noelle1.timedEffects.push({ kind: "NEST_SHIELD", expiresAfterTurn: 10, sourceInstanceId: "noe-2" }); // 10 reduction -> total 30!
    state.players[0].characters = [noelle1, noelle2, null, null];

    // #24 Sasuke Enton: can play Amaterasu from M-Deck onto a non-Feuer enemy!
    state.players[1].characters[0] = makeBoardChar(state, 1, "Leone", "opp-ama"); // Kampf (can be burned!)
    const sasuke = makeBoardChar(state, 0, "Sasuke", "sas-24");
    state.players[0].characters[2] = sasuke;
    const amaterasu = CARD_BY_NAME.get("amaterasu")!;
    state.players[0].mainDeck.push({ instanceId: "ama-24", cardId: amaterasu.id, owner: 0 });
    expect(applyAction(state, 0, { type: "ACTIVATE_ABILITY", charZone: 2 }).ok).toBe(true);
    applyAction(state, 1, { type: "PASS_PRIORITY" });
    applyAction(state, 0, { type: "PASS_PRIORITY" });
    expect(state.pendingChoice?.kind).toBe("SASUKE_ENTON_MODE");
    applyAction(state, 0, { type: "RESOLVE_CHOICE", choiceId: state.pendingChoice!.id, optionId: "PLAY_AMATERASU" });
    expect(state.pendingChoice?.kind).toBe("SASUKE_AMATERASU_TARGET");
    applyAction(state, 0, { type: "RESOLVE_CHOICE", choiceId: state.pendingChoice!.id, optionId: "1:0" });
    expect(state.players[1].characters[0]?.statuses).toContain("Verbrennung");
    expect(state.players[1].characters[0]?.notes).toContain("Amaterasu");

    // #21 Leorio: Travel adds counter; Faust at 2 counters deals -1 LP and resets counters!
    state.players[0].characters[3] = makeBoardChar(state, 0, "Leorio", "leo-21");
    applyAction(state, 0, { type: "ADVANCE_PHASE", targetPhase: "BATTLE" });
    applyAction(state, 1, { type: "PASS_PRIORITY" });

    // Travel (moveIndex 0) -> +1 counter
    expect(
      applyAction(state, 0, { type: "USE_MOVE", charZone: 3, moveIndex: 0, targetSeat: 0, targetZone: 3 }).ok
    ).toBe(true);
    applyAction(state, 1, { type: "PASS_PRIORITY" });
    applyAction(state, 0, { type: "PASS_PRIORITY" });
    expect(state.players[0].characters[3]?.counters).toBe(1);

    // Give 2nd counter and fire Faust (moveIndex 1) -> opponent loses 1 LP & counters reset to 0!
    state.players[0].characters[3]!.counters = 2;
    state.players[0].characters[3]!.movedThisTurn = false;
    state.players[0].characters[3]!.movesUsedThisTurn = 0;
    const oppLpBefore = state.players[1].lp;
    expect(
      applyAction(state, 0, { type: "USE_MOVE", charZone: 3, moveIndex: 1, targetSeat: 0, targetZone: 3 }).ok
    ).toBe(true);
    applyAction(state, 1, { type: "PASS_PRIORITY" });
    applyAction(state, 0, { type: "PASS_PRIORITY" });
    expect(state.players[1].lp).toBe(oppLpBefore - 1);
    expect(state.players[0].characters[3]?.counters).toBe(0);
  });
});

describe("v0.4.2 Complete Active Character Abilities Suite", () => {
  it("Rock Lee Tor des Todes destroys target & Rock Lee (bouncing Rock Lee if Reinkarnationsgürtel equipped), and Omote Renge blocks enemy ability reaction", () => {
    const state = setupStartedGame();
    advanceToTurn1Main(state);
    state.turnNumber = 2;

    const belt = CARD_BY_NAME.get("reinkarnationsgürtel")!;
    state.players[0].characters[0] = makeBoardChar(state, 0, "Rock Lee", "rl-1");
    state.players[0].characters[0]!.equips.push({ instanceId: "belt-1", cardId: belt.id, owner: 0 });
    state.players[0].items[0] = {
      instanceId: "belt-1",
      cardId: belt.id,
      owner: 0,
      itemType: "Equip",
      counters: 0,
      interactedThisTurn: false,
      equippedToInstanceId: "rl-1",
    };
    state.players[1].characters[0] = makeBoardChar(state, 1, "Juvia", "juv-rl");

    // Cannot use Tor des Todes in MAIN phase
    expect(applyAction(state, 0, { type: "ACTIVATE_ABILITY", charZone: 0 }).ok).toBe(false);

    // Enter BATTLE phase -> activate Tor des Todes -> pick Juvia -> Juvia destroyed, Rock Lee bounced to hand by Reinkarnationsgürtel!
    applyAction(state, 0, { type: "ADVANCE_PHASE", targetPhase: "BATTLE" });
    applyAction(state, 1, { type: "PASS_PRIORITY" });
    expect(applyAction(state, 0, { type: "ACTIVATE_ABILITY", charZone: 0 }).ok).toBe(true);
    applyAction(state, 1, { type: "PASS_PRIORITY" });
    applyAction(state, 0, { type: "PASS_PRIORITY" });
    expect(state.pendingChoice?.kind).toBe("ROCK_LEE_TARGET");
    expect(
      applyAction(state, 0, { type: "RESOLVE_CHOICE", choiceId: state.pendingChoice!.id, optionId: "1:0" }).ok
    ).toBe(true);
    expect(state.players[1].characters[0]).toBeNull(); // Juvia destroyed!
    expect(state.players[0].characters[0]).toBeNull(); // Rock Lee left board...
    expect(state.players[0].handM.some((c) => c.instanceId === "rl-1")).toBe(true); // ...bounced to hand by Reinkarnationsgürtel!

    // Omote Renge blocks opponent's ability activation in reaction (e.g. Kakashi Kamui)!
    state.players[0].characters[1] = makeBoardChar(state, 0, "Rock Lee", "rl-2");
    state.players[1].characters[0] = makeBoardChar(state, 1, "Kakashi", "kak-rl");
    expect(
      applyAction(state, 0, { type: "USE_MOVE", charZone: 1, moveIndex: 0, targetSeat: 1, targetZone: 0 }).ok
    ).toBe(true);
    // Kakashi cannot activate Kamui in reaction to Omote Renge!
    expect(applyAction(state, 1, { type: "ACTIVATE_ABILITY", charZone: 0 }).ok).toBe(false);
  });

  it("executes Bakugo, Reiju, Robin, Tonpa, Gauche, Kurapika, Takemichi, Gray modal, Franky modal, and rejects passive Naruto/Hidan activation", () => {
    const state = setupStartedGame();
    advanceToTurn1Main(state);
    state.turnNumber = 2;

    // Passive/auto characters cannot be manually activated
    state.players[0].characters[0] = makeBoardChar(state, 0, "Naruto", "nar-p");
    expect(applyAction(state, 0, { type: "ACTIVATE_ABILITY", charZone: 0 }).ok).toBe(false);

    // Reiju Pink Hornet: 10 Gift DMG + Vergiftung to all enemies
    state.players[0].characters[0] = makeBoardChar(state, 0, "Reiju", "rei-1");
    state.players[1].characters[0] = makeBoardChar(state, 1, "Leone", "leo-t1"); // 80 HP
    state.players[1].characters[1] = makeBoardChar(state, 1, "Juvia", "juv-t1"); // 80 HP
    expect(applyAction(state, 0, { type: "ACTIVATE_ABILITY", charZone: 0 }).ok).toBe(true);
    applyAction(state, 1, { type: "PASS_PRIORITY" });
    applyAction(state, 0, { type: "PASS_PRIORITY" });
    expect(state.players[1].characters[0]?.currentHp).toBe(70);
    expect(state.players[1].characters[0]?.statuses).toContain("Vergiftung");
    expect(state.players[1].characters[1]?.currentHp).toBe(70);
    expect(state.players[1].characters[1]?.statuses).toContain("Vergiftung");

    // Robin (own turn): locks all opponent characters until end of turn
    state.players[0].characters[1] = makeBoardChar(state, 0, "Robin", "rob-1");
    expect(applyAction(state, 0, { type: "ACTIVATE_ABILITY", charZone: 1 }).ok).toBe(true);
    applyAction(state, 1, { type: "PASS_PRIORITY" });
    applyAction(state, 0, { type: "PASS_PRIORITY" });
    expect(state.players[1].characters[0]?.statuses).toContain("Gesperrt");
    expect(state.players[1].characters[1]?.statuses).toContain("Gesperrt");

    // Tonpa Neulingsvernichter: bounces a char summoned this turn
    state.players[0].characters[2] = makeBoardChar(state, 0, "Tonpa", "ton-1");
    state.players[1].characters[1]!.summonedTurn = state.turnNumber;
    expect(applyAction(state, 0, { type: "ACTIVATE_ABILITY", charZone: 2 }).ok).toBe(true);
    applyAction(state, 1, { type: "PASS_PRIORITY" });
    applyAction(state, 0, { type: "PASS_PRIORITY" });
    expect(state.pendingChoice?.kind).toBe("TONPA_BOUNCE_TARGET");
    applyAction(state, 0, { type: "RESOLVE_CHOICE", choiceId: state.pendingChoice!.id, optionId: "1:1" });
    expect(state.players[1].characters[1]).toBeNull();

    // Takemichi Hinweise aus der Zukunft: peeks all top cards & shuffles chosen M-Decks (1x/round)
    state.players[0].characters[3] = makeBoardChar(state, 0, "Takemichi", "tak-1");
    expect(applyAction(state, 0, { type: "ACTIVATE_ABILITY", charZone: 3 }).ok).toBe(true);
    applyAction(state, 1, { type: "PASS_PRIORITY" });
    applyAction(state, 0, { type: "PASS_PRIORITY" });
    expect(state.pendingChoice?.kind).toBe("TAKEMICHI_PEEK");
    applyAction(state, 0, { type: "RESOLVE_CHOICE", choiceId: state.pendingChoice!.id, optionId: "BOTH" });
    // Cannot activate twice in the same round
    expect(applyAction(state, 0, { type: "ACTIVATE_ABILITY", charZone: 3 }).ok).toBe(false);

    // Gray modal target flow (UI button without pre-selected target) -> pays ';' cost after target pick!
    state.players[0].characters[0] = makeBoardChar(state, 0, "Gray", "gray-m");
    expect(applyAction(state, 0, { type: "ACTIVATE_ABILITY", charZone: 0 }).ok).toBe(true);
    expect(state.pendingChoice?.kind).toBe("GRAY_ICED_SHELL_TARGET");
    applyAction(state, 0, { type: "RESOLVE_CHOICE", choiceId: state.pendingChoice!.id, optionId: "1:0" });
    expect(state.players[0].characters[0]).toBeNull(); // Gray destroyed immediately as ';' cost!
    applyAction(state, 1, { type: "PASS_PRIORITY" });
    applyAction(state, 0, { type: "PASS_PRIORITY" });
    expect(state.players[1].characters[0]?.statuses).toContain("Vereisung");

    // Bakugo (2 counters in Battle Phase): destroys all opponent chars!
    state.players[0].characters[0] = makeBoardChar(state, 0, "Bakugo", "bak-1");
    state.players[0].characters[0]!.counters = 2;
    state.players[1].characters[1] = makeBoardChar(state, 1, "Natsu", "nat-bak");
    applyAction(state, 0, { type: "ADVANCE_PHASE", targetPhase: "BATTLE" });
    applyAction(state, 1, { type: "PASS_PRIORITY" });
    expect(applyAction(state, 0, { type: "ACTIVATE_ABILITY", charZone: 0 }).ok).toBe(true);
    expect(state.players[0].characters[0]?.counters).toBe(0);
    applyAction(state, 1, { type: "PASS_PRIORITY" });
    applyAction(state, 0, { type: "PASS_PRIORITY" });
    expect(state.players[1].characters[0]).toBeNull();
    expect(state.players[1].characters[1]).toBeNull();
  });

  it("Gauche Mirror Shift dodges an incoming attack on the chain and Kurapika Scarlet Eyes extends lock + adds +20 DMG", () => {
    const state = setupStartedGame();
    advanceToTurn1Main(state);
    state.turnNumber = 2;

    state.players[0].characters[0] = makeBoardChar(state, 0, "Natsu", "nat-g");
    state.players[1].characters[0] = makeBoardChar(state, 1, "Leone", "leo-g"); // 80 HP
    state.players[1].characters[1] = makeBoardChar(state, 1, "Gauche", "gau-1");

    // Player 0 attacks Leone in Zone 0 -> Player 1 chains Gauche Mirror Shift to move Leone to Zone 2 -> attack dodged!
    applyAction(state, 0, { type: "ADVANCE_PHASE", targetPhase: "BATTLE" });
    applyAction(state, 1, { type: "PASS_PRIORITY" });
    expect(
      applyAction(state, 0, { type: "USE_MOVE", charZone: 0, moveIndex: 0, targetSeat: 1, targetZone: 0 }).ok
    ).toBe(true);
    expect(applyAction(state, 1, { type: "ACTIVATE_ABILITY", charZone: 1 }).ok).toBe(true);
    applyAction(state, 0, { type: "PASS_PRIORITY" });
    applyAction(state, 1, { type: "PASS_PRIORITY" });
    expect(state.pendingChoice?.kind).toBe("GAUCHE_SHIFT_CHAR");
    applyAction(state, 1, { type: "RESOLVE_CHOICE", choiceId: state.pendingChoice!.id, optionId: "1:0" });
    expect(state.pendingChoice?.kind).toBe("GAUCHE_SHIFT_DEST");
    applyAction(state, 1, { type: "RESOLVE_CHOICE", choiceId: state.pendingChoice!.id, optionId: "2" });

    // Leone moved to Zone 2 AND took 0 damage (attack dodged)!
    expect(state.players[1].characters[0]).toBeNull();
    expect(state.players[1].characters[2]?.instanceId).toBe("leo-g");
    expect(state.players[1].characters[2]?.currentHp).toBe(80);

    // Kurapika Scarlet Eyes extends lock on affected enemy & boosts next Kettenangriff by +20!
    state.players[0].characters[1] = makeBoardChar(state, 0, "Kurapika", "kur-1");
    state.players[0].characters[1]!.kurapikaAttribute = "Kampf";
    state.players[1].characters[2]!.statuses.push("Gesperrt");
    state.players[1].characters[2]!.statusExpiries["Gesperrt"] = 3;
    expect(applyAction(state, 0, { type: "ACTIVATE_ABILITY", charZone: 1 }).ok).toBe(true);
    applyAction(state, 1, { type: "PASS_PRIORITY" });
    applyAction(state, 0, { type: "PASS_PRIORITY" });
    expect(state.pendingChoice?.kind).toBe("KURAPIKA_SCARLET_TARGET");
    applyAction(state, 0, { type: "RESOLVE_CHOICE", choiceId: state.pendingChoice!.id, optionId: "1:2" });
    expect(state.players[1].characters[2]?.statusExpiries["Gesperrt"]).toBe(5);
    expect(state.players[0].characters[1]?.timedEffects.some((e) => e.kind === "KURAPIKA_SCARLET_BONUS")).toBe(true);
  });
});

describe("v0.4.4 Bug Report Fixes (Black Slash, Charmy, Sanji Skywalk & Non-Attack Moves)", () => {
  it("Asta Black Slash only blocks magic attacks (does NOT apply Gesperrt so Noelle can still use Nest des Wasserdrachen)", () => {
    const state = setupStartedGame();
    advanceToTurn1Main(state);
    state.turnNumber = 2;

    state.players[0].characters[0] = makeBoardChar(state, 0, "Asta", "asta-44");
    state.players[1].characters[0] = makeBoardChar(state, 1, "Noelle", "noelle-44");

    applyAction(state, 0, { type: "ADVANCE_PHASE", targetPhase: "BATTLE" });
    applyAction(state, 1, { type: "PASS_PRIORITY" });
    expect(
      applyAction(state, 0, { type: "USE_MOVE", charZone: 0, moveIndex: 1, targetSeat: 1, targetZone: 0 }).ok
    ).toBe(true);
    applyAction(state, 1, { type: "PASS_PRIORITY" });
    applyAction(state, 0, { type: "PASS_PRIORITY" });

    // Noelle is NOT Gesperrt, ONLY magicAttacksBlockedUntilTurn is set!
    expect(state.players[1].characters[0]?.statuses).not.toContain("Gesperrt");
    expect(state.players[1].characters[0]?.magicAttacksBlockedUntilTurn).toBe(3);

    // Next turn (Player 1 Battle): Noelle CANNOT use Gebrüll des Wasserdrachen (magic attack), CAN use Nest des Wasserdrachen!
    applyAction(state, 0, { type: "ADVANCE_PHASE", targetPhase: "END" });
    applyAction(state, 1, { type: "PASS_PRIORITY" });
    applyAction(state, 1, { type: "DRAW_PHASE_CARDS" });
    applyAction(state, 0, { type: "PASS_PRIORITY" });
    applyAction(state, 1, { type: "ADVANCE_PHASE", targetPhase: "BATTLE" });
    applyAction(state, 0, { type: "PASS_PRIORITY" });

    expect(
      applyAction(state, 1, { type: "USE_MOVE", charZone: 0, moveIndex: 0, targetSeat: 0, targetZone: 0 }).ok
    ).toBe(false); // Magic attack blocked!
    expect(
      applyAction(state, 1, { type: "USE_MOVE", charZone: 0, moveIndex: 1, targetSeat: 1, targetZone: 0 }).ok
    ).toBe(true); // Nest des Wasserdrachen works!
  });

  it("Charmy Faustschlag des schlafenden Schafes does NOT apply Schlaf, and Sanji Skywalk grants Unangreifbar + 60 DMG Diable Jambe", () => {
    const state = setupStartedGame();
    advanceToTurn1Main(state);
    state.turnNumber = 2;

    state.players[0].characters[0] = makeBoardChar(state, 0, "Charmy", "charmy-44");
    state.players[0].characters[1] = makeBoardChar(state, 0, "Sanji", "sanji-44");
    state.players[1].characters[0] = makeBoardChar(state, 1, "Wendy", "wendy-44"); // 60 HP
    state.players[1].characters[1] = makeBoardChar(state, 1, "Yami", "yami-44"); // 100 HP

    applyAction(state, 0, { type: "ADVANCE_PHASE", targetPhase: "BATTLE" });
    applyAction(state, 1, { type: "PASS_PRIORITY" });

    // Charmy hits Wendy -> 40 DMG, NO Schlaf!
    expect(
      applyAction(state, 0, { type: "USE_MOVE", charZone: 0, moveIndex: 0, targetSeat: 1, targetZone: 0 }).ok
    ).toBe(true);
    applyAction(state, 1, { type: "PASS_PRIORITY" });
    applyAction(state, 0, { type: "PASS_PRIORITY" });
    expect(state.players[1].characters[0]?.currentHp).toBe(20);
    expect(state.players[1].characters[0]?.statuses).not.toContain("Schlaf");

    // Sanji uses Skywalk (moveIndex 1) -> becomes Unangreifbar!
    expect(
      applyAction(state, 0, { type: "USE_MOVE", charZone: 1, moveIndex: 1, targetSeat: 0, targetZone: 1 }).ok
    ).toBe(true);
    applyAction(state, 1, { type: "PASS_PRIORITY" });
    applyAction(state, 0, { type: "PASS_PRIORITY" });
    expect(state.players[0].characters[1]?.statuses).toContain("Unangreifbar");

    // Turn 3 (Player 1): Yami CANNOT attack Sanji with Dimensionsschnitt (not unstoppable)!
    applyAction(state, 0, { type: "ADVANCE_PHASE", targetPhase: "END" });
    applyAction(state, 1, { type: "PASS_PRIORITY" });
    applyAction(state, 1, { type: "DRAW_PHASE_CARDS" });
    applyAction(state, 0, { type: "PASS_PRIORITY" });
    applyAction(state, 1, { type: "ADVANCE_PHASE", targetPhase: "BATTLE" });
    applyAction(state, 0, { type: "PASS_PRIORITY" });
    expect(
      applyAction(state, 1, { type: "USE_MOVE", charZone: 1, moveIndex: 0, targetSeat: 0, targetZone: 1 }).ok
    ).toBe(false);

    // Turn 4 (Player 0): Sanji uses Diable Jambe (moveIndex 0) on Yami -> 60 DMG (100 -> 40 HP) & Unangreifbar ends!
    applyAction(state, 1, { type: "ADVANCE_PHASE", targetPhase: "END" });
    applyAction(state, 0, { type: "PASS_PRIORITY" });
    applyAction(state, 0, { type: "DRAW_PHASE_CARDS" });
    applyAction(state, 1, { type: "PASS_PRIORITY" });
    applyAction(state, 0, { type: "ADVANCE_PHASE", targetPhase: "BATTLE" });
    applyAction(state, 1, { type: "PASS_PRIORITY" });
    expect(
      applyAction(state, 0, { type: "USE_MOVE", charZone: 1, moveIndex: 0, targetSeat: 1, targetZone: 1 }).ok
    ).toBe(true);
    applyAction(state, 1, { type: "PASS_PRIORITY" });
    applyAction(state, 0, { type: "PASS_PRIORITY" });
    expect(state.players[1].characters[1]?.currentHp).toBe(40);
    expect(state.players[0].characters[1]?.statuses).not.toContain("Unangreifbar");
  });

  it("handles Charmy Bankett, Gauche Real Double, Bakugo Stun Grenade, and Robin Clutch", () => {
    const state = setupStartedGame();
    advanceToTurn1Main(state);
    state.turnNumber = 2;

    state.players[0].characters[0] = makeBoardChar(state, 0, "Charmy", "ch-b");
    state.players[0].characters[0]!.currentHp = 60;
    state.players[0].characters[1] = makeBoardChar(state, 0, "Gauche", "ga-b");
    state.players[0].characters[2] = makeBoardChar(state, 0, "Robin", "ro-b");
    state.players[1].characters[0] = makeBoardChar(state, 1, "Wendy", "we-b"); // Wind (magic!)
    state.players[1].characters[0]!.currentHp = 20; // <30 HP
    state.players[1].characters[1] = makeBoardChar(state, 1, "Leone", "le-b"); // 80 HP

    applyAction(state, 0, { type: "ADVANCE_PHASE", targetPhase: "BATTLE" });
    applyAction(state, 1, { type: "PASS_PRIORITY" });

    // Charmy Bankett destroys 20-HP Wendy (magic) -> heals Charmy +10 (60 -> 70) & queues +10 DMG!
    expect(
      applyAction(state, 0, { type: "USE_MOVE", charZone: 0, moveIndex: 1, targetSeat: 0, targetZone: 0 }).ok
    ).toBe(true);
    applyAction(state, 1, { type: "PASS_PRIORITY" });
    applyAction(state, 0, { type: "PASS_PRIORITY" });
    expect(state.players[1].characters[0]).toBeNull();
    expect(state.players[0].characters[0]?.currentHp).toBe(70);
    expect(state.players[0].characters[0]?.timedEffects.some((e) => e.kind === "CHARMY_BANQUET_BONUS")).toBe(true);

    // Gauche Real Double (moveIndex 1) -> +1 counter; Robin locks Leone via ability, then Clutch hits Leone for 30 DMG (80 -> 50)!
    expect(
      applyAction(state, 0, { type: "USE_MOVE", charZone: 1, moveIndex: 1, targetSeat: 0, targetZone: 1 }).ok
    ).toBe(true);
    applyAction(state, 1, { type: "PASS_PRIORITY" });
    applyAction(state, 0, { type: "PASS_PRIORITY" });
    expect(state.players[0].characters[1]?.counters).toBe(1);

    expect(applyAction(state, 0, { type: "ACTIVATE_ABILITY", charZone: 2 }).ok).toBe(true);
    applyAction(state, 1, { type: "PASS_PRIORITY" });
    applyAction(state, 0, { type: "PASS_PRIORITY" });
    expect(
      applyAction(state, 0, { type: "USE_MOVE", charZone: 2, moveIndex: 1, targetSeat: 0, targetZone: 2 }).ok
    ).toBe(true);
    applyAction(state, 1, { type: "PASS_PRIORITY" });
    applyAction(state, 0, { type: "PASS_PRIORITY" });
    expect(state.players[1].characters[1]?.currentHp).toBe(50);
  });

  it("RedRacer v0.6.10 fixes: Tenryu no Hoko blocks direct attacks & effect summons let player pick free zone", () => {
    const state = setupStartedGame();
    advanceToTurn1Main(state);

    // 1. Effect Summon ("Tor des gefallenen Engels"): when multiple zones are free, opens PICK_SUMMON_ZONE!
    const tor = CARD_BY_NAME.get("tor des gefallenen engels")!;
    const noelle = CARD_BY_NAME.get("noelle")!; // Wasser (matches chosen attributes in setupStartedGame)
    state.players[0].handM.push({ instanceId: "tor-610", cardId: tor.id, owner: 0 });
    state.players[0].mainDeck.push({ instanceId: "noelle-610", cardId: noelle.id, owner: 0 });

    expect(
      applyAction(state, 0, { type: "PLAY_ITEM", instanceId: "tor-610", fromHand: "M", itemZone: 0 }).ok
    ).toBe(true);
    applyAction(state, 1, { type: "PASS_PRIORITY" });
    applyAction(state, 0, { type: "PASS_PRIORITY" });
    expect(state.pendingChoice?.kind).toBe("DECK_SEARCH");
    const noelleOpt = state.pendingChoice!.options.find((o) => o.cardId === noelle.id)!;
    expect(noelleOpt).toBeTruthy();
    expect(
      applyAction(state, 0, { type: "RESOLVE_CHOICE", choiceId: state.pendingChoice!.id, optionId: noelleOpt.id }).ok
    ).toBe(true);

    // Must ask player which free zone (1-4) to place Noelle in!
    expect(state.pendingChoice?.kind).toBe("PICK_SUMMON_ZONE");
    expect(state.pendingChoice!.options.length).toBe(4);
    expect(
      applyAction(state, 0, { type: "RESOLVE_CHOICE", choiceId: state.pendingChoice!.id, optionId: "2" }).ok
    ).toBe(true);
    expect(state.players[0].characters[0]).toBeNull();
    expect(state.players[0].characters[2]?.cardId).toBe(noelle.id);

    // 2. Wendy's Tenryu no Hoko (hitsOpposite) CANNOT direct-attack even when opponent has 0 characters!
    state.turnNumber = 3;
    state.players[0].characters[1] = makeBoardChar(state, 0, "Wendy", "wendy-610");
    state.players[1].characters = [null, null, null, null];
    applyAction(state, 0, { type: "ADVANCE_PHASE", targetPhase: "BATTLE" });
    applyAction(state, 1, { type: "PASS_PRIORITY" });

    const directRes = applyAction(state, 0, {
      type: "USE_MOVE",
      charZone: 1,
      moveIndex: 0, // Tenryu no Hoko
      targetSeat: 1,
      targetZone: "DIRECT",
    });
    expect(directRes.ok).toBe(false);
    expect(directRes.error).toContain("direkter Angriff ist nicht möglich");

    // And Wendy CAN still hit an enemy standing directly opposite in Zone 2 (index 1)!
    state.players[1].characters[1] = makeBoardChar(state, 1, "Leone", "leone-opp");
    expect(
      applyAction(state, 0, {
        type: "USE_MOVE",
        charZone: 1,
        moveIndex: 0,
        targetSeat: 1,
        targetZone: 1,
      }).ok
    ).toBe(true);
  });
});
