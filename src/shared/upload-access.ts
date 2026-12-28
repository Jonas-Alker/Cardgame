export const CARD_UPLOAD_MAX_FILE_BYTES = 25 * 1024 * 1024; // 25 MB per file
export const CARD_UPLOAD_MAX_TOTAL_BYTES = 480 * 1024 * 1024; // 480 MB safety cap inside 500 MB D1 DB
export const CARD_UPLOAD_CHUNK_RAW_BYTES = 512 * 1024; // 512 KB raw binary per D1 chunk (~683 KB base64 < 1 MB D1 row limit)

export const ALLOWED_UPLOAD_EXTENSIONS = [".png", ".jpg", ".jpeg", ".pdf", ".webp"] as const;

export function canAccessCardUploads(username: string | null | undefined): boolean {
  if (!username) return false;
  const key = username.trim().toLowerCase();
  return key === "redracer" || key === "jonas" || key.startsWith("jonas");
}

export function isAllowedCardUploadFilename(filename: string): boolean {
  const lower = filename.trim().toLowerCase();
  return ALLOWED_UPLOAD_EXTENSIONS.some((ext) => lower.endsWith(ext));
}

export function guessUploadMimeType(filename: string, provided?: string): string {
  const lower = filename.trim().toLowerCase();
  if (lower.endsWith(".png")) return "image/png";
  if (lower.endsWith(".jpg") || lower.endsWith(".jpeg")) return "image/jpeg";
  if (lower.endsWith(".pdf")) return "application/pdf";
  if (lower.endsWith(".webp")) return "image/webp";
  return provided || "application/octet-stream";
}

export function sanitizeRelativePath(raw: string, fallbackName: string): string {
  const normalized = (raw || fallbackName)
    .replace(/\\/g, "/")
    .split("/")
    .map((seg) => seg.trim().replace(/[<>:"|?*\x00-\x1f]/g, "_"))
    .filter((seg) => seg.length > 0 && seg !== "." && seg !== "..")
    .join("/");
  return (normalized || fallbackName.replace(/[^a-zA-Z0-9._-]/g, "_")).slice(0, 240);
}
