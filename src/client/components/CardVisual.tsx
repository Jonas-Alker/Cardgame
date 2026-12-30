import { useState, type DragEvent } from "react";
import { getCard } from "../../shared/cards";
import { isCharacterAbilityManuallyActivatable } from "../../shared/engine";
import { getInstalledCardArtUrl } from "../../shared/installed-art";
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
      } ${ringClass} ${compact ? "w-28 h-36 p-1.5" : "w-32 h-44 p-2"} hover:brightness-110 ${
        draggable ? "cursor-grab active:cursor-grabbing" : "cursor-pointer"
      }`}
    >
      {/* Optional custom artwork from /public/cards/<cardId>.(png|jpg|webp) */}
      {artUrl && !imgFailed && (
        <img
          src={artUrl}
          alt=""
          onError={() => setImgFailed(true)}
          className="absolute inset-0 h-full w-full object-cover opacity-25 pointer-events-none"
        />
      )}

      {/* Top row: Name + HP / Deck badge */}
      <div className="relative z-10 flex items-start justify-between gap-1">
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
      <div className="relative z-10 my-auto flex flex-col gap-1">
        {isChar ? (
          <div className="flex flex-wrap items-center gap-1">
            <span className={`inline-flex items-center gap-0.5 rounded px-1 py-0.5 text-[9px] font-semibold border ${origAttrStyle!.badge}`}>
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

        {/* Board Character live stats: shields, counters, statuses, timed effects (#18), equips */}
        {boardChar && (
          <div className="flex flex-wrap gap-0.5">
            {boardChar.shields > 0 && (
              <span className="rounded bg-cyan-500/30 px-1 text-[9px] font-bold text-cyan-100 border border-cyan-400/60">
                🛡️{boardChar.shields}
              </span>
            )}
            {boardChar.counters > 0 && (
              <span className="rounded bg-amber-500/30 px-1 text-[9px] font-bold text-amber-100 border border-amber-400/60">
                ⚡{boardChar.counters}
              </span>
            )}
            {boardChar.bonusDamage > 0 && (
              <span className="rounded bg-orange-500/30 px-1 text-[9px] font-bold text-orange-100 border border-orange-400/60">
                +{boardChar.bonusDamage}
              </span>
            )}
            {boardChar.equips.length > 0 && (
              <span className="rounded bg-emerald-500/30 px-1 text-[9px] font-bold text-emerald-100 border border-emerald-400/60">
                🗡️{boardChar.equips.length}
              </span>
            )}
            {boardChar.abilityDisabled && (
              <span className="rounded bg-slate-800/90 px-1 text-[8px] font-bold text-rose-200 border border-rose-500/60">
                🔇Deakt
                {formatRemainingTurns(boardChar.abilityDisabledUntilTurn ?? undefined, currentTurn)
                  ? ` ${formatRemainingTurns(boardChar.abilityDisabledUntilTurn ?? undefined, currentTurn)}`
                  : ""}
              </span>
            )}
            {valkEffects.length > 0 && (
              <span className="rounded bg-sky-500/35 px-1 text-[8px] font-bold text-sky-100 border border-sky-400/60">
                👗Valk{valkEffects.length > 1 ? `×${valkEffects.length}` : ""}{" "}
                {formatRemainingTurns(Math.max(...valkEffects.map((e) => e.expiresAfterTurn)), currentTurn) ?? ""}
              </span>
            )}
            {nestEffects.length > 0 && (
              <span className="rounded bg-cyan-600/35 px-1 text-[8px] font-bold text-cyan-100 border border-cyan-400/60">
                🌊Nest{nestEffects.length > 1 ? `×${nestEffects.length}` : ""}{" "}
                {formatRemainingTurns(Math.max(...nestEffects.map((e) => e.expiresAfterTurn)), currentTurn) ?? ""}
              </span>
            )}
            {regenEffects.length > 0 && (
              <span className="rounded bg-emerald-500/35 px-1 text-[8px] font-bold text-emerald-100 border border-emerald-400/60">
                💚Reg {formatRemainingTurns(Math.max(...regenEffects.map((e) => e.expiresAfterTurn)), currentTurn) ?? ""}
              </span>
            )}
            {mastemaEffects.length > 0 && (
              <span className="rounded bg-purple-600/40 px-1 text-[8px] font-bold text-purple-100 border border-purple-400/60">
                💀Mast {formatRemainingTurns(Math.max(...mastemaEffects.map((e) => e.expiresAfterTurn)), currentTurn) ?? ""}
              </span>
            )}
            {schlachtrufEffects.length > 0 && (
              <span className="rounded bg-orange-600/40 px-1 text-[8px] font-bold text-orange-100 border border-orange-400/60">
                🔥+{schlachtrufEffects.length * 10}
              </span>
            )}
            {cowlEffects.length > 0 && (
              <span className="rounded bg-lime-600/40 px-1 text-[8px] font-bold text-lime-100 border border-lime-400/60">
                ⚡Cowl{cowlEffects.length > 1 ? `×${cowlEffects.length}` : ""}
              </span>
            )}
            {noAttackEffects.length > 0 && (
              <span className="rounded bg-rose-700/45 px-1 text-[8px] font-bold text-rose-100 border border-rose-400/60">
                🚫Atk
              </span>
            )}
            {robinDodgeEffects.length > 0 && (
              <span className="rounded bg-fuchsia-600/45 px-1 text-[8px] font-bold text-fuchsia-100 border border-fuchsia-400/60">
                🌸Ausw.
              </span>
            )}
            {scarletEffects.length > 0 && (
              <span className="rounded bg-red-600/45 px-1 text-[8px] font-bold text-red-100 border border-red-400/60">
                🔴+20
              </span>
            )}
            {skywalkEffects.length > 0 && (
              <span className="rounded bg-sky-500/45 px-1 text-[8px] font-bold text-sky-100 border border-sky-300/70">
                💨Sky60
              </span>
            )}
            {banquetBonus > 0 && (
              <span className="rounded bg-amber-600/45 px-1 text-[8px] font-bold text-amber-100 border border-amber-400/60">
                🍽️+{banquetBonus}
              </span>
            )}
            {boardChar.samehadaCounters > 0 && (
              <span className="rounded bg-blue-500/30 px-1 text-[9px] font-bold text-blue-100 border border-blue-400/60">
                🦈−{boardChar.samehadaCounters * 10}
              </span>
            )}
            {boardChar.starDressForm && (
              <span className="rounded bg-yellow-500/30 px-1 text-[9px] font-bold text-yellow-100 border border-yellow-400/60">
                ⭐{boardChar.starDressForm}
              </span>
            )}
            {boardChar.cursedByHidanId && (
              <span className="rounded bg-red-600/40 px-1 text-[9px] font-bold text-red-100 border border-red-400/60">
                🩸Fluch
              </span>
            )}
            {boardChar.uravityTouchedTurn !== null && (
              <span className="rounded bg-pink-500/35 px-1 text-[9px] font-bold text-pink-100 border border-pink-400/60">
                🖐️Z{boardChar.uravityTouchedTurn}
              </span>
            )}
            {boardChar.bountyMarked && (
              <span className="rounded bg-amber-500/35 px-1 text-[9px] font-bold text-amber-100 border border-amber-400/60">
                💰
              </span>
            )}
            {boardChar.crazySlotsMultiplier && (
              <span className="rounded bg-fuchsia-500/35 px-1 text-[9px] font-bold text-fuchsia-100 border border-fuchsia-400/60">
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
          </div>
        )}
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
  const origAttrStyle = isChar ? ATTRIBUTE_STYLE[card.attribute] : null;
  const tempEffect = boardChar?.timedEffects.find((e) => e.kind === "TEMP_ATTRIBUTE" && e.attribute);
  const tempAttr = tempEffect?.attribute ?? null;
  const visualAttrStyle = isChar ? ATTRIBUTE_STYLE[tempAttr ?? card.attribute] : null;
  const itemStyle = !isChar ? ITEM_STYLE[card.itemType] : null;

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
