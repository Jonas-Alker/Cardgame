export type Attribute =
  | "Feuer"
  | "Eis"
  | "Wind"
  | "Metall"
  | "Wasser"
  | "Licht"
  | "Dunkel"
  | "Normal"
  | "Kampf"
  | "Gift"
  | "Blitz"
  | "Erde";

export type DeckType = "M" | "A";
export type ItemType = "Normal" | "Quick" | "Equip" | "Perma";
export type PlayerSeat = 0 | 1;

export type StatusEffect =
  | "Vereisung"
  | "Vergiftung"
  | "Verbrennung"
  | "Schlaf"
  | "Gesperrt"
  | "Unangreifbar"
  | "Unbesiegbar"
  | "Unzerstörbar"
  | "Unaufhaltbar"
  | "Unberührt";

export const NEGATIVE_STATUSES: StatusEffect[] = [
  "Vereisung",
  "Vergiftung",
  "Verbrennung",
  "Schlaf",
  "Gesperrt",
];

export const POSITIVE_STATUSES: StatusEffect[] = [
  "Unangreifbar",
  "Unbesiegbar",
  "Unzerstörbar",
  "Unaufhaltbar",
  "Unberührt",
];

export const ALL_STATUSES: StatusEffect[] = [...NEGATIVE_STATUSES, ...POSITIVE_STATUSES];

export const MAGIC_ATTRIBUTES: Attribute[] = [
  "Feuer",
  "Eis",
  "Wind",
  "Wasser",
  "Licht",
  "Dunkel",
  "Gift",
  "Blitz",
  "Erde",
];

export const ALL_ATTRIBUTES: Attribute[] = [
  "Feuer",
  "Eis",
  "Wind",
  "Metall",
  "Wasser",
  "Licht",
  "Dunkel",
  "Normal",
  "Kampf",
  "Gift",
  "Blitz",
  "Erde",
];

export interface CharacterMove {
  name: string;
  description: string;
  raw: string;
  isAttack: boolean;
  damage: number | null;
  damageFormula: string | null;
  aoeLevel: number;
  multiHit: number;
  unstoppable: boolean;
  incurable: boolean;
  hitsAllEnemies: boolean;
  hitsOpposite: boolean;
  statusEffects: StatusEffect[];
}

export interface CharacterAbility {
  name: string;
  description: string;
  raw: string;
  likelyPassive: boolean;
}

export interface CharacterCard {
  id: string;
  kind: "character";
  deck: "M";
  name: string;
  anime: string;
  attribute: Attribute;
  secondaryAttributes: Attribute[];
  hp: number;
  ability: CharacterAbility;
  moves: CharacterMove[];
  maxCopies: number;
}

export interface ItemCard {
  id: string;
  kind: "item";
  itemType: ItemType;
  deck: DeckType;
  name: string;
  artRef: string;
  effect: string;
  conditionalQuickAnime: string | null;
  maxCopies: number;
}

export type CardDefinition = CharacterCard | ItemCard;

export interface GlossaryEntry {
  term: string;
  meaning: string;
}

export interface BanlistEntry {
  name: string;
  cardType: string;
  maxCopies: number;
  reason: string;
}

export interface DeckList {
  id: string;
  name: string;
  mainDeck: string[]; // cardIds (40-60)
  equipDeck: string[]; // cardIds (20-30)
}

export interface DeckValidationResult {
  valid: boolean;
  errors: string[];
  mainCount: number;
  equipCount: number;
}

export interface CardInstance {
  instanceId: string;
  cardId: string;
  owner: PlayerSeat;
}

export type TimedEffectKind =
  | "VALKYRIE_DRESS"
  | "MASTEMA_DOOM"
  | "SAKURA_REGEN"
  | "DEKU_FULL_COWL"
  | "NEST_SHIELD"
  | "BLOCK_FIRST_MAGIC"
  | "ROBIN_DODGE"
  | "KURAPIKA_SCARLET_BONUS"
  | "SANJI_SKYWALK"
  | "CHARMY_BANQUET_BONUS"
  | "PROTECT_AOE1"
  | "PROTECT_ITEMS"
  | "SCHLACHTRUF"
  | "TEMP_ATTRIBUTE"
  | "NO_ATTACK";

export interface TimedCharEffect {
  kind: TimedEffectKind;
  expiresAfterTurn: number; // expires when turnNumber > expiresAfterTurn
  value?: number;
  attribute?: Attribute;
  sourceInstanceId?: string;
}

export type StarDressForm =
  | "Aquarius"
  | "Taurus"
  | "Virgo"
  | "Sagittarius"
  | "Leo"
  | "Aries";

export interface RecordedMove {
  cardId: string;
  cardName: string;
  moveIndex: number;
  move: CharacterMove;
  attribute: Attribute;
  sourceInstanceId: string;
  sourceSeat: PlayerSeat;
  usedTurn: number;
}

export interface BoardCharacter {
  instanceId: string;
  cardId: string;
  owner: PlayerSeat;
  currentHp: number;
  maxHp: number;
  shields: number;
  counters: number;
  samehadaCounters: number;
  orakelHits: number;
  poisonTurns: number;
  statuses: StatusEffect[];
  incurableStatuses: StatusEffect[];
  statusExpiries: Partial<Record<StatusEffect, number>>;
  lockedByInstanceId: string | null;
  kurapikaAttribute: Attribute | null;
  gonChargedTurn: number | null;
  starDressForm: StarDressForm | null;
  extraMoves: CharacterMove[];
  lockedMoveIndices: number[];
  stolenFromInstanceId: string | null;
  geassUsedTargets: string[];
  hidanLastAttackedId: string | null;
  cursedByHidanId: string | null;
  uravityTouchedTurn: number | null;
  damageTakenThisRound: number;
  damageTakenLastRound: number;
  crazySlotsMultiplier: number | null;
  bountyMarked: boolean;
  cannotDirectAttack: boolean;
  cannotPayHp: boolean;
  sasukeAmaterasuUsed: boolean;
  sasukeMoveBurnUsedRound: number;
  takemichiUsedRound: number;
  abilityUsed: boolean;
  abilityDisabled: boolean;
  abilityDisabledUntilTurn: number | null;
  magicAttacksBlockedUntilTurn: number | null;
  movesUsedThisTurn: number;
  movedThisTurn: boolean;
  interactedThisTurn: boolean;
  summonedTurn: number;
  equips: CardInstance[];
  extraAttributes: Attribute[];
  overrideAnime: string | null;
  bonusDamage: number;
  timedEffects: TimedCharEffect[];
  notes: string;
}

export interface BoardItem {
  instanceId: string;
  cardId: string;
  owner: PlayerSeat;
  itemType: ItemType;
  counters: number;
  interactedThisTurn: boolean;
  equippedToInstanceId?: string | null;
  stackedCards?: CardInstance[];
  blockedAttribute?: Attribute | null;
  forcedAttribute?: Attribute | null;
}

export type GamePhase =
  | "WAITING"
  | "SETUP_MULLIGAN"
  | "SETUP_STARTER"
  | "SETUP_ATTRIBUTES"
  | "DRAW"
  | "MAIN"
  | "BATTLE"
  | "END"
  | "GAME_OVER";

export interface ChainLink {
  id: string;
  seat: PlayerSeat;
  sourceKind: "item" | "ability" | "move";
  instanceId: string;
  cardId: string;
  cardName: string;
  label: string;
  description: string;
  itemZone?: number;
  charZone?: number;
  moveIndex?: number;
  targetSeat?: PlayerSeat;
  targetZone?: number | "DIRECT";
  gearMode?: "GEAR2" | "GEAR3";
  jajankenMode?: "STEIN" | "PAPIER" | "SCHERE";
  negated: boolean;
  destroyed: boolean;
}

export interface BattleLogEntry {
  id: string;
  timestamp: number;
  turn: number;
  phase: GamePhase;
  seat: PlayerSeat | "SYSTEM";
  message: string;
  kind: "info" | "action" | "combat" | "chain" | "sandbox" | "system";
}

export interface PeekState {
  viewer: PlayerSeat;
  targetSeat: PlayerSeat;
  deck: DeckType;
  cards: CardInstance[];
}

export interface PlayerState {
  seat: PlayerSeat;
  name: string;
  avatar?: string;
  connected: boolean;
  ready: boolean;
  deckName: string;
  deckList: DeckList | null;
  lp: number;
  chosenAttributes: Attribute[];
  mainDeck: CardInstance[];
  equipDeck: CardInstance[];
  handM: CardInstance[];
  handA: CardInstance[];
  characters: (BoardCharacter | null)[]; // 4 zones
  items: (BoardItem | null)[]; // 3 zones
  graveyard: CardInstance[];
  playedCardNamesThisTurn: string[];
  playedCardNamesAllGame: string[];
  kuromeKilledLastRound: CardInstance[];
  kuromeKilledThisRound: CardInstance[];
  roterFadenMillUsedTurn: number;
  freeSummonUsed: boolean;
  hpAllowanceRemaining: number;
  cannotDrawMainThisTurn: boolean;
  cannotSummonThisTurn: boolean;
  cannotAttackThisTurn: boolean;
  cannotUseMovesThisTurn: boolean;
  strategistCharZone: number | null;
  trappedCharZones: number[]; // Fehltritt
  keysPlayedThisRound: number;
  keysLockedUntilTurn: number | null;
  interactedAnyThisTurn: boolean;
  mulliganDone: boolean;
  handRevealedToOpponent: boolean;
  allowSpectatorHand: boolean;
}

export interface ChoiceOption {
  id: string;
  label: string;
  description?: string;
  cardId?: string;
}

export interface PendingChoice {
  id: string;
  seat: PlayerSeat;
  title: string;
  subtitle: string;
  cardId: string;
  kind:
    | "ZEITSPRUNG"
    | "ZEITSPRUNG_HEAL_TARGET"
    | "LUFFY_GEAR"
    | "GON_JAJANKEN"
    | "GON_PAPIER_TARGET"
    | "UMWANDLUNG_ATTR"
    | "DIMENSIONSRISS_ANIME"
    | "KURAPIKA_ATTR"
    | "HAENDLER_MODE"
    | "GAMBLER_GUESS_1"
    | "GAMBLER_CONTINUE"
    | "GAMBLER_GUESS_2"
    | "KAKEGURUI_GUESS"
    | "KAKEGURUI_OPP_ATTR"
    | "WISH_NAME_CARD"
    | "DECK_SEARCH"
    | "GRAVE_SUMMON"
    | "SACRIFICE_OWN_CHAR"
    | "OBSERVATIONSHAKI_ORDER"
    | "AUGE_UM_AUGE_DISCARD"
    | "LUCY_KEY_COST"
    | "STAR_DRESS_AUTO_EQUIP"
    | "CHROLLO_STEAL_MOVE"
    | "GEASS_SELECT_MOVE"
    | "GEASS_SELECT_TARGET"
    | "KOPFGELD_TARGET"
    | "BEFREIUNGSSCHLAG_TRIGGER"
    | "VERSCHROTTEN_TARGET"
    | "HISOKA_STEAL_EQUIP"
    | "MENSCHENMARIONETTE_PICK"
    | "SHINIGAMIAUGEN_DEATHNOTE"
    | "EQUIP_TARGET"
    | "ITEM_TARGET"
    | "GILDENKRIEG_KEEP_ATTR"
    | "BUNTE_TRUPPE_DISCARD"
    | "EINSEITIGER_KAMPF_ATTR"
    | "LEORIO_FAUST_ITEM"
    | "SASUKE_ENTON_MODE"
    | "SASUKE_AMATERASU_TARGET"
    | "SASUKE_MOVE_BURN_SRC"
    | "SASUKE_MOVE_BURN_DST"
    | "ROCK_LEE_TARGET"
    | "TONPA_BOUNCE_TARGET"
    | "GAUCHE_SHIFT_CHAR"
    | "GAUCHE_SHIFT_DEST"
    | "KURAPIKA_SCARLET_TARGET"
    | "TAKEMICHI_PEEK"
    | "GRAY_ICED_SHELL_TARGET"
    | "FRANKY_BOUNCE_TARGET"
    | "MOMOBAMI_SWAP_HAND"
    | "PICK_SUMMON_ZONE";
  options: ChoiceOption[];
  allowTextInput?: boolean;
  context?: Record<string, unknown>;
}

export interface PendingChoiceSummary {
  id: string;
  seat: PlayerSeat;
  title: string;
  cardId: string;
}

export interface GameState {
  roomCode: string;
  mode: "online" | "hotseat";
  phase: GamePhase;
  turnNumber: number; // 1-indexed; two turns = 1 round
  activeSeat: PlayerSeat;
  firstPlayerSeat: PlayerSeat;
  starterChooserSeat: PlayerSeat;
  attributePickerSeat: PlayerSeat;
  prioritySeat: PlayerSeat | null;
  drawStepCompleted: boolean;
  lastEventLabel: string | null;
  consecutivePasses: number;
  pendingPhaseAdvance: GamePhase | null;
  chain: ChainLink[];
  players: [PlayerState, PlayerState];
  winner: PlayerSeat | null;
  winReason: string | null;
  matchScore: [number, number];
  bestOf: 1 | 3;
  lastLoserSeat: PlayerSeat | null;
  recentMoves: RecordedMove[];
  peek: PeekState | null;
  pendingChoice: PendingChoice | null;
  log: BattleLogEntry[];
  seq: number;
}

// Client view hides opponent's private hand/decks unless revealed
export interface PlayerPublicView {
  seat: PlayerSeat;
  name: string;
  avatar?: string;
  connected: boolean;
  ready: boolean;
  deckName: string;
  lp: number;
  chosenAttributes: Attribute[];
  mainDeckCount: number;
  equipDeckCount: number;
  mainDeck: CardInstance[] | null; // only populated when searching/own or hidden as null
  equipDeck: CardInstance[] | null;
  handMCount: number;
  handACount: number;
  handM: CardInstance[] | null; // null for opponent unless handRevealedToOpponent
  handA: CardInstance[] | null;
  characters: (BoardCharacter | null)[];
  items: (BoardItem | null)[];
  graveyard: CardInstance[];
  playedCardNamesThisTurn: string[];
  playedCardNamesAllGame: string[];
  freeSummonUsed: boolean;
  hpAllowanceRemaining: number;
  cannotDrawMainThisTurn: boolean;
  cannotSummonThisTurn: boolean;
  cannotAttackThisTurn: boolean;
  cannotUseMovesThisTurn: boolean;
  strategistCharZone: number | null;
  trappedCharZones: number[];
  keysPlayedThisRound: number;
  keysLockedUntilTurn: number | null;
  mulliganDone: boolean;
  handRevealedToOpponent: boolean;
  allowSpectatorHand: boolean;
}

export interface ClientGameView {
  roomCode: string;
  mode: "online" | "hotseat";
  viewerRole: "player" | "spectator";
  viewerSeat: PlayerSeat;
  spectatorCount: number;
  phase: GamePhase;
  turnNumber: number;
  activeSeat: PlayerSeat;
  firstPlayerSeat: PlayerSeat;
  starterChooserSeat: PlayerSeat;
  attributePickerSeat: PlayerSeat;
  prioritySeat: PlayerSeat | null;
  drawStepCompleted: boolean;
  lastEventLabel: string | null;
  consecutivePasses: number;
  pendingPhaseAdvance: GamePhase | null;
  chain: ChainLink[];
  players: [PlayerPublicView, PlayerPublicView];
  winner: PlayerSeat | null;
  winReason: string | null;
  matchScore: [number, number];
  bestOf: 1 | 3;
  peek: PeekState | null;
  pendingChoice: PendingChoice | null; // full options only for choosing seat
  pendingChoiceWaiting: PendingChoiceSummary | null; // shown to opponent while waiting
  log: BattleLogEntry[];
  seq: number;
}

export type GameAction =
  | { type: "SET_DECK"; deck: DeckList; playerName?: string; avatar?: string }
  | { type: "SET_READY"; ready: boolean }
  | { type: "SET_SPECTATOR_HAND"; allow: boolean }
  | { type: "MULLIGAN"; keep: boolean }
  | { type: "CHOOSE_STARTER"; firstSeat: PlayerSeat }
  | { type: "PICK_ATTRIBUTES"; attributes: [Attribute, Attribute] }
  | { type: "DRAW_PHASE_CARDS" }
  | { type: "ADVANCE_PHASE"; targetPhase: "MAIN" | "BATTLE" | "END" }
  | { type: "PASS_PRIORITY" }
  | {
      type: "SUMMON_CHARACTER";
      instanceId: string;
      zoneIndex: number;
      useFreeSummon: boolean;
      hpPayments?: { zoneIndex: number; amount: number }[];
    }
  | {
      type: "PLAY_ITEM";
      instanceId: string;
      fromHand: DeckType;
      itemZone?: number;
      equipTargetZone?: number;
      targetSeat?: PlayerSeat;
      targetZone?: number;
    }
  | {
      type: "ACTIVATE_ABILITY";
      charZone: number;
      targetSeat?: PlayerSeat;
      targetZone?: number;
    }
  | {
      type: "USE_MOVE";
      charZone: number;
      moveIndex: number;
      targetSeat: PlayerSeat;
      targetZone: number | "DIRECT";
    }
  | { type: "DISCARD_END_PHASE"; instanceId: string }
  | { type: "RESOLVE_CHOICE"; choiceId: string; optionId: string; textInput?: string }
  | { type: "START_REMATCH" }
  // Hybrid Sandbox Actions (for complex edge-case cards)
  | { type: "SANDBOX_ADJUST_HP"; targetSeat: PlayerSeat; charZone: number; delta: number }
  | { type: "SANDBOX_ADJUST_LP"; targetSeat: PlayerSeat; delta: number }
  | {
      type: "SANDBOX_TOGGLE_STATUS";
      targetSeat: PlayerSeat;
      charZone: number;
      status: StatusEffect;
      incurable?: boolean;
    }
  | {
      type: "SANDBOX_ADJUST_COUNTER";
      targetSeat: PlayerSeat;
      charZone: number;
      field: "counters" | "shields" | "bonusDamage";
      delta: number;
    }
  | { type: "SANDBOX_SET_NOTE"; targetSeat: PlayerSeat; charZone: number; note: string }
  | { type: "SANDBOX_DRAW"; deck: DeckType; ignoreLimit?: boolean }
  | {
      type: "SANDBOX_DESTROY";
      targetSeat: PlayerSeat;
      zoneKind: "character" | "item" | "equip";
      zoneIndex: number;
      equipIndex?: number;
    }
  | {
      type: "SANDBOX_BOUNCE";
      targetSeat: PlayerSeat;
      zoneKind: "character" | "item";
      zoneIndex: number;
    }
  | { type: "SANDBOX_ANNIHILATE"; cardName: string }
  | {
      type: "SANDBOX_SEARCH_DECK";
      deck: DeckType;
      instanceId: string;
      destination: "hand" | "graveyard" | "field";
      zoneIndex?: number;
    }
  | {
      type: "SANDBOX_MOVE_FROM_GRAVE";
      sourceSeat: PlayerSeat;
      instanceId: string;
      destination: "hand" | "field" | "deck";
      zoneIndex?: number;
    }
  | {
      type: "SANDBOX_SWAP_ZONES";
      targetSeat: PlayerSeat;
      zoneKind: "character" | "item";
      fromIndex: number;
      toIndex: number;
    }
  | { type: "SANDBOX_PEEK_TOP"; targetSeat: PlayerSeat; deck: DeckType; count: number }
  | { type: "SANDBOX_CLOSE_PEEK"; shuffleAfter?: boolean }
  | { type: "SANDBOX_TOGGLE_REVEAL_HAND"; targetSeat: PlayerSeat }
  | { type: "SANDBOX_ROLL_DIE"; sides: 6 | 9 }
  | { type: "SANDBOX_FLIP_COIN" }
  | { type: "SANDBOX_RESET_ABILITY"; targetSeat: PlayerSeat; charZone: number }
  | { type: "SANDBOX_DISABLE_ABILITY"; targetSeat: PlayerSeat; charZone: number; disabled: boolean }
  | { type: "SANDBOX_DISCARD_HAND"; fromHand: DeckType; instanceId: string }
  | { type: "SANDBOX_MILL"; deck: DeckType; count: number }
  | { type: "SANDBOX_NEGATE_CHAIN_TOP" };
