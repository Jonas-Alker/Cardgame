import { useState, type DragEvent } from "react";
import { getCard } from "../../shared/cards";
import { isCharacterAbilityManuallyActivatable } from "../../shared/engine";
import { CARD_BACK_URL, getInstalledCardArtUrl } from "../../shared/installed-art";
import type { BoardCharacter, CardDefinition } from "../../shared/types";
import { ATTRIBUTE_STYLE, ITEM_STYLE, statusBadgeClass } from "../lib/theme";

interface CardTileProps {
  cardId: string;
  boardChar?: BoardCharacter | null;
  currentTurn?: number;
  selected?: boolean;
  highlight?: "playable" | "target" | "danger" | null;
  compact?: boolean;
  draggable?: boolean;
  onDragStart?: (e: DragEvent<HTMLButtonElement>) => void;
  onDragEnd?: (e: DragEvent<HTMLButtonElement>) => void;
  onClick?: () => void;
  onInspect?: () => void;
}

function formatRemainingTurns(expiresAfterTurn: number | undefined, currentTurn: number | undefined): string | null {
  if (expiresAfterTurn === undefined || expiresAfterTurn >= 90000) return null;
  if (currentTurn === undefined) return `Z${expiresAfterTurn}`;
  const rem = Math.max(1, expiresAfterTurn - currentTurn + 1);
  return `${rem}Z`;
}

export function DrawPileCard({
  label,
  deck,
  count,
  clickable,
  drawHighlight,
  subtitle,
  onClick,
}: {
  label: string;
  deck: "M" | "A";
  count: number;
  clickable?: boolean;
  drawHighlight?: boolean;
  subtitle?: string;
  onClick?: () => void;
}) {
  const isM = deck === "M";
  const accentBorder = drawHighlight
    ? "border-emerald-400 ring-2 ring-emerald-400 shadow-lg shadow-emerald-500/35 animate-pulse"
    : isM
      ? "border-amber-400/65 hover:border-amber-300"
      : "border-sky-400/65 hover:border-sky-300";
  const stackShadow =
    count > 10
      ? "shadow-[2px_2px_0_rgba(15,23,42,0.95),4px_4px_0_rgba(148,163,184,0.35),6px_6px_0_rgba(15,23,42,0.9)]"
      : count > 0
        ? "shadow-[2px_2px_0_rgba(15,23,42,0.95),3px_3px_0_rgba(148,163,184,0.3)]"
        : "";

  const content = (
    <>
      <img
        src={CARD_BACK_URL}
        alt={`${label} Rückseite`}
        className={`h-full w-full object-cover transition-opacity ${count > 0 ? "opacity-95 group-hover:opacity-100" : "opacity-25 grayscale"}`}
      />
      <div className="pointer-events-none absolute inset-0 bg-gradient-to-b from-slate-950/75 via-slate-950/15 to-slate-950/85" />
      <div className="absolute inset-x-1 top-1 flex justify-center">
        <span
          className={`rounded-md px-1.5 py-0.5 text-[9px] font-extrabold tracking-wide border backdrop-blur-sm ${
            isM
              ? "bg-amber-950/85 text-amber-200 border-amber-400/50"
              : "bg-sky-950/85 text-sky-200 border-sky-400/50"
          }`}
        >
          {label}
        </span>
      </div>
      <div className="absolute inset-0 flex items-center justify-center">
        <span className="rounded-lg bg-slate-950/85 px-2.5 py-0.5 text-base font-black text-white border border-white/25 shadow-md backdrop-blur-sm">
          {count}
        </span>
      </div>
      {subtitle && (
        <div className="absolute inset-x-1 bottom-1 flex justify-center">
          <span
            className={`truncate rounded px-1.5 py-0.5 text-[8.5px] font-extrabold backdrop-blur-sm ${
              drawHighlight
                ? "bg-emerald-600/95 text-white"
                : "bg-slate-950/85 text-slate-200 border border-white/15"
            }`}
          >
            {subtitle}
          </span>
        </div>
      )}
    </>
  );

  const baseClass = `group relative mx-auto w-[84px] aspect-[5/7] overflow-hidden rounded-xl border-2 bg-slate-950 select-none transition-transform ${accentBorder} ${stackShadow}`;

  if (clickable && onClick) {
    return (
      <button
        type="button"
        onClick={onClick}
        className={`${baseClass} hover:scale-[1.03] active:scale-[0.98] cursor-pointer`}
      >
        {content}
      </button>
    );
  }
  return <div className={baseClass}>{content}</div>;
}

export function HiddenHandCardBack({ deck }: { deck: "M" | "A" }) {
  const isM = deck === "M";
  return (
    <div
      title={isM ? "Verdeckte Main-Handkarte" : "Verdeckte A-Handkarte"}
      className={`relative w-7 aspect-[5/7] overflow-hidden rounded border bg-slate-950 shadow-sm shrink-0 ${
        isM ? "border-amber-400/60" : "border-sky-400/65"
      }`}
    >
      <img src={CARD_BACK_URL} alt="" className="h-full w-full object-cover opacity-90" />
      <span
        className={`absolute bottom-0.5 right-0.5 rounded px-0.5 text-[7px] font-black leading-tight ${
          isM ? "bg-amber-950/90 text-amber-200" : "bg-sky-950/90 text-sky-200"
        }`}
      >
        {deck}
      </span>
    </div>
  );
}

export function CardTile({
  cardId,
  boardChar,
  currentTurn,
  selected,
  highlight,
  compact,
  draggable,
  onDragStart,
  onDragEnd,
  onClick,
  onInspect,
}: CardTileProps) {
  const card = getCard(cardId);
  const [imgFailed, setImgFailed] = useState(false);
  const artUrl = getInstalledCardArtUrl(card.id);

  const isChar = card.kind === "character";
  const origAttrStyle = isChar ? ATTRIBUTE_STYLE[card.attribute] : null;
  const tempEffect = boardChar?.timedEffects.find((e) => e.kind === "TEMP_ATTRIBUTE" && e.attribute);
  const tempAttr = tempEffect?.attribute ?? null;
  const visualAttrStyle = isChar ? ATTRIBUTE_STYLE[tempAttr ?? card.attribute] : null;
  const itemStyle = !isChar ? ITEM_STYLE[card.itemType] : null;

  const ringClass = selected
    ? "ring-2 ring-indigo-400 shadow-lg shadow-indigo-500/30 scale-[1.02]"
    : highlight === "target"
      ? "ring-2 ring-rose-400 shadow-lg shadow-rose-500/30 animate-pulse"
      : highlight === "playable"
        ? "ring-2 ring-emerald-400/80 shadow-md shadow-emerald-500/20"
        : "";

  // Aggregate compact timed effect badges (#18)
  const valkEffects = boardChar?.timedEffects.filter((e) => e.kind === "VALKYRIE_DRESS") ?? [];
  const nestEffects = boardChar?.timedEffects.filter((e) => e.kind === "NEST_SHIELD") ?? [];
  const regenEffects = boardChar?.timedEffects.filter((e) => e.kind === "SAKURA_REGEN") ?? [];
  const mastemaEffects = boardChar?.timedEffects.filter((e) => e.kind === "MASTEMA_DOOM") ?? [];
  const schlachtrufEffects = boardChar?.timedEffects.filter((e) => e.kind === "SCHLACHTRUF") ?? [];
  const cowlEffects = boardChar?.timedEffects.filter((e) => e.kind === "DEKU_FULL_COWL") ?? [];
  const noAttackEffects = boardChar?.timedEffects.filter((e) => e.kind === "NO_ATTACK") ?? [];
  const robinDodgeEffects = boardChar?.timedEffects.filter((e) => e.kind === "ROBIN_DODGE") ?? [];
  const scarletEffects = boardChar?.timedEffects.filter((e) => e.kind === "KURAPIKA_SCARLET_BONUS") ?? [];
  const skywalkEffects = boardChar?.timedEffects.filter((e) => e.kind === "SANJI_SKYWALK") ?? [];
  const banquetBonus = (boardChar?.timedEffects.filter((e) => e.kind === "CHARMY_BANQUET_BONUS") ?? []).reduce(
    (s, e) => s + (e.value ?? 0),
    0
  );

  const liveBadges = boardChar ? (
    <>
      {boardChar.shields > 0 && (
        <span className="rounded bg-cyan-500/80 px-1 text-[8.5px] font-extrabold text-white border border-cyan-300/70">
          🛡️{boardChar.shields}
        </span>
      )}
      {boardChar.counters > 0 && (
        <span className="rounded bg-amber-500/80 px-1 text-[8.5px] font-extrabold text-slate-950 border border-amber-300/70">
          ⚡{boardChar.counters}
        </span>
      )}
      {boardChar.bonusDamage > 0 && (
        <span className="rounded bg-orange-500/85 px-1 text-[8.5px] font-extrabold text-white border border-orange-300/70">
          +{boardChar.bonusDamage}
        </span>
      )}
      {boardChar.equips.length > 0 && (
        <span className="rounded bg-emerald-600/85 px-1 text-[8.5px] font-extrabold text-white border border-emerald-300/70">
          🗡️{boardChar.equips.length}
        </span>
      )}
      {boardChar.abilityDisabled && (
        <span className="rounded bg-slate-900/95 px-1 text-[8px] font-bold text-rose-200 border border-rose-500/70">
          🔇Deakt
          {formatRemainingTurns(boardChar.abilityDisabledUntilTurn ?? undefined, currentTurn)
            ? ` ${formatRemainingTurns(boardChar.abilityDisabledUntilTurn ?? undefined, currentTurn)}`
            : ""}
        </span>
      )}
      {valkEffects.length > 0 && (
        <span className="rounded bg-sky-600/90 px-1 text-[8px] font-bold text-white border border-sky-300/70">
          👗Valk{valkEffects.length > 1 ? `×${valkEffects.length}` : ""}{" "}
          {formatRemainingTurns(Math.max(...valkEffects.map((e) => e.expiresAfterTurn)), currentTurn) ?? ""}
        </span>
      )}
      {nestEffects.length > 0 && (
        <span className="rounded bg-cyan-700/90 px-1 text-[8px] font-bold text-white border border-cyan-300/70">
          🌊Nest{nestEffects.length > 1 ? `×${nestEffects.length}` : ""}{" "}
          {formatRemainingTurns(Math.max(...nestEffects.map((e) => e.expiresAfterTurn)), currentTurn) ?? ""}
        </span>
      )}
      {regenEffects.length > 0 && (
        <span className="rounded bg-emerald-600/90 px-1 text-[8px] font-bold text-white border border-emerald-300/70">
          💚Reg {formatRemainingTurns(Math.max(...regenEffects.map((e) => e.expiresAfterTurn)), currentTurn) ?? ""}
        </span>
      )}
      {mastemaEffects.length > 0 && (
        <span className="rounded bg-purple-700/90 px-1 text-[8px] font-bold text-white border border-purple-300/70">
          💀Mast {formatRemainingTurns(Math.max(...mastemaEffects.map((e) => e.expiresAfterTurn)), currentTurn) ?? ""}
        </span>
      )}
      {schlachtrufEffects.length > 0 && (
        <span className="rounded bg-orange-600/90 px-1 text-[8px] font-bold text-white border border-orange-300/70">
          🔥+{schlachtrufEffects.length * 10}
        </span>
      )}
      {cowlEffects.length > 0 && (
        <span className="rounded bg-lime-600/90 px-1 text-[8px] font-bold text-white border border-lime-300/70">
          ⚡Cowl{cowlEffects.length > 1 ? `×${cowlEffects.length}` : ""}
        </span>
      )}
      {noAttackEffects.length > 0 && (
        <span className="rounded bg-rose-700/90 px-1 text-[8px] font-bold text-white border border-rose-400/70">
          🚫Atk
        </span>
      )}
      {robinDodgeEffects.length > 0 && (
        <span className="rounded bg-fuchsia-700/90 px-1 text-[8px] font-bold text-white border border-fuchsia-300/70">
          🌸Ausw.
        </span>
      )}
      {scarletEffects.length > 0 && (
        <span className="rounded bg-red-600/90 px-1 text-[8px] font-bold text-white border border-red-300/70">
          🔴+20
        </span>
      )}
      {skywalkEffects.length > 0 && (
        <span className="rounded bg-sky-600/90 px-1 text-[8px] font-bold text-white border border-sky-300/70">
          💨Sky60
        </span>
      )}
      {banquetBonus > 0 && (
        <span className="rounded bg-amber-600/90 px-1 text-[8px] font-bold text-white border border-amber-300/70">
          🍽️+{banquetBonus}
        </span>
      )}
      {boardChar.samehadaCounters > 0 && (
        <span className="rounded bg-blue-600/90 px-1 text-[8.5px] font-bold text-white border border-blue-300/70">
          🦈−{boardChar.samehadaCounters * 10}
        </span>
      )}
      {boardChar.starDressForm && (
        <span className="rounded bg-yellow-600/90 px-1 text-[8.5px] font-bold text-white border border-yellow-300/70">
          ⭐{boardChar.starDressForm}
        </span>
      )}
      {boardChar.cursedByHidanId && (
        <span className="rounded bg-red-700/90 px-1 text-[8.5px] font-bold text-white border border-red-400/70">
          🩸Fluch
        </span>
      )}
      {boardChar.uravityTouchedTurn !== null && (
        <span className="rounded bg-pink-600/90 px-1 text-[8.5px] font-bold text-white border border-pink-300/70">
          🖐️Z{boardChar.uravityTouchedTurn}
        </span>
      )}
      {boardChar.bountyMarked && (
        <span className="rounded bg-amber-600/90 px-1 text-[8.5px] font-bold text-white border border-amber-300/70">
          💰
        </span>
      )}
      {boardChar.crazySlotsMultiplier && (
        <span className="rounded bg-fuchsia-600/90 px-1 text-[8.5px] font-bold text-white border border-fuchsia-300/70">
          🎲×{boardChar.crazySlotsMultiplier}
        </span>
      )}
      {boardChar.statuses.slice(0, 3).map((st) => {
        const rem = formatRemainingTurns(boardChar.statusExpiries[st], currentTurn);
        return (
          <span key={st} className={`rounded px-1 text-[8px] font-semibold ${statusBadgeClass(st)}`}>
            {st.slice(0, 5)}
            {rem ? ` ${rem}` : ""}
          </span>
        );
      })}
    </>
  ) : null;

  // Option 1: Full-Bleed Designed Card (5:7) + Compact Live-State Overlay Only
  if (artUrl && !imgFailed) {
    const hasBoardBadges =
      !!boardChar &&
      (boardChar.shields > 0 ||
        boardChar.counters > 0 ||
        boardChar.bonusDamage > 0 ||
        boardChar.equips.length > 0 ||
        boardChar.abilityDisabled ||
        valkEffects.length > 0 ||
        nestEffects.length > 0 ||
        regenEffects.length > 0 ||
        mastemaEffects.length > 0 ||
        schlachtrufEffects.length > 0 ||
        cowlEffects.length > 0 ||
        noAttackEffects.length > 0 ||
        robinDodgeEffects.length > 0 ||
        scarletEffects.length > 0 ||
        skywalkEffects.length > 0 ||
        banquetBonus > 0 ||
        boardChar.samehadaCounters > 0 ||
        boardChar.starDressForm !== null ||
        boardChar.cursedByHidanId !== null ||
        boardChar.uravityTouchedTurn !== null ||
        boardChar.bountyMarked ||
        boardChar.crazySlotsMultiplier !== null ||
        boardChar.statuses.length > 0 ||
        boardChar.movedThisTurn);

    const hpColor =
      boardChar && boardChar.currentHp <= 20
        ? "text-rose-200 border-rose-400/80 bg-rose-950/90"
        : boardChar && boardChar.currentHp < boardChar.maxHp
          ? "text-amber-200 border-amber-400/80 bg-slate-950/90"
          : "text-emerald-200 border-emerald-400/80 bg-slate-950/90";

    return (
      <button
        type="button"
        draggable={draggable}
        onDragStart={onDragStart}
        onDragEnd={onDragEnd}
        onClick={onClick}
        onMouseEnter={onInspect}
        title={card.name}
        className={`group relative rounded-xl border text-left transition-all overflow-hidden select-none bg-slate-950 shadow-md ${
          tempAttr ? ATTRIBUTE_STYLE[tempAttr].border : "border-white/25"
        } ${ringClass} ${compact ? "w-28 aspect-[5/7]" : "w-32 aspect-[5/7]"} hover:brightness-110 ${
          draggable ? "cursor-grab active:cursor-grabbing" : "cursor-pointer"
        }`}
      >
        <img
          src={artUrl}
          alt={card.name}
          onError={() => setImgFailed(true)}
          className={`h-full w-full object-cover ${boardChar?.movedThisTurn ? "brightness-90" : ""}`}
        />

        {/* Top Live Overlay: Temp-Attribute (left) + Live HP (right, only on board) */}
        {(boardChar || tempAttr) && (
          <div className="pointer-events-none absolute inset-x-1 top-1 z-10 flex items-start justify-between gap-1">
            <div className="flex flex-wrap gap-0.5">
              {tempAttr && (
                <span
                  className={`rounded px-1 py-0.5 text-[8px] font-extrabold border shadow backdrop-blur-sm ${ATTRIBUTE_STYLE[tempAttr].badge}`}
                >
                  🔄{tempAttr}
                  {formatRemainingTurns(tempEffect?.expiresAfterTurn, currentTurn)
                    ? ` ${formatRemainingTurns(tempEffect?.expiresAfterTurn, currentTurn)}`
                    : ""}
                </span>
              )}
              {boardChar?.extraAttributes.map((ea) => (
                <span
                  key={ea}
                  className={`rounded px-1 py-0.5 text-[8px] font-bold border shadow backdrop-blur-sm ${ATTRIBUTE_STYLE[ea].badge}`}
                >
                  +{ea}
                </span>
              ))}
            </div>
            {boardChar && (
              <span
                className={`shrink-0 rounded-md px-1.5 py-0.5 text-[10px] font-black border shadow-md backdrop-blur-sm ${hpColor}`}
              >
                {boardChar.currentHp}/{boardChar.maxHp}
              </span>
            )}
          </div>
        )}

        {/* Bottom Compact Live-Badge Strip (only shown when live stats/statuses or banlist exist) */}
        {(hasBoardBadges || (!boardChar && card.maxCopies < 3)) && (
          <div className="pointer-events-none absolute inset-x-1 bottom-1 z-10 flex flex-wrap items-center gap-0.5 rounded-lg bg-slate-950/82 p-1 border border-white/15 backdrop-blur-sm">
            {liveBadges}
            {boardChar?.movedThisTurn && (
              <span className="rounded bg-slate-800/95 px-1 text-[8px] font-bold text-slate-200 border border-slate-500/60">
                ✓ Move
              </span>
            )}
            {!boardChar && card.maxCopies < 3 && (
              <span className="rounded bg-rose-600/90 px-1 text-[8px] font-bold text-white">
                Max {card.maxCopies}
              </span>
            )}
          </div>
        )}
      </button>
    );
  }

  return (
    <button
      type="button"
      draggable={draggable}
      onDragStart={onDragStart}
      onDragEnd={onDragEnd}
      onClick={onClick}
      onMouseEnter={onInspect}
      className={`group relative flex flex-col justify-between rounded-xl border text-left transition-all bg-gradient-to-b overflow-hidden select-none ${
        isChar ? `${visualAttrStyle!.bg} ${visualAttrStyle!.border}` : `${itemStyle!.bg} ${itemStyle!.border}`
      } ${ringClass} ${compact ? "w-28 aspect-[5/7] p-1.5" : "w-32 aspect-[5/7] p-2"} hover:brightness-110 ${
        draggable ? "cursor-grab active:cursor-grabbing" : "cursor-pointer"
      }`}
    >
      {/* Top row: Name + HP / Deck badge */}
      <div className="relative z-10 flex items-start justify-between gap-1 shrink-0">
        <div className="min-w-0">
          <div className="truncate text-[11px] font-bold leading-tight text-white drop-shadow">
            {card.name}
          </div>
          <div className="truncate text-[9px] text-slate-300/90">
            {isChar ? card.anime : itemStyle!.label}
          </div>
        </div>
        {isChar ? (
          <div className="shrink-0 rounded-md bg-slate-950/80 px-1.5 py-0.5 text-[10px] font-extrabold text-emerald-300 border border-emerald-500/40">
            {boardChar ? `${boardChar.currentHp}/${boardChar.maxHp}` : `${card.hp}`}
          </div>
        ) : (
          <span
            className={`shrink-0 rounded px-1 py-0.5 text-[9px] font-bold border ${
              card.deck === "A"
                ? "bg-sky-500/25 text-sky-200 border-sky-400/50"
                : "bg-amber-500/20 text-amber-200 border-amber-500/50"
            }`}
          >
            {card.deck}
          </span>
        )}
      </div>

      {/* Middle emblem / info */}
      <div className="relative z-10 my-auto flex flex-col gap-1 pt-0.5 overflow-hidden">
        {isChar ? (
          <div className="flex flex-wrap items-center gap-0.5">
            <span className={`inline-flex items-center gap-0.5 rounded px-1 py-0.5 text-[8.5px] font-semibold border ${origAttrStyle!.badge}`}>
              {origAttrStyle!.icon} {card.attribute}
            </span>
            {tempAttr && (
              <span
                className={`inline-flex items-center gap-0.5 rounded px-1 py-0.5 text-[8px] font-extrabold border ring-1 ring-white/40 ${ATTRIBUTE_STYLE[tempAttr].badge}`}
                title={`Temporär umgewandelt zu ${tempAttr}`}
              >
                🔄Temp:{tempAttr}
                {formatRemainingTurns(tempEffect?.expiresAfterTurn, currentTurn)
                  ? ` ${formatRemainingTurns(tempEffect?.expiresAfterTurn, currentTurn)}`
                  : ""}
              </span>
            )}
            {boardChar?.extraAttributes.map((ea) => (
              <span
                key={ea}
                className={`inline-flex items-center rounded px-1 py-0.5 text-[8px] font-semibold border ${ATTRIBUTE_STYLE[ea].badge}`}
              >
                +{ea}
              </span>
            ))}
          </div>
        ) : (
          <p className="line-clamp-3 text-[9px] leading-snug text-slate-200/90">
            {card.effect}
          </p>
        )}

        {/* Board Character live stats */}
        {boardChar && <div className="flex flex-wrap gap-0.5">{liveBadges}</div>}
      </div>

      {/* Bottom bar: moves preview or banlist */}
      <div className="relative z-10 flex items-center justify-between gap-1 text-[9px] text-slate-300/90 border-t border-white/10 pt-1">
        {isChar ? (
          <span className="truncate">
            {boardChar?.movedThisTurn
              ? "✓ Move genutzt"
              : `${card.moves.length + (boardChar?.extraMoves.length ?? 0)} Move(s)`}
          </span>
        ) : (
          <span className="truncate">{card.artRef || itemStyle!.label}</span>
        )}
        {card.maxCopies < 3 && (
          <span className="shrink-0 rounded bg-rose-600/80 px-1 text-[8px] font-bold text-white">
            Max {card.maxCopies}
          </span>
        )}
      </div>
    </button>
  );
}

export function CardDetailPanel({
  card,
  boardChar,
  currentTurn,
}: {
  card: CardDefinition;
  boardChar?: BoardCharacter | null;
  currentTurn?: number;
}) {
  const isChar = card.kind === "character";
  const artUrl = getInstalledCardArtUrl(card.id);
  const origAttrStyle = isChar ? ATTRIBUTE_STYLE[card.attribute] : null;
  const tempEffect = boardChar?.timedEffects.find((e) => e.kind === "TEMP_ATTRIBUTE" && e.attribute);
  const tempAttr = tempEffect?.attribute ?? null;
  const visualAttrStyle = isChar ? ATTRIBUTE_STYLE[tempAttr ?? card.attribute] : null;
  const itemStyle = !isChar ? ITEM_STYLE[card.itemType] : null;

  // Option 1: Large sharp original full card at top + compact live status below (no duplicate static text!)
  if (artUrl) {
    return (
      <div
        className={`rounded-xl border p-3 bg-gradient-to-b space-y-2.5 ${
          isChar ? `${visualAttrStyle!.bg} ${visualAttrStyle!.border}` : `${itemStyle!.bg} ${itemStyle!.border}`
        }`}
      >
        <div
          key={card.id}
          className="relative mx-auto w-full max-w-[300px] aspect-[5/7] overflow-hidden rounded-xl border border-white/25 bg-slate-950 shadow-2xl"
        >
          <img
            src={artUrl}
            alt={card.name}
            className="h-full w-full object-cover"
          />
          {boardChar && (
            <div className="absolute right-2 top-2 rounded-lg bg-slate-950/90 px-2.5 py-1 text-xs font-black text-emerald-300 border border-emerald-400/60 shadow-lg backdrop-blur-sm">
              {boardChar.currentHp} / {boardChar.maxHp} HP
            </div>
          )}
        </div>

        {/* Compact meta + live board status strip */}
        <div className="flex flex-wrap items-center justify-between gap-1.5 text-[11px]">
          <div className="flex flex-wrap items-center gap-1">
            {!isChar && (
              <span className="rounded bg-slate-950/80 px-1.5 py-0.5 font-semibold text-slate-200 border border-white/15">
                {card.deck}-Deck • {itemStyle!.label}
              </span>
            )}
            {tempAttr && (
              <span
                className={`rounded px-1.5 py-0.5 font-extrabold border ring-1 ring-white/40 ${ATTRIBUTE_STYLE[tempAttr].badge}`}
              >
                🔄 Temp: {tempAttr}
                {formatRemainingTurns(tempEffect?.expiresAfterTurn, currentTurn)
                  ? ` (${formatRemainingTurns(tempEffect?.expiresAfterTurn, currentTurn)})`
                  : ""}
              </span>
            )}
            {card.maxCopies < 3 && (
              <span className="rounded bg-rose-600/85 px-1.5 py-0.5 font-bold text-white">
                Banlist: Max {card.maxCopies}
              </span>
            )}
          </div>
          {isChar && boardChar && (
            <span
              className={`rounded bg-slate-950/80 px-2 py-0.5 text-[10px] font-bold border border-white/15 ${
                boardChar.abilityUsed || boardChar.abilityDisabled ? "text-rose-300" : "text-emerald-300"
              }`}
            >
              Fähigkeit:{" "}
              {boardChar.abilityDisabled
                ? `Deaktiviert${
                    formatRemainingTurns(boardChar.abilityDisabledUntilTurn ?? undefined, currentTurn)
                      ? ` (${formatRemainingTurns(boardChar.abilityDisabledUntilTurn ?? undefined, currentTurn)})`
                      : ""
                  }`
                : card.name === "Sasuke"
                  ? "Aktiv (Enton)"
                  : !isCharacterAbilityManuallyActivatable(card)
                    ? "Passiv"
                    : card.name === "Franky" || card.name === "Bakugo" || card.name === "Takemichi"
                      ? "Aktiv (Mehrfach)"
                      : boardChar.abilityUsed
                        ? "Verbraucht"
                        : "Bereit (1×)"}
            </span>
          )}
        </div>

        {isChar &&
          boardChar &&
          (boardChar.equips.length > 0 ||
            boardChar.statuses.length > 0 ||
            boardChar.timedEffects.length > 0 ||
            boardChar.extraMoves.length > 0 ||
            boardChar.samehadaCounters > 0 ||
            boardChar.magicAttacksBlockedUntilTurn !== null ||
            boardChar.starDressForm !== null ||
            boardChar.cursedByHidanId !== null ||
            boardChar.uravityTouchedTurn !== null ||
            boardChar.bountyMarked ||
            boardChar.crazySlotsMultiplier !== null ||
            boardChar.damageTakenLastRound > 0 ||
            boardChar.notes) && (
            <div className="rounded-lg bg-slate-950/70 p-2 border border-white/10 space-y-1.5 text-xs">
              {boardChar.equips.length > 0 && (
                <div>
                  <span className="text-[10px] uppercase text-emerald-300 font-bold">Ausgerüstet: </span>
                  {boardChar.equips.map((eq) => (
                    <span
                      key={eq.instanceId}
                      className="mr-1 inline-block rounded bg-emerald-500/20 px-1.5 py-0.5 text-[11px] text-emerald-200 border border-emerald-500/40"
                    >
                      {getCard(eq.cardId).name}
                    </span>
                  ))}
                </div>
              )}
              {boardChar.statuses.length > 0 && (
                <div className="flex flex-wrap gap-1">
                  {boardChar.statuses.map((st) => {
                    const exp = boardChar.statusExpiries[st];
                    const rem = formatRemainingTurns(exp, currentTurn);
                    return (
                      <span key={st} className={`rounded px-1.5 py-0.5 text-[10px] font-semibold ${statusBadgeClass(st)}`}>
                        {st}
                        {boardChar.incurableStatuses.includes(st) ? " (Unheilbar)" : ""}
                        {rem ? ` (noch ${rem})` : exp !== undefined && exp < 90000 ? ` (bis Z${exp})` : ""}
                      </span>
                    );
                  })}
                </div>
              )}
              {(boardChar.timedEffects.length > 0 || boardChar.samehadaCounters > 0 || boardChar.magicAttacksBlockedUntilTurn !== null) && (
                <div className="flex flex-wrap gap-1">
                  {boardChar.timedEffects.map((ef, idx) => {
                    const rem = formatRemainingTurns(ef.expiresAfterTurn, currentTurn);
                    return (
                      <span
                        key={idx}
                        className="rounded bg-indigo-500/25 border border-indigo-400/50 px-1.5 py-0.5 text-[10px] font-semibold text-indigo-200"
                      >
                        ⏱️ {ef.kind}
                        {ef.attribute ? ` (${ef.attribute})` : ""}
                        {rem ? ` (noch ${rem})` : ` (bis Z${ef.expiresAfterTurn})`}
                      </span>
                    );
                  })}
                  {boardChar.samehadaCounters > 0 && (
                    <span className="rounded bg-blue-500/25 border border-blue-400/50 px-1.5 py-0.5 text-[10px] font-semibold text-blue-200">
                      🦈 Samehada: −{boardChar.samehadaCounters * 10} Magie-DMG
                    </span>
                  )}
                  {boardChar.magicAttacksBlockedUntilTurn !== null && (
                    <span className="rounded bg-rose-500/25 border border-rose-500/50 px-1.5 py-0.5 text-[10px] font-semibold text-rose-200">
                      🚫 Magieangriffe gesperrt
                      {boardChar.magicAttacksBlockedUntilTurn < 90000
                        ? ` (bis Z${boardChar.magicAttacksBlockedUntilTurn})`
                        : " (Permanent)"}
                    </span>
                  )}
                </div>
              )}
              {boardChar.notes && <div className="text-[11px] text-amber-200">📝 Notiz: {boardChar.notes}</div>}
            </div>
          )}
      </div>
    );
  }

  return (
    <div
      className={`rounded-xl border p-3 bg-gradient-to-b ${
        isChar ? `${visualAttrStyle!.bg} ${visualAttrStyle!.border}` : `${itemStyle!.bg} ${itemStyle!.border}`
      }`}
    >
      <div className="flex items-start justify-between gap-2">
        <div>
          <h3 className="text-base font-bold text-white leading-tight">{card.name}</h3>
          <div className="mt-1 flex flex-wrap items-center gap-1.5 text-xs">
            {isChar ? (
              <>
                <span className={`rounded px-1.5 py-0.5 font-semibold border ${origAttrStyle!.badge}`}>
                  {origAttrStyle!.icon} {card.attribute}
                  {card.secondaryAttributes.length > 0 ? ` / ${card.secondaryAttributes.join("/")}` : ""}
                </span>
                {tempAttr && (
                  <span
                    className={`rounded px-1.5 py-0.5 font-extrabold border ring-1 ring-white/40 ${ATTRIBUTE_STYLE[tempAttr].badge}`}
                  >
                    🔄 Temp: {tempAttr}
                    {formatRemainingTurns(tempEffect?.expiresAfterTurn, currentTurn)
                      ? ` (${formatRemainingTurns(tempEffect?.expiresAfterTurn, currentTurn)})`
                      : ""}
                  </span>
                )}
                <span className="rounded bg-slate-900/70 px-1.5 py-0.5 text-slate-200 border border-slate-700">
                  {boardChar?.overrideAnime || card.anime}
                </span>
              </>
            ) : (
              <>
                <span className={`rounded px-1.5 py-0.5 font-semibold border ${itemStyle!.badge}`}>
                  {itemStyle!.label}
                </span>
                <span className="rounded bg-slate-900/70 px-1.5 py-0.5 text-slate-200 border border-slate-700">
                  {card.deck}-Deck
                </span>
                {card.artRef && <span className="text-slate-300">({card.artRef})</span>}
              </>
            )}
            {card.maxCopies < 3 && (
              <span className="rounded bg-rose-600/80 px-1.5 py-0.5 font-bold text-white">
                Banlist: Max {card.maxCopies}
              </span>
            )}
          </div>
        </div>
        {isChar && (
          <div className="rounded-lg bg-slate-950/80 px-2.5 py-1 text-right border border-emerald-500/40">
            <div className="text-[10px] uppercase tracking-wider text-slate-400">HP</div>
            <div className="text-sm font-extrabold text-emerald-300">
              {boardChar ? `${boardChar.currentHp} / ${boardChar.maxHp}` : card.hp}
            </div>
          </div>
        )}
      </div>

      {isChar ? (
        <div className="mt-3 space-y-2 text-xs">
          <div className="rounded-lg bg-slate-950/60 p-2 border border-white/10">
            <div className="flex items-center justify-between text-[11px] font-bold text-indigo-300">
              <span>Fähigkeit: {card.ability.name}</span>
              {boardChar && (
                <span className={boardChar.abilityUsed || boardChar.abilityDisabled ? "text-rose-400" : "text-emerald-400"}>
                  {boardChar.abilityDisabled
                    ? `Deaktiviert${
                        formatRemainingTurns(boardChar.abilityDisabledUntilTurn ?? undefined, currentTurn)
                          ? ` (${formatRemainingTurns(boardChar.abilityDisabledUntilTurn ?? undefined, currentTurn)})`
                          : ""
                      }`
                    : card.name === "Sasuke"
                      ? "Aktiv (Enton)"
                      : !isCharacterAbilityManuallyActivatable(card)
                        ? "Passiv"
                        : card.name === "Franky" || card.name === "Bakugo" || card.name === "Takemichi"
                          ? "Aktiv (Mehrfach)"
                          : boardChar.abilityUsed
                            ? "Verbraucht"
                            : "Bereit (1x)"}
                </span>
              )}
            </div>
            <p className="mt-1 text-slate-200 leading-relaxed">
              {card.ability.description || card.ability.raw}
            </p>
          </div>

          {(boardChar ? [...card.moves, ...boardChar.extraMoves] : card.moves).map((m, idx) => {
            const isLocked = boardChar?.lockedMoveIndices.includes(idx) ?? false;
            return (
              <div
                key={idx}
                className={`rounded-lg bg-slate-950/60 p-2 border ${
                  isLocked ? "border-rose-500/50 opacity-70" : "border-white/10"
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-bold text-amber-200">
                    Move {idx + 1}: {m.name} {isLocked ? "🔒 (Gesperrt)" : ""}
                  </span>
                  {m.isAttack && (
                    <span className="rounded bg-rose-500/25 px-1.5 py-0.5 text-[11px] font-bold text-rose-200 border border-rose-500/50">
                      ⚔️ {m.damageFormula || (m.damage !== null ? `${m.damage} DMG` : "Angriff")}
                    </span>
                  )}
                </div>
                {m.description && <p className="mt-1 text-slate-200 leading-relaxed">{m.description}</p>}
              </div>
            );
          })}

          {boardChar &&
            (boardChar.equips.length > 0 ||
              boardChar.statuses.length > 0 ||
              boardChar.timedEffects.length > 0 ||
              boardChar.samehadaCounters > 0 ||
              boardChar.magicAttacksBlockedUntilTurn !== null ||
              boardChar.starDressForm !== null ||
              boardChar.cursedByHidanId !== null ||
              boardChar.uravityTouchedTurn !== null ||
              boardChar.bountyMarked ||
              boardChar.crazySlotsMultiplier !== null ||
              boardChar.damageTakenLastRound > 0 ||
              boardChar.notes) && (
            <div className="rounded-lg bg-slate-950/60 p-2 border border-white/10 space-y-1.5">
              {boardChar.equips.length > 0 && (
                <div>
                  <span className="text-[10px] uppercase text-emerald-300 font-bold">Ausgerüstet: </span>
                  {boardChar.equips.map((eq) => (
                    <span
                      key={eq.instanceId}
                      className="mr-1 inline-block rounded bg-emerald-500/20 px-1.5 py-0.5 text-[11px] text-emerald-200 border border-emerald-500/40"
                    >
                      {getCard(eq.cardId).name}
                    </span>
                  ))}
                </div>
              )}
              {boardChar.statuses.length > 0 && (
                <div className="flex flex-wrap gap-1">
                  {boardChar.statuses.map((st) => {
                    const exp = boardChar.statusExpiries[st];
                    const rem = formatRemainingTurns(exp, currentTurn);
                    return (
                      <span key={st} className={`rounded px-1.5 py-0.5 text-[10px] font-semibold ${statusBadgeClass(st)}`}>
                        {st}
                        {boardChar.incurableStatuses.includes(st) ? " (Unheilbar)" : ""}
                        {rem ? ` (noch ${rem})` : exp !== undefined && exp < 90000 ? ` (bis Z${exp})` : ""}
                      </span>
                    );
                  })}
                </div>
              )}
              {(boardChar.timedEffects.length > 0 || boardChar.samehadaCounters > 0 || boardChar.magicAttacksBlockedUntilTurn !== null) && (
                <div className="flex flex-wrap gap-1">
                  {boardChar.timedEffects.map((ef, idx) => {
                    const rem = formatRemainingTurns(ef.expiresAfterTurn, currentTurn);
                    return (
                      <span
                        key={idx}
                        className="rounded bg-indigo-500/25 border border-indigo-400/50 px-1.5 py-0.5 text-[10px] font-semibold text-indigo-200"
                      >
                        ⏱️ {ef.kind}
                        {ef.attribute ? ` (${ef.attribute})` : ""}
                        {rem ? ` (noch ${rem})` : ` (bis Z${ef.expiresAfterTurn})`}
                      </span>
                    );
                  })}
                  {boardChar.samehadaCounters > 0 && (
                    <span className="rounded bg-blue-500/25 border border-blue-400/50 px-1.5 py-0.5 text-[10px] font-semibold text-blue-200">
                      🦈 Samehada: −{boardChar.samehadaCounters * 10} Magie-DMG
                    </span>
                  )}
                  {boardChar.magicAttacksBlockedUntilTurn !== null && (
                    <span className="rounded bg-rose-500/25 border border-rose-500/50 px-1.5 py-0.5 text-[10px] font-semibold text-rose-200">
                      🚫 Magieangriffe gesperrt{boardChar.magicAttacksBlockedUntilTurn < 90000 ? ` (bis Z${boardChar.magicAttacksBlockedUntilTurn})` : " (Permanent)"}
                    </span>
                  )}
                  {boardChar.starDressForm && (
                    <span className="rounded bg-yellow-500/25 border border-yellow-400/50 px-1.5 py-0.5 text-[10px] font-semibold text-yellow-200">
                      ⭐ Star Dress: {boardChar.starDressForm}
                    </span>
                  )}
                  {boardChar.cursedByHidanId && (
                    <span className="rounded bg-red-600/30 border border-red-400/50 px-1.5 py-0.5 text-[10px] font-semibold text-red-200">
                      🩸 Von Hidan verflucht (Yashin)
                    </span>
                  )}
                  {boardChar.uravityTouchedTurn !== null && (
                    <span className="rounded bg-pink-500/25 border border-pink-400/50 px-1.5 py-0.5 text-[10px] font-semibold text-pink-200">
                      🖐️ Von Uravity berührt (Zug {boardChar.uravityTouchedTurn})
                    </span>
                  )}
                  {boardChar.bountyMarked && (
                    <span className="rounded bg-amber-500/25 border border-amber-400/50 px-1.5 py-0.5 text-[10px] font-semibold text-amber-200">
                      💰 Kopfgeldmarke (+2 Karten bei Zerstörung)
                    </span>
                  )}
                  {boardChar.crazySlotsMultiplier !== null && (
                    <span className="rounded bg-fuchsia-500/25 border border-fuchsia-400/50 px-1.5 py-0.5 text-[10px] font-semibold text-fuchsia-200">
                      🎲 Crazy Slots: ×{boardChar.crazySlotsMultiplier} ({boardChar.crazySlotsMultiplier * 10} DMG)
                    </span>
                  )}
                  {boardChar.damageTakenLastRound > 0 && (
                    <span className="rounded bg-slate-700/60 border border-slate-500/50 px-1.5 py-0.5 text-[10px] font-semibold text-slate-200">
                      🛡️ Letzte Runde erlitten: {boardChar.damageTakenLastRound} DMG
                    </span>
                  )}
                </div>
              )}
              {boardChar.notes && (
                <div className="text-[11px] text-amber-200">📝 Notiz: {boardChar.notes}</div>
              )}
            </div>
          )}
        </div>
      ) : (
        <div className="mt-3 rounded-lg bg-slate-950/60 p-2.5 text-xs text-slate-100 leading-relaxed border border-white/10">
          {card.effect}
        </div>
      )}
    </div>
  );
}
