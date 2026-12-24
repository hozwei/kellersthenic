// Handlungen rund um den Vorschlag (08_Entscheidungsablauf, Abschnitte 2 und 4; 06_Eigene_Einheiten): „Heute gebouldert“,
// was eine Bouldermeldung an offenen Vorschlägen und laufenden Einheiten ändert, und die Prüfung einer eigenen Vorlage.
import { datumPlus, lokal, ms, STUNDE } from './zeit.js'

/** Bis zu dieser Stunde meint „Heute gebouldert“ den Abend davor. */
export const NACHT_BIS = 4
const inDerNacht = (jetzt, zone) => lokal(jetzt, zone).stunde < NACHT_BIS
/** Der Tag, den „Heute gebouldert“ meint: in der Nacht der Abend davor. */
export const boulderTag = ({ jetzt, zone }) => datumPlus(lokal(jetzt, zone).datum, inDerNacht(jetzt, zone) ? -1 : 0)

/**
 * „Heute gebouldert“: ein geplanter Bouldertermin und seine Bestätigung sind dasselbe Ereignis (V01). Ein zweiter Tipp
 * ändert nichts; keine erfundene Dauer und keine Intensität. In der Nacht (vor 4 Uhr) gilt die Meldung dem Abend davor (`gestern`).
 * Ergebnis {aktion: 'neu'|'bestaetigen'|'unveraendert', id?, daten, gestern?}.
 */
export function heuteGebouldert(sporttage, { jetzt, zone }) {
  const tag = boulderTag({ jetzt, zone }), gestern = inDerNacht(jetzt, zone) ? { gestern: true } : {}
  const z = sporttage.filter(s => s.art === 'bouldern' && s.datum === tag && s.status !== 'ausgefallen')
  const gemeldet = z.find(s => s.status === 'stattgefunden')
  if (gemeldet) return { aktion: 'unveraendert', id: gemeldet.id, daten: gemeldet, ...gestern }
  const geplant = z[0]
  const zeit = new Date(jetzt).toISOString()
  if (geplant) return { aktion: 'bestaetigen', id: geplant.id, daten: { ...geplant, status: 'stattgefunden', gemeldet_am: geplant.gemeldet_am || zeit }, ...gestern }
  return { aktion: 'neu', daten: { art: 'bouldern', name: null, datum: tag, beginn: null, ende: null, status: 'stattgefunden', intensitaet: null, gemeldet_am: zeit, notiz: null }, ...gestern }
}

/** So lange nach dem Beginn läuft eine offene Einheit noch, auch über Mitternacht. */
const LAEUFT_HOECHSTENS_H = 6
/** Eine offene Einheit läuft, wenn sie heute oder vor höchstens sechs Stunden begonnen hat; eine ältere ist vergessen worden. */
export const laeuft = (einheit, { jetzt, zone }) => !einheit.beendet_am && (lokal(einheit.begonnen_am, zone).datum === lokal(jetzt, zone).datum || ms(jetzt) - ms(einheit.begonnen_am) < LAEUFT_HOECHSTENS_H * STUNDE)

/**
 * Folgen einer Bouldermeldung für heute (V02): offene Vorschläge von heute ziehen sich zurück; eine laufende Einheit
 * pausiert an der nächsten sicheren Stelle, bestätigte Übungen bleiben; weiteres Training nur auf ausdrückliche Anfrage.
 * entscheidungen: [{id, art, zeit, einheit_id, zurueckgezogen_am}], einheiten: verlaufAusZeilen
 */
export function boulderMeldungFolgen({ entscheidungen = [], einheiten = [], jetzt, zone }) {
  const heute = lokal(jetzt, zone).datum
  const zurueckziehen = entscheidungen.filter(d => d.art === 'VORSCHLAG' && !d.einheit_id && !d.zurueckgezogen_am && lokal(d.zeit, zone).datum === heute).map(d => d.id)
  const laufend = einheiten.filter(x => laeuft(x, { jetzt, zone }))
  return {
    zurueckziehen,
    pausieren: laufend.map(x => x.id),
    erhalten: laufend.reduce((n, x) => n + x.uebungen.filter(u => u.antwort || u.saetze > 0).length, 0)
  }
}

/**
 * Eigene Vorlage prüfen (V03, V20): Blöcke mit inzwischen abgewähltem oder fehlendem Gerät markieren und gleichwertige
 * Ausführungen derselben Familie zum Tausch anbieten (keine automatische Wiederwahl). Griffarbeit mit Hauptlast zusammen mit einem
 * weiteren fordernden Block, der den Griff mitbelastet: Überschneidung markieren, in dieser Kombination kein Start. Andere gemeinsame
 * Bereiche (zweimal Zug, zweimal Beine) sind in einer eigenen Vorlage eine bewusste Wahl und bleiben ohne Sperre.
 * Eine Katalogübung, die es nicht mehr gibt, heißt „entfallen“; eine eigene ohne Eintrag ist nur noch nicht bewertet („unbekannt“).
 * vorlage: {bloecke: [{art, uebung_quelle, uebung_id}]}, katalog: Map id → Zeile der Übersicht, verfuegbar: Set, nichtGewaehlt: Set
 */
export function vorlagePruefen(vorlage, { katalog, verfuegbar, nichtGewaehlt = new Set() }) {
  const bloecke = []
  vorlage.bloecke.forEach((b, i) => {
    if (b.art !== 'uebung' || (b.uebung_quelle !== 'katalog' && b.uebung_quelle !== 'eigene')) return
    const u = katalog.get(b.uebung_id)
    const status = !u ? (b.uebung_quelle === 'katalog' ? 'entfallen' : 'unbekannt') : verfuegbar.has(b.uebung_id) ? 'ok' : nichtGewaehlt.has(b.uebung_id) ? 'nicht_gewaehlt' : 'nicht_verfuegbar'
    const tausch = status === 'ok' || !u || !u.grund_id ? [] : [...katalog.values()].filter(x => x.grund_id && x.grund_id === u.grund_id && x.id !== u.id && verfuegbar.has(x.id)).slice(0, 5).map(x => x.id)
    bloecke.push({ index: i, uebung_id: b.uebung_id, status, tausch })
  })
  /** @type {{b: any, c: any, frei?: boolean}[]} */
  // Merkmale heißen in der Übersicht der App „merkmale“, im Coach und im Server „coach“ (bis Paket A las die App sie nie).
  const fordernd = bloecke.filter(b => b.status === 'ok').map(b => ({ b, c: katalog.get(b.uebung_id)?.coach ?? katalog.get(b.uebung_id)?.merkmale })).filter(x => x.c && x.c.klasse !== 'leicht')
  // Grifftraining-Vorlage (06_Grifftraining): jeder freie Übungsblock gilt als Griffarbeit mit Hauptlast, damit z. B. Latzug und
  // anschließendes Hängen auch ohne Katalog-ID als Überschneidung markiert werden (06_Eigene_Einheiten, Schritt 3). Mehrere
  // freie Griffblöcke untereinander sind eine bewusst gewählte eigene Kombination (06_Grifftraining) und bleiben unmarkiert.
  if (vorlage.art === 'grifftraining') vorlage.bloecke.forEach((b, i) => {
    if (b.art === 'uebung' && (b.uebung_quelle || 'frei') === 'frei') fordernd.push({ b: { index: i }, frei: true, c: { bereiche: ['finger_griff'], griff_haupt: true, klasse: 'regulaer' } })
  })
  const ueberschneidung = []
  for (let i = 0; i < fordernd.length; i++) for (let j = i + 1; j < fordernd.length; j++) {
    // Griffintensive Arbeit (Hängen, Fingerbeuger) zusammen mit einem weiteren fordernden Block, der den Griff mitbelastet.
    if (fordernd[i].frei && fordernd[j].frei) continue
    const a = fordernd[i].c, b = fordernd[j].c
    const gemeinsam = a.bereiche.includes('finger_griff') && b.bereiche.includes('finger_griff') && (a.griff_haupt || b.griff_haupt) ? ['finger_griff'] : []
    if (gemeinsam.length) ueberschneidung.push({ a: fordernd[i].b.index, b: fordernd[j].b.index, bereiche: gemeinsam })
  }
  return { bloecke, ueberschneidung, start_moeglich: !ueberschneidung.length && bloecke.every(b => b.status === 'ok' || b.status === 'unbekannt') }
}
