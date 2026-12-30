export interface ChangelogEntry {
  version: string;
  title: string;
  tag?: string;
  changes: string[];
}

export const CHANGELOG: ChangelogEntry[] = [
  {
    version: "0.6.10",
    title: "Bugfixes (RedRacer): Tenryu no Hoko Direktangriff & freie Zonenwahl bei Effekt-Beschwörungen",
    tag: "Bugfix",
    changes: [
      "Moves mit „greift gegenüberliegenden Charakter an“ (z. B. Wendys „Tenryu no Hoko“, Gajeels „Tetsuryu no Hoko“, Star Dress „Erdwelle“) können jetzt keinen direkten Angriff mehr ausführen – steht gegenüber kein Charakter, kann der Angriff nicht genutzt werden.",
      "Effekt-Beschwörungen (z. B. „Tor des gefallenen Engels“, „Sekke Shooting Star“, „Komm in meinen Orden!“, „Edo Tensei“, „Menschenmarionette“ & „Shintenshin no Jutsu“) öffnen jetzt bei mehreren freien Charakterzonen ein Zonen-Auswahlfenster (Zone 1–4 inkl. Anzeige, welcher Gegner gegenübersteht).",
    ],
  },
  {
    version: "0.6.9",
    title: "Smart Auto-Pass als Standard (Reaktionsfenster nur bei möglicher Reaktion)",
    tag: "Komfort",
    changes: [
      "Neuer „⚡ Auto-Pass: SMART“-Standardmodus: Reaktionsfenster werden automatisch übersprungen, sobald du kein spielbares Quick-Item und keine einsatzbereite aktive Fähigkeit hast – keine unnötigen „Nicht reagieren“-Klicks mehr!",
      "Per Klick auf den Button im Command Dock jederzeit umschaltbar zwischen SMART (Standard), IMMER (alle Reaktionen überspringen) und AUS (Bluff-Modus: fragt immer nach).",
    ],
  },
  {
    version: "0.6.8",
    title: "Sensei Bot nutzt Tonpa statt Chelsea im Tutorial (sauberer K.O. + Flächenschaden!)",
    tag: "Bugfix",
    changes: [
      "Sensei Bot beschwört in Runde 1 jetzt „Tonpa“ (60 HP, Gift – vergiftet Noelle) statt „Chelsea“, damit dein eigenes „Meer“ den Gegner nicht über Gaea Foundation verwirrend unangreifbar macht.",
      "In Runde 2 greift Wendy jetzt sauber mit „Tenryu no Hoko“ den gegenüberliegenden Tonpa an → Tonpa geht K.O. und Flächenschaden 1 bricht direkt Sekkes Schild daneben!",
    ],
  },
  {
    version: "0.6.7",
    title: "Tutorial-Battle-Fix: Chelsea/Meer Unangreifbar & Wendys Heilmagie",
    tag: "Bugfix",
    changes: [
      "Tutorial-Battle-Coach berücksichtigt jetzt automatisch „Unangreifbar“ (z. B. Chelsea + Meer via Gaea Foundation) und „greift gegenüberliegenden Charakter an“ (z. B. Wendys Tenryu no Hoko), sodass kein Deadlock mehr entstehen kann.",
      "Wendy nutzt im Tutorial-Kampf jetzt gezielt „Heilmagie (30/E)“ auf Noelle, um ihre Vergiftung zu entfernen & HP zu heilen, während Noelle dank Valkyrie Dress + Meer (Unaufhaltbar) Chelsea durchbricht und Kisame Sekkes Schild bricht.",
    ],
  },
  {
    version: "0.6.6",
    title: "Tutorial-Move-, Fähigkeits- & Kampf-Sperren vervollständigt",
    tag: "Bugfix",
    changes: [
      "Im Tutorial sind jetzt auch alle nicht vorgesehenen Moves, vorzeitigen Fähigkeiten, falschen Feld-Charaktere, Gratis/HP-Schalter sowie vorzeitiges „Battle beenden“ sauber gesperrt.",
      "Tutorial wählt bei Kisame automatisch seinen Angriffs-Move („Hieb“) als hervorgehobenen Move aus.",
    ],
  },
  {
    version: "0.6.5",
    title: "Tutorial-Zonen-Sperre für Charakter-, Item- & Kampf-Ziele",
    tag: "Bugfix",
    changes: [
      "Im Tutorial können Charaktere, Items und Angriffsziele in den geführten Runden jetzt nur noch in der gold markierten Zone abgelegt bzw. ausgewählt werden (sowohl per Klick als auch per Drag & Drop).",
    ],
  },
  {
    version: "0.6.4",
    title: "Tutorial-Attributsperre & Engine-Absicherung",
    tag: "Bugfix",
    changes: [
      "Im Tutorial bleiben alle anderen 10 Attribute jetzt auch NACH dem Anklicken von Wasser & Wind gesperrt (kein versehentliches Wechseln mehr vor dem Bestätigen).",
      "Mulligan, Starter-Wahl und Attribut-Wahl sind zusätzlich auch direkt in der Tutorial-Logik abgesichert.",
    ],
  },
  {
    version: "0.6.3",
    title: "Strenge Tutorial-Führung & Deck/Friedhof-Schutz",
    tag: "Bugfix",
    changes: [
      "Während der geführten Tutorial-Schritte (Runde 1–3) sind nicht vorgesehene Aktionen (z. B. Mulligan, falsche Attribute, falsche Handkarten, vorzeitiger Phasenwechsel) jetzt gesperrt – man kann die geskriptete Starthand & Reihenfolge nicht mehr versehentlich kaputtmachen.",
      "Die manuellen „Hand / Feld / Mill“-Buttons im Decks- & Friedhof-Tab sind im normalen Spiel und Tutorial jetzt ausgeblendet (reine Ansicht) und nur noch bei bewusst aktivierten 🛠️ Hybrid-Tools sichtbar.",
    ],
  },
  {
    version: "0.6.2",
    title: "Tiefes 3-Runden-Tutorial mit Spielfeld-Intro & Live-Highlights",
    tag: "Feature",
    changes: [
      "Neues Spielfeld-Intro-Modal im Vordergrund direkt beim Start des Tutorials: erklärt kompakt LP, 4 Charakter- & 3 Item-Zonen, M-/A-Deck und das rechte Command Dock, bevor der erste Schritt beginnt.",
      "Fest geskriptete Züge für die ersten 3 Runden (Zug 1–6) für Spieler & Sensei Bot: Noelle (Gratisbeschwörung), Wendy (60-HP-Budget), Meer (Perma), Samehada (Equip), Sekke (Schild), Chelsea (Vergiftung), Noelles aktive Fähigkeit (Valkyrie Dress), Kisame, Kampf & K.O., Das Herz der Karten & Juvia.",
      "Live-Spotlight-Highlights (gold-pulsierend + „👆“-Marker) direkt auf den exakten Buttons, Handkarten, Zonen, Fähigkeiten, Moves und Gegner-Zielen, die als Nächstes gedrückt oder gezogen werden sollen.",
    ],
  },
  {
    version: "0.6.1",
    title: "Sofortiges Cache-Busting für Karten-Grafiken",
    tag: "Bugfix",
    changes: [
      "Kartenbilder und Kartenrückseite werden jetzt automatisch mit der aktuellen Build-Version (`?v=...`) geladen, sodass Browser & CDN beim Update sofort die neuen Vollbild-Karten (mit Namen & Text) statt alter gecachter Bilder anzeigen.",
    ],
  },
  {
    version: "0.6.0",
    title: "Interaktives Tutorial-Duell, Deckbuilder-Tour & Vollbild-Karten (Option 1)",
    tag: "Großes Update",
    changes: [
      "Vollbild-Kartendarstellung (Option 1) für alle 25 designten Originalkarten von RedRacer: 1:1 im 5:7-Format ohne doppelten Text auf Hand, Feld, Item-Zonen, im Deckbuilder und in der Großansicht – nur Live-Werte (HP, Schilde, Zähler, Status, Temp-Attribut) schweben als kompakte Badges darüber.",
      "Neuer „🎓 Tutorial“-Button in der Lobby: startet sofort ein geführtes Offline-Trainingsduell gegen den automatischen Sensei Bot (komplett mit den neuen Vollbild-Karten).",
      "Live-Tutorial-Coach in 8 Schritten: erklärt Mulligan, Startspieler-Regel, 2 Fokus-Attribute, Ziehstapel, Gratis- & 60-HP-Beschwörung, Item-/Equip-Zonen, Battle Phase, Direktangriffe und die LIFO-Reaktionskette – synchron zu jeder eigenen Aktion.",
      "Neue interaktive 5-Schritt-Tour im Deckbuilder: startet automatisch beim ersten Besuch (und jederzeit über den „🎓 Tour“-Button) mit hervorgehobenen Bereichen für Kategorien, Filter, Banlist-Limits, 🎲 Zufalls-Deck und Turnier-Check.",
    ],
  },
  {
    version: "0.5.1",
    title: "25 neue Karten-Artworks & eigene TCG-Kartenrückseite",
    tag: "Visuals",
    changes: [
      "25 von RedRacer designte Karten-Artworks (6 Charaktere & 19 Items) sauber als einheitliches Artwork-Fenster im App-Rahmen integriert (Option 2).",
      "Artworks sind jetzt überall sichtbar: im Deckbuilder (Karten-Übersicht, Deckliste & Detail-Ansicht), auf der Hand, in den Charakter- & Item-Zonen sowie im Karten-Inspektor.",
      "Neue maßgeschneiderte Anime-TCG-Kartenrückseite im exakten 5:7-Kartenformat für alle Ziehstapel (M-Deck & A-Deck auf beiden Seiten) sowie verdeckte Handkarten.",
      "Automatische Erkennung in der Grafik-Checkliste aktualisiert (25/136 Karten direkt als eingebaut markiert).",
    ],
  },
  {
    version: "0.5.0",
    title: "Aufgeräumte Lobby, User-Dropdown, Profilbilder, Passwort ändern & Zufalls-Deck",
    tag: "Großes Update",
    changes: [
      "Aufgeräumter Startbildschirm: Untertitel unter „Anime TCG Arena“ entfernt und obere Leiste zu einem sauberen User-Dropdown-Menü zusammengefasst (Lautstärke bleibt direkt griffbereit daneben).",
      "Player Icons / Profilbilder: 16 thematische Embleme oder eigenes Bild hochladen (automatisch auf 128×128 px skaliert), dauerhaft im Konto gespeichert und direkt in Lobby, Warteraum & Arena sichtbar.",
      "Passwort ändern im angemeldeten Zustand (Altes Passwort → Neues Passwort) direkt über das User-Dropdown.",
      "Neuer „🎲 Zufalls-Deck“-Button im Deckbuilder: generiert mit 1 Klick ein turnierlegales, spielbares Zufalls-Deck (2 Fokus-Attribute, 40 M-Deck / 22 A-Deck, Banlist-geprüft).",
    ],
  },
  {
    version: "0.4.8",
    title: "Passwort-Reset per Benutzername ODER E-Mail",
    tag: "Update",
    changes: [
      "Im „Passwort vergessen?“-Fenster kann jetzt wahlweise der Benutzername oder direkt die hinterlegte E-Mail-Adresse eingegeben werden.",
    ],
  },
  {
    version: "0.4.7",
    title: "Passwort-Reset-Mails direkt via Google Apps Script",
    tag: "Update",
    changes: [
      "Worker unterstützt jetzt direkt einen geschützten Google Apps Script Mail-Webhook (`MAIL_WEBHOOK_URL` + `MAIL_WEBHOOK_SECRET`) für zuverlässigen E-Mail-Versand mit echter Google-SPF/DKIM-Signatur ohne eigene Domain.",
    ],
  },
  {
    version: "0.4.6",
    title: "Karten-Grafik-Checkliste im Upload-Fenster",
    tag: "Feature",
    changes: [
      "Neuer Tab „✅ Eingebaute Grafiken“ im Karten-Upload-Fenster: zeigt automatisch für alle Karten im Spiel an, welche Grafiken bereits eingebaut sind, welche hochgeladen auf den Einbau warten und welche noch fehlen (inkl. Filter, Suche & Thumbnail-Vorschau).",
      "Karten-Artwork-Erkennung automatisch aus `public/cards/` (unterstützt PNG, JPG, JPEG und WEBP ohne unnötige 404-Anfragen).",
    ],
  },
  {
    version: "0.4.5",
    title: "Passwort-Reset per E-Mail (Brevo)",
    tag: "Feature",
    changes: [
      "Optionales E-Mail-Feld beim Konto-Erstellen sowie „Reset-E-Mail“-Button in der Lobby-Kontoleiste für bestehende Konten.",
      "Neuer „Passwort vergessen?“-Ablauf im Login-Fenster: sendet einen 6-stelligen Einmal-Code (15 Min. gültig, max. 5 Versuche) per Brevo-Mail-API und meldet nach Passwortwechsel direkt an.",
    ],
  },
  {
    version: "0.4.4",
    title: "Playtest-Fixes: Asta Black Slash, Charmy, Sanji Skywalk & 8 weitere Spezial-Moves",
    tag: "Bugfix",
    changes: [
      "Asta („Black Slash“): Sperrt jetzt nur noch Magieangriffe für 1 Runde statt den kompletten Charakter zu sperren (Noelle kann danach weiterhin z. B. „Nest des Wasserdrachen“ nutzen).",
      "Charmy („Faustschlag des schlafenden Schafes“): Schläfert das Ziel nicht mehr fälschlich ein (Fehl-Erkennung durch das Wort „schlafenden“ im Move-Namen behoben; ebenso bei Lucy Urano Metoria, Robin Clutch & Reiju Poison Pink bereinigt).",
      "Sanji („Skywalk“): Macht Sanji jetzt tatsächlich unangreifbar bis er „Diable Jambe“ einsetzt – und der nächste „Diable Jambe“ macht 60 Schaden und hebt die Unangreifbarkeit wieder auf.",
      "8 weitere Spezial-Moves komplett ausprogrammiert: Charmy („Bankett des Vielfraß“), Gauche („Real Double“), Uravity („Zero Gravity“), Bakugo („Stun Grenade“), Naruto („Harem no Jutsu“), Robin („Sperre“ & „Clutch“), Reiju („Poison Pink“) und Momobami („Kartentausch“ & „Ass im Ärmel“).",
    ],
  },
  {
    version: "0.4.3",
    title: "Karten-Artwork Upload (RedRacer & Jonas)",
    tag: "Feature",
    changes: [
      "Neuer „Karten-Upload“-Button in der Lobby (exklusiv sichtbar & freigeschaltet für RedRacer und Jonas).",
      "Speichert Dateien in einer eigenen, von der Spiel-Datenbank getrennten Cloudflare-D1-Datenbank (cardgame-uploads-db, bis 480 MB) mit automatischem Chunking für große PNG-, JPG/JPEG-, WEBP- und PDF-Dateien sowie ganze Ordner.",
      "Vorschau, Einzel-Download, Löschen und lokales Pull-Skript (`npm run pull:cards`) für den direkten Import ins Projekt.",
    ],
  },
  {
    version: "0.4.2",
    title: "Rock Lee & alle verbleibenden aktiven Charakter-Fähigkeiten",
    tag: "Bugfix",
    changes: [
      "Rock Lee („Tor des Todes“): Funktioniert jetzt vollständig in der eigenen Battle-Phase statt einem Angriff – wählt ein gegnerisches Ziel und zerstört beide (inkl. Kombo mit Reinkarnationsgürtel). Außerdem blockiert „Omote Renge“ gegnerische Fähigkeiten als Reaktion.",
      "Alle übrigen aktiven Charakter-Fähigkeiten komplett ausprogrammiert: Bakugo (2 Zähler → alle Gegner zerstören), Reiju (Pink Hornet: 10 Gift-DMG + Vergiftung für alle Gegner), Robin (eigener Zug: alle Gegner sperren / gegnerischer Zug: nächsten Angriff komplett abwehren), Tonpa (Neulingsvernichter: diesen Zug beschworenen Charakter bouncen), Gauche (Mirror Shift: Charakter verschieben & laufendem Angriff ausweichen), Kurapika (Scarlet Eyes: Sperre +1 Runde & nächster Kettenangriff +20 DMG) und Takemichi (Hinweise aus der Zukunft: oberste Karten aller Decks prüfen & M-Decks nach Wahl mischen).",
      "Gray („Iced Shell“) und Franky („Coup de Vent“, bis zu 3× nutzbar) öffnen jetzt beim Zünden per Button sauber ein Zielauswahl-Modal.",
      "Rein passive/automatische Fähigkeiten (Akame, Mei Hatsume, Naruto, Hidan, Luffy, Gon) zeigen keinen falschen Aktivieren-Button mehr.",
    ],
  },
  {
    version: "0.4.1",
    title: "Changelog direkt in der App",
    tag: "UI",
    changes: [
      "Klick auf die Versionsnummer unten in der Lobby öffnet jetzt das vollständige Changelog ab v0.1.0.",
    ],
  },
  {
    version: "0.4.0",
    title: "In-Game Bug-Reporter & 24 Playtest-Fixes",
    tag: "Großes Update",
    changes: [
      "Neuer „🐛 Fehler melden“-Button jederzeit in der Arena: hängt Spielverlauf (Log) & Spielfeld-Zustand automatisch an und speichert den Report.",
      "Verschobenes 6-Spalten-Spielfeld exakt nach Regelwerk + klickbarer gegnerischer Friedhof.",
      "Equips & Items werden erst auf eine freie Item-Zone (1–3) gelegt, danach folgt die Zielauswahl; Equips werden beim Tod des Charakters mit zerstört.",
      "Gegner-Deck in der Lobby verborgen; eigenes Deck beim Durchsuchen alphabetisch sortiert (kein Ziehen-Spoiler).",
      "Reaktionsziel („🎯 Reaktion auf: ...“), Rest-Zugzähler auf Feldkarten und Umwandlung (Farbwechsel + „Temp: Attribut“) direkt sichtbar.",
      "Passive Fähigkeiten sind nicht mehr aktivierbar; „Gesperrt“ blockt jetzt alle Interaktionen inkl. HP-Zahlung fürs Beschwören; Death Note blockt auch indirekte Beschwörungen.",
      "Karten-Fixes: Leone, Toge (Zerstörung bei 4 Zählern), Sekke (Schild nur für sich + 10 DMG Reflektion), Chelsea (Gaea Foundation), Gildenkrieg & Bunte Truppe, Einseitiger Kampf, Noelle (Valkyrie Dress + Stacking), Verschrotten (auch eigene Items), Leorio (Travel & Faust), Shutdown + Eraserhead Kombi sowie Sasuke (Enton).",
    ],
  },
  {
    version: "0.3.1",
    title: "Fair-Play Zuschauer-Modus",
    tag: "Feature",
    changes: [
      "Räumen im Online- und LAN-Modus direkt als Zuschauer beitreten.",
      "Fair-Play-Standard: Hände, Decks und geheime Karten-Auswahlen bleiben verdeckt; Spieler können ihre Hand optional per Schalter („Hand: Offen“) für Zuschauer freigeben.",
    ],
  },
  {
    version: "0.3.0",
    title: "Lokale Decks, LAN-Multiplayer, Sounds & Regel-Pakete A–C",
    tag: "Großes Update",
    changes: [
      "Lokale Deck-Speicherung (decks.json) in der Windows PC-App + integrierter LAN-Host & Beitritt im eigenen WLAN/LAN.",
      "Prozedurale Soundeffekte für Ziehen, Beschwören, Angriffe, Kette, LP-Verlust, Würfel/Münzen und Sieg/Niederlage inkl. Lautstärke- & Stumm-Regler.",
      "Aufgeräumte Arena: Seiten-Command-Dock, manuelles Kartenziehen in der Draw-Phase, Auto-Pass, Drag & Drop für Handkarten und Hotseat-Auto-Skip leerer Reaktionsfenster.",
      "Regel-Pakete A, B & C: automatische Rundentimer, Equip-Regeln (Chelsea/Mei), AOE 1–3, Auswahl-Modals, Semikolon-Kosten, Deck-/Friedhof-Suchen und Boss-Karten (Akatsuki, Star Dress, Chrollo, Geass, Hidan, Uravity, Momobami, Kyte).",
      "Integriertes Regelwerk mit Spielfeld-Diagramm, Timing-Guide, Glossar & Banlist direkt in Lobby, Deckbuilder und Arena.",
    ],
  },
  {
    version: "0.2.0",
    title: "Auto-Update PC-App & Live-Versionierung",
    tag: "Update",
    changes: [
      "Live-Update-Shell für die Windows `.exe` (lädt neue Online-Versionen automatisch von Cloudflare ohne neuen Download).",
      "„Nach Updates suchen“-Button in der Lobby, `/api/version` Endpunkt und automatischer GitHub-Release-Build.",
    ],
  },
  {
    version: "0.1.0",
    title: "Initial Release – Anime TCG Arena",
    tag: "Release",
    changes: [
      "Online-Multiplayer über Cloudflare Workers & Durable Objects sowie lokaler Solo-/Hotseat-Modus.",
      "Private Konten (Benutzername + Passwort/PIN) mit Cloud-Deckspeicher, Deckbuilder mit Filtern & Banlist-Prüfung.",
      "Grundregeln (Mulligan, 2 Attribute, Gratis- & 60-HP-Beschwörung, LIFO-Reaktionskette, Status-Effekte) & erste Windows-`.exe`.",
    ],
  },
];
