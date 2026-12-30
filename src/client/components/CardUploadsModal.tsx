import {
  CheckCircle2,
  Circle,
  Clock,
  Download,
  Eye,
  FileImage,
  FileText,
  FolderUp,
  RefreshCw,
  Search,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState, type DragEvent } from "react";
import { ALL_CARDS } from "../../shared/cards";
import {
  getInstalledCardArtUrl,
  INSTALLED_CARD_ARTS,
  normalizeCardArtKey,
} from "../../shared/installed-art";
import {
  CARD_UPLOAD_CHUNK_RAW_BYTES,
  CARD_UPLOAD_MAX_FILE_BYTES,
  isAllowedCardUploadFilename,
} from "../../shared/upload-access";
import { apiUrl } from "../lib/api";

interface UploadedCardFile {
  id: string;
  filename: string;
  relativePath: string;
  mimeType: string;
  sizeBytes: number;
  chunkCount: number;
  uploadedBy: string;
  createdAt: number;
}

interface CardUploadsModalProps {
  authToken: string;
  authUser: string;
  onClose: () => void;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function bytesToBase64(bytes: Uint8Array): string {
  let binary = "";
  const step = 0x8000;
  for (let i = 0; i < bytes.length; i += step) {
    binary += String.fromCharCode(...bytes.subarray(i, i + step));
  }
  return btoa(binary);
}

async function collectDroppedFiles(dataTransfer: DataTransfer): Promise<{ file: File; relativePath: string }[]> {
  const out: { file: File; relativePath: string }[] = [];

  type WebkitEntry = {
    isFile: boolean;
    isDirectory: boolean;
    name: string;
    fullPath: string;
    file?: (cb: (f: File) => void, err?: (e: unknown) => void) => void;
    createReader?: () => { readEntries: (cb: (entries: WebkitEntry[]) => void, err?: (e: unknown) => void) => void };
  };

  async function walkEntry(entry: WebkitEntry, prefix = ""): Promise<void> {
    if (entry.isFile && entry.file) {
      const f = await new Promise<File>((resolve, reject) => entry.file!(resolve, reject));
      const rel = prefix ? `${prefix}/${f.name}` : f.name;
      out.push({ file: f, relativePath: rel });
    } else if (entry.isDirectory && entry.createReader) {
      const reader = entry.createReader();
      const nextPrefix = prefix ? `${prefix}/${entry.name}` : entry.name;
      let batch: WebkitEntry[] = [];
      do {
        batch = await new Promise<WebkitEntry[]>((resolve, reject) => reader.readEntries(resolve, reject));
        for (const child of batch) {
          await walkEntry(child, nextPrefix);
        }
      } while (batch.length > 0);
    }
  }

  const items = Array.from(dataTransfer.items || []);
  const entries = items
    .map((it) => (it as unknown as { webkitGetAsEntry?: () => WebkitEntry | null }).webkitGetAsEntry?.() ?? null)
    .filter((e): e is WebkitEntry => e !== null);

  if (entries.length > 0) {
    for (const entry of entries) {
      await walkEntry(entry);
    }
    return out;
  }

  for (const f of Array.from(dataTransfer.files || [])) {
    const rel = (f as File & { webkitRelativePath?: string }).webkitRelativePath || f.name;
    out.push({ file: f, relativePath: rel });
  }
  return out;
}

export function CardUploadsModal({ authToken, authUser, onClose }: CardUploadsModalProps) {
  const [files, setFiles] = useState<UploadedCardFile[]>([]);
  const [usedBytes, setUsedBytes] = useState(0);
  const [maxBytes, setMaxBytes] = useState(480 * 1024 * 1024);
  const [loading, setLoading] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [progressText, setProgressText] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [dragOver, setDragOver] = useState(false);
  const [previewFile, setPreviewFile] = useState<UploadedCardFile | null>(null);
  const [activeTab, setActiveTab] = useState<"uploads" | "checklist">("uploads");
  const [checklistStatusFilter, setChecklistStatusFilter] = useState<"all" | "installed" | "uploaded" | "missing">("all");
  const [checklistKindFilter, setChecklistKindFilter] = useState<"all" | "character" | "item">("all");
  const [checklistQuery, setChecklistQuery] = useState("");

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const folderInputRef = useRef<HTMLInputElement | null>(null);

  const checklistRows = useMemo(() => {
    const uploadedKeyMap = new Map<string, UploadedCardFile>();
    for (const f of files) {
      const k = normalizeCardArtKey(f.filename);
      if (k && !uploadedKeyMap.has(k)) uploadedKeyMap.set(k, f);
    }

    return [...ALL_CARDS]
      .sort((a, b) => a.name.localeCompare(b.name, "de"))
      .map((card) => {
        const installedFile = INSTALLED_CARD_ARTS[card.id] ?? null;
        const installedUrl = getInstalledCardArtUrl(card.id);
        const byId = uploadedKeyMap.get(normalizeCardArtKey(card.id));
        const byName = uploadedKeyMap.get(normalizeCardArtKey(card.name));
        const matchedUpload = byId ?? byName ?? null;
        const status: "installed" | "uploaded" | "missing" = installedFile
          ? "installed"
          : matchedUpload
            ? "uploaded"
            : "missing";
        return { card, status, installedFile, installedUrl, matchedUpload };
      });
  }, [files]);

  const installedCount = useMemo(
    () => checklistRows.filter((r) => r.status === "installed").length,
    [checklistRows]
  );
  const uploadedPendingCount = useMemo(
    () => checklistRows.filter((r) => r.status === "uploaded").length,
    [checklistRows]
  );
  const missingCount = checklistRows.length - installedCount - uploadedPendingCount;

  const filteredChecklist = useMemo(() => {
    const q = checklistQuery.trim().toLowerCase();
    return checklistRows.filter((r) => {
      if (checklistStatusFilter !== "all" && r.status !== checklistStatusFilter) return false;
      if (checklistKindFilter !== "all" && r.card.kind !== checklistKindFilter) return false;
      if (q && !r.card.name.toLowerCase().includes(q) && !r.card.id.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [checklistRows, checklistStatusFilter, checklistKindFilter, checklistQuery]);

  const fetchList = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(apiUrl("/api/card-uploads"), {
        headers: { Authorization: `Bearer ${authToken}` },
      });
      const data = (await res.json()) as {
        ok?: boolean;
        error?: string;
        usedBytes?: number;
        maxBytes?: number;
        files?: UploadedCardFile[];
      };
      if (!res.ok || !data.ok) {
        setError(data.error || "Konnte Upload-Liste nicht laden.");
      } else {
        setFiles(data.files || []);
        setUsedBytes(Number(data.usedBytes || 0));
        if (data.maxBytes) setMaxBytes(Number(data.maxBytes));
      }
    } catch {
      setError("Server nicht erreichbar.");
    } finally {
      setLoading(false);
    }
  }, [authToken]);

  useEffect(() => {
    void fetchList();
  }, [fetchList]);

  async function uploadBatch(items: { file: File; relativePath: string }[]) {
    if (items.length === 0) return;
    setError(null);
    setStatusMsg(null);

    const valid: { file: File; relativePath: string }[] = [];
    let skippedType = 0;
    let skippedSize = 0;

    for (const item of items) {
      if (!isAllowedCardUploadFilename(item.file.name)) {
        skippedType++;
        continue;
      }
      if (item.file.size <= 0 || item.file.size > CARD_UPLOAD_MAX_FILE_BYTES) {
        skippedSize++;
        continue;
      }
      valid.push(item);
    }

    if (valid.length === 0) {
      setError(
        `Keine gültigen Dateien ausgewählt (erlaubt: PNG, JPG, JPEG, WEBP, PDF bis 25 MB). Übersprungen: ${skippedType} Format, ${skippedSize} Größe.`
      );
      return;
    }

    setUploading(true);
    let uploadedCount = 0;
    let failedCount = 0;

    try {
      for (let i = 0; i < valid.length; i++) {
        const { file, relativePath } = valid[i];
        const totalChunks = Math.max(1, Math.ceil(file.size / CARD_UPLOAD_CHUNK_RAW_BYTES));
        setProgressText(`Datei ${i + 1}/${valid.length}: ${relativePath} (Initialisiere...)`);

        const initRes = await fetch(apiUrl("/api/card-uploads/init"), {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${authToken}`,
          },
          body: JSON.stringify({
            filename: file.name,
            relativePath,
            mimeType: file.type,
            sizeBytes: file.size,
            chunkCount: totalChunks,
          }),
        });
        const initData = (await initRes.json()) as { ok?: boolean; id?: string; error?: string };
        if (!initRes.ok || !initData.ok || !initData.id) {
          failedCount++;
          setError(initData.error || `Fehler bei ${relativePath}`);
          continue;
        }

        const buffer = new Uint8Array(await file.arrayBuffer());
        let fileFailed = false;
        for (let c = 0; c < totalChunks; c++) {
          setProgressText(`Datei ${i + 1}/${valid.length}: ${relativePath} (Chunk ${c + 1}/${totalChunks})`);
          const start = c * CARD_UPLOAD_CHUNK_RAW_BYTES;
          const slice = buffer.subarray(start, Math.min(buffer.length, start + CARD_UPLOAD_CHUNK_RAW_BYTES));
          const chunkRes = await fetch(apiUrl(`/api/card-uploads/${encodeURIComponent(initData.id)}/chunk`), {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              Authorization: `Bearer ${authToken}`,
            },
            body: JSON.stringify({
              chunkIndex: c,
              dataBase64: bytesToBase64(slice),
            }),
          });
          if (!chunkRes.ok) {
            fileFailed = true;
            break;
          }
        }

        if (fileFailed) {
          failedCount++;
          // Cleanup partial upload
          await fetch(apiUrl(`/api/card-uploads/${encodeURIComponent(initData.id)}`), {
            method: "DELETE",
            headers: { Authorization: `Bearer ${authToken}` },
          }).catch(() => {});
        } else {
          uploadedCount++;
        }
      }

      const extras: string[] = [];
      if (skippedType > 0) extras.push(`${skippedType} andere Dateien ignoriert`);
      if (skippedSize > 0) extras.push(`${skippedSize} zu groß (>25 MB)`);
      if (failedCount > 0) extras.push(`${failedCount} fehlgeschlagen`);
      setStatusMsg(
        `✅ ${uploadedCount} Datei(en) gespeichert${extras.length > 0 ? ` (${extras.join(", ")})` : ""}.`
      );
      await fetchList();
    } finally {
      setUploading(false);
      setProgressText(null);
    }
  }

  async function handleDelete(file: UploadedCardFile) {
    setError(null);
    const res = await fetch(apiUrl(`/api/card-uploads/${encodeURIComponent(file.id)}`), {
      method: "DELETE",
      headers: { Authorization: `Bearer ${authToken}` },
    });
    if (!res.ok) {
      setError(`Konnte „${file.filename}“ nicht löschen.`);
      return;
    }
    if (previewFile?.id === file.id) setPreviewFile(null);
    await fetchList();
  }

  function handleFileChange(list: FileList | null) {
    if (!list || list.length === 0) return;
    const mapped = Array.from(list).map((f) => ({
      file: f,
      relativePath: (f as File & { webkitRelativePath?: string }).webkitRelativePath || f.name,
    }));
    void uploadBatch(mapped);
  }

  async function handleDrop(e: DragEvent<HTMLDivElement>) {
    e.preventDefault();
    setDragOver(false);
    if (uploading) return;
    const dropped = await collectDroppedFiles(e.dataTransfer);
    await uploadBatch(dropped);
  }

  const filtered = files.filter((f) =>
    f.relativePath.toLowerCase().includes(query.trim().toLowerCase())
  );
  const pct = Math.min(100, Math.round((usedBytes / Math.max(1, maxBytes)) * 100));

  function fileUrl(id: string, download = false) {
    return apiUrl(
      `/api/card-uploads/${encodeURIComponent(id)}/file?token=${encodeURIComponent(authToken)}${
        download ? "&download=1" : ""
      }`
    );
  }

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-4xl max-h-[88vh] flex flex-col rounded-2xl border border-indigo-500/50 bg-slate-900 shadow-2xl overflow-hidden"
      >
        {/* Header */}
        <div className="flex items-center justify-between gap-2 border-b border-slate-800 px-5 py-4 bg-slate-950/75">
          <div>
            <div className="text-[11px] font-bold uppercase tracking-wider text-indigo-400">
              Separater D1-Speicher (cardgame-uploads-db) • Angemeldet als {authUser}
            </div>
            <h3 className="text-lg font-black text-white mt-0.5">
              🖼️ Karten-Artwork hochladen (Ordner, PNG, JPG, PDF)
            </h3>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => void fetchList()}
              disabled={loading || uploading}
              className="rounded-lg border border-slate-700 bg-slate-800 px-2.5 py-1.5 text-xs font-semibold text-slate-200 hover:bg-slate-700 cursor-pointer"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
            </button>
            <button
              type="button"
              onClick={onClose}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-800 px-3 py-1.5 text-xs font-bold text-slate-200 hover:bg-slate-700 cursor-pointer"
            >
              <X className="h-3.5 w-3.5" /> Schließen
            </button>
          </div>
        </div>

        {/* Tabs: Uploads vs Built-in Graphics Checklist */}
        <div className="grid grid-cols-2 border-b border-slate-800 bg-slate-950/60 text-xs font-bold">
          <button
            type="button"
            onClick={() => setActiveTab("uploads")}
            className={`py-2.5 px-4 flex items-center justify-center gap-1.5 transition cursor-pointer ${
              activeTab === "uploads"
                ? "bg-indigo-600/20 text-indigo-200 border-b-2 border-indigo-400"
                : "text-slate-400 hover:text-white"
            }`}
          >
            <Upload className="h-3.5 w-3.5" /> Hochgeladene Dateien ({files.length})
          </button>
          <button
            type="button"
            onClick={() => setActiveTab("checklist")}
            className={`py-2.5 px-4 flex items-center justify-center gap-1.5 transition cursor-pointer ${
              activeTab === "checklist"
                ? "bg-emerald-600/20 text-emerald-200 border-b-2 border-emerald-400"
                : "text-slate-400 hover:text-white"
            }`}
          >
            <CheckCircle2 className="h-3.5 w-3.5" /> Eingebaute Grafiken ({installedCount} / {ALL_CARDS.length})
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          {activeTab === "checklist" ? (
            <div className="space-y-4">
              {/* Overall progress */}
              <div className="rounded-xl border border-slate-800 bg-slate-950/75 p-3.5 space-y-2 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="font-extrabold text-white">
                    Grafik-Fortschritt: {installedCount} von {ALL_CARDS.length} Karten fest eingebaut
                  </div>
                  <div className="flex flex-wrap gap-2 text-[11px]">
                    <span className="text-emerald-300 font-bold">✅ Eingebaut: {installedCount}</span>
                    <span className="text-amber-300 font-bold">📤 Hochgeladen: {uploadedPendingCount}</span>
                    <span className="text-slate-400 font-bold">⬜ Fehlt noch: {missingCount}</span>
                  </div>
                </div>
                <div className="h-2.5 w-full rounded-full bg-slate-800 overflow-hidden flex">
                  <div
                    className="h-full bg-emerald-500 transition-all"
                    style={{ width: `${(installedCount / Math.max(1, ALL_CARDS.length)) * 100}%` }}
                  />
                  <div
                    className="h-full bg-amber-400 transition-all"
                    style={{ width: `${(uploadedPendingCount / Math.max(1, ALL_CARDS.length)) * 100}%` }}
                  />
                </div>
                <p className="text-[11px] text-slate-400">
                  Sobald eine Grafik im Spiel unter <code className="text-slate-200">public/cards/&lt;cardId&gt;.(png|jpg|webp)</code> eingebaut ist, wechselt die Karte hier automatisch auf <strong className="text-emerald-300">Eingebaut</strong>.
                </p>
              </div>

              {/* Filter Controls */}
              <div className="flex flex-wrap items-center gap-2 text-xs">
                {(
                  [
                    ["all", `Alle (${ALL_CARDS.length})`],
                    ["installed", `✅ Eingebaut (${installedCount})`],
                    ["uploaded", `📤 Hochgeladen (${uploadedPendingCount})`],
                    ["missing", `⬜ Fehlt noch (${missingCount})`],
                  ] as const
                ).map(([key, label]) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setChecklistStatusFilter(key)}
                    className={`rounded-lg border px-2.5 py-1 font-bold cursor-pointer ${
                      checklistStatusFilter === key
                        ? "border-indigo-400 bg-indigo-600 text-white"
                        : "border-slate-700 bg-slate-950 text-slate-300 hover:bg-slate-800"
                    }`}
                  >
                    {label}
                  </button>
                ))}

                <select
                  value={checklistKindFilter}
                  onChange={(e) => setChecklistKindFilter(e.target.value as "all" | "character" | "item")}
                  className="rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1 text-xs text-white"
                >
                  <option value="all">Alle Typen</option>
                  <option value="character">Nur Charaktere</option>
                  <option value="item">Nur Items</option>
                </select>

                <div className="relative ml-auto">
                  <Search className="h-3.5 w-3.5 text-slate-500 absolute left-2.5 top-1.5" />
                  <input
                    type="text"
                    value={checklistQuery}
                    onChange={(e) => setChecklistQuery(e.target.value)}
                    placeholder="Karte suchen..."
                    className="rounded-lg border border-slate-700 bg-slate-950 pl-8 pr-2.5 py-1 text-xs text-white"
                  />
                </div>
              </div>

              {/* Card Checklist Rows */}
              <div className="grid gap-2 sm:grid-cols-2 max-h-[50vh] overflow-y-auto pr-1">
                {filteredChecklist.map(({ card, status, installedFile, installedUrl, matchedUpload }) => (
                  <div
                    key={card.id}
                    className={`flex items-center justify-between gap-2.5 rounded-xl border px-3 py-2 text-xs ${
                      status === "installed"
                        ? "border-emerald-500/45 bg-emerald-950/25"
                        : status === "uploaded"
                          ? "border-amber-500/45 bg-amber-950/20"
                          : "border-slate-800 bg-slate-950/60"
                    }`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      {installedUrl ? (
                        <img
                          src={installedUrl}
                          alt={card.name}
                          className="h-10 w-8 shrink-0 rounded object-cover border border-emerald-400/50"
                        />
                      ) : (
                        <div className="h-10 w-8 shrink-0 rounded border border-slate-800 bg-slate-900 flex items-center justify-center">
                          {status === "uploaded" ? (
                            <Clock className="h-4 w-4 text-amber-400" />
                          ) : (
                            <Circle className="h-3.5 w-3.5 text-slate-600" />
                          )}
                        </div>
                      )}
                      <div className="min-w-0">
                        <div className="truncate font-bold text-white">{card.name}</div>
                        <div className="truncate text-[10px] text-slate-400">
                          {card.kind === "character" ? `${card.anime} • ${card.attribute}` : `${card.itemType}-Item`}
                          {" • "}
                          <span className="font-mono text-slate-500">
                            {installedFile || matchedUpload?.filename || `${card.id}.png`}
                          </span>
                        </div>
                      </div>
                    </div>

                    <span
                      className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-extrabold border ${
                        status === "installed"
                          ? "border-emerald-400/50 bg-emerald-500/20 text-emerald-200"
                          : status === "uploaded"
                            ? "border-amber-400/50 bg-amber-500/20 text-amber-200"
                            : "border-slate-700 bg-slate-900 text-slate-400"
                      }`}
                    >
                      {status === "installed"
                        ? "✅ Eingebaut"
                        : status === "uploaded"
                          ? "📤 Wartet"
                          : "Fehlt"}
                    </span>
                  </div>
                ))}
                {filteredChecklist.length === 0 && (
                  <div className="sm:col-span-2 py-8 text-center text-xs text-slate-500">
                    Keine passenden Karten gefunden.
                  </div>
                )}
              </div>
            </div>
          ) : (
          <>
          {/* Storage meter */}
          <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-3 space-y-1.5 text-xs">
            <div className="flex items-center justify-between">
              <span className="font-bold text-slate-200">
                Belegter Speicher: {formatBytes(usedBytes)} / {formatBytes(maxBytes)} ({files.length} Dateien)
              </span>
              <span className="text-[11px] text-slate-400">Getrennt von der Spiel-Datenbank • Max. 25 MB/Datei</span>
            </div>
            <div className="h-2 w-full rounded-full bg-slate-800 overflow-hidden">
              <div
                className={`h-full transition-all ${pct > 85 ? "bg-rose-500" : "bg-indigo-500"}`}
                style={{ width: `${pct}%` }}
              />
            </div>
          </div>

          {/* Dropzone + File/Folder buttons */}
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setDragOver(true);
            }}
            onDragLeave={() => setDragOver(false)}
            onDrop={(e) => void handleDrop(e)}
            className={`rounded-2xl border-2 border-dashed p-5 text-center space-y-3 transition ${
              dragOver
                ? "border-indigo-400 bg-indigo-950/40"
                : "border-slate-700 bg-slate-950/50 hover:border-slate-600"
            }`}
          >
            <div className="text-sm font-bold text-white">
              Dateien oder ganze Ordner hier reinziehen
            </div>
            <p className="text-xs text-slate-400">
              Erlaubt: <strong>PNG, JPG/JPEG, WEBP, PDF</strong> (Ordnerstruktur bleibt beim Pullen erhalten; andere Dateien werden automatisch übersprungen).
            </p>
            <div className="flex flex-wrap justify-center gap-2 pt-1">
              <input
                ref={fileInputRef}
                type="file"
                multiple
                accept=".png,.jpg,.jpeg,.pdf,.webp,image/png,image/jpeg,image/webp,application/pdf"
                onChange={(e) => {
                  handleFileChange(e.target.files);
                  e.target.value = "";
                }}
                className="hidden"
              />
              <input
                ref={folderInputRef}
                type="file"
                multiple
                webkitdirectory=""
                onChange={(e) => {
                  handleFileChange(e.target.files);
                  e.target.value = "";
                }}
                className="hidden"
              />
              <button
                type="button"
                disabled={uploading}
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-extrabold text-white hover:bg-indigo-500 disabled:opacity-40 cursor-pointer"
              >
                <Upload className="h-4 w-4" /> Dateien wählen (PNG/JPG/PDF)
              </button>
              <button
                type="button"
                disabled={uploading}
                onClick={() => folderInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-extrabold text-white hover:bg-emerald-500 disabled:opacity-40 cursor-pointer"
              >
                <FolderUp className="h-4 w-4" /> Ganzen Ordner hochladen
              </button>
            </div>

            {progressText && (
              <div className="rounded-lg border border-indigo-500/40 bg-indigo-950/60 px-3 py-2 text-xs font-semibold text-indigo-200 animate-pulse">
                ⏳ {progressText}
              </div>
            )}
          </div>

          {statusMsg && (
            <div className="rounded-xl border border-emerald-500/40 bg-emerald-950/40 px-3 py-2 text-xs font-semibold text-emerald-200">
              {statusMsg}
            </div>
          )}
          {error && (
            <div className="rounded-xl border border-rose-500/50 bg-rose-950/50 px-3 py-2 text-xs font-semibold text-rose-200">
              ⚠️ {error}
            </div>
          )}

          {/* Optional inline preview */}
          {previewFile && (
            <div className="rounded-xl border border-indigo-500/50 bg-slate-950/90 p-3 space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="font-bold text-indigo-200 truncate">👁️ Vorschau: {previewFile.relativePath}</span>
                <button
                  type="button"
                  onClick={() => setPreviewFile(null)}
                  className="rounded bg-slate-800 px-2 py-0.5 text-slate-300 hover:bg-slate-700 cursor-pointer"
                >
                  ✕
                </button>
              </div>
              {previewFile.mimeType === "application/pdf" ? (
                <iframe
                  src={fileUrl(previewFile.id, false)}
                  title={previewFile.filename}
                  className="w-full h-72 rounded-lg border border-slate-800 bg-white"
                />
              ) : (
                <img
                  src={fileUrl(previewFile.id, false)}
                  alt={previewFile.filename}
                  className="max-h-72 mx-auto rounded-lg border border-slate-800 object-contain"
                />
              )}
            </div>
          )}

          {/* Uploaded files list */}
          <div className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-xs font-extrabold uppercase tracking-wider text-slate-400">
                Gespeicherte Dateien ({filtered.length})
              </div>
              <div className="relative">
                <Search className="h-3.5 w-3.5 text-slate-500 absolute left-2.5 top-2" />
                <input
                  type="text"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Pfad / Name filtern..."
                  className="rounded-lg border border-slate-700 bg-slate-950 pl-8 pr-2.5 py-1 text-xs text-white"
                />
              </div>
            </div>

            {loading ? (
              <div className="py-6 text-center text-xs text-slate-400">Lade Dateiliste...</div>
            ) : filtered.length === 0 ? (
              <div className="rounded-xl border border-slate-800 bg-slate-950/50 py-8 text-center text-xs text-slate-500">
                Noch keine Karten-Dateien hochgeladen.
              </div>
            ) : (
              <div className="space-y-1.5 max-h-72 overflow-y-auto pr-1">
                {filtered.map((f) => {
                  const isPdf = f.mimeType === "application/pdf";
                  return (
                    <div
                      key={f.id}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-800 bg-slate-950/75 px-3 py-2 text-xs"
                    >
                      <div className="flex items-center gap-2 min-w-0 flex-1">
                        {isPdf ? (
                          <FileText className="h-4 w-4 shrink-0 text-rose-400" />
                        ) : (
                          <FileImage className="h-4 w-4 shrink-0 text-sky-400" />
                        )}
                        <div className="min-w-0">
                          <div className="truncate font-bold text-white" title={f.relativePath}>
                            {f.relativePath}
                          </div>
                          <div className="text-[10px] text-slate-400">
                            {formatBytes(f.sizeBytes)} • von <strong className="text-slate-300">{f.uploadedBy}</strong> •{" "}
                            {new Date(f.createdAt).toLocaleString("de-DE")}
                          </div>
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => setPreviewFile(f)}
                          title="Vorschau"
                          className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-800 px-2 py-1 text-[11px] font-semibold text-sky-200 hover:bg-slate-700 cursor-pointer"
                        >
                          <Eye className="h-3.5 w-3.5" /> Vorschau
                        </button>
                        <a
                          href={fileUrl(f.id, true)}
                          download={f.filename}
                          className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-800 px-2 py-1 text-[11px] font-semibold text-emerald-200 hover:bg-slate-700"
                        >
                          <Download className="h-3.5 w-3.5" />
                        </a>
                        <button
                          type="button"
                          onClick={() => void handleDelete(f)}
                          title="Löschen"
                          className="inline-flex items-center rounded-lg border border-rose-500/40 bg-rose-950/40 px-2 py-1 text-[11px] font-semibold text-rose-200 hover:bg-rose-900/60 cursor-pointer"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Local Pull Hint */}
          <div className="rounded-xl border border-slate-800 bg-slate-950/60 px-3 py-2 text-[11px] text-slate-400">
            💻 <strong>Lokal pullen (Entwickler):</strong> Im Projektordner{" "}
            <code className="rounded bg-slate-900 px-1.5 py-0.5 font-mono text-indigo-300">npm run pull:cards</code>{" "}
            ausführen – lädt alle Dateien inkl. Ordnerstruktur in <code className="font-mono text-slate-200">incoming-cards/</code> herunter.
          </div>
          </>
          )}
        </div>
      </div>
    </div>
  );
}
