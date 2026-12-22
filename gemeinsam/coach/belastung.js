// Tagesentscheidung, Belastung und Erholung (Fachkonzept 1.8, Kapitel 01, 04, 05, 06; Regeln 05_Belastungsregeln.json 1.8).
// Reine Funktionen: gleiche Eingaben ergeben dieselbe Entscheidung. Jede Funktion entspricht einer Gruppe der Prüffälle
// in 08_Prueffaelle.json (tag, zeit, rueckmeldung, erholung, ereignis, termine, zwischen_terminen).
import R from './belastungsregeln.json' with { type: 'json' }
import { ms, STUNDE, tagesbeginn, datumPlus } from './zeit.js'

export const REGELN = R
export const STD = R.erholung.stunden_bis_pruefung
export const BOULDER_BEREICHE = R.bouldern.bereiche
const BO = R.bouldern
/** Stunden, um die eine Frist bei bekannter Uhrzeit kürzer sein darf: feste Wochentage zur gleichen Uhrzeit gehen (05 §4). */
export const TOLERANZ_H = R.erholung.toleranz_stunden
/** Anteil der Frist, wenn ein Bereich nur mitarbeitet (05 §4). Auch ein leichter Satz als Hauptarbeit wartet die ganze Frist. */
export const ANTEIL_MIT = R.erholung.anteil_mitarbeit

/** Klasse eines Boulderereignisses: ohne Angabe hoch, leicht zählt wie regulär (05 „bouldern“). */
export function boulderklasse(intensitaet) {
  if (intensitaet === 'leicht') return BO.bei_explizit_leichtem_bouldern
  if (intensitaet === 'regulaer') return BO.bei_explizit_regulaerem_bouldern
  if (intensitaet === 'sehr_fordernd') return BO.bei_explizit_sehr_forderndem_bouldern
  return BO.bei_fehlender_intensitaet
}

/**
 * Klasse einer anderen selbst gewählten Aktivität (05 §3 „Fremdeintrag“, 04): ausdrücklich leicht zählt nicht (kein Stundenwert),
 * regulär 48 h, sehr fordernd 72 h. Ohne Angabe gilt hoch: sind reguläre und hohe Arbeit beide plausibel, die höhere Klasse
 * (05 §4, „Unklarer Abschluss“). Ergebnis Klasse oder null (keine Belastung).
 */
export function aktivitaetsklasse(intensitaet) {
  if (intensitaet === 'leicht') return null
  if (intensitaet === 'regulaer') return 'regulaer'
  return 'hoch'
}

/**
 * Tagesentscheidung (01_Tagesentscheidung, Reihenfolge aus 01 „Reihenfolge der Entscheidung“ und 08 Abschnitt 2):
 * Stopp bei Beschwerden immer zuerst; „Heute frei“ (Zeile 2) vor jeder Zeitfrage, vor dem Profil ohne Bouldern und vor dem
 * Bouldertag, und eine Zusatzanfrage hebt es nicht auf (sie hebt nur die Bouldertagsregel auf).
 * a = {aktion: 'vorschlag'|'test'|'verlauf', zeit: Minuten|null, akute_beschwerden, profil: 'ohne_bouldern'?,
 *      bouldern: 'heute'|'morgen'|'ausgefallen'|undefined, ausnahme: 'training_heute'|'test_heute'|…, heute_frei}
 * Ergebnis: NUR_ANSICHT, STOPP, ZEIT_ERFRAGEN, KEINE_ZEIT, BOULDERFREIHALTEN, NUR_LEICHT_UNABHAENGIG_PRUEFEN,
 *           GRIFF_ZUG_SCHULTER_SCHONEN, FREI, AUSWAHL_PRUEFEN
 */
export function tagesentscheidung(a) {
  if (a.aktion === 'verlauf') return 'NUR_ANSICHT'
  if (a.akute_beschwerden) return 'STOPP'
  if (a.heute_frei) return 'FREI'
  if (a.zeit === 0) return 'KEINE_ZEIT'
  const ohne = a.profil === 'ohne_bouldern'
  const ausnahmeGilt = (a.ausnahme === 'training_heute' && a.aktion === 'vorschlag') || (a.ausnahme === 'test_heute' && a.aktion === 'test')
  // Zeile 3 vor Zeile 5: am Bouldertag ohne Anfrage für heute keine Frage nach der Zeit (01 Fall 03).
  if (!ohne && a.bouldern === 'heute' && !ausnahmeGilt) return 'BOULDERFREIHALTEN'
  if (a.zeit === null || a.zeit === undefined) return 'ZEIT_ERFRAGEN'
  if (ohne) return 'AUSWAHL_PRUEFEN'
  if (a.bouldern === 'heute') return 'NUR_LEICHT_UNABHAENGIG_PRUEFEN'
  if (a.bouldern === 'morgen') return 'GRIFF_ZUG_SCHULTER_SCHONEN'
  return 'AUSWAHL_PRUEFEN'
}

/** Zeitbedarf einer Einheit in Minuten: Blöcke, Wechsel, fester Teil (Aufwärmen, Ausklang). Ergebnis [minuten, passt]. */
export function zeitbedarf({ bloecke, wechsel = [], fix, verfuegbar }) {
  const minuten = bloecke.reduce((a, b) => a + b, 0) + wechsel.reduce((a, b) => a + b, 0) + fix
  return [minuten, minuten <= verfuegbar]
}

/**
 * Bestätigte Menge einer Rückmeldung: „Erledigt“ und „Zu einfach“ bestätigen den angezeigten (vorher änderbaren) Umfang,
 * „Zu schwer“, Timer ohne Antwort und Auslassen lassen ihn offen. Eine Rückmeldung erzeugt nie eine neue Last.
 * Ergebnis [Summe|null, neue_last].
 */
export function bestaetigteMenge(antwort, anzeige) {
  if (antwort === 'erledigt' || antwort === 'zu_einfach') return [anzeige.reduce((a, b) => a + b, 0), false]
  return [null, false]
}

/**
 * Obere Grenze des Endes eines Ereignisses: tatsächliches Ende vor erstem Abschlusstipp vor Beginn des Folgetags
 * am Ereignisort (Datum ohne Uhrzeit). Ergebnis ms.
 */
export function endgrenze({ ende, abschlusstipp, tag, zone }) {
  if (ende) return ms(ende)
  if (abschlusstipp) return ms(abschlusstipp)
  return tagesbeginn(datumPlus(tag, 1), zone)
}

/** Ist neue Arbeit desselben Bereichs zum Zeitpunkt `wann` zeitlich prüfbar? Grenze inklusive (05 erholung). */
export function erholungPruefbar(ereignis, wann, klasse) {
  return ms(wann) - endgrenze(ereignis) >= STD[klasse] * STUNDE
}

/**
 * Zeitansatz eines früheren Ereignisses in Stunden (Gruppe „ereignis“): Ausgefallen, vor Beginn ausgelassen und
 * Kennenlernen ohne Anstrengung zählen nicht; Bouldern nach Intensität; „Zu schwer“ ändert die Klasse allein nicht,
 * ausdrücklich sehr fordernd hebt auf hoch; nach Beginn ohne Abschluss gilt die plausible Klasse der Aufgabe.
 */
export function ereignisStunden(e) {
  if (['vor_beginn_ausgelassen', 'ausgefallen', 'kennenlernen_ohne_anstrengung'].includes(e.status)) return 0
  if (e.aktivitaet === 'bouldern') return STD[boulderklasse(e.intensitaet ?? null)]
  return STD[e.sehr_fordernd ? 'hoch' : e.klasse]
}

/**
 * Passt ein geplanter, erheblich überlappender Block vor einem späteren Termin? (Gruppe „termine“) anteil: ANTEIL_MIT, wenn der
 * Bereich nur mitarbeitet; toleranz: TOLERANZ_H nur bei bekanntem Beginn des Termins (ohne Angabe gilt die strenge Frist).
 */
export function terminPasst({ ende, klasse, termin, termin_tag, zone, anteil = 1, toleranz = 0 }) {
  const beginn = termin ? ms(termin) : tagesbeginn(termin_tag, zone)
  return beginn - ms(ende) >= Math.max(0, STD[klasse] * anteil - toleranz) * STUNDE
}

/** Anfrage zwischen zwei Bouldertagen (04_Naechste_Einheit): beide Abstände prüfen. Ergebnis [vorher, nachher, passt]. */
export function zwischenTerminen({ boulder_endgrenze, intensitaet, beginn, dauer_min, stufe, naechster_termin }) {
  const vorher = ms(beginn) - ms(boulder_endgrenze) >= STD[boulderklasse(intensitaet ?? null)] * STUNDE
  const ende = ms(beginn) + dauer_min * 60000
  const nachher = ms(naechster_termin) - ende >= STD[stufe] * STUNDE
  return [vorher, nachher, vorher && nachher]
}

/**
 * Prüfzeit je Bereich aus allen früheren Ereignissen (08 „Entscheidungslogik für eine neue Belastung“): je Bereich das
 * späteste Prüfdatum; eine spätere leichtere Arbeit ersetzt einen älteren höheren Wert nicht (V17).
 * ereignisse: [{bereiche: [..], haupt?: [..], ende|abschlusstipp|tag+zone, stunden}] → Map Bereich → {ab: ms, ereignis}
 * rolle 'haupt': die neue Arbeit fordert den Bereich selbst; war er auch damals Hauptbereich (ohne Angabe: ja), gilt die ganze
 * Frist, sonst ihr Anteil (ANTEIL_MIT). rolle 'mit': der Bereich arbeitet nur mit (oder es ist ruhige Ausdauer): immer der Anteil.
 * toleranz in Stunden gilt nur bei bekanntem Ende oder Abschlusstipp, nie bei einem Datum ohne Uhrzeit.
 */
export function pruefzeiten(ereignisse, { rolle = 'haupt', toleranz = 0 } = {}) {
  const je = new Map()
  for (const e of ereignisse) {
    if (!e.stunden) continue
    const grenze = endgrenze(e), frei = e.ende || e.abschlusstipp ? toleranz : 0
    for (const b of e.bereiche) {
      const anteil = rolle === 'haupt' && (!e.haupt || e.haupt.includes(b)) ? 1 : ANTEIL_MIT
      const ab = grenze + Math.max(0, e.stunden * anteil - frei) * STUNDE
      const alt = je.get(b)
      if (!alt || ab > alt.ab) je.set(b, { ab, ereignis: e })
    }
  }
  return je
}
