export interface AvatarPreset {
  id: string;
  label: string;
  icon: string;
  gradient: string;
}

export const AVATAR_PRESETS: AvatarPreset[] = [
  { id: "preset:fire", label: "Feuer", icon: "🔥", gradient: "from-orange-500 to-rose-600" },
  { id: "preset:water", label: "Wasser", icon: "🌊", gradient: "from-sky-500 to-blue-700" },
  { id: "preset:bolt", label: "Blitz", icon: "⚡", gradient: "from-amber-400 to-yellow-600" },
  { id: "preset:shadow", label: "Schatten", icon: "👁️", gradient: "from-purple-600 to-slate-900" },
  { id: "preset:star", label: "Stern", icon: "⭐", gradient: "from-yellow-400 to-amber-600" },
  { id: "preset:ice", label: "Eis", icon: "❄️", gradient: "from-cyan-400 to-sky-700" },
  { id: "preset:poison", label: "Gift", icon: "☠️", gradient: "from-fuchsia-600 to-purple-900" },
  { id: "preset:wind", label: "Wind", icon: "🌪️", gradient: "from-emerald-400 to-teal-700" },
  { id: "preset:shield", label: "Metall", icon: "🛡️", gradient: "from-slate-400 to-zinc-700" },
  { id: "preset:crown", label: "Krone", icon: "👑", gradient: "from-amber-500 to-indigo-700" },
  { id: "preset:fist", label: "Kampf", icon: "👊", gradient: "from-red-500 to-amber-700" },
  { id: "preset:blade", label: "Katana", icon: "⚔️", gradient: "from-indigo-500 to-slate-800" },
  { id: "preset:fox", label: "Fuchs", icon: "🦊", gradient: "from-orange-400 to-red-600" },
  { id: "preset:skull", label: "Reaper", icon: "💀", gradient: "from-zinc-600 to-black" },
  { id: "preset:sakura", label: "Sakura", icon: "🌸", gradient: "from-pink-400 to-rose-600" },
  { id: "preset:dice", label: "Gambler", icon: "🎲", gradient: "from-violet-500 to-fuchsia-700" },
];

export function findAvatarPreset(avatar: string | undefined | null): AvatarPreset | null {
  if (!avatar || !avatar.startsWith("preset:")) return null;
  return AVATAR_PRESETS.find((p) => p.id === avatar) ?? null;
}

export function isCustomAvatarDataUrl(avatar: string | undefined | null): boolean {
  return !!avatar && avatar.startsWith("data:image/");
}
