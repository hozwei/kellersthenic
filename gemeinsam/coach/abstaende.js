// Persönliche Abstände (Fachkonzept 05_Persoenliche_Erholung, 05_Uebungswechsel, 12_Persoenliche_Abstaende).
// Zwei Teile: (1) die lesende Verlaufsanzeige „Wie ist mir das bei ähnlichem Abstand gelungen?“ (Fassung 1.6, ändert die
// Auswahl nie), (2) die einmalige Pausenfrage, die nur bei gesonderter Erprobung eingeblendet wird (Standard aus). Eine
// ausdrücklich angenommene längere Grenze gilt in beiden Betriebsarten.
import { REGELN, STD, TOLERANZ_H } from './belastung.js'
import { ms, STUNDE } from './zeit.js'

const P = REGELN.persoenlicher_abstand
const V = REGELN.erholungsverlauf
const BESTAETIGT = P.vorgabe_bestaetigt_durch

/**
 * Zeitliche Zuordnung einer Beobachtung (Gruppe „zeitzuordnung“): KURZ = [Grundabstand, +24 h), LANG = [+24 h, +48 h);
 * die ganze plausible Spanne muss in einem Fenster liegen. Ein Stopp geht vor, jede Besonderheit trennt die Beobachtung
 * von der Reihe, leichte oder unbekannte Vorbelastung zählt nicht. Ergebnis KURZ, LANG, UNEINDEUTIG, AUSSERHALB, TRENNEN, STOPP.
 */
export function zeitzuordnung({ min_h, max_h, stufe, besonderheit }) {
  if (besonderheit === 'beschwerden') return 'STOPP'
  if (besonderheit) return 'TRENNEN'
  if (!P.zulaessige_vorbelastung.includes(stufe) || min_h == null || max_h == null) return 'TRENNEN'
  const basis = STD[stufe]
  const breite = P.breite_je_zeitfenster_stunden
  const fenster = (h) => (h < basis ? 'AUSSERHALB' : h < basis + breite ? 'KURZ' : h < basis + 2 * breite ? 'LANG' : 'AUSSERHALB')
  const a = fenster(min_h), b = fenster(max_h)
  return a === b ? a : 'UNEINDEUTIG'
}

const kalenderGleich = (a, b) => a.lokal && b.lokal && a.lokal.wochentag === b.lokal.wochentag &&
  Math.abs(a.lokal.minuten - b.lokal.minuten) <= P.kalendervergleich.uhrzeitdifferenz_max_minuten

/**
 * Muster für einen längeren Abstand (Gruppen „muster“ und „musterfaelle“), für eine Kombination oder eine fachlich
 * zugeordnete Gruppe mehrerer Kombinationen. beobachtungen: [{id, kombination, rang (zeitliche Reihenfolge), folgestart,
 * lokal: {wochentag, minuten}, min_h, max_h, stufe, besonderheit?, antwort}]. Ergebnis {kombinationen, angebot_h} oder null.
 */
export function muster(beobachtungen, { auswertung }) {
  const gesehen = new Set()
  const liste = []
  for (const b of beobachtungen) {
    if (gesehen.has(b.id)) continue // ein wiederholter Termin zählt einmal
    gesehen.add(b.id)
    const fenster = zeitzuordnung(b)
    if (fenster !== 'KURZ' && fenster !== 'LANG') continue
    const alter = ms(auswertung) - ms(b.folgestart)
    if (alter < 0 || alter > P.rueckblick_tage * 24 * STUNDE) continue
    liste.push({ ...b, fenster })
  }
  if (!liste.length) return null
  const stufe = liste[0].stufe
  // Je exakter Reihe neuestes Kurz mit neuestem Lang, dann die nächstälteren.
  const paare = []
  for (const k of new Set(liste.map(b => b.kombination))) {
    const neu = (f) => liste.filter(b => b.kombination === k && b.fenster === f).sort((a, b) => b.rang - a.rang)
    const kurz = neu('KURZ'), lang = neu('LANG')
    for (let i = 0; i < Math.min(kurz.length, lang.length); i++) paare.push({ kurz: kurz[i], lang: lang[i], kombination: k })
  }
  paare.sort((a, b) => Math.max(b.kurz.rang, b.lang.rang) - Math.max(a.kurz.rang, a.lang.rang) || (a.kurz.id < b.kurz.id ? -1 : 1))
  const wahl = paare.slice(0, P.uebungswechsel.paare_max)
  const kombis = new Set(wahl.map(p => p.kombination))
  const mehrere = kombis.size > 1
  if (wahl.length < (mehrere ? P.uebungswechsel.frueher_hinweis_nur_bei_genau_so_vielen_gemischten_paaren : P.letzte_beobachtungen_je_fenster)) return null
  const kurze = wahl.map(p => p.kurz), lange = wahl.map(p => p.lang)
  if (Math.min(...lange.map(b => b.min_h)) - Math.max(...kurze.map(b => b.max_h)) < P.mindestabstand_zwischen_beobachtungsgruppen_stunden) return null
  if (lange.some(b => !BESTAETIGT.includes(b.antwort))) return null
  const juengsterKurz = kurze.reduce((a, b) => (b.rang > a.rang ? b : a))
  if (juengsterKurz.antwort !== 'zu_schwer') return null
  const stuetzend = wahl.filter(p => p.kurz.antwort === 'zu_schwer' && BESTAETIGT.includes(p.lang.antwort))
  if (mehrere && wahl.length === P.uebungswechsel.frueher_hinweis_nur_bei_genau_so_vielen_gemischten_paaren && stuetzend.length !== wahl.length) return null
  if (stuetzend.length < P.kurz_mindestens_zu_schwer) return null
  // Ein kurzes „Zu schwer“ zwischen zwei langen Bestätigungen.
  const folge = [...kurze, ...lange].sort((a, b) => a.rang - b.rang)
  const dazwischen = folge.some((b, i) => b.fenster === 'KURZ' && b.antwort === 'zu_schwer' &&
    folge.slice(0, i).some(x => x.fenster === 'LANG') && folge.slice(i + 1).some(x => x.fenster === 'LANG'))
  if (!dazwischen) return null
  if (mehrere) {
    if (new Set(stuetzend.map(p => p.kombination)).size < P.uebungswechsel.verschiedene_gestuetzte_kombinationen_min) return null
    if (!stuetzend.some(p => p.kurz.rang < p.lang.rang) || !stuetzend.some(p => p.lang.rang < p.kurz.rang)) return null
    if (!stuetzend.some(p => kalenderGleich(p.kurz, p.lang))) return null
  } else {
    const ks = kurze.filter(b => b.antwort === 'zu_schwer'), ls = lange.filter(b => BESTAETIGT.includes(b.antwort))
    if (!ks.some(k => ls.some(l => kalenderGleich(k, l)))) return null
  }
  return { kombinationen: [...new Set(stuetzend.map(p => p.kombination))].sort(), angebot_h: STD[stufe] + P.breite_je_zeitfenster_stunden }
}

/**
 * Einmalige Wahl und wirksame Grenze (Gruppen „entscheidung“ und „wahlfaelle“). Die Anzeige erscheint nur bei aktivierter
 * Erprobung, neuer normaler Anfrage, gültigem aktuellem Muster für die heutige Kombination, eindeutiger Zeit und Art der
 * Vorbelastung, ohne Bouldertag, ohne offene Erleichterung, ohne frühere Anzeige für Gruppe oder Kombination und nur, wenn
 * der längere Abstand die heutige Auswahl ändern würde. Eine angenommene Grenze gilt auch nach Korrektur oder Dosisänderung.
 * f = {erprobung, basis_h, angebot_h, heute_h, angenommen (heutige Kombination ist ausdrücklich angenommen), andere_grenze_h,
 *      neu (noch nie gezeigt), normal, muster_gueltig, heute_im_muster, gleiche_vorgabe, sonst_passend, zeit_und_art_klar,
 *      erleichterung_offen, bouldertag}
 * Ergebnis {anzeige, grenze_h, zeit_ok}
 */
export function wahl(f) {
  const basis = f.basis_h ?? 48
  const angebot = f.angebot_h ?? basis + P.breite_je_zeitfenster_stunden
  const ohneAngebot = Math.max(basis, f.andere_grenze_h || 0)
  const grenze = f.angenommen ? Math.max(ohneAngebot, angebot) : ohneAngebot
  const anzeige = !!f.erprobung && !f.angenommen && f.neu !== false && f.normal !== false && f.muster_gueltig !== false &&
    f.heute_im_muster !== false && f.gleiche_vorgabe !== false && f.sonst_passend !== false && f.zeit_und_art_klar !== false &&
    !f.erleichterung_offen && !f.bouldertag && f.heute_h >= ohneAngebot && f.heute_h < angebot
  return { anzeige, grenze_h: grenze, zeit_ok: f.heute_h >= grenze }
}

/**
 * Verlaufsanzeige bei ähnlichem Abstand (12_Persoenliche_Abstaende): nach der Auswahl, ohne Rückwirkung.
 * heute = {uebung_id, familie, vorgabe, vorbelastung: {schluessel, klasse, seit_h}}; frueher: [{uebung_id, familie, vorgabe,
 * antwort, start, vorbelastung: {schluessel, klasse, seit_h}, routine}] (routine: vertraute, unveränderte Aufgabe).
 * Ergebnis null oder {fenster, seit_h, exakt: [..], letzte_exakt, gruppe: {anzahl, bestaetigt, zu_schwer, offen}|null}
 */
export function verlaufAehnlich(heute, frueher, { jetzt }) {
  const vb = heute.vorbelastung
  if (!vb || !P.zulaessige_vorbelastung.includes(vb.klasse) && vb.schluessel?.endsWith(':meldung') !== true) return null
  const basis = STD[vb.klasse] ?? STD.hoch
  // Das erste Fenster beginnt wie die Planung um die Toleranz früher: Montag und Mittwoch zur gleichen Zeit gehören dazu.
  const fenster = (h) => { const i = Math.floor((Math.max(h, h >= basis - TOLERANZ_H ? basis : h) - basis) / V.stunden_je_fenster); return i >= 0 && i < V.anzahl_zeitfenster ? i : null }
  const f = fenster(vb.seit_h)
  if (f === null) return null
  const grenze = ms(jetzt) - V.heute.rueckblick_tage * 24 * STUNDE
  const passend = frueher.filter(x => x.vorbelastung && x.vorbelastung.schluessel === vb.schluessel && ms(x.start) >= grenze &&
    ms(x.start) < ms(jetzt) && fenster(x.vorbelastung.seit_h) === f)
  const gleich = (a, b) => JSON.stringify(a) === JSON.stringify(b)
  const genau = (x) => x.uebung_id === heute.uebung_id && gleich(x.vorgabe, heute.vorgabe) && !!x.antwort
  const exakt = passend.filter(genau)
    .sort((a, b) => ms(b.start) - ms(a.start))
  const gruppe = passend.filter(x => x.familie === heute.familie && x.routine)
  const beantwortet = gruppe.filter(x => x.antwort)
  if (!exakt.length && beantwortet.length < V.heute.beantwortete_routineaufgaben_der_gruppe_min) return null
  return {
    fenster: f, seit_h: vb.seit_h, exakt: exakt.slice(0, 10).map(x => ({ start: x.start, antwort: x.antwort })), letzte_exakt: exakt[0] ? { start: exakt[0].start, antwort: exakt[0].antwort } : null,
    gruppe: beantwortet.length >= V.heute.beantwortete_routineaufgaben_der_gruppe_min ? {
      anzahl: gruppe.length, bestaetigt: beantwortet.filter(x => BESTAETIGT.includes(x.antwort)).length,
      zu_schwer: beantwortet.filter(x => x.antwort === 'zu_schwer').length, offen: gruppe.length - beantwortet.length, davon_exakt: gruppe.filter(genau).length
    } : null
  }
}

/**
 * Persönlichen Abstand prüfen (05_Persoenliche_Erholung §4–5, 12 §5): ab wann die ausdrücklich gewählte Kombination aus
 * Vorbelastung und Ausführung wieder zulässt. Gerechnet ab derselben Endgrenze wie der Grundwert, ohne Addition; nur
 * Vorbelastungen der gewählten Art, die einen Bereich der Ausführung betreffen. pa = {vorbelastung, grenze_h},
 * bereiche = Bereiche der Ausführung, ereignisse = belastungsereignisse. Ergebnis {ab (ms) | null, ereignis | null}.
 */
export function abstandPruefen(pa, bereiche, ereignisse, endgrenze) {
  let best = null
  for (const v of ereignisse) {
    if (v.art !== (pa.vorbelastung || 'bouldern') || !v.bereiche.some(b => bereiche.includes(b))) continue
    const ab = endgrenze(v) + pa.grenze_h * STUNDE
    if (!best || ab > best.ab) best = { ab, ereignis: v }
  }
  return best || { ab: null, ereignis: null }
}

