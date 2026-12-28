#!/usr/bin/env node
/**
 * Pulls all uploaded card files (PNG/JPG/PDF + folder structure) from the
 * separate Cloudflare D1 `cardgame-uploads-db` into ./incoming-cards/
 *
 * Usage:
 *   npm run pull:cards
 *   CARDGAME_USER=Jonas CARDGAME_PASS=... npm run pull:cards
 */
import fs from "node:fs";
import path from "node:path";
import readline from "node:readline/promises";
import { stdin as input, stdout as output } from "node:process";

const SERVER = (process.env.CARDGAME_SERVER || "https://anime-tcg-arena.jonas-alker1.workers.dev").replace(/\/+$/, "");
const OUT_DIR = path.resolve(process.cwd(), "incoming-cards");

async function main() {
  let username = process.env.CARDGAME_USER || "";
  let password = process.env.CARDGAME_PASS || "";

  if (!username || !password) {
    const rl = readline.createInterface({ input, output });
    try {
      if (!username) username = (await rl.question("Benutzername (Jonas oder RedRacer): ")).trim();
      if (!password) password = (await rl.question("Passwort/PIN: ")).trim();
    } finally {
      rl.close();
    }
  }

  console.log(`\n🔐 Anmeldung bei ${SERVER} als "${username}"...`);
  const loginRes = await fetch(`${SERVER}/api/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ username, password }),
  });
  const loginData = await loginRes.json();
  if (!loginRes.ok || !loginData.ok || !loginData.token) {
    console.error("❌ Login fehlgeschlagen:", loginData.error || loginRes.status);
    process.exit(1);
  }
  const token = loginData.token;

  console.log("📋 Lade Dateiliste aus cardgame-uploads-db...");
  const listRes = await fetch(`${SERVER}/api/card-uploads`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  const listData = await listRes.json();
  if (!listRes.ok || !listData.ok) {
    console.error("❌ Zugriff fehlgeschlagen:", listData.error || listRes.status);
    process.exit(1);
  }

  const files = listData.files || [];
  console.log(
    `📦 Gefunden: ${files.length} Datei(en) (${(listData.usedBytes / (1024 * 1024)).toFixed(2)} MB)\n`
  );

  if (files.length === 0) {
    console.log("Nichts zum Herunterladen vorhanden.");
    return;
  }

  fs.mkdirSync(OUT_DIR, { recursive: true });
  let downloaded = 0;
  let skipped = 0;

  for (const f of files) {
    const safeRel = String(f.relativePath || f.filename)
      .split("/")
      .filter((s) => s && s !== "." && s !== "..")
      .join(path.sep);
    const dest = path.resolve(OUT_DIR, safeRel);
    if (!dest.startsWith(OUT_DIR)) continue;

    // Skip if already present locally with identical size
    if (fs.existsSync(dest) && fs.statSync(dest).size === Number(f.sizeBytes)) {
      skipped++;
      continue;
    }

    fs.mkdirSync(path.dirname(dest), { recursive: true });
    process.stdout.write(`⬇️  ${f.relativePath} (${(f.sizeBytes / 1024).toFixed(1)} KB)... `);
    const fileRes = await fetch(`${SERVER}/api/card-uploads/${encodeURIComponent(f.id)}/file`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    if (!fileRes.ok) {
      console.log(`❌ Fehler (${fileRes.status})`);
      continue;
    }
    const buf = Buffer.from(await fileRes.arrayBuffer());
    fs.writeFileSync(dest, buf);
    console.log("✓");
    downloaded++;
  }

  console.log(`\n✅ Fertig! ${downloaded} neu heruntergeladen, ${skipped} bereits aktuell.`);
  console.log(`📁 Zielordner: ${OUT_DIR}`);
}

main().catch((err) => {
  console.error("❌ Unerwarteter Fehler:", err);
  process.exit(1);
});
