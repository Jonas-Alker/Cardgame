import { findAvatarPreset, isCustomAvatarDataUrl } from "../../shared/avatars";

interface PlayerAvatarProps {
  name: string;
  avatar?: string | null;
  size?: "xs" | "sm" | "md" | "lg";
  className?: string;
}

const SIZE_CLASSES: Record<"xs" | "sm" | "md" | "lg", string> = {
  xs: "h-6 w-6 text-xs",
  sm: "h-8 w-8 text-sm",
  md: "h-10 w-10 text-base",
  lg: "h-14 w-14 text-2xl",
};

export function PlayerAvatar({ name, avatar, size = "sm", className = "" }: PlayerAvatarProps) {
  const sizeCls = SIZE_CLASSES[size];
  const initial = (name || "?").trim().charAt(0).toUpperCase() || "?";

  if (isCustomAvatarDataUrl(avatar)) {
    return (
      <img
        src={avatar!}
        alt={name}
        className={`${sizeCls} shrink-0 rounded-full object-cover border border-white/25 shadow-sm ${className}`}
      />
    );
  }

  const preset = findAvatarPreset(avatar);
  if (preset) {
    return (
      <span
        className={`${sizeCls} shrink-0 inline-flex items-center justify-center rounded-full bg-gradient-to-br ${preset.gradient} border border-white/25 shadow-sm select-none ${className}`}
        title={preset.label}
      >
        {preset.icon}
      </span>
    );
  }

  return (
    <span
      className={`${sizeCls} shrink-0 inline-flex items-center justify-center rounded-full bg-gradient-to-br from-indigo-500 to-sky-600 border border-white/25 font-black text-white shadow-sm select-none ${className}`}
    >
      {initial}
    </span>
  );
}

/**
 * Center-crops and scales any user-selected image file to a compact 128x128 Data-URL
 * (~8–20 KB) so it stores smoothly inside the private UserAccount Durable Object.
 */
export async function resizeImageToAvatarDataUrl(file: File): Promise<string> {
  const bitmap = await createImageBitmap(file);
  const size = 128;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas nicht verfügbar.");

  const minSide = Math.min(bitmap.width, bitmap.height);
  const sx = Math.floor((bitmap.width - minSide) / 2);
  const sy = Math.floor((bitmap.height - minSide) / 2);
  ctx.drawImage(bitmap, sx, sy, minSide, minSide, 0, 0, size, size);
  bitmap.close();

  // Prefer WebP (smaller), fallback to JPEG
  let dataUrl = canvas.toDataURL("image/webp", 0.82);
  if (!dataUrl.startsWith("data:image/webp")) {
    dataUrl = canvas.toDataURL("image/jpeg", 0.82);
  }
  if (dataUrl.length > 90_000) {
    dataUrl = canvas.toDataURL("image/jpeg", 0.65);
  }
  return dataUrl;
}
