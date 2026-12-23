// „Heute verwenden“ (06_Eigene_Einheiten Schritt 5) und Prüfung in der laufenden Einheit: dieselbe Tagesprüfung, Erholung,
// Gerätewahl und Eignung wie beim Vorschlag, mit demselben Coach auf dem Gerät (auch ohne Netz). Paket A der Fertigstellung.
import { alle, metaLesen, metaSchreiben, tabellenLesen } from './speicher.js'
import { begriffeLesen, indexLesen, uebersichtLesen } from './offline.js'
import { alleEigenen } from './eigene-daten.js'
import { eingabeAusZeilen, entscheide } from '../../gemeinsam/coach/planung.js'
import { verfuegbarAmTag, eigeneAmTag } from '../../gemeinsam/coach/alltag.js'
import { eignungText, grundText, zone } from './worte.js'
import { t } from './sprache.js'
import { vorlagePruefen } from '../../gemeinsam/coach/aktionen.js'
import { TAUSCH_STUFEN, tauschKandidaten, tauschSoll, tauschStufe } from '../../gemeinsam/einheiten.js'

/** Verfügbar heute (ohne heute nicht verfügbare Geräte): eine Quelle für Vorschlag, „Heute verwenden“, Tausch und Testkarten (Review M1). */
export const verfuegbarHeute = (ix, zustand, ort_id = null) => verfuegbarAmTag(ix, zustand, ort_id, { jetzt: new Date().toISOString(), zone: zone() })
/** Wie verfuegbarHeute, liest den Zustand selbst aus dem Speicher. */
async function verfuegbarHeuteLesen(ix, ort_id = null) { return verfuegbarHeute(ix, await alle('coach_zustand'), ort_id) }

const TABELLEN = ['profil', 'ziel', 'unterziel', 'sporttag', 'einheit', 'einheit_uebung', 'satz', 'rueckmeldung', 'test_ergebnis', 'coach_zustand', 'entscheidung']
/** Gemerkte Minuten, dieselben für „Training vorschlagen“ und „Heute verwenden“. */
const MINUTEN = 'ks.coach.minuten', MINUTEN_VORGABE = 30

export function minutenLesen() { try { return Number(localStorage.getItem(MINUTEN)) || MINUTEN_VORGABE } catch { return MINUTEN_VORGABE } }
export function minutenMerken(m) { try { localStorage.setItem(MINUTEN, String(m)) } catch {} }

/** Zeilen der App wie im Server ({id, geaendert_geraet, daten}). */
export async function zeilenLesen() {
  const z = {}
  for (const [tab, zeilen] of Object.entries(await tabellenLesen(TABELLEN))) z[tab] = zeilen.map(r => ({ id: r.id, geaendert_geraet: r.geaendert_geraet ?? null, daten: r.daten }))
  return z
}

/**
 * Übersicht für den Coach auf dem Gerät wie im Server (coachUebersicht). Merkmale stehen unter „merkmale“ (ältere App-Stände kennen
 * das Feld nicht und planen dann nicht auf dem Gerät). Ausgeblendete, nicht mehr mitgelieferte und eigene Übungen nur als frühere
 * Belastung, nie wählbar.
 */
export async function coachUebungen(u, ix) {
  return [...u.uebungen.filter(x => x.merkmale).map(({ merkmale, ...x }) => ({ ...x, coach: merkmale, waehlbar: (x.liste ?? 'Auswahl') === 'Auswahl' })),
    ...(u.weitere || []).filter(x => x.merkmale).map(({ merkmale, ...x }) => ({ ...x, coach: merkmale, waehlbar: false })), ...(await alleEigenen(ix))]
}

/**
 * Prüfung für heute: ids (Katalog oder eigene) mit Minuten, Ort und Angaben für heute ({muede, akute_beschwerden, ausnahme});
 * ohneEinheit: laufende Einheit, die nicht als frühere Belastung zählt.
 * griffFrei: freie Blöcke einer Grifftraining-Vorlage als Griffarbeit prüfen (Ergebnis unter eignung['frei:griff']).
 * Ergebnis: Entscheidung des Coachs (art PRUEFUNG mit eignung je ID, sonst der Tagesentscheid wie STOPP oder BOULDERFREIHALTEN).
 * Ohne Katalog auf dem Gerät gilt der Tagesentscheid trotzdem (er braucht keinen Katalog); dann ist ohneKatalog gesetzt, und
 * die Oberfläche sperrt Blöcke aus Katalog und eigenen Übungen, weil ihre Eignung nicht prüfbar ist.
 */
export async function heutePruefen({ ids, stufen = null, minuten, ort_id = null, heute = {}, ohneEinheit = null, griffFrei = false }) {
  const [z, u, ix, halb] = await Promise.all([zeilenLesen(), uebersichtLesen(), indexLesen(), metaLesen('unvollstaendig')])
  // Neues Gerät, der Verlauf kommt noch: Ohne ihn wären Erholung und Tagesregel geraten.
  if (halb) return { art: 'UNVOLLSTAENDIG', grund: { schluessel: 'einheiten.start.unvollstaendig', werte: {} } }
  if (!u || !ix) {
    return { ...entscheide(eingabeAusZeilen(z, { uebungen: [], verfuegbar: [], version: null, jetzt: new Date().toISOString(), zone: zone(),
      anfrage: { aktion: 'vorschlag', minuten, ort_fehlt: false, heute, pruefen: [...new Set(ids)], pruefen_stufen: stufen, pruefen_griff_frei: griffFrei } })), ohneKatalog: true }
  }
  // In der laufenden Einheit (Tausch) zählt sie selbst nicht als frühere Belastung: ihr Plan war schon geprüft, und eine eben
  // bestätigte Übung sperrte sonst jede Alternative im selben Bereich.
  if (ohneEinheit) {
    const eus = new Set(z.einheit_uebung.filter(r => r.daten.einheit_id === ohneEinheit).map(r => r.id))
    z.einheit = z.einheit.filter(r => r.id !== ohneEinheit)
    z.einheit_uebung = z.einheit_uebung.filter(r => !eus.has(r.id))
    z.satz = z.satz.filter(r => !eus.has(r.daten.einheit_uebung_id))
    z.rueckmeldung = z.rueckmeldung.filter(r => !eus.has(r.id))
  }
  const verfuegbar = verfuegbarHeute(ix, z.coach_zustand, ort_id)
  const uebungen = await coachUebungen(u, ix)
  // Eine eben angelegte eigene Übung kennt der Server noch nicht (keine Bewertung der Geräte): sie sperrt nichts (wie die
  // Vorlagenprüfung in vorlage.jsx); bekannte nur mit der Bewertung des Servers.
  const bekannt = new Set((ix.eigene?.uebungen || []).map(x => x.id))
  const eigeneOrt = ort_id && ix.eigene?.verfuegbar_je_ort?.[ort_id] ? ix.eigene.verfuegbar_je_ort[ort_id] : ix.eigene?.verfuegbar || []
  const eigeneVerfuegbar = [...eigeneAmTag(ix, z.coach_zustand, ort_id, eigeneOrt, { jetzt: new Date().toISOString(), zone: zone() }), ...uebungen.filter(x => x.eigene && !bekannt.has(x.id)).map(x => x.id)]
  // Eigene Übungen sind nie automatisch wählbar; ihre Geräte prüft der Index (verfügbar je Ort, wenn die Einheit einen hat).
  return entscheide(eingabeAusZeilen(z, {
    uebungen, verfuegbar: [...verfuegbar, ...eigeneVerfuegbar], version: ix.katalog?.version ?? null, jetzt: new Date().toISOString(), zone: zone(),
    anfrage: { aktion: 'vorschlag', minuten, ort_fehlt: false, heute, pruefen: [...new Set(ids)], pruefen_stufen: stufen, pruefen_griff_frei: griffFrei }
  }))
}

/** Einheiten, die seit dem Öffnen der App hier begonnen wurden: Ihr Stand ist vollständig, ohne erst abzugleichen. */
export const hierBegonnen = new Set()
/**
 * Angaben für heute beim Start einer Einheit (müde, Beschwerden, Ausnahme am Bouldertag) für spätere Prüfungen derselben Einheit. Sie
 * liegen in der Datenbank des Kontos, die beim Abmelden verschwindet; es gibt nur eine laufende Einheit, also auch nur einen Eintrag.
 */
export async function heuteMerken(einheitId, heute) { hierBegonnen.add(einheitId); await metaSchreiben('heute', { einheit: einheitId, angaben: heute || {} }).catch(() => {}) }
/** Vom Start auf diesem Gerät, sonst aus der Entscheidung, aus der die Einheit entstand (nur am selben Tag). */
async function heuteLesen(einheitId) {
  const m = await metaLesen('heute').catch(() => null)
  if (m?.einheit === einheitId) return m.angaben
  const e = (await alle('entscheidung')).find(x => x.daten.einheit_id === einheitId)?.daten
  const tag = (z) => new Date(z).toDateString()
  return e && tag(e.zeit) === tag(Date.now()) ? e.daten?.anfrage?.heute || {} : {}
}

/**
 * Eine ausdrücklich gewählte Übung für eine Einheit prüfen (tauschen, hinzufügen, direkt starten): dieselbe Tagesprüfung wie beim
 * Vorschlag. einheit: Zeile der laufenden Einheit oder null; andere: Katalogübungen der Einheit, mit denen sie zusammenpassen muss.
 * Ergebnis {ok, text (warum nicht), hinweise: [{schluessel, werte}], soll}. Freie Übungen kennt niemand, sie sind immer erlaubt.
 */
export async function wahlPruefen(x, { einheit = null, andere = [], ort_id = einheit?.daten.ort_id ?? null } = {}) {
  if (!x.uebung_id) return { ok: true, hinweise: [], soll: {} }
  const d = await heutePruefen({ ids: [x.uebung_id], minuten: minutenLesen(), ort_id, heute: einheit ? await heuteLesen(einheit.id) : {}, ohneEinheit: einheit?.id ?? null }).catch(() => null)
  // Ohne Prüfung keine ausdrückliche Wahl aus Katalog oder eigenen Übungen (Sicherheitsgründe wären nicht bekannt).
  if (!d || d.ohneKatalog) return { ok: false, text: t('einheiten.start.ohne_katalog') }
  if (d.art !== 'PRUEFUNG') return { ok: false, text: grundText(d.grund) }
  const e = d.eignung?.[x.uebung_id]
  if (e?.sperrt) return { ok: false, text: eignungText(e.grund, (await begriffeLesen())?.auflagen) }
  const zeile = (x.uebung_quelle === 'katalog' ? (await uebersichtLesen())?.uebungen : await alleEigenen(await indexLesen()))?.find(u => u.id === x.uebung_id)
  if (x.uebung_quelle === 'katalog' && await ueberschneidet(x.uebung_id, andere)) return { ok: false, text: t('vorlage.pruefung.ueberschneidung') }
  return { ok: true, hinweise: e?.hinweise || [], soll: d.vorgaben?.[x.uebung_id]?.soll || tauschSoll(zeile) }
}
/** Griffarbeit mit einer weiteren Übung, die den Griff fordert, in derselben Einheit (wie beim Start einer eigenen Einheit). */
async function ueberschneidet(id, andere) {
  const u = await uebersichtLesen()
  if (!u || !andere.length) return false
  const bloecke = [...andere, id].map(uebung_id => ({ art: 'uebung', uebung_quelle: 'katalog', uebung_id }))
  return vorlagePruefen({ bloecke }, { katalog: new Map(u.uebungen.map(x => [x.id, x])), verfuegbar: new Set(bloecke.map(b => b.uebung_id)) }).ueberschneidung.some(x => x.b === andere.length)
}
/**
 * Übungen zum Tauschen, die heute ohne Weiteres passen: dieselbe Grundübung zuerst, dann gleiche Bereiche. Ergebnis
 * {liste: [{zeile, soll, hinweise, gleiche}], text}; text sagt, warum heute gar nichts geht.
 */
export async function tauschListe(eu, einheit, andere) {
  const [u, ix] = await Promise.all([uebersichtLesen(), indexLesen()])
  if (!u || !ix) return { liste: [], text: t('einheiten.start.ohne_katalog') }
  const aktuell = eu.daten.uebung_id ? u.uebungen.find(x => x.id === eu.daten.uebung_id) : null
  if (!aktuell) return { liste: [] }
  const verfuegbar = new Set(await verfuegbarHeuteLesen(ix, einheit.daten.ort_id))
  const waehlbar = u.uebungen.filter(x => x.merkmale && (x.liste ?? 'Auswahl') === 'Auswahl' && verfuegbar.has(x.id)), liste = []
  // Erst Verwandtes; nur wenn davon heute nichts geht, eine andere Übung für dasselbe Ziel.
  for (const stufen of [TAUSCH_STUFEN, ['ziel']]) {
    const kandidaten = tauschKandidaten(aktuell, waehlbar, { verworfen: [...(eu.daten.heute?.verworfen || []), ...andere], hoechstens: 80, stufen })
    if (!kandidaten.length) continue
    const d = await heutePruefen({ ids: kandidaten, minuten: minutenLesen(), ort_id: einheit.daten.ort_id, heute: await heuteLesen(einheit.id), ohneEinheit: einheit.id })
    if (d.art !== 'PRUEFUNG') return { liste: [], text: grundText(d.grund) }
    for (const id of kandidaten) {
      if (liste.length >= (stufen === TAUSCH_STUFEN ? 12 : 5)) break
      if (!d.pruefung[id] || await ueberschneidet(id, andere)) continue
      const zeile = u.uebungen.find(x => x.id === id), v = d.vorgaben?.[id]
      liste.push({ zeile, soll: v?.soll || tauschSoll(zeile), hinweise: d.eignung?.[id]?.hinweise || [], stufe: tauschStufe(aktuell, zeile), bekannt: !!v && v.art !== 'kennenlernen' })
    }
    if (liste.length) break
  }
  // Bekanntes steht in jeder Stufe vorn.
  liste.sort((a, b) => b.bekannt - a.bekannt)
  return { liste }
}
