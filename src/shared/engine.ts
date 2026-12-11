import { getCard, getCharacterCard, getItemCard, validateDeck } from "./cards";
import {
  ALL_ATTRIBUTES,
  MAGIC_ATTRIBUTES,
  NEGATIVE_STATUSES,
  type Attribute,
  type BattleLogEntry,
  type BoardCharacter,
  type BoardItem,
  type CardInstance,
  type ChainLink,
  type ClientGameView,
  type DeckList,
  type DeckType,
  type GameAction,
  type GamePhase,
  type GameState,
  type PlayerPublicView,
  type PlayerSeat,
  type PlayerState,
  type StatusEffect,
} from "./types";

export type RngFn = () => number;

function defaultRng(): number {
  if (typeof crypto !== "undefined" && crypto.getRandomValues) {
    const arr = new Uint32Array(1);
    crypto.getRandomValues(arr);
    return arr[0] / 0x100000000;
  }
  return Math.random();
}

export function shuffle<T>(arr: T[], rng: RngFn = defaultRng): T[] {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

function nextId(state: GameState, prefix: string): string {
  state.seq += 1;
  return `${prefix}-${state.seq}`;
}

function addLog(
  state: GameState,
  seat: PlayerSeat | "SYSTEM",
  message: string,
  kind: BattleLogEntry["kind"] = "action"
) {
  state.log.push({
    id: nextId(state, "log"),
    timestamp: Date.now(),
    turn: state.turnNumber,
    phase: state.phase,
    seat,
    message,
    kind,
  });
  if (state.log.length > 250) {
    state.log = state.log.slice(-250);
  }
}

function createEmptyPlayer(seat: PlayerSeat, name: string): PlayerState {
  return {
    seat,
    name,
    connected: false,
    ready: false,
    deckName: "",
    deckList: null,
    lp: 6,
    chosenAttributes: [],
    mainDeck: [],
    equipDeck: [],
    handM: [],
    handA: [],
    characters: [null, null, null, null],
    items: [null, null, null],
    graveyard: [],
    playedCardNamesThisTurn: [],
    freeSummonUsed: false,
    hpAllowanceRemaining: 60,
    mulliganDone: false,
    handRevealedToOpponent: false,
  };
}

export function createInitialGameState(
  roomCode: string,
  mode: "online" | "hotseat" = "online",
  bestOf: 1 | 3 = 1
): GameState {
  return {
    roomCode,
    mode,
    phase: "WAITING",
    turnNumber: 0,
    activeSeat: 0,
    firstPlayerSeat: 0,
    starterChooserSeat: 0,
    attributePickerSeat: 0,
    prioritySeat: null,
    consecutivePasses: 0,
    pendingPhaseAdvance: null,
    chain: [],
    players: [createEmptyPlayer(0, "Spieler 1"), createEmptyPlayer(1, "Spieler 2")],
    winner: null,
    winReason: null,
    matchScore: [0, 0],
    bestOf,
    lastLoserSeat: null,
    peek: null,
    log: [],
    seq: 0,
  };
}

function otherSeat(seat: PlayerSeat): PlayerSeat {
  return seat === 0 ? 1 : 0;
}

export function getEffectiveAttributes(char: BoardCharacter): Attribute[] {
  const card = getCharacterCard(char.cardId);
  if (!card) return [];
  return Array.from(
    new Set([card.attribute, ...card.secondaryAttributes, ...char.extraAttributes])
  );
}

export function getEffectiveAnime(char: BoardCharacter): string {
  if (char.overrideAnime) return char.overrideAnime;
  return getCharacterCard(char.cardId)?.anime ?? "";
}

export function hasActivePerma(state: GameState, seat: PlayerSeat | "ANY", itemName: string): boolean {
  const seats: PlayerSeat[] = seat === "ANY" ? [0, 1] : [seat];
  const target = itemName.toLowerCase();
  for (const s of seats) {
    for (const item of state.players[s].items) {
      if (!item) continue;
      if (getCard(item.cardId).name.toLowerCase() === target) return true;
    }
  }
  return false;
}

export function hasAnimeCharacter(player: PlayerState, anime: string): boolean {
  const lower = anime.toLowerCase();
  return player.characters.some((c) => c !== null && getEffectiveAnime(c).toLowerCase() === lower);
}

export function isItemQuickNow(player: PlayerState, cardId: string): boolean {
  const item = getItemCard(cardId);
  if (!item) return false;
  if (item.itemType === "Quick") return true;
  if (item.conditionalQuickAnime && hasAnimeCharacter(player, item.conditionalQuickAnime)) {
    return true;
  }
  return false;
}

export function canCharacterAttackDirect(opponent: PlayerState): boolean {
  const chars = opponent.characters.filter((c): c is BoardCharacter => c !== null);
  if (chars.length === 0) return true;
  // Rule: "Besitzt der Gegner keine Charaktere oder nur Charaktere, die direkte Angriffe nicht verhindern"
  // Glossary: Unangreifbar does NOT prevent direct attacks.
  return chars.every((c) => c.statuses.includes("Unangreifbar"));
}

function isAbilityPassiveDisabled(state: GameState, char: BoardCharacter): boolean {
  if (char.abilityDisabled) return true;
  if (hasActivePerma(state, "ANY", "Shutdown")) return true;
  return false;
}

function hasPassiveUnstoppable(state: GameState, char: BoardCharacter): boolean {
  if (char.statuses.includes("Unaufhaltbar")) return true;
  if (isAbilityPassiveDisabled(state, char)) return false;
  const card = getCharacterCard(char.cardId);
  if (!card) return false;
  const name = card.name;
  if (name === "Tsukushi" || name === "Neji Hyuga" || name === "Lysop" || name === "Leorio") {
    return true;
  }
  if (name === "Carrot" && hasActivePerma(state, "ANY", "Vollmond")) return true;
  if (
    name === "Kisame" &&
    hasActivePerma(state, "ANY", "Meer") &&
    char.equips.some((e) => getCard(e.cardId).name === "Samehada")
  ) {
    return true;
  }
  return false;
}

function checkStatusImmunity(char: BoardCharacter, status: StatusEffect): boolean {
  const attrs = getEffectiveAttributes(char);
  const card = getCharacterCard(char.cardId);
  if (status === "Vereisung" && (attrs.includes("Eis") || attrs.includes("Feuer"))) return true;
  if (status === "Vergiftung") {
    if (attrs.includes("Gift") || attrs.includes("Metall")) return true;
    if (card && (card.name === "Kurome" || card.name === "Killua")) return true;
  }
  if (status === "Verbrennung") {
    if (attrs.includes("Feuer") || attrs.includes("Wasser")) return true;
    if (char.equips.some((e) => getCard(e.cardId).name === "Raid-Suit")) return true;
  }
  if (status === "Gesperrt") {
    if (char.equips.some((e) => getCard(e.cardId).name === "Grimoire")) return true;
  }
  return false;
}

function applyStatusToCharacter(
  state: GameState,
  char: BoardCharacter,
  status: StatusEffect,
  incurable = false,
  bypassImmunity = false
): boolean {
  if (!bypassImmunity && checkStatusImmunity(char, status)) {
    addLog(state, "SYSTEM", `${getCard(char.cardId).name} ist immun gegen ${status}.`, "combat");
    return false;
  }
  if (!char.statuses.includes(status)) {
    char.statuses.push(status);
  }
  if (incurable && !char.incurableStatuses.includes(status)) {
    char.incurableStatuses.push(status);
  }
  if (status === "Gesperrt") {
    // Glossary: "falls es sich um einen Charakter handelt, verliert er zusätzlich alle Schilde und Zähler"
    char.shields = 0;
    char.counters = 0;
  }
  return true;
}

function drawFromDeck(
  state: GameState,
  seat: PlayerSeat,
  deck: DeckType,
  ignoreALimit = false
): CardInstance | null {
  const player = state.players[seat];
  if (deck === "A") {
    if (!ignoreALimit && player.handA.length >= 3) {
      addLog(
        state,
        seat,
        `${player.name} hat bereits 3 A-Deck-Karten auf der Hand und kann nicht vom A-Deck ziehen.`,
        "info"
      );
      return null;
    }
    const card = player.equipDeck.shift();
    if (!card) return null;
    player.handA.push(card);
    return card;
  } else {
    const card = player.mainDeck.shift();
    if (!card) return null;
    player.handM.push(card);
    return card;
  }
}

function destroyCharacter(
  state: GameState,
  seat: PlayerSeat,
  zoneIndex: number,
  reason: string,
  rng: RngFn,
  bypassIndestructible = false
): boolean {
  const player = state.players[seat];
  const char = player.characters[zoneIndex];
  if (!char) return false;

  const isTenrouProtected =
    hasActivePerma(state, seat, "Tenrou Jima") && getEffectiveAnime(char) === "Fairy Tail";
  if (!bypassIndestructible && (char.statuses.includes("Unzerstörbar") || isTenrouProtected)) {
    addLog(state, "SYSTEM", `${getCard(char.cardId).name} ist unzerstörbar!`, "combat");
    return false;
  }

  // Reinkarnationsgürtel: bounce instead of destroy
  const hasReincarnation = char.equips.some((e) => getCard(e.cardId).name === "Reinkarnationsgürtel");
  if (hasReincarnation) {
    bounceCharacter(state, seat, zoneIndex);
    addLog(
      state,
      seat,
      `Reinkarnationsgürtel rettet ${getCard(char.cardId).name} und schickt ihn zurück auf die Hand!`,
      "combat"
    );
    return true;
  }

  player.characters[zoneIndex] = null;
  state.players[char.owner].graveyard.push({
    instanceId: char.instanceId,
    cardId: char.cardId,
    owner: char.owner,
  });

  // Rule: "Wird der ausgerüstete Charakter zerstört, wird das Equip-Item in das A-Deck zurückgemischt"
  for (const eq of char.equips) {
    const eqOwner = state.players[eq.owner];
    eqOwner.equipDeck.push(eq);
    eqOwner.equipDeck = shuffle(eqOwner.equipDeck, rng);
  }

  addLog(
    state,
    seat,
    `${getCard(char.cardId).name} wurde zerstört (${reason})${char.equips.length > 0 ? " – Equip(s) ins A-Deck gemischt" : ""}.`,
    "combat"
  );
  return true;
}

function bounceCharacter(state: GameState, seat: PlayerSeat, zoneIndex: number): boolean {
  const player = state.players[seat];
  const char = player.characters[zoneIndex];
  if (!char) return false;
  player.characters[zoneIndex] = null;
  state.players[char.owner].handM.push({
    instanceId: char.instanceId,
    cardId: char.cardId,
    owner: char.owner,
  });
  // Rule: "verlässt er auf andere Weise das Spielfeld, wird das Equip-Item auf den Friedhof gelegt"
  for (const eq of char.equips) {
    state.players[eq.owner].graveyard.push(eq);
  }
  addLog(
    state,
    seat,
    `${getCard(char.cardId).name} wurde auf die Hand gebounct${char.equips.length > 0 ? " (Equip(s) auf Friedhof)" : ""}.`,
    "action"
  );
  return true;
}

function destroyItemZone(state: GameState, seat: PlayerSeat, zoneIndex: number, reason: string): boolean {
  const player = state.players[seat];
  const item = player.items[zoneIndex];
  if (!item) return false;
  player.items[zoneIndex] = null;
  state.players[item.owner].graveyard.push({
    instanceId: item.instanceId,
    cardId: item.cardId,
    owner: item.owner,
  });

  // If this item is currently on the Chain, mark it destroyed so its effect does not resolve!
  for (const link of state.chain) {
    if (link.instanceId === item.instanceId) {
      link.destroyed = true;
    }
  }

  addLog(state, seat, `Item "${getCard(item.cardId).name}" wurde zerstört (${reason}).`, "combat");
  return true;
}

function applyDamageToCharacter(
  state: GameState,
  targetSeat: PlayerSeat,
  targetZone: number,
  amount: number,
  sourceAttribute: Attribute | null,
  unstoppable: boolean,
  rng: RngFn,
  isEffectDamage = false
): number {
  const player = state.players[targetSeat];
  const char = player.characters[targetZone];
  if (!char || amount <= 0) return 0;
  const card = getCharacterCard(char.cardId);
  const name = card?.name ?? "Charakter";

  if (char.statuses.includes("Unbesiegbar")) {
    addLog(state, "SYSTEM", `${name} ist unbesiegbar und erhält keinen Schaden.`, "combat");
    return 0;
  }

  // Passive immunities
  const targetAttrs = getEffectiveAttributes(char);
  if (!isAbilityPassiveDisabled(state, char) && card && sourceAttribute) {
    // Dragon Slayer
    if (card.ability.name === "Dragon Slayer" && targetAttrs.includes(sourceAttribute)) {
      char.bonusDamage += Math.round(amount * 0.5);
      addLog(
        state,
        targetSeat,
        `Dragon Slayer! ${name} ist immun gegen ${sourceAttribute}-Schaden (+${Math.round(amount * 0.5)} Bonus-DMG).`,
        "combat"
      );
      return 0;
    }
    // Asta Antimagie
    if (card.name === "Asta" && MAGIC_ATTRIBUTES.includes(sourceAttribute)) {
      addLog(state, targetSeat, `Antimagie! Asta ist immun gegen ${sourceAttribute}-Magieschaden.`, "combat");
      return 0;
    }
    // Juvia Water Body
    if (
      card.name === "Juvia" &&
      (sourceAttribute === "Normal" || sourceAttribute === "Kampf" || sourceAttribute === "Metall")
    ) {
      addLog(state, targetSeat, `Water Body! Juvia ist immun gegen ${sourceAttribute}-Schaden.`, "combat");
      return 0;
    }
    // Killua Assassin Mode
    if (card.name === "Killua" && (sourceAttribute === "Gift" || sourceAttribute === "Blitz")) {
      addLog(state, targetSeat, `Assassin Mode! Killua ist immun gegen ${sourceAttribute}-Schaden.`, "combat");
      return 0;
    }
  }

  // Raid-Suit immune to Feuer
  if (
    sourceAttribute === "Feuer" &&
    char.equips.some((e) => getCard(e.cardId).name === "Raid-Suit")
  ) {
    addLog(state, targetSeat, `Raid-Suit schützt ${name} vor Feuerschaden!`, "combat");
    return 0;
  }

  // Naruto shadow clone counters absorb hits
  if (card?.name === "Naruto" && !isAbilityPassiveDisabled(state, char) && char.counters > 0) {
    char.counters -= 1;
    addLog(
      state,
      targetSeat,
      `Schattendoppelgänger fängt den Treffer auf Naruto ab (verbleibend: ${char.counters}).`,
      "combat"
    );
    return 0;
  }

  // Shield absorbs 1 hit
  if (char.shields > 0) {
    char.shields -= 1;
    addLog(
      state,
      targetSeat,
      `Ein Schild auf ${name} fängt den Treffer ab (verbleibend: ${char.shields}).`,
      "combat"
    );
    return 0;
  }

  let finalDmg = amount;
  if (!unstoppable && card?.name === "Killua" && !isAbilityPassiveDisabled(state, char)) {
    finalDmg = Math.max(0, finalDmg - 10);
  }

  // Tenrou Jima check
  const tenrouActive =
    hasActivePerma(state, targetSeat, "Tenrou Jima") && getEffectiveAnime(char) === "Fairy Tail";
  if (tenrouActive && finalDmg > char.currentHp && !isEffectDamage) {
    char.currentHp = Math.max(10, char.currentHp - finalDmg);
    reduceLp(state, targetSeat, 1, "Tenrou Jima Overkill-Schaden");
    addLog(
      state,
      targetSeat,
      `Tenrou Jima hält ${name} bei 10 HP, aber ${player.name} verliert 1 LP!`,
      "combat"
    );
    return finalDmg;
  }

  char.currentHp = tenrouActive
    ? Math.max(10, char.currentHp - finalDmg)
    : Math.max(0, char.currentHp - finalDmg);

  addLog(
    state,
    targetSeat,
    `${name} erleidet ${finalDmg} Schaden (${char.currentHp}/${char.maxHp} HP).`,
    "combat"
  );

  if (char.currentHp <= 0) {
    destroyCharacter(state, targetSeat, targetZone, "HP auf 0", rng);
  }
  return finalDmg;
}

function reduceLp(state: GameState, targetSeat: PlayerSeat, amount: number, reason: string) {
  const player = state.players[targetSeat];
  player.lp = Math.max(0, player.lp - amount);
  addLog(state, targetSeat, `${player.name} verliert ${amount} LP (${reason}) → ${player.lp} LP.`, "combat");
  if (player.lp <= 0 && state.phase !== "GAME_OVER") {
    const winner = otherSeat(targetSeat);
    finishGame(state, winner, `${player.name} hat 0 LP erreicht.`);
  }
}

function finishGame(state: GameState, winner: PlayerSeat, reason: string) {
  state.phase = "GAME_OVER";
  state.winner = winner;
  state.winReason = reason;
  state.prioritySeat = null;
  state.chain = [];
  state.matchScore[winner] += 1;
  state.lastLoserSeat = otherSeat(winner);
  addLog(state, "SYSTEM", `🏆 ${state.players[winner].name} gewinnt das Spiel! (${reason})`, "system");
}

function instantiateDeck(state: GameState, seat: PlayerSeat, deck: DeckList, rng: RngFn) {
  const player = state.players[seat];
  player.mainDeck = shuffle(
    deck.mainDeck.map((cardId) => ({
      instanceId: nextId(state, `m${seat}`),
      cardId,
      owner: seat,
    })),
    rng
  );
  player.equipDeck = shuffle(
    deck.equipDeck.map((cardId) => ({
      instanceId: nextId(state, `a${seat}`),
      cardId,
      owner: seat,
    })),
    rng
  );
}

export function startMatch(state: GameState, rng: RngFn = defaultRng): { ok: boolean; error?: string } {
  for (const seat of [0, 1] as PlayerSeat[]) {
    const p = state.players[seat];
    if (!p.deckList) return { ok: false, error: `${p.name} hat noch kein Deck gewählt.` };
    const check = validateDeck(p.deckList);
    if (!check.valid) return { ok: false, error: `${p.name}: ${check.errors[0]}` };
  }

  state.turnNumber = 0;
  state.winner = null;
  state.winReason = null;
  state.chain = [];
  state.prioritySeat = null;
  state.consecutivePasses = 0;
  state.pendingPhaseAdvance = null;
  state.peek = null;

  for (const seat of [0, 1] as PlayerSeat[]) {
    const p = state.players[seat];
    p.lp = 6;
    p.chosenAttributes = [];
    p.handM = [];
    p.handA = [];
    p.characters = [null, null, null, null];
    p.items = [null, null, null];
    p.graveyard = [];
    p.playedCardNamesThisTurn = [];
    p.freeSummonUsed = false;
    p.hpAllowanceRemaining = 60;
    p.mulliganDone = false;
    p.handRevealedToOpponent = false;
    instantiateDeck(state, seat, p.deckList!, rng);

    // Rule: "Beide Spieler ziehen zu Beginn 4 Karten vom M-Deck und eine vom A-Deck."
    for (let i = 0; i < 4; i++) drawFromDeck(state, seat, "M", true);
    drawFromDeck(state, seat, "A", true);
  }

  state.phase = "SETUP_MULLIGAN";
  addLog(
    state,
    "SYSTEM",
    "Spiel gestartet! Beide Spieler haben 4 M-Deck- und 1 A-Deck-Karte gezogen. Mulligan-Phase.",
    "system"
  );
  return { ok: true };
}

function enterDrawPhase(state: GameState) {
  state.turnNumber += 1;
  state.phase = "DRAW";
  state.chain = [];
  state.consecutivePasses = 0;
  state.pendingPhaseAdvance = "MAIN";

  const active = state.players[state.activeSeat];
  active.playedCardNamesThisTurn = [];
  active.freeSummonUsed = hasActivePerma(state, state.activeSeat, "Deine Armut kotzt mich an");
  active.hpAllowanceRemaining = active.freeSummonUsed ? 80 : 60;

  for (const c of active.characters) {
    if (c) {
      c.movedThisTurn = false;
      c.interactedThisTurn = false;
    }
  }
  for (const it of active.items) {
    if (it) it.interactedThisTurn = false;
  }

  // Draw rules:
  // Turn 1: only 1 from A-Deck. Turn 2+: 1 from M-Deck + 1 from A-Deck (if handA < 3)
  if (state.turnNumber === 1) {
    drawFromDeck(state, state.activeSeat, "A");
    addLog(
      state,
      state.activeSeat,
      `Zug ${state.turnNumber} (${active.name}) – Draw-Phase: Im ersten Zug nur 1 A-Deck-Karte gezogen.`,
      "system"
    );
  } else {
    drawFromDeck(state, state.activeSeat, "M");
    drawFromDeck(state, state.activeSeat, "A");
    addLog(
      state,
      state.activeSeat,
      `Zug ${state.turnNumber} (${active.name}) – Draw-Phase: Karten gezogen.`,
      "system"
    );
  }

  // Opponent gets chance to play Quick-Items / active abilities after Draw
  state.prioritySeat = otherSeat(state.activeSeat);
}

function enterMainPhase(state: GameState) {
  state.phase = "MAIN";
  state.prioritySeat = state.activeSeat;
  state.consecutivePasses = 0;
  state.pendingPhaseAdvance = null;
  addLog(state, state.activeSeat, `Main-Phase von ${state.players[state.activeSeat].name}.`, "system");
}

function enterBattlePhase(state: GameState) {
  state.phase = "BATTLE";
  // Rule: Battle-Phase start allows opponent Quick-Item/Ability reaction
  state.prioritySeat = otherSeat(state.activeSeat);
  state.consecutivePasses = 0;
  state.pendingPhaseAdvance = null;
  addLog(
    state,
    state.activeSeat,
    `Battle-Phase von ${state.players[state.activeSeat].name} (Gegner darf zu Beginn reagieren).`,
    "system"
  );
}

function enterEndPhase(state: GameState, rng: RngFn) {
  state.phase = "END";
  state.consecutivePasses = 0;
  state.pendingPhaseAdvance = null;

  // Apply End-Phase automatic ticks: Verbrennung (every End Phase), Vergiftung (owner's End Phase), Leone heal, Naruto/Bakugo counters
  for (const seat of [0, 1] as PlayerSeat[]) {
    const p = state.players[seat];
    for (let z = 0; z < 4; z++) {
      const char = p.characters[z];
      if (!char) continue;
      const card = getCharacterCard(char.cardId);

      // Verbrennung: 10 damage in every End Phase
      if (char.statuses.includes("Verbrennung")) {
        const burnDmg = char.notes.toLowerCase().includes("amaterasu") ? 20 : 10;
        applyDamageToCharacter(state, seat, z, burnDmg, null, true, rng, true);
      }
      if (!p.characters[z]) continue;

      // Vergiftung: owner's End Phase, 10 + 10 per round poisoned
      if (seat === state.activeSeat && char.statuses.includes("Vergiftung")) {
        char.poisonTurns += 1;
        const poisonDmg = 10 * char.poisonTurns;
        applyDamageToCharacter(state, seat, z, poisonDmg, null, true, rng, true);
      }
      if (!p.characters[z]) continue;

      // Leone passive heal 20 per round (on owner's end phase)
      if (
        seat === state.activeSeat &&
        card?.name === "Leone" &&
        !isAbilityPassiveDisabled(state, char)
      ) {
        char.currentHp = Math.min(char.maxHp, char.currentHp + 20);
        addLog(state, seat, `Lionelle heilt Leone um 20 HP (${char.currentHp}/${char.maxHp}).`, "info");
      }

      // Bakugo gets 1 counter in own End Phase (max 2)
      if (seat === state.activeSeat && card?.name === "Bakugo" && char.counters < 2) {
        char.counters += 1;
        addLog(state, seat, `Bakugo erhält 1 Zähler (${char.counters}/2).`, "info");
      }

      // Naruto gets 1 counter in opponent's End Phase (max 4)
      if (seat !== state.activeSeat && card?.name === "Naruto" && char.counters < 4) {
        char.counters += 1;
        addLog(state, seat, `Naruto erhält 1 Schattendoppelgänger-Zähler (${char.counters}/4).`, "info");
      }

      // Toge loses 1 counter per round (on owner's end phase)
      if (seat === state.activeSeat && card?.name === "Toge" && char.counters > 0) {
        char.counters -= 1;
      }
    }
  }

  if (state.winner !== null) return;

  const active = state.players[state.activeSeat];
  if (active.handM.length > 5) {
    state.prioritySeat = state.activeSeat;
    addLog(
      state,
      state.activeSeat,
      `End-Phase: ${active.name} muss ${active.handM.length - 5} M-Deck-Karte(n) abwerfen (Handlimit 5).`,
      "system"
    );
  } else {
    // Opponent gets last chance to react before turn passes
    state.prioritySeat = otherSeat(state.activeSeat);
    addLog(
      state,
      state.activeSeat,
      `End-Phase von ${active.name} – Gegner darf noch reagieren oder passen.`,
      "system"
    );
  }
}

function resolveMoveLink(state: GameState, link: ChainLink, rng: RngFn) {
  const attackerPlayer = state.players[link.seat];
  const charZone = link.charZone!;
  const char = attackerPlayer.characters[charZone];
  if (!char) {
    addLog(state, "SYSTEM", `Move "${link.label}" verpufft – Angreifer ist nicht mehr auf dem Feld.`, "chain");
    return;
  }
  const card = getCharacterCard(char.cardId);
  const move = card?.moves[link.moveIndex ?? 0];
  if (!card || !move) return;

  // Toge Rückhall counter
  if (card.name === "Toge") {
    char.counters += 1;
    if (char.counters >= 4) {
      addLog(state, link.seat, `Rückhall! Toge erreicht 4 Zähler und wird zerstört!`, "combat");
      destroyCharacter(state, link.seat, charZone, "Rückhall (4 Zähler)", rng);
      return;
    }
  }

  // Direct Attack
  if (link.targetZone === "DIRECT") {
    const defenderSeat = otherSeat(link.seat);
    if (!canCharacterAttackDirect(state.players[defenderSeat])) {
      addLog(state, "SYSTEM", `Direkter Angriff von ${card.name} ist nicht mehr zulässig!`, "combat");
      return;
    }
    reduceLp(state, defenderSeat, 1, `Direkter Angriff von ${card.name} (${move.name})`);
    return;
  }

  const targetSeat = link.targetSeat ?? otherSeat(link.seat);
  const targetZone = typeof link.targetZone === "number" ? link.targetZone : 0;

  if (!move.isAttack) {
    // Auto-handle well-known utility moves
    const lower = move.raw.toLowerCase();
    const targetChar = state.players[targetSeat].characters[targetZone];
    if (lower.includes("erhält 1 schild") && targetChar) {
      targetChar.shields += 1;
      addLog(state, link.seat, `${getCard(targetChar.cardId).name} erhält 1 Schild.`, "action");
    } else if (lower.includes("heile") && targetChar) {
      const healMatch = lower.match(/heile[^0-9]*(\d+)/);
      const healAmount = healMatch ? Number(healMatch[1]) : 30;
      targetChar.currentHp = Math.min(targetChar.maxHp, targetChar.currentHp + healAmount);
      if (move.raw.includes("/E") || move.raw.includes(" E")) {
        targetChar.statuses = targetChar.statuses.filter(
          (s) => !NEGATIVE_STATUSES.includes(s) || targetChar.incurableStatuses.includes(s)
        );
      }
      addLog(
        state,
        link.seat,
        `${move.name}: ${getCard(targetChar.cardId).name} geheilt (${targetChar.currentHp}/${targetChar.maxHp} HP).`,
        "action"
      );
    } else {
      for (const st of move.statusEffects) {
        if (targetChar) {
          applyStatusToCharacter(state, targetChar, st, move.incurable);
          addLog(state, link.seat, `${move.name}: ${getCard(targetChar.cardId).name} erhält ${st}.`, "combat");
        }
      }
      addLog(
        state,
        link.seat,
        `Move "${move.name}" ausgeführt${move.description ? `: ${move.description}` : ""}.`,
        "action"
      );
    }
    return;
  }

  // Compute damage
  let baseDmg = move.damage ?? 0;
  if (move.damageFormula) {
    const f = move.damageFormula.toLowerCase();
    if (f.includes("schwert")) {
      const swords = char.equips.filter((e) => getCard(e.cardId).name === "Zorros Schwert").length;
      baseDmg = 30 * swords;
    } else if (f.includes("+") && f.includes("zähler")) {
      const m = f.match(/(\d+)\s*\+\s*(\d+)x/);
      if (m) baseDmg = Number(m[1]) + Number(m[2]) * char.counters;
    } else if (f.includes("zähler")) {
      const m = f.match(/(\d+)x/);
      if (m) baseDmg = Number(m[1]) * char.counters;
    }
  }

  // Special multipliers / bonuses
  if (card.name === "Eustass Kidd") {
    let totalEquips = 0;
    for (const p of state.players) {
      for (const c of p.characters) {
        if (c) totalEquips += c.equips.length;
      }
    }
    baseDmg = 10 * totalEquips;
  }
  if (card.name === "Naruto" && move.name === "Naruto-Rendan") {
    baseDmg = 10 + 10 * char.counters;
  }
  if (card.name === "Carrot" && hasActivePerma(state, "ANY", "Vollmond")) {
    baseDmg += 20;
  }
  if (card.name === "Tsukuyomi" && hasActivePerma(state, "ANY", "Vollmond")) {
    baseDmg *= 2;
  }
  if (card.name === "Wave" && move.name === "Grand Fall" && char.equips.some((e) => getCard(e.cardId).name === "Mastema")) {
    baseDmg += 20;
  }
  if (card.name === "Kisame" && move.name === "Hieb" && char.equips.some((e) => getCard(e.cardId).name === "Samehada")) {
    baseDmg += 20;
  }
  if (char.equips.some((e) => getCard(e.cardId).name === "Raid-Suit")) {
    baseDmg += 20;
  }

  // Spuren der Schlacht bonus
  if (hasActivePerma(state, link.seat, "Spuren der Schlacht")) {
    const myGraveChars = attackerPlayer.graveyard.filter((g) => getCharacterCard(g.cardId)).length;
    const oppGraveChars = state.players[otherSeat(link.seat)].graveyard.filter((g) =>
      getCharacterCard(g.cardId)
    ).length;
    if (myGraveChars > oppGraveChars) baseDmg += 10;
    if (myGraveChars >= oppGraveChars + 5) baseDmg += 10;
  }

  // Bonus damage from Dragon Slayer / buffs
  baseDmg += char.bonusDamage;

  // Verbrennung penalty (-10 dmg on attacks)
  if (char.statuses.includes("Verbrennung")) {
    baseDmg = Math.max(0, baseDmg - 10);
  }

  const unstoppable = move.unstoppable || hasPassiveUnstoppable(state, char);
  const dmgAttr: Attribute = move.raw.toLowerCase().includes("blitzschaden")
    ? "Blitz"
    : move.raw.toLowerCase().includes("feuerschaden")
      ? "Feuer"
      : move.raw.toLowerCase().includes("eisschaden")
        ? "Eis"
        : card.attribute;

  // Collect targets
  const targets: { seat: PlayerSeat; zone: number }[] = [];
  if (move.hitsAllEnemies) {
    for (let z = 0; z < 4; z++) {
      if (state.players[targetSeat].characters[z]) targets.push({ seat: targetSeat, zone: z });
    }
  } else {
    targets.push({ seat: targetSeat, zone: targetZone });
    if (move.aoeLevel >= 1) {
      if (targetZone - 1 >= 0 && state.players[targetSeat].characters[targetZone - 1]) {
        targets.push({ seat: targetSeat, zone: targetZone - 1 });
      }
      if (targetZone + 1 < 4 && state.players[targetSeat].characters[targetZone + 1]) {
        targets.push({ seat: targetSeat, zone: targetZone + 1 });
      }
    }
    if (move.aoeLevel >= 4) {
      for (const s of [0, 1] as PlayerSeat[]) {
        for (let z = 0; z < 4; z++) {
          if (
            state.players[s].characters[z] &&
            !targets.some((t) => t.seat === s && t.zone === z)
          ) {
            targets.push({ seat: s, zone: z });
          }
        }
        for (let iz = 0; iz < 3; iz++) {
          if (state.players[s].items[iz]) destroyItemZone(state, s, iz, "Flächenschaden 4");
        }
      }
    }
  }

  // Schwachpunktvisier (+20 against enemy with negative status)
  const hasWeakSpot = char.equips.some((e) => getCard(e.cardId).name === "Schwachpunktvisier");

  for (const t of targets) {
    const tChar = state.players[t.seat].characters[t.zone];
    if (!tChar) continue;
    const extraDmg =
      hasWeakSpot && tChar.statuses.some((s) => NEGATIVE_STATUSES.includes(s)) ? 20 : 0;

    // Akame Murasame instant destroy
    if (card.name === "Akame" && move.name === "Murasame") {
      destroyCharacter(state, t.seat, t.zone, "Murasame", rng);
      continue;
    }

    for (let hit = 0; hit < move.multiHit; hit++) {
      if (!state.players[t.seat].characters[t.zone]) break;
      applyDamageToCharacter(
        state,
        t.seat,
        t.zone,
        baseDmg + extraDmg,
        dmgAttr,
        unstoppable,
        rng
      );
    }

    // Apply move status effects if target still alive
    if (state.players[t.seat].characters[t.zone]) {
      for (const st of move.statusEffects) {
        applyStatusToCharacter(state, state.players[t.seat].characters[t.zone]!, st, move.incurable);
      }
    }
  }

  // Self recoil (Rock Lee Omote Renge 10, Lysop Reject Dial 35)
  if (card.name === "Rock Lee" && move.name === "Omote Renge" && attackerPlayer.characters[charZone]) {
    applyDamageToCharacter(state, link.seat, charZone, 10, null, true, rng, true);
  }
  if (card.name === "Lysop" && move.name === "Reject Dial" && attackerPlayer.characters[charZone]) {
    applyDamageToCharacter(state, link.seat, charZone, 35, null, true, rng, true);
  }

  // Yami Dimensionsschnitt destroys item behind attacked character (item zones 0..2)
  if (card.name === "Yami" && move.name === "Dimensionsschnitt") {
    const itemIdx = Math.min(2, targetZone);
    if (state.players[targetSeat].items[itemIdx]) {
      destroyItemZone(state, targetSeat, itemIdx, "Dimensionsschnitt");
    }
  }
}

function resolveItemLink(state: GameState, link: ChainLink, rng: RngFn) {
  const itemDef = getItemCard(link.cardId);
  if (!itemDef) return;
  const seat = link.seat;
  const opp = otherSeat(seat);
  const name = itemDef.name;

  // Execute automatic effects for well-defined cards; all others still log their full effect for Hybrid Sandbox!
  if (name === "Das Herz der Karten") {
    drawFromDeck(state, seat, "M");
    drawFromDeck(state, seat, "M");
    addLog(state, seat, `Das Herz der Karten: 2 Karten vom M-Deck gezogen.`, "action");
  } else if (name === "Kansou") {
    drawFromDeck(state, seat, "A");
    addLog(state, seat, `Kansou: 1 Karte vom A-Deck gezogen.`, "action");
  } else if (name === "Mahapadma") {
    for (let z = 0; z < 4; z++) {
      const c = state.players[opp].characters[z];
      if (c) applyStatusToCharacter(state, c, "Vereisung");
    }
    addLog(state, seat, `Mahapadma vereist gegnerische Charaktere!`, "action");
  } else if (name === "Death Note" && link.targetSeat !== undefined && typeof link.targetZone === "number") {
    destroyCharacter(state, link.targetSeat, link.targetZone, "Death Note", rng);
  } else if (name === "Lullaby" && link.targetSeat !== undefined && typeof link.targetZone === "number") {
    const c = state.players[link.targetSeat].characters[link.targetZone];
    if (c) applyStatusToCharacter(state, c, "Schlaf");
  } else if (name === "Amaterasu" && link.targetSeat !== undefined && typeof link.targetZone === "number") {
    const c = state.players[link.targetSeat].characters[link.targetZone];
    if (c) {
      applyStatusToCharacter(state, c, "Verbrennung", true);
      c.notes = c.notes ? `${c.notes}, Amaterasu` : "Amaterasu";
    }
  } else if (name === "Cross Tail" && link.targetSeat !== undefined && typeof link.targetZone === "number") {
    const c = state.players[link.targetSeat].characters[link.targetZone];
    if (c) {
      applyStatusToCharacter(state, c, "Gesperrt");
      applyDamageToCharacter(state, link.targetSeat, link.targetZone, 10, null, false, rng, true);
    }
  } else if (name === "Sakatoki" && link.targetSeat !== undefined && typeof link.targetZone === "number") {
    destroyItemZone(state, link.targetSeat, link.targetZone, "Sakatoki");
  } else if (name === "Dr Blythe" && link.targetSeat !== undefined && typeof link.targetZone === "number") {
    const c = state.players[link.targetSeat].characters[link.targetZone];
    if (c) {
      c.currentHp = c.maxHp;
      const healIncurable = hasAnimeCharacter(state.players[seat], "Hunter x Hunter");
      c.statuses = c.statuses.filter(
        (s) => !NEGATIVE_STATUSES.includes(s) || (!healIncurable && c.incurableStatuses.includes(s))
      );
      if (healIncurable) c.incurableStatuses = [];
      c.poisonTurns = 0;
      addLog(state, seat, `Dr Blythe heilt ${getCard(c.cardId).name} vollständig!`, "action");
    }
  } else if (name === "Die Kraft der Jugend") {
    const hasNaruto = hasAnimeCharacter(state.players[seat], "Naruto");
    for (const c of state.players[seat].characters) {
      if (!c) continue;
      c.statuses = c.statuses.filter(
        (s) => !NEGATIVE_STATUSES.includes(s) || c.incurableStatuses.includes(s)
      );
      c.poisonTurns = 0;
      if (hasNaruto) c.currentHp = Math.min(c.maxHp, c.currentHp + 30);
    }
    addLog(
      state,
      seat,
      `Die Kraft der Jugend entfernt negative Effekte${hasNaruto ? " und heilt +30 HP" : ""}!`,
      "action"
    );
  } else if (name === "Fairy Law") {
    for (let z = 0; z < 4; z++) {
      if (state.players[opp].characters[z]) destroyCharacter(state, opp, z, "Fairy Law", rng);
    }
    reduceLp(state, seat, 2, "Fairy Law Kosten");
  } else if (name === "Gesetz des Stärkeren") {
    for (const s of [0, 1] as PlayerSeat[]) {
      for (let z = 0; z < 4; z++) {
        const c = state.players[s].characters[z];
        if (c && c.statuses.some((st) => NEGATIVE_STATUSES.includes(st))) {
          destroyCharacter(state, s, z, "Gesetz des Stärkeren", rng);
        }
      }
    }
  } else if (name === "Fanservice") {
    for (const s of [0, 1] as PlayerSeat[]) {
      for (const c of state.players[s].characters) {
        if (!c || c.equips.length === 0) continue;
        for (const eq of c.equips) {
          state.players[eq.owner].equipDeck.push(eq);
        }
        c.equips = [];
      }
    }
    addLog(state, seat, `Fanservice legt alle Equips unter die A-Decks!`, "action");
  } else if (name === "Refill" && link.targetSeat !== undefined && typeof link.targetZone === "number") {
    const c = state.players[link.targetSeat].characters[link.targetZone];
    if (c && getCard(c.cardId).name !== "Lucy") {
      c.abilityUsed = false;
      addLog(state, seat, `Refill lädt die aktive Fähigkeit von ${getCard(c.cardId).name} wieder auf!`, "action");
    }
  } else if (name === "Eraserhead" && link.targetSeat !== undefined && typeof link.targetZone === "number") {
    const c = state.players[link.targetSeat].characters[link.targetZone];
    if (c) {
      c.abilityDisabled = true;
      for (const cl of state.chain) {
        if (cl.sourceKind === "ability" && cl.instanceId === c.instanceId) cl.negated = true;
      }
      addLog(state, seat, `Eraserhead deaktiviert die Fähigkeit von ${getCard(c.cardId).name}!`, "action");
    }
  } else if (name === "Wall Nirvana" && link.targetSeat !== undefined && typeof link.targetZone === "number") {
    const c = state.players[link.targetSeat].characters[link.targetZone];
    if (c) applyStatusToCharacter(state, c, "Unbesiegbar");
  } else if (name === "Mirai Nikki") {
    state.players[opp].handRevealedToOpponent = true;
    addLog(state, seat, `Mirai Nikki: Gegnerische Hand ist jetzt sichtbar!`, "action");
  } else if (name === "Schlüssel: Leo" && link.targetSeat !== undefined && typeof link.targetZone === "number") {
    applyDamageToCharacter(state, link.targetSeat, link.targetZone, 50, "Licht", false, rng, true);
  } else if (name === "Schlüssel: Taurus" && link.targetSeat !== undefined && typeof link.targetZone === "number") {
    applyDamageToCharacter(state, link.targetSeat, link.targetZone, 40, "Erde", false, rng, true);
    const iz = Math.min(2, link.targetZone);
    if (state.players[link.targetSeat].items[iz]) {
      destroyItemZone(state, link.targetSeat, iz, "Schlüssel: Taurus");
    }
  } else if (name === "Schlüssel: Aries" && link.targetSeat !== undefined && typeof link.targetZone === "number") {
    const c = state.players[link.targetSeat].characters[link.targetZone];
    if (c) applyStatusToCharacter(state, c, "Gesperrt");
  } else if (name === "Schlüssel: Cancer") {
    for (const c of state.players[opp].characters) {
      if (!c) continue;
      for (const eq of c.equips) state.players[eq.owner].graveyard.push(eq);
      c.equips = [];
    }
    addLog(state, seat, `Schlüssel: Cancer zerstört alle gegnerischen Equip-Items!`, "action");
  } else {
    addLog(state, seat, `Effekt von "${name}": ${itemDef.effect}`, "action");
  }

  // Normal and Quick items go to graveyard after resolving; Perma stays in Item Zone!
  if ((itemDef.itemType === "Normal" || itemDef.itemType === "Quick") && link.itemZone !== undefined) {
    const zoneItem = state.players[seat].items[link.itemZone];
    if (zoneItem && zoneItem.instanceId === link.instanceId) {
      state.players[seat].items[link.itemZone] = null;
      state.players[zoneItem.owner].graveyard.push({
        instanceId: zoneItem.instanceId,
        cardId: zoneItem.cardId,
        owner: zoneItem.owner,
      });
    }
  }
}

function resolveChain(state: GameState, rng: RngFn) {
  if (state.chain.length === 0) return;
  addLog(state, "SYSTEM", `⛓️ Kette wird rückwärts aufgelöst (${state.chain.length} Glied(er))...`, "chain");

  // Resolve LIFO (reverse order)
  while (state.chain.length > 0) {
    const link = state.chain.pop()!;
    if (state.phase === "GAME_OVER") break;

    if (link.negated || link.destroyed) {
      addLog(
        state,
        link.seat,
        `Kettenglied "${link.label}" wurde ${link.destroyed ? "zerstört" : "deaktiviert"} und verpufft!`,
        "chain"
      );
      continue;
    }

    if (link.sourceKind === "move") {
      resolveMoveLink(state, link, rng);
    } else if (link.sourceKind === "item") {
      resolveItemLink(state, link, rng);
    } else if (link.sourceKind === "ability") {
      // Check Gray Iced Shell, Sanji 5 Sterne Koch, Charmy Festmahl, etc.
      const char = link.charZone !== undefined ? state.players[link.seat].characters[link.charZone] : null;
      const card = char ? getCharacterCard(char.cardId) : null;
      if (char && card?.name === "Gray" && link.targetSeat !== undefined && typeof link.targetZone === "number") {
        destroyCharacter(state, link.seat, link.charZone!, "Iced Shell Kosten", rng, true);
        const target = state.players[link.targetSeat].characters[link.targetZone];
        if (target) applyStatusToCharacter(state, target, "Vereisung", true, true);
      } else if (char && card?.name === "Sanji") {
        for (let z = 0; z < 4; z++) {
          const ally = state.players[link.seat].characters[z];
          if (ally && z !== link.charZone) {
            ally.currentHp = Math.min(ally.maxHp, ally.currentHp + 30);
          }
        }
        addLog(state, link.seat, `5 Sterne Koch heilt alle anderen eigenen Charaktere um 30 HP!`, "action");
      } else if (char && card?.name === "Charmy") {
        for (const ally of state.players[link.seat].characters) {
          if (!ally) continue;
          ally.statuses = ally.statuses.filter(
            (s) => !NEGATIVE_STATUSES.includes(s) || ally.incurableStatuses.includes(s)
          );
          ally.poisonTurns = 0;
        }
        addLog(state, link.seat, `Festmahl entfernt alle heilbaren Statuseffekte bei deinen Charakteren!`, "action");
      } else if (char && card?.name === "Red Riot") {
        applyStatusToCharacter(state, char, "Unbesiegbar");
        addLog(state, link.seat, `Unbreakable: Red Riot ist für 1 Runde unbesiegbar!`, "action");
      } else if (char && card?.name === "Sekke") {
        applyStatusToCharacter(state, char, "Unangreifbar");
        addLog(state, link.seat, `Hooha!: Sekke ist für 1 Runde unangreifbar!`, "action");
      } else if (char && card?.name === "Kakashi") {
        // Negate the move below on the chain!
        const moveLink = [...state.chain].reverse().find((l) => l.sourceKind === "move");
        if (moveLink) {
          moveLink.negated = true;
          addLog(state, link.seat, `Kamui annulliert den Angriff "${moveLink.label}"!`, "chain");
        }
      } else {
        addLog(state, link.seat, `Fähigkeit "${link.label}" aufgelöst: ${link.description}`, "action");
      }
    }
  }

  state.consecutivePasses = 0;
  if (state.winner !== null) return;

  // After chain finishes, return priority to active player or finish pending phase transition
  if (state.phase === "DRAW" && state.pendingPhaseAdvance === "MAIN") {
    enterMainPhase(state);
  } else if (state.phase === "END") {
    state.activeSeat = otherSeat(state.activeSeat);
    enterDrawPhase(state);
  } else {
    state.prioritySeat = state.activeSeat;
  }
}

export function applyAction(
  state: GameState,
  seat: PlayerSeat,
  action: GameAction,
  rng: RngFn = defaultRng
): { ok: boolean; error?: string } {
  const player = state.players[seat];
  const oppSeat = otherSeat(seat);
  const opponent = state.players[oppSeat];

  switch (action.type) {
    case "SET_DECK": {
      if (state.phase !== "WAITING" && state.phase !== "GAME_OVER") {
        return { ok: false, error: "Deck kann nur in der Lobby geändert werden." };
      }
      const check = validateDeck(action.deck);
      if (!check.valid) return { ok: false, error: check.errors[0] };
      player.deckList = action.deck;
      player.deckName = action.deck.name;
      if (action.playerName?.trim()) player.name = action.playerName.trim().slice(0, 24);
      addLog(state, seat, `${player.name} hat Deck "${action.deck.name}" geladen.`, "info");
      return { ok: true };
    }

    case "SET_READY": {
      if (state.phase !== "WAITING") return { ok: false, error: "Spiel läuft bereits." };
      if (!player.deckList) return { ok: false, error: "Wähle zuerst ein gültiges Deck." };
      player.ready = action.ready;
      addLog(state, seat, `${player.name} ist ${action.ready ? "bereit" : "nicht bereit"}.`, "info");
      if (state.players[0].ready && state.players[1].ready) {
        return startMatch(state, rng);
      }
      return { ok: true };
    }

    case "MULLIGAN": {
      if (state.phase !== "SETUP_MULLIGAN") return { ok: false, error: "Nicht in der Mulligan-Phase." };
      if (player.mulliganDone) return { ok: false, error: "Du hast deine Starthand bereits entschieden." };
      if (!action.keep) {
        // Return M and A cards to their decks, shuffle, draw 4 M-deck cards (per Ruleset!)
        player.mainDeck.push(...player.handM);
        player.equipDeck.push(...player.handA);
        player.handM = [];
        player.handA = [];
        player.mainDeck = shuffle(player.mainDeck, rng);
        player.equipDeck = shuffle(player.equipDeck, rng);
        for (let i = 0; i < 4; i++) drawFromDeck(state, seat, "M", true);
        addLog(state, seat, `${player.name} macht einen Mulligan (4 neue M-Deck-Karten).`, "action");
      } else {
        addLog(state, seat, `${player.name} behält seine Starthand.`, "action");
      }
      player.mulliganDone = true;

      if (state.players[0].mulliganDone && state.players[1].mulliganDone) {
        if (state.bestOf === 3 && state.lastLoserSeat !== null) {
          state.starterChooserSeat = state.lastLoserSeat;
          addLog(
            state,
            "SYSTEM",
            `Best of 3: ${state.players[state.starterChooserSeat].name} (Verlierer des letzten Spiels) entscheidet, wer beginnt.`,
            "system"
          );
        } else {
          state.starterChooserSeat = rng() < 0.5 ? 0 : 1;
          addLog(
            state,
            "SYSTEM",
            `🪙 Münzwurf gewonnen von ${state.players[state.starterChooserSeat].name}! Er entscheidet, wer beginnt.`,
            "system"
          );
        }
        state.phase = "SETUP_STARTER";
      }
      return { ok: true };
    }

    case "CHOOSE_STARTER": {
      if (state.phase !== "SETUP_STARTER") return { ok: false, error: "Falsche Phase." };
      if (seat !== state.starterChooserSeat) return { ok: false, error: "Der andere Spieler entscheidet, wer beginnt." };
      state.firstPlayerSeat = action.firstSeat;
      state.activeSeat = action.firstSeat;
      state.attributePickerSeat = action.firstSeat;
      state.phase = "SETUP_ATTRIBUTES";
      addLog(
        state,
        seat,
        `${state.players[action.firstSeat].name} beginnt das Spiel! Nun wählt jeder 2 Attribute.`,
        "system"
      );
      return { ok: true };
    }

    case "PICK_ATTRIBUTES": {
      if (state.phase !== "SETUP_ATTRIBUTES") return { ok: false, error: "Falsche Phase." };
      if (seat !== state.attributePickerSeat) return { ok: false, error: "Warte auf die Attributwahl des anderen Spielers." };
      const [a1, a2] = action.attributes;
      if (a1 === a2 || !ALL_ATTRIBUTES.includes(a1) || !ALL_ATTRIBUTES.includes(a2)) {
        return { ok: false, error: "Wähle 2 verschiedene gültige Attribute." };
      }
      player.chosenAttributes = [a1, a2];
      addLog(state, seat, `${player.name} wählt die Attribute: ${a1} & ${a2}.`, "action");

      if (state.players[0].chosenAttributes.length === 2 && state.players[1].chosenAttributes.length === 2) {
        enterDrawPhase(state);
      } else {
        state.attributePickerSeat = oppSeat;
      }
      return { ok: true };
    }

    case "PASS_PRIORITY": {
      if (state.prioritySeat !== seat) return { ok: false, error: "Du hast aktuell keine Priority." };

      if (state.chain.length > 0) {
        state.consecutivePasses += 1;
        addLog(state, seat, `${player.name} reagiert nicht (passt).`, "chain");
        if (state.consecutivePasses >= 2) {
          resolveChain(state, rng);
        } else {
          state.prioritySeat = oppSeat;
        }
        return { ok: true };
      }

      // Passing on empty chain in reaction windows
      if (state.phase === "DRAW" && seat === otherSeat(state.activeSeat)) {
        enterMainPhase(state);
        return { ok: true };
      }
      if (state.phase === "MAIN" && seat === otherSeat(state.activeSeat)) {
        state.prioritySeat = state.activeSeat;
        return { ok: true };
      }
      if (state.phase === "BATTLE" && seat === otherSeat(state.activeSeat)) {
        state.prioritySeat = state.activeSeat;
        return { ok: true };
      }
      if (state.phase === "END" && seat === otherSeat(state.activeSeat)) {
        state.activeSeat = otherSeat(state.activeSeat);
        enterDrawPhase(state);
        return { ok: true };
      }
      return { ok: false, error: "Kein offenes Reaktionsfenster zum Passen." };
    }

    case "ADVANCE_PHASE": {
      if (seat !== state.activeSeat) return { ok: false, error: "Nur der Zugspieler kann die Phase wechseln." };
      if (state.chain.length > 0) return { ok: false, error: "Löse zuerst die laufende Reaktionskette auf." };
      if (state.prioritySeat !== seat && state.phase !== "DRAW") {
        return { ok: false, error: "Warte zuerst auf die Reaktion des Gegners." };
      }

      if (state.phase === "MAIN" && action.targetPhase === "BATTLE") {
        enterBattlePhase(state);
        return { ok: true };
      }
      if ((state.phase === "MAIN" || state.phase === "BATTLE") && action.targetPhase === "END") {
        enterEndPhase(state, rng);
        return { ok: true };
      }
      return { ok: false, error: `Wechsel von ${state.phase} nach ${action.targetPhase} nicht erlaubt.` };
    }

    case "SUMMON_CHARACTER": {
      if (state.phase !== "MAIN" || seat !== state.activeSeat || state.prioritySeat !== seat) {
        return { ok: false, error: "Charaktere können nur in deiner eigenen Main-Phase (ohne offene Kette) ausgespielt werden." };
      }
      if (state.chain.length > 0) return { ok: false, error: "Nicht während einer laufenden Reaktionskette möglich." };
      if (action.zoneIndex < 0 || action.zoneIndex > 3 || player.characters[action.zoneIndex] !== null) {
        return { ok: false, error: "Charakterzone ist bereits belegt." };
      }

      const handIdx = player.handM.findIndex((c) => c.instanceId === action.instanceId);
      if (handIdx === -1) return { ok: false, error: "Karte nicht auf deiner M-Hand." };
      const inst = player.handM[handIdx];
      const charCard = getCharacterCard(inst.cardId);
      if (!charCard) return { ok: false, error: "Diese Karte ist kein Charakter." };

      if (player.playedCardNamesThisTurn.includes(charCard.name)) {
        return { ok: false, error: `"${charCard.name}" wurde in diesem Zug bereits einmal ausgespielt.` };
      }

      const charAttrs = [charCard.attribute, ...charCard.secondaryAttributes];

      if (action.useFreeSummon) {
        if (player.freeSummonUsed) return { ok: false, error: "Gratisbeschwörung wurde diesen Zug schon genutzt." };
        const matchesChosen = charAttrs.some((a) => player.chosenAttributes.includes(a));
        if (!matchesChosen) {
          return {
            ok: false,
            error: `Gratisbeschwörung nur für deine Attribute (${player.chosenAttributes.join(" / ")}) möglich.`,
          };
        }
        player.freeSummonUsed = true;
      } else {
        // Paid summon: hpAllowanceRemaining + hpPayments from own characters == charCard.hp
        const payments = action.hpPayments ?? [];
        let paidFromChars = 0;
        for (const p of payments) {
          const donor = player.characters[p.zoneIndex];
          if (!donor) return { ok: false, error: `Kein Charakter in Zone ${p.zoneIndex + 1} zum HP-Zahlen.` };
          if (p.amount <= 0 || p.amount > donor.currentHp) {
            return { ok: false, error: `Ungültige HP-Zahlung von ${getCard(donor.cardId).name}.` };
          }
          // Mine Pumpkin rule: owner cannot lower Mine's HP except to 0
          if (getCard(donor.cardId).name === "Mine" && donor.currentHp - p.amount > 0) {
            return { ok: false, error: "Mines HP können vom Besitzer nur auf 0 verringert werden." };
          }
          paidFromChars += p.amount;
        }
        const neededFromAllowance = charCard.hp - paidFromChars;
        if (neededFromAllowance < 0 || neededFromAllowance > player.hpAllowanceRemaining) {
          return {
            ok: false,
            error: `Nicht genug HP! Benötigt: ${charCard.hp} HP (Freibetrag: ${player.hpAllowanceRemaining} HP, über Charaktere: ${paidFromChars} HP).`,
          };
        }

        // Apply HP costs (does NOT count as damage!)
        player.hpAllowanceRemaining -= neededFromAllowance;
        for (const p of payments) {
          const donor = player.characters[p.zoneIndex]!;
          donor.currentHp -= p.amount;
          if (donor.currentHp <= 0) {
            // Goes to graveyard (non-damage leave: equip goes to graveyard)
            player.characters[p.zoneIndex] = null;
            state.players[donor.owner].graveyard.push({
              instanceId: donor.instanceId,
              cardId: donor.cardId,
              owner: donor.owner,
            });
            for (const eq of donor.equips) state.players[eq.owner].graveyard.push(eq);
            addLog(state, seat, `${getCard(donor.cardId).name} wurde als Beschwörungs-HP geopfert.`, "action");
          }
        }
      }

      // Place on field
      player.handM.splice(handIdx, 1);
      player.playedCardNamesThisTurn.push(charCard.name);

      const startCounters =
        charCard.name === "Naruto" ? 1 : charCard.name === "Franky" ? 3 : 0;

      player.characters[action.zoneIndex] = {
        instanceId: inst.instanceId,
        cardId: inst.cardId,
        owner: inst.owner,
        currentHp: charCard.hp,
        maxHp: charCard.hp,
        shields: 0,
        counters: startCounters,
        poisonTurns: 0,
        statuses: [],
        incurableStatuses: [],
        abilityUsed: false,
        abilityDisabled: false,
        movedThisTurn: false,
        interactedThisTurn: true,
        summonedTurn: state.turnNumber,
        equips: [],
        extraAttributes: [],
        overrideAnime: null,
        bonusDamage: 0,
        notes: "",
      };

      // Zorro Schwertmeister: auto-equip 1 Zorros Schwert from A-Deck if available!
      if (charCard.name === "Zorro") {
        const swordIdx = player.equipDeck.findIndex((c) => getCard(c.cardId).name === "Zorros Schwert");
        if (swordIdx !== -1) {
          const [sword] = player.equipDeck.splice(swordIdx, 1);
          player.equipDeck = shuffle(player.equipDeck, rng);
          player.characters[action.zoneIndex]!.equips.push(sword);
          addLog(state, seat, `Schwertmeister: Zorros Schwert automatisch aus dem A-Deck ausgerüstet!`, "action");
        }
      }

      addLog(
        state,
        seat,
        `${player.name} beschwört ${charCard.name} (${charCard.attribute}, ${charCard.hp} HP) in Zone ${action.zoneIndex + 1}${action.useFreeSummon ? " [Gratis]" : " [HP-Kosten]"}.`,
        "action"
      );

      // Give opponent reaction window
      state.prioritySeat = oppSeat;
      state.consecutivePasses = 0;
      return { ok: true };
    }

    case "PLAY_ITEM": {
      const handArr = action.fromHand === "A" ? player.handA : player.handM;
      const idx = handArr.findIndex((c) => c.instanceId === action.instanceId);
      if (idx === -1) return { ok: false, error: "Item nicht auf der Hand." };
      const inst = handArr[idx];
      const itemDef = getItemCard(inst.cardId);
      if (!itemDef) return { ok: false, error: "Karte ist kein Item." };

      const isQuick = isItemQuickNow(player, inst.cardId);

      // Check timing rules!
      if (state.prioritySeat !== seat) {
        return { ok: false, error: "Du hast aktuell keine Priority zum Ausspielen." };
      }

      if (seat === state.activeSeat) {
        if (player.playedCardNamesThisTurn.includes(itemDef.name)) {
          return { ok: false, error: `"${itemDef.name}" darf nur 1x pro Zug ausgespielt werden.` };
        }
        if (!isQuick && (state.phase !== "MAIN" || state.chain.length > 0)) {
          return { ok: false, error: "Normale, Perma- und Equip-Items können nur in deiner Main-Phase (ohne Kette) gespielt werden." };
        }
      } else {
        if (!isQuick) {
          return { ok: false, error: "Im gegnerischen Zug dürfen nur Quick-Items gespielt werden." };
        }
      }

      if (itemDef.itemType === "Equip") {
        if (action.equipTargetZone === undefined || !player.characters[action.equipTargetZone]) {
          return { ok: false, error: "Wähle einen eigenen Charakter als Equip-Ziel." };
        }
        const targetChar = player.characters[action.equipTargetZone]!;
        const targetCharDef = getCharacterCard(targetChar.cardId)!;
        const maxEquips =
          targetCharDef.name === "Mei Hatsume"
            ? 2
            : itemDef.name === "Zorros Schwert" && targetCharDef.name === "Zorro"
              ? 3
              : 1;
        if (targetChar.equips.length >= maxEquips) {
          return { ok: false, error: `${targetCharDef.name} kann kein weiteres Equip-Item tragen.` };
        }

        handArr.splice(idx, 1);
        if (seat === state.activeSeat) player.playedCardNamesThisTurn.push(itemDef.name);
        targetChar.equips.push(inst);
        targetChar.interactedThisTurn = true;

        // Auto-apply extra attribute equips
        if (itemDef.name === "Blitzflammendrachenmodus" && !targetChar.extraAttributes.includes("Blitz")) {
          targetChar.extraAttributes.push("Blitz");
        }
        if (itemDef.name === "Schatteneisendrachenmodus" && !targetChar.extraAttributes.includes("Dunkel")) {
          targetChar.extraAttributes.push("Dunkel");
        }

        addLog(
          state,
          seat,
          `${player.name} rüstet ${targetCharDef.name} mit "${itemDef.name}" aus.`,
          "action"
        );
        state.prioritySeat = oppSeat;
        state.consecutivePasses = 0;
        return { ok: true };
      }

      // Normal, Quick, Perma require an Item Zone (0..2)
      let zone = action.itemZone;
      if (zone === undefined) {
        zone = player.items.findIndex((z) => z === null);
      }
      if (zone < 0 || zone > 2 || player.items[zone] !== null) {
        return { ok: false, error: "Keine freie Item-Zone verfügbar (max. 3)." };
      }

      handArr.splice(idx, 1);
      if (seat === state.activeSeat) player.playedCardNamesThisTurn.push(itemDef.name);

      player.items[zone] = {
        instanceId: inst.instanceId,
        cardId: inst.cardId,
        owner: inst.owner,
        itemType: itemDef.itemType,
        counters: 0,
        interactedThisTurn: true,
      };

      // Push onto Chain (LIFO)
      state.chain.push({
        id: nextId(state, "chain"),
        seat,
        sourceKind: "item",
        instanceId: inst.instanceId,
        cardId: inst.cardId,
        cardName: itemDef.name,
        label: itemDef.name,
        description: itemDef.effect,
        itemZone: zone,
        targetSeat: action.targetSeat,
        targetZone: action.targetZone,
        negated: false,
        destroyed: false,
      });

      addLog(
        state,
        seat,
        `⛓️ ${player.name} aktiviert ${itemDef.itemType === "Quick" ? "Quick-" : ""}Item "${itemDef.name}" (Kettenglied ${state.chain.length}).`,
        "chain"
      );

      state.prioritySeat = oppSeat;
      state.consecutivePasses = 0;
      return { ok: true };
    }

    case "ACTIVATE_ABILITY": {
      if (state.prioritySeat !== seat) return { ok: false, error: "Du hast aktuell keine Priority." };
      const char = player.characters[action.charZone];
      if (!char) return { ok: false, error: "Kein Charakter in dieser Zone." };
      if (char.abilityUsed) return { ok: false, error: "Aktive Fähigkeit wurde bereits einmal verbraucht." };
      if (isAbilityPassiveDisabled(state, char)) {
        return { ok: false, error: "Fähigkeit ist aktuell deaktiviert (z. B. Shutdown/Eraserhead)." };
      }
      if (
        char.statuses.includes("Vereisung") ||
        char.statuses.includes("Schlaf") ||
        char.statuses.includes("Gesperrt")
      ) {
        return { ok: false, error: "Charakter ist vereist, schläft oder gesperrt." };
      }

      const card = getCharacterCard(char.cardId)!;
      char.abilityUsed = true;
      char.interactedThisTurn = true;

      state.chain.push({
        id: nextId(state, "chain"),
        seat,
        sourceKind: "ability",
        instanceId: char.instanceId,
        cardId: char.cardId,
        cardName: card.name,
        label: `${card.name}: ${card.ability.name}`,
        description: card.ability.description || card.ability.raw,
        charZone: action.charZone,
        targetSeat: action.targetSeat,
        targetZone: action.targetZone,
        negated: false,
        destroyed: false,
      });

      addLog(
        state,
        seat,
        `⛓️ ${player.name} aktiviert Fähigkeit "${card.ability.name}" von ${card.name} (Kettenglied ${state.chain.length}).`,
        "chain"
      );

      state.prioritySeat = oppSeat;
      state.consecutivePasses = 0;
      return { ok: true };
    }

    case "USE_MOVE": {
      if (state.phase !== "BATTLE" || seat !== state.activeSeat || state.prioritySeat !== seat) {
        return { ok: false, error: "Moves können nur in deiner Battle-Phase (wenn du Priority hast) genutzt werden." };
      }
      if (state.chain.length > 0) return { ok: false, error: "Löse zuerst die laufende Kette auf." };

      const char = player.characters[action.charZone];
      if (!char) return { ok: false, error: "Kein Charakter in dieser Zone." };
      if (char.movedThisTurn) return { ok: false, error: "Dieser Charakter hat in dieser Battle-Phase schon einen Move genutzt." };
      if (
        char.statuses.includes("Vereisung") ||
        char.statuses.includes("Schlaf") ||
        char.statuses.includes("Gesperrt")
      ) {
        return { ok: false, error: "Charakter kann keinen Move nutzen (Vereisung / Schlaf / Gesperrt)." };
      }

      const card = getCharacterCard(char.cardId)!;
      const move = card.moves[action.moveIndex];
      if (!move) return { ok: false, error: "Ungültiger Move." };

      if (move.isAttack && state.turnNumber === 1) {
        return { ok: false, error: "Im ersten Zug des Spiels sind Angriffe nicht erlaubt!" };
      }

      const unstoppable = move.unstoppable || hasPassiveUnstoppable(state, char);

      if (action.targetZone === "DIRECT") {
        if (!move.isAttack) return { ok: false, error: "Nur Angriffe können den Gegner direkt angreifen." };
        if (!canCharacterAttackDirect(opponent)) {
          return { ok: false, error: "Direkter Angriff nicht möglich – Gegner besitzt blockende Charaktere." };
        }
      } else {
        const targetPlayer = state.players[action.targetSeat];
        const targetChar = targetPlayer.characters[action.targetZone];
        if (!targetChar) return { ok: false, error: "Zielzone ist leer." };

        if (move.isAttack && action.targetSeat === seat) {
          return { ok: false, error: "Angriffe dürfen nur auf gegnerische Charaktere zielen." };
        }
        if (action.targetSeat !== seat) {
          if (targetChar.statuses.includes("Unberührt")) {
            return { ok: false, error: "Ziel ist Unberührt – du darfst nicht damit interagieren." };
          }
          if (move.isAttack && targetChar.statuses.includes("Unangreifbar") && !unstoppable) {
            return { ok: false, error: "Ziel ist Unangreifbar (benötigt Unaufhaltbar)." };
          }
          // Redirect equip check
          const redirectZones = opponent.characters
            .map((c, idx) => (c && c.equips.some((e) => getCard(e.cardId).name === "Redirect") ? idx : -1))
            .filter((idx) => idx !== -1);
          if (move.isAttack && !unstoppable && redirectZones.length > 0 && !redirectZones.includes(action.targetZone)) {
            return { ok: false, error: "Redirect aktiv: Du musst einen mit Redirect ausgerüsteten Charakter angreifen." };
          }
        }
      }

      // Poney Yoctobottoms allows 2 attacks per turn
      if (!(card.name === "Poney" && !char.interactedThisTurn)) {
        char.movedThisTurn = true;
      }
      char.interactedThisTurn = true;

      const targetLabel =
        action.targetZone === "DIRECT"
          ? `${opponent.name} (Direkter Angriff)`
          : getCard(state.players[action.targetSeat].characters[action.targetZone]!.cardId).name;

      state.chain.push({
        id: nextId(state, "chain"),
        seat,
        sourceKind: "move",
        instanceId: char.instanceId,
        cardId: char.cardId,
        cardName: card.name,
        label: `${card.name}: ${move.name} → ${targetLabel}`,
        description: move.raw,
        charZone: action.charZone,
        moveIndex: action.moveIndex,
        targetSeat: action.targetSeat,
        targetZone: action.targetZone,
        negated: false,
        destroyed: false,
      });

      addLog(
        state,
        seat,
        `⚔️ ${card.name} nutzt "${move.name}" auf ${targetLabel} (Gegner darf reagieren).`,
        "combat"
      );

      state.prioritySeat = oppSeat;
      state.consecutivePasses = 0;
      return { ok: true };
    }

    case "DISCARD_END_PHASE": {
      if (state.phase !== "END" || seat !== state.activeSeat) {
        return { ok: false, error: "Nur in deiner End-Phase zum Abwerfen auf 5 Handkarten." };
      }
      if (player.handM.length <= 5) return { ok: false, error: "Du hast bereits 5 oder weniger M-Handkarten." };
      const idx = player.handM.findIndex((c) => c.instanceId === action.instanceId);
      if (idx === -1) return { ok: false, error: "Karte nicht auf deiner M-Hand." };
      const [discarded] = player.handM.splice(idx, 1);
      player.graveyard.push(discarded);
      addLog(state, seat, `${player.name} wirft "${getCard(discarded.cardId).name}" in der End-Phase ab.`, "action");

      if (player.handM.length <= 5) {
        state.prioritySeat = oppSeat;
        addLog(state, "SYSTEM", `Handlimit erreicht – Gegner darf noch reagieren oder passen.`, "system");
      }
      return { ok: true };
    }

    case "START_REMATCH": {
      if (state.phase !== "GAME_OVER") return { ok: false, error: "Spiel ist noch nicht beendet." };
      return startMatch(state, rng);
    }

    // ==================== HYBRID SANDBOX ACTIONS ====================
    case "SANDBOX_ADJUST_HP": {
      const char = state.players[action.targetSeat].characters[action.charZone];
      if (!char) return { ok: false, error: "Kein Charakter in dieser Zone." };
      char.currentHp = Math.max(0, Math.min(char.maxHp + 100, char.currentHp + action.delta));
      addLog(
        state,
        seat,
        `[Sandbox] ${getCard(char.cardId).name} HP ${action.delta >= 0 ? "+" : ""}${action.delta} → ${char.currentHp}/${char.maxHp}.`,
        "sandbox"
      );
      if (char.currentHp <= 0) {
        destroyCharacter(state, action.targetSeat, action.charZone, "HP auf 0 (Sandbox)", rng);
      }
      return { ok: true };
    }

    case "SANDBOX_ADJUST_LP": {
      const target = state.players[action.targetSeat];
      target.lp = Math.max(0, Math.min(20, target.lp + action.delta));
      addLog(
        state,
        seat,
        `[Sandbox] ${target.name} LP ${action.delta >= 0 ? "+" : ""}${action.delta} → ${target.lp} LP.`,
        "sandbox"
      );
      if (target.lp <= 0 && state.phase !== "GAME_OVER") {
        finishGame(state, otherSeat(action.targetSeat), `${target.name} hat 0 LP erreicht.`);
      }
      return { ok: true };
    }

    case "SANDBOX_TOGGLE_STATUS": {
      const char = state.players[action.targetSeat].characters[action.charZone];
      if (!char) return { ok: false, error: "Kein Charakter in dieser Zone." };
      const exists = char.statuses.includes(action.status);
      if (exists) {
        char.statuses = char.statuses.filter((s) => s !== action.status);
        char.incurableStatuses = char.incurableStatuses.filter((s) => s !== action.status);
        if (action.status === "Vergiftung") char.poisonTurns = 0;
        addLog(state, seat, `[Sandbox] ${action.status} von ${getCard(char.cardId).name} entfernt.`, "sandbox");
      } else {
        applyStatusToCharacter(state, char, action.status, action.incurable ?? false, true);
        addLog(
          state,
          seat,
          `[Sandbox] ${action.status}${action.incurable ? " (Unheilbar)" : ""} auf ${getCard(char.cardId).name} gesetzt.`,
          "sandbox"
        );
      }
      return { ok: true };
    }

    case "SANDBOX_ADJUST_COUNTER": {
      const char = state.players[action.targetSeat].characters[action.charZone];
      if (!char) return { ok: false, error: "Kein Charakter in dieser Zone." };
      char[action.field] = Math.max(0, char[action.field] + action.delta);
      const label =
        action.field === "shields" ? "Schild" : action.field === "counters" ? "Zähler" : "Bonus-DMG";
      addLog(
        state,
        seat,
        `[Sandbox] ${getCard(char.cardId).name} ${label}: ${char[action.field]}.`,
        "sandbox"
      );
      return { ok: true };
    }

    case "SANDBOX_SET_NOTE": {
      const char = state.players[action.targetSeat].characters[action.charZone];
      if (!char) return { ok: false, error: "Kein Charakter in dieser Zone." };
      char.notes = action.note.slice(0, 60);
      addLog(state, seat, `[Sandbox] Notiz auf ${getCard(char.cardId).name}: "${char.notes}".`, "sandbox");
      return { ok: true };
    }

    case "SANDBOX_DRAW": {
      const card = drawFromDeck(state, seat, action.deck, action.ignoreLimit ?? false);
      if (!card) return { ok: false, error: `Kann nicht vom ${action.deck}-Deck ziehen.` };
      addLog(state, seat, `[Sandbox] ${player.name} zieht 1 Karte vom ${action.deck}-Deck.`, "sandbox");
      return { ok: true };
    }

    case "SANDBOX_DESTROY": {
      if (action.zoneKind === "character") {
        destroyCharacter(state, action.targetSeat, action.zoneIndex, "Karteneffekt/Sandbox", rng);
      } else if (action.zoneKind === "item") {
        destroyItemZone(state, action.targetSeat, action.zoneIndex, "Karteneffekt/Sandbox");
      } else if (action.zoneKind === "equip") {
        const char = state.players[action.targetSeat].characters[action.zoneIndex];
        if (!char || action.equipIndex === undefined || !char.equips[action.equipIndex]) {
          return { ok: false, error: "Equip nicht gefunden." };
        }
        const [removed] = char.equips.splice(action.equipIndex, 1);
        state.players[removed.owner].graveyard.push(removed);
        addLog(
          state,
          seat,
          `[Sandbox] Equip "${getCard(removed.cardId).name}" von ${getCard(char.cardId).name} zerstört.`,
          "sandbox"
        );
      }
      return { ok: true };
    }

    case "SANDBOX_BOUNCE": {
      if (action.zoneKind === "character") {
        bounceCharacter(state, action.targetSeat, action.zoneIndex);
      } else {
        const item = state.players[action.targetSeat].items[action.zoneIndex];
        if (!item) return { ok: false, error: "Kein Item in dieser Zone." };
        state.players[action.targetSeat].items[action.zoneIndex] = null;
        const def = getCard(item.cardId);
        const owner = state.players[item.owner];
        if (def.deck === "A") owner.handA.push({ instanceId: item.instanceId, cardId: item.cardId, owner: item.owner });
        else owner.handM.push({ instanceId: item.instanceId, cardId: item.cardId, owner: item.owner });
        addLog(state, seat, `[Sandbox] "${def.name}" auf die Hand gebounct.`, "sandbox");
      }
      return { ok: true };
    }

    case "SANDBOX_ANNIHILATE": {
      const targetName = action.cardName.trim().toLowerCase();
      let count = 0;
      for (const s of [0, 1] as PlayerSeat[]) {
        const p = state.players[s];
        const moveMatching = (arr: CardInstance[]) => {
          const kept: CardInstance[] = [];
          for (const c of arr) {
            if (getCard(c.cardId).name.toLowerCase() === targetName) {
              state.players[c.owner].graveyard.push(c);
              count++;
            } else {
              kept.push(c);
            }
          }
          return kept;
        };
        p.handM = moveMatching(p.handM);
        p.handA = moveMatching(p.handA);
        p.mainDeck = shuffle(moveMatching(p.mainDeck), rng);
        p.equipDeck = shuffle(moveMatching(p.equipDeck), rng);

        for (let z = 0; z < 4; z++) {
          const ch = p.characters[z];
          if (ch && getCard(ch.cardId).name.toLowerCase() === targetName) {
            p.characters[z] = null;
            state.players[ch.owner].graveyard.push({ instanceId: ch.instanceId, cardId: ch.cardId, owner: ch.owner });
            for (const eq of ch.equips) state.players[eq.owner].graveyard.push(eq);
            count++;
          }
        }
        for (let iz = 0; iz < 3; iz++) {
          const it = p.items[iz];
          if (it && getCard(it.cardId).name.toLowerCase() === targetName) {
            destroyItemZone(state, s, iz, "Vernichtung");
            count++;
          }
        }
      }
      addLog(state, seat, `[Vernichtung] ${count} Exemplar(e) von "${action.cardName}" auf den Friedhof gelegt.`, "sandbox");
      return { ok: true };
    }

    case "SANDBOX_SEARCH_DECK": {
      const deckArr = action.deck === "A" ? player.equipDeck : player.mainDeck;
      const idx = deckArr.findIndex((c) => c.instanceId === action.instanceId);
      if (idx === -1) return { ok: false, error: "Karte nicht im Deck gefunden." };
      const [found] = deckArr.splice(idx, 1);
      // Rule: Deck is shuffled every time a card is taken from it!
      if (action.deck === "A") player.equipDeck = shuffle(player.equipDeck, rng);
      else player.mainDeck = shuffle(player.mainDeck, rng);

      const def = getCard(found.cardId);
      if (action.destination === "hand") {
        if (action.deck === "A") player.handA.push(found);
        else player.handM.push(found);
        addLog(state, seat, `[Deck-Suche] ${player.name} sucht "${def.name}" auf die Hand (Deck gemischt).`, "sandbox");
      } else if (action.destination === "graveyard") {
        player.graveyard.push(found);
        addLog(state, seat, `[Deck-Suche] ${player.name} legt "${def.name}" vom Deck auf den Friedhof (Deck gemischt).`, "sandbox");
      } else if (action.destination === "field" && def.kind === "character") {
        const z = action.zoneIndex ?? player.characters.findIndex((c) => c === null);
        if (z < 0 || z > 3 || player.characters[z] !== null) return { ok: false, error: "Keine freie Charakterzone." };
        player.characters[z] = {
          instanceId: found.instanceId,
          cardId: found.cardId,
          owner: found.owner,
          currentHp: def.hp,
          maxHp: def.hp,
          shields: 0,
          counters: def.name === "Naruto" ? 1 : def.name === "Franky" ? 3 : 0,
          poisonTurns: 0,
          statuses: [],
          incurableStatuses: [],
          abilityUsed: false,
          abilityDisabled: false,
          movedThisTurn: false,
          interactedThisTurn: true,
          summonedTurn: state.turnNumber,
          equips: [],
          extraAttributes: [],
          overrideAnime: null,
          bonusDamage: 0,
          notes: "",
        };
        addLog(state, seat, `[Deck-Suche] ${player.name} spielt "${def.name}" direkt vom Deck aus (Deck gemischt).`, "sandbox");
      }
      return { ok: true };
    }

    case "SANDBOX_MOVE_FROM_GRAVE": {
      const source = state.players[action.sourceSeat];
      const idx = source.graveyard.findIndex((c) => c.instanceId === action.instanceId);
      if (idx === -1) return { ok: false, error: "Karte nicht im Friedhof." };
      const [card] = source.graveyard.splice(idx, 1);
      const def = getCard(card.cardId);

      if (action.destination === "hand") {
        if (def.deck === "A") player.handA.push(card);
        else player.handM.push(card);
        addLog(state, seat, `[Friedhof] "${def.name}" auf die Hand genommen.`, "sandbox");
      } else if (action.destination === "deck") {
        const owner = state.players[card.owner];
        if (def.deck === "A") {
          owner.equipDeck.push(card);
          owner.equipDeck = shuffle(owner.equipDeck, rng);
        } else {
          owner.mainDeck.push(card);
          owner.mainDeck = shuffle(owner.mainDeck, rng);
        }
        addLog(state, seat, `[Friedhof] "${def.name}" zurück ins Deck gemischt.`, "sandbox");
      } else if (action.destination === "field" && def.kind === "character") {
        const z = action.zoneIndex ?? player.characters.findIndex((c) => c === null);
        if (z < 0 || z > 3 || player.characters[z] !== null) return { ok: false, error: "Keine freie Charakterzone." };
        player.characters[z] = {
          instanceId: card.instanceId,
          cardId: card.cardId,
          owner: card.owner,
          currentHp: def.hp,
          maxHp: def.hp,
          shields: 0,
          counters: 0,
          poisonTurns: 0,
          statuses: [],
          incurableStatuses: [],
          abilityUsed: false,
          abilityDisabled: false,
          movedThisTurn: false,
          interactedThisTurn: true,
          summonedTurn: state.turnNumber,
          equips: [],
          extraAttributes: [],
          overrideAnime: null,
          bonusDamage: 0,
          notes: "Vom Friedhof",
        };
        addLog(state, seat, `[Friedhof] "${def.name}" auf das Spielfeld gerufen!`, "sandbox");
      }
      return { ok: true };
    }

    case "SANDBOX_SWAP_ZONES": {
      const target = state.players[action.targetSeat];
      if (action.zoneKind === "character") {
        if (action.fromIndex < 0 || action.fromIndex > 3 || action.toIndex < 0 || action.toIndex > 3) {
          return { ok: false, error: "Ungültige Charakterzone." };
        }
        const tmp = target.characters[action.fromIndex];
        target.characters[action.fromIndex] = target.characters[action.toIndex];
        target.characters[action.toIndex] = tmp;
        addLog(state, seat, `[Room/Shift] Charakterzonen ${action.fromIndex + 1} ↔ ${action.toIndex + 1} getauscht.`, "sandbox");
      } else {
        if (action.fromIndex < 0 || action.fromIndex > 2 || action.toIndex < 0 || action.toIndex > 2) {
          return { ok: false, error: "Ungültige Itemzone." };
        }
        const tmp = target.items[action.fromIndex];
        target.items[action.fromIndex] = target.items[action.toIndex];
        target.items[action.toIndex] = tmp;
        addLog(state, seat, `[Room/Shift] Itemzonen ${action.fromIndex + 1} ↔ ${action.toIndex + 1} getauscht.`, "sandbox");
      }
      return { ok: true };
    }

    case "SANDBOX_PEEK_TOP": {
      const target = state.players[action.targetSeat];
      const deckArr = action.deck === "A" ? target.equipDeck : target.mainDeck;
      const cards = deckArr.slice(0, Math.min(5, Math.max(1, action.count)));
      state.peek = {
        viewer: seat,
        targetSeat: action.targetSeat,
        deck: action.deck,
        cards,
      };
      addLog(
        state,
        seat,
        `[Peek] ${player.name} schaut sich die obersten ${cards.length} Karte(n) von ${target.name}s ${action.deck}-Deck an.`,
        "sandbox"
      );
      return { ok: true };
    }

    case "SANDBOX_CLOSE_PEEK": {
      if (state.peek && action.shuffleAfter) {
        const target = state.players[state.peek.targetSeat];
        if (state.peek.deck === "A") target.equipDeck = shuffle(target.equipDeck, rng);
        else target.mainDeck = shuffle(target.mainDeck, rng);
        addLog(state, seat, `[Peek] ${target.name}s ${state.peek.deck}-Deck wurde gemischt.`, "sandbox");
      }
      state.peek = null;
      return { ok: true };
    }

    case "SANDBOX_TOGGLE_REVEAL_HAND": {
      const target = state.players[action.targetSeat];
      target.handRevealedToOpponent = !target.handRevealedToOpponent;
      addLog(
        state,
        seat,
        `[Sicht] Hand von ${target.name} ist jetzt ${target.handRevealedToOpponent ? "offengelegt" : "wieder verdeckt"}.`,
        "sandbox"
      );
      return { ok: true };
    }

    case "SANDBOX_ROLL_DIE": {
      const roll = Math.floor(rng() * action.sides) + 1;
      addLog(state, seat, `🎲 ${player.name} würfelt (1–${action.sides}): **${roll}**!`, "sandbox");
      return { ok: true };
    }

    case "SANDBOX_FLIP_COIN": {
      const result = rng() < 0.5 ? "Kopf" : "Zahl";
      addLog(state, seat, `🪙 ${player.name} wirft eine Münze: **${result}**!`, "sandbox");
      return { ok: true };
    }

    case "SANDBOX_RESET_ABILITY": {
      const char = state.players[action.targetSeat].characters[action.charZone];
      if (!char) return { ok: false, error: "Kein Charakter in dieser Zone." };
      char.abilityUsed = false;
      char.abilityDisabled = false;
      addLog(state, seat, `[Sandbox] Fähigkeit von ${getCard(char.cardId).name} zurückgesetzt.`, "sandbox");
      return { ok: true };
    }

    case "SANDBOX_DISABLE_ABILITY": {
      const char = state.players[action.targetSeat].characters[action.charZone];
      if (!char) return { ok: false, error: "Kein Charakter in dieser Zone." };
      char.abilityDisabled = action.disabled;
      if (action.disabled) {
        for (const cl of state.chain) {
          if (cl.sourceKind === "ability" && cl.instanceId === char.instanceId) cl.negated = true;
        }
      }
      addLog(
        state,
        seat,
        `[Sandbox] Fähigkeit von ${getCard(char.cardId).name} ${action.disabled ? "deaktiviert" : "reaktiviert"}.`,
        "sandbox"
      );
      return { ok: true };
    }

    case "SANDBOX_DISCARD_HAND": {
      const arr = action.fromHand === "A" ? player.handA : player.handM;
      const idx = arr.findIndex((c) => c.instanceId === action.instanceId);
      if (idx === -1) return { ok: false, error: "Karte nicht auf der Hand." };
      const [card] = arr.splice(idx, 1);
      player.graveyard.push(card);
      addLog(state, seat, `[Abwerfen] ${player.name} wirft "${getCard(card.cardId).name}" ab.`, "sandbox");
      return { ok: true };
    }

    case "SANDBOX_MILL": {
      const arr = action.deck === "A" ? player.equipDeck : player.mainDeck;
      const milled: string[] = [];
      for (let i = 0; i < action.count; i++) {
        const c = arr.shift();
        if (!c) break;
        player.graveyard.push(c);
        milled.push(getCard(c.cardId).name);
      }
      addLog(
        state,
        seat,
        `[Mill] ${player.name} legt ${milled.length} Karte(n) vom ${action.deck}-Deck auf den Friedhof: ${milled.join(", ")}.`,
        "sandbox"
      );
      return { ok: true };
    }

    case "SANDBOX_NEGATE_CHAIN_TOP": {
      if (state.chain.length === 0) return { ok: false, error: "Keine aktive Kette." };
      const top = state.chain[state.chain.length - 1];
      top.negated = true;
      addLog(state, seat, `[Kette] Kettenglied "${top.label}" wurde negiert!`, "chain");
      return { ok: true };
    }
  }
}

export function getClientView(state: GameState, viewerSeat: PlayerSeat): ClientGameView {
  const toPublic = (p: PlayerState): PlayerPublicView => {
    const isSelf = p.seat === viewerSeat;
    const canSeeHand = isSelf || p.handRevealedToOpponent;
    return {
      seat: p.seat,
      name: p.name,
      connected: p.connected,
      ready: p.ready,
      deckName: p.deckName,
      lp: p.lp,
      chosenAttributes: p.chosenAttributes,
      mainDeckCount: p.mainDeck.length,
      equipDeckCount: p.equipDeck.length,
      mainDeck: isSelf ? p.mainDeck : null,
      equipDeck: isSelf ? p.equipDeck : null,
      handMCount: p.handM.length,
      handACount: p.handA.length,
      handM: canSeeHand ? p.handM : null,
      handA: canSeeHand ? p.handA : null,
      characters: p.characters,
      items: p.items,
      graveyard: p.graveyard,
      playedCardNamesThisTurn: p.playedCardNamesThisTurn,
      freeSummonUsed: p.freeSummonUsed,
      hpAllowanceRemaining: p.hpAllowanceRemaining,
      mulliganDone: p.mulliganDone,
      handRevealedToOpponent: p.handRevealedToOpponent,
    };
  };

  return {
    roomCode: state.roomCode,
    mode: state.mode,
    viewerSeat,
    phase: state.phase,
    turnNumber: state.turnNumber,
    activeSeat: state.activeSeat,
    firstPlayerSeat: state.firstPlayerSeat,
    starterChooserSeat: state.starterChooserSeat,
    attributePickerSeat: state.attributePickerSeat,
    prioritySeat: state.prioritySeat,
    consecutivePasses: state.consecutivePasses,
    pendingPhaseAdvance: state.pendingPhaseAdvance,
    chain: state.chain,
    players: [toPublic(state.players[0]), toPublic(state.players[1])],
    winner: state.winner,
    winReason: state.winReason,
    matchScore: state.matchScore,
    bestOf: state.bestOf,
    peek: state.peek && state.peek.viewer === viewerSeat ? state.peek : null,
    log: state.log,
    seq: state.seq,
  };
}
