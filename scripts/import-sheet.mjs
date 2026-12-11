import fs from "node:fs";
import path from "node:path";

const inputPath = process.argv[2];
if (!inputPath) {
  console.error("Usage: node scripts/import-sheet.mjs <path-to-gsheets-json>");
  process.exit(1);
}

const raw = fs.readFileSync(inputPath, "utf8");

function extractSection(text, title) {
  const marker = `--- ${title} ---`;
  const startIdx = text.indexOf(marker);
  if (startIdx === -1) throw new Error(`Section not found: ${title}`);
  const afterMarker = text.slice(startIdx + marker.length);
  const nextMarkerIdx = afterMarker.indexOf("\n--- ");
  const jsonText = (nextMarkerIdx === -1 ? afterMarker : afterMarker.slice(0, nextMarkerIdx)).trim();
  return JSON.parse(jsonText);
}

function slugify(str) {
  return str
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/ä/g, "ae")
    .replace(/ö/g, "oe")
    .replace(/ü/g, "ue")
    .replace(/ß/g, "ss")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

function parseMove(rawMove) {
  const text = (rawMove || "").trim();
  if (!text || text === "/") return null;

  // Handle pure number like Mei Hatsume Move 2 = "20"
  if (/^\d+$/.test(text)) {
    return {
      name: "Angriff",
      description: "",
      raw: text,
      isAttack: true,
      damage: Number(text),
      damageFormula: null,
      aoeLevel: 0,
      multiHit: 1,
      unstoppable: false,
      incurable: false,
      hitsAllEnemies: false,
      hitsOpposite: false,
      statusEffects: [],
    };
  }

  // Extract trailing damage number or formula
  let working = text;
  let damage = null;
  let damageFormula = null;

  // e.g. "40 + 10x Zähler", "10 + 5x Zähler", "30x Schwert", "15x Zähler", "10x Zähler"
  const formulaMatch = working.match(/(\d+\s*\+\s*\d+x\s*[^\s)]+|\d+x\s*[^\s)]+)\s*$/i);
  if (formulaMatch) {
    damageFormula = formulaMatch[1].trim();
    const baseMatch = damageFormula.match(/^(\d+)/);
    damage = baseMatch ? Number(baseMatch[1]) : 0;
    working = working.slice(0, formulaMatch.index).trim();
  } else {
    const dmgMatch = working.match(/\s+(\d+)\s*$/);
    if (dmgMatch) {
      damage = Number(dmgMatch[1]);
      working = working.slice(0, dmgMatch.index).trim();
    }
  }

  // Split name and parenthetical description
  let name = working;
  let description = "";
  const parenStart = working.indexOf("(");
  if (parenStart !== -1 && working.endsWith(")")) {
    name = working.slice(0, parenStart).trim();
    description = working.slice(parenStart + 1, -1).trim();
  }
  if (!name) {
    name = description ? description.slice(0, 28) : "Move";
  }

  const lower = text.toLowerCase();
  const isAttack =
    damage !== null ||
    lower.includes("zählt als angriff") ||
    lower.includes("wird als angriff behandelt");

  const aoeMatch = lower.match(/flächenschaden\s*(\d)/);
  const aoeLevel = aoeMatch ? Number(aoeMatch[1]) : 0;

  const multiMatch = lower.match(/multi-hit\s*(\d+)/);
  const multiHit = multiMatch ? Number(multiMatch[1]) : 1;

  const statusEffects = [];
  if (lower.includes("vereis")) statusEffects.push("Vereisung");
  if (lower.includes("vergift")) statusEffects.push("Vergiftung");
  if (lower.includes("verbrenn")) statusEffects.push("Verbrennung");
  if (lower.includes("schlaf")) statusEffects.push("Schlaf");
  if (lower.includes("sperr")) statusEffects.push("Gesperrt");

  return {
    name,
    description,
    raw: text,
    isAttack,
    damage,
    damageFormula,
    aoeLevel,
    multiHit,
    unstoppable: lower.includes("unaufhaltbar"),
    incurable: lower.includes("unheilbar"),
    hitsAllEnemies: lower.includes("alle gegnerischen charaktere") || lower.includes("alle gegner"),
    hitsOpposite: lower.includes("gegenüberliegenden charakter"),
    statusEffects,
  };
}

function parseAbility(rawAbility) {
  const text = (rawAbility || "").trim();
  if (!text) {
    return { name: "Keine", description: "", raw: "", likelyPassive: true };
  }
  let name = text;
  let description = "";
  const parenStart = text.indexOf("(");
  if (parenStart !== -1 && text.endsWith(")")) {
    name = text.slice(0, parenStart).trim();
    description = text.slice(parenStart + 1, -1).trim();
  }
  if (!name) name = "Fähigkeit";

  const lower = text.toLowerCase();
  const likelyPassive =
    lower.includes("dragon slayer") ||
    lower.includes("water body") ||
    lower.includes("antimagie") ||
    lower.includes("unaufhaltbar") && !lower.includes("wähle") && !lower.includes("entscheidest") ||
    lower.includes("immun") && !lower.includes("für 1 runde") ||
    lower.includes("unangreifbar") && !lower.includes("für 1 runde") ||
    lower.includes("pro runde") && !lower.includes("für 3 runden") ||
    lower.includes("2 angriffe pro zug") ||
    lower.includes("halb kalt, halb heiss") ||
    lower.includes("magnetarm") ||
    lower.includes("gaea foundation") ||
    lower.includes("pumpkin") ||
    lower.includes("dark shadow") ||
    lower.includes("su long") ||
    lower.includes("fusion") ||
    lower.includes("rückhall") ||
    lower.includes("würfle zweimal") ||
    lower.includes("schwertmeister");

  return { name, description, raw: text, likelyPassive };
}

const glossarRows = extractSection(raw, "Glossar");
const charRows = extractSection(raw, "Charaktere");
const itemRows = extractSection(raw, "Items");
const banlistRows = extractSection(raw, "Banlist");

// 1. Glossary
const glossary = [];
for (let i = 1; i < glossarRows.length; i++) {
  const row = glossarRows[i];
  if (!row || row.length < 2) continue;
  const term = (row[0] || "").trim();
  const meaning = (row[1] || "").trim();
  if (!term || !meaning) continue;
  glossary.push({ term, meaning });
}

// 2. Banlist
const banlist = [];
const banlistByName = new Map();
for (let i = 1; i < banlistRows.length; i++) {
  const row = banlistRows[i];
  if (!row || row.length < 3) continue;
  const name = (row[0] || "").trim();
  if (!name) continue;
  const cardType = (row[1] || "").trim();
  const maxCopies = Number(row[2]);
  const reason = (row[3] || "").trim();
  banlist.push({ name, cardType, maxCopies, reason });
  banlistByName.set(name.toLowerCase(), maxCopies);
}

const usedIds = new Set();
function makeId(prefix, name) {
  let id = `${prefix}-${slugify(name)}`;
  let counter = 2;
  while (usedIds.has(id)) {
    id = `${prefix}-${slugify(name)}-${counter++}`;
  }
  usedIds.add(id);
  return id;
}

// 3. Characters
const characters = [];
for (let i = 1; i < charRows.length; i++) {
  const row = charRows[i];
  if (!row || row.length < 3) continue;
  const name = (row[0] || "").trim();
  if (!name) continue;
  const anime = (row[1] || "").trim();
  const attribute = (row[2] || "").trim();
  const abilityRaw = (row[3] || "").trim();
  const move1Raw = (row[4] || "").trim();
  const move2Raw = (row[5] || "").trim();
  const hp = Number(row[6]) || 80;

  // Inherit Dragon Slayer full description for Wendy & Gajeel
  const abilityText =
    abilityRaw === "Dragon Slayer"
      ? "Dragon Slayer (Immun gegen Schaden des eigenen Attributs + Schaden um 0.5x verstärkt pro Angriff auf ihn des eigenen Attributs)"
      : abilityRaw;

  const secondaryAttributes = [];
  if (name === "Shoto") secondaryAttributes.push("Feuer");

  const maxCopies = banlistByName.get(name.toLowerCase()) ?? 3;

  characters.push({
    id: makeId("char", name),
    kind: "character",
    deck: "M",
    name,
    anime,
    attribute,
    secondaryAttributes,
    hp,
    ability: parseAbility(abilityText),
    moves: [parseMove(move1Raw), parseMove(move2Raw)].filter(Boolean),
    maxCopies,
  });
}

// 4. Items
const items = [];
for (let i = 1; i < itemRows.length; i++) {
  const row = itemRows[i];
  if (!row || row.length < 3) continue;
  const name = (row[0] || "").trim();
  if (!name) continue;
  const artRef = (row[1] || "").trim();
  const effect = (row[2] || "").trim();
  const rawSubtype = (row[3] || "").trim();

  let itemType = "Normal";
  if (rawSubtype === "Quick" || rawSubtype === "Equip" || rawSubtype === "Perma") {
    itemType = rawSubtype;
  }

  const goesToADeck =
    itemType === "Quick" ||
    itemType === "Equip" ||
    effect.toLowerCase().includes("kommt ins a-deck");

  const maxCopies = banlistByName.get(name.toLowerCase()) ?? 3;

  // Detect conditional quick-item text
  const conditionalQuickMatch = effect.match(/Falls du einen "([^"]+)"[- ]Charakter besitzt ist diese Karte ein Quick-Item/i);

  items.push({
    id: makeId("item", name),
    kind: "item",
    itemType,
    deck: goesToADeck ? "A" : "M",
    name,
    artRef,
    effect,
    conditionalQuickAnime: conditionalQuickMatch ? conditionalQuickMatch[1] : null,
    maxCopies,
  });
}

const catalog = {
  generatedAt: new Date().toISOString(),
  sourceSpreadsheetId: "1GKzuirjINFMauu0S2S-Qbwa2Qv41sr23LCGwegLwIzw",
  attributes: [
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
  ],
  magicAttributes: ["Feuer", "Eis", "Wind", "Wasser", "Licht", "Dunkel", "Gift", "Blitz", "Erde"],
  glossary,
  banlist,
  characters,
  items,
};

const outDir = path.resolve("src/shared");
fs.mkdirSync(outDir, { recursive: true });
const outFile = path.join(outDir, "card-catalog.json");
fs.writeFileSync(outFile, JSON.stringify(catalog, null, 2), "utf8");

console.log(
  `Imported ${characters.length} characters, ${items.length} items (M-Deck: ${items.filter((i) => i.deck === "M").length}, A-Deck: ${items.filter((i) => i.deck === "A").length}), ${glossary.length} glossary entries, ${banlist.length} banlist entries -> ${outFile}`
);
