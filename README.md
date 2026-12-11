# Anime TCG Arena

Online-Multiplayer Trading Card Game auf Basis deines Rulesets & Google-Sheet-Kartenkatalogs – als **Cloudflare Workers App** (mit SQLite Durable Objects) und als **Windows PC-App (`.exe`)**.

## Features

- **Alle 136 Karten** aus dem Google Sheet (56 Charaktere, 80 Items, 32 Glossar-Einträge, 15 Banlist-Regeln)
- **Private Konten (Username + Passwort/PIN):** Gespeichert in isolierten Cloudflare SQLite Durable Objects (`UserAccount`), Passwörter per PBKDF2-SHA256 gehasht
- **Übersichtlicher Deckbuilder:** 3 Kategorien (Charaktere nach Anime-Tabs, Main-Items, A-Deck-Items), max. 9 Karten pro Seite, Banlist-Prüfung, Fortschrittsbalken, JSON Import/Export
- **Hybrid-Regel-Engine:** Vollautomatische Grundregeln (Setup, Mulligan, 2 Attribute, Gratisbeschwörung & 60 HP Freibetrag, Battle & Direktangriff, LIFO-Reaktionskette, Equip-Rückmischung, Hidden-Info-Filter) + synchronisierte Hybrid-Tools für Spezialkarten
- **Online-Multiplayer & Solo-Test/Hotseat:** 6-stellige Raum-Codes, Einladungslinks, Best of 1 / Best of 3

## Entwicklung & Befehle

```bash
# Lokal starten (Client + lokaler Cloudflare Worker + Durable Objects)
npm run dev

# Unit-Tests ausführen
npm test

# Production-Build (Client + Cloudflare Worker)
npm run build

# Auf Cloudflare Workers deployen
npm run deploy

# Portable Windows .exe bauen (-> release/Anime-TCG-Arena-Portable.exe)
npm run dist:win
```

## Eigene Kartenbilder nachrüsten

PNG-Dateien einfach nach `<card-id>.png` benannt (z. B. `char-natsu.png`, `item-death-note.png`) in `public/cards/` ablegen.
