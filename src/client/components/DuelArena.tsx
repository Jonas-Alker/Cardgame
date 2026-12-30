import {
  BookOpen,
  Bug,
  Check,
  Coins,
  Copy,
  Dices,
  Eye,
  Heart,
  LogOut,
  RefreshCw,
  ScrollText,
  Search,
  Shield,
  Sparkles,
  Swords,
  Volume2,
  VolumeX,
  Wrench,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState, type DragEvent } from "react";
import { ALL_CARDS, getCard, getCharacterCard, getItemCard } from "../../shared/cards";
import {
  canCharacterAttackDirect,
  getCharacterMoves,
  isCharacterAbilityManuallyActivatable,
  isItemQuickNow,
} from "../../shared/engine";
import {
  ALL_ATTRIBUTES,
  ALL_STATUSES,
  type Attribute,
  type BoardCharacter,
  type CardInstance,
  type ClientGameView,
  type DeckList,
  type DeckType,
  type GameAction,
  type PlayerSeat,
  type StatusEffect,
} from "../../shared/types";
import { ATTRIBUTE_STYLE, ITEM_STYLE, statusBadgeClass } from "../lib/theme";
import { apiUrl, shareRoomUrl, type LanStatus } from "../lib/api";
import {
  getSoundVolume,
  isSoundEnabled,
  playSound,
  setSoundEnabled,
  setSoundVolume,
} from "../lib/sound";
import { getInstalledCardArtUrl } from "../../shared/installed-art";
import { getTutorialCoach } from "../lib/tutorial";
import { CardDetailPanel, CardTile, DrawPileCard, HiddenHandCardBack } from "./CardVisual";
import { PlayerAvatar } from "./PlayerAvatar";

interface DuelArenaProps {
  view: ClientGameView;
  decks: DeckList[];
  activeDeck: DeckList;
  playerName: string;
  playerAvatar?: string;
  lanStatus?: LanStatus | null;
  tutorialMode?: boolean;
  onRestartTutorial?: () => void;
  onOpenDeckBuilderTour?: () => void;
  error: string | null;
  onAction: (action: GameAction, explicitSeat?: PlayerSeat) => void;
  onSwitchHotseatSeat: (seat: PlayerSeat) => void;
  onOpenRuleset: () => void;
  onLeave: () => void;
}

type PendingIntent =
  | null
  | {
      kind: "SUMMON";
      instanceId: string;
      cardId: string;
      useFreeSummon: boolean;
      hpPayments: Record<number, number>;
    }
  | {
      kind: "PLAY_ITEM";
      instanceId: string;
      cardId: string;
      fromHand: DeckType;
      needsTarget: "equip" | "any" | "none";
    }
  | {
      kind: "USE_MOVE";
      charZone: number;
      moveIndex: number;
    }
  | {
      kind: "SWAP_CHAR";
      targetSeat: PlayerSeat;
      fromIndex: number;
    };

export function DuelArena({
  view,
  decks,
  activeDeck,
  playerName,
  playerAvatar,
  lanStatus,
  tutorialMode = false,
  onRestartTutorial,
  onOpenDeckBuilderTour,
  error,
  onAction,
  onSwitchHotseatSeat,
  onOpenRuleset,
  onLeave,
}: DuelArenaProps) {
  const [tutorialMinimized, setTutorialMinimized] = useState(false);
  const [showTutorialIntro, setShowTutorialIntro] = useState(tutorialMode);
  const mySeat = view.viewerSeat;
  const oppSeat: PlayerSeat = mySeat === 0 ? 1 : 0;
  const me = view.players[mySeat];
  const opp = view.players[oppSeat];

  const [copied, setCopied] = useState(false);
  const [sidebarTab, setSidebarTab] = useState<"inspect" | "log" | "zones">("inspect");
  const [inspectedCardId, setInspectedCardId] = useState<string | null>(null);
  const [selectedBoardChar, setSelectedBoardChar] = useState<{ seat: PlayerSeat; zone: number } | null>(null);
  const [pending, setPending] = useState<PendingIntent>(null);
  const [pickedAttrs, setPickedAttrs] = useState<Attribute[]>([]);
  const tutorialCoach = tutorialMode
    ? getTutorialCoach(view, {
        pendingKind: pending?.kind ?? null,
        pendingCardId: pending && "cardId" in pending ? pending.cardId : null,
        selectedBoardChar,
        pickedAttrs,
      })
    : null;
  const th = tutorialMode && !showTutorialIntro ? tutorialCoach?.highlight : undefined;
  const tutorialGuided = tutorialMode && !showTutorialIntro && !!tutorialCoach && !tutorialCoach.completed;
  const glowBtn = "ring-2 ring-amber-300 shadow-[0_0_20px_rgba(251,191,36,0.65)] animate-pulse";
  const glowZone = "border-amber-300 bg-amber-500/20 ring-2 ring-amber-300 shadow-[0_0_18px_rgba(251,191,36,0.55)]";
  const [noteInput, setNoteInput] = useState("");
  const [deckSearchTab, setDeckSearchTab] = useState<"M" | "A" | "G0" | "G1">("M");
  const [deckSearchQuery, setDeckSearchQuery] = useState("");
  const [annihilateName, setAnnihilateName] = useState("");
  const [choiceTextInput, setChoiceTextInput] = useState("");
  const [showSandboxBar, setShowSandboxBar] = useState(false);
  const [autoPassMode, setAutoPassMode] = useState<"smart" | "always" | "off">("smart");
  const [soundOn, setSoundOn] = useState(() => isSoundEnabled());
  const [soundVol, setSoundVol] = useState(() => getSoundVolume());
  const [draggingCard, setDraggingCard] = useState<{
    instanceId: string;
    cardId: string;
    fromHand: DeckType;
    kind: "character" | "equip" | "item";
  } | null>(null);
  const [dragOverKey, setDragOverKey] = useState<string | null>(null);
  const [uiHint, setUiHint] = useState<string | null>(null);
  const hintTimerRef = useRef<number | null>(null);
  const [bugModalOpen, setBugModalOpen] = useState(false);
  const [bugDesc, setBugDesc] = useState("");
  const [bugSubmitting, setBugSubmitting] = useState(false);
  const [bugSubmittedId, setBugSubmittedId] = useState<string | null>(null);
  const [bugError, setBugError] = useState<string | null>(null);
  const [bugCopied, setBugCopied] = useState(false);

  function flashHint(msg: string) {
    setUiHint(msg);
    if (hintTimerRef.current) window.clearTimeout(hintTimerRef.current);
    hintTimerRef.current = window.setTimeout(() => setUiHint(null), 5000);
  }

  function findEquippedCharName(seat: PlayerSeat, equippedToInstanceId?: string | null): string | null {
    if (!equippedToInstanceId) return null;
    for (const s of [seat, (seat === 0 ? 1 : 0) as PlayerSeat]) {
      const found = view.players[s].characters.find((c) => c && c.instanceId === equippedToInstanceId);
      if (found) return getCard(found.cardId).name;
    }
    return null;
  }

  async function submitBugReport() {
    if (!bugDesc.trim()) return;
    setBugSubmitting(true);
    setBugError(null);
    try {
      const res = await fetch(apiUrl("/api/bug-reports"), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          roomCode: view.roomCode,
          reporterName: playerName || me.name,
          description: bugDesc.trim(),
          turnNumber: view.turnNumber,
          phase: view.phase,
          log: view.log,
          stateSnapshot: {
            roomCode: view.roomCode,
            mode: view.mode,
            phase: view.phase,
            turnNumber: view.turnNumber,
            activeSeat: view.activeSeat,
            prioritySeat: view.prioritySeat,
            lastEventLabel: view.lastEventLabel,
            chain: view.chain,
            players: view.players.map((p) => ({
              seat: p.seat,
              name: p.name,
              lp: p.lp,
              chosenAttributes: p.chosenAttributes,
              characters: p.characters,
              items: p.items,
              graveyardCount: p.graveyard.length,
            })),
          },
        }),
      });
      const data = (await res.json()) as { ok?: boolean; id?: string; error?: string };
      if (!res.ok || !data.ok) {
        setBugError(data.error || "Speichern fehlgeschlagen – du kannst den Report aber unten kopieren.");
      } else {
        setBugSubmittedId(data.id || "GESPEICHERT");
        setBugDesc("");
      }
    } catch {
      setBugError("Server nicht erreichbar – nutze „Report + Log kopieren“.");
    } finally {
      setBugSubmitting(false);
    }
  }

  function copyBugReportPayload() {
    const text = [
      `=== BUG REPORT (Raum ${view.roomCode}, Zug ${view.turnNumber}, Phase ${view.phase}) ===`,
      `Spieler: ${playerName || me.name}`,
      `Beschreibung: ${bugDesc.trim() || "(keine)"}`,
      ``,
      `--- SPIELVERLAUF (${view.log.length} Einträge) ---`,
      ...view.log.map((l) => `[Z${l.turn} ${l.phase}] ${l.message}`),
    ].join("\n");
    navigator.clipboard?.writeText(text).catch(() => {});
    setBugCopied(true);
    setTimeout(() => setBugCopied(false), 2000);
  }

  const selectedCharObj: BoardCharacter | null = selectedBoardChar
    ? view.players[selectedBoardChar.seat].characters[selectedBoardChar.zone]
    : null;

  const activeInspectedCard = useMemo(() => {
    const id = selectedCharObj?.cardId ?? inspectedCardId;
    if (!id) return null;
    try {
      return getCard(id);
    } catch {
      return null;
    }
  }, [selectedCharObj, inspectedCardId]);

  const isSpectator = view.viewerRole === "spectator";
  const isMyTurn = !isSpectator && view.activeSeat === mySeat;
  const hasPriority = !isSpectator && view.prioritySeat === mySeat;
  const needsMyDraw = !isSpectator && view.phase === "DRAW" && isMyTurn && !view.drawStepCompleted && hasPriority;
  const mustDiscardEnd = !isSpectator && view.phase === "END" && isMyTurn && (me.handM?.length ?? 0) > 5;

  const hasPlayableReaction = useMemo(() => {
    if (isSpectator) return false;
    const mePlayerLike = {
      ...me,
      deckList: null,
      mainDeck: [],
      equipDeck: [],
      handM: [],
      handA: [],
      kuromeKilledLastRound: [],
      kuromeKilledThisRound: [],
      roterFadenMillUsedTurn: -1,
      interactedAnyThisTurn: false,
    };
    const handAll = [...(me.handM ?? []), ...(me.handA ?? [])];
    const hasQuickCard = handAll.some((inst) => {
      const c = getCard(inst.cardId);
      return c.kind === "item" && isItemQuickNow(mePlayerLike, inst.cardId);
    });
    if (hasQuickCard) return true;

    const shutdownActive =
      view.players[0].items.some((it) => it && getCard(it.cardId).name === "Shutdown") ||
      view.players[1].items.some((it) => it && getCard(it.cardId).name === "Shutdown");
    if (shutdownActive) return false;

    const blockedByOmote = view.chain.some(
      (l) =>
        l.sourceKind === "move" &&
        l.seat !== mySeat &&
        l.cardName === "Rock Lee" &&
        l.label.includes("Omote Renge") &&
        !l.negated &&
        !l.destroyed
    );
    if (blockedByOmote) return false;

    const currentRound = Math.ceil(Math.max(1, view.turnNumber) / 2);
    return me.characters.some((ch) => {
      if (!ch || ch.abilityDisabled) return false;
      const card = getCharacterCard(ch.cardId);
      if (!card || !isCharacterAbilityManuallyActivatable(card)) return false;
      if (card.name === "Bakugo" || card.name === "Rock Lee") return false;
      if (card.name === "Sasuke") {
        return !ch.sasukeAmaterasuUsed || ch.sasukeMoveBurnUsedRound !== currentRound;
      }
      if (card.name === "Takemichi") return ch.takemichiUsedRound !== currentRound;
      if (card.name === "Franky") return ch.counters > 0 && !ch.interactedThisTurn;
      return (
        !ch.abilityUsed ||
        (card.name === "Chrollo" &&
          ch.equips.some((e) => getCard(e.cardId).name === "Lesezeichen") &&
          ch.extraMoves.length < 2)
      );
    });
  }, [isSpectator, me, mySeat, view.players, view.chain, view.turnNumber]);

  // Smart Auto-Pass (default): auto-passes reaction windows when player has NO playable Quick-Item or ready active ability
  useEffect(() => {
    if (autoPassMode === "off") return;
    if (!hasPriority || needsMyDraw || view.pendingChoice !== null || view.winner !== null) return;
    const isReactionOnly =
      !isMyTurn || (view.chain.length > 0 && view.consecutivePasses >= 1);
    if (!isReactionOnly) return;
    if (autoPassMode === "smart" && hasPlayableReaction) return;
    const t = window.setTimeout(() => {
      onAction({ type: "PASS_PRIORITY" });
    }, 160);
    return () => window.clearTimeout(t);
  }, [
    autoPassMode,
    hasPlayableReaction,
    hasPriority,
    needsMyDraw,
    isMyTurn,
    view.chain.length,
    view.consecutivePasses,
    view.pendingChoice,
    view.winner,
    view.seq,
    onAction,
  ]);

  // Automatic Web Audio SFX synced to game events (works for both own & opponent actions!)
  const prevLogLenRef = useRef<number>(view.log.length);
  const prevPhaseRef = useRef(view.phase);
  const prevWinnerRef = useRef(view.winner);
  const prevChoiceIdRef = useRef<string | null>(view.pendingChoice?.id ?? null);
  const prevPriorityRef = useRef(view.prioritySeat);

  useEffect(() => {
    // 1. Victory / Defeat fanfare
    if (view.winner !== null && prevWinnerRef.current === null) {
      playSound(view.winner === mySeat ? "victory" : "defeat");
      prevWinnerRef.current = view.winner;
      prevLogLenRef.current = view.log.length;
      prevPhaseRef.current = view.phase;
      return;
    }
    prevWinnerRef.current = view.winner;

    // 2. Inspect new battle log entries to pick the most impactful sound
    let playedEventSound = false;
    if (view.log.length > prevLogLenRef.current) {
      const fresh = view.log.slice(prevLogLenRef.current);
      const joined = fresh.map((e) => e.message).join(" | ");
      if (joined.includes("verliert") && joined.includes("LP")) {
        playSound("lpLoss");
        playedEventSound = true;
      } else if (joined.includes("wurde zerstört") || joined.includes("zerstört")) {
        playSound("destroy");
        playedEventSound = true;
      } else if (joined.includes("erleidet") || joined.includes("⚔️")) {
        playSound("attackHit");
        playedEventSound = true;
      } else if (joined.includes("Kettenglied")) {
        playSound("chainLink", Math.max(1, view.chain.length));
        playedEventSound = true;
      } else if (joined.includes("rüstet")) {
        playSound("equip");
        playedEventSound = true;
      } else if (joined.includes("beschwört")) {
        playSound("summon");
        playedEventSound = true;
      } else if (joined.includes("heilt") || joined.includes("geheilt") || joined.includes("Schild")) {
        playSound("heal");
        playedEventSound = true;
      } else if (joined.includes("würfelt") || joined.includes("Münze") || joined.includes("Münzwurf")) {
        playSound("diceCoin");
        playedEventSound = true;
      } else if (joined.includes("zieht") || joined.includes("gezogen") || joined.includes("Mulligan")) {
        playSound("cardDraw");
        playedEventSound = true;
      } else if (joined.includes("aktiviert")) {
        playSound("itemPlay");
        playedEventSound = true;
      }
    }
    prevLogLenRef.current = view.log.length;

    // 3. Interactive choice modal opened
    const curChoiceId = view.pendingChoice?.id ?? null;
    if (curChoiceId && curChoiceId !== prevChoiceIdRef.current) {
      playSound("choiceOpen");
      playedEventSound = true;
    }
    prevChoiceIdRef.current = curChoiceId;

    // 4. Phase transition or priority shift to me
    if (!playedEventSound && view.phase !== prevPhaseRef.current) {
      if (view.phase === "MAIN" || view.phase === "BATTLE" || view.phase === "END" || view.phase === "DRAW") {
        playSound(view.prioritySeat === mySeat ? "yourTurn" : "phaseChange");
      }
    } else if (!playedEventSound && view.prioritySeat === mySeat && prevPriorityRef.current !== mySeat && view.mode === "online") {
      playSound("yourTurn");
    }
    prevPhaseRef.current = view.phase;
    prevPriorityRef.current = view.prioritySeat;
  }, [view.log, view.phase, view.winner, view.pendingChoice?.id, view.prioritySeat, view.chain.length, view.mode, mySeat]);

  useEffect(() => {
    if (error || uiHint) {
      playSound("error");
    }
  }, [error, uiHint]);

  function copyRoomLink() {
    const lanOrigin = lanStatus?.running && lanStatus.primaryUrl ? lanStatus.primaryUrl : null;
    const shareUrl = shareRoomUrl(view.roomCode, lanOrigin);
    navigator.clipboard?.writeText(shareUrl).catch(() => {});
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  }

  function checkCanPlayHandCard(inst: CardInstance): { ok: boolean; reason?: string } {
    const card = getCard(inst.cardId);
    if (tutorialGuided && th) {
      if (th.handCardId && inst.cardId !== th.handCardId) {
        return {
          ok: false,
          reason: `Im Tutorial spielen wir jetzt zuerst „${getCard(th.handCardId).name}“ (gold markiert)!`,
        };
      }
      if (
        !th.handCardId &&
        (th.button === "ability_btn" ||
          th.button === "phase_battle" ||
          th.button === "phase_end" ||
          th.button === "pass_priority" ||
          th.button === "draw_pile" ||
          (view.phase === "MAIN" && th.myCharZone !== undefined))
      ) {
        return {
          ok: false,
          reason: `Folge im Tutorial zuerst dem gold markierten Schritt!`,
        };
      }
    }
    if (view.phase === "DRAW") {
      if (!view.drawStepCompleted) {
        return {
          ok: false,
          reason: `Ziehe zuerst deine Karte(n) – klicke auf dein leuchtendes Deck oder rechts auf „Karten ziehen“!`,
        };
      }
      if (card.kind === "item") {
        const quick = isItemQuickNow(
          {
            ...me,
            deckList: null,
            mainDeck: [],
            equipDeck: [],
            handM: [],
            handA: [],
            kuromeKilledLastRound: [],
            kuromeKilledThisRound: [],
            roterFadenMillUsedTurn: -1,
            interactedAnyThisTurn: false,
          },
          inst.cardId
        );
        if (quick && hasPriority) return { ok: true };
      }
      return {
        ok: false,
        reason: `Noch in der Draw-Phase! Erst rechts auf „✓ Weiter → Main-Phase“ klicken.`,
      };
    }
    if (!hasPriority) {
      return { ok: false, reason: `Aktuell hat ${opp.name} Priority – warte auf die Reaktion.` };
    }
    if (card.kind === "character") {
      if (view.phase !== "MAIN" || !isMyTurn || view.chain.length > 0) {
        return {
          ok: false,
          reason: `Charaktere können nur in deiner eigenen Main-Phase (ohne offene Kette) beschworen werden.`,
        };
      }
      return { ok: true };
    }
    const quick = isItemQuickNow(
      {
        ...me,
        deckList: null,
        mainDeck: [],
        equipDeck: [],
        handM: [],
        handA: [],
        kuromeKilledLastRound: [],
        kuromeKilledThisRound: [],
        roterFadenMillUsedTurn: -1,
        interactedAnyThisTurn: false,
      },
      inst.cardId
    );
    const canPlayNow = isMyTurn ? quick || (view.phase === "MAIN" && view.chain.length === 0) : quick;
    if (!canPlayNow) {
      return {
        ok: false,
        reason: isMyTurn
          ? `"${card.name}" (${card.itemType}) kann nur in deiner Main-Phase ohne offene Kette gespielt werden.`
          : `Im gegnerischen Zug können nur Quick-Items gespielt werden.`,
      };
    }
    return { ok: true };
  }

  function handleHandDragStart(e: DragEvent<HTMLButtonElement>, inst: CardInstance, fromHand: DeckType) {
    const card = getCard(inst.cardId);
    const check = checkCanPlayHandCard(inst);
    if (!check.ok && check.reason) {
      flashHint(check.reason);
    }
    e.dataTransfer.effectAllowed = "move";
    e.dataTransfer.setData("text/plain", inst.instanceId);
    playSound("cardPickup");
    setInspectedCardId(inst.cardId);
    setSelectedBoardChar(null);
    setDraggingCard({
      instanceId: inst.instanceId,
      cardId: inst.cardId,
      fromHand,
      kind: card.kind === "character" ? "character" : card.itemType === "Equip" ? "equip" : "item",
    });
  }

  function handleHandDragEnd() {
    setDraggingCard(null);
    setDragOverKey(null);
  }

  function handleDropOnMyCharZone(e: DragEvent, zoneIndex: number) {
    e.preventDefault();
    const dragged = draggingCard;
    setDraggingCard(null);
    setDragOverKey(null);
    if (!dragged) return;

    const inst: CardInstance = { instanceId: dragged.instanceId, cardId: dragged.cardId, owner: mySeat };
    const check = checkCanPlayHandCard(inst);
    if (!check.ok) {
      if (check.reason) flashHint(check.reason);
      return;
    }

    const card = getCard(dragged.cardId);
    const existing = me.characters[zoneIndex];

    if (dragged.kind === "character" && card.kind === "character") {
      if (tutorialGuided && th?.myCharZone !== undefined && zoneIndex !== th.myCharZone) {
        flashHint(`Lege ${card.name} im Tutorial bitte auf die gold markierte Zone ${th.myCharZone + 1}!`);
        return;
      }
      if (existing !== null) {
        flashHint(`Zone ${zoneIndex + 1} ist bereits belegt – ziehe ${card.name} auf eine freie Zone!`);
        return;
      }
      const charAttrs = [card.attribute, ...card.secondaryAttributes];
      const hasAkatsuki = me.items.some((it) => it && getCard(it.cardId).name === "Akatsuki-Versammlung");
      const canFree =
        !me.freeSummonUsed &&
        (charAttrs.some((a) => me.chosenAttributes.includes(a)) ||
          (hasAkatsuki && (card.name === "Kisame" || card.name === "Hidan")));
      const canAllowanceOnly = card.hp <= me.hpAllowanceRemaining;

      // Prefer 60-HP allowance if it covers the character completely (saves Free Summon for bigger chars!)
      if (canAllowanceOnly) {
        setUiHint(null);
        onAction({
          type: "SUMMON_CHARACTER",
          instanceId: dragged.instanceId,
          zoneIndex,
          useFreeSummon: false,
          hpPayments: [],
        });
        return;
      }
      if (canFree) {
        setUiHint(null);
        onAction({
          type: "SUMMON_CHARACTER",
          instanceId: dragged.instanceId,
          zoneIndex,
          useFreeSummon: true,
        });
        return;
      }

      const boardHp = me.characters.reduce((sum, c) => sum + (c && !c.cannotPayHp ? c.currentHp : 0), 0);
      if (me.hpAllowanceRemaining + boardHp >= card.hp) {
        setPending({
          kind: "SUMMON",
          instanceId: dragged.instanceId,
          cardId: dragged.cardId,
          useFreeSummon: false,
          hpPayments: {},
        });
        flashHint(
          `${card.name} kostet ${card.hp} HP (Freibetrag: ${me.hpAllowanceRemaining} HP) – wähle in der Leiste die restlichen HP von deinen Charakteren und klicke Zone ${zoneIndex + 1}!`
        );
      } else {
        flashHint(
          `${card.name} hat ${card.hp} HP (Freibetrag: ${me.hpAllowanceRemaining} HP). ${
            me.freeSummonUsed
              ? "Deine Gratisbeschwörung wurde diesen Zug schon genutzt."
              : `Gratisbeschwörung gilt nur für deine Attribute (${me.chosenAttributes.join(" / ")}) – ${card.name} ist ${card.attribute}.`
          }`
        );
      }
      return;
    }

    if (dragged.kind === "equip") {
      flashHint(`Ziehe Equip "${card.name}" zuerst auf eine freie Item-Zone (1–3) – danach wählst du den Charakter!`);
      return;
    }

    if (dragged.kind === "item" && existing !== null) {
      setUiHint(null);
      onAction({
        type: "PLAY_ITEM",
        instanceId: dragged.instanceId,
        fromHand: dragged.fromHand,
        targetSeat: mySeat,
        targetZone: zoneIndex,
      });
    }
  }

  function handleDropOnMyItemZone(e: DragEvent, itemZone: number) {
    e.preventDefault();
    const dragged = draggingCard;
    setDraggingCard(null);
    setDragOverKey(null);
    if (!dragged) return;

    const inst: CardInstance = { instanceId: dragged.instanceId, cardId: dragged.cardId, owner: mySeat };
    const check = checkCanPlayHandCard(inst);
    if (!check.ok) {
      if (check.reason) flashHint(check.reason);
      return;
    }

    const card = getCard(dragged.cardId);
    if (dragged.kind === "character") {
      flashHint(`Charaktere wie "${card.name}" gehören in eine freie Charakterzone (Zone 1–4)!`);
      return;
    }
    if (tutorialGuided && th?.myItemZone !== undefined && itemZone !== th.myItemZone) {
      flashHint(`Lege ${card.name} im Tutorial bitte auf die gold markierte Item-Zone ${th.myItemZone + 1}!`);
      return;
    }
    const existingItem = me.items[itemZone];
    const canStackZorro =
      existingItem !== null &&
      card.name === "Zorros Schwert" &&
      getCard(existingItem.cardId).name === "Zorros Schwert";
    if (existingItem !== null && !canStackZorro) {
      flashHint(`Item-Zone ${itemZone + 1} ist bereits belegt – ziehe auf eine freie Item-Zone!`);
      return;
    }
    setUiHint(null);
    onAction({
      type: "PLAY_ITEM",
      instanceId: dragged.instanceId,
      fromHand: dragged.fromHand,
      itemZone,
    });
  }

  function handleDropOnOppZone(e: DragEvent, kind: "char" | "item", zoneIndex: number) {
    e.preventDefault();
    const dragged = draggingCard;
    setDraggingCard(null);
    setDragOverKey(null);
    if (!dragged) return;

    if (dragged.kind !== "item") {
      flashHint("Auf gegnerische Karten kannst du nur zielgerichtete Items ziehen!");
      return;
    }
    const inst: CardInstance = { instanceId: dragged.instanceId, cardId: dragged.cardId, owner: mySeat };
    const check = checkCanPlayHandCard(inst);
    if (!check.ok) {
      if (check.reason) flashHint(check.reason);
      return;
    }
    const exists = kind === "char" ? opp.characters[zoneIndex] !== null : opp.items[zoneIndex] !== null;
    if (!exists) return;

    setUiHint(null);
    onAction({
      type: "PLAY_ITEM",
      instanceId: dragged.instanceId,
      fromHand: dragged.fromHand,
      targetSeat: oppSeat,
      targetZone: zoneIndex,
    });
  }

  function handleHandClick(inst: CardInstance, fromHand: DeckType) {
    setSelectedBoardChar(null);
    setInspectedCardId(inst.cardId);
    if (isSpectator) return;

    if (mustDiscardEnd && fromHand === "M") {
      onAction({ type: "DISCARD_END_PHASE", instanceId: inst.instanceId });
      return;
    }

    const check = checkCanPlayHandCard(inst);
    if (!check.ok) {
      if (check.reason) flashHint(check.reason);
      return;
    }
    setUiHint(null);

    const card = getCard(inst.cardId);
    if (card.kind === "character") {
      const charAttrs = [card.attribute, ...card.secondaryAttributes];
      const hasAkatsuki = me.items.some((it) => it && getCard(it.cardId).name === "Akatsuki-Versammlung");
      const canFree =
        !me.freeSummonUsed &&
        (charAttrs.some((a) => me.chosenAttributes.includes(a)) ||
          (hasAkatsuki && (card.name === "Kisame" || card.name === "Hidan")));
      const preferAllowance = card.hp <= me.hpAllowanceRemaining;
      setPending({
        kind: "SUMMON",
        instanceId: inst.instanceId,
        cardId: inst.cardId,
        useFreeSummon: !preferAllowance && canFree,
        hpPayments: {},
      });
      return;
    }

    if (card.itemType === "Equip") {
      setPending({
        kind: "PLAY_ITEM",
        instanceId: inst.instanceId,
        cardId: inst.cardId,
        fromHand,
        needsTarget: "equip",
      });
    } else {
      setPending({
        kind: "PLAY_ITEM",
        instanceId: inst.instanceId,
        cardId: inst.cardId,
        fromHand,
        needsTarget: "any",
      });
    }
  }

  function handleBoardCharClick(seat: PlayerSeat, zone: number) {
    const char = view.players[seat].characters[zone];

    // 1. Summon into empty own zone
    if (pending?.kind === "SUMMON" && seat === mySeat && char === null) {
      if (tutorialGuided && th?.myCharZone !== undefined && zone !== th.myCharZone) {
        flashHint(`Lege die Karte im Tutorial bitte auf die gold markierte Zone ${th.myCharZone + 1}!`);
        return;
      }
      const payments = Object.entries(pending.hpPayments)
        .filter(([, amt]) => amt > 0)
        .map(([z, amount]) => ({ zoneIndex: Number(z), amount }));
      onAction({
        type: "SUMMON_CHARACTER",
        instanceId: pending.instanceId,
        zoneIndex: zone,
        useFreeSummon: pending.useFreeSummon,
        hpPayments: pending.useFreeSummon ? undefined : payments,
      });
      setPending(null);
      return;
    }

    // 2. Equip must be placed on an Item-Zone first (#5)
    if (pending?.kind === "PLAY_ITEM" && pending.needsTarget === "equip") {
      flashHint("Lege Equip-Items zuerst auf eine freie Item-Zone (1–3) – danach wählst du den Charakter!");
      return;
    }

    // 3. Targeted item activation
    if (pending?.kind === "PLAY_ITEM" && pending.needsTarget === "any" && char !== null) {
      onAction({
        type: "PLAY_ITEM",
        instanceId: pending.instanceId,
        fromHand: pending.fromHand,
        targetSeat: seat,
        targetZone: zone,
      });
      setPending(null);
      return;
    }

    // 4. Use Move targeting character
    if (pending?.kind === "USE_MOVE" && char !== null) {
      if (tutorialGuided && th?.oppCharZone !== undefined && (seat !== oppSeat || zone !== th.oppCharZone)) {
        flashHint("Greife im Tutorial bitte den gold markierten Gegner an!");
        return;
      }
      if (
        tutorialGuided &&
        th?.oppCharZone === undefined &&
        th?.myCharZone !== undefined &&
        (seat !== mySeat || zone !== th.myCharZone)
      ) {
        flashHint(`Wähle im Tutorial bitte deinen gold markierten Charakter auf Zone ${th.myCharZone + 1}!`);
        return;
      }
      onAction({
        type: "USE_MOVE",
        charZone: pending.charZone,
        moveIndex: pending.moveIndex,
        targetSeat: seat,
        targetZone: zone,
      });
      setPending(null);
      return;
    }

    // 5. Sandbox swap zones (Room / Mirror Shift)
    if (pending?.kind === "SWAP_CHAR" && seat === pending.targetSeat) {
      onAction({
        type: "SANDBOX_SWAP_ZONES",
        targetSeat: seat,
        zoneKind: "character",
        fromIndex: pending.fromIndex,
        toIndex: zone,
      });
      setPending(null);
      return;
    }

    // Normal inspect / select
    if (char) {
      if (tutorialGuided && th?.myCharZone !== undefined && seat === mySeat && zone !== th.myCharZone) {
        setInspectedCardId(char.cardId);
        flashHint(`Im Tutorial ist jetzt zuerst Zone ${th.myCharZone + 1} dran!`);
        return;
      }
      setSelectedBoardChar({ seat, zone });
      setInspectedCardId(char.cardId);
      setNoteInput(char.notes);
      setSidebarTab("inspect");
    }
  }

  function handleBoardItemClick(seat: PlayerSeat, zone: number) {
    const item = view.players[seat].items[zone];
    if (pending?.kind === "PLAY_ITEM") {
      if (tutorialGuided && th?.myItemZone !== undefined && (seat !== mySeat || zone !== th.myItemZone)) {
        flashHint(`Lege das Item im Tutorial bitte auf die gold markierte Item-Zone ${th.myItemZone + 1}!`);
        return;
      }
      if (pending.needsTarget === "equip" && seat === mySeat) {
        const canStackZorro =
          item !== null &&
          getCard(pending.cardId).name === "Zorros Schwert" &&
          getCard(item.cardId).name === "Zorros Schwert";
        if (item === null || canStackZorro) {
          onAction({
            type: "PLAY_ITEM",
            instanceId: pending.instanceId,
            fromHand: pending.fromHand,
            itemZone: zone,
          });
          setPending(null);
          return;
        }
      }
      if (pending.needsTarget === "any") {
        if (seat === mySeat && item === null) {
          onAction({
            type: "PLAY_ITEM",
            instanceId: pending.instanceId,
            fromHand: pending.fromHand,
            itemZone: zone,
          });
          setPending(null);
          return;
        }
        if (item !== null) {
          onAction({
            type: "PLAY_ITEM",
            instanceId: pending.instanceId,
            fromHand: pending.fromHand,
            targetSeat: seat,
            targetZone: zone,
          });
          setPending(null);
          return;
        }
      }
    }
    if (item) {
      setSelectedBoardChar(null);
      setInspectedCardId(item.cardId);
      setSidebarTab("inspect");
    }
  }

  // Waiting / Lobby Room before Match starts
  if (view.phase === "WAITING") {
    return (
      <div className="min-h-screen flex items-center justify-center p-4">
        <div className="w-full max-w-2xl rounded-2xl border border-slate-800 bg-slate-900/85 p-6 space-y-5 shadow-2xl">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 pb-4">
            <div>
              <div className="text-xs font-semibold uppercase tracking-wider text-indigo-400">
                {view.mode === "hotseat" ? "Solo-Test / Hotseat" : "Online-Lobby"} • Best of {view.bestOf}
                {view.spectatorCount > 0 ? ` • 👁️ ${view.spectatorCount} Zuschauer` : ""}
              </div>
              <h2 className="text-2xl font-black text-white flex items-center gap-2 mt-0.5">
                Raum <span className="font-mono text-sky-400 tracking-widest">{view.roomCode}</span>
                {isSpectator && (
                  <span className="rounded-full bg-sky-500/20 border border-sky-400/50 px-2.5 py-0.5 text-xs font-bold text-sky-200">
                    👁️ Zuschauer
                  </span>
                )}
              </h2>
            </div>
            <div className="flex gap-2">
              {view.mode === "online" && (
                <button
                  onClick={copyRoomLink}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-sky-500/50 bg-sky-500/15 px-3 py-2 text-xs font-semibold text-sky-200 hover:bg-sky-500/25 cursor-pointer"
                >
                  {copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
                  {copied ? "Link kopiert!" : "Einladungslink kopieren"}
                </button>
              )}
              <button
                onClick={onLeave}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-800 px-3 py-2 text-xs font-semibold text-slate-300 hover:bg-slate-700 cursor-pointer"
              >
                <LogOut className="h-4 w-4" /> Verlassen
              </button>
            </div>
          </div>

          {lanStatus?.running && lanStatus.primaryUrl && view.mode === "online" && (
            <div className="rounded-xl border border-amber-500/50 bg-amber-950/35 px-4 py-3 text-xs text-amber-100 space-y-1">
              <div className="font-extrabold text-amber-300">🏠 LAN-Host aktiv (im selben WLAN/LAN spielbar)</div>
              <div>
                PC-App Host-IP:{" "}
                <code className="rounded bg-slate-950 px-1.5 py-0.5 font-mono font-bold text-white">
                  {lanStatus.primaryUrl.replace(/^http:\/\//, "")}
                </code>{" "}
                • Raumcode: <code className="rounded bg-slate-950 px-1.5 py-0.5 font-mono font-bold text-sky-300">{view.roomCode}</code>
              </div>
              <div className="text-[11px] text-amber-200/80">
                Browser-Direktlink für Freunde ohne .exe:{" "}
                <code className="font-mono text-white">{`${lanStatus.primaryUrl}/?room=${view.roomCode}`}</code>
              </div>
            </div>
          )}

          {error && (
            <div className="rounded-xl border border-rose-500/50 bg-rose-950/60 px-3 py-2 text-xs text-rose-200">
              {error}
            </div>
          )}

          <div className="grid gap-4 sm:grid-cols-2">
            {([0, 1] as PlayerSeat[]).map((seat) => {
              const p = view.players[seat];
              const canEdit = !isSpectator && (view.mode === "hotseat" || seat === mySeat);
              return (
                <div
                  key={seat}
                  className={`rounded-xl border p-4 space-y-3 ${
                    p.ready
                      ? "border-emerald-500/60 bg-emerald-950/25"
                      : "border-slate-700 bg-slate-950/70"
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2.5">
                      <PlayerAvatar name={p.name} avatar={p.avatar} size="md" />
                      <div>
                        <div className="text-xs text-slate-400">Spieler {seat + 1}</div>
                        <div className="text-base font-bold text-white">{p.name}</div>
                      </div>
                    </div>
                    <span
                      className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                        p.connected
                          ? "bg-emerald-500/20 text-emerald-300 border border-emerald-500/40"
                          : "bg-slate-800 text-slate-400 border border-slate-700"
                      }`}
                    >
                      {p.connected ? "Verbunden" : "Wartet..."}
                    </span>
                  </div>

                  <div className="text-xs text-slate-300">
                    Deck:{" "}
                    <strong className="text-indigo-300">
                      {p.deckName || (seat !== mySeat && view.mode === "online" ? "Verdecktes Deck" : "Kein Deck")}
                    </strong>
                  </div>

                  {canEdit && (
                    <div className="space-y-2 pt-1">
                      <select
                        defaultValue={activeDeck.id}
                        onChange={(e) => {
                          const found = decks.find((d) => d.id === e.target.value);
                          if (found) {
                            onAction(
                              {
                                type: "SET_DECK",
                                deck: found,
                                playerName: seat === mySeat ? playerName : p.name,
                                avatar: seat === mySeat ? playerAvatar : p.avatar,
                              },
                              seat
                            );
                          }
                        }}
                        className="w-full rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-white"
                      >
                        {decks.map((d) => (
                          <option key={d.id} value={d.id}>
                            {d.name} ({d.mainDeck.length}M / {d.equipDeck.length}A)
                          </option>
                        ))}
                      </select>

                      <button
                        onClick={() => onAction({ type: "SET_READY", ready: !p.ready }, seat)}
                        className={`w-full rounded-xl py-2 text-xs font-bold cursor-pointer ${
                          p.ready
                            ? "bg-slate-800 text-slate-300 hover:bg-slate-700"
                            : "bg-emerald-600 text-white hover:bg-emerald-500"
                        }`}
                      >
                        {p.ready ? "✓ Bereit (Abbrechen)" : "Bereit machen"}
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          {isSpectator && (
            <div className="rounded-xl border border-sky-500/40 bg-sky-950/30 px-4 py-2.5 text-xs text-sky-200 text-center">
              👁️ Du schaust diesem Raum zu (Fair-Play: Hände &amp; Decks bleiben verdeckt, sofern ein Spieler sie nicht freigibt). Warte, bis beide Spieler bereit sind...
            </div>
          )}

          {!isSpectator && view.mode === "hotseat" && (
            <button
              onClick={() => {
                onAction({ type: "SET_READY", ready: true }, 0);
                onAction({ type: "SET_READY", ready: true }, 1);
              }}
              className="w-full rounded-xl bg-indigo-600 py-3 text-sm font-bold text-white hover:bg-indigo-500 cursor-pointer"
            >
              ⚔️ Beide bereit & Duell sofort starten
            </button>
          )}
        </div>
      </div>
    );
  }

  // Helper for Summon HP calculator
  const summonCardDef = pending?.kind === "SUMMON" ? getCharacterCard(pending.cardId) : null;
  const totalCharHpPaid =
    pending?.kind === "SUMMON"
      ? Object.values(pending.hpPayments).reduce((a, b) => a + b, 0)
      : 0;
  const neededFromAllowance = summonCardDef ? Math.max(0, summonCardDef.hp - totalCharHpPaid) : 0;
  const summonPaymentValid =
    pending?.kind === "SUMMON" &&
    (pending.useFreeSummon ||
      (summonCardDef !== null && neededFromAllowance <= me.hpAllowanceRemaining && totalCharHpPaid <= summonCardDef.hp));

  // Filter deck/graveyard search
  const effectiveSearchTab = isSpectator && (deckSearchTab === "M" || deckSearchTab === "A") ? "G0" : deckSearchTab;
  const searchPool: CardInstance[] =
    effectiveSearchTab === "M"
      ? me.mainDeck ?? []
      : effectiveSearchTab === "A"
        ? me.equipDeck ?? []
        : effectiveSearchTab === "G0"
          ? view.players[0].graveyard
          : view.players[1].graveyard;

  const filteredSearchPool = searchPool.filter((c) =>
    getCard(c.cardId).name.toLowerCase().includes(deckSearchQuery.trim().toLowerCase())
  );

  return (
    <div className="min-h-screen flex flex-col bg-slate-950 text-slate-100">
      {/* Top Arena Header */}
      <header className="sticky top-0 z-30 flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 bg-slate-950/95 px-3 py-2 backdrop-blur">
        <div className="flex items-center gap-2.5">
          <button
            onClick={onLeave}
            className="rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1 text-xs font-semibold text-slate-300 hover:bg-slate-800 cursor-pointer"
          >
            ← Lobby
          </button>
          <button
            onClick={copyRoomLink}
            className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1 font-mono text-xs font-bold text-sky-300 hover:bg-slate-800 cursor-pointer"
          >
            {view.roomCode} {copied ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
          </button>

          <div className="hidden sm:flex items-center gap-1 rounded-lg bg-slate-900 px-2 py-1 text-xs border border-slate-800">
            <span className="font-bold text-indigo-300">Zug {view.turnNumber}</span>
            <span className="text-slate-600">|</span>
            {(["DRAW", "MAIN", "BATTLE", "END"] as const).map((ph) => (
              <span
                key={ph}
                className={`rounded px-1.5 py-0.5 text-[10px] font-bold ${
                  view.phase === ph
                    ? "bg-indigo-600 text-white"
                    : "text-slate-500"
                }`}
              >
                {ph}
              </span>
            ))}
          </div>
        </div>

        {/* Center priority status */}
        <div className="flex items-center gap-2 text-xs">
          {isSpectator ? (
            <span className="rounded-full px-3 py-1 font-bold border bg-sky-500/20 text-sky-200 border-sky-400/50">
              👁️ Zuschauer-Modus (Nur Ansicht)
            </span>
          ) : (
            <span
              className={`rounded-full px-3 py-1 font-bold border ${
                hasPriority
                  ? "bg-emerald-500/20 text-emerald-200 border-emerald-500/50"
                  : "bg-slate-900 text-slate-400 border-slate-700"
              }`}
            >
              {view.phase === "GAME_OVER"
                ? `🏆 Sieger: ${view.players[view.winner!].name}`
                : hasPriority
                  ? `🟢 Du bist dran (${me.name})`
                  : `⏳ Warte auf ${opp.name}`}
            </span>
          )}

          {view.spectatorCount > 0 && (
            <span
              title="Aktive Zuschauer in diesem Raum"
              className="rounded-full border border-sky-500/40 bg-sky-950/50 px-2.5 py-1 text-[11px] font-bold text-sky-200"
            >
              👁️ {view.spectatorCount}
            </span>
          )}

          {!isSpectator && view.mode === "hotseat" && (
            <button
              onClick={() => onSwitchHotseatSeat(oppSeat)}
              className="inline-flex items-center gap-1 rounded-lg border border-amber-500/50 bg-amber-500/15 px-2.5 py-1 text-xs font-bold text-amber-200 hover:bg-amber-500/25 cursor-pointer"
            >
              <RefreshCw className="h-3.5 w-3.5" /> Wechsel zu {opp.name}
            </button>
          )}
        </div>

        {/* Right quick tools */}
        <div className="flex items-center gap-1.5">
          <div className="flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-900 px-2 py-1">
            <button
              type="button"
              onClick={() => {
                const next = !soundOn;
                setSoundOn(next);
                setSoundEnabled(next);
                if (next) playSound("uiClick");
              }}
              title={soundOn ? "Ton stummschalten" : "Ton einschalten"}
              className="text-slate-200 hover:text-white cursor-pointer"
            >
              {soundOn ? <Volume2 className="h-3.5 w-3.5 text-sky-300" /> : <VolumeX className="h-3.5 w-3.5 text-slate-500" />}
            </button>
            {soundOn && (
              <input
                type="range"
                min={0}
                max={100}
                value={Math.round(soundVol * 100)}
                onChange={(e) => {
                  const v = Number(e.target.value) / 100;
                  setSoundVol(v);
                  setSoundVolume(v);
                }}
                aria-label="Lautstärke"
                className="hidden sm:block w-14 accent-sky-400 cursor-pointer"
              />
            )}
          </div>
          {!isSpectator && view.mode === "online" && (
            <button
              onClick={() => onAction({ type: "SET_SPECTATOR_HAND", allow: !me.allowSpectatorHand })}
              title="Optional: Eigene Hand für Zuschauer sichtbar machen (Standard: geheim)"
              className={`hidden md:inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-semibold border cursor-pointer ${
                me.allowSpectatorHand
                  ? "bg-sky-600/30 border-sky-400 text-sky-200"
                  : "bg-slate-900 border-slate-700 text-slate-400 hover:text-white"
              }`}
            >
              <Eye className="h-3.5 w-3.5" />
              {me.allowSpectatorHand ? "Hand: Offen" : "Hand: Geheim"}
            </button>
          )}
          <button
            onClick={() => {
              setBugModalOpen(true);
              setBugSubmittedId(null);
              setBugError(null);
            }}
            title="Fehler melden (hängt den aktuellen Spielverlauf automatisch an)"
            className="inline-flex items-center gap-1 rounded-lg border border-rose-500/45 bg-rose-950/40 px-2.5 py-1 text-xs font-semibold text-rose-200 hover:bg-rose-900/60 cursor-pointer"
          >
            <Bug className="h-3.5 w-3.5" /> Fehler melden
          </button>
          <button
            onClick={onOpenRuleset}
            title="Regelwerk, Glossar & Banlist nachschlagen"
            className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1 text-xs font-semibold text-emerald-300 hover:bg-slate-800 cursor-pointer"
          >
            <BookOpen className="h-3.5 w-3.5" /> Regeln
          </button>
          {!isSpectator && !tutorialMode && (
            <button
              onClick={() => setShowSandboxBar((v) => !v)}
              className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-bold border cursor-pointer ${
                showSandboxBar
                  ? "bg-amber-600 border-amber-400 text-white"
                  : "bg-slate-900 border-slate-700 text-amber-300 hover:bg-slate-800"
              }`}
            >
              <Wrench className="h-3.5 w-3.5" /> Hybrid-Tools
            </button>
          )}
        </div>
      </header>

      {/* Expandable Hybrid Sandbox Bar */}
      {showSandboxBar && (
        <div className="flex flex-wrap items-center gap-2 border-b border-amber-500/30 bg-amber-950/25 px-3 py-2 text-xs">
          <span className="font-bold text-amber-300">Hybrid-Werkzeuge:</span>
          <button
            onClick={() => onAction({ type: "SANDBOX_ROLL_DIE", sides: 6 })}
            className="rounded bg-slate-900 border border-slate-700 px-2 py-1 hover:bg-slate-800 cursor-pointer"
          >
            🎲 W6
          </button>
          <button
            onClick={() => onAction({ type: "SANDBOX_ROLL_DIE", sides: 9 })}
            className="rounded bg-slate-900 border border-slate-700 px-2 py-1 hover:bg-slate-800 cursor-pointer"
          >
            🎲 W9
          </button>
          <button
            onClick={() => onAction({ type: "SANDBOX_FLIP_COIN" })}
            className="rounded bg-slate-900 border border-slate-700 px-2 py-1 hover:bg-slate-800 cursor-pointer"
          >
            🪙 Münze
          </button>
          <button
            onClick={() => onAction({ type: "SANDBOX_DRAW", deck: "M" })}
            className="rounded bg-slate-900 border border-slate-700 px-2 py-1 hover:bg-slate-800 cursor-pointer"
          >
            +1 M-Karte ziehen
          </button>
          <button
            onClick={() => onAction({ type: "SANDBOX_DRAW", deck: "A" })}
            className="rounded bg-slate-900 border border-slate-700 px-2 py-1 hover:bg-slate-800 cursor-pointer"
          >
            +1 A-Karte ziehen
          </button>
          <button
            onClick={() => onAction({ type: "SANDBOX_MILL", deck: "M", count: 1 })}
            className="rounded bg-slate-900 border border-slate-700 px-2 py-1 hover:bg-slate-800 cursor-pointer"
          >
            Mill 1 M
          </button>
          <button
            onClick={() => onAction({ type: "SANDBOX_PEEK_TOP", targetSeat: mySeat, deck: "M", count: 3 })}
            className="rounded bg-slate-900 border border-slate-700 px-2 py-1 hover:bg-slate-800 cursor-pointer"
          >
            👁️ Top 3 eigenes M-Deck
          </button>
          <button
            onClick={() => onAction({ type: "SANDBOX_PEEK_TOP", targetSeat: oppSeat, deck: "M", count: 1 })}
            className="rounded bg-slate-900 border border-slate-700 px-2 py-1 hover:bg-slate-800 cursor-pointer"
          >
            👁️ Top 1 Gegner M-Deck
          </button>
          <button
            onClick={() => onAction({ type: "SANDBOX_TOGGLE_REVEAL_HAND", targetSeat: oppSeat })}
            className="rounded bg-slate-900 border border-slate-700 px-2 py-1 hover:bg-slate-800 cursor-pointer"
          >
            <Eye className="inline h-3 w-3 mr-1" />
            Gegner-Hand {opp.handRevealedToOpponent ? "verdecken" : "aufdecken"}
          </button>
          <div className="flex items-center gap-1 ml-auto">
            <span className="text-slate-400">LP:</span>
            <button
              onClick={() => onAction({ type: "SANDBOX_ADJUST_LP", targetSeat: mySeat, delta: -1 })}
              className="rounded bg-rose-950 border border-rose-700 px-1.5 py-0.5 text-rose-200 cursor-pointer"
            >
              Ich −1
            </button>
            <button
              onClick={() => onAction({ type: "SANDBOX_ADJUST_LP", targetSeat: mySeat, delta: 1 })}
              className="rounded bg-emerald-950 border border-emerald-700 px-1.5 py-0.5 text-emerald-200 cursor-pointer"
            >
              Ich +1
            </button>
            <button
              onClick={() => onAction({ type: "SANDBOX_ADJUST_LP", targetSeat: oppSeat, delta: -1 })}
              className="rounded bg-rose-950 border border-rose-700 px-1.5 py-0.5 text-rose-200 cursor-pointer"
            >
              Gegner −1
            </button>
            <input
              type="text"
              value={annihilateName}
              onChange={(e) => setAnnihilateName(e.target.value)}
              placeholder="Vernichtung: Kartenname"
              className="ml-2 w-40 rounded border border-slate-700 bg-slate-950 px-2 py-0.5 text-xs text-white"
            />
            <button
              disabled={!annihilateName.trim()}
              onClick={() => {
                onAction({ type: "SANDBOX_ANNIHILATE", cardName: annihilateName.trim() });
                setAnnihilateName("");
              }}
              className="rounded bg-rose-700 px-2 py-0.5 text-xs font-bold text-white disabled:opacity-40 cursor-pointer"
            >
              Vernichten
            </button>
          </div>
        </div>
      )}

      {(error || uiHint) && (
        <div className="bg-rose-950/85 border-b border-rose-600/60 px-4 py-2 text-xs font-semibold text-rose-100 text-center">
          ⚠️ {error || uiHint}
        </div>
      )}

      {/* Main Split: Arena (Left 8-9 cols) + Inspector/Log/Zones (Right 3-4 cols) */}
      <div className="grid flex-1 grid-cols-1 xl:grid-cols-12 overflow-hidden">
        {/* PLAYMAT */}
        <div className="xl:col-span-8 2xl:col-span-9 flex flex-col justify-between gap-2 p-3 overflow-y-auto relative">
          {/* TUTORIAL FOREGROUND PLAYFIELD INTRO MODAL (shown first when opening Tutorial) */}
          {tutorialMode && showTutorialIntro && (
            <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm">
              <div className="w-full max-w-xl rounded-2xl border border-amber-400/70 bg-slate-900 p-6 shadow-2xl space-y-4">
                <div className="flex items-start justify-between gap-3 border-b border-slate-800 pb-3">
                  <div>
                    <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/20 border border-amber-400/50 px-2.5 py-0.5 text-[10px] font-extrabold uppercase tracking-wider text-amber-200">
                      🎓 Willkommen im interaktiven Tutorial
                    </span>
                    <h2 className="mt-1.5 text-xl font-black text-white">
                      Kurzer Überblick über das Spielfeld
                    </h2>
                  </div>
                </div>

                <p className="text-xs text-slate-300 leading-relaxed">
                  In den nächsten <strong className="text-amber-200">3 geführten Runden</strong> spielst du ein echtes Mini-Duell gegen <strong className="text-white">Sensei Bot</strong>. Alles, was du als Nächstes drücken oder ziehen sollst, leuchtet direkt <span className="font-bold text-amber-300">gold-pulsierend (👆)</span> auf!
                </p>

                <div className="grid gap-2.5 sm:grid-cols-2 text-xs">
                  <div className="rounded-xl border border-rose-500/35 bg-rose-950/25 p-3 space-y-1">
                    <div className="font-extrabold text-rose-200">❤️ 6 Lebenspunkte (LP)</div>
                    <p className="text-[11px] text-slate-300 leading-relaxed">
                      Räume das gegnerische Feld frei: Jeder <strong>direkte Angriff</strong> (und manche Spezialeffekte) zieht 1 LP ab. Bei <strong>0 LP</strong> ist das Duell entschieden!
                    </p>
                  </div>
                  <div className="rounded-xl border border-indigo-500/35 bg-indigo-950/25 p-3 space-y-1">
                    <div className="font-extrabold text-indigo-200">⚔️ 4 Charakter- &amp; 3 Item-Zonen</div>
                    <p className="text-[11px] text-slate-300 leading-relaxed">
                      Pro Zug hast du <strong>1× Gratisbeschwörung</strong> (für deine 2 Attribute) <strong>+ 60 HP Budget</strong>. Items &amp; Equips legst du zuerst auf Item 1–3.
                    </p>
                  </div>
                  <div className="rounded-xl border border-amber-500/35 bg-amber-950/25 p-3 space-y-1">
                    <div className="font-extrabold text-amber-200">🃏 M-Deck (Gold) &amp; A-Deck (Blau)</div>
                    <p className="text-[11px] text-slate-300 leading-relaxed">
                      <strong>M-Deck:</strong> Charaktere &amp; Normal-/Perma-Items. <strong>A-Deck:</strong> Equips &amp; Quick-Items (max. 3 auf der A-Hand).
                    </p>
                  </div>
                  <div className="rounded-xl border border-sky-500/35 bg-sky-950/25 p-3 space-y-1">
                    <div className="font-extrabold text-sky-200">🎛️ Rechts: Command Dock &amp; Inspektor</div>
                    <p className="text-[11px] text-slate-300 leading-relaxed">
                      Rechts steuerst du Phasen, Fähigkeiten &amp; Moves – und siehst jede Karte beim Hovern/Klicken in Großansicht.
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                  <button
                    type="button"
                    onClick={onLeave}
                    className="rounded-xl border border-slate-700 bg-slate-800 px-4 py-2.5 text-xs font-semibold text-slate-300 hover:bg-slate-700 cursor-pointer"
                  >
                    Zurück zur Lobby
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowTutorialIntro(false)}
                    className="rounded-xl bg-gradient-to-r from-amber-500 to-indigo-600 px-6 py-2.5 text-sm font-black text-white shadow-lg shadow-amber-500/25 hover:brightness-110 cursor-pointer"
                  >
                    ⚔️ Verstanden – Tutorial starten!
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* INTERACTIVE TUTORIAL COACH BANNER (shown cleanly after dismissing the intro modal) */}
          {tutorialCoach && !showTutorialIntro && (
            <div
              className={`rounded-2xl border shadow-xl transition-all ${
                tutorialCoach.completed
                  ? "border-emerald-400/70 bg-gradient-to-r from-emerald-950/90 via-slate-900/95 to-indigo-950/85"
                  : "border-amber-400/70 bg-gradient-to-r from-indigo-950/95 via-slate-900/95 to-amber-950/70"
              } ${tutorialMinimized ? "px-3.5 py-2" : "p-3.5 space-y-2"}`}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <span className="rounded-full bg-indigo-500/25 border border-indigo-400/50 px-2 py-0.5 text-[10px] font-bold text-indigo-200 shrink-0">
                    {tutorialCoach.roundLabel}
                  </span>
                  <span className="rounded-full bg-amber-500/20 border border-amber-400/50 px-2.5 py-0.5 text-[10px] font-extrabold uppercase tracking-wider text-amber-200 shrink-0">
                    🎓 {tutorialCoach.badge}
                  </span>
                  <h3 className="truncate text-sm font-black text-white">{tutorialCoach.title}</h3>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => setShowTutorialIntro(true)}
                    className="rounded-lg border border-slate-700 bg-slate-800/90 px-2 py-1 text-[11px] font-semibold text-slate-200 hover:bg-slate-700 cursor-pointer"
                  >
                    🗺️ Spielfeld-Info
                  </button>
                  {onOpenDeckBuilderTour && (
                    <button
                      type="button"
                      onClick={onOpenDeckBuilderTour}
                      className="rounded-lg border border-sky-400/50 bg-sky-500/20 px-2.5 py-1 text-[11px] font-bold text-sky-200 hover:bg-sky-500/30 cursor-pointer"
                    >
                      📚 Deckbuilder-Tour
                    </button>
                  )}
                  {onRestartTutorial && (
                    <button
                      type="button"
                      onClick={() => {
                        setShowTutorialIntro(true);
                        onRestartTutorial();
                      }}
                      className="rounded-lg border border-slate-700 bg-slate-800/90 px-2.5 py-1 text-[11px] font-semibold text-slate-200 hover:bg-slate-700 cursor-pointer"
                    >
                      ↺ Neu starten
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setTutorialMinimized((v) => !v)}
                    className="rounded-lg border border-slate-700 bg-slate-800/90 px-2 py-1 text-[11px] font-semibold text-slate-300 hover:text-white cursor-pointer"
                  >
                    {tutorialMinimized ? "Aufklappen" : "Minimieren"}
                  </button>
                </div>
              </div>

              {!tutorialMinimized && (
                <>
                  {/* Progress bar */}
                  <div className="h-1.5 w-full rounded-full bg-slate-950/90 overflow-hidden">
                    <div
                      className={`h-full transition-all duration-300 ${
                        tutorialCoach.completed ? "bg-emerald-400" : "bg-gradient-to-r from-indigo-400 to-amber-400"
                      }`}
                      style={{ width: `${Math.round((tutorialCoach.step / tutorialCoach.totalSteps) * 100)}%` }}
                    />
                  </div>
                  <p className="text-xs text-slate-200 leading-relaxed">{tutorialCoach.body}</p>
                  <div className="rounded-xl border border-amber-400/40 bg-slate-950/75 px-3 py-2 text-xs font-bold text-amber-200 flex items-start gap-2">
                    <span className="shrink-0">👉</span>
                    <span>{tutorialCoach.task}</span>
                  </div>
                  {tutorialCoach.tip && (
                    <div className="text-[11px] text-sky-300/90">💡 Tipp: {tutorialCoach.tip}</div>
                  )}
                </>
              )}
            </div>
          )}

          {/* SETUP OVERLAYS (Mulligan, Starter, Attributes, Game Over, Peek) */}
          {view.phase === "SETUP_MULLIGAN" && (
            <div className="rounded-2xl border border-indigo-500/60 bg-slate-900/95 p-5 shadow-2xl space-y-3">
              {isSpectator ? (
                <>
                  <h3 className="text-lg font-bold text-white">👁️ Mulligan-Phase</h3>
                  <p className="text-xs text-slate-300">
                    {view.players[0].name} ({view.players[0].mulliganDone ? "bereit" : "wählt..."}) &amp;{" "}
                    {view.players[1].name} ({view.players[1].mulliganDone ? "bereit" : "wählt..."}) entscheiden über ihre Starthand.
                  </p>
                </>
              ) : (
                <>
                  <h3 className="text-lg font-bold text-white">
                    Starthand & Mulligan ({me.name})
                  </h3>
                  <p className="text-xs text-slate-300">
                    Du hast 4 M-Deck-Karten und 1 A-Deck-Karte gezogen. Bei einem Mulligan mischst du alles zurück und ziehst 4 neue M-Deck-Karten.
                  </p>
                  <div className="flex flex-wrap gap-2">
                    {(me.handM ?? []).map((c) => (
                      <CardTile key={c.instanceId} cardId={c.cardId} compact onInspect={() => setInspectedCardId(c.cardId)} />
                    ))}
                    {(me.handA ?? []).map((c) => (
                      <CardTile key={c.instanceId} cardId={c.cardId} compact onInspect={() => setInspectedCardId(c.cardId)} />
                    ))}
                  </div>
                  {me.mulliganDone ? (
                    <div className="text-xs font-semibold text-emerald-300">
                      ✓ Entscheidung gespeichert – warte auf {opp.name}...
                      {view.mode === "hotseat" && (
                        <button
                          onClick={() => onSwitchHotseatSeat(oppSeat)}
                          className="ml-3 rounded-lg bg-amber-600 px-3 py-1 text-white cursor-pointer"
                        >
                          Zu {opp.name} wechseln
                        </button>
                      )}
                    </div>
                  ) : (
                    <div className="flex gap-3">
                      <button
                        onClick={() => onAction({ type: "MULLIGAN", keep: true })}
                        className={`rounded-xl bg-emerald-600 px-5 py-2 text-sm font-bold text-white hover:bg-emerald-500 cursor-pointer ${
                          th?.button === "mulligan_keep" ? glowBtn : ""
                        }`}
                      >
                        {th?.button === "mulligan_keep" ? "👆 ✓ Hand behalten" : "✓ Hand behalten"}
                      </button>
                      <button
                        disabled={tutorialGuided}
                        title={tutorialGuided ? "Im Tutorial behalten wir die vorbereitete Starthand!" : undefined}
                        onClick={() => onAction({ type: "MULLIGAN", keep: false })}
                        className="rounded-xl bg-amber-600 px-5 py-2 text-sm font-bold text-white hover:bg-amber-500 disabled:opacity-30 disabled:cursor-not-allowed cursor-pointer"
                      >
                        🔄 Mulligan (4 neue M-Karten)
                      </button>
                    </div>
                  )}
                </>
              )}
            </div>
          )}

          {view.phase === "SETUP_STARTER" && (
            <div className="rounded-2xl border border-amber-500/60 bg-slate-900/95 p-5 shadow-2xl space-y-3">
              <h3 className="text-lg font-bold text-white">🪙 Wer beginnt das Spiel?</h3>
              {!isSpectator && view.starterChooserSeat === mySeat ? (
                <div className="flex gap-3">
                  <button
                    onClick={() => onAction({ type: "CHOOSE_STARTER", firstSeat: mySeat })}
                    className={`rounded-xl bg-indigo-600 px-5 py-2.5 text-sm font-bold text-white hover:bg-indigo-500 cursor-pointer ${
                      th?.button === "starter_self" ? glowBtn : ""
                    }`}
                  >
                    {th?.button === "starter_self" ? `👆 Ich beginne (${me.name})` : `Ich beginne (${me.name})`}
                  </button>
                  <button
                    disabled={tutorialGuided}
                    title={tutorialGuided ? "Im Tutorial beginnst du zuerst!" : undefined}
                    onClick={() => onAction({ type: "CHOOSE_STARTER", firstSeat: oppSeat })}
                    className="rounded-xl bg-slate-800 border border-slate-600 px-5 py-2.5 text-sm font-bold text-white hover:bg-slate-700 disabled:opacity-30 disabled:cursor-not-allowed cursor-pointer"
                  >
                    {opp.name} beginnt
                  </button>
                </div>
              ) : (
                <p className="text-sm text-slate-300">
                  Warte auf die Wahl von {view.players[view.starterChooserSeat].name}...
                </p>
              )}
            </div>
          )}

          {view.phase === "SETUP_ATTRIBUTES" && (
            <div className="rounded-2xl border border-sky-500/60 bg-slate-900/95 p-5 shadow-2xl space-y-3">
              <h3 className="text-lg font-bold text-white">
                Wähle deine 2 Attribute ({view.players[view.attributePickerSeat].name})
              </h3>
              <p className="text-xs text-slate-300">
                In jeder deiner Main-Phasen darfst du 1 Charakter dieser beiden Attribute kostenlos beschwören (Gratisbeschwörung).
              </p>
              {!isSpectator && view.attributePickerSeat === mySeat ? (
                <>
                  <div className="grid grid-cols-3 sm:grid-cols-6 gap-2">
                    {ALL_ATTRIBUTES.map((attr) => {
                      const active = pickedAttrs.includes(attr);
                      const isAllowedTutAttr = !th?.attrs || th.attrs.includes(attr);
                      const isTutAttr = !active && !!th?.attrs?.includes(attr);
                      const attrLockedByTut = tutorialGuided && !isAllowedTutAttr;
                      return (
                        <button
                          key={attr}
                          disabled={attrLockedByTut}
                          onClick={() => {
                            if (attrLockedByTut) return;
                            setPickedAttrs((prev) =>
                              prev.includes(attr)
                                ? prev.filter((a) => a !== attr)
                                : prev.length < 2
                                  ? [...prev, attr]
                                  : [prev[1], attr]
                            );
                          }}
                          className={`rounded-xl border px-2 py-2 text-xs font-bold transition cursor-pointer disabled:opacity-25 disabled:cursor-not-allowed ${
                            active
                              ? "ring-2 ring-white bg-indigo-600 border-indigo-300 text-white"
                              : isTutAttr
                                ? `${ATTRIBUTE_STYLE[attr].badge} ${glowBtn}`
                                : `${ATTRIBUTE_STYLE[attr].badge} hover:brightness-125`
                          }`}
                        >
                          {isTutAttr ? "👆 " : ""}
                          {ATTRIBUTE_STYLE[attr].icon} {attr}
                        </button>
                      );
                    })}
                  </div>
                  <button
                    disabled={pickedAttrs.length !== 2}
                    onClick={() => {
                      if (pickedAttrs.length === 2) {
                        onAction({ type: "PICK_ATTRIBUTES", attributes: [pickedAttrs[0], pickedAttrs[1]] });
                        setPickedAttrs([]);
                      }
                    }}
                    className={`rounded-xl bg-emerald-600 px-5 py-2 text-sm font-bold text-white hover:bg-emerald-500 disabled:opacity-40 cursor-pointer ${
                      th?.button === "attr_confirm" ? glowBtn : ""
                    }`}
                  >
                    {th?.button === "attr_confirm" ? "👆 " : ""}✓ Attribute bestätigen ({pickedAttrs.join(" & ") || "2 wählen"})
                  </button>
                </>
              ) : (
                <p className="text-sm text-slate-300">Warte auf die Attributwahl von {opp.name}...</p>
              )}
            </div>
          )}

          {view.phase === "GAME_OVER" && (
            <div className="rounded-2xl border border-amber-400/70 bg-gradient-to-r from-amber-950/80 via-slate-900 to-indigo-950/80 p-5 text-center space-y-3 shadow-2xl">
              <div className="text-3xl">🏆</div>
              <h2 className="text-2xl font-black text-white">
                {view.players[view.winner!].name} gewinnt!
              </h2>
              <p className="text-sm text-slate-300">{view.winReason}</p>
              <div className="text-xs font-bold text-amber-300">
                Matchstand: {view.players[0].name} {view.matchScore[0]} : {view.matchScore[1]} {view.players[1].name}
              </div>
              <div className="flex justify-center gap-3 pt-1">
                {!isSpectator && (
                  <button
                    onClick={() => onAction({ type: "START_REMATCH" })}
                    className="rounded-xl bg-indigo-600 px-5 py-2 text-sm font-bold text-white hover:bg-indigo-500 cursor-pointer"
                  >
                    🔄 Rematch starten
                  </button>
                )}
                <button
                  onClick={onLeave}
                  className="rounded-xl border border-slate-700 bg-slate-800 px-5 py-2 text-sm font-bold text-slate-200 hover:bg-slate-700 cursor-pointer"
                >
                  Zur Lobby
                </button>
              </div>
            </div>
          )}

          {/* PENDING CHOICE WAITING BANNER (opponent choosing) */}
          {view.pendingChoiceWaiting && (
            <div className="rounded-xl border border-amber-500/60 bg-amber-950/40 px-4 py-2.5 text-xs font-bold text-amber-200 flex items-center justify-between">
              <span>
                ⏳ {view.players[view.pendingChoiceWaiting.seat].name} trifft eine Auswahl für „{view.pendingChoiceWaiting.title}“...
              </span>
              {view.mode === "hotseat" && (
                <button
                  onClick={() => onSwitchHotseatSeat(view.pendingChoiceWaiting!.seat)}
                  className="rounded-lg bg-amber-600 px-3 py-1 text-white cursor-pointer"
                >
                  Zu {view.players[view.pendingChoiceWaiting.seat].name} wechseln
                </button>
              )}
            </div>
          )}

          {/* INTERACTIVE CHOICE MODAL (Zeitsprung, Luffy Gear, Gon Jajanken, Gambler, Wish, Deck-Suche, Kosten) */}
          {view.pendingChoice && (
            <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
              <div className="w-full max-w-xl rounded-2xl border border-indigo-500/60 bg-slate-900 p-5 shadow-2xl space-y-4 max-h-[85vh] flex flex-col">
                <div className="border-b border-slate-800 pb-3">
                  <div className="text-[11px] font-bold uppercase tracking-wider text-indigo-400">
                    Karten-Auswahl erforderlich
                  </div>
                  <h3 className="text-lg font-black text-white mt-0.5">{view.pendingChoice.title}</h3>
                  <p className="mt-1 text-xs text-slate-300 leading-relaxed">{view.pendingChoice.subtitle}</p>
                </div>

                {view.pendingChoice.allowTextInput ? (
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      if (!choiceTextInput.trim()) return;
                      onAction({
                        type: "RESOLVE_CHOICE",
                        choiceId: view.pendingChoice!.id,
                        optionId: choiceTextInput.trim(),
                        textInput: choiceTextInput.trim(),
                      });
                      setChoiceTextInput("");
                    }}
                    className="space-y-3"
                  >
                    <input
                      type="text"
                      list="all-card-names-list"
                      value={choiceTextInput}
                      onChange={(e) => setChoiceTextInput(e.target.value)}
                      placeholder="Exakten Kartennamen eingeben (z. B. Natsu, Zeitsprung)..."
                      className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2.5 text-sm text-white focus:border-indigo-500 focus:outline-none"
                      autoFocus
                    />
                    <datalist id="all-card-names-list">
                      {ALL_CARDS.map((c) => (
                        <option key={c.id} value={c.name} />
                      ))}
                    </datalist>
                    <button
                      type="submit"
                      disabled={!choiceTextInput.trim()}
                      className="w-full rounded-xl bg-indigo-600 py-2.5 text-sm font-bold text-white hover:bg-indigo-500 disabled:opacity-40 cursor-pointer"
                    >
                      ✓ Karte nennen &amp; ziehen
                    </button>
                  </form>
                ) : (
                  <div className="grid gap-2 sm:grid-cols-2 overflow-y-auto pr-1">
                    {(() => {
                      const hasMatchingChoice =
                        tutorialGuided &&
                        th?.button === "choice_option" &&
                        !!th.preferredChoiceMatch &&
                        view.pendingChoice!.options.some((o) => o.label.includes(th.preferredChoiceMatch!));
                      return view.pendingChoice!.options.map((opt, idx) => {
                        const isTutChoice =
                          th?.button === "choice_option" &&
                          (th.preferredChoiceMatch
                            ? opt.label.includes(th.preferredChoiceMatch)
                            : idx === 0);
                        const lockedChoice = hasMatchingChoice && !isTutChoice;
                        return (
                          <button
                            key={opt.id}
                            disabled={lockedChoice}
                            onMouseEnter={() => {
                              if (opt.cardId) setInspectedCardId(opt.cardId);
                            }}
                            onClick={() =>
                              onAction({
                                type: "RESOLVE_CHOICE",
                                choiceId: view.pendingChoice!.id,
                                optionId: opt.id,
                              })
                            }
                            className={`rounded-xl border p-3 text-left transition hover:border-indigo-400 hover:bg-indigo-950/40 cursor-pointer disabled:opacity-30 disabled:cursor-not-allowed ${
                              isTutChoice
                                ? "border-amber-300 bg-amber-950/40 ring-2 ring-amber-300 animate-pulse"
                                : "border-slate-700 bg-slate-950/90"
                            }`}
                          >
                            <div className="text-sm font-bold text-white">
                              {isTutChoice ? "👆 " : ""}
                              {opt.label}
                            </div>
                            {opt.description && (
                              <div className="mt-0.5 text-[11px] text-slate-400">{opt.description}</div>
                            )}
                          </button>
                        );
                      });
                    })()}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* PEEK OVERLAY */}
          {view.peek && (
            <div className="rounded-xl border border-sky-500/60 bg-slate-900/95 p-3 space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-sky-300">
                  👁️ Oberste Karten ({view.players[view.peek.targetSeat].name}s {view.peek.deck}-Deck)
                </span>
                <div className="flex gap-2">
                  <button
                    onClick={() => onAction({ type: "SANDBOX_CLOSE_PEEK", shuffleAfter: true })}
                    className="rounded bg-amber-600 px-2.5 py-1 text-xs font-bold text-white cursor-pointer"
                  >
                    Mischen & Schließen
                  </button>
                  <button
                    onClick={() => onAction({ type: "SANDBOX_CLOSE_PEEK", shuffleAfter: false })}
                    className="rounded bg-slate-700 px-2.5 py-1 text-xs font-bold text-white cursor-pointer"
                  >
                    Schließen
                  </button>
                </div>
              </div>
              <div className="flex flex-wrap gap-2">
                {view.peek.cards.map((c) => (
                  <CardTile key={c.instanceId} cardId={c.cardId} compact onInspect={() => setInspectedCardId(c.cardId)} />
                ))}
              </div>
            </div>
          )}

          {/* OPPONENT INFO & HAND */}
          <div className="rounded-2xl border border-slate-800 bg-slate-900/50 p-2.5 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <PlayerAvatar name={opp.name} avatar={opp.avatar} size="xs" />
                <span className="text-sm font-extrabold text-white">{opp.name}</span>
                <div className="flex items-center gap-0.5">
                  {Array.from({ length: 6 }).map((_, i) => (
                    <Heart
                      key={i}
                      className={`h-4 w-4 ${i < opp.lp ? "fill-rose-500 text-rose-500" : "text-slate-700"}`}
                    />
                  ))}
                  <span className="ml-1 text-xs font-bold text-rose-300">{opp.lp} LP</span>
                </div>
                {opp.chosenAttributes.map((a) => (
                  <span key={a} className={`rounded px-1.5 py-0.5 text-[10px] font-bold border ${ATTRIBUTE_STYLE[a].badge}`}>
                    {ATTRIBUTE_STYLE[a].icon} {a}
                  </span>
                ))}
              </div>
              <div className="flex items-center gap-2 text-[11px] text-slate-300">
                <span>M-Hand: <strong>{opp.handMCount}</strong></span>
                <span>A-Hand: <strong>{opp.handACount}/3</strong></span>
                <span>M-Deck: <strong>{opp.mainDeckCount}</strong></span>
                <span>A-Deck: <strong>{opp.equipDeckCount}</strong></span>
                <button
                  onClick={() => {
                    setDeckSearchTab(oppSeat === 0 ? "G0" : "G1");
                    setSidebarTab("zones");
                  }}
                  className="rounded bg-slate-800 px-2 py-0.5 hover:bg-slate-700 cursor-pointer"
                >
                  Friedhof: <strong>{opp.graveyard.length}</strong>
                </button>
              </div>
            </div>

            {/* Opponent hand (hidden backs unless revealed!) */}
            {opp.handM ? (
              <div className="flex gap-1.5 overflow-x-auto pb-1">
                {opp.handM.map((c) => (
                  <CardTile key={c.instanceId} cardId={c.cardId} compact onInspect={() => setInspectedCardId(c.cardId)} />
                ))}
                {(opp.handA ?? []).map((c) => (
                  <CardTile key={c.instanceId} cardId={c.cardId} compact onInspect={() => setInspectedCardId(c.cardId)} />
                ))}
              </div>
            ) : (
              <div className="flex items-center gap-1.5 flex-wrap">
                {Array.from({ length: opp.handMCount }).map((_, i) => (
                  <HiddenHandCardBack key={`om-${i}`} deck="M" />
                ))}
                {Array.from({ length: opp.handACount }).map((_, i) => (
                  <HiddenHandCardBack key={`oa-${i}`} deck="A" />
                ))}
              </div>
            )}

            {/* Opponent Item Row (6-col Ruleset Layout: [M-Deck][Friedhof][Item1][Item2][Item3][ ]) */}
            <div className="grid grid-cols-6 gap-2 items-center">
              <DrawPileCard label="M-Deck" deck="M" count={opp.mainDeckCount} />
              <button
                type="button"
                onClick={() => {
                  setDeckSearchTab(oppSeat === 0 ? "G0" : "G1");
                  setSidebarTab("zones");
                }}
                title="Gegnerischen Friedhof rechts öffnen"
                className="rounded-xl border border-slate-700 bg-slate-950/60 p-2 text-center text-[10px] text-slate-300 hover:bg-slate-800 hover:border-rose-500/50 transition cursor-pointer"
              >
                <div className="font-bold text-slate-200">Friedhof</div>
                <div className="text-base font-black text-white">{opp.graveyard.length}</div>
              </button>
              {[0, 1, 2].map((iz) => {
                const it = opp.items[iz];
                const dropKey = `opp-item-${iz}`;
                const isDragTarget = draggingCard?.kind === "item" && it !== null;
                const eqName = it ? findEquippedCharName(oppSeat, it.equippedToInstanceId) : null;
                const itemArt = it ? getInstalledCardArtUrl(it.cardId) : null;
                return (
                  <div
                    key={iz}
                    onClick={() => handleBoardItemClick(oppSeat, iz)}
                    onDragOver={(e) => {
                      if (isDragTarget) {
                        e.preventDefault();
                        setDragOverKey(dropKey);
                      }
                    }}
                    onDragLeave={() => {
                      if (dragOverKey === dropKey) setDragOverKey(null);
                    }}
                    onDrop={(e) => handleDropOnOppZone(e, "item", iz)}
                    className={`relative min-h-[76px] overflow-hidden rounded-xl border border-dashed p-1.5 flex items-center justify-center cursor-pointer transition ${
                      dragOverKey === dropKey
                        ? "border-rose-400 bg-rose-500/25 ring-2 ring-rose-400"
                        : it
                          ? `${ITEM_STYLE[it.itemType].border} bg-slate-900/90`
                          : "border-slate-800 bg-slate-950/40 text-[10px] text-slate-600"
                    }`}
                  >
                    {it ? (
                      itemArt ? (
                        <div className="relative mx-auto w-[72px] aspect-[5/7] overflow-hidden rounded-lg border border-white/25 bg-slate-950 shadow-md">
                          <img
                            src={itemArt}
                            alt={getCard(it.cardId).name}
                            className="h-full w-full object-cover"
                          />
                          {it.stackedCards && it.stackedCards.length > 1 && (
                            <span className="absolute right-0.5 top-0.5 rounded bg-slate-950/90 px-1 text-[8px] font-black text-amber-300 border border-amber-400/60">
                              ×{it.stackedCards.length}
                            </span>
                          )}
                          {(eqName || (it.blockedAttribute && it.forcedAttribute)) && (
                            <div className="absolute inset-x-0.5 bottom-0.5 rounded bg-slate-950/88 px-1 py-0.5 text-center text-[7.5px] font-bold text-emerald-200 truncate border border-white/15">
                              {eqName ? `🗡️ ${eqName}` : `🚫${it.blockedAttribute}/⚔️${it.forcedAttribute}`}
                            </div>
                          )}
                        </div>
                      ) : (
                        <div className="w-full text-center space-y-1">
                          <div className="truncate text-[11px] font-bold text-white leading-tight">
                            {getCard(it.cardId).name}
                            {it.stackedCards && it.stackedCards.length > 1 ? ` ×${it.stackedCards.length}` : ""}
                          </div>
                          <div className="text-[9px] text-slate-400">
                            {eqName ? `🗡️ → ${eqName}` : it.itemType}
                          </div>
                          {it.blockedAttribute && it.forcedAttribute && (
                            <div className="text-[8px] font-bold text-amber-300">
                              🚫{it.blockedAttribute} / ⚔️{it.forcedAttribute}
                            </div>
                          )}
                        </div>
                      )
                    ) : (
                      `Item ${iz + 1}`
                    )}
                  </div>
                );
              })}
              <div className="pointer-events-none" aria-hidden="true" />
            </div>

            {/* Opponent Character Row (6-col Ruleset Layout: [A-Deck][Char1][Char2][Char3][Char4][ ]) */}
            <div className="grid grid-cols-6 gap-2 items-center">
              <DrawPileCard label="A-Deck" deck="A" count={opp.equipDeckCount} />
              {[0, 1, 2, 3].map((cz) => {
                const ch = opp.characters[cz];
                const dropKey = `opp-char-${cz}`;
                const isDragTarget = draggingCard?.kind === "item" && ch !== null;
                const isTargetHighlight =
                  (pending?.kind === "USE_MOVE" ||
                    (pending?.kind === "PLAY_ITEM" && pending.needsTarget === "any") ||
                    isDragTarget) &&
                  ch !== null;
                const isTutOppTarget = th?.oppCharZone === cz && ch !== null;
                return (
                  <div
                    key={cz}
                    onClick={() => handleBoardCharClick(oppSeat, cz)}
                    onDragOver={(e) => {
                      if (isDragTarget) {
                        e.preventDefault();
                        setDragOverKey(dropKey);
                      }
                    }}
                    onDragLeave={() => {
                      if (dragOverKey === dropKey) setDragOverKey(null);
                    }}
                    onDrop={(e) => handleDropOnOppZone(e, "char", cz)}
                    className={`relative min-h-[158px] rounded-xl border border-dashed flex items-center justify-center transition ${
                      dragOverKey === dropKey
                        ? "border-rose-400 bg-rose-500/25 ring-2 ring-rose-400"
                        : isTutOppTarget
                          ? `${glowZone} cursor-pointer`
                          : ch
                            ? "border-transparent"
                            : "border-slate-800 bg-slate-950/35 text-[11px] text-slate-600"
                    } ${pending?.kind === "SWAP_CHAR" && pending.targetSeat === oppSeat ? "ring-2 ring-amber-400 cursor-pointer" : ""}`}
                  >
                    {isTutOppTarget && (
                      <span className="pointer-events-none absolute -top-2.5 left-1/2 -translate-x-1/2 z-20 whitespace-nowrap rounded-full bg-amber-400 px-2 py-0.5 text-[9px] font-black text-slate-950 shadow-lg animate-bounce">
                        {th?.pointerLabel || "🎯 Angreifen!"}
                      </span>
                    )}
                    {ch ? (
                      <CardTile
                        cardId={ch.cardId}
                        boardChar={ch}
                        currentTurn={view.turnNumber}
                        compact
                        selected={selectedBoardChar?.seat === oppSeat && selectedBoardChar.zone === cz}
                        highlight={isTargetHighlight ? "target" : null}
                        onInspect={() => setInspectedCardId(ch.cardId)}
                      />
                    ) : (
                      `Zone ${cz + 1}`
                    )}
                  </div>
                );
              })}
              <div className="pointer-events-none" aria-hidden="true" />
            </div>
          </div>

          {/* Subtle Playmat Center Divider (controls live cleanly in the right Command Dock) */}
          <div className="flex items-center gap-3 px-2">
            <div className="h-px flex-1 bg-gradient-to-r from-transparent via-slate-700/80 to-slate-700/80" />
            <span className="text-[10px] font-bold uppercase tracking-widest text-slate-500">
              Zug {view.turnNumber} • {view.phase}
            </span>
            <div className="h-px flex-1 bg-gradient-to-l from-transparent via-slate-700/80 to-slate-700/80" />
          </div>

          {/* MY SIDE OF THE BOARD (6-col Ruleset Layout: [ ][Char1-4][A-Deck], [ ][Item1-3][Friedhof][M-Deck]) */}
          <div className="rounded-2xl border border-indigo-500/25 bg-slate-900/55 p-2.5 space-y-2">
            {/* My Character Row */}
            <div className="grid grid-cols-6 gap-2 items-center">
              <div className="pointer-events-none" aria-hidden="true" />
              {[0, 1, 2, 3].map((cz) => {
                const ch = me.characters[cz];
                const dropKey = `my-char-${cz}`;
                const dragCanSummonHere = draggingCard?.kind === "character" && ch === null;
                const dragCanTargetHere = draggingCard?.kind === "item" && ch !== null;
                const canDropSummon = (pending?.kind === "SUMMON" && summonPaymentValid && ch === null) || dragCanSummonHere;
                const isTrapped = me.trappedCharZones.includes(cz);
                const isTutMyChar = th?.myCharZone === cz;
                return (
                  <div
                    key={cz}
                    onClick={() => handleBoardCharClick(mySeat, cz)}
                    onDragOver={(e) => {
                      if (draggingCard) {
                        e.preventDefault();
                        setDragOverKey(dropKey);
                      }
                    }}
                    onDragLeave={() => {
                      if (dragOverKey === dropKey) setDragOverKey(null);
                    }}
                    onDrop={(e) => handleDropOnMyCharZone(e, cz)}
                    className={`relative min-h-[158px] rounded-xl border border-dashed flex items-center justify-center transition ${
                      dragOverKey === dropKey
                        ? "border-emerald-300 bg-emerald-500/25 ring-2 ring-emerald-300 scale-[1.02]"
                        : isTutMyChar
                          ? `${glowZone} cursor-pointer`
                          : canDropSummon
                            ? "border-emerald-400 bg-emerald-500/15 ring-2 ring-emerald-400 cursor-pointer"
                            : isTrapped && !ch
                              ? "border-amber-500/70 bg-amber-950/25 text-[11px] text-amber-300"
                              : ch
                                ? "border-transparent"
                                : "border-slate-800 bg-slate-950/35 text-[11px] text-slate-600"
                    } ${pending?.kind === "SWAP_CHAR" && pending.targetSeat === mySeat ? "ring-2 ring-amber-400 cursor-pointer" : ""}`}
                  >
                    {isTutMyChar && (
                      <span className="pointer-events-none absolute -top-2.5 left-1/2 -translate-x-1/2 z-20 whitespace-nowrap rounded-full bg-amber-400 px-2 py-0.5 text-[9px] font-black text-slate-950 shadow-lg animate-bounce">
                        {ch ? th?.pointerLabel || "👆 Klicken!" : "👆 Hier ablegen!"}
                      </span>
                    )}
                    {ch ? (
                      <CardTile
                        cardId={ch.cardId}
                        boardChar={ch}
                        currentTurn={view.turnNumber}
                        compact
                        selected={selectedBoardChar?.seat === mySeat && selectedBoardChar.zone === cz}
                        highlight={
                          dragCanTargetHere
                            ? "playable"
                            : view.phase === "BATTLE" && isMyTurn && hasPriority && !ch.movedThisTurn
                              ? "playable"
                              : null
                        }
                        onInspect={() => setInspectedCardId(ch.cardId)}
                      />
                    ) : (
                      <span>
                        {canDropSummon ? "+ Hier ablegen" : isTrapped ? "⚠️ Fehltritt-Falle" : `Zone ${cz + 1}`}
                      </span>
                    )}
                  </div>
                );
              })}
              <DrawPileCard
                label="A-Deck"
                deck="A"
                count={me.equipDeckCount}
                clickable={!isSpectator}
                drawHighlight={needsMyDraw}
                subtitle={needsMyDraw ? "👆 Ziehen!" : isSpectator ? undefined : "Durchsuchen"}
                onClick={() => {
                  if (needsMyDraw) {
                    onAction({ type: "DRAW_PHASE_CARDS" });
                    return;
                  }
                  setDeckSearchTab("A");
                  setSidebarTab("zones");
                }}
              />
            </div>

            {/* My Item Row (6-col Ruleset Layout: [ ][Item1][Item2][Item3][Friedhof][M-Deck]) */}
            <div className="grid grid-cols-6 gap-2 items-center">
              <div className="pointer-events-none" aria-hidden="true" />
              {[0, 1, 2].map((iz) => {
                const it = me.items[iz];
                const dropKey = `my-item-${iz}`;
                const draggingZorro = draggingCard && getCard(draggingCard.cardId).name === "Zorros Schwert";
                const pendingZorro = pending?.kind === "PLAY_ITEM" && getCard(pending.cardId).name === "Zorros Schwert";
                const canStackZorro =
                  it !== null && getCard(it.cardId).name === "Zorros Schwert" && (draggingZorro || pendingZorro);
                const canDropItem =
                  (draggingCard?.kind === "item" ||
                    draggingCard?.kind === "equip" ||
                    pending?.kind === "PLAY_ITEM") &&
                  (it === null || canStackZorro);
                const eqName = it ? findEquippedCharName(mySeat, it.equippedToInstanceId) : null;
                const itemArt = it ? getInstalledCardArtUrl(it.cardId) : null;
                const isTutMyItem = th?.myItemZone === iz;
                return (
                  <div
                    key={iz}
                    onClick={() => handleBoardItemClick(mySeat, iz)}
                    onDragOver={(e) => {
                      if (draggingCard) {
                        e.preventDefault();
                        setDragOverKey(dropKey);
                      }
                    }}
                    onDragLeave={() => {
                      if (dragOverKey === dropKey) setDragOverKey(null);
                    }}
                    onDrop={(e) => handleDropOnMyItemZone(e, iz)}
                    className={`relative min-h-[76px] rounded-xl border border-dashed p-1.5 flex items-center justify-center cursor-pointer transition ${
                      dragOverKey === dropKey
                        ? "border-sky-300 bg-sky-500/25 ring-2 ring-sky-300"
                        : isTutMyItem
                          ? `${glowZone} text-[10px] font-bold text-amber-200`
                          : canDropItem
                            ? "border-sky-400 bg-sky-500/15 ring-1 ring-sky-400/70 text-[10px] font-bold text-sky-200"
                            : it
                              ? `${ITEM_STYLE[it.itemType].border} bg-slate-900/90`
                              : "border-slate-800 bg-slate-950/40 text-[10px] text-slate-600"
                    }`}
                  >
                    {isTutMyItem && (
                      <span className="pointer-events-none absolute -top-2.5 left-1/2 -translate-x-1/2 z-20 whitespace-nowrap rounded-full bg-amber-400 px-2 py-0.5 text-[9px] font-black text-slate-950 shadow-lg animate-bounce">
                        👆 Hier ablegen!
                      </span>
                    )}
                    {it ? (
                      itemArt ? (
                        <div className="relative mx-auto w-[72px] aspect-[5/7] overflow-hidden rounded-lg border border-white/25 bg-slate-950 shadow-md">
                          <img
                            src={itemArt}
                            alt={getCard(it.cardId).name}
                            className="h-full w-full object-cover"
                          />
                          {it.stackedCards && it.stackedCards.length > 1 && (
                            <span className="absolute right-0.5 top-0.5 rounded bg-slate-950/90 px-1 text-[8px] font-black text-amber-300 border border-amber-400/60">
                              ×{it.stackedCards.length}
                            </span>
                          )}
                          {(eqName || (it.blockedAttribute && it.forcedAttribute)) && (
                            <div className="absolute inset-x-0.5 bottom-0.5 rounded bg-slate-950/88 px-1 py-0.5 text-center text-[7.5px] font-bold text-emerald-200 truncate border border-white/15">
                              {eqName ? `🗡️ ${eqName}` : `🚫${it.blockedAttribute}/⚔️${it.forcedAttribute}`}
                            </div>
                          )}
                        </div>
                      ) : (
                        <div className="w-full text-center space-y-1">
                          <div className="truncate text-[11px] font-bold text-white leading-tight">
                            {getCard(it.cardId).name}
                            {it.stackedCards && it.stackedCards.length > 1 ? ` ×${it.stackedCards.length}` : ""}
                          </div>
                          <div className="text-[9px] text-slate-400">
                            {eqName ? `🗡️ → ${eqName}` : it.itemType}
                          </div>
                          {it.blockedAttribute && it.forcedAttribute && (
                            <div className="text-[8px] font-bold text-amber-300">
                              🚫{it.blockedAttribute} / ⚔️{it.forcedAttribute}
                            </div>
                          )}
                        </div>
                      )
                    ) : canDropItem ? (
                      `+ Item ${iz + 1} ablegen`
                    ) : (
                      `Item ${iz + 1}`
                    )}
                  </div>
                );
              })}
              <button
                onClick={() => {
                  setDeckSearchTab(mySeat === 0 ? "G0" : "G1");
                  setSidebarTab("zones");
                }}
                className="rounded-xl border border-slate-700 bg-slate-950/60 p-2 text-center text-[10px] hover:bg-slate-800 cursor-pointer"
              >
                <div className="font-bold text-slate-300">Friedhof</div>
                <div className="text-base font-black text-white">{me.graveyard.length}</div>
              </button>
              <DrawPileCard
                label="M-Deck"
                deck="M"
                count={me.mainDeckCount}
                clickable={!isSpectator}
                drawHighlight={needsMyDraw && view.turnNumber > 1}
                subtitle={
                  needsMyDraw && view.turnNumber > 1
                    ? "👆 Ziehen!"
                    : isSpectator
                      ? undefined
                      : "Durchsuchen"
                }
                onClick={() => {
                  if (needsMyDraw) {
                    onAction({ type: "DRAW_PHASE_CARDS" });
                    return;
                  }
                  setDeckSearchTab("M");
                  setSidebarTab("zones");
                }}
              />
            </div>

            {/* My Stats + Hand */}
            <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-slate-800/80">
              <div className="flex items-center gap-2">
                <PlayerAvatar name={me.name} avatar={me.avatar} size="xs" />
                <span className="text-sm font-extrabold text-white">{me.name}</span>
                <div className="flex items-center gap-0.5">
                  {Array.from({ length: 6 }).map((_, i) => (
                    <Heart
                      key={i}
                      className={`h-4 w-4 ${i < me.lp ? "fill-emerald-400 text-emerald-400" : "text-slate-700"}`}
                    />
                  ))}
                  <span className="ml-1 text-xs font-bold text-emerald-300">{me.lp} LP</span>
                </div>
                {me.chosenAttributes.map((a) => (
                  <span key={a} className={`rounded px-1.5 py-0.5 text-[10px] font-bold border ${ATTRIBUTE_STYLE[a].badge}`}>
                    {ATTRIBUTE_STYLE[a].icon} {a}
                  </span>
                ))}
              </div>
              <div className="text-[11px] text-slate-400">
                M-Hand: <strong className="text-amber-300">{me.handMCount}</strong> (End-Limit: 5) • A-Hand:{" "}
                <strong className="text-sky-300">{me.handACount}/3</strong>
              </div>
            </div>

            {/* My Hand Cards (M-Hand + A-Hand; hidden backs for spectators unless player opted in) */}
            {me.handM ? (
              <div className="flex flex-wrap gap-3">
                <div className="flex-1 min-w-[260px]">
                  <div className="flex items-center justify-between text-[10px] font-bold uppercase tracking-wider text-amber-300 mb-1">
                    <span>
                      Main-Hand ({me.handM.length}) – {me.name}
                      {view.mode === "hotseat" && !isSpectator ? " (aktive Hotseat-Ansicht)" : ""}
                    </span>
                    {!isSpectator && (
                      <span className="text-[10px] font-normal normal-case text-slate-400">
                        Ziehen oder klicken zum Ausspielen
                      </span>
                    )}
                  </div>
                  <div className="flex gap-2 overflow-x-auto pb-1 pt-3">
                    {me.handM.map((inst) => {
                      const isTutCard = th?.handCardId === inst.cardId;
                      const dimmedByTut = tutorialGuided && !!th?.handCardId && !isTutCard;
                      return (
                      <div
                        key={inst.instanceId}
                        className={`relative shrink-0 rounded-xl transition-opacity ${isTutCard ? glowBtn : ""} ${
                          dimmedByTut ? "opacity-45" : ""
                        }`}
                      >
                        {isTutCard && (
                          <span className="pointer-events-none absolute -top-2.5 left-1/2 -translate-x-1/2 z-20 whitespace-nowrap rounded-full bg-amber-400 px-2 py-0.5 text-[9px] font-black text-slate-950 shadow-lg animate-bounce">
                            {th?.pointerLabel || "👆 Spielen!"}
                          </span>
                        )}
                        <CardTile
                          cardId={inst.cardId}
                          compact
                          draggable={!isSpectator && !mustDiscardEnd && !dimmedByTut}
                          onDragStart={isSpectator || dimmedByTut ? undefined : (e) => handleHandDragStart(e, inst, "M")}
                          onDragEnd={isSpectator ? undefined : handleHandDragEnd}
                          selected={
                            !isSpectator &&
                            (pending?.kind === "SUMMON" || pending?.kind === "PLAY_ITEM") &&
                            pending.instanceId === inst.instanceId
                          }
                          highlight={mustDiscardEnd ? "target" : isTutCard ? "playable" : null}
                          onClick={() => handleHandClick(inst, "M")}
                          onInspect={() => setInspectedCardId(inst.cardId)}
                        />
                      </div>
                      );
                    })}
                  </div>
                </div>

                <div className="shrink-0">
                  <div className="text-[10px] font-bold uppercase tracking-wider text-sky-300 mb-1">
                    A-Hand ({me.handA?.length ?? 0}/3)
                  </div>
                  <div className="flex gap-2 overflow-x-auto pb-1 pt-3">
                    {(me.handA ?? []).map((inst) => {
                      const isTutCard = th?.handCardId === inst.cardId;
                      const dimmedByTut = tutorialGuided && !!th?.handCardId && !isTutCard;
                      return (
                      <div
                        key={inst.instanceId}
                        className={`relative shrink-0 rounded-xl transition-opacity ${isTutCard ? glowBtn : ""} ${
                          dimmedByTut ? "opacity-45" : ""
                        }`}
                      >
                        {isTutCard && (
                          <span className="pointer-events-none absolute -top-2.5 left-1/2 -translate-x-1/2 z-20 whitespace-nowrap rounded-full bg-amber-400 px-2 py-0.5 text-[9px] font-black text-slate-950 shadow-lg animate-bounce">
                            {th?.pointerLabel || "👆 Spielen!"}
                          </span>
                        )}
                        <CardTile
                          cardId={inst.cardId}
                          compact
                          draggable={!isSpectator && !dimmedByTut}
                          onDragStart={isSpectator || dimmedByTut ? undefined : (e) => handleHandDragStart(e, inst, "A")}
                          onDragEnd={isSpectator ? undefined : handleHandDragEnd}
                          selected={!isSpectator && pending?.kind === "PLAY_ITEM" && pending.instanceId === inst.instanceId}
                          highlight={isTutCard ? "playable" : null}
                          onClick={() => handleHandClick(inst, "A")}
                          onInspect={() => setInspectedCardId(inst.cardId)}
                        />
                      </div>
                      );
                    })}
                  </div>
                </div>
              </div>
            ) : (
              <div className="flex items-center justify-between gap-2 py-1">
                <div className="flex items-center gap-1.5 flex-wrap">
                  {Array.from({ length: me.handMCount }).map((_, i) => (
                    <HiddenHandCardBack key={`mm-${i}`} deck="M" />
                  ))}
                  {Array.from({ length: me.handACount }).map((_, i) => (
                    <HiddenHandCardBack key={`ma-${i}`} deck="A" />
                  ))}
                </div>
                <span className="text-[10px] text-slate-500">Hand verdeckt (Fair-Play)</span>
              </div>
            )}
          </div>
        </div>

        {/* RIGHT SIDEBAR: Command Dock + Inspector + Battle Log + Deck/Graveyard */}
        <aside className="xl:col-span-4 2xl:col-span-3 border-t xl:border-t-0 xl:border-l border-slate-800 bg-slate-900/80 flex flex-col max-h-[calc(100vh-52px)]">
          {/* DEDICATED COMMAND & GUIDANCE DOCK (replaces cluttered middle bar) */}
          <div className="border-b border-slate-800 bg-slate-950/90 p-3 space-y-2.5">
            {/* Step-by-Step Guidance Box */}
            {isSpectator ? (
              <div className="rounded-xl border border-sky-500/50 bg-sky-950/30 p-2.5 space-y-2">
                <div className="flex items-center justify-between text-xs font-extrabold text-sky-200">
                  <span>👁️ Zuschauer-Modus</span>
                  <span className="text-[11px] font-mono text-slate-300">
                    Zug {view.turnNumber} • {view.phase}
                  </span>
                </div>
                <p className="text-[11px] text-slate-300 leading-snug">
                  Am Zug: <strong className="text-white">{view.players[view.activeSeat].name}</strong>
                  {view.prioritySeat !== null && view.prioritySeat !== view.activeSeat
                    ? ` (Reaktion: ${view.players[view.prioritySeat].name})`
                    : ""}
                  . Klicke auf beliebige Karten auf dem Feld oder im Friedhof für Details.
                </p>
                {view.chain.length > 0 && (
                  <div className="space-y-1">
                    {view.chain.map((link, idx) => (
                      <div
                        key={link.id}
                        className={`rounded-lg px-2 py-1 text-[11px] font-semibold border ${
                          link.negated || link.destroyed
                            ? "bg-rose-950/70 border-rose-500/50 text-rose-300 line-through"
                            : "bg-slate-900/90 border-violet-400/50 text-white"
                        }`}
                      >
                        #{idx + 1} {link.label}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            ) : pending?.kind === "SUMMON" && summonCardDef ? (
              <div className="rounded-xl border border-indigo-500/60 bg-indigo-950/40 p-2.5 space-y-2 text-xs">
                <div className="flex items-center justify-between">
                  <span className="font-extrabold text-indigo-200">
                    ✨ {summonCardDef.name} beschwören ({summonCardDef.hp} HP)
                  </span>
                  <button
                    onClick={() => setPending(null)}
                    className="rounded bg-slate-800 px-2 py-0.5 text-[11px] text-slate-300 hover:bg-slate-700 cursor-pointer"
                  >
                    Abbrechen
                  </button>
                </div>
                <div className="grid grid-cols-2 gap-1.5">
                  <button
                    disabled={
                      tutorialGuided ||
                      me.freeSummonUsed ||
                      (![summonCardDef.attribute, ...summonCardDef.secondaryAttributes].some((a) =>
                        me.chosenAttributes.includes(a)
                      ) &&
                        !(
                          (summonCardDef.name === "Kisame" || summonCardDef.name === "Hidan") &&
                          me.items.some((it) => it && getCard(it.cardId).name === "Akatsuki-Versammlung")
                        ))
                    }
                    onClick={() => setPending({ ...pending, useFreeSummon: true })}
                    className={`rounded-lg px-2 py-1.5 text-[11px] font-bold border cursor-pointer disabled:opacity-35 ${
                      pending.useFreeSummon
                        ? "bg-emerald-600 border-emerald-400 text-white"
                        : "bg-slate-900 border-slate-700 text-slate-300"
                    }`}
                  >
                    ✨ Gratisbeschwörung
                  </button>
                  <button
                    disabled={tutorialGuided}
                    onClick={() => setPending({ ...pending, useFreeSummon: false })}
                    className={`rounded-lg px-2 py-1.5 text-[11px] font-bold border cursor-pointer disabled:opacity-35 ${
                      !pending.useFreeSummon
                        ? "bg-amber-600 border-amber-400 text-white"
                        : "bg-slate-900 border-slate-700 text-slate-300"
                    }`}
                  >
                    ⚡ HP ({me.hpAllowanceRemaining} frei)
                  </button>
                </div>
                {!pending.useFreeSummon && me.characters.some(Boolean) && (
                  <div className="flex flex-wrap gap-1 text-[11px]">
                    {me.characters.map((ch, z) => {
                      if (!ch) return null;
                      const paid = pending.hpPayments[z] ?? 0;
                      return (
                        <span key={z} className="inline-flex items-center gap-1 rounded bg-slate-900 px-2 py-0.5 border border-slate-700">
                          {getCard(ch.cardId).name} ({ch.currentHp}):
                          <button
                            onClick={() =>
                              setPending({
                                ...pending,
                                hpPayments: { ...pending.hpPayments, [z]: Math.max(0, paid - 10) },
                              })
                            }
                            className="px-1 text-rose-300 font-bold cursor-pointer"
                          >
                            −
                          </button>
                          <strong className="text-amber-300">{paid}</strong>
                          <button
                            onClick={() =>
                              setPending({
                                ...pending,
                                hpPayments: { ...pending.hpPayments, [z]: Math.min(ch.currentHp, paid + 10) },
                              })
                            }
                            className="px-1 text-emerald-300 font-bold cursor-pointer"
                          >
                            +
                          </button>
                        </span>
                      );
                    })}
                  </div>
                )}
                <div className={`text-[11px] font-bold ${summonPaymentValid ? "text-emerald-300" : "text-rose-300"}`}>
                  {summonPaymentValid
                    ? "👉 Klicke jetzt auf eine freie eigene Charakterzone (1–4)!"
                    : `Noch ${Math.max(0, neededFromAllowance - me.hpAllowanceRemaining)} HP von eigenen Charakteren nötig.`}
                </div>
              </div>
            ) : pending?.kind === "PLAY_ITEM" ? (
              <div className="rounded-xl border border-sky-500/60 bg-sky-950/40 p-2.5 space-y-2 text-xs">
                <div className="flex items-center justify-between">
                  <span className="font-extrabold text-sky-200">⚡ {getCard(pending.cardId).name}</span>
                  <button
                    onClick={() => setPending(null)}
                    className="rounded bg-slate-800 px-2 py-0.5 text-[11px] text-slate-300 cursor-pointer"
                  >
                    Abbrechen
                  </button>
                </div>
                <p className="text-[11px] text-slate-300">
                  {pending.needsTarget === "equip"
                    ? "👉 Klicke auf eine freie Item-Zone (1–3) – danach wählst du den Charakter zum Ausrüsten!"
                    : "👉 Klicke zuerst auf eine freie Item-Zone (1–3) – danach wählst du bei Bedarf das Ziel (oder klicke direkt ein Ziel):"}
                </p>
                {pending.needsTarget !== "equip" && !(tutorialGuided && th?.myItemZone !== undefined) && (
                  <button
                    onClick={() => {
                      onAction({
                        type: "PLAY_ITEM",
                        instanceId: pending.instanceId,
                        fromHand: pending.fromHand,
                      });
                      setPending(null);
                    }}
                    className="w-full rounded-lg bg-sky-600 py-2 text-xs font-bold text-white hover:bg-sky-500 cursor-pointer"
                  >
                    ⚡ Direkt aktivieren
                  </button>
                )}
              </div>
            ) : pending?.kind === "USE_MOVE" ? (() => {
              const pendingAtkChar = me.characters[pending.charZone];
              const pendingAtkMove = pendingAtkChar ? getCharacterMoves(pendingAtkChar)[pending.moveIndex] : null;
              const oppOnly = !!pendingAtkMove?.hitsOpposite;
              const canDirectNow =
                !!pendingAtkMove?.isAttack &&
                !oppOnly &&
                canCharacterAttackDirect({
                  ...opp,
                  deckList: null,
                  mainDeck: [],
                  equipDeck: [],
                  handM: [],
                  handA: [],
                  kuromeKilledLastRound: [],
                  kuromeKilledThisRound: [],
                  roterFadenMillUsedTurn: -1,
                  interactedAnyThisTurn: false,
                });
              return (
              <div className="rounded-xl border border-rose-500/60 bg-rose-950/40 p-2.5 space-y-2 text-xs">
                <div className="flex items-center justify-between">
                  <span className="font-extrabold text-rose-200">⚔️ Move-Ziel auswählen</span>
                  <button
                    onClick={() => setPending(null)}
                    className="rounded bg-slate-800 px-2 py-0.5 text-[11px] text-slate-300 cursor-pointer"
                  >
                    Abbrechen
                  </button>
                </div>
                <p className="text-[11px] text-slate-300">
                  {oppOnly
                    ? `👉 „${pendingAtkMove?.name}“ greift immer den gegenüberliegenden Charakter (Zone ${pending.charZone + 1}) an – direkter Angriff ist nicht möglich.`
                    : "👉 Klicke auf den Ziel-Charakter auf dem Feld."}
                </p>
                {canDirectNow && (
                  <button
                    onClick={() => {
                      onAction({
                        type: "USE_MOVE",
                        charZone: pending.charZone,
                        moveIndex: pending.moveIndex,
                        targetSeat: oppSeat,
                        targetZone: "DIRECT",
                      });
                      setPending(null);
                    }}
                    className={`w-full rounded-lg bg-rose-600 py-2 text-xs font-bold text-white hover:bg-rose-500 animate-pulse cursor-pointer ${
                      th?.button === "direct_attack" ? glowBtn : ""
                    }`}
                  >
                    💥 Direkter Angriff auf {opp.name} (−1 LP)
                  </button>
                )}
              </div>
              );
            })() : pending?.kind === "SWAP_CHAR" ? (
              <div className="rounded-xl border border-amber-500/60 bg-amber-950/40 p-2.5 flex items-center justify-between text-xs">
                <span className="font-bold text-amber-200">🔄 Ziel-Zone auf derselben Seite klicken</span>
                <button
                  onClick={() => setPending(null)}
                  className="rounded bg-slate-800 px-2 py-0.5 text-[11px] text-slate-300 cursor-pointer"
                >
                  Abbrechen
                </button>
              </div>
            ) : (
              <div
                className={`rounded-xl border p-2.5 space-y-2 ${
                  needsMyDraw
                    ? "border-emerald-500/70 bg-emerald-950/35"
                    : view.chain.length > 0
                      ? "border-violet-500/70 bg-violet-950/35"
                      : hasPriority
                        ? "border-indigo-500/50 bg-indigo-950/30"
                        : "border-slate-800 bg-slate-900/60"
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="text-xs font-extrabold text-white">
                    {needsMyDraw
                      ? `🃏 Draw-Phase (Zug ${view.turnNumber})`
                      : view.chain.length > 0
                        ? "⛓️ Reaktionskette (LIFO)"
                        : mustDiscardEnd
                          ? "🗑️ Handlimit (max. 5 M)"
                          : !hasPriority
                            ? `⏳ ${opp.name} ist dran`
                            : !isMyTurn
                              ? `⚡ Reaktionsfenster (${me.name})`
                              : view.phase === "MAIN"
                                ? `✨ Main-Phase (${me.name})`
                                : view.phase === "BATTLE"
                                  ? `⚔️ Battle-Phase (${me.name})`
                                  : `Phase: ${view.phase}`}
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      setAutoPassMode((m) => (m === "smart" ? "always" : m === "always" ? "off" : "smart"))
                    }
                    title={
                      autoPassMode === "smart"
                        ? "Smart Auto-Pass (Standard): überspringt Reaktionsfenster automatisch, wenn du kein spielbares Quick-Item / keine aktive Fähigkeit hast"
                        : autoPassMode === "always"
                          ? "Immer Auto-Pass: überspringt alle Reaktionsfenster automatisch"
                          : "Auto-Pass AUS (Bluff-Modus): fragt bei jedem Reaktionsfenster nach"
                    }
                    className={`rounded-md px-2 py-0.5 text-[10px] font-bold border cursor-pointer ${
                      autoPassMode === "smart"
                        ? "bg-emerald-600/30 border-emerald-400 text-emerald-200"
                        : autoPassMode === "always"
                          ? "bg-amber-600/30 border-amber-400 text-amber-200"
                          : "bg-slate-900 border-slate-700 text-slate-400 hover:text-white"
                    }`}
                  >
                    ⚡ Auto-Pass:{" "}
                    {autoPassMode === "smart" ? "SMART" : autoPassMode === "always" ? "IMMER" : "AUS"}
                  </button>
                </div>

                {/* Show EXACTLY what you are reacting to (#10!) */}
                {view.lastEventLabel && hasPriority && !needsMyDraw && (!isMyTurn || view.chain.length > 0) && (
                  <div className="rounded-lg border border-amber-400/55 bg-amber-950/50 px-2.5 py-1.5 text-[11px] font-bold text-amber-200">
                    🎯 Reaktion auf: <span className="text-white">{view.lastEventLabel}</span>
                  </div>
                )}

                {/* Clear 1-sentence instruction */}
                <p className="text-[11px] text-slate-300 leading-snug">
                  {needsMyDraw
                    ? view.turnNumber === 1
                      ? "1. Zug: Klicke auf dein leuchtendes A-Deck oder den Button unten, um 1 A-Karte zu ziehen."
                      : "Klicke auf dein leuchtendes M-/A-Deck oder den Button unten, um je 1 Karte zu ziehen."
                    : view.chain.length > 0
                      ? hasPriority
                        ? "Spiele ein Quick-Item / eine aktive Fähigkeit zum Anketten oder klicke auf „Nicht reagieren“."
                        : `Warte auf Reaktion von ${opp.name}...`
                      : mustDiscardEnd
                        ? `Wirf ${(me.handM?.length ?? 0) - 5} M-Karte(n) per Klick aus deiner Hand ab.`
                        : !hasPriority
                          ? `Warte auf die Aktion von ${opp.name}...`
                          : !isMyTurn
                            ? "Du darfst ein Quick-Item oder eine aktive Fähigkeit nutzen – oder direkt weiterklicken."
                            : view.phase === "MAIN"
                              ? "Ziehe Charaktere auf Zone 1–4 oder Items auf Item 1–3 (oder klicke sie an)."
                              : view.phase === "BATTLE"
                                ? "Klicke einen deiner Charaktere auf dem Feld an und wähle unten seinen Move."
                                : ""}
                </p>

                {/* Active Chain links (compact inside dock) */}
                {view.chain.length > 0 && (
                  <div className="space-y-1">
                    {view.chain.map((link, idx) => (
                      <div
                        key={link.id}
                        className={`rounded-lg px-2 py-1 text-[11px] font-semibold border ${
                          link.negated || link.destroyed
                            ? "bg-rose-950/70 border-rose-500/50 text-rose-300 line-through"
                            : "bg-slate-900/90 border-violet-400/50 text-white"
                        }`}
                      >
                        #{idx + 1} {link.label}
                      </div>
                    ))}
                  </div>
                )}

                {/* Compact Turn Resource Badges */}
                {view.phase === "MAIN" && isMyTurn && (
                  <div className="flex flex-wrap gap-1.5 text-[10px] font-bold">
                    <span className="rounded bg-emerald-500/15 border border-emerald-500/40 px-2 py-0.5 text-emerald-200">
                      Gratis: {me.freeSummonUsed ? "Verbraucht" : "Bereit"}
                    </span>
                    <span className="rounded bg-amber-500/15 border border-amber-500/40 px-2 py-0.5 text-amber-200">
                      Freibetrag: {me.hpAllowanceRemaining} HP
                    </span>
                    {me.cannotSummonThisTurn && (
                      <span className="rounded bg-rose-500/20 border border-rose-500/50 px-2 py-0.5 text-rose-200">
                        🚫 Kein Beschwören
                      </span>
                    )}
                    {(me.cannotAttackThisTurn || me.cannotUseMovesThisTurn) && (
                      <span className="rounded bg-rose-500/20 border border-rose-500/50 px-2 py-0.5 text-rose-200">
                        🚫 {me.cannotUseMovesThisTurn ? "Keine Moves" : "Keine Angriffe"}
                      </span>
                    )}
                    {me.strategistCharZone !== null && (
                      <span className="rounded bg-indigo-500/20 border border-indigo-400/50 px-2 py-0.5 text-indigo-200">
                        🎯 Stratege Z{me.strategistCharZone + 1}
                      </span>
                    )}
                    {me.items.some((it) => it && getCard(it.cardId).name === "Akatsuki-Versammlung") && (
                      <span className="rounded bg-rose-950/70 border border-rose-500/60 px-2 py-0.5 text-rose-200">
                        ☁️ Akatsuki:{" "}
                        {
                          ["Kisame", "Amaterasu", "Hidan", "Kopfgeld", "Menschenmarionette", "Kunst der Explosion"].filter(
                            (n) => me.playedCardNamesAllGame.includes(n)
                          ).length
                        }
                        /6
                      </span>
                    )}
                  </div>
                )}

                {/* Primary Phase / Action Buttons (always cleanly here in the Side Dock!) */}
                <div className="flex flex-col gap-1.5 pt-0.5">
                  {needsMyDraw && (
                    <button
                      onClick={() => onAction({ type: "DRAW_PHASE_CARDS" })}
                      className={`w-full rounded-xl bg-emerald-600 py-2.5 text-xs font-extrabold text-white hover:bg-emerald-500 shadow-lg shadow-emerald-600/25 cursor-pointer ${
                        th?.button === "draw_pile" ? glowBtn : ""
                      }`}
                    >
                      {th?.button === "draw_pile" ? "👆 " : ""}🃏{" "}
                      {view.turnNumber === 1 ? "1 A-Karte ziehen (1. Zug)" : "Karten ziehen (1 M + 1 A)"}
                    </button>
                  )}

                  {hasPriority && view.chain.length > 0 && (
                    <div className="flex gap-1.5">
                      <button
                        onClick={() => onAction({ type: "PASS_PRIORITY" })}
                        className={`flex-1 rounded-xl bg-emerald-600 py-2 text-xs font-extrabold text-white hover:bg-emerald-500 cursor-pointer ${
                          th?.button === "pass_priority" ? glowBtn : ""
                        }`}
                      >
                        {th?.button === "pass_priority" ? "👆 " : ""}✓ Nicht reagieren (Auflösen)
                      </button>
                      {showSandboxBar && (
                        <button
                          onClick={() => onAction({ type: "SANDBOX_NEGATE_CHAIN_TOP" })}
                          className="rounded-xl bg-rose-700 px-2.5 py-2 text-xs font-bold text-white cursor-pointer"
                        >
                          Negieren
                        </button>
                      )}
                    </div>
                  )}

                  {hasPriority && view.chain.length === 0 && !isMyTurn && (
                    <button
                      onClick={() => onAction({ type: "PASS_PRIORITY" })}
                      className={`w-full rounded-xl bg-emerald-600 py-2 text-xs font-extrabold text-white hover:bg-emerald-500 shadow cursor-pointer ${
                        th?.button === "pass_priority" ? glowBtn : ""
                      }`}
                    >
                      {th?.button === "pass_priority" ? "👆 " : ""}
                      {view.phase === "DRAW"
                        ? "✓ Weiter → Main-Phase"
                        : view.phase === "END"
                          ? "✓ Weiter → Nächster Zug"
                          : "✓ Nicht reagieren / Weiter"}
                    </button>
                  )}

                  {isMyTurn && hasPriority && view.chain.length === 0 && view.phase === "MAIN" && (
                    <div className="grid grid-cols-2 gap-1.5">
                      <button
                        disabled={
                          !me.characters.some(Boolean) ||
                          (tutorialGuided && th?.button !== "phase_battle")
                        }
                        title={
                          tutorialGuided && th?.button !== "phase_battle"
                            ? "Führe zuerst den gold markierten Tutorial-Schritt aus"
                            : me.characters.some(Boolean)
                              ? "In die Battle-Phase wechseln"
                              : "Du hast noch keinen Charakter auf dem Feld"
                        }
                        onClick={() => onAction({ type: "ADVANCE_PHASE", targetPhase: "BATTLE" })}
                        className={`inline-flex items-center justify-center gap-1 rounded-xl bg-rose-600 py-2 text-xs font-extrabold text-white hover:bg-rose-500 disabled:opacity-35 disabled:cursor-not-allowed cursor-pointer ${
                          th?.button === "phase_battle" ? glowBtn : ""
                        }`}
                      >
                        {th?.button === "phase_battle" ? "👆 " : ""}
                        <Swords className="h-3.5 w-3.5" /> Battle-Phase
                      </button>
                      <button
                        disabled={tutorialGuided && th?.button !== "phase_end"}
                        title={
                          tutorialGuided && th?.button !== "phase_end"
                            ? "Führe zuerst den gold markierten Tutorial-Schritt aus"
                            : undefined
                        }
                        onClick={() => onAction({ type: "ADVANCE_PHASE", targetPhase: "END" })}
                        className={`rounded-xl bg-indigo-600 py-2 text-xs font-extrabold text-white hover:bg-indigo-500 disabled:opacity-35 disabled:cursor-not-allowed cursor-pointer ${
                          th?.button === "phase_end" ? glowBtn : ""
                        }`}
                      >
                        {th?.button === "phase_end" ? "👆 " : ""}Zug beenden →
                      </button>
                    </div>
                  )}

                  {isMyTurn && hasPriority && view.chain.length === 0 && view.phase === "BATTLE" && (
                    <button
                      disabled={tutorialGuided && th?.button !== "phase_end"}
                      title={
                        tutorialGuided && th?.button !== "phase_end"
                          ? "Führe zuerst noch die markierten Angriffe aus"
                          : undefined
                      }
                      onClick={() => onAction({ type: "ADVANCE_PHASE", targetPhase: "END" })}
                      className={`w-full rounded-xl bg-indigo-600 py-2 text-xs font-extrabold text-white hover:bg-indigo-500 disabled:opacity-35 disabled:cursor-not-allowed cursor-pointer ${
                        th?.button === "phase_end" ? glowBtn : ""
                      }`}
                    >
                      {th?.button === "phase_end" ? "👆 " : ""}Battle beenden → End-Phase
                    </button>
                  )}
                </div>
              </div>
            )}
          </div>

          <div className="grid grid-cols-3 border-b border-slate-800 text-xs font-bold">
            <button
              onClick={() => setSidebarTab("inspect")}
              className={`py-2.5 cursor-pointer ${
                sidebarTab === "inspect" ? "bg-indigo-600/25 text-indigo-300 border-b-2 border-indigo-400" : "text-slate-400"
              }`}
            >
              <Sparkles className="inline h-3.5 w-3.5 mr-1" /> Karte
            </button>
            <button
              onClick={() => setSidebarTab("log")}
              className={`py-2.5 cursor-pointer ${
                sidebarTab === "log" ? "bg-indigo-600/25 text-indigo-300 border-b-2 border-indigo-400" : "text-slate-400"
              }`}
            >
              <ScrollText className="inline h-3.5 w-3.5 mr-1" /> Log ({view.log.length})
            </button>
            <button
              onClick={() => setSidebarTab("zones")}
              className={`py-2.5 cursor-pointer ${
                sidebarTab === "zones" ? "bg-indigo-600/25 text-indigo-300 border-b-2 border-indigo-400" : "text-slate-400"
              }`}
            >
              <Search className="inline h-3.5 w-3.5 mr-1" /> Decks
            </button>
          </div>

          <div className="flex-1 overflow-y-auto p-3 space-y-3">
            {sidebarTab === "inspect" && (
              <>
                {activeInspectedCard ? (
                  <CardDetailPanel
                    card={activeInspectedCard}
                    boardChar={selectedCharObj}
                    currentTurn={view.turnNumber}
                  />
                ) : (
                  <div className="rounded-xl border border-slate-800 bg-slate-950/50 p-4 text-center text-xs text-slate-500">
                    Klicke oder fahre über eine Karte, um Details, Moves und Hybrid-Aktionen zu sehen.
                  </div>
                )}

                {/* Board Character Actions (Moves, Active Ability, optional Hybrid Sandbox Controls) */}
                {!isSpectator && selectedBoardChar && selectedCharObj && (selectedBoardChar.seat === mySeat || showSandboxBar) && (() => {
                  const selCard = getCharacterCard(selectedCharObj.cardId);
                  const shutdownActive =
                    view.players[0].items.some((it) => it && getCard(it.cardId).name === "Shutdown") ||
                    view.players[1].items.some((it) => it && getCard(it.cardId).name === "Shutdown");
                  const currentRound = Math.ceil(view.turnNumber / 2);
                  const isManuallyActivatable = selCard !== null && isCharacterAbilityManuallyActivatable(selCard);
                  const isSasuke = selCard?.name === "Sasuke";
                  const sasukeCanUse =
                    isSasuke &&
                    (!selectedCharObj.sasukeAmaterasuUsed ||
                      selectedCharObj.sasukeMoveBurnUsedRound !== currentRound);
                  const takemichiCanUse =
                    selCard?.name === "Takemichi" && selectedCharObj.takemichiUsedRound !== currentRound;
                  const frankyCanUse =
                    selCard?.name === "Franky" &&
                    selectedCharObj.counters > 0 &&
                    !selectedCharObj.interactedThisTurn;
                  const bakugoCanUse =
                    selCard?.name === "Bakugo" &&
                    view.phase === "BATTLE" &&
                    isMyTurn &&
                    !selectedCharObj.movedThisTurn &&
                    selectedCharObj.counters >= 2;
                  const rockLeeCanUse =
                    selCard?.name === "Rock Lee" &&
                    !selectedCharObj.abilityUsed &&
                    view.phase === "BATTLE" &&
                    isMyTurn &&
                    !selectedCharObj.movedThisTurn;
                  const canShowActiveAbilityBtn =
                    hasPriority &&
                    !selectedCharObj.abilityDisabled &&
                    !shutdownActive &&
                    isManuallyActivatable &&
                    (isSasuke
                      ? sasukeCanUse
                      : selCard!.name === "Takemichi"
                        ? takemichiCanUse
                        : selCard!.name === "Franky"
                          ? frankyCanUse
                          : selCard!.name === "Bakugo"
                            ? bakugoCanUse
                            : selCard!.name === "Rock Lee"
                              ? rockLeeCanUse
                              : !selectedCharObj.abilityUsed ||
                                (selCard!.name === "Chrollo" &&
                                  selectedCharObj.equips.some((e) => getCard(e.cardId).name === "Lesezeichen") &&
                                  selectedCharObj.extraMoves.length < 2));
                  const SELF_TARGET_MOVES = new Set([
                    "Sekke Magnum Cannon Ball",
                    "Sekke Shooting Star",
                    "Travel",
                    "Nest des Wasserdrachen",
                    "Valkyrie Dress",
                    "Schlachtruf",
                    "Schwarzes Loch",
                    "Wool Shield",
                    "March of the Dead",
                    "Explodierende Wasserschockwelle",
                    "Full Cowl",
                    "Byakugou no In",
                    "Skywalk",
                    "Bankett des Vielfraß",
                    "Real Double",
                    "Stun Grenade",
                    "Clutch",
                    "Kartentausch",
                    "Ass im Ärmel",
                    "Kraft tanken",
                  ]);

                  return (
                  <div className="rounded-xl border border-slate-800 bg-slate-950/75 p-3 space-y-3 text-xs">
                    {/* Battle Moves (only for own character in Battle Phase) */}
                    {selectedBoardChar.seat === mySeat && (
                      <div className="space-y-1.5">
                        <div className="text-[11px] font-bold uppercase tracking-wider text-amber-300">
                          Aktionen ({getCard(selectedCharObj.cardId).name})
                        </div>
                        {view.phase === "BATTLE" && isMyTurn && hasPriority && !selectedCharObj.movedThisTurn && (
                          <div className="space-y-1">
                            {getCharacterMoves(selectedCharObj).map((m, idx) => {
                              const locked = selectedCharObj.lockedMoveIndices.includes(idx);
                              const isLeorioAutoFaust =
                                selCard?.name === "Leorio" && m.name === "Faust" && selectedCharObj.counters >= 1;
                              const isSelfMove = SELF_TARGET_MOVES.has(m.name) || isLeorioAutoFaust;
                              const lockedByTutMove =
                                tutorialGuided &&
                                th?.button === "move_btn" &&
                                idx !== (th.preferredMoveIndex ?? 0);
                              return (
                                <button
                                  key={idx}
                                  disabled={locked || lockedByTutMove}
                                  onClick={() => {
                                    if (lockedByTutMove) return;
                                    if (isSelfMove) {
                                      onAction({
                                        type: "USE_MOVE",
                                        charZone: selectedBoardChar.zone,
                                        moveIndex: idx,
                                        targetSeat: mySeat,
                                        targetZone: selectedBoardChar.zone,
                                      });
                                    } else {
                                      setPending({
                                        kind: "USE_MOVE",
                                        charZone: selectedBoardChar.zone,
                                        moveIndex: idx,
                                      });
                                    }
                                  }}
                                  className={`w-full rounded-lg bg-rose-600/90 px-3 py-1.5 text-left font-bold text-white hover:bg-rose-500 disabled:opacity-35 disabled:cursor-not-allowed cursor-pointer ${
                                    th?.button === "move_btn" && idx === (th.preferredMoveIndex ?? 0) ? glowBtn : ""
                                  }`}
                                >
                                  {th?.button === "move_btn" && idx === (th.preferredMoveIndex ?? 0) ? "👆 " : ""}
                                  {locked ? "🔒" : isSelfMove ? "✨" : "⚔️"} Move {idx + 1}: {m.name}{" "}
                                  {m.damageFormula || (m.damage ? `(${m.damage})` : "")}
                                  {isLeorioAutoFaust
                                    ? selectedCharObj.counters === 1
                                      ? " (Item zerstören)"
                                      : " (−1 LP!)"
                                    : ""}
                                </button>
                              );
                            })}
                          </div>
                        )}

                        {canShowActiveAbilityBtn && (
                          <button
                            disabled={tutorialGuided && th?.button !== "ability_btn"}
                            onClick={() =>
                              onAction({
                                type: "ACTIVATE_ABILITY",
                                charZone: selectedBoardChar.zone,
                              })
                            }
                            className={`w-full rounded-lg bg-violet-600 px-3 py-1.5 font-bold text-white hover:bg-violet-500 disabled:opacity-35 disabled:cursor-not-allowed cursor-pointer ${
                              th?.button === "ability_btn" ? glowBtn : ""
                            }`}
                          >
                            {th?.button === "ability_btn" ? "👆 " : ""}
                            {isSasuke
                              ? "🔥 Enton aktivieren (Amaterasu / Verschieben)"
                              : selCard?.name === "Rock Lee"
                                ? "💀 Tor des Todes (statt Angriff)"
                                : selCard?.name === "Bakugo"
                                  ? "💥 Explosion (2 Zähler → alle Gegner zerstören)"
                                  : selCard?.name === "Franky"
                                    ? `💨 Coup de Vent (1 Zähler, ${selectedCharObj.counters} übrig)`
                                    : selCard?.name === "Takemichi"
                                      ? "🔮 Hinweise aus der Zukunft (1×/Runde)"
                                      : `⛓️ ${selCard?.ability.name || "Aktive Fähigkeit"} zünden`}
                          </button>
                        )}
                        {shutdownActive && isManuallyActivatable && (
                          <div className="rounded-lg border border-rose-500/40 bg-rose-950/30 px-2.5 py-1 text-[11px] text-rose-200">
                            🔇 Shutdown aktiv: Fähigkeiten können nicht aktiviert werden.
                          </div>
                        )}
                      </div>
                    )}

                    {/* Hybrid Sandbox Controls for Selected Board Character (only when Hybrid-Tools enabled) */}
                    {showSandboxBar && (
                    <div className="border-t border-slate-800 pt-2.5 space-y-2">
                      <div className="text-[11px] font-bold uppercase tracking-wider text-amber-400">
                        🛠️ Hybrid-Steuerung (Spezialeffekte)
                      </div>

                      <div className="flex flex-wrap gap-1">
                        {[-30, -10, +10, +30].map((d) => (
                          <button
                            key={d}
                            onClick={() =>
                              onAction({
                                type: "SANDBOX_ADJUST_HP",
                                targetSeat: selectedBoardChar.seat,
                                charZone: selectedBoardChar.zone,
                                delta: d,
                              })
                            }
                            className={`rounded px-2 py-1 font-bold cursor-pointer ${
                              d < 0
                                ? "bg-rose-950 border border-rose-700 text-rose-200"
                                : "bg-emerald-950 border border-emerald-700 text-emerald-200"
                            }`}
                          >
                            {d > 0 ? `+${d}` : d} HP
                          </button>
                        ))}
                      </div>

                      <div className="grid grid-cols-3 gap-1">
                        <div className="flex items-center justify-between rounded bg-slate-900 px-1.5 py-1 border border-slate-800">
                          <span className="text-[10px]">🛡️{selectedCharObj.shields}</span>
                          <div className="flex gap-1">
                            <button
                              onClick={() =>
                                onAction({
                                  type: "SANDBOX_ADJUST_COUNTER",
                                  targetSeat: selectedBoardChar.seat,
                                  charZone: selectedBoardChar.zone,
                                  field: "shields",
                                  delta: -1,
                                })
                              }
                              className="font-bold text-rose-300 cursor-pointer"
                            >
                              −
                            </button>
                            <button
                              onClick={() =>
                                onAction({
                                  type: "SANDBOX_ADJUST_COUNTER",
                                  targetSeat: selectedBoardChar.seat,
                                  charZone: selectedBoardChar.zone,
                                  field: "shields",
                                  delta: 1,
                                })
                              }
                              className="font-bold text-emerald-300 cursor-pointer"
                            >
                              +
                            </button>
                          </div>
                        </div>
                        <div className="flex items-center justify-between rounded bg-slate-900 px-1.5 py-1 border border-slate-800">
                          <span className="text-[10px]">⚡{selectedCharObj.counters}</span>
                          <div className="flex gap-1">
                            <button
                              onClick={() =>
                                onAction({
                                  type: "SANDBOX_ADJUST_COUNTER",
                                  targetSeat: selectedBoardChar.seat,
                                  charZone: selectedBoardChar.zone,
                                  field: "counters",
                                  delta: -1,
                                })
                              }
                              className="font-bold text-rose-300 cursor-pointer"
                            >
                              −
                            </button>
                            <button
                              onClick={() =>
                                onAction({
                                  type: "SANDBOX_ADJUST_COUNTER",
                                  targetSeat: selectedBoardChar.seat,
                                  charZone: selectedBoardChar.zone,
                                  field: "counters",
                                  delta: 1,
                                })
                              }
                              className="font-bold text-emerald-300 cursor-pointer"
                            >
                              +
                            </button>
                          </div>
                        </div>
                        <div className="flex items-center justify-between rounded bg-slate-900 px-1.5 py-1 border border-slate-800">
                          <span className="text-[10px]">+{selectedCharObj.bonusDamage}</span>
                          <div className="flex gap-1">
                            <button
                              onClick={() =>
                                onAction({
                                  type: "SANDBOX_ADJUST_COUNTER",
                                  targetSeat: selectedBoardChar.seat,
                                  charZone: selectedBoardChar.zone,
                                  field: "bonusDamage",
                                  delta: -10,
                                })
                              }
                              className="font-bold text-rose-300 cursor-pointer"
                            >
                              −
                            </button>
                            <button
                              onClick={() =>
                                onAction({
                                  type: "SANDBOX_ADJUST_COUNTER",
                                  targetSeat: selectedBoardChar.seat,
                                  charZone: selectedBoardChar.zone,
                                  field: "bonusDamage",
                                  delta: 10,
                                })
                              }
                              className="font-bold text-emerald-300 cursor-pointer"
                            >
                              +
                            </button>
                          </div>
                        </div>
                      </div>

                      {/* Status Effect Toggles */}
                      <div className="flex flex-wrap gap-1">
                        {ALL_STATUSES.map((st: StatusEffect) => {
                          const active = selectedCharObj.statuses.includes(st);
                          return (
                            <button
                              key={st}
                              onClick={() =>
                                onAction({
                                  type: "SANDBOX_TOGGLE_STATUS",
                                  targetSeat: selectedBoardChar.seat,
                                  charZone: selectedBoardChar.zone,
                                  status: st,
                                })
                              }
                              className={`rounded px-1.5 py-0.5 text-[10px] font-semibold cursor-pointer ${
                                active
                                  ? statusBadgeClass(st)
                                  : "bg-slate-900 text-slate-400 border border-slate-800 hover:text-white"
                              }`}
                            >
                              {active ? "✓ " : "+ "}
                              {st}
                            </button>
                          );
                        })}
                      </div>

                      {/* Zone / Ability / Note actions */}
                      <div className="flex flex-wrap gap-1 pt-1">
                        <button
                          onClick={() =>
                            setPending({
                              kind: "SWAP_CHAR",
                              targetSeat: selectedBoardChar.seat,
                              fromIndex: selectedBoardChar.zone,
                            })
                          }
                          className="rounded bg-slate-800 px-2 py-1 text-[11px] hover:bg-slate-700 cursor-pointer"
                        >
                          🔄 Verschieben
                        </button>
                        <button
                          onClick={() =>
                            onAction({
                              type: "SANDBOX_BOUNCE",
                              targetSeat: selectedBoardChar.seat,
                              zoneKind: "character",
                              zoneIndex: selectedBoardChar.zone,
                            })
                          }
                          className="rounded bg-sky-950 border border-sky-700 px-2 py-1 text-[11px] text-sky-200 cursor-pointer"
                        >
                          ↩️ Bouncen
                        </button>
                        <button
                          onClick={() =>
                            onAction({
                              type: "SANDBOX_DESTROY",
                              targetSeat: selectedBoardChar.seat,
                              zoneKind: "character",
                              zoneIndex: selectedBoardChar.zone,
                            })
                          }
                          className="rounded bg-rose-950 border border-rose-700 px-2 py-1 text-[11px] text-rose-200 cursor-pointer"
                        >
                          💥 Zerstören
                        </button>
                        <button
                          onClick={() =>
                            onAction({
                              type: "SANDBOX_RESET_ABILITY",
                              targetSeat: selectedBoardChar.seat,
                              charZone: selectedBoardChar.zone,
                            })
                          }
                          className="rounded bg-indigo-950 border border-indigo-700 px-2 py-1 text-[11px] text-indigo-200 cursor-pointer"
                        >
                          ♻️ Fähigkeit Reset
                        </button>
                        <button
                          onClick={() =>
                            onAction({
                              type: "SANDBOX_DISABLE_ABILITY",
                              targetSeat: selectedBoardChar.seat,
                              charZone: selectedBoardChar.zone,
                              disabled: !selectedCharObj.abilityDisabled,
                            })
                          }
                          className="rounded bg-slate-800 px-2 py-1 text-[11px] text-slate-300 cursor-pointer"
                        >
                          {selectedCharObj.abilityDisabled ? "Aktivieren" : "Deaktivieren"}
                        </button>
                      </div>

                      <div className="flex gap-1">
                        <input
                          type="text"
                          value={noteInput}
                          onChange={(e) => setNoteInput(e.target.value)}
                          placeholder="Notiz (z.B. Verflucht, Kopfgeld)"
                          className="flex-1 rounded border border-slate-700 bg-slate-900 px-2 py-1 text-[11px] text-white"
                        />
                        <button
                          onClick={() =>
                            onAction({
                              type: "SANDBOX_SET_NOTE",
                              targetSeat: selectedBoardChar.seat,
                              charZone: selectedBoardChar.zone,
                              note: noteInput,
                            })
                          }
                          className="rounded bg-slate-800 px-2 py-1 text-[11px] font-bold text-amber-300 cursor-pointer"
                        >
                          Setzen
                        </button>
                      </div>
                    </div>
                    )}
                  </div>
                  );
                })()}
              </>
            )}

            {sidebarTab === "log" && (
              <div className="space-y-1.5 text-xs">
                {[...view.log].reverse().map((entry) => (
                  <div
                    key={entry.id}
                    className={`rounded-lg px-2.5 py-1.5 border ${
                      entry.kind === "combat"
                        ? "bg-rose-950/35 border-rose-800/50 text-rose-100"
                        : entry.kind === "chain"
                          ? "bg-violet-950/35 border-violet-800/50 text-violet-100"
                          : entry.kind === "sandbox"
                            ? "bg-amber-950/30 border-amber-800/40 text-amber-100"
                            : entry.kind === "system"
                              ? "bg-indigo-950/35 border-indigo-800/50 text-indigo-100"
                              : "bg-slate-950/60 border-slate-800 text-slate-200"
                    }`}
                  >
                    <span className="text-[10px] text-slate-400 mr-1.5">[Z{entry.turn}]</span>
                    {entry.message}
                  </div>
                ))}
              </div>
            )}

            {sidebarTab === "zones" && (
              <div className="space-y-2.5 text-xs">
                <div className="grid grid-cols-2 gap-1">
                  {!isSpectator && (
                    <>
                      <button
                        onClick={() => setDeckSearchTab("M")}
                        className={`rounded py-1 font-bold cursor-pointer ${
                          effectiveSearchTab === "M" ? "bg-amber-600 text-white" : "bg-slate-800 text-slate-300"
                        }`}
                      >
                        Mein M-Deck ({me.mainDeckCount})
                      </button>
                      <button
                        onClick={() => setDeckSearchTab("A")}
                        className={`rounded py-1 font-bold cursor-pointer ${
                          effectiveSearchTab === "A" ? "bg-sky-600 text-white" : "bg-slate-800 text-slate-300"
                        }`}
                      >
                        Mein A-Deck ({me.equipDeckCount})
                      </button>
                    </>
                  )}
                  <button
                    onClick={() => setDeckSearchTab(mySeat === 0 ? "G0" : "G1")}
                    className={`rounded py-1 font-bold cursor-pointer ${
                      effectiveSearchTab === (mySeat === 0 ? "G0" : "G1")
                        ? "bg-indigo-600 text-white"
                        : "bg-slate-800 text-slate-300"
                    }`}
                  >
                    {isSpectator ? `${me.name} Friedhof` : "Mein Friedhof"} ({me.graveyard.length})
                  </button>
                  <button
                    onClick={() => setDeckSearchTab(oppSeat === 0 ? "G0" : "G1")}
                    className={`rounded py-1 font-bold cursor-pointer ${
                      effectiveSearchTab === (oppSeat === 0 ? "G0" : "G1")
                        ? "bg-rose-600 text-white"
                        : "bg-slate-800 text-slate-300"
                    }`}
                  >
                    {isSpectator ? `${opp.name} Friedhof` : "Gegner Friedhof"} ({opp.graveyard.length})
                  </button>
                </div>

                <input
                  type="text"
                  value={deckSearchQuery}
                  onChange={(e) => setDeckSearchQuery(e.target.value)}
                  placeholder="Kartenname filtern..."
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs text-white"
                />

                {!showSandboxBar && (
                  <div className="rounded-lg border border-slate-800 bg-slate-950/60 px-2.5 py-1.5 text-[10px] text-slate-400">
                    👁️ Nur Ansicht (alphabetisch) – Karteneffekte zum Suchen/Wiederbeleben öffnen automatisch ein Auswahlfenster.
                  </div>
                )}

                <div className="space-y-1 max-h-[55vh] overflow-y-auto pr-1">
                  {filteredSearchPool.map((inst) => {
                    const card = getCard(inst.cardId);
                    const isDeck = effectiveSearchTab === "M" || effectiveSearchTab === "A";
                    const graveSeat: PlayerSeat = effectiveSearchTab === "G0" ? 0 : 1;
                    return (
                      <div
                        key={inst.instanceId}
                        onMouseEnter={() => setInspectedCardId(inst.cardId)}
                        className="flex items-center justify-between gap-1 rounded-lg border border-slate-800 bg-slate-950/75 px-2 py-1.5"
                      >
                        <div className="min-w-0">
                          <div className="truncate font-semibold text-white">{card.name}</div>
                          <div className="text-[10px] text-slate-400">
                            {card.kind === "character" ? `${card.attribute} • ${card.hp} HP` : card.itemType}
                          </div>
                        </div>
                        {!isSpectator && showSandboxBar && (
                        <div className="flex gap-1 shrink-0">
                          {isDeck ? (
                            <>
                              <button
                                onClick={() =>
                                  onAction({
                                    type: "SANDBOX_SEARCH_DECK",
                                    deck: effectiveSearchTab === "A" ? "A" : "M",
                                    instanceId: inst.instanceId,
                                    destination: "hand",
                                  })
                                }
                                className="rounded bg-indigo-600 px-1.5 py-0.5 text-[10px] font-bold text-white cursor-pointer"
                              >
                                Hand
                              </button>
                              {card.kind === "character" && (
                                <button
                                  onClick={() =>
                                    onAction({
                                      type: "SANDBOX_SEARCH_DECK",
                                      deck: effectiveSearchTab === "A" ? "A" : "M",
                                      instanceId: inst.instanceId,
                                      destination: "field",
                                    })
                                  }
                                  className="rounded bg-emerald-600 px-1.5 py-0.5 text-[10px] font-bold text-white cursor-pointer"
                                >
                                  Feld
                                </button>
                              )}
                              <button
                                onClick={() =>
                                  onAction({
                                    type: "SANDBOX_SEARCH_DECK",
                                    deck: effectiveSearchTab === "A" ? "A" : "M",
                                    instanceId: inst.instanceId,
                                    destination: "graveyard",
                                  })
                                }
                                className="rounded bg-slate-700 px-1.5 py-0.5 text-[10px] font-bold text-slate-200 cursor-pointer"
                              >
                                Mill
                              </button>
                            </>
                          ) : (
                            <>
                              <button
                                onClick={() =>
                                  onAction({
                                    type: "SANDBOX_MOVE_FROM_GRAVE",
                                    sourceSeat: graveSeat,
                                    instanceId: inst.instanceId,
                                    destination: "hand",
                                  })
                                }
                                className="rounded bg-indigo-600 px-1.5 py-0.5 text-[10px] font-bold text-white cursor-pointer"
                              >
                                Hand
                              </button>
                              {card.kind === "character" && (
                                <button
                                  onClick={() =>
                                    onAction({
                                      type: "SANDBOX_MOVE_FROM_GRAVE",
                                      sourceSeat: graveSeat,
                                      instanceId: inst.instanceId,
                                      destination: "field",
                                    })
                                  }
                                  className="rounded bg-emerald-600 px-1.5 py-0.5 text-[10px] font-bold text-white cursor-pointer"
                                >
                                  Feld
                                </button>
                              )}
                              <button
                                onClick={() =>
                                  onAction({
                                    type: "SANDBOX_MOVE_FROM_GRAVE",
                                    sourceSeat: graveSeat,
                                    instanceId: inst.instanceId,
                                    destination: "deck",
                                  })
                                }
                                className="rounded bg-slate-700 px-1.5 py-0.5 text-[10px] font-bold text-slate-200 cursor-pointer"
                              >
                                Deck
                              </button>
                            </>
                          )}
                        </div>
                        )}
                      </div>
                    );
                  })}
                  {filteredSearchPool.length === 0 && (
                    <div className="py-6 text-center text-slate-500">Keine Karten vorhanden.</div>
                  )}
                </div>
              </div>
            )}
          </div>
        </aside>
      </div>

      {/* IN-GAME BUG REPORT MODAL */}
      {bugModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
          <div className="w-full max-w-lg rounded-2xl border border-rose-500/50 bg-slate-900 p-5 shadow-2xl space-y-4">
            <div className="flex items-start justify-between gap-2 border-b border-slate-800 pb-3">
              <div>
                <div className="text-[11px] font-bold uppercase tracking-wider text-rose-400">
                  Fehler melden • Raum {view.roomCode} • Zug {view.turnNumber} ({view.phase})
                </div>
                <h3 className="text-lg font-black text-white mt-0.5">🐛 Bug Report mit Spielverlauf</h3>
              </div>
              <button
                type="button"
                onClick={() => setBugModalOpen(false)}
                className="rounded-lg bg-slate-800 px-2.5 py-1 text-xs font-bold text-slate-300 hover:bg-slate-700 cursor-pointer"
              >
                ✕
              </button>
            </div>

            <div className="rounded-xl border border-slate-800 bg-slate-950/70 px-3 py-2 text-[11px] text-slate-300">
              📎 Automatisch angehängt: <strong>{view.log.length} Log-Einträge</strong> + aktueller Spielfeld-Zustand (LP, Karten, Effekte, Kette).
            </div>

            {bugSubmittedId ? (
              <div className="rounded-xl border border-emerald-500/50 bg-emerald-950/40 p-4 text-center space-y-2">
                <div className="text-2xl">✅</div>
                <div className="text-sm font-bold text-emerald-200">
                  Bug Report erfolgreich gespeichert!
                </div>
                <div className="font-mono text-xs text-emerald-300">ID: {bugSubmittedId}</div>
                <button
                  type="button"
                  onClick={() => setBugModalOpen(false)}
                  className="mt-2 rounded-xl bg-emerald-600 px-5 py-2 text-xs font-bold text-white hover:bg-emerald-500 cursor-pointer"
                >
                  Zurück zum Spiel
                </button>
              </div>
            ) : (
              <>
                <textarea
                  rows={4}
                  value={bugDesc}
                  onChange={(e) => setBugDesc(e.target.value)}
                  placeholder="Was ist gerade passiert – und was hätte laut Regelwerk passieren sollen?"
                  className="w-full rounded-xl border border-slate-700 bg-slate-950 p-3 text-xs text-white placeholder:text-slate-500 focus:border-rose-400 focus:outline-none"
                  autoFocus
                />

                {bugError && (
                  <div className="rounded-lg border border-rose-500/50 bg-rose-950/60 px-3 py-2 text-xs text-rose-200">
                    ⚠️ {bugError}
                  </div>
                )}

                <div className="flex flex-wrap items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={copyBugReportPayload}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-800 px-3 py-2 text-xs font-semibold text-slate-200 hover:bg-slate-700 cursor-pointer"
                  >
                    {bugCopied ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
                    {bugCopied ? "Kopiert!" : "Report + Log kopieren"}
                  </button>
                  <button
                    type="button"
                    disabled={bugSubmitting || !bugDesc.trim()}
                    onClick={submitBugReport}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-rose-600 px-4 py-2 text-xs font-extrabold text-white hover:bg-rose-500 disabled:opacity-40 cursor-pointer"
                  >
                    <Bug className="h-3.5 w-3.5" />
                    {bugSubmitting ? "Sende..." : "Fehler + Log absenden"}
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
