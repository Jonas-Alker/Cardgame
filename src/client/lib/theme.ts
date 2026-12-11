import type { Attribute, ItemType, StatusEffect } from "../../shared/types";
import { NEGATIVE_STATUSES } from "../../shared/types";

export const ATTRIBUTE_STYLE: Record<
  Attribute,
  { bg: string; border: string; text: string; badge: string; icon: string }
> = {
  Feuer: {
    bg: "from-orange-950/90 to-red-950/90",
    border: "border-orange-500/70",
    text: "text-orange-300",
    badge: "bg-orange-500/20 text-orange-200 border-orange-500/50",
    icon: "🔥",
  },
  Eis: {
    bg: "from-cyan-950/90 to-sky-950/90",
    border: "border-cyan-400/70",
    text: "text-cyan-300",
    badge: "bg-cyan-500/20 text-cyan-200 border-cyan-400/50",
    icon: "❄️",
  },
  Wind: {
    bg: "from-emerald-950/90 to-teal-950/90",
    border: "border-emerald-400/70",
    text: "text-emerald-300",
    badge: "bg-emerald-500/20 text-emerald-200 border-emerald-400/50",
    icon: "🌪️",
  },
  Metall: {
    bg: "from-zinc-800/90 to-slate-900/90",
    border: "border-zinc-400/70",
    text: "text-zinc-200",
    badge: "bg-zinc-500/25 text-zinc-100 border-zinc-400/50",
    icon: "⚙️",
  },
  Wasser: {
    bg: "from-blue-950/90 to-indigo-950/90",
    border: "border-blue-400/70",
    text: "text-blue-300",
    badge: "bg-blue-500/20 text-blue-200 border-blue-400/50",
    icon: "💧",
  },
  Licht: {
    bg: "from-amber-950/85 to-yellow-950/85",
    border: "border-amber-300/75",
    text: "text-amber-200",
    badge: "bg-amber-400/20 text-amber-100 border-amber-300/60",
    icon: "✨",
  },
  Dunkel: {
    bg: "from-purple-950/90 to-slate-950/95",
    border: "border-purple-500/70",
    text: "text-purple-300",
    badge: "bg-purple-500/25 text-purple-200 border-purple-500/50",
    icon: "🌑",
  },
  Normal: {
    bg: "from-stone-800/90 to-slate-900/90",
    border: "border-stone-400/60",
    text: "text-stone-200",
    badge: "bg-stone-500/25 text-stone-200 border-stone-400/50",
    icon: "⭐",
  },
  Kampf: {
    bg: "from-rose-950/90 to-red-950/90",
    border: "border-rose-500/70",
    text: "text-rose-300",
    badge: "bg-rose-500/20 text-rose-200 border-rose-500/50",
    icon: "🥊",
  },
  Gift: {
    bg: "from-fuchsia-950/90 to-purple-950/90",
    border: "border-fuchsia-500/70",
    text: "text-fuchsia-300",
    badge: "bg-fuchsia-500/20 text-fuchsia-200 border-fuchsia-500/50",
    icon: "☠️",
  },
  Blitz: {
    bg: "from-yellow-950/90 to-amber-950/90",
    border: "border-yellow-400/75",
    text: "text-yellow-300",
    badge: "bg-yellow-500/20 text-yellow-200 border-yellow-400/50",
    icon: "⚡",
  },
  Erde: {
    bg: "from-amber-950/90 to-stone-900/95",
    border: "border-amber-600/70",
    text: "text-amber-300",
    badge: "bg-amber-700/30 text-amber-200 border-amber-500/50",
    icon: "🪨",
  },
};

export const ITEM_STYLE: Record<
  ItemType,
  { bg: string; border: string; badge: string; label: string }
> = {
  Normal: {
    bg: "from-amber-950/80 to-slate-900/95",
    border: "border-amber-500/60",
    badge: "bg-amber-500/20 text-amber-200 border-amber-500/50",
    label: "Normal-Item",
  },
  Quick: {
    bg: "from-sky-950/85 to-slate-900/95",
    border: "border-sky-400/70",
    badge: "bg-sky-500/25 text-sky-200 border-sky-400/60",
    label: "Quick-Item",
  },
  Equip: {
    bg: "from-emerald-950/85 to-slate-900/95",
    border: "border-emerald-400/70",
    badge: "bg-emerald-500/25 text-emerald-200 border-emerald-400/60",
    label: "Equip-Item",
  },
  Perma: {
    bg: "from-violet-950/85 to-slate-900/95",
    border: "border-violet-400/70",
    badge: "bg-violet-500/25 text-violet-200 border-violet-400/60",
    label: "Perma-Item",
  },
};

export function statusBadgeClass(status: StatusEffect): string {
  return NEGATIVE_STATUSES.includes(status)
    ? "bg-red-500/25 text-red-200 border border-red-500/60"
    : "bg-emerald-500/25 text-emerald-200 border border-emerald-500/60";
}
