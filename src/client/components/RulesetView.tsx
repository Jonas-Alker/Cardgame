import { BookOpen, ShieldAlert, X } from "lucide-react";
import { useState } from "react";
import { CARD_CATALOG } from "../../shared/cards";

interface RulesetContentProps {
  initialTab?: "rules" | "glossary" | "banlist";
}

export function RulesetContent({ initialTab = "rules" }: RulesetContentProps) {
  const [tab, setTab] = useState<"rules" | "glossary" | "banlist">(initialTab);
  const [glossarySearch, setGlossarySearch] = useState("");

  const filteredGlossary = CARD_CATALOG.glossary.filter((g) => {
    const q = glossarySearch.trim().toLowerCase();
    if (!q) return true;
    return g.term.toLowerCase().includes(q) || g.meaning.toLowerCase().includes(q);
  });

  return (
    <div className="space-y-4">
      {/* Sub-Tabs */}
      <div className="flex flex-wrap gap-2">
        <button
          onClick={() => setTab("rules")}
          className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-bold cursor-pointer ${
            tab === "rules"
              ? "bg-indigo-600 text-white"
              : "bg-slate-900 text-slate-300 border border-slate-700 hover:bg-slate-800"
          }`}
        >
          <BookOpen className="h-3.5 w-3.5" /> Regelwerk
        </button>
        <button
          onClick={() => setTab("glossary")}
          className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-bold cursor-pointer ${
            tab === "glossary"
              ? "bg-emerald-600 text-white"
              : "bg-slate-900 text-slate-300 border border-slate-700 hover:bg-slate-800"
          }`}
        >
          Glossar ({CARD_CATALOG.glossary.length})
        </button>
        <button
          onClick={() => setTab("banlist")}
          className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-bold cursor-pointer ${
            tab === "banlist"
              ? "bg-rose-600 text-white"
              : "bg-slate-900 text-slate-300 border border-slate-700 hover:bg-slate-800"
          }`}
        >
          <ShieldAlert className="h-3.5 w-3.5" /> Banlist ({CARD_CATALOG.banlist.length})
        </button>
      </div>

      {tab === "glossary" ? (
        <div className="space-y-3">
          <input
            type="text"
            value={glossarySearch}
            onChange={(e) => setGlossarySearch(e.target.value)}
            placeholder="Begriff suchen (z. B. Unaufhaltbar, Flächenschaden, Schild)..."
            className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2 text-sm text-white placeholder-slate-500 focus:border-emerald-500 focus:outline-none"
          />
          <div className="grid gap-2.5 sm:grid-cols-2">
            {filteredGlossary.map((g) => (
              <div key={g.term} className="rounded-xl border border-slate-800 bg-slate-950/75 p-3">
                <div className="text-sm font-bold text-emerald-300">{g.term}</div>
                <p className="mt-1 text-xs text-slate-300 leading-relaxed">{g.meaning}</p>
              </div>
            ))}
          </div>
        </div>
      ) : tab === "banlist" ? (
        <div className="overflow-hidden rounded-xl border border-slate-800 bg-slate-950/75">
          <table className="w-full text-left text-xs sm:text-sm">
            <thead className="border-b border-slate-800 bg-slate-900 text-[11px] uppercase text-slate-400">
              <tr>
                <th className="px-4 py-2.5">Karte</th>
                <th className="px-4 py-2.5">Typ</th>
                <th className="px-4 py-2.5">Limit</th>
                <th className="px-4 py-2.5">Grund</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/70">
              {CARD_CATALOG.banlist.map((b) => (
                <tr key={b.name} className="hover:bg-slate-900/60">
                  <td className="px-4 py-2 font-semibold text-white">{b.name}</td>
                  <td className="px-4 py-2 text-slate-300">{b.cardType}</td>
                  <td className="px-4 py-2">
                    <span
                      className={`rounded-full px-2 py-0.5 text-[11px] font-bold ${
                        b.maxCopies === 1
                          ? "bg-rose-500/25 text-rose-200 border border-rose-500/50"
                          : "bg-amber-500/25 text-amber-200 border border-amber-500/50"
                      }`}
                    >
                      Max {b.maxCopies}x
                    </span>
                  </td>
                  <td className="px-4 py-2 text-slate-300">{b.reason}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="space-y-4 text-xs sm:text-sm text-slate-200 leading-relaxed">
          {/* Decks & Ziel */}
          <div className="grid gap-3 md:grid-cols-2">
            <section className="rounded-2xl border border-slate-800 bg-slate-950/75 p-4 space-y-2">
              <h3 className="text-base font-extrabold text-amber-300">🃏 Decks</h3>
              <p>
                Jeder Spieler hat <strong>zwei Decks</strong>:
              </p>
              <ul className="list-disc pl-5 space-y-1 text-slate-300">
                <li>
                  <strong className="text-white">Main-Deck (M-Deck):</strong> 40–60 Karten (Charaktere, normale Items &amp; Perma-Items).
                </li>
                <li>
                  <strong className="text-white">Ausrüstungs-Deck (A-Deck):</strong> 20–30 Karten (ausschließlich Quick- und Equip-Items, sowie Karten mit „Kommt ins A-Deck“).
                </li>
                <li>
                  Maximal <strong className="text-white">3 Exemplare</strong> derselben Karte (Ausnahmen stehen auf der Banlist: max. 1x oder 2x).
                </li>
                <li>
                  Decks werden zu Spielbeginn sowie jedes Mal gemischt, wenn man eine Karte aus dem Deck nimmt oder ausspielt.
                </li>
              </ul>
            </section>

            <section className="rounded-2xl border border-slate-800 bg-slate-950/75 p-4 space-y-2">
              <h3 className="text-base font-extrabold text-rose-300">🎯 Ziel &amp; Spielstart</h3>
              <p>
                Jeder Spieler startet mit <strong className="text-white">6 Lifepoints (LP)</strong>. Werden deine LP auf 0 reduziert, verlierst du. LP verliert man durch <strong className="text-white">direkte Angriffe</strong> (1 LP pro Angriff).
              </p>
              <ul className="list-disc pl-5 space-y-1 text-slate-300">
                <li>
                  <strong className="text-white">Starthand &amp; Mulligan:</strong> Ziehe 4 Karten vom M-Deck und 1 vom A-Deck. Bei Unzufriedenheit darfst du alles zurückmischen und anschließend <strong className="text-white">4 Karten vom M-Deck</strong> ziehen.
                </li>
                <li>
                  <strong className="text-white">Startspieler:</strong> Per Zufall (Münze/Würfel) wird gewählt, wer entscheidet, wer beginnt. Im Best-of-3 entscheidet der Verlierer des letzten Spiels.
                </li>
                <li>
                  <strong className="text-white">Attribute:</strong> Beginnend beim Startspieler nennt jeder Spieler <strong className="text-white">2 Attribute</strong>.
                </li>
              </ul>
            </section>
          </div>

          {/* 4 Phasen */}
          <section className="rounded-2xl border border-indigo-500/30 bg-slate-950/80 p-4 space-y-3">
            <h3 className="text-base font-extrabold text-indigo-300">⏱️ Zugablauf (4 Phasen — 2 Züge = 1 Runde)</h3>
            <div className="grid gap-2.5 sm:grid-cols-2">
              <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-3">
                <div className="font-bold text-sky-300">1. Draw-Phase</div>
                <p className="mt-1 text-xs text-slate-300">
                  Ziehe von beiden Decks je 1 Karte. Danach darf der Gegner reagieren; passiert nichts, startet die Main-Phase.
                </p>
                <div className="mt-2 rounded-lg bg-amber-950/40 border border-amber-500/30 px-2.5 py-1.5 text-[11px] text-amber-200">
                  <strong>Ausnahmen:</strong> Im 1. Zug des Spiels wird nur vom A-Deck gezogen. Bei <strong>3 A-Deck-Karten auf der Hand</strong> darf man nicht vom A-Deck ziehen (auch nicht durch Effekte).
                </div>
              </div>

              <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-3">
                <div className="font-bold text-emerald-300">2. Main-Phase</div>
                <p className="mt-1 text-xs text-slate-300">
                  Spiele beliebig Charaktere &amp; Items (dieselbe Karte nie 2x im selben Zug). Pro Main-Phase gibt es <strong>1 Gratisbeschwörung</strong> eines Charakters deiner gewählten Attribute. Weitere Charaktere kosten ihre HP – bezahlbar über deinen <strong>60 HP Freibetrag</strong> und/oder Abziehen von HP eigener Charaktere (zählt nicht als Schaden).
                </p>
              </div>

              <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-3">
                <div className="font-bold text-rose-300">3. Battle-Phase</div>
                <p className="mt-1 text-xs text-slate-300">
                  Jeder Charakter darf in beliebiger Reihenfolge <strong>1 Move</strong> nutzen (Move + Ziel ansagen). Moves mit Schadenswert sind <strong>Angriffe</strong> (im 1. Zug generell verboten; nur auf gegnerische Charaktere). Hat der Gegner keine blockenden Charaktere, darfst du ihn direkt angreifen (<strong>−1 LP</strong> pro Angriff).
                </p>
              </div>

              <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-3">
                <div className="font-bold text-violet-300">4. End-Phase</div>
                <p className="mt-1 text-xs text-slate-300">
                  Wirf M-Deck-Handkarten ab, bis maximal <strong>5 übrig</strong> sind. Danach erhält der Gegner eine letzte Möglichkeit zum Reagieren, bevor sein Zug beginnt.
                </p>
              </div>
            </div>
          </section>

          {/* Kartentypen */}
          <section className="rounded-2xl border border-slate-800 bg-slate-950/75 p-4 space-y-2.5">
            <h3 className="text-base font-extrabold text-sky-300">🛡️ Karten &amp; Fähigkeiten</h3>
            <ul className="list-disc pl-5 space-y-1.5 text-xs sm:text-sm text-slate-300">
              <li>
                <strong className="text-white">Aktive Fähigkeit:</strong> Auch im gegnerischen Zug oder als Reaktion nutzbar, aber insgesamt nur <strong>ein einziges Mal</strong> pro Charakter. Wird sie nach Aktivierung deaktiviert, verpufft der Effekt, sie ist aber trotzdem verbraucht.
              </li>
              <li>
                <strong className="text-white">Passive Fähigkeit:</strong> Permanent aktiv; reaktiviert sich nach Deaktivierung zum nächstmöglichen Zeitpunkt. Auf passive Fähigkeiten kann <strong>nicht reagiert</strong> werden.
              </li>
              <li>
                <strong className="text-white">Normale &amp; Perma-Items:</strong> Werden in der Main-Phase in eine der 3 Item-Zonen gelegt. Normale Items gehen nach Auflösung auf den Friedhof; Perma-Items bleiben liegen, bis sie zerstört werden.
              </li>
              <li>
                <strong className="text-white">Quick-Items:</strong> Können auch im gegnerischen Zug und als Reaktion gespielt werden.
              </li>
              <li>
                <strong className="text-white">Equip-Items:</strong> Wählen einen eigenen Charakter (normal max. 1 Equip pro Charakter). Wird der ausgerüstete Charakter <strong>zerstört</strong>, wird das Equip-Item <strong>ins A-Deck zurückgemischt</strong>; verlässt er auf andere Weise das Feld (z. B. Bounce/Opfer), geht es auf den <strong>Friedhof</strong>.
              </li>
            </ul>
          </section>

          {/* Quick-Item & Reaktionskette */}
          <div className="grid gap-3 md:grid-cols-2">
            <section className="rounded-2xl border border-violet-500/35 bg-slate-950/80 p-4 space-y-2">
              <h3 className="text-base font-extrabold text-violet-300">⚡ Timing für Quick-Items &amp; Aktive Fähigkeiten</h3>
              <div className="space-y-1.5 text-xs text-slate-300">
                <div>
                  <strong className="text-white">Im eigenen Zug:</strong> Main- &amp; Battle-Phase jederzeit; Draw- &amp; End-Phase nur als Reaktion.
                </div>
                <div className="pt-1 font-bold text-violet-200">Im gegnerischen Zug:</div>
                <ul className="list-disc pl-5 space-y-1">
                  <li><strong>Draw-Phase:</strong> nachdem der Gegner gezogen hat</li>
                  <li><strong>Main-Phase:</strong> nur als Reaktion</li>
                  <li><strong>Battle-Phase:</strong> zu Beginn, am Ende, nach Ansage von Move &amp; Ziel, nach Ausführung eines Moves und als Reaktion</li>
                  <li><strong>End-Phase:</strong> jederzeit</li>
                </ul>
              </div>
            </section>

            <section className="rounded-2xl border border-amber-500/35 bg-slate-950/80 p-4 space-y-2">
              <h3 className="text-base font-extrabold text-amber-300">⛓️ Reaktionskette (LIFO) &amp; Kosten</h3>
              <ul className="list-disc pl-5 space-y-1.5 text-xs text-slate-300">
                <li>
                  Man kann auf das Ausspielen von Karten und die Aktivierung aktiver Fähigkeiten mit Quick-Items oder aktiven Fähigkeiten reagieren.
                </li>
                <li>
                  Wenn kein Spieler mehr reagieren möchte, lösen die Effekte in <strong className="text-white">umgekehrter Reihenfolge</strong> auf (zuletzt gespielte Karte zuerst).
                </li>
                <li>
                  Deaktivierte Fähigkeiten und zerstörte Items führen ihre Effekte <strong className="text-white">nicht</strong> aus.
                </li>
                <li>
                  <strong className="text-amber-200">Semikolon-Regel (;):</strong> Alles vor einem <code>;</code> sind <strong>Kosten</strong> und wird sofort beim Ausspielen bezahlt, bevor der Gegner reagieren darf.
                </li>
                <li>
                  Du darfst auch auf deine eigenen Karten/Effekte reagieren, wenn der Gegner nicht reagiert.
                </li>
              </ul>
            </section>
          </div>

          {/* Spielfeld-Schema */}
          <section className="rounded-2xl border border-slate-800 bg-slate-950/75 p-4 space-y-2.5">
            <h3 className="text-base font-extrabold text-emerald-300">🗺️ Spielfeld-Aufbau</h3>
            <div className="overflow-x-auto">
              <div className="min-w-[480px] space-y-1.5 text-center text-[11px] font-bold">
                <div className="text-xs text-slate-400">Spieler 1</div>
                <div className="grid grid-cols-6 gap-1.5">
                  <div className="rounded-lg bg-amber-950/60 border border-amber-500/40 py-2 text-amber-200">M-Deck</div>
                  <div className="rounded-lg bg-slate-900 border border-slate-700 py-2 text-slate-300">Friedhof</div>
                  <div className="rounded-lg bg-violet-950/40 border border-violet-500/30 py-2 text-violet-200">Item 1</div>
                  <div className="rounded-lg bg-violet-950/40 border border-violet-500/30 py-2 text-violet-200">Item 2</div>
                  <div className="rounded-lg bg-violet-950/40 border border-violet-500/30 py-2 text-violet-200">Item 3</div>
                  <div />
                </div>
                <div className="grid grid-cols-6 gap-1.5">
                  <div className="rounded-lg bg-sky-950/60 border border-sky-500/40 py-2 text-sky-200">A-Deck</div>
                  <div className="rounded-lg bg-indigo-950/50 border border-indigo-500/40 py-2 text-indigo-200">Char 1</div>
                  <div className="rounded-lg bg-indigo-950/50 border border-indigo-500/40 py-2 text-indigo-200">Char 2</div>
                  <div className="rounded-lg bg-indigo-950/50 border border-indigo-500/40 py-2 text-indigo-200">Char 3</div>
                  <div className="rounded-lg bg-indigo-950/50 border border-indigo-500/40 py-2 text-indigo-200">Char 4</div>
                  <div />
                </div>
                <div className="border-t border-dashed border-slate-700 my-1" />
                <div className="grid grid-cols-6 gap-1.5">
                  <div />
                  <div className="rounded-lg bg-indigo-950/50 border border-indigo-500/40 py-2 text-indigo-200">Char 1</div>
                  <div className="rounded-lg bg-indigo-950/50 border border-indigo-500/40 py-2 text-indigo-200">Char 2</div>
                  <div className="rounded-lg bg-indigo-950/50 border border-indigo-500/40 py-2 text-indigo-200">Char 3</div>
                  <div className="rounded-lg bg-indigo-950/50 border border-indigo-500/40 py-2 text-indigo-200">Char 4</div>
                  <div className="rounded-lg bg-sky-950/60 border border-sky-500/40 py-2 text-sky-200">A-Deck</div>
                </div>
                <div className="grid grid-cols-6 gap-1.5">
                  <div />
                  <div className="rounded-lg bg-violet-950/40 border border-violet-500/30 py-2 text-violet-200">Item 1</div>
                  <div className="rounded-lg bg-violet-950/40 border border-violet-500/30 py-2 text-violet-200">Item 2</div>
                  <div className="rounded-lg bg-violet-950/40 border border-violet-500/30 py-2 text-violet-200">Item 3</div>
                  <div className="rounded-lg bg-slate-900 border border-slate-700 py-2 text-slate-300">Friedhof</div>
                  <div className="rounded-lg bg-amber-950/60 border border-amber-500/40 py-2 text-amber-200">M-Deck</div>
                </div>
                <div className="text-xs text-slate-400">Spieler 2</div>
              </div>
            </div>
          </section>
        </div>
      )}
    </div>
  );
}

export function RulesetModal({
  initialTab = "rules",
  onClose,
}: {
  initialTab?: "rules" | "glossary" | "banlist";
  onClose: () => void;
}) {
  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-3 sm:p-6 backdrop-blur-sm"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-4xl max-h-[90vh] flex flex-col rounded-2xl border border-slate-700 bg-slate-900 shadow-2xl overflow-hidden"
      >
        <div className="flex items-center justify-between border-b border-slate-800 bg-slate-950 px-5 py-3.5">
          <div className="flex items-center gap-2">
            <BookOpen className="h-5 w-5 text-indigo-400" />
            <h2 className="text-lg font-black text-white">Offizielles Regelwerk, Glossar &amp; Banlist</h2>
          </div>
          <button
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white cursor-pointer"
          >
            <X className="h-5 w-5" />
          </button>
        </div>
        <div className="flex-1 overflow-y-auto p-5">
          <RulesetContent initialTab={initialTab} />
        </div>
      </div>
    </div>
  );
}
