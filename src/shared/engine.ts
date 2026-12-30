import { ALL_ANIMES, getCard, getCharacterCard, getItemCard, validateDeck } from "./cards";
import {
  ALL_ATTRIBUTES,
  MAGIC_ATTRIBUTES,
  NEGATIVE_STATUSES,
  type Attribute,
  type BattleLogEntry,
  type BoardCharacter,
  type CardInstance,
  type ChainLink,
  type CharacterCard,
  type CharacterMove,
  type ChoiceOption,
  type ClientGameView,
  type DeckList,
  type DeckType,
  type GameAction,
  type GameState,
  type ItemCard,
  type PendingChoice,
  type PlayerPublicView,
  type PlayerSeat,
  type PlayerState,
  type StarDressForm,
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
    avatar: "",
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
    playedCardNamesAllGame: [],
    kuromeKilledLastRound: [],
    kuromeKilledThisRound: [],
    roterFadenMillUsedTurn: -1,
    freeSummonUsed: false,
    hpAllowanceRemaining: 60,
    cannotDrawMainThisTurn: false,
    cannotSummonThisTurn: false,
    cannotAttackThisTurn: false,
    cannotUseMovesThisTurn: false,
    strategistCharZone: null,
    trappedCharZones: [],
    keysPlayedThisRound: 0,
    keysLockedUntilTurn: null,
    interactedAnyThisTurn: false,
    mulliganDone: false,
    handRevealedToOpponent: false,
    allowSpectatorHand: false,
  };
}

const PASSIVE_OR_AUTO_ABILITY_NAMES = new Set([
  "Akame",
  "Mei Hatsume",
  "Naruto",
  "Hidan",
  "Luffy",
  "Gon",
]);

export function isCharacterAbilityManuallyActivatable(card: CharacterCard): boolean {
  if (card.name === "Sasuke") return true;
  if (card.ability.likelyPassive) return false;
  return !PASSIVE_OR_AUTO_ABILITY_NAMES.has(card.name);
}

function createBoardCharacter(inst: CardInstance, turnNumber: number, note = ""): BoardCharacter {
  const charCard = getCharacterCard(inst.cardId)!;
  const startCounters = charCard.name === "Naruto" ? 1 : charCard.name === "Franky" ? 3 : 0;
  return {
    instanceId: inst.instanceId,
    cardId: inst.cardId,
    owner: inst.owner,
    currentHp: charCard.hp,
    maxHp: charCard.hp,
    shields: 0,
    counters: startCounters,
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
    sasukeAmaterasuUsed: false,
    sasukeMoveBurnUsedRound: -1,
    takemichiUsedRound: -1,
    abilityUsed: false,
    abilityDisabled: false,
    abilityDisabledUntilTurn: null,
    magicAttacksBlockedUntilTurn: null,
    movesUsedThisTurn: 0,
    movedThisTurn: false,
    interactedThisTurn: true,
    summonedTurn: turnNumber,
    equips: [],
    extraAttributes: [],
    overrideAnime: null,
    bonusDamage: 0,
    timedEffects: [],
    notes: note,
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
    drawStepCompleted: true,
    lastEventLabel: null,
    consecutivePasses: 0,
    pendingPhaseAdvance: null,
    chain: [],
    players: [createEmptyPlayer(0, "Spieler 1"), createEmptyPlayer(1, "Spieler 2")],
    winner: null,
    winReason: null,
    matchScore: [0, 0],
    bestOf,
    lastLoserSeat: null,
    recentMoves: [],
    peek: null,
    pendingChoice: null,
    log: [],
    seq: 0,
  };
}

function otherSeat(seat: PlayerSeat): PlayerSeat {
  return seat === 0 ? 1 : 0;
}

export function getCharacterMoves(char: BoardCharacter): CharacterMove[] {
  const base = getCharacterCard(char.cardId)?.moves ?? [];
  return [...base, ...char.extraMoves];
}

export function areEquipsIgnoredInBattle(state: GameState): boolean {
  if (state.phase !== "BATTLE") return false;
  for (const p of state.players) {
    for (const c of p.characters) {
      if (c && getCard(c.cardId).name === "Eustass Kidd" && !isAbilityPassiveDisabled(state, c)) {
        return true;
      }
    }
  }
  return false;
}

const AKATSUKI_REQUIRED = [
  "Kisame",
  "Amaterasu",
  "Hidan",
  "Kopfgeld",
  "Menschenmarionette",
  "Kunst der Explosion",
];

function recordCardPlayed(state: GameState, seat: PlayerSeat, cardName: string) {
  const p = state.players[seat];
  if (!p.playedCardNamesAllGame.includes(cardName)) {
    p.playedCardNamesAllGame.push(cardName);
  }
  checkAkatsukiWin(state, seat);
}

function checkAkatsukiWin(state: GameState, seat: PlayerSeat) {
  if (state.winner !== null) return;
  if (!hasActivePerma(state, seat, "Akatsuki-Versammlung")) return;
  const played = state.players[seat].playedCardNamesAllGame;
  if (AKATSUKI_REQUIRED.every((req) => played.includes(req))) {
    finishGame(state, seat, "Akatsuki-Versammlung: Alle 6 Akatsuki-Karten ausgespielt!");
  }
}

const STAR_DRESS_MOVES: Record<"Taurus" | "Aries", CharacterMove> = {
  Taurus: {
    name: "Erdwelle",
    description: "macht Erde-Schaden, greift gegenüberliegenden Charakter an, Flächenschaden 1",
    raw: "Erdwelle (macht Erde-Schaden, greift gegenüberliegenden Charakter an, Flächenschaden 1) 30",
    isAttack: true,
    damage: 30,
    damageFormula: null,
    aoeLevel: 1,
    multiHit: 1,
    unstoppable: false,
    incurable: false,
    hitsAllEnemies: false,
    hitsOpposite: true,
    statusEffects: [],
  },
  Aries: {
    name: "Wool Shield",
    description: "Lucy erhält 1 Schild",
    raw: "Wool Shield (Lucy erhält 1 Schild)",
    isAttack: false,
    damage: null,
    damageFormula: null,
    aoeLevel: 0,
    multiHit: 1,
    unstoppable: false,
    incurable: false,
    hitsAllEnemies: false,
    hitsOpposite: false,
    statusEffects: [],
  },
};

const SHAMSHIR_MOVE: CharacterMove = {
  name: "Schwerthieb (Shamshir)",
  description: "Windangriff (verdoppelt bei Vollmond)",
  raw: "Schwerthieb 30 (Windangriff)",
  isAttack: true,
  damage: 30,
  damageFormula: null,
  aoeLevel: 0,
  multiHit: 1,
  unstoppable: false,
  incurable: false,
  hitsAllEnemies: false,
  hitsOpposite: false,
  statusEffects: [],
};

const GEASS_MOVE: CharacterMove = {
  name: "Geass",
  description: "Wähle einen gegnerischen Charakter und lasse ihn einen seiner Moves gegen ein beliebiges Ziel nutzen (1x pro Charakter)",
  raw: "Geass (Wähle einen gegnerischen Charakter und lasse ihn einen seiner Moves gegen einen beliebigen Charakter nutzen)",
  isAttack: false,
  damage: null,
  damageFormula: null,
  aoeLevel: 0,
  multiHit: 1,
  unstoppable: false,
  incurable: false,
  hitsAllEnemies: false,
  hitsOpposite: false,
  statusEffects: [],
};

function applyStarDressForm(state: GameState, seat: PlayerSeat, form: StarDressForm) {
  const player = state.players[seat];
  const lucy = player.characters.find(
    (c) =>
      c !== null &&
      getCard(c.cardId).name === "Lucy" &&
      c.equips.some((e) => getCard(e.cardId).name === "Star Dress")
  );
  if (!lucy) return;

  // Replace previous Star Dress bonus moves
  lucy.extraMoves = lucy.extraMoves.filter((m) => m.name !== "Erdwelle" && m.name !== "Wool Shield");
  lucy.starDressForm = form;

  if (form === "Taurus") lucy.extraMoves.push({ ...STAR_DRESS_MOVES.Taurus });
  if (form === "Aries") lucy.extraMoves.push({ ...STAR_DRESS_MOVES.Aries });

  addLog(state, seat, `✨ Star Dress aktiviert: Lucy nimmt die ${form}-Form an!`, "action");
}

function triggerUravityRelease(state: GameState, uravitySeat: PlayerSeat, rng: RngFn, reason: string) {
  const oppSeat = otherSeat(uravitySeat);
  let hitAny = false;
  for (let z = 0; z < 4; z++) {
    const enemy = state.players[oppSeat].characters[z];
    if (enemy && enemy.uravityTouchedTurn !== null) {
      const elapsed = Math.max(1, state.turnNumber - enemy.uravityTouchedTurn);
      enemy.uravityTouchedTurn = null;
      hitAny = true;
      applyDamageToCharacter(state, oppSeat, z, elapsed * 10, "Normal", false, rng, true);
    }
  }
  if (hitAny) {
    addLog(state, uravitySeat, `Uravity (${reason}): Berührte Gegner erleiden Schaden nach vergangenen Zügen × 10!`, "combat");
  }
}

export function getEffectiveAttributes(char: BoardCharacter): Attribute[] {
  const tempAttr = char.timedEffects.find((e) => e.kind === "TEMP_ATTRIBUTE")?.attribute;
  if (tempAttr) return [tempAttr];
  if (char.starDressForm === "Aquarius") return ["Wasser"];
  if (char.starDressForm === "Taurus") return ["Kampf"];
  if (char.starDressForm === "Virgo") return ["Erde"];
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

function isAbilityPassiveDisabled(_state: GameState, char: BoardCharacter): boolean {
  return char.abilityDisabled;
}

function matchesNamedCharacter(state: GameState, char: BoardCharacter, targetName: string): boolean {
  const name = getCard(char.cardId).name;
  if (name === targetName) return true;
  if (name === "Chelsea" && !isAbilityPassiveDisabled(state, char)) return true;
  return false;
}

function clearEquipsFromItemZones(state: GameState, charInstanceId: string) {
  for (const p of state.players) {
    for (let iz = 0; iz < 3; iz++) {
      const it = p.items[iz];
      if (it && it.equippedToInstanceId === charInstanceId) {
        p.items[iz] = null;
      }
    }
  }
}

function attachEquipToItemZone(
  state: GameState,
  seat: PlayerSeat,
  inst: CardInstance,
  targetChar: BoardCharacter,
  preferredZone?: number
): { ok: boolean; error?: string; zone?: number } {
  const player = state.players[seat];
  const itemDef = getItemCard(inst.cardId)!;

  // Zorros Schwert can stack onto an existing Zorros Schwert item zone equipped to the same character
  if (itemDef.name === "Zorros Schwert") {
    const existingIdx = player.items.findIndex(
      (it) =>
        it !== null &&
        getCard(it.cardId).name === "Zorros Schwert" &&
        it.equippedToInstanceId === targetChar.instanceId
    );
    if (existingIdx !== -1) {
      const existing = player.items[existingIdx]!;
      existing.stackedCards = existing.stackedCards ? [...existing.stackedCards, inst] : [inst];
      return { ok: true, zone: existingIdx };
    }
  }

  let zone = preferredZone;
  if (zone === undefined || zone < 0 || zone > 2 || player.items[zone] !== null) {
    zone = player.items.findIndex((z) => z === null);
  }
  if (zone < 0 || zone > 2 || player.items[zone] !== null) {
    return { ok: false, error: "Keine freie Item-Zone für dieses Equip verfügbar (max. 3)." };
  }

  player.items[zone] = {
    instanceId: inst.instanceId,
    cardId: inst.cardId,
    owner: inst.owner,
    itemType: "Equip",
    counters: 0,
    interactedThisTurn: true,
    equippedToInstanceId: targetChar.instanceId,
  };
  return { ok: true, zone };
}

function addTogeCounters(
  state: GameState,
  seat: PlayerSeat,
  zone: number,
  amount: number,
  rng: RngFn
): boolean {
  const char = state.players[seat].characters[zone];
  if (!char || getCard(char.cardId).name !== "Toge" || isAbilityPassiveDisabled(state, char)) return false;
  char.counters += amount;
  if (char.counters >= 4) {
    addLog(state, seat, `💀 Rückhall! Toge erreicht ${char.counters}/4 Zähler und wird zerstört!`, "combat");
    destroyCharacter(state, seat, zone, "Rückhall (4 Zähler)", rng);
    return true;
  }
  return false;
}

export function isCharacterUntargetable(state: GameState | null, seat: PlayerSeat, char: BoardCharacter): boolean {
  if (char.statuses.includes("Unangreifbar")) return true;
  if (!state) return false;
  const card = getCharacterCard(char.cardId);
  if (!card) return false;
  // Wave: "Fass Kurome nicht an!" -> Kurome is unangreifbar while owner has active Wave
  if (card.name === "Kurome") {
    const hasWave = state.players[seat].characters.some(
      (ally) =>
        ally !== null &&
        getCharacterCard(ally.cardId)?.name === "Wave" &&
        !isAbilityPassiveDisabled(state, ally)
    );
    if (hasWave) return true;
  }
  // Meer: Juvia (and Chelsea via Gaea Foundation!) is unangreifbar
  if (matchesNamedCharacter(state, char, "Juvia") && hasActivePerma(state, "ANY", "Meer")) {
    return true;
  }
  return false;
}

export function canCharacterAttackDirect(opponent: PlayerState, state?: GameState): boolean {
  const chars = opponent.characters.filter((c): c is BoardCharacter => c !== null);
  if (chars.length === 0) return true;
  return chars.every((c) => isCharacterUntargetable(state ?? null, opponent.seat, c));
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
  if (char.starDressForm === "Sagittarius") return true;
  if (matchesNamedCharacter(state, char, "Carrot") && hasActivePerma(state, "ANY", "Vollmond")) return true;
  if (
    matchesNamedCharacter(state, char, "Noelle") &&
    hasActivePerma(state, "ANY", "Meer") &&
    char.timedEffects.some((e) => e.kind === "VALKYRIE_DRESS")
  ) {
    return true;
  }
  if (
    matchesNamedCharacter(state, char, "Kisame") &&
    hasActivePerma(state, "ANY", "Meer") &&
    char.equips.some((e) => getCard(e.cardId).name === "Samehada")
  ) {
    return true;
  }
  return false;
}

export function getEffectiveMineCounters(state: GameState, char: BoardCharacter): number {
  const card = getCharacterCard(char.cardId);
  if (!card || card.name !== "Mine" || isAbilityPassiveDisabled(state, char)) return char.counters;
  let hpCounters = 0;
  if (char.currentHp < 10) hpCounters = 3;
  else if (char.currentHp < 30) hpCounters = 2;
  else if (char.currentHp < 50) hpCounters = 1;
  const negCount = char.statuses.filter((s) => NEGATIVE_STATUSES.includes(s)).length;
  return hpCounters + negCount + char.counters;
}

interface EquipRestriction {
  allowedChars?: string[];
  allowedAnime?: string;
}

const EQUIP_RESTRICTIONS: Record<string, EquipRestriction> = {
  Grimoire: { allowedAnime: "Black Clover" },
  Murasame: { allowedChars: ["Akame"] },
  Mastema: { allowedChars: ["Wave"] },
  Bell: { allowedChars: ["Yuno"] },
  Blitzflammendrachenmodus: { allowedChars: ["Natsu"] },
  Schatteneisendrachenmodus: { allowedChars: ["Gajeel"] },
  Samehada: { allowedChars: ["Kisame"] },
  "Devil Slayer": { allowedChars: ["Gray"] },
  "Star Dress": { allowedChars: ["Lucy"], allowedAnime: "Fairy Tail" },
  "Raid-Suit": { allowedChars: ["Reiju", "Sanji"] },
  "Zorros Schwert": { allowedChars: ["Zorro"] },
  Lesezeichen: { allowedChars: ["Chrollo"] },
};

export function validateEquipTarget(
  state: GameState,
  itemDef: ItemCard,
  targetChar: BoardCharacter
): { ok: boolean; error?: string } {
  const targetDef = getCharacterCard(targetChar.cardId);
  if (!targetDef) return { ok: false, error: "Ungültiges Equip-Ziel." };

  const passiveActive = !isAbilityPassiveDisabled(state, targetChar);
  const isMei = targetDef.name === "Mei Hatsume" && passiveActive;
  const isChelsea = targetDef.name === "Chelsea" && passiveActive;

  const maxEquips = isMei
    ? 2
    : itemDef.name === "Zorros Schwert" && (targetDef.name === "Zorro" || isChelsea)
      ? 3
      : 1;

  if (targetChar.equips.length >= maxEquips) {
    return { ok: false, error: `${targetDef.name} kann kein weiteres Equip-Item tragen (Max ${maxEquips}).` };
  }

  // Mei Hatsume ignores ALL name and anime restrictions
  if (isMei) return { ok: true };

  const rule = EQUIP_RESTRICTIONS[itemDef.name];
  if (!rule) return { ok: true };

  // Chelsea (Gaea Foundation): items mentioning a character by name also work on Chelsea
  if (rule.allowedChars) {
    if (isChelsea) return { ok: true };
    if (!rule.allowedChars.includes(targetDef.name)) {
      return {
        ok: false,
        error: `"${itemDef.name}" kann nur auf ${rule.allowedChars.join(" oder ")} ausgerüstet werden.`,
      };
    }
  }

  if (rule.allowedAnime) {
    const anime = getEffectiveAnime(targetChar);
    if (anime.toLowerCase() !== rule.allowedAnime.toLowerCase()) {
      return {
        ok: false,
        error: `"${itemDef.name}" kann nur auf einen "${rule.allowedAnime}"-Charakter ausgerüstet werden.`,
      };
    }
  }

  return { ok: true };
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
  options: {
    incurable?: boolean;
    bypassImmunity?: boolean;
    expiresAfterTurn?: number;
    lockedByInstanceId?: string;
  } = {}
): boolean {
  if (!options.bypassImmunity && checkStatusImmunity(char, status)) {
    addLog(state, "SYSTEM", `${getCard(char.cardId).name} ist immun gegen ${status}.`, "combat");
    return false;
  }
  if (!char.statuses.includes(status)) {
    char.statuses.push(status);
  }
  if (options.incurable && !char.incurableStatuses.includes(status)) {
    char.incurableStatuses.push(status);
  }
  if (options.expiresAfterTurn !== undefined) {
    const prev = char.statusExpiries[status];
    char.statusExpiries[status] = prev !== undefined ? Math.max(prev, options.expiresAfterTurn) : options.expiresAfterTurn;
  }
  if (status === "Gesperrt") {
    char.shields = 0;
    char.counters = 0;
    if (options.lockedByInstanceId) {
      char.lockedByInstanceId = options.lockedByInstanceId;
    }
  }
  return true;
}

function drawFromDeck(
  state: GameState,
  seat: PlayerSeat,
  deck: DeckType,
  ignoreALimit = false,
  isTurnDraw = false
): CardInstance | null {
  const player = state.players[seat];
  if (deck === "M" && !isTurnDraw && player.cannotDrawMainThisTurn) {
    addLog(
      state,
      seat,
      `${player.name} darf diesen Zug keine weiteren M-Deck-Karten ziehen (Das Herz der Karten).`,
      "info"
    );
    return null;
  }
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

function releaseLinkedLocks(state: GameState, sourceInstanceId: string) {
  for (const p of state.players) {
    for (const c of p.characters) {
      if (c && c.lockedByInstanceId === sourceInstanceId) {
        c.statuses = c.statuses.filter((s) => s !== "Gesperrt");
        delete c.statusExpiries["Gesperrt"];
        c.lockedByInstanceId = null;
        addLog(
          state,
          "SYSTEM",
          `Sperrung auf ${getCard(c.cardId).name} endet automatisch (Verursacher zerstört).`,
          "info"
        );
      }
    }
  }
}

function destroyCharacter(
  state: GameState,
  seat: PlayerSeat,
  zoneIndex: number,
  reason: string,
  rng: RngFn,
  bypassIndestructible = false,
  attackerRef?: { seat: PlayerSeat; zone: number }
): boolean {
  const player = state.players[seat];
  const char = player.characters[zoneIndex];
  if (!char) return false;
  const charDef = getCharacterCard(char.cardId);

  // Hidan Yashin: indestructible while any enemy character on board is cursed by Hidan
  const isHidanYashin =
    charDef?.name === "Hidan" &&
    !isAbilityPassiveDisabled(state, char) &&
    state.players.some((p) => p.characters.some((c) => c !== null && c.cursedByHidanId === char.instanceId));

  const isTenrouProtected =
    hasActivePerma(state, seat, "Tenrou Jima") && getEffectiveAnime(char) === "Fairy Tail";
  if (!bypassIndestructible && (char.statuses.includes("Unzerstörbar") || isTenrouProtected || isHidanYashin)) {
    addLog(
      state,
      "SYSTEM",
      `${getCard(char.cardId).name} ist unzerstörbar${isHidanYashin ? " (Yashin)" : ""}!`,
      "combat"
    );
    return false;
  }

  // Roter Faden des Schicksals: prevent Black Clover battle destruction by milling 1 M (with Charmy) or discarding 1 hand card
  if (
    attackerRef &&
    hasActivePerma(state, seat, "Roter Faden des Schicksals") &&
    getEffectiveAnime(char) === "Black Clover"
  ) {
    const hasCharmy = player.characters.some((c) => c !== null && matchesNamedCharacter(state, c, "Charmy"));
    if (hasCharmy && player.roterFadenMillUsedTurn !== state.turnNumber && player.mainDeck.length > 0) {
      player.roterFadenMillUsedTurn = state.turnNumber;
      const milled = player.mainDeck.shift()!;
      player.graveyard.push(milled);
      char.currentHp = Math.max(10, char.currentHp);
      addLog(
        state,
        seat,
        `Roter Faden des Schicksals (Charmy-Bonus): 1 M-Karte gemillt – ${getCard(char.cardId).name} überlebt mit ${char.currentHp} HP!`,
        "combat"
      );
      return false;
    } else if (player.handM.length > 0) {
      const disc = player.handM.pop()!;
      player.graveyard.push(disc);
      char.currentHp = Math.max(10, char.currentHp);
      addLog(
        state,
        seat,
        `Roter Faden des Schicksals: "${getCard(disc.cardId).name}" abgeworfen – ${getCard(char.cardId).name} überlebt mit ${char.currentHp} HP!`,
        "combat"
      );
      return false;
    }
  }

  const equipsIgnored = areEquipsIgnoredInBattle(state);

  // Reinkarnationsgürtel: bounce instead of destroy (ignored by Eustass Kidd in Battle Phase!)
  const hasReincarnation =
    !equipsIgnored && char.equips.some((e) => getCard(e.cardId).name === "Reinkarnationsgürtel");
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

  const hadItem36 = !equipsIgnored && char.equips.some((e) => getCard(e.cardId).name === "Item 36");
  const wasBounty = char.bountyMarked;

  player.characters[zoneIndex] = null;
  clearEquipsFromItemZones(state, char.instanceId);
  const graveInst: CardInstance = {
    instanceId: char.instanceId,
    cardId: char.cardId,
    owner: char.owner,
  };
  state.players[char.owner].graveyard.push(graveInst);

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

  // Release any linked locks (Water Lock / Black Whip) and Chrollo stolen moves
  releaseLinkedLocks(state, char.instanceId);
  for (const p of state.players) {
    for (const c of p.characters) {
      if (c && c.stolenFromInstanceId === char.instanceId) {
        c.extraMoves = [];
        c.stolenFromInstanceId = null;
        addLog(state, "SYSTEM", `Chrollos gespeicherter Move entfernt (Ursprungscharakter zerstört).`, "info");
      }
    }
  }

  // Uravity death release: all touched enemy characters take elapsed turns * 10 damage!
  if (charDef?.name === "Uravity") {
    triggerUravityRelease(state, seat, rng, "Zerstörung");
  }

  // Kopfgeld (Kakuzu): destroying a bounty-marked character lets the opponent draw 2 cards!
  if (wasBounty) {
    const killerSeat = otherSeat(seat);
    drawFromDeck(state, killerSeat, "M");
    drawFromDeck(state, killerSeat, "M");
    addLog(state, killerSeat, `💰 Kopfgeld kassiert! ${state.players[killerSeat].name} zieht 2 Karten!`, "action");
  }

  // Kurome killed tracking
  if (attackerRef) {
    const attacker = state.players[attackerRef.seat].characters[attackerRef.zone];
    if (attacker && getCard(attacker.cardId).name === "Kurome") {
      state.players[attackerRef.seat].kuromeKilledThisRound.push(graveInst);
    }
    // Item 36 retaliation: destroys the character that defeated the equipped character!
    if (hadItem36 && attacker) {
      destroyCharacter(state, attackerRef.seat, attackerRef.zone, "Item 36", rng);
    }
  }

  return true;
}

function bounceCharacter(state: GameState, seat: PlayerSeat, zoneIndex: number): boolean {
  const player = state.players[seat];
  const char = player.characters[zoneIndex];
  if (!char) return false;
  player.characters[zoneIndex] = null;
  clearEquipsFromItemZones(state, char.instanceId);
  state.players[char.owner].handM.push({
    instanceId: char.instanceId,
    cardId: char.cardId,
    owner: char.owner,
  });
  for (const eq of char.equips) {
    state.players[eq.owner].graveyard.push(eq);
  }
  addLog(
    state,
    seat,
    `${getCard(char.cardId).name} wurde auf die Hand gebounct${char.equips.length > 0 ? " (Equip(s) auf Friedhof)" : ""}.`,
    "action"
  );
  releaseLinkedLocks(state, char.instanceId);
  return true;
}

function isItemProtectedByEffect(state: GameState, seat: PlayerSeat): boolean {
  return state.players[seat].characters.some(
    (c) => c !== null && c.timedEffects.some((e) => e.kind === "PROTECT_ITEMS")
  );
}

function destroyItemZone(state: GameState, seat: PlayerSeat, zoneIndex: number, reason: string): boolean {
  const player = state.players[seat];
  const item = player.items[zoneIndex];
  if (!item) return false;

  if (isItemProtectedByEffect(state, seat)) {
    addLog(
      state,
      seat,
      `Item "${getCard(item.cardId).name}" ist durch Handflächendrehung vor Zerstörung geschützt!`,
      "combat"
    );
    return false;
  }

  // Akatsuki-Versammlung protection: discard or mill another copy to prevent destruction
  if (getCard(item.cardId).name === "Akatsuki-Versammlung") {
    const handCopyIdx = player.handM.findIndex((c) => getCard(c.cardId).name === "Akatsuki-Versammlung");
    if (handCopyIdx !== -1) {
      const [copy] = player.handM.splice(handCopyIdx, 1);
      player.graveyard.push(copy);
      addLog(state, seat, `Akatsuki-Versammlung schützt sich selbst (Kopie von Hand abgeworfen)!`, "combat");
      return false;
    }
    const deckCopyIdx = player.mainDeck.findIndex((c) => getCard(c.cardId).name === "Akatsuki-Versammlung");
    if (deckCopyIdx !== -1) {
      const [copy] = player.mainDeck.splice(deckCopyIdx, 1);
      player.graveyard.push(copy);
      addLog(state, seat, `Akatsuki-Versammlung schützt sich selbst (Kopie vom M-Deck gemillt)!`, "combat");
      return false;
    }
  }

  player.items[zoneIndex] = null;
  const destroyedCards: CardInstance[] = [
    { instanceId: item.instanceId, cardId: item.cardId, owner: item.owner },
    ...(item.stackedCards ?? []),
  ];
  for (const dc of destroyedCards) {
    state.players[dc.owner].graveyard.push(dc);
  }

  // If this was an Equip-Item in an Item-Zone, detach it from its equipped character!
  if (item.equippedToInstanceId) {
    const destroyedIds = new Set(destroyedCards.map((d) => d.instanceId));
    for (const p of state.players) {
      for (const ch of p.characters) {
        if (!ch || ch.instanceId !== item.equippedToInstanceId) continue;
        ch.equips = ch.equips.filter((e) => !destroyedIds.has(e.instanceId));
        const eqName = getCard(item.cardId).name;
        if (eqName === "Shamshir") {
          ch.extraMoves = ch.extraMoves.filter((m) => m.name !== SHAMSHIR_MOVE.name);
        }
        if (eqName === "Geass") {
          ch.extraMoves = ch.extraMoves.filter((m) => m.name !== GEASS_MOVE.name);
        }
      }
    }
  }

  // If Mirai Nikki or Shinigamiaugen left the field, hide opponent hand again unless another reveal Perma stays active
  const destroyedName = getCard(item.cardId).name;
  if (destroyedName === "Mirai Nikki" || destroyedName === "Shinigamiaugen") {
    const stillRevealing =
      hasActivePerma(state, seat, "Mirai Nikki") || hasActivePerma(state, seat, "Shinigamiaugen");
    if (!stillRevealing) {
      state.players[otherSeat(seat)].handRevealedToOpponent = false;
    }
  }

  // Shutdown + Eraserhead combo (#23): once Shutdown leaves the board, any expired disabled abilities reactivate!
  if (destroyedName === "Shutdown" && !hasActivePerma(state, "ANY", "Shutdown")) {
    for (const s of [0, 1] as PlayerSeat[]) {
      for (const ch of state.players[s].characters) {
        if (ch && ch.abilityDisabled && ch.abilityDisabledUntilTurn !== null && state.turnNumber > ch.abilityDisabledUntilTurn) {
          ch.abilityDisabled = false;
          ch.abilityDisabledUntilTurn = null;
          addLog(state, s, `Shutdown zerstört: Fähigkeit von ${getCard(ch.cardId).name} ist wieder aktiv!`, "info");
        }
      }
    }
  }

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
  isEffectDamage = false,
  attackerRef?: { seat: PlayerSeat; zone: number },
  isYashinMirror = false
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

  // First magic/attack block timed effect (Yami Schwarzes Loch / Yuno Spirit Dive)
  const blockIdx = char.timedEffects.findIndex(
    (e) =>
      e.kind === "BLOCK_FIRST_MAGIC" &&
      (e.value === 1 || (sourceAttribute !== null && MAGIC_ATTRIBUTES.includes(sourceAttribute)))
  );
  if (blockIdx !== -1 && !isEffectDamage) {
    char.timedEffects.splice(blockIdx, 1);
    addLog(state, targetSeat, `${name} blockt den ersten Angriff vollständig!`, "combat");
    return 0;
  }

  // Gauche Real Double: remove 1 counter when attacked to prevent all damage
  if (card?.name === "Gauche" && !isEffectDamage && char.counters > 0) {
    char.counters -= 1;
    addLog(state, targetSeat, `🪞 Real Double: Gauche entfernt 1 Zähler und erleidet keinen Schaden!`, "combat");
    return 0;
  }

  // Passive immunities
  const targetAttrs = getEffectiveAttributes(char);
  if (!isAbilityPassiveDisabled(state, char) && card && sourceAttribute) {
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
    if (card.name === "Asta" && MAGIC_ATTRIBUTES.includes(sourceAttribute)) {
      addLog(state, targetSeat, `Antimagie! Asta ist immun gegen ${sourceAttribute}-Magieschaden.`, "combat");
      return 0;
    }
    if (
      card.name === "Juvia" &&
      (sourceAttribute === "Normal" || sourceAttribute === "Kampf" || sourceAttribute === "Metall")
    ) {
      addLog(state, targetSeat, `Water Body! Juvia ist immun gegen ${sourceAttribute}-Schaden.`, "combat");
      return 0;
    }
    if (card.name === "Killua" && (sourceAttribute === "Gift" || sourceAttribute === "Blitz")) {
      addLog(state, targetSeat, `Assassin Mode! Killua ist immun gegen ${sourceAttribute}-Schaden.`, "combat");
      return 0;
    }
  }

  // Raid-Suit immune to Feuer (ignored by Eustass Kidd in Battle Phase)
  if (
    !areEquipsIgnoredInBattle(state) &&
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

  // Shield absorbs 1 hit (Sekke's shield reflects 10 damage back to the attacker!)
  if (char.shields > 0) {
    char.shields -= 1;
    addLog(
      state,
      targetSeat,
      `Ein Schild auf ${name} fängt den Treffer ab (verbleibend: ${char.shields}).`,
      "combat"
    );
    if (card?.name === "Sekke" && attackerRef) {
      addLog(state, targetSeat, `💥 Sekke Magnum Cannon Ball: Angreifer erleidet 10 Rückstoßschaden!`, "combat");
      applyDamageToCharacter(state, attackerRef.seat, attackerRef.zone, 10, "Normal", false, rng, true);
    }
    return 0;
  }

  let finalDmg = amount;
  if (!unstoppable) {
    if (card?.name === "Killua" && !isAbilityPassiveDisabled(state, char)) {
      finalDmg = Math.max(0, finalDmg - 10);
    }
    // Noelle Nest des Wasserdrachen: STACKS across multiple casts & checks Valkyrie Dress dynamically (#17 & #20)!
    if (!isEffectDamage) {
      const nestEffects = char.timedEffects.filter((e) => e.kind === "NEST_SHIELD");
      let totalNestReduction = 0;
      for (const nest of nestEffects) {
        let val = 10;
        if (nest.sourceInstanceId) {
          const caster = state.players[targetSeat].characters.find(
            (c) => c !== null && c.instanceId === nest.sourceInstanceId
          );
          if (caster && caster.timedEffects.some((te) => te.kind === "VALKYRIE_DRESS")) {
            val = 20;
          }
        } else if (nest.value) {
          val = nest.value;
        }
        totalNestReduction += val;
      }
      if (totalNestReduction > 0) {
        finalDmg = Math.max(0, finalDmg - totalNestReduction);
      }
    }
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
  char.damageTakenThisRound += finalDmg;

  addLog(
    state,
    targetSeat,
    `${name} erleidet ${finalDmg} Schaden (${char.currentHp}/${char.maxHp} HP).`,
    "combat"
  );

  // Hidan Yashin damage mirror: cursed enemy takes the same damage!
  if (!isYashinMirror && card?.name === "Hidan" && !isAbilityPassiveDisabled(state, char) && finalDmg > 0) {
    for (const s of [0, 1] as PlayerSeat[]) {
      for (let z = 0; z < 4; z++) {
        const cursed = state.players[s].characters[z];
        if (cursed && cursed.cursedByHidanId === char.instanceId) {
          addLog(
            state,
            targetSeat,
            `🩸 Yashin spiegelt ${finalDmg} Schaden auf den verfluchten ${getCard(cursed.cardId).name}!`,
            "combat"
          );
          applyDamageToCharacter(state, s, z, finalDmg, "Dunkel", true, rng, true, undefined, true);
        }
      }
    }
  }

  if (char.currentHp <= 0) {
    destroyCharacter(state, targetSeat, targetZone, "HP auf 0", rng, false, attackerRef);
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
  state.drawStepCompleted = true;
  state.lastEventLabel = null;
  state.consecutivePasses = 0;
  state.pendingPhaseAdvance = null;
  state.recentMoves = [];
  state.peek = null;
  state.pendingChoice = null;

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
    p.playedCardNamesAllGame = [];
    p.kuromeKilledLastRound = [];
    p.kuromeKilledThisRound = [];
    p.roterFadenMillUsedTurn = -1;
    p.freeSummonUsed = false;
    p.hpAllowanceRemaining = 60;
    p.cannotDrawMainThisTurn = false;
    p.cannotSummonThisTurn = false;
    p.cannotAttackThisTurn = false;
    p.cannotUseMovesThisTurn = false;
    p.strategistCharZone = null;
    p.trappedCharZones = [];
    p.keysPlayedThisRound = 0;
    p.keysLockedUntilTurn = null;
    p.interactedAnyThisTurn = false;
    p.mulliganDone = false;
    p.handRevealedToOpponent = false;
    instantiateDeck(state, seat, p.deckList!, rng);

    for (let i = 0; i < 4; i++) drawFromDeck(state, seat, "M", true, true);
    drawFromDeck(state, seat, "A", true, true);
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

function processTurnExpirations(state: GameState, rng: RngFn) {
  const turn = state.turnNumber;

  for (const seat of [0, 1] as PlayerSeat[]) {
    const p = state.players[seat];
    // Reset per-round trackers on start of each new round (odd turns)
    if (turn % 2 === 1) {
      p.keysPlayedThisRound = 0;
      p.kuromeKilledLastRound = [...p.kuromeKilledThisRound];
      p.kuromeKilledThisRound = [];
      for (const ch of p.characters) {
        if (ch) {
          ch.damageTakenLastRound = ch.damageTakenThisRound;
          ch.damageTakenThisRound = 0;
        }
      }
    }
    if (p.keysLockedUntilTurn !== null && turn > p.keysLockedUntilTurn) {
      p.keysLockedUntilTurn = null;
    }

    for (let z = 0; z < 4; z++) {
      const char = p.characters[z];
      if (!char) continue;
      const charName = getCard(char.cardId).name;

      // Expire timed statuses
      const expiredStatuses: StatusEffect[] = [];
      for (const [st, expTurn] of Object.entries(char.statusExpiries) as [StatusEffect, number][]) {
        if (turn > expTurn) {
          expiredStatuses.push(st);
        }
      }
      if (expiredStatuses.length > 0) {
        for (const st of expiredStatuses) {
          char.statuses = char.statuses.filter((s) => s !== st);
          delete char.statusExpiries[st];
          if (st === "Vergiftung") char.poisonTurns = 0;
          if (st === "Gesperrt") char.lockedByInstanceId = null;
        }
        addLog(
          state,
          seat,
          `Timer abgelaufen: ${expiredStatuses.join(", ")} auf ${charName} beendet.`,
          "info"
        );
      }

      // Expire ability disable (stays disabled while Shutdown is on board — Eraserhead+Shutdown combo #23!)
      if (
        char.abilityDisabledUntilTurn !== null &&
        turn > char.abilityDisabledUntilTurn &&
        !hasActivePerma(state, "ANY", "Shutdown")
      ) {
        char.abilityDisabled = false;
        char.abilityDisabledUntilTurn = null;
        addLog(state, seat, `Fähigkeit von ${charName} ist wieder aktiv.`, "info");
      }

      // Expire magic attack block
      if (char.magicAttacksBlockedUntilTurn !== null && turn > char.magicAttacksBlockedUntilTurn) {
        char.magicAttacksBlockedUntilTurn = null;
        addLog(state, seat, `Magieangriffe von ${charName} sind wieder freigegeben.`, "info");
      }

      // Process timedEffects (including Mastema 2-round doom!)
      const remainingEffects = [];
      let mastemaTriggered = false;
      for (const eff of char.timedEffects) {
        if (turn > eff.expiresAfterTurn) {
          if (eff.kind === "MASTEMA_DOOM") {
            mastemaTriggered = true;
          } else {
            addLog(state, seat, `Effekt ${eff.kind} auf ${charName} ist abgelaufen.`, "info");
          }
        } else {
          remainingEffects.push(eff);
        }
      }
      char.timedEffects = remainingEffects;
      if (mastemaTriggered && p.characters[z]) {
        destroyCharacter(state, seat, z, "Mastema (nach 2 Runden)", rng);
      }
    }
  }
}

function enterDrawPhase(state: GameState, rng: RngFn) {
  state.turnNumber += 1;
  state.phase = "DRAW";
  state.drawStepCompleted = false;
  state.chain = [];
  state.consecutivePasses = 0;
  state.pendingPhaseAdvance = "MAIN";

  processTurnExpirations(state, rng);
  if (state.winner !== null) return;

  const active = state.players[state.activeSeat];
  active.playedCardNamesThisTurn = [];
  active.freeSummonUsed = hasActivePerma(state, state.activeSeat, "Deine Armut kotzt mich an");
  active.hpAllowanceRemaining = active.freeSummonUsed ? 80 : 60;
  active.cannotDrawMainThisTurn = false;
  active.cannotSummonThisTurn = false;
  active.cannotAttackThisTurn = false;
  active.cannotUseMovesThisTurn = false;
  active.strategistCharZone = null;
  active.interactedAnyThisTurn = false;

  for (const c of active.characters) {
    if (c) {
      c.movedThisTurn = false;
      c.movesUsedThisTurn = 0;
      c.interactedThisTurn = false;
    }
  }
  for (const it of active.items) {
    if (it) it.interactedThisTurn = false;
  }

  addLog(
    state,
    state.activeSeat,
    `Zug ${state.turnNumber} (${active.name}) – Draw-Phase: ${
      state.turnNumber === 1 ? "Ziehe 1 A-Deck-Karte (1. Zug)." : "Ziehe je 1 M- und A-Deck-Karte."
    }`,
    "system"
  );

  // Active player manually clicks deck / Draw button to draw cards
  state.prioritySeat = state.activeSeat;
}

function enterMainPhase(state: GameState) {
  state.phase = "MAIN";
  state.prioritySeat = state.activeSeat;
  state.lastEventLabel = null;
  state.consecutivePasses = 0;
  state.pendingPhaseAdvance = null;
  addLog(state, state.activeSeat, `Main-Phase von ${state.players[state.activeSeat].name}.`, "system");
}

function enterBattlePhase(state: GameState) {
  state.phase = "BATTLE";
  state.prioritySeat = otherSeat(state.activeSeat);
  state.lastEventLabel = `Beginn der Battle-Phase (${state.players[state.activeSeat].name})`;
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

  for (const seat of [0, 1] as PlayerSeat[]) {
    const p = state.players[seat];
    for (let z = 0; z < 4; z++) {
      const char = p.characters[z];
      if (!char) continue;
      const card = getCharacterCard(char.cardId);

      // Deku Full Cowl: destroyed after Battle Phase
      if (seat === state.activeSeat && char.timedEffects.some((e) => e.kind === "DEKU_FULL_COWL")) {
        destroyCharacter(state, seat, z, "Full Cowl (Ende der Battle-Phase)", rng);
        continue;
      }

      // Verbrennung: 10 damage in every End Phase (20 if Amaterasu)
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

      // Leone passive heal 20 per full round (triggers at end of opponent's turn after summoned — NOT on summon turn #7!)
      if (
        seat !== state.activeSeat &&
        state.turnNumber > char.summonedTurn &&
        card?.name === "Leone" &&
        !isAbilityPassiveDisabled(state, char)
      ) {
        char.currentHp = Math.min(char.maxHp, char.currentHp + 20);
        addLog(state, seat, `Lionelle heilt Leone um 20 HP (${char.currentHp}/${char.maxHp}).`, "info");
      }

      // Sakura Byakugou no In timed regen (+30 per round for 3 rounds)
      if (seat === state.activeSeat && char.timedEffects.some((e) => e.kind === "SAKURA_REGEN")) {
        char.currentHp = Math.min(char.maxHp, char.currentHp + 30);
        addLog(state, seat, `Byakugou no In heilt Sakura um 30 HP (${char.currentHp}/${char.maxHp}).`, "info");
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

      // Toge loses 1 counter per full round (at end of opponent's turn so same-turn counters don't vanish immediately #8!)
      if (
        seat !== state.activeSeat &&
        state.turnNumber > char.summonedTurn &&
        card?.name === "Toge" &&
        !isAbilityPassiveDisabled(state, char) &&
        char.counters > 0
      ) {
        char.counters -= 1;
        addLog(state, seat, `Toge baut 1 Rückhall-Zähler ab (${char.counters}/4).`, "info");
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
    state.prioritySeat = otherSeat(state.activeSeat);
    state.lastEventLabel = `Ende des Zugs (${active.name} – End-Phase)`;
    addLog(
      state,
      state.activeSeat,
      `End-Phase von ${active.name} – Gegner darf noch reagieren oder passen.`,
      "system"
    );
  }
}

function setChoice(state: GameState, choice: Omit<PendingChoice, "id">) {
  state.pendingChoice = {
    ...choice,
    id: nextId(state, "choice"),
  };
}

function openDeckSearchChoice(
  state: GameState,
  seat: PlayerSeat,
  cardId: string,
  deck: DeckType | "BOTH",
  title: string,
  subtitle: string,
  filterFn: (inst: CardInstance) => boolean,
  destination: "hand" | "field" | "field_no_attack" | "hand_or_lp_summon",
  extraContext: Record<string, unknown> = {}
): boolean {
  const player = state.players[seat];
  const pool: { inst: CardInstance; fromDeck: DeckType }[] = [];
  if (deck === "M" || deck === "BOTH") {
    for (const c of player.mainDeck) if (filterFn(c)) pool.push({ inst: c, fromDeck: "M" });
  }
  if (deck === "A" || deck === "BOTH") {
    for (const c of player.equipDeck) if (filterFn(c)) pool.push({ inst: c, fromDeck: "A" });
  }
  if (pool.length === 0) {
    addLog(state, seat, `${title}: Keine passende Karte im Deck gefunden.`, "info");
    return false;
  }
  // Deduplicate display by cardId while keeping one concrete instanceId per cardId
  const seenCardIds = new Set<string>();
  const options: ChoiceOption[] = [];
  for (const { inst, fromDeck } of pool) {
    if (seenCardIds.has(inst.cardId)) continue;
    seenCardIds.add(inst.cardId);
    const def = getCard(inst.cardId);
    options.push({
      id: `${fromDeck}:${inst.instanceId}`,
      label: def.name,
      description:
        def.kind === "character" ? `${def.attribute} • ${def.hp} HP • ${def.anime}` : `${def.itemType}-Item`,
      cardId: def.id,
    });
    if (destination === "hand_or_lp_summon" && def.kind === "character" && def.name !== "Yami") {
      options.push({
        id: `LP_SUMMON:${fromDeck}:${inst.instanceId}`,
        label: `${def.name} (1 LP → Direkt aufs Feld!)`,
        description: `Yami-Bonus: 1 LP zahlen & sofort beschwören`,
        cardId: def.id,
      });
    }
  }
  setChoice(state, {
    seat,
    title,
    subtitle,
    cardId,
    kind: "DECK_SEARCH",
    options,
    context: { destination, ...extraContext },
  });
  return true;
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
  const allMoves = getCharacterMoves(char);
  const moveIdx = link.moveIndex ?? 0;
  let move = allMoves[moveIdx];
  if (!card || !move) return;

  // Record move usage for Chrollo (Skill Hunter) & Kakashi (Kopierninja)
  const recordedAttr: Attribute = move.raw.toLowerCase().includes("windangriff")
    ? "Wind"
    : move.raw.toLowerCase().includes("erde-schaden")
      ? "Erde"
      : move.raw.toLowerCase().includes("blitzschaden")
        ? "Blitz"
        : move.raw.toLowerCase().includes("feuerschaden")
          ? "Feuer"
          : move.raw.toLowerCase().includes("eisschaden")
            ? "Eis"
            : getEffectiveAttributes(char)[0] ?? card.attribute;

  state.recentMoves.push({
    cardId: char.cardId,
    cardName: card.name,
    moveIndex: moveIdx,
    move: { ...move },
    attribute: recordedAttr,
    sourceInstanceId: char.instanceId,
    sourceSeat: link.seat,
    usedTurn: state.turnNumber,
  });
  if (state.recentMoves.length > 30) state.recentMoves.shift();

  // Kakashi Kopierninja: copies the last Feuer/Wasser/Erde/Blitz attack used since Kakashi entered!
  if (card.name === "Kakashi" && move.name === "Kopierninja") {
    const copyableAttrs: Attribute[] = ["Feuer", "Wasser", "Erde", "Blitz"];
    const found = [...state.recentMoves]
      .reverse()
      .find(
        (rm) =>
          rm.sourceInstanceId !== char.instanceId &&
          rm.usedTurn >= char.summonedTurn &&
          rm.move.isAttack &&
          copyableAttrs.includes(rm.attribute)
      );
    if (!found) {
      addLog(state, link.seat, `Kopierninja: Seit Kakashis Beschwörung wurde kein Feuer-/Wasser-/Erde-/Blitz-Angriff genutzt.`, "info");
      return;
    }
    move = { ...found.move, name: `Kopierninja (${found.move.name})` };
    addLog(state, link.seat, `👁️ Kakashi kopiert "${found.move.name}" (${found.attribute}) von ${found.cardName}!`, "combat");
  }

  // Toge Rückhall counter (+1 per move; immediately destroys Toge at >= 4 #8!)
  if (card.name === "Toge") {
    if (addTogeCounters(state, link.seat, charZone, 1, rng)) return;
  }

  // Direct Attack
  if (link.targetZone === "DIRECT") {
    const defenderSeat = otherSeat(link.seat);
    if (!canCharacterAttackDirect(state.players[defenderSeat], state)) {
      addLog(state, "SYSTEM", `Direkter Angriff von ${card.name} ist nicht mehr zulässig!`, "combat");
      return;
    }
    reduceLp(state, defenderSeat, 1, `Direkter Angriff von ${card.name} (${move.name})`);
    return;
  }

  const targetSeat = link.targetSeat ?? otherSeat(link.seat);
  const targetZone = typeof link.targetZone === "number" ? link.targetZone : 0;

  if (!move.isAttack) {
    const lower = move.raw.toLowerCase();
    const targetChar = state.players[targetSeat].characters[targetZone];

    // Geass (Equip move): force enemy character to use one of its moves against any character!
    if (move.name === "Geass" && targetChar) {
      if (char.geassUsedTargets.includes(targetChar.instanceId)) {
        addLog(state, link.seat, `Geass wurde gegen ${getCard(targetChar.cardId).name} bereits eingesetzt!`, "info");
        return;
      }
      const enemyMoves = getCharacterMoves(targetChar);
      if (enemyMoves.length === 0) {
        addLog(state, link.seat, `Geass: ${getCard(targetChar.cardId).name} besitzt keine Moves.`, "info");
        return;
      }
      char.geassUsedTargets.push(targetChar.instanceId);
      setChoice(state, {
        seat: link.seat,
        title: `👁️ Geass → ${getCard(targetChar.cardId).name}`,
        subtitle: "Wähle den Move, den dieser gegnerische Charakter ausführen soll:",
        cardId: char.cardId,
        kind: "GEASS_SELECT_MOVE",
        options: enemyMoves.map((m, idx) => ({
          id: String(idx),
          label: m.name,
          description: m.damage ? `${m.damage} DMG – ${m.description || m.raw}` : m.description || m.raw,
        })),
        context: { victimSeat: targetSeat, victimZone: targetZone },
      });
      return;
    }

    // Hidan Fluch: curses the last enemy character attacked by Hidan
    if (card.name === "Hidan" && move.name === "Fluch") {
      if (!char.hidanLastAttackedId) {
        addLog(state, link.seat, `Fluch: Hidan hat noch keinen Gegner angegriffen!`, "info");
        return;
      }
      let cursedName: string | null = null;
      for (const s of [0, 1] as PlayerSeat[]) {
        for (const c of state.players[s].characters) {
          if (!c) continue;
          if (c.cursedByHidanId === char.instanceId) c.cursedByHidanId = null;
          if (c.instanceId === char.hidanLastAttackedId) {
            c.cursedByHidanId = char.instanceId;
            cursedName = getCard(c.cardId).name;
          }
        }
      }
      if (cursedName) {
        addLog(state, link.seat, `🩸 Hidan verflucht ${cursedName}! (Hidan ist unzerstörbar & spiegelt Schaden)`, "combat");
      } else {
        addLog(state, link.seat, `Fluch: Der zuletzt angegriffene Gegner ist nicht mehr auf dem Feld.`, "info");
      }
      return;
    }

    // Kurome March of the Dead: revives characters killed by Kurome last round onto Kurome's side!
    if (card.name === "Kurome" && move.name === "March of the Dead") {
      if (attackerPlayer.cannotSummonThisTurn) {
        addLog(state, link.seat, `March of the Dead blockiert: Du darfst diesen Zug keine Charaktere ausspielen (Death Note).`, "info");
        return;
      }
      const candidates = attackerPlayer.kuromeKilledLastRound;
      if (candidates.length === 0) {
        addLog(state, link.seat, `March of the Dead: Kurome hat letzte Runde keine Charaktere zerstört.`, "info");
        return;
      }
      let revived = 0;
      for (const inst of candidates) {
        const openZ = attackerPlayer.characters.findIndex((c) => c === null);
        if (openZ === -1) break;
        // Pull from whichever graveyard holds it
        let pulled: CardInstance | null = null;
        for (const s of [0, 1] as PlayerSeat[]) {
          const gi = state.players[s].graveyard.findIndex((g) => g.instanceId === inst.instanceId);
          if (gi !== -1) {
            [pulled] = state.players[s].graveyard.splice(gi, 1);
            break;
          }
        }
        if (pulled) {
          attackerPlayer.characters[openZ] = createBoardCharacter(pulled, state.turnNumber, "March of the Dead");
          revived++;
        }
      }
      attackerPlayer.kuromeKilledLastRound = [];
      addLog(state, link.seat, `💀 March of the Dead: Kurome beschwört ${revived} besiegte(n) Charakter(e) zurück!`, "action");
      return;
    }

    // Leorio Travel (+1 counter) & Faust (0 -> 20 dmg, 1 -> destroy item, >=2 -> -1 LP, reset counters #21!)
    if (card.name === "Leorio" && move.name === "Travel") {
      char.counters += 1;
      addLog(state, link.seat, `✨ Travel: Leorio erhält 1 Zähler (gesamt: ${char.counters}).`, "action");
      return;
    }
    if (card.name === "Leorio" && move.name === "Faust") {
      const oppS = otherSeat(link.seat);
      if (char.counters === 0) {
        if (targetChar && targetSeat === oppS) {
          applyDamageToCharacter(state, targetSeat, targetZone, 20, "Kampf", true, rng, false, {
            seat: link.seat,
            zone: charZone,
          });
        } else {
          addLog(state, link.seat, `Leorio Faust (0 Zähler): Kein gegnerisches Ziel gewählt.`, "info");
        }
      } else if (char.counters === 1) {
        char.counters = 0;
        const oppItems = state.players[oppS].items
          .map((it, iz) => (it ? { it, iz } : null))
          .filter((x): x is { it: NonNullable<typeof x>["it"]; iz: number } => x !== null);
        if (oppItems.length === 0) {
          addLog(state, link.seat, `Leorio Faust (1 Zähler): Gegner hat kein Item zum Zerstören (Zähler entfernt).`, "info");
        } else {
          setChoice(state, {
            seat: link.seat,
            title: "👊 Leorio: Faust (1 Zähler)",
            subtitle: "Wähle ein gegnerisches Item zum Zerstören:",
            cardId: card.id,
            kind: "LEORIO_FAUST_ITEM",
            options: oppItems.map(({ it, iz }) => ({
              id: String(iz),
              label: `Zone ${iz + 1}: ${getCard(it.cardId).name}`,
              description: `${it.itemType}-Item`,
              cardId: it.cardId,
            })),
            context: { targetSeat: oppS },
          });
        }
      } else {
        char.counters = 0;
        reduceLp(state, oppS, 1, "Leorio: Faust (2+ Zähler)");
      }
      return;
    }

    // Sekke Magnum Cannon Ball: ALWAYS gives shield ONLY to Sekke (max 5 #11!)
    if (card.name === "Sekke" && move.name === "Sekke Magnum Cannon Ball") {
      if (char.shields < 5) {
        char.shields += 1;
        addLog(state, link.seat, `🛡️ Sekke Magnum Cannon Ball: Sekke erhält 1 Schild (${char.shields}/5).`, "action");
      } else {
        addLog(state, link.seat, `Sekke hat bereits das Maximum von 5 Schilden.`, "info");
      }
      return;
    }

    // Star Dress Aries: Wool Shield
    if (move.name === "Wool Shield") {
      char.shields += 1;
      addLog(state, link.seat, `Wool Shield: ${card.name} erhält 1 Schild (gesamt: ${char.shields}).`, "action");
      return;
    }

    // Special utility moves
    if (card.name === "Gon" && move.name === "Jajanken" && link.jajankenMode === "PAPIER") {
      const oppItems = state.players[otherSeat(link.seat)].items
        .map((it, iz) => (it ? { it, iz } : null))
        .filter((x): x is { it: NonNullable<typeof x>["it"]; iz: number } => x !== null);
      if (oppItems.length === 0) {
        addLog(state, link.seat, `Jajanken (Papier): Gegner hat keine Items in seinen Item-Zonen.`, "action");
      } else {
        setChoice(state, {
          seat: link.seat,
          title: "Jajanken: Papier",
          subtitle: "Wähle ein gegnerisches Item zum Zerstören:",
          cardId: card.id,
          kind: "GON_PAPIER_TARGET",
          options: oppItems.map(({ it, iz }) => ({
            id: String(iz),
            label: `Zone ${iz + 1}: ${getCard(it.cardId).name}`,
            description: `${it.itemType}-Item`,
            cardId: it.cardId,
          })),
          context: { targetSeat: otherSeat(link.seat) },
        });
      }
      return;
    }
    if (card.name === "Kurapika" && move.name === "Schwur und Vertrag") {
      if (char.kurapikaAttribute) {
        // Already chose attribute on first use -> mill 1 from both decks & lock all enemy chars of that attr!
        const mMill = attackerPlayer.mainDeck.shift();
        const aMill = attackerPlayer.equipDeck.shift();
        if (mMill) attackerPlayer.graveyard.push(mMill);
        if (aMill) attackerPlayer.graveyard.push(aMill);
        const oppP = state.players[otherSeat(link.seat)];
        for (const c of oppP.characters) {
          if (c && getEffectiveAttributes(c).includes(char.kurapikaAttribute)) {
            applyStatusToCharacter(state, c, "Gesperrt", { expiresAfterTurn: state.turnNumber + 1 });
          }
        }
        addLog(
          state,
          link.seat,
          `Schwur und Vertrag (${char.kurapikaAttribute}): 1 Karte von beiden Decks gemillt, alle gegnerischen ${char.kurapikaAttribute}-Charaktere für 1 Runde gesperrt!`,
          "combat"
        );
      } else {
        setChoice(state, {
          seat: link.seat,
          title: "Kurapika: Schwur und Vertrag",
          subtitle: "Wähle das Attribut, gegen das Schwur und Vertrag wirkt (millt je 1 Karte von beiden Decks):",
          cardId: card.id,
          kind: "KURAPIKA_ATTR",
          options: ALL_ATTRIBUTES.map((a) => ({ id: a, label: a })),
          context: { charZone },
        });
      }
      return;
    }
    if (card.name === "Sekke" && move.name === "Sekke Shooting Star") {
      const top3 = attackerPlayer.mainDeck.slice(0, 3);
      const valid = top3.filter((c) => {
        const def = getCharacterCard(c.cardId);
        if (!def) return false;
        return [def.attribute, ...def.secondaryAttributes].some((a) =>
          attackerPlayer.chosenAttributes.includes(a)
        );
      });
      if (valid.length === 0) {
        // Put top 3 to bottom
        const moved = attackerPlayer.mainDeck.splice(0, top3.length);
        attackerPlayer.mainDeck.push(...moved);
        addLog(state, link.seat, `Sekke Shooting Star: Kein Charakter deiner Attribute unter den obersten 3 Karten.`, "info");
      } else {
        setChoice(state, {
          seat: link.seat,
          title: "Sekke Shooting Star",
          subtitle: "Wähle einen Charakter deiner Attribute aus den obersten 3 Karten zum Beschwören (darf diesen Zug nicht angreifen):",
          cardId: card.id,
          kind: "DECK_SEARCH",
          options: [
            ...valid.map((inst) => {
              const d = getCharacterCard(inst.cardId)!;
              return {
                id: `M:${inst.instanceId}`,
                label: d.name,
                description: `${d.attribute} • ${d.hp} HP`,
                cardId: d.id,
              };
            }),
            { id: "SKIP", label: "Keinen beschwören", description: "Alle 3 Karten unter das Deck legen" },
          ],
          context: { destination: "field_no_attack", sekkeTopIds: top3.map((c) => c.instanceId) },
        });
      }
      return;
    }
    if (card.name === "Takemichi" && move.name === "Kraft tanken") {
      bounceCharacter(state, link.seat, charZone);
      const refIdx = attackerPlayer.equipDeck.findIndex((c) => getCard(c.cardId).name === "Refill");
      if (refIdx !== -1 && attackerPlayer.handA.length < 3) {
        const [ref] = attackerPlayer.equipDeck.splice(refIdx, 1);
        attackerPlayer.equipDeck = shuffle(attackerPlayer.equipDeck, rng);
        attackerPlayer.handA.push(ref);
        addLog(state, link.seat, `Kraft tanken: Takemichi gebounct & "Refill" aus dem A-Deck auf die Hand genommen!`, "action");
      } else {
        addLog(state, link.seat, `Kraft tanken: Takemichi gebounct (kein "Refill" im A-Deck oder A-Hand voll).`, "action");
      }
      return;
    }
    if (card.name === "Kisame" && move.name === "Explodierende Wasserschockwelle") {
      const meerIdx = attackerPlayer.mainDeck.findIndex((c) => getCard(c.cardId).name === "Meer");
      const openItemZone = attackerPlayer.items.findIndex((z) => z === null);
      if (meerIdx !== -1 && openItemZone !== -1) {
        const [meer] = attackerPlayer.mainDeck.splice(meerIdx, 1);
        attackerPlayer.mainDeck = shuffle(attackerPlayer.mainDeck, rng);
        attackerPlayer.items[openItemZone] = {
          instanceId: meer.instanceId,
          cardId: meer.cardId,
          owner: meer.owner,
          itemType: "Perma",
          counters: 0,
          interactedThisTurn: true,
        };
        addLog(state, link.seat, `Explodierende Wasserschockwelle: "Meer" direkt vom Deck ausgespielt!`, "action");
      } else {
        addLog(state, link.seat, `Explodierende Wasserschockwelle: Kein "Meer" im Deck oder keine freie Item-Zone.`, "info");
      }
      return;
    }
    if (card.name === "Noelle" && move.name.includes("Nest")) {
      for (const ally of attackerPlayer.characters) {
        if (ally) {
          ally.timedEffects.push({
            kind: "NEST_SHIELD",
            expiresAfterTurn: state.turnNumber + 1,
            sourceInstanceId: char.instanceId,
          });
        }
      }
      const hasValkyrie = char.timedEffects.some((e) => e.kind === "VALKYRIE_DRESS");
      addLog(
        state,
        link.seat,
        `🛡️ Nest des Wasserdrachen aktiv (stackbar! Aktuell −${hasValkyrie ? 20 : 10} Schaden je Angriff im nächsten Zug).`,
        "action"
      );
      return;
    }
    if (card.name === "Yami" && move.name === "Schwarzes Loch") {
      char.timedEffects.push({ kind: "BLOCK_FIRST_MAGIC", expiresAfterTurn: state.turnNumber + 1, value: 0 });
      addLog(state, link.seat, `Schwarzes Loch: Yami blockt den ersten Magieangriff im nächsten Zug!`, "action");
      return;
    }
    if (card.name === "Takemichi" && move.name === "Schlachtruf") {
      for (const ally of attackerPlayer.characters) {
        if (ally) ally.timedEffects.push({ kind: "SCHLACHTRUF", expiresAfterTurn: state.turnNumber });
      }
      addLog(state, link.seat, `Schlachtruf: Alle Angriffe machen diesen Zug +10 Schaden!`, "action");
      return;
    }
    if (card.name === "Juvia" && move.name === "Water Lock" && targetChar) {
      const dur = hasActivePerma(state, "ANY", "Meer") ? 3 : 1; // 1 round = +1, 2 rounds = +3
      const applied = applyStatusToCharacter(state, targetChar, "Gesperrt", {
        expiresAfterTurn: state.turnNumber + dur,
        lockedByInstanceId: char.instanceId,
      });
      if (applied) {
        addLog(
          state,
          link.seat,
          `Water Lock sperrt ${getCard(targetChar.cardId).name} für ${dur === 3 ? "2 Runden (Meer)" : "1 Runde"}!`,
          "combat"
        );
      }
      return;
    }
    if (card.name === "Deku" && move.name === "Black Whip" && targetChar) {
      const applied = applyStatusToCharacter(state, targetChar, "Gesperrt", {
        expiresAfterTurn: state.turnNumber + 1,
        lockedByInstanceId: char.instanceId,
      });
      if (applied) addLog(state, link.seat, `Black Whip sperrt ${getCard(targetChar.cardId).name} für 1 Runde!`, "combat");
      return;
    }
    if (card.name === "Toge" && move.name === "Sleep" && targetChar) {
      applyStatusToCharacter(state, targetChar, "Schlaf", { expiresAfterTurn: state.turnNumber + 3 });
      addLog(state, link.seat, `Sleep: ${getCard(targetChar.cardId).name} schläft für 2 Runden!`, "combat");
      addTogeCounters(state, link.seat, charZone, 1, rng);
      return;
    }
    if (card.name === "Sanji" && move.name === "Skywalk") {
      applyStatusToCharacter(state, char, "Unangreifbar");
      if (!char.timedEffects.some((e) => e.kind === "SANJI_SKYWALK")) {
        char.timedEffects.push({ kind: "SANJI_SKYWALK", expiresAfterTurn: 99999 });
      }
      addLog(
        state,
        link.seat,
        `💨 Skywalk: Sanji ist unangreifbar bis er Diable Jambe benutzt (nächster Diable Jambe macht 60 Schaden)!`,
        "action"
      );
      return;
    }
    if (card.name === "Charmy" && move.name === "Bankett des Vielfraß") {
      const oppS = otherSeat(link.seat);
      let destroyed = 0;
      let magicDestroyed = 0;
      for (let z = 0; z < 4; z++) {
        const ec = state.players[oppS].characters[z];
        if (!ec || ec.statuses.includes("Unberührt") || ec.currentHp >= 30) continue;
        const hadMagic = getEffectiveAttributes(ec).some((a) => MAGIC_ATTRIBUTES.includes(a));
        if (destroyCharacter(state, oppS, z, "Bankett des Vielfraß (<30 HP)", rng)) {
          destroyed++;
          if (hadMagic) magicDestroyed++;
        }
      }
      if (magicDestroyed > 0) {
        const bonus = magicDestroyed * 10;
        char.currentHp = Math.min(char.maxHp, char.currentHp + bonus);
        char.timedEffects.push({ kind: "CHARMY_BANQUET_BONUS", expiresAfterTurn: 99999, value: bonus });
        addLog(
          state,
          link.seat,
          `🍽️ Bankett des Vielfraß: ${destroyed} Gegner (<30 HP) zerstört (${magicDestroyed} Magie) → Charmy heilt +${bonus} HP & nächster Angriff +${bonus} DMG!`,
          "combat"
        );
      } else {
        addLog(
          state,
          link.seat,
          `🍽️ Bankett des Vielfraß: ${destroyed} Gegner (<30 HP) zerstört.`,
          "combat"
        );
      }
      return;
    }
    if (card.name === "Gauche" && move.name === "Real Double") {
      if (char.counters < 1) {
        char.counters = 1;
        addLog(state, link.seat, `🪞 Real Double: Gauche erhält 1 Zähler (blockt den nächsten Angriff).`, "action");
      } else {
        addLog(state, link.seat, `🪞 Real Double: Gauche hat bereits das Maximum von 1 Zähler.`, "info");
      }
      return;
    }
    if (card.name === "Uravity" && move.name === "Zero Gravity" && targetChar) {
      if (targetSeat !== link.seat || targetZone === charZone) {
        addLog(state, link.seat, `Zero Gravity kann nur auf einen anderen eigenen Charakter gewirkt werden.`, "info");
        return;
      }
      if (targetChar.movedThisTurn || targetChar.movesUsedThisTurn > 0) {
        addLog(state, link.seat, `Zero Gravity: Ziel hat in diesem Zug bereits angegriffen.`, "info");
        return;
      }
      applyStatusToCharacter(state, targetChar, "Gesperrt", { expiresAfterTurn: state.turnNumber + 1 });
      applyStatusToCharacter(state, targetChar, "Unberührt", { expiresAfterTurn: state.turnNumber + 1 });
      addLog(
        state,
        link.seat,
        `🖐️ Zero Gravity: ${getCard(targetChar.cardId).name} ist für 1 Runde gesperrt und unberührt!`,
        "action"
      );
      return;
    }
    if (card.name === "Bakugo" && move.name === "Stun Grenade") {
      const oppS = otherSeat(link.seat);
      let locked = 0;
      for (let z = 0; z < 4; z++) {
        const ec = state.players[oppS].characters[z];
        if (!ec || ec.statuses.includes("Unberührt")) continue;
        if (z === charZone || getEffectiveAttributes(ec).includes("Dunkel")) {
          if (applyStatusToCharacter(state, ec, "Gesperrt", { expiresAfterTurn: state.turnNumber + 1 })) {
            locked++;
          }
        }
      }
      addLog(state, link.seat, `💥 Stun Grenade sperrt ${locked} Gegner (gegenüber & Dunkel) für 1 Runde!`, "combat");
      return;
    }
    if (card.name === "Naruto" && move.name === "Harem no Jutsu" && targetChar) {
      if (char.counters <= 0) {
        addLog(state, link.seat, `Harem no Jutsu: Naruto hat 0 Zähler – keine Sperre.`, "info");
        return;
      }
      const exp = state.turnNumber + char.counters;
      applyStatusToCharacter(state, targetChar, "Gesperrt", { expiresAfterTurn: exp });
      addLog(
        state,
        link.seat,
        `💨 Harem no Jutsu sperrt ${getCard(targetChar.cardId).name} für ${char.counters} Zug/Züge (bis Z${exp})!`,
        "combat"
      );
      return;
    }
    if (card.name === "Robin" && move.name.startsWith("Sperre") && targetChar) {
      applyStatusToCharacter(state, targetChar, "Gesperrt", {
        expiresAfterTurn: state.turnNumber + 1,
        lockedByInstanceId: char.instanceId,
      });
      addLog(state, link.seat, `🌸 Robin sperrt ${getCard(targetChar.cardId).name} für 1 Runde!`, "combat");
      return;
    }
    if (card.name === "Robin" && move.name === "Clutch") {
      const oppS = otherSeat(link.seat);
      let hits = 0;
      for (let z = 0; z < 4; z++) {
        const ec = state.players[oppS].characters[z];
        if (!ec || ec.statuses.includes("Unberührt")) continue;
        if (ec.statuses.includes("Gesperrt") && ec.lockedByInstanceId === char.instanceId) {
          applyDamageToCharacter(state, oppS, z, 30, "Normal", false, rng, true);
          hits++;
        }
      }
      addLog(state, link.seat, `🌸 Clutch trifft ${hits} von Robin gesperrte(n) Charakter(e) für 30 Schaden!`, "combat");
      return;
    }
    if (card.name === "Reiju" && move.name === "Poison Pink" && targetChar) {
      if (!targetChar.statuses.includes("Vergiftung")) {
        addLog(state, link.seat, `Poison Pink: ${getCard(targetChar.cardId).name} ist nicht vergiftet.`, "info");
        return;
      }
      targetChar.statuses = targetChar.statuses.filter(
        (s) => !NEGATIVE_STATUSES.includes(s) || targetChar.incurableStatuses.includes(s)
      );
      targetChar.poisonTurns = 0;
      targetChar.currentHp = Math.min(targetChar.maxHp, targetChar.currentHp + 30);
      addLog(
        state,
        link.seat,
        `🦋 Poison Pink heilt Statuseffekte & +30 HP bei ${getCard(targetChar.cardId).name} (${targetChar.currentHp}/${targetChar.maxHp} HP)!`,
        "action"
      );
      return;
    }
    if (card.name === "Momobami" && move.name === "Kartentausch") {
      const oppP = state.players[otherSeat(link.seat)];
      if (attackerPlayer.mainDeck.length === 0 || oppP.mainDeck.length === 0) {
        addLog(state, link.seat, `Kartentausch: Eines der M-Decks ist leer.`, "info");
        return;
      }
      const myTop = attackerPlayer.mainDeck[0];
      const oppTop = oppP.mainDeck[0];
      attackerPlayer.mainDeck[0] = oppTop;
      oppP.mainDeck[0] = myTop;
      addLog(state, link.seat, `🃏 Kartentausch: Oberste Karten beider M-Decks wurden getauscht!`, "action");
      return;
    }
    if (card.name === "Momobami" && move.name === "Ass im Ärmel") {
      if (attackerPlayer.mainDeck.length === 0 || attackerPlayer.handM.length === 0) {
        addLog(state, link.seat, `Ass im Ärmel: Keine M-Handkarte oder M-Deck leer.`, "info");
        return;
      }
      setChoice(state, {
        seat: link.seat,
        title: "🃏 Momobami: Ass im Ärmel",
        subtitle: "Wähle eine M-Handkarte, um sie mit der obersten Karte deines M-Decks zu tauschen:",
        cardId: card.id,
        kind: "MOMOBAMI_SWAP_HAND",
        options: attackerPlayer.handM.map((inst) => ({
          id: inst.instanceId,
          label: getCard(inst.cardId).name,
          cardId: inst.cardId,
        })),
      });
      return;
    }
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
        targetChar.poisonTurns = 0;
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
          applyStatusToCharacter(state, targetChar, st, {
            incurable: move.incurable,
            expiresAfterTurn: st === "Gesperrt" || st === "Schlaf" ? state.turnNumber + 1 : undefined,
          });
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

  // Uravity Sanfte Berührung: marks enemy target with touch turn instead of dealing immediate damage
  if (card.name === "Uravity" && move.name === "Sanfte Berührung") {
    const tChar = state.players[targetSeat].characters[targetZone];
    if (tChar) {
      tChar.uravityTouchedTurn = state.turnNumber;
      addLog(
        state,
        link.seat,
        `🖐️ Uravity berührt ${getCard(tChar.cardId).name} (Zug ${state.turnNumber} – Schaden bei Aufhebung/Zerstörung).`,
        "combat"
      );
    }
    return;
  }

  // Compute damage
  let baseDmg = move.damage ?? 0;
  if (link.jajankenMode === "STEIN") baseDmg = 70;
  if (link.jajankenMode === "SCHERE") baseDmg = 20;
  if (link.gearMode === "GEAR3") baseDmg += 10;
  if (card.name === "Red Riot" && move.name === "Red Counter") {
    baseDmg = char.damageTakenLastRound;
    addLog(state, link.seat, `🛡️ Red Counter kontert mit ${baseDmg} Schaden (Schaden der letzten Runde)!`, "combat");
  }
  if (card.name === "Kyte" && move.name === "Clown Roulette" && char.crazySlotsMultiplier) {
    baseDmg = 10 * char.crazySlotsMultiplier;
  }
  if (move.name === "Schwerthieb (Shamshir)" && hasActivePerma(state, "ANY", "Vollmond")) {
    baseDmg *= 2;
  }
  if (card.name === "Lucy" && move.name === "Lucy-Kick" && char.starDressForm === "Leo") {
    baseDmg += 10;
  }
  // Sanji Skywalk: Diable Jambe deals 60 DMG & ends Unangreifbar!
  if (card.name === "Sanji" && move.name === "Diable Jambe") {
    const swIdx = char.timedEffects.findIndex((e) => e.kind === "SANJI_SKYWALK");
    if (swIdx !== -1) {
      char.timedEffects.splice(swIdx, 1);
      char.statuses = char.statuses.filter((s) => s !== "Unangreifbar");
      baseDmg = 60;
      addLog(state, link.seat, `🔥 Skywalk → Diable Jambe: 60 Schaden! (Sanji ist wieder angreifbar)`, "combat");
    }
  }
  // Charmy Bankett des Vielfraß: consume queued attack bonus
  if (card.name === "Charmy") {
    const banquetEffects = char.timedEffects.filter((e) => e.kind === "CHARMY_BANQUET_BONUS");
    if (banquetEffects.length > 0) {
      const bonus = banquetEffects.reduce((s, e) => s + (e.value ?? 0), 0);
      char.timedEffects = char.timedEffects.filter((e) => e.kind !== "CHARMY_BANQUET_BONUS");
      baseDmg += bonus;
      addLog(state, link.seat, `🍽️ Bankett-Bonus: +${bonus} Schaden auf ${move.name}!`, "combat");
    }
  }
  if (move.damageFormula) {
    const f = move.damageFormula.toLowerCase();
    if (f.includes("schwert")) {
      const swords = char.equips.filter((e) => getCard(e.cardId).name === "Zorros Schwert").length;
      baseDmg = 30 * swords;
    } else if (f.includes("+") && f.includes("zähler")) {
      const m = f.match(/(\d+)\s*\+\s*(\d+)x/);
      const effectiveCounters = card.name === "Mine" ? getEffectiveMineCounters(state, char) : char.counters;
      if (m) baseDmg = Number(m[1]) + Number(m[2]) * effectiveCounters;
    } else if (f.includes("zähler")) {
      const m = f.match(/(\d+)x/);
      if (m) baseDmg = Number(m[1]) * char.counters;
    }
  }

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
  if (card.name === "Carrot" && hasActivePerma(state, "ANY", "Vollmond")) baseDmg += 20;
  if (matchesNamedCharacter(state, char, "Tsukuyomi") && hasActivePerma(state, "ANY", "Vollmond")) baseDmg *= 2;
  const ignoreEquips = areEquipsIgnoredInBattle(state);
  if (!ignoreEquips) {
    if (card.name === "Wave" && move.name === "Grand Fall" && char.equips.some((e) => getCard(e.cardId).name === "Mastema")) {
      baseDmg += 20;
    }
    if (card.name === "Kisame" && move.name === "Hieb" && char.equips.some((e) => getCard(e.cardId).name === "Samehada")) {
      baseDmg += 20;
    }
    if (char.equips.some((e) => getCard(e.cardId).name === "Raid-Suit")) baseDmg += 20;
  }
  // Stack multiple active buffs (Noelle Valkyrie Dress, Deku Full Cowl, Takemichi Schlachtruf #20!)
  baseDmg += 10 * char.timedEffects.filter((e) => e.kind === "VALKYRIE_DRESS").length;
  baseDmg += 20 * char.timedEffects.filter((e) => e.kind === "DEKU_FULL_COWL").length;
  baseDmg += 10 * char.timedEffects.filter((e) => e.kind === "SCHLACHTRUF").length;

  // Kurapika Scarlet Eyes: +20 DMG on next Kettenangriff
  if (card.name === "Kurapika" && move.name.toLowerCase().includes("kettenangriff")) {
    const scIdx = char.timedEffects.findIndex((e) => e.kind === "KURAPIKA_SCARLET_BONUS");
    if (scIdx !== -1) {
      char.timedEffects.splice(scIdx, 1);
      baseDmg += 20;
      addLog(state, link.seat, `🔴 Scarlet Eyes: Kettenangriff macht +20 Bonusschaden!`, "combat");
    }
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

  baseDmg += char.bonusDamage;

  const dmgAttr: Attribute = move.raw.toLowerCase().includes("windangriff")
    ? "Wind"
    : move.raw.toLowerCase().includes("erde-schaden")
      ? "Erde"
      : move.raw.toLowerCase().includes("blitzschaden")
        ? "Blitz"
        : move.raw.toLowerCase().includes("feuerschaden")
          ? "Feuer"
          : move.raw.toLowerCase().includes("eisschaden")
            ? "Eis"
            : getEffectiveAttributes(char)[0] ?? card.attribute;

  // Samehada counters reduce magic attack damage by 10 per counter
  if (MAGIC_ATTRIBUTES.includes(dmgAttr) && char.samehadaCounters > 0) {
    baseDmg = Math.max(0, baseDmg - 10 * char.samehadaCounters);
  }

  // Verbrennung penalty (-10 dmg on attacks)
  if (char.statuses.includes("Verbrennung")) {
    baseDmg = Math.max(0, baseDmg - 10);
  }

  const unstoppable =
    move.unstoppable ||
    link.gearMode === "GEAR2" ||
    link.jajankenMode === "SCHERE" ||
    hasPassiveUnstoppable(state, char);

  // Collect targets (supports AOE 1, 2, 3, 4!)
  const targets: { seat: PlayerSeat; zone: number; isAoeSplash: boolean }[] = [];
  const pushTarget = (s: PlayerSeat, z: number, isAoeSplash: boolean) => {
    if (z < 0 || z > 3) return;
    if (!state.players[s].characters[z]) return;
    if (!targets.some((t) => t.seat === s && t.zone === z)) {
      targets.push({ seat: s, zone: z, isAoeSplash });
    }
  };

  if (move.hitsAllEnemies) {
    for (let z = 0; z < 4; z++) pushTarget(targetSeat, z, false);
  } else if (card.name === "Neji Hyuga" && move.name === "Handflächendrehung") {
    // Flächenschaden 2 von Neji aus + umliegende Items geschützt für 1 Runde
    pushTarget(link.seat, charZone - 1, true);
    pushTarget(link.seat, charZone + 1, true);
    pushTarget(targetSeat, charZone, false);
    pushTarget(targetSeat, charZone - 1, true);
    pushTarget(targetSeat, charZone + 1, true);
    char.timedEffects.push({ kind: "PROTECT_ITEMS", expiresAfterTurn: state.turnNumber + 1 });
    addLog(state, link.seat, `Handflächendrehung: Eigene Items sind für 1 Runde vor Zerstörung geschützt!`, "action");
  } else {
    pushTarget(targetSeat, targetZone, false);
    if (move.aoeLevel >= 1) {
      pushTarget(targetSeat, targetZone - 1, true);
      pushTarget(targetSeat, targetZone + 1, true);
    }
    if (move.aoeLevel >= 2 && move.aoeLevel < 4) {
      // Surrounding also includes opposite zone on the other side
      pushTarget(otherSeat(targetSeat), targetZone, true);
    }
    if (move.aoeLevel === 3) {
      // Destroy items behind target & adjacent zones
      for (const iz of [targetZone - 1, targetZone, targetZone + 1]) {
        if (iz >= 0 && iz <= 2 && state.players[targetSeat].items[iz]) {
          destroyItemZone(state, targetSeat, iz, "Flächenschaden 3");
        }
      }
    }
    if (move.aoeLevel >= 4) {
      for (const s of [0, 1] as PlayerSeat[]) {
        for (let z = 0; z < 4; z++) pushTarget(s, z, true);
        for (let iz = 0; iz < 3; iz++) {
          if (state.players[s].items[iz]) destroyItemZone(state, s, iz, "Flächenschaden 4");
        }
      }
    }
  }

  const hasWeakSpot = !ignoreEquips && char.equips.some((e) => getCard(e.cardId).name === "Schwachpunktvisier");
  const hasSamehada = !ignoreEquips && char.equips.some((e) => getCard(e.cardId).name === "Samehada");
  const attackerRef = { seat: link.seat, zone: charZone };
  let destroyedEnemyInBattle = false;

  for (const t of targets) {
    const tChar = state.players[t.seat].characters[t.zone];
    if (!tChar) continue;

    // Hidan tracks last enemy target attacked with Sensenhieb
    if (card.name === "Hidan" && t.seat !== link.seat) {
      char.hidanLastAttackedId = tChar.instanceId;
    }

    // Shoto Eiswand protects from Flächenschaden 1 splash
    if (t.isAoeSplash && move.aoeLevel === 1 && tChar.timedEffects.some((e) => e.kind === "PROTECT_AOE1")) {
      addLog(state, t.seat, `Eiswand schützt ${getCard(tChar.cardId).name} vor Flächenschaden 1!`, "combat");
      continue;
    }

    // Robin defensive ability: next attack on Robin causes neither damage nor effects
    const robinDodgeIdx = tChar.timedEffects.findIndex((e) => e.kind === "ROBIN_DODGE");
    if (robinDodgeIdx !== -1) {
      tChar.timedEffects.splice(robinDodgeIdx, 1);
      addLog(state, t.seat, `🌸 Robin weicht dem Angriff vollständig aus (kein Schaden & keine Effekte)!`, "combat");
      continue;
    }

    const extraDmg =
      hasWeakSpot && tChar.statuses.some((s) => NEGATIVE_STATUSES.includes(s)) ? 20 : 0;

    const kuromeUnstoppable =
      card.name === "Kurome" && !isAbilityPassiveDisabled(state, char) && tChar.currentHp <= 30;
    const effectiveUnstoppable = unstoppable || kuromeUnstoppable;

    if (card.name === "Akame" && move.name === "Murasame") {
      if (destroyCharacter(state, t.seat, t.zone, "Murasame", rng, false, attackerRef) && t.seat !== link.seat) {
        destroyedEnemyInBattle = true;
      }
      continue;
    }

    let dealtAny = false;
    for (let hit = 0; hit < move.multiHit; hit++) {
      if (!state.players[t.seat].characters[t.zone]) break;
      const dmg = applyDamageToCharacter(
        state,
        t.seat,
        t.zone,
        baseDmg + extraDmg,
        dmgAttr,
        effectiveUnstoppable,
        rng,
        false,
        attackerRef
      );
      if (dmg > 0) dealtAny = true;
    }

    const survivor = state.players[t.seat].characters[t.zone];
    if (!survivor && t.seat !== link.seat) {
      destroyedEnemyInBattle = true;
    }
    if (survivor) {
      // Samehada counter (max 2)
      if (hasSamehada && dealtAny && survivor.samehadaCounters < 2) {
        survivor.samehadaCounters += 1;
        addLog(
          state,
          t.seat,
          `Samehada legt 1 Zähler auf ${getCard(survivor.cardId).name} (${survivor.samehadaCounters}/2 → −${survivor.samehadaCounters * 10} Magie-DMG).`,
          "combat"
        );
      }

      // Asta Black Slash: blocks magic attacks for 1 round
      if (card.name === "Asta" && move.name === "Black Slash") {
        survivor.magicAttacksBlockedUntilTurn = state.turnNumber + 1;
        addLog(
          state,
          t.seat,
          `Black Slash sperrt Magieangriffe von ${getCard(survivor.cardId).name} für 1 Runde!`,
          "combat"
        );
      }

      // Neji 32-Orakel: on 2nd hit permanently blocks magic attacks
      if (card.name === "Neji Hyuga" && move.name.includes("32-Orakel") && dealtAny) {
        survivor.orakelHits += 1;
        if (survivor.orakelHits >= 2) {
          survivor.magicAttacksBlockedUntilTurn = 99999;
          addLog(
            state,
            t.seat,
            `32-Orakel Handflächen (2. Treffer): ${getCard(survivor.cardId).name} kann keine Magieangriffe mehr einsetzen!`,
            "combat"
          );
        }
      }

      // Apply move status effects with timed durations where applicable
      for (const st of move.statusEffects) {
        const expTurn =
          card.name === "Lysop" && move.name === "Tabascostern"
            ? state.turnNumber + 1
            : st === "Gesperrt" || st === "Schlaf"
              ? state.turnNumber + 1
              : undefined;
        applyStatusToCharacter(state, survivor, st, {
          incurable: move.incurable,
          expiresAfterTurn: expTurn,
        });
      }
    }
  }

  // Post-battle equip triggers (Befreiungsschlag / Verschrotten) when attacker survived and destroyed an enemy
  const livingAttacker = attackerPlayer.characters[charZone];
  if (destroyedEnemyInBattle && livingAttacker && !ignoreEquips && state.pendingChoice === null && state.winner === null) {
    const befreiung = livingAttacker.equips.find((e) => getCard(e.cardId).name === "Befreiungsschlag");
    if (befreiung) {
      setChoice(state, {
        seat: link.seat,
        title: "⚡ Befreiungsschlag auslösen?",
        subtitle: `${card.name} hat einen Gegner besiegt! Befreiungsschlag auf den Friedhof legen für einen sofortigen 2. Angriff?`,
        cardId: befreiung.cardId,
        kind: "BEFREIUNGSSCHLAG_TRIGGER",
        options: [
          { id: "YES", label: "⚔️ Ja – Zweiter Angriff!", description: "Befreiungsschlag auf Friedhof legen" },
          { id: "NO", label: "Nein, behalten" },
        ],
        context: { charZone },
      });
    } else {
      const verschrotten = livingAttacker.equips.find((e) => getCard(e.cardId).name === "Verschrotten");
      if (verschrotten) {
        // Verschrotten can destroy ANY item on the board (own OR opponent's #19!)
        const allItems: ChoiceOption[] = [];
        for (const s of [otherSeat(link.seat), link.seat] as PlayerSeat[]) {
          state.players[s].items.forEach((it, iz) => {
            if (it) {
              allItems.push({
                id: `${s}:${iz}`,
                label: `${state.players[s].name} Item ${iz + 1}: ${getCard(it.cardId).name}`,
                description: `${it.itemType}-Item`,
                cardId: it.cardId,
              });
            }
          });
        }
        if (allItems.length > 0) {
          setChoice(state, {
            seat: link.seat,
            title: "💥 Verschrotten – Item zerstören",
            subtitle: `${card.name} hat einen Gegner besiegt! Wähle ein beliebiges Item (eigenes oder gegnerisches) zum Zerstören:`,
            cardId: verschrotten.cardId,
            kind: "VERSCHROTTEN_TARGET",
            options: [...allItems, { id: "SKIP", label: "Kein Item zerstören" }],
          });
        }
      }
    }
  }

  // Post-move self effects
  if (card.name === "Shoto" && move.name.includes("Eiswand") && attackerPlayer.characters[charZone]) {
    char.timedEffects.push({ kind: "PROTECT_AOE1", expiresAfterTurn: state.turnNumber + 1 });
  }
  if (card.name === "Rock Lee" && move.name === "Ura Renge" && attackerPlayer.characters[charZone]) {
    char.timedEffects.push({ kind: "NO_ATTACK", expiresAfterTurn: state.turnNumber + 1 });
    addLog(state, link.seat, `Ura Renge: Rock Lee kann für 1 Runde nicht angreifen.`, "info");
  }
  if (card.name === "Lucy" && move.name === "Urano Metoria") {
    attackerPlayer.keysLockedUntilTurn = state.turnNumber + 1;
    char.abilityDisabled = true;
    char.abilityDisabledUntilTurn = state.turnNumber + 1;
    addLog(state, link.seat, `Urano Metoria: Schlüssel & Stellargeistkönig für 1 Runde gesperrt.`, "info");
  }
  if (card.name === "Rock Lee" && move.name === "Omote Renge" && attackerPlayer.characters[charZone]) {
    applyDamageToCharacter(state, link.seat, charZone, 10, null, true, rng, true);
  }
  if (card.name === "Lysop" && move.name === "Reject Dial" && attackerPlayer.characters[charZone]) {
    applyDamageToCharacter(state, link.seat, charZone, 35, null, true, rng, true);
  }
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

  if (name === "Zeitsprung") {
    setChoice(state, {
      seat,
      title: "Zeitsprung (Julius Novachrono)",
      subtitle: "Wähle einen Effekt:",
      cardId: itemDef.id,
      kind: "ZEITSPRUNG",
      options: [
        { id: "DRAW", label: "🃏 1 Karte ziehen", description: "Ziehe 1 Karte vom M-Deck" },
        { id: "HEAL", label: "💚 50 HP heilen", description: "Heile einen Charakter auf dem Spielfeld um 50 HP" },
      ],
    });
  } else if (name === "Umwandlung" && link.targetSeat !== undefined && typeof link.targetZone === "number") {
    const c = state.players[link.targetSeat].characters[link.targetZone];
    if (c) {
      setChoice(state, {
        seat,
        title: `Umwandlung → ${getCard(c.cardId).name}`,
        subtitle: "Wähle das neue Attribut für 1 Zug:",
        cardId: itemDef.id,
        kind: "UMWANDLUNG_ATTR",
        options: ALL_ATTRIBUTES.map((a) => ({ id: a, label: a })),
        context: { targetSeat: link.targetSeat, targetZone: link.targetZone },
      });
    }
  } else if (name === "Händler der Unterwelt") {
    setChoice(state, {
      seat,
      title: "Händler der Unterwelt",
      subtitle: "Wähle deinen Tausch:",
      cardId: itemDef.id,
      kind: "HAENDLER_MODE",
      options: [
        { id: "M_TO_A", label: "2 M-Deck millen → 1 A-Deck ziehen", description: "2 oberste M-Karten auf Friedhof, 1 A-Karte ziehen" },
        { id: "A_TO_M", label: "2 A-Deck millen → 1 M-Deck ziehen", description: "2 oberste A-Karten auf Friedhof, 1 M-Karte ziehen" },
      ],
    });
  } else if (name === "Gambler") {
    setChoice(state, {
      seat,
      title: "Gambler (Sora/Shiro) – 1. Münzwurf",
      subtitle: "Sage das Münzergebnis voraus:",
      cardId: itemDef.id,
      kind: "GAMBLER_GUESS_1",
      options: [
        { id: "Kopf", label: "🪙 Kopf" },
        { id: "Zahl", label: "🪙 Zahl" },
      ],
    });
  } else if (name === "Kakegurui") {
    setChoice(state, {
      seat,
      title: "Kakegurui (Yumeko) – Münzwurf",
      subtitle: "Richtig = Charakter deiner Attribute vom Deck ausspielen; Falsch = Gegner zerstört alle deine Charaktere eines deiner Attribute!",
      cardId: itemDef.id,
      kind: "KAKEGURUI_GUESS",
      options: [
        { id: "Kopf", label: "🪙 Kopf" },
        { id: "Zahl", label: "🪙 Zahl" },
      ],
    });
  } else if (name === "Wish") {
    setChoice(state, {
      seat,
      title: "Wish (Alluka)",
      subtitle: "Nenne den Namen einer Karte (danach wird die oberste M-Deck-Karte gezogen):",
      cardId: itemDef.id,
      kind: "WISH_NAME_CARD",
      options: [],
      allowTextInput: true,
    });
  } else if (name === "Observationshaki") {
    const topOwn = state.players[seat].mainDeck[0];
    if (topOwn) {
      const topDef = getCard(topOwn.cardId);
      setChoice(state, {
        seat,
        title: `Observationshaki (Dein M-Deck)`,
        subtitle: `Oberste Karte ist "${topDef.name}". Wo soll sie hin?`,
        cardId: itemDef.id,
        kind: "OBSERVATIONSHAKI_ORDER",
        options: [
          { id: "TOP", label: "⬆️ Oben auf dem Deck lassen", cardId: topDef.id },
          { id: "BOTTOM", label: "⬇️ Unter das Deck legen", cardId: topDef.id },
        ],
        context: { targetSeat: seat, checkOppNext: hasAnimeCharacter(state.players[seat], "One Piece") },
      });
    }
  } else if (name === "Kunst der Explosion") {
    const ownChars = state.players[seat].characters
      .map((c, z) => (c ? { c, z } : null))
      .filter((x): x is { c: BoardCharacter; z: number } => x !== null);
    if (ownChars.length > 0) {
      setChoice(state, {
        seat,
        title: "Kunst der Explosion (Deidara)",
        subtitle: "Wähle einen deiner Charaktere zum Zerstören (verursacht danach 30 Flächenschaden 4):",
        cardId: itemDef.id,
        kind: "SACRIFICE_OWN_CHAR",
        options: ownChars.map(({ c, z }) => ({
          id: String(z),
          label: `Zone ${z + 1}: ${getCard(c.cardId).name}`,
          description: `${c.currentHp}/${c.maxHp} HP`,
          cardId: c.cardId,
        })),
        context: { explosionDmg: 30 },
      });
    }
  } else if (name === "Handel mit dem Shinigami") {
    const ownsEyes = hasActivePerma(state, seat, "Shinigamiaugen");
    const targetCardName = ownsEyes ? "Death Note" : "Shinigamiaugen";
    openDeckSearchChoice(
      state,
      seat,
      itemDef.id,
      "M",
      "Handel mit dem Shinigami",
      `Wähle "${targetCardName}" aus deinem M-Deck:`,
      (inst) => getCard(inst.cardId).name === targetCardName,
      "hand"
    );
  } else if (name === "Edo Tensei") {
    const narutoGrave = state.players[seat].graveyard.filter((g) => {
      const def = getCharacterCard(g.cardId);
      return def !== null && def.anime === "Naruto";
    });
    if (narutoGrave.length === 0) {
      addLog(state, seat, `Edo Tensei: Kein Naruto-Charakter im Friedhof.`, "info");
    } else {
      setChoice(state, {
        seat,
        title: "Edo Tensei",
        subtitle: "Wähle einen Naruto-Charakter aus deinem Friedhof zum Ausspielen:",
        cardId: itemDef.id,
        kind: "GRAVE_SUMMON",
        options: narutoGrave.map((g) => {
          const d = getCharacterCard(g.cardId)!;
          return { id: g.instanceId, label: d.name, description: `${d.attribute} • ${d.hp} HP`, cardId: d.id };
        }),
      });
    }
  } else if (name === "Tor des gefallenen Engels") {
    const chosen = state.players[seat].chosenAttributes;
    openDeckSearchChoice(
      state,
      seat,
      itemDef.id,
      "M",
      "Tor des gefallenen Engels",
      `Wähle einen Charakter deiner Attribute (${chosen.join(" / ")}) zum Ausspielen vom Deck:`,
      (inst) => {
        const d = getCharacterCard(inst.cardId);
        return d !== null && [d.attribute, ...d.secondaryAttributes].some((a) => chosen.includes(a));
      },
      "field"
    );
  } else if (name === "Komm in meinen Orden!") {
    const hasYami = state.players[seat].characters.some(
      (c) => c !== null && matchesNamedCharacter(state, c, "Yami")
    );
    const allowLpSummon = hasYami && !state.players[seat].cannotSummonThisTurn;
    openDeckSearchChoice(
      state,
      seat,
      itemDef.id,
      "M",
      "Komm in meinen Orden!",
      allowLpSummon
        ? "Wähle einen Black-Clover-Charakter auf die Hand – oder zahle 1 LP zum direkten Ausspielen (Yami-Bonus):"
        : "Wähle einen Black-Clover-Charakter aus deinem M-Deck auf die Hand:",
      (inst) => {
        const d = getCharacterCard(inst.cardId);
        return d !== null && d.anime === "Black Clover";
      },
      allowLpSummon ? "hand_or_lp_summon" : "hand"
    );
  } else if (name === "Haifischbecken") {
    if (!hasActivePerma(state, "ANY", "Meer")) {
      addLog(state, seat, `Haifischbecken: "Meer" ist nicht aktiv.`, "info");
    } else {
      openDeckSearchChoice(
        state,
        seat,
        itemDef.id,
        "BOTH",
        "Haifischbecken",
        'Wähle "Kisame" (M-Deck) oder "Samehada" (A-Deck):',
        (inst) => {
          const n = getCard(inst.cardId).name;
          return n === "Kisame" || n === "Samehada";
        },
        "hand"
      );
    }
  } else if (name === "Auge um Auge") {
    const eyeCards = ["Amaterasu", "Sasuke", "Neji Hyuga", "Shinigamiaugen", "Geass", "Kakashi"];
    const handOptions: ChoiceOption[] = [];
    for (const c of state.players[seat].handM) {
      const n = getCard(c.cardId).name;
      if (eyeCards.includes(n)) {
        handOptions.push({ id: `M:${c.instanceId}`, label: `${n} abwerfen`, cardId: c.cardId });
      }
    }
    for (const c of state.players[seat].handA) {
      const n = getCard(c.cardId).name;
      if (eyeCards.includes(n)) {
        handOptions.push({ id: `A:${c.instanceId}`, label: `${n} abwerfen`, cardId: c.cardId });
      }
    }
    if (handOptions.length === 0) {
      addLog(state, seat, `Auge um Auge: Keine der genannten Karten auf der Hand.`, "info");
    } else {
      setChoice(state, {
        seat,
        title: "Auge um Auge",
        subtitle: "Wähle eine passende Karte von deiner Hand zum Abwerfen:",
        cardId: itemDef.id,
        kind: "AUGE_UM_AUGE_DISCARD",
        options: handOptions,
      });
    }
  } else if (name === "Das Herz der Karten") {
    drawFromDeck(state, seat, "M");
    drawFromDeck(state, seat, "M");
    state.players[seat].cannotDrawMainThisTurn = true;
    addLog(
      state,
      seat,
      `Das Herz der Karten: 2 Karten vom M-Deck gezogen (keine weiteren M-Ziehungen diesen Zug).`,
      "action"
    );
  } else if (name === "Kansou") {
    drawFromDeck(state, seat, "A");
    addLog(state, seat, `Kansou: 1 Karte vom A-Deck gezogen.`, "action");
  } else if (name === "Mahapadma") {
    for (let z = 0; z < 4; z++) {
      const c = state.players[opp].characters[z];
      if (c) applyStatusToCharacter(state, c, "Vereisung", { expiresAfterTurn: state.turnNumber });
    }
    addLog(state, seat, `Mahapadma vereist gegnerische Charaktere für 1 Zug!`, "action");
  } else if (name === "Akatsuki-Versammlung") {
    addLog(state, seat, `☁️ Akatsuki-Versammlung ist aktiv! (${state.players[seat].playedCardNamesAllGame.filter((n) => AKATSUKI_REQUIRED.includes(n)).length}/6 Akatsuki-Karten gespielt)`, "action");
    checkAkatsukiWin(state, seat);
  } else if (name === "Shinigamiaugen") {
    state.players[opp].handRevealedToOpponent = true;
    addLog(state, seat, `👁️ Shinigamiaugen aktiv: Gegnerische Hand ist sichtbar & Charaktere auf der Hand sind gültige Death-Note-Ziele!`, "action");
  } else if (name === "Kopfgeld") {
    const oppChars = state.players[opp].characters
      .map((c, z) => (c ? { c, z } : null))
      .filter((x): x is { c: BoardCharacter; z: number } => x !== null);
    if (oppChars.length === 0) {
      addLog(state, seat, `Kopfgeld: Gegner hat keinen Charakter für eine Kopfgeldmarke.`, "info");
    } else {
      setChoice(state, {
        seat: opp,
        title: "💰 Kopfgeld – Ziel wählen",
        subtitle: "Wähle einen deiner Charaktere für die Kopfgeldmarke (bei Zerstörung zieht der Gegner 2 Karten):",
        cardId: itemDef.id,
        kind: "KOPFGELD_TARGET",
        options: oppChars.map(({ c, z }) => ({
          id: String(z),
          label: `Zone ${z + 1}: ${getCard(c.cardId).name}`,
          description: `${c.currentHp}/${c.maxHp} HP`,
          cardId: c.cardId,
        })),
        context: { targetSeat: opp },
      });
    }
  } else if (name === "Shintenshin no Jutsu" && link.targetSeat === opp && typeof link.targetZone === "number") {
    const victim = state.players[opp].characters[link.targetZone];
    const emptyZones = state.players[seat].characters
      .map((c, idx) => (c === null ? idx : -1))
      .filter((idx) => idx !== -1);
    if (!victim || emptyZones.length === 0) {
      addLog(state, seat, `Shintenshin no Jutsu: Kein gültiges Ziel oder keine freie Charakterzone.`, "info");
    } else if (emptyZones.length === 1) {
      const openZ = emptyZones[0];
      state.players[opp].characters[link.targetZone] = null;
      victim.cannotDirectAttack = true;
      victim.cannotPayHp = true;
      victim.abilityDisabled = true;
      victim.summonedTurn = state.turnNumber;
      victim.notes = victim.notes ? `${victim.notes}, Shintenshin` : "Shintenshin";
      state.players[seat].characters[openZ] = victim;
      addLog(
        state,
        seat,
        `🧠 Shintenshin no Jutsu: ${state.players[seat].name} übernimmt ${getCard(victim.cardId).name} in Zone ${openZ + 1}! (Keine direkten Angriffe, keine HP-Zahlung, Fähigkeit deaktiviert)`,
        "action"
      );
    } else {
      const oppPlayer = state.players[opp];
      setChoice(state, {
        seat,
        title: `Zone wählen: ${getCard(victim.cardId).name} übernehmen`,
        subtitle: "Wähle die freie Charakterzone (1–4), in die du den übernommenen Charakter legen möchtest:",
        cardId: victim.cardId,
        kind: "PICK_SUMMON_ZONE",
        options: emptyZones.map((z) => {
          const facing = oppPlayer.characters[z];
          return {
            id: String(z),
            label: `Zone ${z + 1}`,
            description: facing
              ? `Gegenüber: ${getCard(facing.cardId).name} (${facing.currentHp} HP)`
              : "Gegenüber: frei",
          };
        }),
        context: {
          mode: "steal",
          sourceSeat: opp,
          sourceZone: link.targetZone,
        },
      });
    }
  } else if (name === "Menschenmarionette") {
    const oppGrave = state.players[opp].graveyard.filter((g) => {
      const def = getCharacterCard(g.cardId);
      return def !== null && def.hp <= 90;
    });
    if (oppGrave.length === 0) {
      addLog(state, seat, `Menschenmarionette: Kein Charakter mit ≤ 90 HP im gegnerischen Friedhof.`, "info");
    } else {
      setChoice(state, {
        seat,
        title: "🧵 Menschenmarionette (Sasori)",
        subtitle: "Wähle einen gegnerischen Friedhof-Charakter (≤ 90 HP) für deine Spielfeldseite:",
        cardId: itemDef.id,
        kind: "MENSCHENMARIONETTE_PICK",
        options: oppGrave.map((g) => {
          const d = getCharacterCard(g.cardId)!;
          return { id: g.instanceId, label: d.name, description: `${d.attribute} • ${d.hp} HP`, cardId: d.id };
        }),
        context: { oppSeat: opp },
      });
    }
  } else if (name === "Jutsu des Tausches") {
    const narutoMove = [...state.chain].reverse().find((cl) => {
      if (cl.sourceKind !== "move" || cl.negated) return false;
      if (cl.targetSeat !== undefined && typeof cl.targetZone === "number") {
        const tc = state.players[cl.targetSeat].characters[cl.targetZone];
        return tc !== null && getEffectiveAnime(tc) === "Naruto";
      }
      return false;
    });
    if (narutoMove) {
      narutoMove.negated = true;
      addLog(state, seat, `🪵 Jutsu des Tausches verhindert Move "${narutoMove.label}" gegen deinen Naruto-Charakter!`, "chain");
    } else {
      addLog(state, seat, `Jutsu des Tausches: Kein aktiver Move gegen einen Naruto-Charakter in der Kette.`, "info");
    }
  } else if (name === "Death Note") {
    if (link.targetSeat !== undefined && typeof link.targetZone === "number" && state.players[link.targetSeat].characters[link.targetZone]) {
      destroyCharacter(state, link.targetSeat, link.targetZone, "Death Note", rng);
      state.players[seat].cannotSummonThisTurn = true;
      addLog(state, seat, `Death Note: Du darfst diesen Zug keine weiteren Charaktere ausspielen.`, "info");
    } else if (hasActivePerma(state, seat, "Shinigamiaugen")) {
      const oppHandChars = state.players[opp].handM.filter((c) => getCharacterCard(c.cardId) !== null);
      if (oppHandChars.length === 0) {
        addLog(state, seat, `Death Note (Shinigamiaugen): Gegner hat keine Charaktere auf der Hand.`, "info");
      } else {
        setChoice(state, {
          seat,
          title: "📓 Death Note (Shinigamiaugen)",
          subtitle: "Wähle einen gegnerischen Charakter direkt von der Hand zum Zerstören:",
          cardId: itemDef.id,
          kind: "SHINIGAMIAUGEN_DEATHNOTE",
          options: oppHandChars.map((c) => {
            const d = getCharacterCard(c.cardId)!;
            return { id: c.instanceId, label: d.name, description: `${d.attribute} • ${d.hp} HP (Hand)`, cardId: d.id };
          }),
          context: { oppSeat: opp },
        });
      }
    } else {
      addLog(state, seat, `Death Note: Kein gültiges Ziel gewählt.`, "info");
    }
  } else if (name === "Lullaby" && link.targetSeat !== undefined && typeof link.targetZone === "number") {
    const c = state.players[link.targetSeat].characters[link.targetZone];
    if (c) applyStatusToCharacter(state, c, "Schlaf", { expiresAfterTurn: state.turnNumber + 1 });
  } else if (name === "Amaterasu" && link.targetSeat !== undefined && typeof link.targetZone === "number") {
    const c = state.players[link.targetSeat].characters[link.targetZone];
    if (c) {
      applyStatusToCharacter(state, c, "Verbrennung", { incurable: true });
      c.notes = c.notes ? `${c.notes}, Amaterasu` : "Amaterasu";
    }
  } else if (name === "Cross Tail" && link.targetSeat !== undefined && typeof link.targetZone === "number") {
    const c = state.players[link.targetSeat].characters[link.targetZone];
    if (c) {
      applyStatusToCharacter(state, c, "Gesperrt", { expiresAfterTurn: state.turnNumber });
      applyDamageToCharacter(state, link.targetSeat, link.targetZone, 10, null, false, rng, true);
    }
  } else if (name === "Der Stratege" && link.targetSeat === seat && typeof link.targetZone === "number") {
    state.players[seat].strategistCharZone = link.targetZone;
    const ch = state.players[seat].characters[link.targetZone];
    addLog(
      state,
      seat,
      `Der Stratege: ${ch ? getCard(ch.cardId).name : `Zone ${link.targetZone + 1}`} darf 2 Moves nutzen, alle anderen 0!`,
      "action"
    );
  } else if (name === "Fehltritt" && typeof link.targetZone === "number") {
    if (!state.players[opp].trappedCharZones.includes(link.targetZone)) {
      state.players[opp].trappedCharZones.push(link.targetZone);
    }
    addLog(
      state,
      seat,
      `Fehltritt markiert gegnerische Zone ${link.targetZone + 1} (nächster Charakter dort wird für 1 Runde gesperrt)!`,
      "action"
    );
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
    state.players[seat].cannotAttackThisTurn = true;
  } else if (name === "Gesetz des Stärkeren") {
    for (const s of [0, 1] as PlayerSeat[]) {
      for (let z = 0; z < 4; z++) {
        const c = state.players[s].characters[z];
        if (c && c.statuses.some((st) => NEGATIVE_STATUSES.includes(st))) {
          destroyCharacter(state, s, z, "Gesetz des Stärkeren", rng);
        }
      }
    }
    state.players[seat].cannotUseMovesThisTurn = true;
  } else if (name === "Gildenkrieg") {
    addLog(state, seat, `⚔️ Gildenkrieg aktiv: Beide Spieler dürfen nur Charaktere eines Attributs besitzen!`, "action");
    enforceBoardAttributeRules(state, itemDef.id, [opp, seat]);
  } else if (name === "Bunte Truppe") {
    addLog(state, seat, `🌈 Bunte Truppe aktiv: Beide Spieler dürfen nur 1 Charakter jedes Attributs besitzen!`, "action");
    enforceBoardAttributeRules(state, itemDef.id, [opp, seat]);
  } else if (name === "Einseitiger Kampf") {
    const chosen = state.players[seat].chosenAttributes;
    if (chosen.length === 2 && link.itemZone !== undefined) {
      setChoice(state, {
        seat,
        title: "⚖️ Einseitiger Kampf – Attribut ansagen",
        subtitle: "Wähle das Attribut, das NICHT angreifen darf (dein anderes gewähltes Attribut MUSS angreifen, falls möglich!):",
        cardId: itemDef.id,
        kind: "EINSEITIGER_KAMPF_ATTR",
        options: [
          {
            id: chosen[0],
            label: `🚫 ${chosen[0]} darf nicht angreifen`,
            description: `⚔️ ${chosen[1]} muss angreifen (falls möglich)`,
          },
          {
            id: chosen[1],
            label: `🚫 ${chosen[1]} darf nicht angreifen`,
            description: `⚔️ ${chosen[0]} muss angreifen (falls möglich)`,
          },
        ],
        context: { itemSeat: seat, itemZone: link.itemZone },
      });
    }
  } else if (name === "Fanservice") {
    for (const s of [0, 1] as PlayerSeat[]) {
      for (const c of state.players[s].characters) {
        if (!c || c.equips.length === 0) continue;
        for (const eq of c.equips) state.players[eq.owner].equipDeck.push(eq);
        c.equips = [];
        c.extraMoves = c.extraMoves.filter((m) => m.name !== SHAMSHIR_MOVE.name && m.name !== GEASS_MOVE.name);
        clearEquipsFromItemZones(state, c.instanceId);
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
      const hasMha = hasAnimeCharacter(state.players[seat], "My Hero Academia");
      c.abilityDisabled = true;
      c.abilityDisabledUntilTurn = state.turnNumber + (hasMha ? 1 : 0);
      for (const cl of state.chain) {
        if (cl.sourceKind === "ability" && cl.instanceId === c.instanceId) cl.negated = true;
      }
      addLog(
        state,
        seat,
        `Eraserhead deaktiviert die Fähigkeit von ${getCard(c.cardId).name} für ${hasMha ? "1 Runde (MHA)" : "1 Zug"}!`,
        "action"
      );
    }
  } else if (name === "Wall Nirvana" && link.targetSeat !== undefined && typeof link.targetZone === "number") {
    const c = state.players[link.targetSeat].characters[link.targetZone];
    if (c) applyStatusToCharacter(state, c, "Unbesiegbar", { expiresAfterTurn: state.turnNumber + 1 });
  } else if (name === "Mirai Nikki") {
    state.players[opp].handRevealedToOpponent = true;
    addLog(state, seat, `Mirai Nikki: Gegnerische Hand ist jetzt sichtbar!`, "action");
  } else if (name === "Schlüssel: Aquarius") {
    for (const s of [0, 1] as PlayerSeat[]) {
      for (let z = 0; z < 4; z++) {
        const c = state.players[s].characters[z];
        if (!c) continue;
        const attrs = getEffectiveAttributes(c);
        if (attrs.includes("Wasser")) {
          if (!(getCard(c.cardId).name === "Lucy" && getEffectiveAnime(c) === "Fairy Tail")) {
            bounceCharacter(state, s, z);
          }
        } else {
          applyDamageToCharacter(state, s, z, 40, "Wasser", false, rng, true);
        }
      }
      for (let iz = 0; iz < 3; iz++) {
        const it = state.players[s].items[iz];
        if (it && getCard(it.cardId).name !== "Meer" && it.instanceId !== link.instanceId) {
          destroyItemZone(state, s, iz, "Schlüssel: Aquarius");
        }
      }
    }
    applyStarDressForm(state, seat, "Aquarius");
    state.pendingPhaseAdvance = "END";
  } else if (name === "Schlüssel: Leo") {
    if (link.targetSeat !== undefined && typeof link.targetZone === "number") {
      applyDamageToCharacter(state, link.targetSeat, link.targetZone, 50, "Licht", false, rng, true);
    }
    applyStarDressForm(state, seat, "Leo");
  } else if (name === "Schlüssel: Taurus") {
    if (link.targetSeat !== undefined && typeof link.targetZone === "number") {
      applyDamageToCharacter(state, link.targetSeat, link.targetZone, 40, "Erde", false, rng, true);
      const iz = Math.min(2, link.targetZone);
      if (state.players[link.targetSeat].items[iz]) {
        destroyItemZone(state, link.targetSeat, iz, "Schlüssel: Taurus");
      }
    }
    applyStarDressForm(state, seat, "Taurus");
  } else if (name === "Schlüssel: Aries") {
    if (link.targetSeat !== undefined && typeof link.targetZone === "number") {
      const c = state.players[link.targetSeat].characters[link.targetZone];
      if (c) applyStatusToCharacter(state, c, "Gesperrt", { expiresAfterTurn: state.turnNumber + 1 });
    }
    applyStarDressForm(state, seat, "Aries");
  } else if (name === "Schlüssel: Virgo") {
    const targetChar =
      link.targetSeat !== undefined && typeof link.targetZone === "number"
        ? state.players[link.targetSeat].characters[link.targetZone]
        : state.players[seat].characters.find((c) => c !== null && getCard(c.cardId).name === "Lucy") ?? null;
    if (targetChar) {
      applyStatusToCharacter(state, targetChar, "Unangreifbar", { expiresAfterTurn: state.turnNumber + 1 });
      addLog(state, seat, `Schlüssel: Virgo macht ${getCard(targetChar.cardId).name} für 1 Runde unangreifbar!`, "action");
    }
    applyStarDressForm(state, seat, "Virgo");
  } else if (name === "Schlüssel: Sagittarius") {
    if (link.targetSeat !== undefined && typeof link.targetZone === "number") {
      destroyItemZone(state, link.targetSeat, link.targetZone, "Schlüssel: Sagittarius");
    }
    applyStarDressForm(state, seat, "Sagittarius");
  } else if (name === "Schlüssel: Cancer") {
    for (const c of state.players[opp].characters) {
      if (!c) continue;
      for (const eq of c.equips) state.players[eq.owner].graveyard.push(eq);
      c.equips = [];
      c.extraMoves = c.extraMoves.filter((m) => m.name !== SHAMSHIR_MOVE.name && m.name !== GEASS_MOVE.name);
      clearEquipsFromItemZones(state, c.instanceId);
    }
    addLog(state, seat, `Schlüssel: Cancer zerstört alle gegnerischen Equip-Items!`, "action");
  } else {
    addLog(state, seat, `Effekt von "${name}": ${itemDef.effect}`, "action");
  }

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

function finishChainOrAdvance(state: GameState, rng: RngFn) {
  if (state.pendingChoice !== null || state.winner !== null) return;
  if (state.chain.length > 0) {
    resolveChain(state, rng);
    return;
  }
  state.consecutivePasses = 0;
  if (state.pendingPhaseAdvance === "END") {
    enterEndPhase(state, rng);
  } else if (state.phase === "DRAW" && state.pendingPhaseAdvance === "MAIN") {
    enterMainPhase(state);
  } else if (state.phase === "END") {
    state.activeSeat = otherSeat(state.activeSeat);
    enterDrawPhase(state, rng);
  } else {
    state.prioritySeat = state.activeSeat;
  }
}

function resolveChain(state: GameState, rng: RngFn) {
  if (state.chain.length === 0) return;
  addLog(state, "SYSTEM", `⛓️ Kette wird rückwärts aufgelöst (${state.chain.length} Glied(er))...`, "chain");

  while (state.chain.length > 0) {
    if (state.pendingChoice !== null || state.winner !== null) return;
    const link = state.chain.pop()!;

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
      const char = link.charZone !== undefined ? state.players[link.seat].characters[link.charZone] : null;
      const card = getCharacterCard(link.cardId);
      // Gray Iced Shell: Gray was ALREADY destroyed as ';' cost upon activation!
      if (card?.name === "Gray" && link.targetSeat !== undefined && typeof link.targetZone === "number") {
        const target = state.players[link.targetSeat].characters[link.targetZone];
        if (target) applyStatusToCharacter(state, target, "Vereisung", { incurable: true, bypassImmunity: true });
        addLog(state, link.seat, `Iced Shell vereist das Ziel unheilbar (auch gegen Eis/Feuer)!`, "combat");
      } else if (card?.name === "Lucy") {
        const oppS = otherSeat(link.seat);
        let destroyedAny = false;
        for (let z = 0; z < 4; z++) {
          if (state.players[oppS].characters[z]) {
            if (destroyCharacter(state, oppS, z, "Stellargeistkönig", rng)) destroyedAny = true;
          }
        }
        if (destroyedAny) {
          state.players[link.seat].keysLockedUntilTurn = state.turnNumber + 1;
        }
        state.players[link.seat].cannotAttackThisTurn = true;
        addLog(state, link.seat, `Stellargeistkönig zerstört alle gegnerischen Charaktere! (Schlüssel 1 Runde gesperrt, kein Angriff)`, "combat");
      } else if (char && card?.name === "Noelle") {
        char.timedEffects.push({ kind: "VALKYRIE_DRESS", expiresAfterTurn: state.turnNumber + 3 });
        addLog(state, link.seat, `Valkyrie Dress aktiv für 2 Runden (+10 DMG, Nest hält +10 DMG mehr auf)!`, "action");
      } else if (char && card?.name === "Sakura") {
        char.timedEffects.push({ kind: "SAKURA_REGEN", expiresAfterTurn: state.turnNumber + 5 });
        addLog(state, link.seat, `Byakugou no In aktiv: Sakura heilt 3 Runden lang 30 HP pro Runde!`, "action");
      } else if (char && card?.name === "Deku") {
        char.timedEffects.push({ kind: "DEKU_FULL_COWL", expiresAfterTurn: state.turnNumber });
        addLog(state, link.seat, `Full Cowl aktiv: +20 DMG, Deku wird nach der Battle-Phase zerstört!`, "action");
      } else if (char && card?.name === "Yuno") {
        char.timedEffects.push({ kind: "BLOCK_FIRST_MAGIC", expiresAfterTurn: state.turnNumber, value: 1 });
        addLog(state, link.seat, `Spirit Dive: Yuno nimmt vom ersten Angriff diesen Zug keinen Schaden!`, "action");
      } else if (char && card?.name === "Yami") {
        const z = link.charZone!;
        for (const idx of [z - 1, z, z + 1]) {
          const ally = idx >= 0 && idx < 4 ? state.players[link.seat].characters[idx] : null;
          if (ally) ally.timedEffects.push({ kind: "BLOCK_FIRST_MAGIC", expiresAfterTurn: state.turnNumber + 1, value: 0 });
        }
        addLog(state, link.seat, `Schwarzer Mond: Yami und Nachbarn geschützt gegen Magie für 1 Runde!`, "action");
      } else if (char && card?.name === "Franky") {
        if (link.targetSeat !== undefined && typeof link.targetZone === "number") {
          if (state.players[link.targetSeat].characters[link.targetZone]) {
            bounceCharacter(state, link.targetSeat, link.targetZone);
            addLog(state, link.seat, `💨 Coup de Vent: Gegnerischer Charakter wurde auf die Hand zurückgeschickt!`, "action");
          }
        } else {
          const oppS = otherSeat(link.seat);
          const oppTargets: ChoiceOption[] = [];
          state.players[oppS].characters.forEach((ec, ez) => {
            if (ec && !ec.statuses.includes("Unberührt")) {
              oppTargets.push({
                id: `${oppS}:${ez}`,
                label: `Zone ${ez + 1}: ${getCard(ec.cardId).name}`,
                description: `${ec.currentHp}/${ec.maxHp} HP`,
                cardId: ec.cardId,
              });
            }
          });
          if (oppTargets.length === 0) {
            addLog(state, link.seat, `Coup de Vent: Kein wählbarer gegnerischer Charakter auf dem Feld.`, "info");
          } else {
            setChoice(state, {
              seat: link.seat,
              title: "💨 Franky: Coup de Vent",
              subtitle: "Wähle einen gegnerischen Charakter zum Bouncen (zurück auf die Hand):",
              cardId: card.id,
              kind: "FRANKY_BOUNCE_TARGET",
              options: oppTargets,
            });
          }
        }
      } else if (char && card?.name === "Rock Lee") {
        const oppS = otherSeat(link.seat);
        const oppTargets: ChoiceOption[] = [];
        state.players[oppS].characters.forEach((ec, ez) => {
          if (ec && !ec.statuses.includes("Unberührt")) {
            oppTargets.push({
              id: `${oppS}:${ez}`,
              label: `Zone ${ez + 1}: ${getCard(ec.cardId).name}`,
              description: `${ec.currentHp}/${ec.maxHp} HP`,
              cardId: ec.cardId,
            });
          }
        });
        if (oppTargets.length === 0) {
          addLog(state, link.seat, `Tor des Todes: Kein wählbarer gegnerischer Charakter auf dem Feld.`, "info");
        } else {
          setChoice(state, {
            seat: link.seat,
            title: "💀 Rock Lee: Tor des Todes",
            subtitle: "Wähle einen gegnerischen Charakter – Rock Lee und dieses Ziel werden zerstört:",
            cardId: card.id,
            kind: "ROCK_LEE_TARGET",
            options: oppTargets,
            context: { charZone: link.charZone },
          });
        }
      } else if (char && card?.name === "Bakugo") {
        const oppS = otherSeat(link.seat);
        let destroyed = 0;
        for (let z = 0; z < 4; z++) {
          const ec = state.players[oppS].characters[z];
          if (ec && !ec.statuses.includes("Unberührt")) {
            if (destroyCharacter(state, oppS, z, "Bakugo (2 Zähler Explosion)", rng)) destroyed++;
          }
        }
        addLog(
          state,
          link.seat,
          `💥 Bakugo entfesselt seine Explosion und zerstört ${destroyed} gegnerische(n) Charakter(e)!`,
          "combat"
        );
      } else if (char && card?.name === "Reiju") {
        const oppS = otherSeat(link.seat);
        let hits = 0;
        for (let z = 0; z < 4; z++) {
          const ec = state.players[oppS].characters[z];
          if (!ec || ec.statuses.includes("Unberührt")) continue;
          applyDamageToCharacter(state, oppS, z, 10, "Gift", false, rng, true);
          if (state.players[oppS].characters[z]) {
            applyStatusToCharacter(state, state.players[oppS].characters[z]!, "Vergiftung");
          }
          hits++;
        }
        addLog(
          state,
          link.seat,
          `🦋 Pink Hornet trifft ${hits} Gegner für 10 Giftschaden und vergiftet sie!`,
          "combat"
        );
      } else if (char && card?.name === "Robin") {
        if (link.seat === state.activeSeat) {
          const oppS = otherSeat(link.seat);
          let locked = 0;
          for (let z = 0; z < 4; z++) {
            const ec = state.players[oppS].characters[z];
            if (ec && !ec.statuses.includes("Unberührt")) {
              applyStatusToCharacter(state, ec, "Gesperrt", {
                expiresAfterTurn: state.turnNumber,
                lockedByInstanceId: char.instanceId,
              });
              locked++;
            }
          }
          addLog(
            state,
            link.seat,
            `🌸 Robin sperrt ${locked} gegnerische(n) Charakter(e) bis zum Ende des Zuges!`,
            "action"
          );
        } else {
          const incomingToRobin = [...state.chain]
            .reverse()
            .find(
              (l) =>
                l.sourceKind === "move" &&
                l.targetSeat === link.seat &&
                l.targetZone === link.charZone &&
                !l.negated &&
                !l.destroyed
            );
          if (incomingToRobin) {
            incomingToRobin.negated = true;
            addLog(
              state,
              link.seat,
              `🌸 Robin annulliert den Angriff "${incomingToRobin.label}" (kein Schaden & keine Effekte)!`,
              "chain"
            );
          } else {
            char.timedEffects.push({ kind: "ROBIN_DODGE", expiresAfterTurn: state.turnNumber + 1 });
            addLog(
              state,
              link.seat,
              `🌸 Robin ist geschützt: Der nächste Angriff auf sie verursacht keinen Schaden und keine Effekte!`,
              "action"
            );
          }
        }
      } else if (char && card?.name === "Tonpa") {
        const candidates: ChoiceOption[] = [];
        for (const s of [otherSeat(link.seat), link.seat] as PlayerSeat[]) {
          state.players[s].characters.forEach((c, z) => {
            if (c && c.summonedTurn === state.turnNumber && !c.statuses.includes("Unberührt")) {
              candidates.push({
                id: `${s}:${z}`,
                label: `${state.players[s].name} Z${z + 1}: ${getCard(c.cardId).name}`,
                description: `Diesen Zug beschworen (${c.currentHp}/${c.maxHp} HP)`,
                cardId: c.cardId,
              });
            }
          });
        }
        if (candidates.length === 0) {
          addLog(state, link.seat, `Neulingsvernichter: Kein in diesem Zug ausgespielter Charakter auf dem Feld.`, "info");
        } else {
          setChoice(state, {
            seat: link.seat,
            title: "🧃 Tonpa: Neulingsvernichter",
            subtitle: "Wähle einen in diesem Zug ausgespielten Charakter zum Zurückschicken auf die Hand:",
            cardId: card.id,
            kind: "TONPA_BOUNCE_TARGET",
            options: candidates,
          });
        }
      } else if (char && card?.name === "Gauche") {
        const targets: ChoiceOption[] = [];
        for (const s of [link.seat, otherSeat(link.seat)] as PlayerSeat[]) {
          state.players[s].characters.forEach((c, z) => {
            if (c && !c.statuses.includes("Unberührt")) {
              targets.push({
                id: `${s}:${z}`,
                label: `${state.players[s].name} Z${z + 1}: ${getCard(c.cardId).name}`,
                description: `${c.currentHp}/${c.maxHp} HP`,
                cardId: c.cardId,
              });
            }
          });
        }
        if (targets.length === 0) {
          addLog(state, link.seat, `Mirror Shift: Kein wählbarer Charakter auf dem Feld.`, "info");
        } else {
          setChoice(state, {
            seat: link.seat,
            title: "🪞 Gauche: Mirror Shift",
            subtitle: "Wähle einen Charakter, der in eine andere Zone verschoben wird (weicht laufendem Angriff aus):",
            cardId: card.id,
            kind: "GAUCHE_SHIFT_CHAR",
            options: targets,
          });
        }
      } else if (char && card?.name === "Kurapika") {
        char.timedEffects.push({ kind: "KURAPIKA_SCARLET_BONUS", expiresAfterTurn: 99999 });
        const oppS = otherSeat(link.seat);
        const affected: ChoiceOption[] = [];
        state.players[oppS].characters.forEach((ec, ez) => {
          if (!ec || ec.statuses.includes("Unberührt")) return;
          const matchesKurapika =
            ec.statuses.includes("Gesperrt") &&
            (ec.lockedByInstanceId === char.instanceId ||
              (char.kurapikaAttribute !== null && getEffectiveAttributes(ec).includes(char.kurapikaAttribute)));
          if (matchesKurapika) {
            affected.push({
              id: `${oppS}:${ez}`,
              label: `Zone ${ez + 1}: ${getCard(ec.cardId).name}`,
              description: "Sperre um 1 weitere Runde verlängern",
              cardId: ec.cardId,
            });
          }
        });
        if (affected.length > 0) {
          setChoice(state, {
            seat: link.seat,
            title: "🔴 Kurapika: Scarlet Eyes",
            subtitle: "Wähle einen von Schwur & Vertrag gesperrten Charakter (+1 Runde Sperre; nächster Kettenangriff +20 DMG):",
            cardId: card.id,
            kind: "KURAPIKA_SCARLET_TARGET",
            options: affected,
          });
        } else {
          addLog(
            state,
            link.seat,
            `🔴 Scarlet Eyes: Nächster Kettenangriff macht +20 Schaden! (Kein gesperrtes Ziel für Sperr-Verlängerung)`,
            "action"
          );
        }
      } else if (char && card?.name === "Takemichi") {
        const oppS = otherSeat(link.seat);
        const meP = state.players[link.seat];
        const oppP = state.players[oppS];
        const topMyM = meP.mainDeck[0] ? getCard(meP.mainDeck[0].cardId).name : "(leer)";
        const topMyA = meP.equipDeck[0] ? getCard(meP.equipDeck[0].cardId).name : "(leer)";
        const topOppM = oppP.mainDeck[0] ? getCard(oppP.mainDeck[0].cardId).name : "(leer)";
        const topOppA = oppP.equipDeck[0] ? getCard(oppP.equipDeck[0].cardId).name : "(leer)";
        setChoice(state, {
          seat: link.seat,
          title: "🔮 Takemichi: Hinweise aus der Zukunft",
          subtitle: `Oberste Karten — Dein M: „${topMyM}“ | Dein A: „${topMyA}“ | Gegner M: „${topOppM}“ | Gegner A: „${topOppA}“. Welche Main-Decks mischen?`,
          cardId: card.id,
          kind: "TAKEMICHI_PEEK",
          options: [
            { id: "NONE", label: "✓ Kein M-Deck mischen", description: "Alle obersten Karten bleiben liegen" },
            { id: "OWN", label: "🔀 Eigenes M-Deck mischen", description: `Mischt dein M-Deck (oben war: ${topMyM})` },
            { id: "OPP", label: "🔀 Gegnerisches M-Deck mischen", description: `Mischt ${oppP.name}s M-Deck (oben war: ${topOppM})` },
            { id: "BOTH", label: "🔀 Beide M-Decks mischen", description: "Mischt sowohl dein als auch das gegnerische M-Deck" },
          ],
        });
      } else if (char && card?.name === "Sanji") {
        for (let z = 0; z < 4; z++) {
          const ally = state.players[link.seat].characters[z];
          if (ally && z !== link.charZone) ally.currentHp = Math.min(ally.maxHp, ally.currentHp + 30);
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
        applyStatusToCharacter(state, char, "Unbesiegbar", { expiresAfterTurn: state.turnNumber + 1 });
        addLog(state, link.seat, `Unbreakable: Red Riot ist für 1 Runde unbesiegbar!`, "action");
      } else if (char && card?.name === "Sekke") {
        applyStatusToCharacter(state, char, "Unangreifbar", { expiresAfterTurn: state.turnNumber + 1 });
        addLog(state, link.seat, `Hooha!: Sekke ist für 1 Runde unangreifbar!`, "action");
      } else if (char && card?.name === "Kakashi") {
        const moveLink = [...state.chain].reverse().find((l) => l.sourceKind === "move");
        if (moveLink) {
          moveLink.negated = true;
          addLog(state, link.seat, `Kamui annulliert den Angriff "${moveLink.label}"!`, "chain");
        }
      } else if (char && card?.name === "Uravity") {
        triggerUravityRelease(state, link.seat, rng, "Aufhebung");
      } else if (char && card?.name === "Kyte") {
        const roll = Math.floor(rng() * 9) + 1;
        char.crazySlotsMultiplier = roll;
        addLog(state, link.seat, `🎲 Crazy Slots würfelt ${roll} → Clown Roulette verursacht ${roll * 10} Schaden!`, "action");
      } else if (char && card?.name === "Chrollo") {
        const candidates = state.recentMoves.filter(
          (rm) => rm.usedTurn >= char.summonedTurn && rm.sourceInstanceId !== char.instanceId
        );
        if (candidates.length === 0) {
          addLog(state, link.seat, `Skill Hunter: Seit Chrollos Beschwörung wurde noch kein anderer Move benutzt.`, "info");
        } else {
          // Deduplicate by sourceInstanceId + moveIndex
          const seen = new Set<string>();
          const unique = [...candidates].reverse().filter((rm) => {
            const k = `${rm.sourceInstanceId}:${rm.moveIndex}`;
            if (seen.has(k)) return false;
            seen.add(k);
            return true;
          });
          setChoice(state, {
            seat: link.seat,
            title: "📖 Chrollo: Skill Hunter",
            subtitle: "Wähle einen benutzten Move zum Stehlen & Speichern (wird beim Original gesperrt):",
            cardId: card.id,
            kind: "CHROLLO_STEAL_MOVE",
            options: unique.map((rm) => ({
              id: `${rm.sourceInstanceId}:${rm.moveIndex}`,
              label: `${rm.cardName}: ${rm.move.name}`,
              description: rm.move.damage ? `${rm.move.damage} DMG (${rm.attribute})` : rm.move.description || rm.move.raw,
              cardId: rm.cardId,
            })),
            context: { charZone: link.charZone },
          });
        }
      } else if (char && card?.name === "Sasuke") {
        const currentRound = Math.ceil(Math.max(1, state.turnNumber) / 2);
        const hasAmaterasuInDeck = state.players[link.seat].mainDeck.some(
          (c) => getCard(c.cardId).name === "Amaterasu"
        );
        const hasBurningAmaterasu = state.players.some((p) =>
          p.characters.some(
            (c) =>
              c !== null &&
              c.statuses.includes("Verbrennung") &&
              c.notes.toLowerCase().includes("amaterasu")
          )
        );
        const opts: ChoiceOption[] = [];
        if (!char.sasukeAmaterasuUsed && hasAmaterasuInDeck) {
          opts.push({
            id: "PLAY_AMATERASU",
            label: "🔥 Amaterasu vom M-Deck ausspielen (1×/Spiel)",
            description: "Sucht 'Amaterasu' aus dem M-Deck und verbrennt ein Ziel unheilbar (20 DMG/End-Phase)",
          });
        }
        if (char.sasukeMoveBurnUsedRound !== currentRound && hasBurningAmaterasu) {
          opts.push({
            id: "MOVE_BURN",
            label: "🔄 Amaterasu-Verbrennung verschieben (1×/Runde)",
            description: "Verschiebt eine Amaterasu-Verbrennung auf einen anderen Charakter",
          });
        }
        if (opts.length === 0) {
          addLog(
            state,
            link.seat,
            `Enton: Aktuell weder 'Amaterasu' im M-Deck (oder schon genutzt) noch eine Amaterasu-Verbrennung auf dem Feld.`,
            "info"
          );
        } else {
          setChoice(state, {
            seat: link.seat,
            title: "👁️ Sasuke: Enton",
            subtitle: "Wähle den Enton-Effekt:",
            cardId: card.id,
            kind: "SASUKE_ENTON_MODE",
            options: opts,
            context: { charZone: link.charZone },
          });
        }
      } else if (char && card?.name === "Hisoka") {
        if (char.equips.length > 0) {
          addLog(state, link.seat, `Bungee Gum: Hisoka trägt bereits ein Equip-Item.`, "info");
        } else {
          const oppS = otherSeat(link.seat);
          const oppEquips: ChoiceOption[] = [];
          state.players[oppS].characters.forEach((ec, ez) => {
            if (!ec) return;
            ec.equips.forEach((eq, ei) => {
              oppEquips.push({
                id: `${ez}:${ei}`,
                label: `${getCard(eq.cardId).name} (von ${getCard(ec.cardId).name})`,
                description: `Zone ${ez + 1}`,
                cardId: eq.cardId,
              });
            });
          });
          if (oppEquips.length === 0) {
            addLog(state, link.seat, `Bungee Gum: Gegner hat keine ausgerüsteten Equip-Items.`, "info");
          } else {
            setChoice(state, {
              seat: link.seat,
              title: "🃏 Hisoka: Bungee Gum",
              subtitle: "Wähle ein gegnerisches Equip-Item zum Stehlen:",
              cardId: card.id,
              kind: "HISOKA_STEAL_EQUIP",
              options: oppEquips,
              context: { charZone: link.charZone, oppSeat: oppS },
            });
          }
        }
      } else {
        addLog(state, link.seat, `Fähigkeit "${link.label}" aufgelöst: ${link.description}`, "action");
      }
    }

    if (state.pendingChoice !== null || state.winner !== null) return;
  }

  finishChainOrAdvance(state, rng);
}

function canSummonUnderBoardPermas(
  state: GameState,
  seat: PlayerSeat,
  charCard: CharacterCard
): { ok: boolean; error?: string } {
  const player = state.players[seat];
  const charAttrs = [charCard.attribute, ...charCard.secondaryAttributes];

  if (hasActivePerma(state, "ANY", "Bunte Truppe")) {
    const conflict = player.characters.some(
      (c) => c !== null && getEffectiveAttributes(c).some((a) => charAttrs.includes(a))
    );
    if (conflict) {
      return { ok: false, error: "Bunte Truppe aktiv: Du darfst nur 1 Charakter jedes Attributs besitzen." };
    }
  }

  if (hasActivePerma(state, "ANY", "Gildenkrieg")) {
    const existingChars = player.characters.filter((c): c is BoardCharacter => c !== null);
    if (existingChars.length > 0) {
      let commonAttrs = getEffectiveAttributes(existingChars[0]);
      for (let i = 1; i < existingChars.length; i++) {
        const nextAttrs = getEffectiveAttributes(existingChars[i]);
        commonAttrs = commonAttrs.filter((a) => nextAttrs.includes(a));
      }
      if (!commonAttrs.some((a) => charAttrs.includes(a))) {
        return {
          ok: false,
          error: `Gildenkrieg aktiv: Du darfst nur Charaktere eines Attributs (${commonAttrs.join("/") || getEffectiveAttributes(existingChars[0]).join("/")}) besitzen.`,
        };
      }
    }
  }
  return { ok: true };
}

function enforceBoardAttributeRules(
  state: GameState,
  cardId: string,
  seatOrder: PlayerSeat[]
): boolean {
  if (hasActivePerma(state, "ANY", "Gildenkrieg")) {
    for (const s of seatOrder) {
      const chars = state.players[s].characters.filter((c): c is BoardCharacter => c !== null);
      if (chars.length <= 1) continue;
      const allPresentAttrs = Array.from(new Set(chars.flatMap((c) => getEffectiveAttributes(c))));
      const singleAttrCoversAll = allPresentAttrs.some((attr) =>
        chars.every((c) => getEffectiveAttributes(c).includes(attr))
      );
      if (!singleAttrCoversAll) {
        setChoice(state, {
          seat: s,
          title: "⚔️ Gildenkrieg – 1 Attribut behalten",
          subtitle: "Wähle das Attribut, das du behältst (alle deine anderen Charaktere wandern auf den Friedhof):",
          cardId,
          kind: "GILDENKRIEG_KEEP_ATTR",
          options: allPresentAttrs.map((attr) => {
            const keptCount = chars.filter((c) => getEffectiveAttributes(c).includes(attr)).length;
            return {
              id: attr,
              label: `${attr} behalten`,
              description: `${keptCount} Charakter(e) bleiben, ${chars.length - keptCount} auf Friedhof`,
            };
          }),
          context: { targetSeat: s, remainingSeats: seatOrder.filter((x) => x !== s) },
        });
        return true;
      }
    }
  }

  if (hasActivePerma(state, "ANY", "Bunte Truppe")) {
    for (const s of seatOrder) {
      const chars = state.players[s].characters
        .map((c, z) => (c ? { c, z } : null))
        .filter((x): x is { c: BoardCharacter; z: number } => x !== null);
      const attrCounts = new Map<Attribute, number>();
      for (const { c } of chars) {
        for (const a of getEffectiveAttributes(c)) {
          attrCounts.set(a, (attrCounts.get(a) ?? 0) + 1);
        }
      }
      const dupAttrs = Array.from(attrCounts.entries())
        .filter(([, cnt]) => cnt > 1)
        .map(([a]) => a);
      if (dupAttrs.length > 0) {
        const conflicting = chars.filter(({ c }) =>
          getEffectiveAttributes(c).some((a) => dupAttrs.includes(a))
        );
        setChoice(state, {
          seat: s,
          title: "🌈 Bunte Truppe – doppeltes Attribut entfernen",
          subtitle: `Du hast mehrere Charaktere mit Attribut ${dupAttrs.join("/")}. Wähle einen zum Ablegen auf den Friedhof:`,
          cardId,
          kind: "BUNTE_TRUPPE_DISCARD",
          options: conflicting.map(({ c, z }) => ({
            id: String(z),
            label: `Zone ${z + 1}: ${getCard(c.cardId).name}`,
            description: `${getEffectiveAttributes(c).join("/")} • ${c.currentHp}/${c.maxHp} HP`,
            cardId: c.cardId,
          })),
          context: { targetSeat: s, seatOrder },
        });
        return true;
      }
    }
  }

  return false;
}

function getActiveEinseitigerKampfRules(state: GameState): { blocked: Attribute[]; forced: Attribute[] } {
  const blocked: Attribute[] = [];
  const forced: Attribute[] = [];
  for (const p of state.players) {
    for (const it of p.items) {
      if (it && getCard(it.cardId).name === "Einseitiger Kampf") {
        if (it.blockedAttribute) blocked.push(it.blockedAttribute);
        if (it.forcedAttribute) forced.push(it.forcedAttribute);
      }
    }
  }
  return { blocked, forced };
}

function getRequiredItemTargets(
  state: GameState,
  seat: PlayerSeat,
  itemDef: ItemCard,
  selfItemZone: number
): { subtitle: string; options: ChoiceOption[] } | null {
  const opp = otherSeat(seat);
  const name = itemDef.name;

  const charOptions = (seats: PlayerSeat[], filterFn?: (c: BoardCharacter) => boolean): ChoiceOption[] => {
    const out: ChoiceOption[] = [];
    for (const s of seats) {
      state.players[s].characters.forEach((c, z) => {
        if (!c) return;
        if (filterFn && !filterFn(c)) return;
        out.push({
          id: `CHAR:${s}:${z}`,
          label: `${state.players[s].name} Z${z + 1}: ${getCard(c.cardId).name}`,
          description: `${c.currentHp}/${c.maxHp} HP • ${getEffectiveAttributes(c).join("/")}`,
          cardId: c.cardId,
        });
      });
    }
    return out;
  };

  if (
    name === "Amaterasu" ||
    name === "Lullaby" ||
    name === "Cross Tail" ||
    name === "Eraserhead" ||
    name === "Shintenshin no Jutsu" ||
    name === "Schlüssel: Taurus" ||
    name === "Schlüssel: Aries"
  ) {
    return {
      subtitle: `Wähle einen gegnerischen Charakter als Ziel für "${name}":`,
      options: charOptions([opp], (c) => !c.statuses.includes("Unberührt")),
    };
  }
  if (name === "Death Note") {
    const opts = charOptions([opp, seat], (c) => !c.statuses.includes("Unberührt"));
    if (hasActivePerma(state, seat, "Shinigamiaugen")) {
      const oppHandChars = state.players[opp].handM.filter((c) => getCharacterCard(c.cardId) !== null);
      if (oppHandChars.length > 0) {
        opts.push({
          id: "HAND_SHINIGAMI",
          label: "👁️ Charakter von gegnerischer Hand wählen (Shinigamiaugen)",
          description: `${oppHandChars.length} Charakter(e) auf der gegnerischen Hand`,
        });
      }
    }
    return { subtitle: `Wähle das Ziel für "Death Note":`, options: opts };
  }
  if (name === "Umwandlung" || name === "Schlüssel: Leo") {
    return {
      subtitle: `Wähle einen Charakter als Ziel für "${name}":`,
      options: charOptions([opp, seat]),
    };
  }
  if (name === "Dr Blythe" || name === "Wall Nirvana" || name === "Der Stratege" || name === "Schlüssel: Virgo") {
    return {
      subtitle: `Wähle einen eigenen Charakter als Ziel für "${name}":`,
      options: charOptions([seat]),
    };
  }
  if (name === "Refill") {
    return {
      subtitle: `Wähle einen eigenen Charakter (außer Lucy) für "Refill":`,
      options: charOptions([seat], (c) => getCard(c.cardId).name !== "Lucy"),
    };
  }
  if (name === "Sakatoki" || name === "Schlüssel: Sagittarius") {
    const opts: ChoiceOption[] = [];
    for (const s of [opp, seat] as PlayerSeat[]) {
      state.players[s].items.forEach((it, iz) => {
        if (!it) return;
        if (s === seat && iz === selfItemZone) return;
        opts.push({
          id: `ITEM:${s}:${iz}`,
          label: `${state.players[s].name} Item ${iz + 1}: ${getCard(it.cardId).name}`,
          description: `${it.itemType}-Item`,
          cardId: it.cardId,
        });
      });
    }
    return { subtitle: `Wähle ein Item auf dem Feld zum Zerstören (${name}):`, options: opts };
  }
  if (name === "Fehltritt") {
    return {
      subtitle: `Wähle eine gegnerische Charakterzone (1–4) für "Fehltritt":`,
      options: [0, 1, 2, 3].map((z) => ({
        id: `ZONE:${opp}:${z}`,
        label: `Gegner Zone ${z + 1}`,
        description: state.players[opp].characters[z] ? "Aktuell belegt" : "Frei (nächste Beschwörung wird gesperrt)",
      })),
    };
  }
  return null;
}

function applyEquipEffectsToChar(state: GameState, seat: PlayerSeat, charZone: number, inst: CardInstance) {
  const targetChar = state.players[seat].characters[charZone];
  if (!targetChar) return;
  const itemDef = getItemCard(inst.cardId)!;
  targetChar.equips.push(inst);
  targetChar.interactedThisTurn = true;

  if (itemDef.name === "Blitzflammendrachenmodus" && !targetChar.extraAttributes.includes("Blitz")) {
    targetChar.extraAttributes.push("Blitz");
  }
  if (itemDef.name === "Schatteneisendrachenmodus" && !targetChar.extraAttributes.includes("Dunkel")) {
    targetChar.extraAttributes.push("Dunkel");
  }
  if (itemDef.name === "Mastema") {
    targetChar.timedEffects.push({
      kind: "MASTEMA_DOOM",
      expiresAfterTurn: state.turnNumber + 3,
    });
  }
  if (itemDef.name === "Shamshir" && !targetChar.extraMoves.some((m) => m.name === SHAMSHIR_MOVE.name)) {
    targetChar.extraMoves.push({ ...SHAMSHIR_MOVE });
  }
  if (itemDef.name === "Geass" && !targetChar.extraMoves.some((m) => m.name === GEASS_MOVE.name)) {
    targetChar.extraMoves.push({ ...GEASS_MOVE });
  }

  addLog(
    state,
    seat,
    `${state.players[seat].name} rüstet ${getCard(targetChar.cardId).name} mit "${itemDef.name}" aus.`,
    "action"
  );
  recordCardPlayed(state, seat, itemDef.name);
  if (state.winner !== null) return;

  if (itemDef.name === "Dimensionsriss") {
    setChoice(state, {
      seat,
      title: `Dimensionsriss → ${getCard(targetChar.cardId).name}`,
      subtitle: "Wähle den neuen Anime für diesen Charakter:",
      cardId: itemDef.id,
      kind: "DIMENSIONSRISS_ANIME",
      options: ALL_ANIMES.map((anime) => ({ id: anime, label: anime })),
      context: { targetSeat: seat, targetZone: charZone },
    });
  }
}

function hasAnyQuickReaction(state: GameState, seat: PlayerSeat): boolean {
  // On Turn 1 Draw-Phase the board is completely empty (no targets, no abilities)
  if (state.turnNumber === 1 && state.phase === "DRAW") return false;
  const p = state.players[seat];
  const opp = state.players[otherSeat(seat)];
  const anyBoardChar = p.characters.some((c) => c !== null) || opp.characters.some((c) => c !== null);

  for (const c of [...p.handM, ...p.handA]) {
    if (!isItemQuickNow(p, c.cardId)) continue;
    const item = getItemCard(c.cardId);
    if (!item) continue;
    if (item.name === "Mahapadma" && (state.phase !== "DRAW" || !opp.characters.some(Boolean))) continue;
    if (item.name.startsWith("Schlüssel:")) {
      const hasLucy = p.characters.some(
        (ch) => ch !== null && getCard(ch.cardId).name === "Lucy" && getEffectiveAnime(ch) === "Fairy Tail"
      );
      if (!hasLucy) continue;
    }
    if (item.name === "Jutsu des Tausches") {
      const hasNarutoTarget = state.chain.some(
        (cl) =>
          cl.sourceKind === "move" &&
          !cl.negated &&
          cl.targetSeat !== undefined &&
          typeof cl.targetZone === "number" &&
          state.players[cl.targetSeat].characters[cl.targetZone] !== null &&
          getEffectiveAnime(state.players[cl.targetSeat].characters[cl.targetZone]!) === "Naruto"
      );
      if (!hasNarutoTarget) continue;
    }
    if (item.name === "Cross Tail") {
      const oppChars = opp.characters.filter(Boolean).length;
      const myChars = p.characters.filter(Boolean).length;
      if (!opp.characters.some(Boolean) || !(oppChars > 1 || myChars === 0)) continue;
    }
    if (state.phase === "DRAW" && !anyBoardChar && item.name !== "Zeitsprung" && item.name !== "Kansou") continue;
    return true;
  }

  for (const ch of p.characters) {
    if (!ch || ch.abilityDisabled || ch.abilityUsed) continue;
    if (ch.statuses.includes("Vereisung") || ch.statuses.includes("Schlaf") || ch.statuses.includes("Gesperrt")) continue;
    const def = getCharacterCard(ch.cardId);
    if (!def || def.ability.likelyPassive) continue;
    if (def.name === "Kakashi" && !state.chain.some((cl) => cl.sourceKind === "move" && !cl.negated)) continue;
    if (def.name === "Yuno" && !ch.equips.some((e) => getCard(e.cardId).name === "Bell")) continue;
    if (def.name === "Franky" && (ch.interactedThisTurn || ch.counters <= 0)) continue;
    if (def.name === "Hisoka" && ch.equips.length > 0) continue;
    return true;
  }
  return false;
}

export function applyAction(
  state: GameState,
  seat: PlayerSeat,
  action: GameAction,
  rng: RngFn = defaultRng
): { ok: boolean; error?: string } {
  const res = applyActionCore(state, seat, action, rng);
  if (!res.ok) return res;

  // In Solo-Test / Hotseat mode, auto-skip empty reaction windows when the priority player has no Quick-Item / ability
  if (state.mode === "hotseat" && !action.type.startsWith("SANDBOX_")) {
    for (let guard = 0; guard < 6; guard++) {
      if (state.winner !== null || state.pendingChoice !== null || state.prioritySeat === null) break;
      const ps = state.prioritySeat;
      const shouldAutoPass =
        state.chain.length > 0
          ? !hasAnyQuickReaction(state, ps)
          : ps !== state.activeSeat && !hasAnyQuickReaction(state, ps);
      if (!shouldAutoPass) break;
      const passRes = applyActionCore(state, ps, { type: "PASS_PRIORITY" }, rng);
      if (!passRes.ok) break;
    }
  }
  return res;
}

function applyActionCore(
  state: GameState,
  seat: PlayerSeat,
  action: GameAction,
  rng: RngFn = defaultRng
): { ok: boolean; error?: string } {
  if (
    state.pendingChoice !== null &&
    action.type !== "RESOLVE_CHOICE" &&
    action.type !== "SET_SPECTATOR_HAND" &&
    !action.type.startsWith("SANDBOX_")
  ) {
    return { ok: false, error: `Offene Auswahl erforderlich: ${state.pendingChoice.title}` };
  }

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
      if (typeof action.avatar === "string") player.avatar = action.avatar.slice(0, 95_000);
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

    case "SET_SPECTATOR_HAND": {
      player.allowSpectatorHand = action.allow;
      addLog(
        state,
        seat,
        `👁️ ${player.name} hat seine Hand für Zuschauer ${action.allow ? "freigegeben" : "wieder verborgen"}.`,
        "info"
      );
      return { ok: true };
    }

    case "MULLIGAN": {
      if (state.phase !== "SETUP_MULLIGAN") return { ok: false, error: "Nicht in der Mulligan-Phase." };
      if (player.mulliganDone) return { ok: false, error: "Du hast deine Starthand bereits entschieden." };
      if (!action.keep) {
        player.mainDeck.push(...player.handM);
        player.equipDeck.push(...player.handA);
        player.handM = [];
        player.handA = [];
        player.mainDeck = shuffle(player.mainDeck, rng);
        player.equipDeck = shuffle(player.equipDeck, rng);
        for (let i = 0; i < 4; i++) drawFromDeck(state, seat, "M", true, true);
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
        enterDrawPhase(state, rng);
      } else {
        state.attributePickerSeat = oppSeat;
      }
      return { ok: true };
    }

    case "DRAW_PHASE_CARDS": {
      if (state.phase !== "DRAW") return { ok: false, error: "Nur in der Draw-Phase möglich." };
      if (seat !== state.activeSeat) return { ok: false, error: "Nur der Zugspieler darf seine Karten ziehen." };
      if (state.drawStepCompleted) return { ok: false, error: "Du hast in dieser Draw-Phase bereits gezogen." };

      if (state.turnNumber === 1) {
        drawFromDeck(state, seat, "A", false, true);
        addLog(state, seat, `🃏 ${player.name} zieht 1 A-Deck-Karte (1. Zug).`, "action");
      } else {
        drawFromDeck(state, seat, "M", false, true);
        drawFromDeck(state, seat, "A", false, true);
        addLog(state, seat, `🃏 ${player.name} zieht 1 M-Deck- und 1 A-Deck-Karte.`, "action");
      }

      state.drawStepCompleted = true;

      // Momobami (Kakegurui): automatic double dice roll in every Draw-Phase!
      for (const s of [0, 1] as PlayerSeat[]) {
        for (const c of state.players[s].characters) {
          if (c && getCard(c.cardId).name === "Momobami" && !isAbilityPassiveDisabled(state, c)) {
            const d1 = Math.floor(rng() * 6) + 1;
            const d2 = Math.floor(rng() * 6) + 1;
            const targetS: PlayerSeat = d1 % 2 === 0 ? s : otherSeat(s);
            if (d2 % 2 === 0) {
              state.players[targetS].lp = Math.min(20, state.players[targetS].lp + 1);
              addLog(
                state,
                s,
                `🎲 Momobami würfelt (${d1}, ${d2}): ${state.players[targetS].name} heilt +1 LP (${state.players[targetS].lp} LP)!`,
                "action"
              );
            } else {
              addLog(
                state,
                s,
                `🎲 Momobami würfelt (${d1}, ${d2}): ${state.players[targetS].name} verliert 1 LP!`,
                "combat"
              );
              reduceLp(state, targetS, 1, "Momobami Würfel");
              if (state.winner !== null) return { ok: true };
            }
          }
        }
      }

      state.prioritySeat = oppSeat;
      state.lastEventLabel = `${player.name} hat gezogen (Draw-Phase)`;
      state.consecutivePasses = 0;
      return { ok: true };
    }

    case "PASS_PRIORITY": {
      if (state.prioritySeat !== seat) return { ok: false, error: "Du hast aktuell keine Priority." };
      if (state.phase === "DRAW" && !(state.drawStepCompleted ?? true)) {
        return { ok: false, error: "Ziehe zuerst deine Karte(n) in der Draw-Phase!" };
      }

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
        enterDrawPhase(state, rng);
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
        // Einseitiger Kampf (#16): forced attribute characters MUST attack if possible (on Turn 2+)!
        if (state.turnNumber > 1 && !player.cannotAttackThisTurn && !player.cannotUseMovesThisTurn) {
          const { blocked, forced } = getActiveEinseitigerKampfRules(state);
          if (forced.length > 0) {
            const mustAttackChar = player.characters.find((c, z) => {
              if (!c || c.movedThisTurn) return false;
              if (player.strategistCharZone !== null && player.strategistCharZone !== z) return false;
              if (
                c.statuses.includes("Vereisung") ||
                c.statuses.includes("Schlaf") ||
                c.statuses.includes("Gesperrt") ||
                c.timedEffects.some((e) => e.kind === "NO_ATTACK")
              ) {
                return false;
              }
              const attrs = getEffectiveAttributes(c);
              if (!attrs.some((a) => forced.includes(a))) return false;
              if (attrs.some((a) => blocked.includes(a))) return false;
              return getCharacterMoves(c).some((m) => m.isAttack);
            });
            if (mustAttackChar) {
              return {
                ok: false,
                error: `Einseitiger Kampf: ${getCard(mustAttackChar.cardId).name} (${forced.join("/")}) muss angreifen, bevor du die End-Phase betrittst!`,
              };
            }
          }
        }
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
      if (player.cannotSummonThisTurn) {
        return { ok: false, error: "Du darfst in diesem Zug keine weiteren Charaktere ausspielen (Death Note)." };
      }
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

      const permaCheck = canSummonUnderBoardPermas(state, seat, charCard);
      if (!permaCheck.ok) return permaCheck;

      if (action.useFreeSummon) {
        if (player.freeSummonUsed) return { ok: false, error: "Gratisbeschwörung wurde diesen Zug schon genutzt." };
        const matchesChosen = charAttrs.some((a) => player.chosenAttributes.includes(a));
        const akatsukiSummon =
          !matchesChosen &&
          hasActivePerma(state, seat, "Akatsuki-Versammlung") &&
          (charCard.name === "Kisame" || charCard.name === "Hidan");
        if (!matchesChosen && !akatsukiSummon) {
          return {
            ok: false,
            error: `Gratisbeschwörung nur für deine Attribute (${player.chosenAttributes.join(" / ")}) möglich.`,
          };
        }
        player.freeSummonUsed = true;
        if (akatsukiSummon) {
          reduceLp(state, seat, 1, `Akatsuki-Versammlung (${charCard.name})`);
          if (state.winner !== null) return { ok: true };
        }
      } else {
        const payments = action.hpPayments ?? [];
        let paidFromChars = 0;
        for (const p of payments) {
          const donor = player.characters[p.zoneIndex];
          if (!donor) return { ok: false, error: `Kein Charakter in Zone ${p.zoneIndex + 1} zum HP-Zahlen.` };
          if (donor.statuses.includes("Gesperrt")) {
            return { ok: false, error: `${getCard(donor.cardId).name} ist gesperrt – keine Interaktion/HP-Zahlung möglich!` };
          }
          if (donor.cannotPayHp) {
            return { ok: false, error: `Du kannst die HP von ${getCard(donor.cardId).name} nicht verringern.` };
          }
          if (p.amount <= 0 || p.amount > donor.currentHp) {
            return { ok: false, error: `Ungültige HP-Zahlung von ${getCard(donor.cardId).name}.` };
          }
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

        player.hpAllowanceRemaining -= neededFromAllowance;
        for (const p of payments) {
          const donor = player.characters[p.zoneIndex]!;
          donor.currentHp -= p.amount;
          donor.interactedThisTurn = true;
          if (donor.currentHp <= 0) {
            player.characters[p.zoneIndex] = null;
            clearEquipsFromItemZones(state, donor.instanceId);
            state.players[donor.owner].graveyard.push({
              instanceId: donor.instanceId,
              cardId: donor.cardId,
              owner: donor.owner,
            });
            for (const eq of donor.equips) state.players[eq.owner].graveyard.push(eq);
            releaseLinkedLocks(state, donor.instanceId);
            addLog(state, seat, `${getCard(donor.cardId).name} wurde als Beschwörungs-HP geopfert.`, "action");
          }
        }
      }

      player.handM.splice(handIdx, 1);
      player.playedCardNamesThisTurn.push(charCard.name);
      player.interactedAnyThisTurn = true;

      const summoned = createBoardCharacter(inst, state.turnNumber);
      player.characters[action.zoneIndex] = summoned;

      // Fehltritt trap check!
      const trapIdx = player.trappedCharZones.indexOf(action.zoneIndex);
      if (trapIdx !== -1) {
        player.trappedCharZones.splice(trapIdx, 1);
        applyStatusToCharacter(state, summoned, "Gesperrt", { expiresAfterTurn: state.turnNumber + 1 });
        addLog(
          state,
          seat,
          `⚠️ Fehltritt ausgelöst! ${charCard.name} in Zone ${action.zoneIndex + 1} wird für 1 Runde gesperrt!`,
          "combat"
        );
      }

      // Zorro Schwertmeister (places Zorros Schwert into an Item-Zone too #5!)
      if (charCard.name === "Zorro") {
        const swordIdx = player.equipDeck.findIndex((c) => getCard(c.cardId).name === "Zorros Schwert");
        const openItemZ = player.items.findIndex((z) => z === null);
        if (swordIdx !== -1 && openItemZ !== -1) {
          const [sword] = player.equipDeck.splice(swordIdx, 1);
          player.equipDeck = shuffle(player.equipDeck, rng);
          attachEquipToItemZone(state, seat, sword, summoned, openItemZ);
          summoned.equips.push(sword);
          addLog(state, seat, `Schwertmeister: Zorros Schwert automatisch in Item-Zone ${openItemZ + 1} ausgerüstet!`, "action");
        }
      }

      addLog(
        state,
        seat,
        `${player.name} beschwört ${charCard.name} (${charCard.attribute}, ${charCard.hp} HP) in Zone ${action.zoneIndex + 1}${action.useFreeSummon ? " [Gratis]" : " [HP-Kosten]"}.`,
        "action"
      );

      recordCardPlayed(state, seat, charCard.name);
      if (state.winner !== null) return { ok: true };

      // Star Dress auto-equip prompt when Fairy Tail Lucy is summoned as your only character
      if (
        charCard.name === "Lucy" &&
        charCard.anime === "Fairy Tail" &&
        player.characters.filter(Boolean).length === 1
      ) {
        const starDress = player.equipDeck.find((c) => getCard(c.cardId).name === "Star Dress");
        if (starDress) {
          setChoice(state, {
            seat,
            title: "✨ Star Dress aus dem A-Deck ausrüsten?",
            subtitle: "Lucy ist dein einziger Charakter – du kannst 'Star Dress' direkt vom Ausrüstungsdeck ausrüsten!",
            cardId: starDress.cardId,
            kind: "STAR_DRESS_AUTO_EQUIP",
            options: [
              { id: "YES", label: "⭐ Ja, Star Dress ausrüsten!", cardId: starDress.cardId },
              { id: "NO", label: "Nein, im A-Deck lassen" },
            ],
            context: { charZone: action.zoneIndex, equipInstanceId: starDress.instanceId },
          });
        }
      }

      state.prioritySeat = oppSeat;
      state.lastEventLabel = `Beschwörung: ${charCard.name} (Zone ${action.zoneIndex + 1})`;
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
      if (state.phase === "DRAW" && !(state.drawStepCompleted ?? true)) {
        return { ok: false, error: "Ziehe zuerst deine Karte(n) in der Draw-Phase!" };
      }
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

      // Specific activation preconditions
      if (itemDef.name === "Mahapadma" && state.phase !== "DRAW") {
        return { ok: false, error: "Mahapadma kann nur in der Draw-Phase aktiviert werden." };
      }
      if (itemDef.name === "Death Note") {
        const myChars = player.characters.filter(Boolean).length;
        const oppChars = opponent.characters.filter(Boolean).length;
        if (myChars > oppChars) {
          return { ok: false, error: "Death Note kann nicht aktiviert werden, wenn du mehr Charaktere besitzt als der Gegner." };
        }
      }
      if (itemDef.name === "Cross Tail") {
        const myChars = player.characters.filter(Boolean).length;
        const oppChars = opponent.characters.filter(Boolean).length;
        if (!(oppChars > 1 || myChars === 0)) {
          return { ok: false, error: "Cross Tail erfordert: Gegner hat > 1 Charakter oder du hast keinen Charakter." };
        }
      }
      if (itemDef.name === "Fairy Law") {
        const myChars = player.characters.filter((c): c is BoardCharacter => c !== null);
        if (myChars.length === 0 || !myChars.every((c) => getEffectiveAnime(c) === "Fairy Tail")) {
          return { ok: false, error: "Fairy Law erfordert, dass du nur Fairy-Tail-Charaktere kontrollierst." };
        }
      }
      if (itemDef.name.startsWith("Schlüssel:")) {
        if (player.keysLockedUntilTurn !== null && state.turnNumber <= player.keysLockedUntilTurn) {
          return { ok: false, error: "Schlüssel-Karten sind aktuell gesperrt!" };
        }
        if (player.keysPlayedThisRound >= 3) {
          return { ok: false, error: "Du kannst maximal 3 Schlüssel-Karten pro Runde ausspielen." };
        }
        const hasLucy = player.characters.some(
          (c) =>
            c !== null &&
            ((getCard(c.cardId).name === "Lucy" && getEffectiveAnime(c) === "Fairy Tail") ||
              (getCard(c.cardId).name === "Chelsea" && !isAbilityPassiveDisabled(state, c)))
        );
        if (!hasLucy) {
          return { ok: false, error: "Schlüssel-Karten erfordern eine Fairy-Tail-Lucy (oder Chelsea) auf deinem Feld." };
        }
        if (itemDef.name === "Schlüssel: Aquarius" && player.interactedAnyThisTurn) {
          return { ok: false, error: "Schlüssel: Aquarius erfordert 'Ungenutzt ALLES' (noch keine Aktion diesen Zug)." };
        }
      }

      if (itemDef.itemType === "Equip") {
        // Equip-Items are placed into a free Item-Zone (or stacked for Zorros Schwert) AND linked to a character (#5!)
        if (action.equipTargetZone !== undefined) {
          const targetChar = player.characters[action.equipTargetZone];
          if (!targetChar) return { ok: false, error: "Wähle einen eigenen Charakter als Equip-Ziel." };
          if (targetChar.statuses.includes("Gesperrt")) {
            return { ok: false, error: `${getCard(targetChar.cardId).name} ist gesperrt – kein Ausrüsten möglich!` };
          }
          const eqCheck = validateEquipTarget(state, itemDef, targetChar);
          if (!eqCheck.ok) return eqCheck;
          const zoneRes = attachEquipToItemZone(state, seat, inst, targetChar, action.itemZone);
          if (!zoneRes.ok) return zoneRes;

          handArr.splice(idx, 1);
          if (seat === state.activeSeat) player.playedCardNamesThisTurn.push(itemDef.name);
          player.interactedAnyThisTurn = true;
          applyEquipEffectsToChar(state, seat, action.equipTargetZone, inst);
          if (state.winner !== null) return { ok: true };

          state.prioritySeat = oppSeat;
          state.lastEventLabel = `Ausrüstung: ${itemDef.name} auf ${getCard(targetChar.cardId).name}`;
          state.consecutivePasses = 0;
          return { ok: true };
        }

        // Placed into an Item-Zone first -> ask player which valid character receives this Equip!
        const validChars = player.characters
          .map((c, z) => (c ? { c, z } : null))
          .filter(
            (x): x is { c: BoardCharacter; z: number } =>
              x !== null && !x.c.statuses.includes("Gesperrt") && validateEquipTarget(state, itemDef, x.c).ok
          );
        if (validChars.length === 0) {
          return { ok: false, error: `Kein gültiger eigener Charakter für "${itemDef.name}" auf dem Feld.` };
        }
        let eqZone = action.itemZone;
        if (eqZone === undefined) eqZone = player.items.findIndex((z) => z === null);
        const canStackSword =
          itemDef.name === "Zorros Schwert" &&
          player.items.some((it) => it !== null && getCard(it.cardId).name === "Zorros Schwert");
        if (!canStackSword && (eqZone < 0 || eqZone > 2 || player.items[eqZone] !== null)) {
          return { ok: false, error: "Keine freie Item-Zone für dieses Equip verfügbar (max. 3)." };
        }

        handArr.splice(idx, 1);
        if (seat === state.activeSeat) player.playedCardNamesThisTurn.push(itemDef.name);
        player.interactedAnyThisTurn = true;

        if (!canStackSword) {
          player.items[eqZone] = {
            instanceId: inst.instanceId,
            cardId: inst.cardId,
            owner: inst.owner,
            itemType: "Equip",
            counters: 0,
            interactedThisTurn: true,
            equippedToInstanceId: null,
          };
        }

        setChoice(state, {
          seat,
          title: `🗡️ ${itemDef.name} – Charakter wählen`,
          subtitle: `Wähle den eigenen Charakter, den du mit "${itemDef.name}" ausrüsten möchtest:`,
          cardId: itemDef.id,
          kind: "EQUIP_TARGET",
          options: validChars.map(({ c, z }) => ({
            id: String(z),
            label: `Zone ${z + 1}: ${getCard(c.cardId).name}`,
            description: `${c.currentHp}/${c.maxHp} HP • ${getEffectiveAttributes(c).join("/")}`,
            cardId: c.cardId,
          })),
          context: { itemZone: canStackSword ? -1 : eqZone, inst },
        });
        return { ok: true };
      }

      // Upfront ';' / Free-Summon replacement costs BEFORE opponent may react!
      if (
        itemDef.name === "Edo Tensei" ||
        itemDef.name === "Tor des gefallenen Engels" ||
        itemDef.name === "Menschenmarionette"
      ) {
        if (player.cannotSummonThisTurn) {
          return { ok: false, error: `"${itemDef.name}" kann nicht gespielt werden – Beschwörungen sind diesen Zug gesperrt (Death Note).` };
        }
        if (player.freeSummonUsed) {
          return { ok: false, error: `"${itemDef.name}" benötigt deine noch ungenutzte Gratisbeschwörung.` };
        }
        player.freeSummonUsed = true;
      }
      if (itemDef.name === "Handel mit dem Shinigami") {
        reduceLp(state, seat, 1, "Handel mit dem Shinigami (Kosten)");
        if (state.winner !== null) return { ok: true };
      }

      let zone = action.itemZone;
      if (zone === undefined) zone = player.items.findIndex((z) => z === null);
      if (zone < 0 || zone > 2 || player.items[zone] !== null) {
        return { ok: false, error: "Keine freie Item-Zone verfügbar (max. 3)." };
      }

      // If this item requires a target and none was passed yet (e.g. dragged onto a free Item-Zone #9!),
      // verify valid targets exist BEFORE placing, then open ITEM_TARGET choice!
      const reqTargets =
        action.targetSeat === undefined && action.targetZone === undefined
          ? getRequiredItemTargets(state, seat, itemDef, zone)
          : null;
      if (reqTargets && reqTargets.options.length === 0) {
        return { ok: false, error: `Kein gültiges Ziel auf dem Spielfeld für "${itemDef.name}".` };
      }

      handArr.splice(idx, 1);
      if (seat === state.activeSeat) player.playedCardNamesThisTurn.push(itemDef.name);
      if (itemDef.name.startsWith("Schlüssel:")) player.keysPlayedThisRound += 1;
      player.interactedAnyThisTurn = true;

      player.items[zone] = {
        instanceId: inst.instanceId,
        cardId: inst.cardId,
        owner: inst.owner,
        itemType: itemDef.itemType,
        counters: 0,
        interactedThisTurn: true,
      };

      recordCardPlayed(state, seat, itemDef.name);
      if (state.winner !== null) return { ok: true };

      if (reqTargets) {
        setChoice(state, {
          seat,
          title: `🎯 ${itemDef.name} – Ziel wählen`,
          subtitle: reqTargets.subtitle,
          cardId: itemDef.id,
          kind: "ITEM_TARGET",
          options: reqTargets.options,
          context: { itemZone: zone, instanceId: inst.instanceId, cardId: inst.cardId },
        });
        return { ok: true };
      }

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
      state.lastEventLabel = `Item: ${itemDef.name}`;
      state.consecutivePasses = 0;
      return { ok: true };
    }

    case "ACTIVATE_ABILITY": {
      if (state.phase === "DRAW" && !(state.drawStepCompleted ?? true)) {
        return { ok: false, error: "Ziehe zuerst deine Karte(n) in der Draw-Phase!" };
      }
      if (state.prioritySeat !== seat) return { ok: false, error: "Du hast aktuell keine Priority." };
      if (hasActivePerma(state, "ANY", "Shutdown")) {
        return { ok: false, error: "Shutdown aktiv: Fähigkeiten können nicht aktiviert werden!" };
      }
      const char = player.characters[action.charZone];
      if (!char) return { ok: false, error: "Kein Charakter in dieser Zone." };
      const card = getCharacterCard(char.cardId)!;
      if (!isCharacterAbilityManuallyActivatable(card)) {
        return { ok: false, error: `"${card.ability.name}" ist eine passive/automatische Fähigkeit und kann nicht manuell aktiviert werden.` };
      }
      // Rock Lee Omote Renge: opponent cannot activate ability in reaction!
      if (
        state.chain.some(
          (l) =>
            l.sourceKind === "move" &&
            l.seat !== seat &&
            l.cardName === "Rock Lee" &&
            l.label.includes("Omote Renge") &&
            !l.negated &&
            !l.destroyed
        )
      ) {
        return { ok: false, error: "Omote Renge aktiv: Du kannst deine Fähigkeit nicht als Reaktion auf diesen Angriff nutzen!" };
      }
      const currentRound = Math.ceil(Math.max(1, state.turnNumber) / 2);
      const sasukeCanUse =
        card.name === "Sasuke" &&
        (!char.sasukeAmaterasuUsed || char.sasukeMoveBurnUsedRound !== currentRound);
      const takemichiCanUse = card.name === "Takemichi" && char.takemichiUsedRound !== currentRound;
      const frankyCanUse = card.name === "Franky" && char.counters > 0;
      const bakugoCanUse = card.name === "Bakugo" && char.counters >= 2;
      const chrolloExtraSlot =
        card.name === "Chrollo" &&
        char.equips.some((e) => getCard(e.cardId).name === "Lesezeichen") &&
        char.extraMoves.length < 2;
      if (char.abilityUsed && !chrolloExtraSlot && !sasukeCanUse && !takemichiCanUse && !frankyCanUse && !bakugoCanUse) {
        return { ok: false, error: "Aktive Fähigkeit wurde bereits einmal verbraucht." };
      }
      if (isAbilityPassiveDisabled(state, char)) {
        return { ok: false, error: "Fähigkeit ist aktuell deaktiviert (z. B. Eraserhead)." };
      }
      if (
        char.statuses.includes("Vereisung") ||
        char.statuses.includes("Schlaf") ||
        char.statuses.includes("Gesperrt")
      ) {
        return { ok: false, error: "Charakter ist vereist, schläft oder gesperrt." };
      }

      // Benötigt / Ungenutzt / Timing checks for abilities
      if (card.name === "Hisoka" && char.equips.length > 0) {
        return { ok: false, error: "Bungee Gum erfordert, dass Hisoka aktuell kein Equip-Item trägt." };
      }
      if (card.name === "Yuno" && !char.equips.some((e) => getCard(e.cardId).name === "Bell")) {
        return { ok: false, error: "Spirit Dive benötigt ausgerüstete 'Bell'." };
      }
      if (card.name === "Rock Lee") {
        if (state.phase !== "BATTLE" || seat !== state.activeSeat) {
          return { ok: false, error: "Tor des Todes kann nur in deiner eigenen Battle-Phase (statt einem Angriff) genutzt werden." };
        }
        if (char.movedThisTurn || char.movesUsedThisTurn > 0) {
          return { ok: false, error: "Tor des Todes ersetzt Rock Lees Angriff – er hat diesen Zug bereits einen Move genutzt." };
        }
        if (!opponent.characters.some((c) => c !== null && !c.statuses.includes("Unberührt"))) {
          return { ok: false, error: "Tor des Todes benötigt einen gegnerischen Charakter als Ziel." };
        }
      }
      if (card.name === "Bakugo") {
        if (state.phase !== "BATTLE" || seat !== state.activeSeat) {
          return { ok: false, error: "Bakugos Explosion kann nur in deiner eigenen Battle-Phase (statt eines Moves) genutzt werden." };
        }
        if (char.movedThisTurn || char.movesUsedThisTurn > 0) {
          return { ok: false, error: "Bakugo hat in dieser Battle-Phase bereits einen Move genutzt." };
        }
        if (char.counters < 2) {
          return { ok: false, error: `Bakugo benötigt 2 Zähler (aktuell: ${char.counters}/2).` };
        }
      }
      if (card.name === "Tonpa") {
        const hasFreshChar = state.players.some((p) =>
          p.characters.some((c) => c !== null && c.summonedTurn === state.turnNumber && !c.statuses.includes("Unberührt"))
        );
        if (!hasFreshChar) {
          return { ok: false, error: "Neulingsvernichter: Es wurde in diesem Zug kein Charakter ausgespielt." };
        }
      }
      if (card.name === "Takemichi" && char.takemichiUsedRound === currentRound) {
        return { ok: false, error: "Hinweise aus der Zukunft wurde diese Runde bereits genutzt." };
      }
      if (card.name === "Franky") {
        if (char.interactedThisTurn) {
          return { ok: false, error: "Coup de Vent erfordert 'Ungenutzt' (mit Franky diesen Zug noch nicht interagiert)." };
        }
        if (char.counters <= 0) {
          return { ok: false, error: "Franky hat keine Zähler mehr für Coup de Vent." };
        }
        if (!opponent.characters.some((c) => c !== null && !c.statuses.includes("Unberührt"))) {
          return { ok: false, error: "Coup de Vent benötigt einen gegnerischen Charakter zum Bouncen." };
        }
      }
      if (card.name === "Lucy") {
        const playedKey = player.playedCardNamesThisTurn.some((n) => n.startsWith("Schlüssel:"));
        if (playedKey) {
          return { ok: false, error: "Stellargeistkönig erfordert ungenutzte Schlüssel in diesem Zug." };
        }
        const keyCards = [
          ...player.handM.filter((c) => getCard(c.cardId).name.startsWith("Schlüssel:")).map((c) => ({ c, from: "M" as DeckType })),
          ...player.handA.filter((c) => getCard(c.cardId).name.startsWith("Schlüssel:")).map((c) => ({ c, from: "A" as DeckType })),
        ];
        if (keyCards.length === 0) {
          return { ok: false, error: "Stellargeistkönig benötigt mindestens 1 'Schlüssel'-Karte auf der Hand als Kosten." };
        }
        setChoice(state, {
          seat,
          title: "Lucy: Stellargeistkönig (Kosten)",
          subtitle: "Wähle 1 Schlüssel-Karte von deiner Hand zum Abwerfen & Vernichten:",
          cardId: card.id,
          kind: "LUCY_KEY_COST",
          options: keyCards.map(({ c, from }) => ({
            id: `${from}:${c.instanceId}`,
            label: `${getCard(c.cardId).name} vernichten`,
            cardId: c.cardId,
          })),
          context: { charZone: action.charZone },
        });
        return { ok: true };
      }

      // Gray Iced Shell: if no target pre-selected (UI button), pick target FIRST, then pay ';' cost!
      if (card.name === "Gray") {
        if (action.targetSeat === undefined || typeof action.targetZone !== "number") {
          const oppTargets: ChoiceOption[] = [];
          opponent.characters.forEach((ec, ez) => {
            if (ec && !ec.statuses.includes("Unberührt")) {
              oppTargets.push({
                id: `${oppSeat}:${ez}`,
                label: `Zone ${ez + 1}: ${getCard(ec.cardId).name}`,
                description: `${ec.currentHp}/${ec.maxHp} HP → Unheilbare Vereisung`,
                cardId: ec.cardId,
              });
            }
          });
          if (oppTargets.length === 0) {
            return { ok: false, error: "Iced Shell benötigt einen gegnerischen Charakter als Ziel." };
          }
          setChoice(state, {
            seat,
            title: "❄️ Gray: Iced Shell (Ziel wählen)",
            subtitle: "Gray wird als Kosten sofort zerstört – wähle den gegnerischen Charakter für unheilbare Vereisung:",
            cardId: card.id,
            kind: "GRAY_ICED_SHELL_TARGET",
            options: oppTargets,
            context: { charZone: action.charZone },
          });
          return { ok: true };
        }
        char.abilityUsed = true;
        char.interactedThisTurn = true;
        player.interactedAnyThisTurn = true;
        destroyCharacter(state, seat, action.charZone, "Iced Shell (; Kosten)", rng, true);
      } else {
        if (card.name === "Franky") {
          char.counters = Math.max(0, char.counters - 1);
        } else if (card.name === "Bakugo") {
          char.counters = Math.max(0, char.counters - 2);
          char.movedThisTurn = true;
          char.movesUsedThisTurn += 1;
        } else if (card.name === "Rock Lee") {
          char.abilityUsed = true;
          char.movedThisTurn = true;
          char.movesUsedThisTurn += 1;
        } else if (card.name === "Takemichi") {
          char.takemichiUsedRound = currentRound;
        } else if (card.name !== "Sasuke") {
          char.abilityUsed = true;
        }
        char.interactedThisTurn = true;
        player.interactedAnyThisTurn = true;
      }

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
      state.lastEventLabel = `Fähigkeit: ${card.name} – ${card.ability.name}`;
      state.consecutivePasses = 0;
      return { ok: true };
    }

    case "USE_MOVE": {
      if (state.phase !== "BATTLE" || seat !== state.activeSeat || state.prioritySeat !== seat) {
        return { ok: false, error: "Moves können nur in deiner Battle-Phase (wenn du Priority hast) genutzt werden." };
      }
      if (state.chain.length > 0) return { ok: false, error: "Löse zuerst die laufende Kette auf." };
      if (player.cannotUseMovesThisTurn) {
        return { ok: false, error: "Deine Charaktere können in diesem Zug keine Moves nutzen (Gesetz des Stärkeren)." };
      }

      const char = player.characters[action.charZone];
      if (!char) return { ok: false, error: "Kein Charakter in dieser Zone." };

      // Der Stratege check
      if (player.strategistCharZone !== null && player.strategistCharZone !== action.charZone) {
        return { ok: false, error: "Der Stratege aktiv: Nur der gewählte Charakter darf diesen Zug Moves nutzen." };
      }

      const card = getCharacterCard(char.cardId)!;
      const maxMoves =
        player.strategistCharZone === action.charZone
          ? 2
          : card.name === "Poney" && !isAbilityPassiveDisabled(state, char)
            ? 2
            : 1;

      if (char.movesUsedThisTurn >= maxMoves || char.movedThisTurn) {
        return { ok: false, error: "Dieser Charakter hat in dieser Battle-Phase seine Moves bereits genutzt." };
      }
      if (
        char.statuses.includes("Vereisung") ||
        char.statuses.includes("Schlaf") ||
        char.statuses.includes("Gesperrt")
      ) {
        return { ok: false, error: "Charakter kann keinen Move nutzen (Vereisung / Schlaf / Gesperrt)." };
      }

      const allMoves = getCharacterMoves(char);
      const move = allMoves[action.moveIndex];
      if (!move) return { ok: false, error: "Ungültiger Move." };
      if (char.lockedMoveIndices.includes(action.moveIndex)) {
        return { ok: false, error: `Move "${move.name}" ist durch Chrollos Skill Hunter gesperrt!` };
      }

      // Benötigt checks
      if (card.name === "Akame" && move.name === "Murasame" && !char.equips.some((e) => getCard(e.cardId).name === "Murasame")) {
        return { ok: false, error: "Move 'Murasame' benötigt ausgerüstetes Equip 'Murasame'." };
      }
      if (card.name === "Yuno" && move.name === "Spirit Storm" && !char.equips.some((e) => getCard(e.cardId).name === "Bell")) {
        return { ok: false, error: "Move 'Spirit Storm' benötigt ausgerüstetes Equip 'Bell'." };
      }

      // Ungenutzt check for Lucy Urano Metoria
      if (card.name === "Lucy" && move.name === "Urano Metoria") {
        const playedKeyThisTurn = player.playedCardNamesThisTurn.some((n) => n.startsWith("Schlüssel:"));
        if (playedKeyThisTurn || char.abilityUsed) {
          return { ok: false, error: "Urano Metoria erfordert ungenutzte Schlüssel & ungenutzten Stellargeistkönig." };
        }
      }

      if (move.isAttack) {
        if (state.turnNumber === 1) {
          return { ok: false, error: "Im ersten Zug des Spiels sind Angriffe nicht erlaubt!" };
        }
        if (player.cannotAttackThisTurn) {
          return { ok: false, error: "Du kannst in diesem Zug keine Angriffe durchführen." };
        }
        if (char.timedEffects.some((e) => e.kind === "NO_ATTACK")) {
          return { ok: false, error: `${card.name} kann diese Runde nicht angreifen.` };
        }
        // Einseitiger Kampf (#16): blocked attribute cannot attack!
        const { blocked } = getActiveEinseitigerKampfRules(state);
        if (blocked.length > 0 && getEffectiveAttributes(char).some((a) => blocked.includes(a))) {
          return {
            ok: false,
            error: `Einseitiger Kampf: Charaktere mit Attribut ${blocked.join("/")} können nicht angreifen!`,
          };
        }
        // Magic attack lock (Asta Black Slash / Neji 32-Orakel)
        const dmgAttr: Attribute = move.raw.toLowerCase().includes("blitzschaden")
          ? "Blitz"
          : move.raw.toLowerCase().includes("feuerschaden")
            ? "Feuer"
            : move.raw.toLowerCase().includes("eisschaden")
              ? "Eis"
              : getEffectiveAttributes(char)[0] ?? card.attribute;
        if (
          char.magicAttacksBlockedUntilTurn !== null &&
          state.turnNumber <= char.magicAttacksBlockedUntilTurn &&
          MAGIC_ATTRIBUTES.includes(dmgAttr)
        ) {
          return { ok: false, error: `Magieangriffe von ${card.name} sind aktuell gesperrt!` };
        }
      }

      const kuromeTargetUnstoppable =
        card.name === "Kurome" &&
        !isAbilityPassiveDisabled(state, char) &&
        action.targetZone !== "DIRECT" &&
        (state.players[action.targetSeat].characters[action.targetZone]?.currentHp ?? 999) <= 30;

      const unstoppable =
        move.unstoppable ||
        hasPassiveUnstoppable(state, char) ||
        kuromeTargetUnstoppable ||
        (card.name === "Luffy" && !isAbilityPassiveDisabled(state, char));

      if (action.targetZone === "DIRECT") {
        if (!move.isAttack) return { ok: false, error: "Nur Angriffe können den Gegner direkt angreifen." };
        if (move.hitsOpposite) {
          return {
            ok: false,
            error: `"${move.name}" greift immer den gegenüberliegenden Charakter (Zone ${action.charZone + 1}) an – ein direkter Angriff ist nicht möglich!`,
          };
        }
        if (
          char.cannotDirectAttack ||
          player.characters.some((c) => c !== null && c.cannotDirectAttack && c.summonedTurn === state.turnNumber)
        ) {
          return { ok: false, error: "Direkte Angriffe sind aktuell gesperrt (Shintenshin / Menschenmarionette)." };
        }
        if (!canCharacterAttackDirect(opponent, state)) {
          return { ok: false, error: "Direkter Angriff nicht möglich – Gegner besitzt blockende Charaktere." };
        }
      } else {
        const targetPlayer = state.players[action.targetSeat];
        const targetChar = targetPlayer.characters[action.targetZone];
        if (!targetChar) return { ok: false, error: "Zielzone ist leer." };

        if (move.isAttack && action.targetSeat === seat) {
          return { ok: false, error: "Angriffe dürfen nur auf gegnerische Charaktere zielen." };
        }
        // Sekke Magnum Cannon Ball: ONLY Sekke himself can be targeted (#11!)
        if (
          card.name === "Sekke" &&
          move.name === "Sekke Magnum Cannon Ball" &&
          (action.targetSeat !== seat || action.targetZone !== action.charZone)
        ) {
          return { ok: false, error: "Sekkes Schild gilt nur für Sekke selbst (wähle Sekke als Ziel)!" };
        }
        if (move.hitsOpposite && !unstoppable && action.targetSeat !== seat && action.targetZone !== action.charZone) {
          return {
            ok: false,
            error: `"${move.name}" kann nur den gegenüberliegenden Charakter (Zone ${action.charZone + 1}) angreifen!`,
          };
        }
        if (action.targetSeat !== seat) {
          if (targetChar.statuses.includes("Unberührt")) {
            return { ok: false, error: "Ziel ist Unberührt – du darfst nicht damit interagieren." };
          }
          if (move.isAttack && isCharacterUntargetable(state, action.targetSeat, targetChar) && !unstoppable) {
            return { ok: false, error: "Ziel ist Unangreifbar (benötigt Unaufhaltbar)." };
          }
          const redirectZones = areEquipsIgnoredInBattle(state)
            ? []
            : opponent.characters
                .map((c, idx) => (c && c.equips.some((e) => getCard(e.cardId).name === "Redirect") ? idx : -1))
                .filter((idx) => idx !== -1);
          if (move.isAttack && !unstoppable && redirectZones.length > 0 && !redirectZones.includes(action.targetZone)) {
            return { ok: false, error: "Redirect aktiv: Du musst einen mit Redirect ausgerüsteten Charakter angreifen." };
          }
        }
      }

      // Interactive Move Choices BEFORE pushing onto Chain (Luffy Gear Switch, Gon Jajanken!)
      if (card.name === "Luffy" && !isAbilityPassiveDisabled(state, char)) {
        setChoice(state, {
          seat,
          title: `Luffy: Gear Switch (${move.name})`,
          subtitle: "Entscheide dich beim Ansagen zwischen Gear 2 und Gear 3:",
          cardId: card.id,
          kind: "LUFFY_GEAR",
          options: [
            { id: "GEAR2", label: "💨 Gear 2 (Unaufhaltbar)", description: "Angriff ist unaufhaltbar" },
            { id: "GEAR3", label: "💥 Gear 3 (+10 Schaden)", description: "Erhöht den Schaden dieses Moves um +10" },
          ],
          context: {
            charZone: action.charZone,
            moveIndex: action.moveIndex,
            targetSeat: action.targetSeat,
            targetZone: action.targetZone,
            maxMoves,
          },
        });
        return { ok: true };
      }

      if (card.name === "Gon" && move.name === "Jajanken") {
        const isCharged = char.gonChargedTurn !== null && state.turnNumber > char.gonChargedTurn;
        const canNenOverload = !char.abilityUsed && char.summonedTurn < state.turnNumber && !isAbilityPassiveDisabled(state, char);
        const options: ChoiceOption[] = [];
        if (isCharged) {
          options.push({ id: "STEIN_FIRE", label: "🪨 Stein (70 DMG – aufgeladen!)", description: "Verursacht 70 Schaden" });
        } else {
          options.push({ id: "STEIN_CHARGE", label: "🪨 Stein aufladen (1 Runde)", description: "Nächsten Zug bereit für 70 DMG" });
          if (canNenOverload) {
            options.push({ id: "STEIN_OVERLOAD", label: "⚡ Nen Overload → Stein sofort (70 DMG)", description: "Verbraucht aktive Fähigkeit (1x)" });
          }
        }
        options.push({ id: "PAPIER", label: "📄 Papier (Item zerstören)", description: "Zerstöre ein gegnerisches Item" });
        options.push({ id: "SCHERE", label: "✂️ Schere (20 DMG, Unaufhaltbar)", description: "Unaufhaltbarer Angriff für 20 Schaden" });

        setChoice(state, {
          seat,
          title: "Gon: Jajanken",
          subtitle: "Wähle Stein, Papier oder Schere:",
          cardId: card.id,
          kind: "GON_JAJANKEN",
          options,
          context: {
            charZone: action.charZone,
            moveIndex: action.moveIndex,
            targetSeat: action.targetSeat,
            targetZone: action.targetZone,
            maxMoves,
          },
        });
        return { ok: true };
      }

      char.movesUsedThisTurn += 1;
      if (char.movesUsedThisTurn >= maxMoves) {
        char.movedThisTurn = true;
      }
      char.interactedThisTurn = true;
      player.interactedAnyThisTurn = true;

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
      state.lastEventLabel = `Move: ${card.name} – ${move.name} → ${targetLabel}`;
      state.consecutivePasses = 0;
      return { ok: true };
    }

    case "RESOLVE_CHOICE": {
      const choice = state.pendingChoice;
      if (!choice) return { ok: false, error: "Keine offene Auswahl vorhanden." };
      if (choice.id !== action.choiceId) return { ok: false, error: "Veraltete Auswahl-ID." };
      if (choice.seat !== seat) return { ok: false, error: "Der andere Spieler muss diese Auswahl treffen." };

      state.pendingChoice = null;
      const ctx = choice.context ?? {};

      switch (choice.kind) {
        case "ZEITSPRUNG": {
          if (action.optionId === "DRAW") {
            drawFromDeck(state, seat, "M");
            addLog(state, seat, `Zeitsprung: 1 Karte vom M-Deck gezogen.`, "action");
          } else {
            const allChars: ChoiceOption[] = [];
            for (const s of [0, 1] as PlayerSeat[]) {
              state.players[s].characters.forEach((c, z) => {
                if (c) {
                  allChars.push({
                    id: `${s}:${z}`,
                    label: `${state.players[s].name} Z${z + 1}: ${getCard(c.cardId).name}`,
                    description: `${c.currentHp}/${c.maxHp} HP → +50 HP`,
                    cardId: c.cardId,
                  });
                }
              });
            }
            if (allChars.length > 0) {
              setChoice(state, {
                seat,
                title: "Zeitsprung – Heilziel wählen",
                subtitle: "Wähle den Charakter, der um 50 HP geheilt wird:",
                cardId: choice.cardId,
                kind: "ZEITSPRUNG_HEAL_TARGET",
                options: allChars,
              });
              return { ok: true };
            }
          }
          finishChainOrAdvance(state, rng);
          return { ok: true };
        }

        case "ZEITSPRUNG_HEAL_TARGET": {
          const [sStr, zStr] = action.optionId.split(":");
          const ts = Number(sStr) as PlayerSeat;
          const tz = Number(zStr);
          const ch = state.players[ts]?.characters[tz];
          if (ch) {
            ch.currentHp = Math.min(ch.maxHp, ch.currentHp + 50);
            addLog(state, seat, `Zeitsprung heilt ${getCard(ch.cardId).name} um 50 HP (${ch.currentHp}/${ch.maxHp}).`, "action");
          }
          finishChainOrAdvance(state, rng);
          return { ok: true };
        }

        case "LUFFY_GEAR": {
          const charZone = Number(ctx.charZone);
          const moveIndex = Number(ctx.moveIndex);
          const targetSeat = Number(ctx.targetSeat) as PlayerSeat;
          const targetZone = ctx.targetZone as number | "DIRECT";
          const maxMoves = Number(ctx.maxMoves ?? 1);
          const char = player.characters[charZone];
          const card = char ? getCharacterCard(char.cardId) : null;
          const move = char ? getCharacterMoves(char)[moveIndex] : null;
          if (!char || !card || !move) return { ok: false, error: "Luffy nicht mehr auf dem Feld." };

          const gearMode = action.optionId === "GEAR2" ? "GEAR2" : "GEAR3";
          char.movesUsedThisTurn += 1;
          if (char.movesUsedThisTurn >= maxMoves) char.movedThisTurn = true;
          char.interactedThisTurn = true;
          player.interactedAnyThisTurn = true;

          const targetLabel =
            targetZone === "DIRECT"
              ? `${opponent.name} (Direkter Angriff)`
              : getCard(state.players[targetSeat].characters[targetZone]!.cardId).name;

          state.chain.push({
            id: nextId(state, "chain"),
            seat,
            sourceKind: "move",
            instanceId: char.instanceId,
            cardId: char.cardId,
            cardName: card.name,
            label: `Luffy [${gearMode === "GEAR2" ? "Gear 2" : "Gear 3"}]: ${move.name} → ${targetLabel}`,
            description: move.raw,
            charZone,
            moveIndex,
            targetSeat,
            targetZone,
            gearMode,
            negated: false,
            destroyed: false,
          });
          addLog(
            state,
            seat,
            `⚔️ Luffy wählt ${gearMode === "GEAR2" ? "Gear 2 (Unaufhaltbar)" : "Gear 3 (+10 DMG)"} für "${move.name}" → ${targetLabel}!`,
            "combat"
          );
          state.prioritySeat = oppSeat;
          state.consecutivePasses = 0;
          return { ok: true };
        }

        case "GON_JAJANKEN": {
          const charZone = Number(ctx.charZone);
          const moveIndex = Number(ctx.moveIndex);
          const targetSeat = Number(ctx.targetSeat) as PlayerSeat;
          const targetZone = ctx.targetZone as number | "DIRECT";
          const maxMoves = Number(ctx.maxMoves ?? 1);
          const char = player.characters[charZone];
          const card = char ? getCharacterCard(char.cardId) : null;
          if (!char || !card) return { ok: false, error: "Gon nicht mehr auf dem Feld." };

          char.movesUsedThisTurn += 1;
          if (char.movesUsedThisTurn >= maxMoves) char.movedThisTurn = true;
          char.interactedThisTurn = true;
          player.interactedAnyThisTurn = true;

          if (action.optionId === "STEIN_CHARGE") {
            char.gonChargedTurn = state.turnNumber;
            addLog(state, seat, `🪨 Gon lädt Jajanken (Stein) auf! Nächsten Zug bereit für 70 Schaden.`, "action");
            state.prioritySeat = oppSeat;
            state.consecutivePasses = 0;
            return { ok: true };
          }

          if (action.optionId === "STEIN_OVERLOAD") {
            char.abilityUsed = true;
            addLog(state, seat, `⚡ Gon aktiviert Nen Overload – Stein ohne Aufladen!`, "action");
          }
          if (action.optionId === "STEIN_FIRE") {
            char.gonChargedTurn = null;
          }

          const jajankenMode: "STEIN" | "PAPIER" | "SCHERE" =
            action.optionId === "PAPIER" ? "PAPIER" : action.optionId === "SCHERE" ? "SCHERE" : "STEIN";

          const targetLabel =
            jajankenMode === "PAPIER"
              ? "Gegnerisches Item"
              : targetZone === "DIRECT"
                ? `${opponent.name} (Direkter Angriff)`
                : getCard(state.players[targetSeat].characters[targetZone]!.cardId).name;

          state.chain.push({
            id: nextId(state, "chain"),
            seat,
            sourceKind: "move",
            instanceId: char.instanceId,
            cardId: char.cardId,
            cardName: card.name,
            label: `Gon: Jajanken (${jajankenMode}) → ${targetLabel}`,
            description: jajankenMode,
            charZone,
            moveIndex,
            targetSeat,
            targetZone,
            jajankenMode,
            negated: false,
            destroyed: false,
          });
          addLog(state, seat, `⚔️ Gon setzt Jajanken (${jajankenMode}) ein!`, "combat");
          state.prioritySeat = oppSeat;
          state.consecutivePasses = 0;
          return { ok: true };
        }

        case "GON_PAPIER_TARGET": {
          const tSeat = Number(ctx.targetSeat) as PlayerSeat;
          const iz = Number(action.optionId);
          destroyItemZone(state, tSeat, iz, "Jajanken: Papier");
          finishChainOrAdvance(state, rng);
          return { ok: true };
        }

        case "UMWANDLUNG_ATTR": {
          const ts = Number(ctx.targetSeat) as PlayerSeat;
          const tz = Number(ctx.targetZone);
          const attr = action.optionId as Attribute;
          const ch = state.players[ts]?.characters[tz];
          if (ch && ALL_ATTRIBUTES.includes(attr)) {
            ch.timedEffects = ch.timedEffects.filter((e) => e.kind !== "TEMP_ATTRIBUTE");
            ch.timedEffects.push({ kind: "TEMP_ATTRIBUTE", expiresAfterTurn: state.turnNumber, attribute: attr });
            addLog(state, seat, `Umwandlung: ${getCard(ch.cardId).name} hat für 1 Zug das Attribut ${attr}!`, "action");
          }
          finishChainOrAdvance(state, rng);
          return { ok: true };
        }

        case "DIMENSIONSRISS_ANIME": {
          const ts = Number(ctx.targetSeat) as PlayerSeat;
          const tz = Number(ctx.targetZone);
          const ch = state.players[ts]?.characters[tz];
          if (ch) {
            ch.overrideAnime = action.optionId;
            addLog(state, seat, `Dimensionsriss: ${getCard(ch.cardId).name} gehört jetzt zum Anime "${action.optionId}"!`, "action");
          }
          return { ok: true };
        }

        case "KURAPIKA_ATTR": {
          const charZone = Number(ctx.charZone);
          const attr = action.optionId as Attribute;
          const ch = player.characters[charZone];
          if (ch && ALL_ATTRIBUTES.includes(attr)) {
            ch.kurapikaAttribute = attr;
            const mMill = player.mainDeck.shift();
            const aMill = player.equipDeck.shift();
            if (mMill) player.graveyard.push(mMill);
            if (aMill) player.graveyard.push(aMill);
            for (const ec of opponent.characters) {
              if (ec && getEffectiveAttributes(ec).includes(attr)) {
                applyStatusToCharacter(state, ec, "Gesperrt", { expiresAfterTurn: state.turnNumber + 1 });
              }
            }
            addLog(
              state,
              seat,
              `Schwur und Vertrag auf "${attr}" festgelegt! Je 1 Karte gemillt & alle gegnerischen ${attr}-Charaktere 1 Runde gesperrt.`,
              "combat"
            );
          }
          finishChainOrAdvance(state, rng);
          return { ok: true };
        }

        case "HAENDLER_MODE": {
          if (action.optionId === "M_TO_A") {
            for (let i = 0; i < 2; i++) {
              const m = player.mainDeck.shift();
              if (m) player.graveyard.push(m);
            }
            drawFromDeck(state, seat, "A");
            addLog(state, seat, `Händler der Unterwelt: 2 M-Karten gemillt → 1 A-Karte gezogen.`, "action");
          } else {
            for (let i = 0; i < 2; i++) {
              const a = player.equipDeck.shift();
              if (a) player.graveyard.push(a);
            }
            drawFromDeck(state, seat, "M");
            addLog(state, seat, `Händler der Unterwelt: 2 A-Karten gemillt → 1 M-Karte gezogen.`, "action");
          }
          finishChainOrAdvance(state, rng);
          return { ok: true };
        }

        case "GAMBLER_GUESS_1": {
          const flip = rng() < 0.5 ? "Kopf" : "Zahl";
          if (action.optionId === flip) {
            addLog(state, seat, `🪙 Gambler (1. Wurf): ${flip} – RICHTIG geraten!`, "action");
            setChoice(state, {
              seat,
              title: "Gambler – Richtig geraten!",
              subtitle: "1 Karte sicher ziehen ODER Risiko für 3 Karten (bei Fehlschlag zieht Gegner 2):",
              cardId: choice.cardId,
              kind: "GAMBLER_CONTINUE",
              options: [
                { id: "DRAW_M", label: "🃏 1 M-Deck-Karte ziehen (sicher)" },
                { id: "DRAW_A", label: "⚡ 1 A-Deck-Karte ziehen (sicher)" },
                { id: "DOUBLE", label: "🎲 2. Münze werfen (3 Karten vs Gegner 2!)" },
              ],
            });
            return { ok: true };
          }
          addLog(state, seat, `🪙 Gambler (1. Wurf): ${flip} – leider falsch geraten.`, "action");
          finishChainOrAdvance(state, rng);
          return { ok: true };
        }

        case "GAMBLER_CONTINUE": {
          if (action.optionId === "DRAW_M") {
            drawFromDeck(state, seat, "M");
            finishChainOrAdvance(state, rng);
          } else if (action.optionId === "DRAW_A") {
            drawFromDeck(state, seat, "A");
            finishChainOrAdvance(state, rng);
          } else {
            setChoice(state, {
              seat,
              title: "Gambler – 2. Münzwurf (Alles oder Nichts!)",
              subtitle: "Richtig = 3 Karten ziehen; Falsch = Gegner zieht 2!",
              cardId: choice.cardId,
              kind: "GAMBLER_GUESS_2",
              options: [
                { id: "Kopf", label: "🪙 Kopf" },
                { id: "Zahl", label: "🪙 Zahl" },
              ],
            });
          }
          return { ok: true };
        }

        case "GAMBLER_GUESS_2": {
          const flip = rng() < 0.5 ? "Kopf" : "Zahl";
          if (action.optionId === flip) {
            for (let i = 0; i < 3; i++) drawFromDeck(state, seat, "M");
            addLog(state, seat, `🪙 Gambler (2. Wurf): ${flip} – JACKPOT! 3 Karten gezogen!`, "action");
          } else {
            for (let i = 0; i < 2; i++) drawFromDeck(state, oppSeat, "M");
            addLog(state, seat, `🪙 Gambler (2. Wurf): ${flip} – Daneben! ${opponent.name} zieht 2 Karten!`, "action");
          }
          finishChainOrAdvance(state, rng);
          return { ok: true };
        }

        case "KAKEGURUI_GUESS": {
          const flip = rng() < 0.5 ? "Kopf" : "Zahl";
          if (action.optionId === flip) {
            addLog(state, seat, `🪙 Kakegurui: ${flip} – Richtig! Wähle einen Charakter deiner Attribute vom Deck.`, "action");
            const chosen = player.chosenAttributes;
            const opened = openDeckSearchChoice(
              state,
              seat,
              choice.cardId,
              "M",
              "Kakegurui – Gewinn!",
              `Beschwöre einen Charakter deiner Attribute (${chosen.join(" / ")}) vom Deck:`,
              (inst) => {
                const d = getCharacterCard(inst.cardId);
                return d !== null && [d.attribute, ...d.secondaryAttributes].some((a) => chosen.includes(a));
              },
              "field"
            );
            if (!opened) finishChainOrAdvance(state, rng);
          } else {
            addLog(state, seat, `🪙 Kakegurui: ${flip} – Verloren! ${opponent.name} bestimmt das Attribut zur Zerstörung.`, "combat");
            setChoice(state, {
              seat: oppSeat,
              title: "Kakegurui – Gegner wählt Attribut",
              subtitle: `Wähle eines von ${player.name}s Attributen – alle seine Charaktere dieses Attributs werden zerstört:`,
              cardId: choice.cardId,
              kind: "KAKEGURUI_OPP_ATTR",
              options: player.chosenAttributes.map((a) => ({ id: a, label: a })),
              context: { victimSeat: seat },
            });
          }
          return { ok: true };
        }

        case "KAKEGURUI_OPP_ATTR": {
          const victimSeat = Number(ctx.victimSeat) as PlayerSeat;
          const attr = action.optionId as Attribute;
          for (let z = 0; z < 4; z++) {
            const c = state.players[victimSeat].characters[z];
            if (c && getEffectiveAttributes(c).includes(attr)) {
              destroyCharacter(state, victimSeat, z, `Kakegurui (${attr})`, rng);
            }
          }
          finishChainOrAdvance(state, rng);
          return { ok: true };
        }

        case "WISH_NAME_CARD": {
          const guessed = (action.textInput || action.optionId || "").trim().toLowerCase();
          const top = player.mainDeck.shift();
          if (!top) {
            addLog(state, seat, `Wish: M-Deck ist leer.`, "info");
            finishChainOrAdvance(state, rng);
            return { ok: true };
          }
          const drawnName = getCard(top.cardId).name;
          if (guessed && drawnName.toLowerCase() === guessed) {
            player.mainDeck.push(top);
            player.mainDeck = shuffle(player.mainDeck, rng);
            addLog(state, seat, `✨ Wish: Volltreffer ("${drawnName}")! Du darfst eine beliebige M-Deck-Karte suchen!`, "action");
            const opened = openDeckSearchChoice(
              state,
              seat,
              choice.cardId,
              "M",
              "Wish – Beliebige Karte wählen",
              "Wähle eine beliebige Karte aus deinem M-Deck auf die Hand:",
              () => true,
              "hand"
            );
            if (!opened) finishChainOrAdvance(state, rng);
          } else {
            player.graveyard.push(top);
            addLog(state, seat, `Wish: Geraten "${action.textInput}", gezogen "${drawnName}" → auf den Friedhof.`, "action");
            finishChainOrAdvance(state, rng);
          }
          return { ok: true };
        }

        case "OBSERVATIONSHAKI_ORDER": {
          const tSeat = Number(ctx.targetSeat) as PlayerSeat;
          const targetDeck = state.players[tSeat].mainDeck;
          if (targetDeck.length > 0 && action.optionId === "BOTTOM") {
            const [top] = targetDeck.splice(0, 1);
            targetDeck.push(top);
            addLog(state, seat, `Observationshaki: Oberste Karte von ${state.players[tSeat].name}s Deck nach unten gelegt.`, "action");
          } else {
            addLog(state, seat, `Observationshaki: Oberste Karte von ${state.players[tSeat].name}s Deck oben gelassen.`, "action");
          }

          if (ctx.checkOppNext && state.players[oppSeat].mainDeck.length > 0) {
            const topOpp = state.players[oppSeat].mainDeck[0];
            const topDef = getCard(topOpp.cardId);
            setChoice(state, {
              seat,
              title: `Observationshaki (Gegner: ${opponent.name})`,
              subtitle: `One-Piece-Bonus! Oberste Karte des Gegners ist "${topDef.name}":`,
              cardId: choice.cardId,
              kind: "OBSERVATIONSHAKI_ORDER",
              options: [
                { id: "TOP", label: "⬆️ Oben lassen", cardId: topDef.id },
                { id: "BOTTOM", label: "⬇️ Unter das Deck legen", cardId: topDef.id },
              ],
              context: { targetSeat: oppSeat, checkOppNext: false },
            });
            return { ok: true };
          }
          finishChainOrAdvance(state, rng);
          return { ok: true };
        }

        case "SACRIFICE_OWN_CHAR": {
          const z = Number(action.optionId);
          destroyCharacter(state, seat, z, "Kunst der Explosion", rng);
          const dmg = Number(ctx.explosionDmg ?? 30);
          for (const s of [0, 1] as PlayerSeat[]) {
            for (let cz = 0; cz < 4; cz++) {
              if (state.players[s].characters[cz]) {
                applyDamageToCharacter(state, s, cz, dmg, "Feuer", false, rng, true);
              }
            }
            for (let iz = 0; iz < 3; iz++) {
              if (state.players[s].items[iz]) destroyItemZone(state, s, iz, "Kunst der Explosion (Flächenschaden 4)");
            }
          }
          finishChainOrAdvance(state, rng);
          return { ok: true };
        }

        case "AUGE_UM_AUGE_DISCARD": {
          const [deckChar, instId] = action.optionId.split(":");
          const arr = deckChar === "A" ? player.handA : player.handM;
          const idx = arr.findIndex((c) => c.instanceId === instId);
          if (idx !== -1) {
            const [disc] = arr.splice(idx, 1);
            player.graveyard.push(disc);
            const discName = getCard(disc.cardId).name;
            addLog(state, seat, `Auge um Auge: "${discName}" abgeworfen.`, "action");
            const eyeCards = ["Amaterasu", "Sasuke", "Neji Hyuga", "Shinigamiaugen", "Geass", "Kakashi"];
            const opened = openDeckSearchChoice(
              state,
              seat,
              choice.cardId,
              "BOTH",
              "Auge um Auge – Karte suchen",
              "Wähle eine der anderen genannten Karten aus deinen Decks:",
              (inst) => {
                const n = getCard(inst.cardId).name;
                return eyeCards.includes(n) && n !== discName;
              },
              "hand"
            );
            if (!opened) finishChainOrAdvance(state, rng);
          } else {
            finishChainOrAdvance(state, rng);
          }
          return { ok: true };
        }

        case "LUCY_KEY_COST": {
          const [deckChar, instId] = action.optionId.split(":");
          const arr = deckChar === "A" ? player.handA : player.handM;
          const idx = arr.findIndex((c) => c.instanceId === instId);
          const charZone = Number(ctx.charZone);
          const lucy = player.characters[charZone];
          if (idx === -1 || !lucy) {
            finishChainOrAdvance(state, rng);
            return { ok: true };
          }
          const [discarded] = arr.splice(idx, 1);
          const keyName = getCard(discarded.cardId).name;
          player.graveyard.push(discarded);
          // Annihilate (Vernichtung) all remaining copies of that Schlüssel!
          applyAction(state, seat, { type: "SANDBOX_ANNIHILATE", cardName: keyName }, rng);

          lucy.abilityUsed = true;
          lucy.interactedThisTurn = true;
          player.interactedAnyThisTurn = true;
          state.chain.push({
            id: nextId(state, "chain"),
            seat,
            sourceKind: "ability",
            instanceId: lucy.instanceId,
            cardId: lucy.cardId,
            cardName: "Lucy",
            label: "Lucy: Stellargeistkönig",
            description: "Zerstöre alle gegnerischen Charaktere",
            charZone,
            negated: false,
            destroyed: false,
          });
          addLog(state, seat, `⛓️ Lucy bezahlt Kosten (Vernichtung: ${keyName}) und aktiviert Stellargeistkönig!`, "chain");
          state.prioritySeat = oppSeat;
          state.consecutivePasses = 0;
          return { ok: true };
        }

        case "DECK_SEARCH": {
          const dest = String(ctx.destination || "hand");
          const sekkeTopIds = ctx.sekkeTopIds as string[] | undefined;

          if (action.optionId === "SKIP") {
            if (sekkeTopIds) {
              for (const id of sekkeTopIds) {
                const i = player.mainDeck.findIndex((c) => c.instanceId === id);
                if (i !== -1) {
                  const [c] = player.mainDeck.splice(i, 1);
                  player.mainDeck.push(c);
                }
              }
            }
            finishChainOrAdvance(state, rng);
            return { ok: true };
          }

          let payLpSummon = false;
          let rawOpt = action.optionId;
          if (rawOpt.startsWith("LP_SUMMON:")) {
            payLpSummon = true;
            rawOpt = rawOpt.slice("LP_SUMMON:".length);
          }
          const [deckChar, instId] = rawOpt.split(":");
          const deckArr = deckChar === "A" ? player.equipDeck : player.mainDeck;
          const idx = deckArr.findIndex((c) => c.instanceId === instId);
          if (idx !== -1) {
            const [found] = deckArr.splice(idx, 1);
            // Move remaining Sekke cards to bottom; otherwise shuffle deck per Ruleset!
            if (sekkeTopIds) {
              for (const id of sekkeTopIds) {
                if (id === instId) continue;
                const i = player.mainDeck.findIndex((c) => c.instanceId === id);
                if (i !== -1) {
                  const [c] = player.mainDeck.splice(i, 1);
                  player.mainDeck.push(c);
                }
              }
            } else if (deckChar === "A") {
              player.equipDeck = shuffle(player.equipDeck, rng);
            } else {
              player.mainDeck = shuffle(player.mainDeck, rng);
            }

            const def = getCard(found.cardId);
            if ((dest === "field" || dest === "field_no_attack" || payLpSummon) && def.kind === "character") {
              const emptyZones = player.characters
                .map((c, idx) => (c === null ? idx : -1))
                .filter((idx) => idx !== -1);
              const permaOk = canSummonUnderBoardPermas(state, seat, def).ok;
              if (player.cannotSummonThisTurn) {
                player.handM.push(found);
                addLog(state, seat, `Death Note aktiv: "${def.name}" darf nicht beschworen werden → auf die Hand.`, "info");
              } else if (!permaOk) {
                player.handM.push(found);
                addLog(state, seat, `Attribut-Regel aktiv (Gildenkrieg/Bunte Truppe): "${def.name}" stattdessen auf die Hand.`, "info");
              } else if (emptyZones.length === 1) {
                const openZ = emptyZones[0];
                if (payLpSummon) reduceLp(state, seat, 1, "Komm in meinen Orden! (Yami-Bonus)");
                const ch = createBoardCharacter(found, state.turnNumber);
                if (dest === "field_no_attack") {
                  ch.timedEffects.push({ kind: "NO_ATTACK", expiresAfterTurn: state.turnNumber });
                }
                player.characters[openZ] = ch;
                addLog(state, seat, `Deck-Suche: "${def.name}" direkt in Zone ${openZ + 1} beschworen!`, "action");
              } else if (emptyZones.length > 1) {
                const oppPlayer = state.players[otherSeat(seat)];
                setChoice(state, {
                  seat,
                  title: `Zone wählen: ${def.name} beschwören`,
                  subtitle: `Wähle die freie Charakterzone (1–4) für "${def.name}":`,
                  cardId: found.cardId,
                  kind: "PICK_SUMMON_ZONE",
                  options: emptyZones.map((z) => {
                    const facing = oppPlayer.characters[z];
                    return {
                      id: String(z),
                      label: `Zone ${z + 1}`,
                      description: facing
                        ? `Gegenüber: ${getCard(facing.cardId).name} (${facing.currentHp} HP)`
                        : "Gegenüber: frei",
                    };
                  }),
                  context: {
                    mode: "summon",
                    instanceId: found.instanceId,
                    cardId: found.cardId,
                    owner: found.owner,
                    noAttack: dest === "field_no_attack",
                    payLpSummon,
                    logPrefix: "Deck-Suche",
                  },
                });
                return { ok: true };
              } else {
                player.handM.push(found);
                addLog(state, seat, `Keine freie Zone – "${def.name}" stattdessen auf die Hand genommen.`, "info");
              }
            } else {
              if (deckChar === "A") player.handA.push(found);
              else player.handM.push(found);
              addLog(state, seat, `Deck-Suche: "${def.name}" auf die Hand genommen (Deck gemischt).`, "action");
            }
          }
          finishChainOrAdvance(state, rng);
          return { ok: true };
        }

        case "GRAVE_SUMMON": {
          const idx = player.graveyard.findIndex((c) => c.instanceId === action.optionId);
          const emptyZones = player.characters
            .map((c, i) => (c === null ? i : -1))
            .filter((i) => i !== -1);
          if (idx !== -1 && emptyZones.length > 0) {
            const candidate = player.graveyard[idx];
            const def = getCharacterCard(candidate.cardId);
            if (player.cannotSummonThisTurn) {
              addLog(state, seat, `Death Note aktiv: Edo Tensei darf in diesem Zug keinen Charakter beschwören.`, "info");
            } else if (def && !canSummonUnderBoardPermas(state, seat, def).ok) {
              addLog(state, seat, `Attribut-Regel aktiv (Gildenkrieg/Bunte Truppe): "${def.name}" kann nicht beschworen werden.`, "info");
            } else {
              const [found] = player.graveyard.splice(idx, 1);
              if (emptyZones.length === 1) {
                const openZ = emptyZones[0];
                player.characters[openZ] = createBoardCharacter(found, state.turnNumber, "Edo Tensei");
                addLog(state, seat, `Edo Tensei beschwört "${getCard(found.cardId).name}" vom Friedhof in Zone ${openZ + 1}!`, "action");
              } else {
                const oppPlayer = state.players[otherSeat(seat)];
                setChoice(state, {
                  seat,
                  title: `Zone wählen: ${getCard(found.cardId).name} (Edo Tensei)`,
                  subtitle: `Wähle die freie Charakterzone (1–4) für "${getCard(found.cardId).name}":`,
                  cardId: found.cardId,
                  kind: "PICK_SUMMON_ZONE",
                  options: emptyZones.map((z) => {
                    const facing = oppPlayer.characters[z];
                    return {
                      id: String(z),
                      label: `Zone ${z + 1}`,
                      description: facing
                        ? `Gegenüber: ${getCard(facing.cardId).name} (${facing.currentHp} HP)`
                        : "Gegenüber: frei",
                    };
                  }),
                  context: {
                    mode: "summon",
                    instanceId: found.instanceId,
                    cardId: found.cardId,
                    owner: found.owner,
                    note: "Edo Tensei",
                    logPrefix: "Edo Tensei",
                  },
                });
                return { ok: true };
              }
            }
          }
          finishChainOrAdvance(state, rng);
          return { ok: true };
        }

        case "STAR_DRESS_AUTO_EQUIP": {
          if (action.optionId === "YES") {
            const charZone = Number(ctx.charZone);
            const equipInstanceId = String(ctx.equipInstanceId);
            const lucy = player.characters[charZone];
            const eqIdx = player.equipDeck.findIndex((c) => c.instanceId === equipInstanceId);
            const openItemZ = player.items.findIndex((z) => z === null);
            if (lucy && eqIdx !== -1 && openItemZ !== -1) {
              const [eq] = player.equipDeck.splice(eqIdx, 1);
              player.equipDeck = shuffle(player.equipDeck, rng);
              attachEquipToItemZone(state, seat, eq, lucy, openItemZ);
              lucy.equips.push(eq);
              addLog(state, seat, `⭐ Star Dress automatisch vom A-Deck in Item-Zone ${openItemZ + 1} ausgerüstet!`, "action");
            }
          }
          return { ok: true };
        }

        case "CHROLLO_STEAL_MOVE": {
          const charZone = Number(ctx.charZone);
          const chrollo = player.characters[charZone];
          const [sourceId, idxStr] = action.optionId.split(":");
          const stolenIdx = Number(idxStr);
          const rec = [...state.recentMoves]
            .reverse()
            .find((rm) => rm.sourceInstanceId === sourceId && rm.moveIndex === stolenIdx);
          if (chrollo && rec) {
            const maxSlots = chrollo.equips.some((e) => getCard(e.cardId).name === "Lesezeichen") ? 2 : 1;
            if (chrollo.extraMoves.length >= maxSlots) {
              // Unlock previous move if replacing
              if (chrollo.stolenFromInstanceId) {
                for (const p of state.players) {
                  for (const c of p.characters) {
                    if (c && c.instanceId === chrollo.stolenFromInstanceId) {
                      c.lockedMoveIndices = [];
                    }
                  }
                }
              }
              chrollo.extraMoves.shift();
            }
            chrollo.extraMoves.push({ ...rec.move, name: `${rec.move.name} (Skill Hunter)` });
            chrollo.stolenFromInstanceId = sourceId;
            // Lock move on original character if still on board
            for (const p of state.players) {
              for (const c of p.characters) {
                if (c && c.instanceId === sourceId && !c.lockedMoveIndices.includes(stolenIdx)) {
                  c.lockedMoveIndices.push(stolenIdx);
                }
              }
            }
            addLog(
              state,
              seat,
              `📖 Chrollo speichert "${rec.move.name}" von ${rec.cardName} (beim Original gesperrt)!`,
              "action"
            );
          }
          finishChainOrAdvance(state, rng);
          return { ok: true };
        }

        case "GEASS_SELECT_MOVE": {
          const victimSeat = Number(ctx.victimSeat) as PlayerSeat;
          const victimZone = Number(ctx.victimZone);
          const victim = state.players[victimSeat]?.characters[victimZone];
          const chosenMoveIdx = Number(action.optionId);
          if (!victim) {
            finishChainOrAdvance(state, rng);
            return { ok: true };
          }
          const targetOptions: ChoiceOption[] = [];
          for (const s of [0, 1] as PlayerSeat[]) {
            state.players[s].characters.forEach((c, z) => {
              if (c) {
                targetOptions.push({
                  id: `${s}:${z}`,
                  label: `${state.players[s].name} Z${z + 1}: ${getCard(c.cardId).name}`,
                  description: `${c.currentHp}/${c.maxHp} HP`,
                  cardId: c.cardId,
                });
              }
            });
          }
          if (targetOptions.length === 0) {
            finishChainOrAdvance(state, rng);
            return { ok: true };
          }
          setChoice(state, {
            seat,
            title: `👁️ Geass – Ziel für ${getCard(victim.cardId).name}`,
            subtitle: "Wähle einen beliebigen Charakter auf dem Spielfeld als Ziel:",
            cardId: choice.cardId,
            kind: "GEASS_SELECT_TARGET",
            options: targetOptions,
            context: { victimSeat, victimZone, moveIndex: chosenMoveIdx },
          });
          return { ok: true };
        }

        case "GEASS_SELECT_TARGET": {
          const victimSeat = Number(ctx.victimSeat) as PlayerSeat;
          const victimZone = Number(ctx.victimZone);
          const moveIndex = Number(ctx.moveIndex);
          const [tsStr, tzStr] = action.optionId.split(":");
          const ts = Number(tsStr) as PlayerSeat;
          const tz = Number(tzStr);
          const victim = state.players[victimSeat]?.characters[victimZone];
          if (victim) {
            const vMove = getCharacterMoves(victim)[moveIndex];
            if (vMove) {
              addLog(
                state,
                seat,
                `👁️ Geass zwingt ${getCard(victim.cardId).name} dazu, "${vMove.name}" auszuführen!`,
                "combat"
              );
              resolveMoveLink(
                state,
                {
                  id: nextId(state, "geass"),
                  seat: victimSeat,
                  sourceKind: "move",
                  instanceId: victim.instanceId,
                  cardId: victim.cardId,
                  cardName: getCard(victim.cardId).name,
                  label: `Geass: ${vMove.name}`,
                  description: vMove.raw,
                  charZone: victimZone,
                  moveIndex,
                  targetSeat: ts,
                  targetZone: tz,
                  negated: false,
                  destroyed: false,
                },
                rng
              );
            }
          }
          finishChainOrAdvance(state, rng);
          return { ok: true };
        }

        case "KOPFGELD_TARGET": {
          const ts = Number(ctx.targetSeat) as PlayerSeat;
          const tz = Number(action.optionId);
          const ch = state.players[ts]?.characters[tz];
          if (ch) {
            ch.bountyMarked = true;
            addLog(state, ts, `💰 Kopfgeldmarke auf ${getCard(ch.cardId).name} gelegt!`, "action");
          }
          finishChainOrAdvance(state, rng);
          return { ok: true };
        }

        case "BEFREIUNGSSCHLAG_TRIGGER": {
          if (action.optionId === "YES") {
            const charZone = Number(ctx.charZone);
            const ch = player.characters[charZone];
            if (ch) {
              const eqIdx = ch.equips.findIndex((e) => getCard(e.cardId).name === "Befreiungsschlag");
              if (eqIdx !== -1) {
                const [eq] = ch.equips.splice(eqIdx, 1);
                for (let iz = 0; iz < 3; iz++) {
                  if (player.items[iz]?.instanceId === eq.instanceId) player.items[iz] = null;
                }
                state.players[eq.owner].graveyard.push(eq);
                ch.movedThisTurn = false;
                ch.movesUsedThisTurn = Math.max(0, ch.movesUsedThisTurn - 1);
                addLog(state, seat, `⚡ Befreiungsschlag auf Friedhof gelegt – ${getCard(ch.cardId).name} darf direkt erneut angreifen!`, "combat");
              }
            }
          }
          finishChainOrAdvance(state, rng);
          return { ok: true };
        }

        case "VERSCHROTTEN_TARGET": {
          if (action.optionId !== "SKIP") {
            if (action.optionId.includes(":")) {
              const [sStr, izStr] = action.optionId.split(":");
              destroyItemZone(state, Number(sStr) as PlayerSeat, Number(izStr), "Verschrotten");
            } else {
              const ts = Number(ctx.targetSeat) as PlayerSeat;
              destroyItemZone(state, ts, Number(action.optionId), "Verschrotten");
            }
          }
          finishChainOrAdvance(state, rng);
          return { ok: true };
        }

        case "HISOKA_STEAL_EQUIP": {
          const charZone = Number(ctx.charZone);
          const oppS = Number(ctx.oppSeat) as PlayerSeat;
          const [ezStr, eiStr] = action.optionId.split(":");
          const ez = Number(ezStr);
          const ei = Number(eiStr);
          const hisoka = player.characters[charZone];
          const enemyChar = state.players[oppS]?.characters[ez];
          if (hisoka && enemyChar && enemyChar.equips[ei]) {
            const [stolen] = enemyChar.equips.splice(ei, 1);
            const eqName = getCard(stolen.cardId).name;
            // Remove from enemy Item-Zone and attach to Hisoka's Item-Zone if free
            for (let iz = 0; iz < 3; iz++) {
              if (state.players[oppS].items[iz]?.instanceId === stolen.instanceId) {
                state.players[oppS].items[iz] = null;
              }
            }
            attachEquipToItemZone(state, seat, stolen, hisoka);
            if (eqName === "Shamshir") {
              enemyChar.extraMoves = enemyChar.extraMoves.filter((m) => m.name !== SHAMSHIR_MOVE.name);
              if (!hisoka.extraMoves.some((m) => m.name === SHAMSHIR_MOVE.name)) hisoka.extraMoves.push({ ...SHAMSHIR_MOVE });
            }
            if (eqName === "Geass") {
              enemyChar.extraMoves = enemyChar.extraMoves.filter((m) => m.name !== GEASS_MOVE.name);
              if (!hisoka.extraMoves.some((m) => m.name === GEASS_MOVE.name)) hisoka.extraMoves.push({ ...GEASS_MOVE });
            }
            hisoka.equips.push(stolen);
            addLog(state, seat, `🃏 Bungee Gum: Hisoka stiehlt "${eqName}" von ${getCard(enemyChar.cardId).name}!`, "action");
          }
          finishChainOrAdvance(state, rng);
          return { ok: true };
        }

        case "MENSCHENMARIONETTE_PICK": {
          const oppS = Number(ctx.oppSeat) as PlayerSeat;
          const oppP = state.players[oppS];
          const idx = oppP.graveyard.findIndex((c) => c.instanceId === action.optionId);
          const emptyZones = player.characters
            .map((c, i) => (c === null ? i : -1))
            .filter((i) => i !== -1);
          if (idx !== -1 && emptyZones.length > 0 && !player.cannotSummonThisTurn) {
            const candidate = oppP.graveyard[idx];
            const cDef = getCharacterCard(candidate.cardId);
            if (!cDef || canSummonUnderBoardPermas(state, seat, cDef).ok) {
              const [found] = oppP.graveyard.splice(idx, 1);
              if (emptyZones.length === 1) {
                const openZ = emptyZones[0];
                const puppet = createBoardCharacter(found, state.turnNumber, "Menschenmarionette");
                puppet.cannotDirectAttack = true;
                puppet.cannotPayHp = true;
                player.characters[openZ] = puppet;
                addLog(
                  state,
                  seat,
                  `🧵 Menschenmarionette beschwört "${getCard(found.cardId).name}" vom gegnerischen Friedhof in Zone ${openZ + 1}!`,
                  "action"
                );
              } else {
                setChoice(state, {
                  seat,
                  title: `Zone wählen: ${getCard(found.cardId).name} (Menschenmarionette)`,
                  subtitle: `Wähle die freie Charakterzone (1–4) für "${getCard(found.cardId).name}":`,
                  cardId: found.cardId,
                  kind: "PICK_SUMMON_ZONE",
                  options: emptyZones.map((z) => {
                    const facing = oppP.characters[z];
                    return {
                      id: String(z),
                      label: `Zone ${z + 1}`,
                      description: facing
                        ? `Gegenüber: ${getCard(facing.cardId).name} (${facing.currentHp} HP)`
                        : "Gegenüber: frei",
                    };
                  }),
                  context: {
                    mode: "summon",
                    instanceId: found.instanceId,
                    cardId: found.cardId,
                    owner: found.owner,
                    note: "Menschenmarionette",
                    cannotDirectAttack: true,
                    cannotPayHp: true,
                    logPrefix: "🧵 Menschenmarionette",
                  },
                });
                return { ok: true };
              }
            }
          }
          finishChainOrAdvance(state, rng);
          return { ok: true };
        }

        case "PICK_SUMMON_ZONE": {
          const chosenZone = Number(action.optionId);
          const fallbackZ = player.characters.findIndex((c) => c === null);
          const targetZ =
            chosenZone >= 0 && chosenZone < 4 && player.characters[chosenZone] === null ? chosenZone : fallbackZ;
          const mode = String(ctx.mode || "summon");
          if (targetZ !== -1) {
            if (mode === "steal") {
              const srcSeat = Number(ctx.sourceSeat) as PlayerSeat;
              const srcZone = Number(ctx.sourceZone);
              const victim = state.players[srcSeat].characters[srcZone];
              if (victim) {
                state.players[srcSeat].characters[srcZone] = null;
                victim.cannotDirectAttack = true;
                victim.cannotPayHp = true;
                victim.abilityDisabled = true;
                victim.summonedTurn = state.turnNumber;
                victim.notes = victim.notes ? `${victim.notes}, Shintenshin` : "Shintenshin";
                player.characters[targetZ] = victim;
                addLog(
                  state,
                  seat,
                  `🧠 Shintenshin no Jutsu: ${player.name} übernimmt ${getCard(victim.cardId).name} in Zone ${targetZ + 1}!`,
                  "action"
                );
              }
            } else {
              const inst: CardInstance = {
                instanceId: String(ctx.instanceId),
                cardId: String(ctx.cardId),
                owner: Number(ctx.owner) as PlayerSeat,
              };
              const def = getCard(inst.cardId);
              if (ctx.payLpSummon) reduceLp(state, seat, 1, "Komm in meinen Orden! (Yami-Bonus)");
              const ch = createBoardCharacter(inst, state.turnNumber, ctx.note ? String(ctx.note) : "");
              if (ctx.noAttack) {
                ch.timedEffects.push({ kind: "NO_ATTACK", expiresAfterTurn: state.turnNumber });
              }
              if (ctx.cannotDirectAttack) ch.cannotDirectAttack = true;
              if (ctx.cannotPayHp) ch.cannotPayHp = true;
              player.characters[targetZ] = ch;
              const prefix = ctx.logPrefix ? String(ctx.logPrefix) : "Effekt-Beschwörung";
              addLog(state, seat, `${prefix}: "${def.name}" in Zone ${targetZ + 1} beschworen!`, "action");
            }
          }
          finishChainOrAdvance(state, rng);
          return { ok: true };
        }

        case "SHINIGAMIAUGEN_DEATHNOTE": {
          const oppS = Number(ctx.oppSeat) as PlayerSeat;
          const oppP = state.players[oppS];
          const idx = oppP.handM.findIndex((c) => c.instanceId === action.optionId);
          if (idx !== -1) {
            const [killed] = oppP.handM.splice(idx, 1);
            state.players[killed.owner].graveyard.push(killed);
            player.cannotSummonThisTurn = true;
            addLog(
              state,
              seat,
              `📓 Death Note (Shinigamiaugen) zerstört "${getCard(killed.cardId).name}" direkt auf der gegnerischen Hand!`,
              "combat"
            );
          }
          finishChainOrAdvance(state, rng);
          return { ok: true };
        }

        case "EQUIP_TARGET": {
          const charZone = Number(action.optionId);
          const itemZone = Number(ctx.itemZone);
          const inst = ctx.inst as CardInstance;
          const targetChar = player.characters[charZone];
          if (targetChar && inst) {
            if (itemZone === -1) {
              attachEquipToItemZone(state, seat, inst, targetChar);
            } else if (player.items[itemZone]) {
              player.items[itemZone]!.equippedToInstanceId = targetChar.instanceId;
            }
            applyEquipEffectsToChar(state, seat, charZone, inst);
            if (state.winner !== null) return { ok: true };
            state.prioritySeat = oppSeat;
            state.lastEventLabel = `Ausrüstung: ${getCard(inst.cardId).name} auf ${getCard(targetChar.cardId).name}`;
            state.consecutivePasses = 0;
          }
          return { ok: true };
        }

        case "ITEM_TARGET": {
          const itemZone = Number(ctx.itemZone);
          const instanceId = String(ctx.instanceId);
          const cardId = String(ctx.cardId);
          const itemDef = getItemCard(cardId)!;
          let targetSeat: PlayerSeat | undefined;
          let targetZone: number | undefined;
          let targetDesc = "";

          if (action.optionId !== "HAND_SHINIGAMI") {
            const [, sStr, zStr] = action.optionId.split(":");
            targetSeat = Number(sStr) as PlayerSeat;
            targetZone = Number(zStr);
            if (action.optionId.startsWith("CHAR:")) {
              const tc = state.players[targetSeat].characters[targetZone];
              targetDesc = tc ? ` → ${getCard(tc.cardId).name}` : "";
            } else if (action.optionId.startsWith("ITEM:")) {
              const ti = state.players[targetSeat].items[targetZone];
              targetDesc = ti ? ` → ${getCard(ti.cardId).name}` : "";
            } else {
              targetDesc = ` → Zone ${targetZone + 1}`;
            }
          } else {
            targetDesc = " → Hand (Shinigamiaugen)";
          }

          state.chain.push({
            id: nextId(state, "chain"),
            seat,
            sourceKind: "item",
            instanceId,
            cardId,
            cardName: itemDef.name,
            label: `${itemDef.name}${targetDesc}`,
            description: itemDef.effect,
            itemZone,
            targetSeat,
            targetZone,
            negated: false,
            destroyed: false,
          });
          addLog(
            state,
            seat,
            `⛓️ ${player.name} aktiviert ${itemDef.itemType === "Quick" ? "Quick-" : ""}Item "${itemDef.name}"${targetDesc} (Kettenglied ${state.chain.length}).`,
            "chain"
          );
          state.prioritySeat = oppSeat;
          state.lastEventLabel = `Item: ${itemDef.name}${targetDesc}`;
          state.consecutivePasses = 0;
          return { ok: true };
        }

        case "GILDENKRIEG_KEEP_ATTR": {
          const ts = Number(ctx.targetSeat) as PlayerSeat;
          const keepAttr = action.optionId as Attribute;
          const remaining = (ctx.remainingSeats as PlayerSeat[] | undefined) ?? [];
          const p = state.players[ts];
          for (let z = 0; z < 4; z++) {
            const c = p.characters[z];
            if (c && !getEffectiveAttributes(c).includes(keepAttr)) {
              p.characters[z] = null;
              clearEquipsFromItemZones(state, c.instanceId);
              state.players[c.owner].graveyard.push({
                instanceId: c.instanceId,
                cardId: c.cardId,
                owner: c.owner,
              });
              for (const eq of c.equips) state.players[eq.owner].graveyard.push(eq);
              releaseLinkedLocks(state, c.instanceId);
              addLog(state, ts, `Gildenkrieg: ${getCard(c.cardId).name} abgelegt (behaltenes Attribut: ${keepAttr}).`, "combat");
            }
          }
          if (remaining.length > 0 && enforceBoardAttributeRules(state, choice.cardId, remaining)) {
            return { ok: true };
          }
          finishChainOrAdvance(state, rng);
          return { ok: true };
        }

        case "BUNTE_TRUPPE_DISCARD": {
          const ts = Number(ctx.targetSeat) as PlayerSeat;
          const z = Number(action.optionId);
          const seatOrder = (ctx.seatOrder as PlayerSeat[] | undefined) ?? [ts];
          const p = state.players[ts];
          const c = p.characters[z];
          if (c) {
            p.characters[z] = null;
            clearEquipsFromItemZones(state, c.instanceId);
            state.players[c.owner].graveyard.push({
              instanceId: c.instanceId,
              cardId: c.cardId,
              owner: c.owner,
            });
            for (const eq of c.equips) state.players[eq.owner].graveyard.push(eq);
            releaseLinkedLocks(state, c.instanceId);
            addLog(state, ts, `Bunte Truppe: ${getCard(c.cardId).name} auf den Friedhof gelegt.`, "combat");
          }
          if (enforceBoardAttributeRules(state, choice.cardId, seatOrder)) {
            return { ok: true };
          }
          finishChainOrAdvance(state, rng);
          return { ok: true };
        }

        case "EINSEITIGER_KAMPF_ATTR": {
          const itemSeat = Number(ctx.itemSeat) as PlayerSeat;
          const itemZone = Number(ctx.itemZone);
          const blockedAttr = action.optionId as Attribute;
          const chosen = state.players[itemSeat].chosenAttributes;
          const forcedAttr = chosen.find((a) => a !== blockedAttr) ?? null;
          const boardItem = state.players[itemSeat].items[itemZone];
          if (boardItem) {
            boardItem.blockedAttribute = blockedAttr;
            boardItem.forcedAttribute = forcedAttr;
          }
          addLog(
            state,
            itemSeat,
            `⚖️ Einseitiger Kampf: ${blockedAttr} darf NICHT angreifen – ${forcedAttr ?? "anderes Attribut"} MUSS angreifen falls möglich!`,
            "action"
          );
          finishChainOrAdvance(state, rng);
          return { ok: true };
        }

        case "LEORIO_FAUST_ITEM": {
          const ts = Number(ctx.targetSeat) as PlayerSeat;
          const iz = Number(action.optionId);
          destroyItemZone(state, ts, iz, "Leorio: Faust (1 Zähler)");
          finishChainOrAdvance(state, rng);
          return { ok: true };
        }

        case "SASUKE_ENTON_MODE": {
          const charZone = Number(ctx.charZone);
          const sasuke = player.characters[charZone];
          if (!sasuke) {
            finishChainOrAdvance(state, rng);
            return { ok: true };
          }
          if (action.optionId === "PLAY_AMATERASU") {
            const targets: ChoiceOption[] = [];
            for (const s of [oppSeat, seat] as PlayerSeat[]) {
              state.players[s].characters.forEach((c, z) => {
                if (c && !c.statuses.includes("Unberührt")) {
                  targets.push({
                    id: `${s}:${z}`,
                    label: `${state.players[s].name} Z${z + 1}: ${getCard(c.cardId).name}`,
                    description: `${c.currentHp}/${c.maxHp} HP`,
                    cardId: c.cardId,
                  });
                }
              });
            }
            if (targets.length === 0) {
              addLog(state, seat, `Enton: Kein gültiges Ziel für Amaterasu auf dem Feld.`, "info");
              finishChainOrAdvance(state, rng);
              return { ok: true };
            }
            setChoice(state, {
              seat,
              title: "🔥 Enton: Amaterasu-Ziel wählen",
              subtitle: "Wähle das Ziel für Amaterasu vom M-Deck (unheilbare Verbrennung, 20 DMG/End-Phase):",
              cardId: choice.cardId,
              kind: "SASUKE_AMATERASU_TARGET",
              options: targets,
              context: { charZone },
            });
            return { ok: true };
          } else {
            const sources: ChoiceOption[] = [];
            for (const s of [0, 1] as PlayerSeat[]) {
              state.players[s].characters.forEach((c, z) => {
                if (c && c.statuses.includes("Verbrennung") && c.notes.toLowerCase().includes("amaterasu")) {
                  sources.push({
                    id: `${s}:${z}`,
                    label: `${state.players[s].name} Z${z + 1}: ${getCard(c.cardId).name}`,
                    description: `Aktuell von Amaterasu verbrannt`,
                    cardId: c.cardId,
                  });
                }
              });
            }
            if (sources.length === 0) {
              finishChainOrAdvance(state, rng);
              return { ok: true };
            }
            setChoice(state, {
              seat,
              title: "🔄 Enton: Amaterasu-Quelle wählen",
              subtitle: "Von welchem Charakter soll die Amaterasu-Verbrennung verschoben werden?",
              cardId: choice.cardId,
              kind: "SASUKE_MOVE_BURN_SRC",
              options: sources,
              context: { charZone },
            });
            return { ok: true };
          }
        }

        case "SASUKE_AMATERASU_TARGET": {
          const charZone = Number(ctx.charZone);
          const sasuke = player.characters[charZone];
          const [tsStr, tzStr] = action.optionId.split(":");
          const ts = Number(tsStr) as PlayerSeat;
          const tz = Number(tzStr);
          const amaIdx = player.mainDeck.findIndex((c) => getCard(c.cardId).name === "Amaterasu");
          const target = state.players[ts]?.characters[tz];
          if (sasuke && amaIdx !== -1 && target) {
            const [ama] = player.mainDeck.splice(amaIdx, 1);
            player.mainDeck = shuffle(player.mainDeck, rng);
            player.graveyard.push(ama);
            sasuke.sasukeAmaterasuUsed = true;
            applyStatusToCharacter(state, target, "Verbrennung", { incurable: true });
            if (!target.notes.toLowerCase().includes("amaterasu")) {
              target.notes = target.notes ? `${target.notes}, Amaterasu` : "Amaterasu";
            }
            recordCardPlayed(state, seat, "Amaterasu");
            addLog(
              state,
              seat,
              `🔥 Enton: Sasuke spielt "Amaterasu" vom M-Deck auf ${getCard(target.cardId).name} aus!`,
              "combat"
            );
          }
          finishChainOrAdvance(state, rng);
          return { ok: true };
        }

        case "SASUKE_MOVE_BURN_SRC": {
          const charZone = Number(ctx.charZone);
          const [srcS, srcZ] = action.optionId.split(":").map(Number);
          const dests: ChoiceOption[] = [];
          for (const s of [0, 1] as PlayerSeat[]) {
            state.players[s].characters.forEach((c, z) => {
              if (!c) return;
              if (s === srcS && z === srcZ) return;
              dests.push({
                id: `${s}:${z}`,
                label: `${state.players[s].name} Z${z + 1}: ${getCard(c.cardId).name}`,
                description: `${c.currentHp}/${c.maxHp} HP`,
                cardId: c.cardId,
              });
            });
          }
          if (dests.length === 0) {
            addLog(state, seat, `Enton: Kein anderer Charakter zum Verschieben der Verbrennung.`, "info");
            finishChainOrAdvance(state, rng);
            return { ok: true };
          }
          setChoice(state, {
            seat,
            title: "🔄 Enton: Neues Amaterasu-Ziel",
            subtitle: "Wähle den Charakter, auf den die Amaterasu-Verbrennung verschoben wird:",
            cardId: choice.cardId,
            kind: "SASUKE_MOVE_BURN_DST",
            options: dests,
            context: { charZone, srcSeat: srcS, srcZone: srcZ },
          });
          return { ok: true };
        }

        case "SASUKE_MOVE_BURN_DST": {
          const charZone = Number(ctx.charZone);
          const sasuke = player.characters[charZone];
          const srcSeat = Number(ctx.srcSeat) as PlayerSeat;
          const srcZone = Number(ctx.srcZone);
          const [dstSeat, dstZone] = action.optionId.split(":").map(Number) as [PlayerSeat, number];
          const srcChar = state.players[srcSeat]?.characters[srcZone];
          const dstChar = state.players[dstSeat]?.characters[dstZone];
          if (sasuke && srcChar && dstChar) {
            sasuke.sasukeMoveBurnUsedRound = Math.ceil(Math.max(1, state.turnNumber) / 2);
            srcChar.statuses = srcChar.statuses.filter((s) => s !== "Verbrennung");
            srcChar.incurableStatuses = srcChar.incurableStatuses.filter((s) => s !== "Verbrennung");
            srcChar.notes = srcChar.notes.replace(/,?\s*amaterasu/gi, "").trim();
            applyStatusToCharacter(state, dstChar, "Verbrennung", { incurable: true });
            if (!dstChar.notes.toLowerCase().includes("amaterasu")) {
              dstChar.notes = dstChar.notes ? `${dstChar.notes}, Amaterasu` : "Amaterasu";
            }
            addLog(
              state,
              seat,
              `🔥 Enton: Amaterasu-Verbrennung von ${getCard(srcChar.cardId).name} auf ${getCard(dstChar.cardId).name} verschoben!`,
              "combat"
            );
          }
          finishChainOrAdvance(state, rng);
          return { ok: true };
        }

        case "ROCK_LEE_TARGET": {
          const charZone = Number(ctx.charZone);
          const [ts, tz] = action.optionId.split(":").map(Number) as [PlayerSeat, number];
          const target = state.players[ts]?.characters[tz];
          if (target) {
            const targetName = getCard(target.cardId).name;
            destroyCharacter(state, ts, tz, "Rock Lee: Tor des Todes", rng);
            addLog(state, seat, `💀 Tor des Todes zerstört ${targetName}!`, "combat");
          }
          if (player.characters[charZone]) {
            destroyCharacter(state, seat, charZone, "Rock Lee: Tor des Todes", rng);
          }
          finishChainOrAdvance(state, rng);
          return { ok: true };
        }

        case "FRANKY_BOUNCE_TARGET": {
          const [ts, tz] = action.optionId.split(":").map(Number) as [PlayerSeat, number];
          const target = state.players[ts]?.characters[tz];
          if (target) {
            const tName = getCard(target.cardId).name;
            bounceCharacter(state, ts, tz);
            addLog(state, seat, `💨 Coup de Vent schickt ${tName} zurück auf die Hand!`, "action");
          }
          finishChainOrAdvance(state, rng);
          return { ok: true };
        }

        case "TONPA_BOUNCE_TARGET": {
          const [ts, tz] = action.optionId.split(":").map(Number) as [PlayerSeat, number];
          const target = state.players[ts]?.characters[tz];
          if (target) {
            const tName = getCard(target.cardId).name;
            bounceCharacter(state, ts, tz);
            addLog(state, seat, `🧃 Neulingsvernichter schickt ${tName} zurück auf die Hand!`, "action");
          }
          finishChainOrAdvance(state, rng);
          return { ok: true };
        }

        case "GAUCHE_SHIFT_CHAR": {
          const [ts, tz] = action.optionId.split(":").map(Number) as [PlayerSeat, number];
          const destOpts: ChoiceOption[] = [];
          for (let dz = 0; dz < 4; dz++) {
            if (dz === tz) continue;
            const occ = state.players[ts].characters[dz];
            destOpts.push({
              id: String(dz),
              label: `Zone ${dz + 1}${occ ? ` (Tausch mit ${getCard(occ.cardId).name})` : " (frei)"}`,
              cardId: occ?.cardId,
            });
          }
          setChoice(state, {
            seat,
            title: "🪞 Mirror Shift – Zielzone wählen",
            subtitle: `Wähle die neue Zone auf ${state.players[ts].name}s Spielfeld:`,
            cardId: choice.cardId,
            kind: "GAUCHE_SHIFT_DEST",
            options: destOpts,
            context: { targetSeat: ts, fromZone: tz },
          });
          return { ok: true };
        }

        case "GAUCHE_SHIFT_DEST": {
          const ts = Number(ctx.targetSeat) as PlayerSeat;
          const fromZ = Number(ctx.fromZone);
          const toZ = Number(action.optionId);
          const arr = state.players[ts].characters;
          const moving = arr[fromZ];
          if (moving && toZ >= 0 && toZ < 4 && toZ !== fromZ) {
            const swapped = arr[toZ];
            arr[toZ] = moving;
            arr[fromZ] = swapped;
            // Dodge any non-unstoppable move on the chain targeting the moved character's old zone!
            let dodged = false;
            for (const l of state.chain) {
              if (
                l.sourceKind === "move" &&
                l.targetSeat === ts &&
                l.targetZone === fromZ &&
                !l.negated &&
                !l.destroyed
              ) {
                l.negated = true;
                dodged = true;
              }
            }
            addLog(
              state,
              seat,
              `🪞 Mirror Shift verschiebt ${getCard(moving.cardId).name} von Zone ${fromZ + 1} nach Zone ${toZ + 1}${
                dodged ? " – und weicht dem Angriff aus!" : "!"
              }`,
              "action"
            );
          }
          finishChainOrAdvance(state, rng);
          return { ok: true };
        }

        case "KURAPIKA_SCARLET_TARGET": {
          const [ts, tz] = action.optionId.split(":").map(Number) as [PlayerSeat, number];
          const target = state.players[ts]?.characters[tz];
          if (target) {
            const curExp = target.statusExpiries["Gesperrt"] ?? state.turnNumber;
            target.statusExpiries["Gesperrt"] = curExp + 2;
            addLog(
              state,
              seat,
              `🔴 Scarlet Eyes: Sperre auf ${getCard(target.cardId).name} um 1 Runde verlängert (bis Z${curExp + 2}) & nächster Kettenangriff +20 DMG!`,
              "action"
            );
          }
          finishChainOrAdvance(state, rng);
          return { ok: true };
        }

        case "TAKEMICHI_PEEK": {
          const oppS = otherSeat(seat);
          if (action.optionId === "OWN" || action.optionId === "BOTH") {
            player.mainDeck = shuffle(player.mainDeck, rng);
          }
          if (action.optionId === "OPP" || action.optionId === "BOTH") {
            state.players[oppS].mainDeck = shuffle(state.players[oppS].mainDeck, rng);
          }
          const summary =
            action.optionId === "BOTH"
              ? "beide M-Decks gemischt"
              : action.optionId === "OWN"
                ? "eigenes M-Deck gemischt"
                : action.optionId === "OPP"
                  ? "gegnerisches M-Deck gemischt"
                  : "kein M-Deck gemischt";
          addLog(state, seat, `🔮 Hinweise aus der Zukunft: Oberste Karten geprüft (${summary}).`, "action");
          finishChainOrAdvance(state, rng);
          return { ok: true };
        }

        case "GRAY_ICED_SHELL_TARGET": {
          const charZone = Number(ctx.charZone);
          const gray = player.characters[charZone];
          const [ts, tz] = action.optionId.split(":").map(Number) as [PlayerSeat, number];
          if (!gray) {
            finishChainOrAdvance(state, rng);
            return { ok: true };
          }
          const grayCard = getCharacterCard(gray.cardId)!;
          gray.abilityUsed = true;
          gray.interactedThisTurn = true;
          player.interactedAnyThisTurn = true;
          const grayInstId = gray.instanceId;
          destroyCharacter(state, seat, charZone, "Iced Shell (; Kosten)", rng, true);

          state.chain.push({
            id: nextId(state, "chain"),
            seat,
            sourceKind: "ability",
            instanceId: grayInstId,
            cardId: grayCard.id,
            cardName: grayCard.name,
            label: `${grayCard.name}: ${grayCard.ability.name}`,
            description: grayCard.ability.description || grayCard.ability.raw,
            charZone,
            targetSeat: ts,
            targetZone: tz,
            negated: false,
            destroyed: false,
          });
          addLog(
            state,
            seat,
            `⛓️ ${player.name} bezahlt Kosten (Gray zerstört) und aktiviert "Iced Shell" auf ${
              state.players[ts]?.characters[tz] ? getCard(state.players[ts].characters[tz]!.cardId).name : "Ziel"
            }!`,
            "chain"
          );
          state.prioritySeat = oppSeat;
          state.lastEventLabel = `Fähigkeit: Gray – Iced Shell`;
          state.consecutivePasses = 0;
          return { ok: true };
        }

        case "MOMOBAMI_SWAP_HAND": {
          const idx = player.handM.findIndex((c) => c.instanceId === action.optionId);
          if (idx !== -1 && player.mainDeck.length > 0) {
            const handCard = player.handM[idx];
            const topCard = player.mainDeck[0];
            player.handM[idx] = topCard;
            player.mainDeck[0] = handCard;
            addLog(
              state,
              seat,
              `🃏 Ass im Ärmel: Handkarte mit der obersten M-Deck-Karte getauscht!`,
              "action"
            );
          }
          finishChainOrAdvance(state, rng);
          return { ok: true };
        }
      }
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
        delete char.statusExpiries[action.status];
        if (action.status === "Vergiftung") char.poisonTurns = 0;
        if (action.status === "Gesperrt") char.lockedByInstanceId = null;
        addLog(state, seat, `[Sandbox] ${action.status} von ${getCard(char.cardId).name} entfernt.`, "sandbox");
      } else {
        applyStatusToCharacter(state, char, action.status, {
          incurable: action.incurable ?? false,
          bypassImmunity: true,
        });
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
      addLog(state, seat, `[Sandbox] ${getCard(char.cardId).name} ${label}: ${char[action.field]}.`, "sandbox");
      if (action.field === "counters" && getCard(char.cardId).name === "Toge" && char.counters >= 4) {
        addLog(state, action.targetSeat, `💀 Rückhall! Toge erreicht ${char.counters}/4 Zähler und wird zerstört!`, "combat");
        destroyCharacter(state, action.targetSeat, action.charZone, "Rückhall (4 Zähler)", rng);
      }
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
            releaseLinkedLocks(state, ch.instanceId);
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
        player.characters[z] = createBoardCharacter(found, state.turnNumber);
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
        player.characters[z] = createBoardCharacter(card, state.turnNumber, "Vom Friedhof");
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
      state.peek = { viewer: seat, targetSeat: action.targetSeat, deck: action.deck, cards };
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
      char.abilityDisabledUntilTurn = null;
      addLog(state, seat, `[Sandbox] Fähigkeit von ${getCard(char.cardId).name} zurückgesetzt.`, "sandbox");
      return { ok: true };
    }

    case "SANDBOX_DISABLE_ABILITY": {
      const char = state.players[action.targetSeat].characters[action.charZone];
      if (!char) return { ok: false, error: "Kein Charakter in dieser Zone." };
      char.abilityDisabled = action.disabled;
      char.abilityDisabledUntilTurn = null;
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

export function getClientView(
  state: GameState,
  viewer: PlayerSeat | "SPECTATOR",
  spectatorCount = 0
): ClientGameView {
  const isSpectator = viewer === "SPECTATOR";
  const resolvedSeat: PlayerSeat = isSpectator ? 0 : viewer;

  const sortDeckAlphabetically = (deck: CardInstance[]): CardInstance[] =>
    [...deck].sort((a, b) => getCard(a.cardId).name.localeCompare(getCard(b.cardId).name, "de"));

  const toPublic = (p: PlayerState): PlayerPublicView => {
    const isSelf = !isSpectator && p.seat === resolvedSeat;
    const canSeeHand = isSpectator
      ? p.handRevealedToOpponent || Boolean(p.allowSpectatorHand)
      : isSelf || p.handRevealedToOpponent;
    return {
      seat: p.seat,
      name: p.name,
      avatar: p.avatar || "",
      connected: p.connected,
      ready: p.ready,
      // Hide opponent's deck name in online mode so you never leak deck archetype before start (#3!)
      deckName: isSelf || state.mode === "hotseat" ? p.deckName : "",
      lp: p.lp,
      chosenAttributes: p.chosenAttributes,
      mainDeckCount: p.mainDeck.length,
      equipDeckCount: p.equipDeck.length,
      // Sort own deck alphabetically so inspecting deck NEVER reveals draw order (#4!)
      mainDeck: isSelf ? sortDeckAlphabetically(p.mainDeck) : null,
      equipDeck: isSelf ? sortDeckAlphabetically(p.equipDeck) : null,
      handMCount: p.handM.length,
      handACount: p.handA.length,
      handM: canSeeHand ? p.handM : null,
      handA: canSeeHand ? p.handA : null,
      characters: p.characters,
      items: p.items,
      graveyard: p.graveyard,
      playedCardNamesThisTurn: p.playedCardNamesThisTurn,
      playedCardNamesAllGame: p.playedCardNamesAllGame,
      freeSummonUsed: p.freeSummonUsed,
      hpAllowanceRemaining: p.hpAllowanceRemaining,
      cannotDrawMainThisTurn: p.cannotDrawMainThisTurn,
      cannotSummonThisTurn: p.cannotSummonThisTurn,
      cannotAttackThisTurn: p.cannotAttackThisTurn,
      cannotUseMovesThisTurn: p.cannotUseMovesThisTurn,
      strategistCharZone: p.strategistCharZone,
      trappedCharZones: p.trappedCharZones,
      keysPlayedThisRound: p.keysPlayedThisRound,
      keysLockedUntilTurn: p.keysLockedUntilTurn,
      mulliganDone: p.mulliganDone,
      handRevealedToOpponent: p.handRevealedToOpponent,
      allowSpectatorHand: Boolean(p.allowSpectatorHand),
    };
  };

  return {
    roomCode: state.roomCode,
    mode: state.mode,
    viewerRole: isSpectator ? "spectator" : "player",
    viewerSeat: resolvedSeat,
    spectatorCount,
    phase: state.phase,
    turnNumber: state.turnNumber,
    activeSeat: state.activeSeat,
    firstPlayerSeat: state.firstPlayerSeat,
    starterChooserSeat: state.starterChooserSeat,
    attributePickerSeat: state.attributePickerSeat,
    prioritySeat: state.prioritySeat,
    drawStepCompleted: state.drawStepCompleted ?? true,
    lastEventLabel: state.lastEventLabel ?? null,
    consecutivePasses: state.consecutivePasses,
    pendingPhaseAdvance: state.pendingPhaseAdvance,
    chain: state.chain,
    players: [toPublic(state.players[0]), toPublic(state.players[1])],
    winner: state.winner,
    winReason: state.winReason,
    matchScore: state.matchScore,
    bestOf: state.bestOf,
    peek: !isSpectator && state.peek && state.peek.viewer === resolvedSeat ? state.peek : null,
    pendingChoice:
      !isSpectator && state.pendingChoice && state.pendingChoice.seat === resolvedSeat
        ? state.pendingChoice
        : null,
    pendingChoiceWaiting:
      state.pendingChoice && (isSpectator || state.pendingChoice.seat !== resolvedSeat)
        ? {
            id: state.pendingChoice.id,
            seat: state.pendingChoice.seat,
            title: state.pendingChoice.title,
            cardId: state.pendingChoice.cardId,
          }
        : null,
    log: state.log,
    seq: state.seq,
  };
}
