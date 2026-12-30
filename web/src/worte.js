// Wiederkehrende Angaben als Text: Tage, Uhrzeiten, Zahlen, Umfang einer Übung, Gründe des Coachs. Ohne Zustand und ohne Bausteine.
import { t } from './sprache.js'
import { lokal } from '../../gemeinsam/coach/zeit.js'

export const zone = () => { try { return Intl.DateTimeFormat().resolvedOptions().timeZone || 'Europe/Berlin' } catch { return 'Europe/Berlin' } }
export const jetztIso = () => new Date().toISOString()
/** Tag (JJJJ-MM-TT) eines Zeitpunkts in der Zeitzone des Geräts. */
export const tagVon = (zeit) => lokal(zeit, zone()).datum
export const heuteDatum = () => tagVon(Date.now())
const mittags = (tag) => new Date(tag + 'T12:00:00')
const am = (zeit, form) => new Date(zeit).toLocaleDateString('de-DE', form)
/** „Di., 22.12.“ */
export const datumText = (tag) => am(mittags(tag), { weekday: 'short', day: '2-digit', month: '2-digit' })
/** „Di., 22. Dezember“ */
export const tagLang = (tag) => am(mittags(tag), { weekday: 'short', day: 'numeric', month: 'long' })
const mitJahr = (tag) => (tag.slice(0, 4) === heuteDatum().slice(0, 4) ? {} : { year: 'numeric' })
/** „heute“, sonst „16.12.“, in anderen Jahren „16.12.2025“ */
export const tagKurz = (tag) => (tag === heuteDatum() ? t('zeit.heute') : am(mittags(tag), { day: '2-digit', month: '2-digit', ...mitJahr(tag) }))
/** „heute“, sonst „23. Juni“, in anderen Jahren „23. Juni 2025“ */
export const tagMonat = (tag) => (tag === heuteDatum() ? t('zeit.heute') : am(mittags(tag), { day: 'numeric', month: 'long', ...mitJahr(tag) }))
/** Genau dieser Tag im Satz: „heute“, „am 23. Juni“ */
export const amTag = (tag) => (tag === heuteDatum() ? t('zeit.heute') : t('zeit.am', { tag: tagMonat(tag) }))
/** Seit wann, so genau wie nötig: „heute“, „am 3. Dezember“, „im Juli“, „im Juli 2025“ */
export const wannText = (tag) => (tag === heuteDatum() ? t('zeit.heute') : tag.slice(0, 7) === heuteDatum().slice(0, 7) ? t('zeit.am', { tag: tagMonat(tag) }) : t('zeit.im', { monat: am(mittags(tag), { month: 'long', ...mitJahr(tag) }) }))
/** „22.12.2026“ */
export const datumJahr = (zeit) => am(zeit, { day: '2-digit', month: '2-digit', year: 'numeric' })
export const wochentag = (tag, art = 'short') => am(mittags(tag), { weekday: art }).replace('.', '')
/** „heute“, „gestern“, „morgen“ oder „Freitag, 18.12.“ */
export function tagWort(tag) {
  const n = Math.round((mittags(tag) - mittags(heuteDatum())) / 86400000)
  return n === 0 ? t('zeit.heute') : n === -1 ? t('zeit.gestern') : n === 1 ? t('zeit.morgen') : am(mittags(tag), { weekday: 'long', day: '2-digit', month: '2-digit' })
}
/** Dasselbe im Satz: „heute“, „gestern“, „am Freitag, 18.12.“ */
export const amTagWort = (tag) => (Math.abs(mittags(tag) - mittags(heuteDatum())) < 1.5 * 86400000 ? tagWort(tag) : t('zeit.am', { tag: tagWort(tag) }))
export const uhrText = (zeit) => (zeit ? new Date(zeit).toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' }) : '')
/** „Di., 22.12., 18:00“ */
export const zeitText = (zeit) => {
  const d = new Date(zeit)
  const tag = am(d, { weekday: 'short' })
  const datum = am(d, { day: '2-digit', month: '2-digit' })
  const uhr = d.toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' })
  return [tag, datum, uhr].join(', ')
}
export const minutenZwischen = (von, bis = Date.now()) => Math.max(0, Math.round((new Date(bis) - new Date(von)) / 60000))
/** Dauer einer beendeten Einheit in Minuten; auch eine sehr kurze dauert mindestens eine. */
export const einheitMinuten = (d) => Math.max(1, minutenZwischen(d.begonnen_am, d.beendet_am))
export const zahlText = (v) => (v === null || v === undefined ? '' : String(v).replace('.', ','))
/** Unterschied mit Vorzeichen: „+0,5“, „−0,5“ (echtes Minus), 0 ohne. */
export const mitVorzeichen = (d) => { if (d === undefined || d === null) return d; const x = Math.round(d * 100) / 100; return (x > 0 ? '+' : x < 0 ? '−' : '') + zahlText(Math.abs(x)) }
/** Getipptes, wie es in einem Zahlenfeld stehen darf: Ziffern, mit dezimal dazu ein Minus vorn und ein Trennzeichen („12,,5“ wird „12,5“). */
export function zahlTippen(text, dezimal = false) {
  if (!dezimal) return text.replace(/[^0-9]/g, '')
  const [ganz, ...rest] = text.replace(/[^0-9.,]/g, '').split(/(?<=[.,])/)
  return (/^\s*-/.test(text) ? '-' : '') + ganz + rest.join('').replace(/[.,]/g, '')
}
/** „1:05“ für die Uhr in der Bühne. */
export const uhrLauf = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`
/** „20 s“, „90 s“, ab zwei Minuten „2 min“ und „2:30 min“. */
export const sekunden = (n) => (n >= 120 ? t('zeit.min', { n: n % 60 ? uhrLauf(n) : n / 60 }) : t('zeit.s', { n }))
export const kilo = (v) => t('training.kg_n', { n: zahlText(v) })
/** Ein Satz je nach Zahl: eins oder viele. */
export const anzahl = (schluessel, n, werte = {}) => t(schluessel + (n === 1 ? '_1' : '_n'), { n, ...werte })

/** Aufbau am Drehboard aus dem Soll (Seite, Griff, Neigung; 06_Grifftraining „Aufbau“), sonst leer. */
export function boardText(soll = {}) {
  const teile = []
  if (soll.board_seite) teile.push(t('einheiten.board.seite_n', { n: soll.board_seite }))
  if (soll.griff) teile.push(t('einheiten.griff.' + soll.griff))
  if (soll.neigung_grad != null) teile.push(soll.neigung_grad === 0 ? t('einheiten.board.ohne_neigung') : t('einheiten.board.neigung_n', { n: soll.neigung_grad }))
  return teile.join(' · ')
}
/** Dauer eines Timers (gemeinsam/timer.js, dauer). */
export const dauerText = (d) => (d == null ? t('timer.dauer_offen') : d.offen ? t('timer.dauer_mind', { m: Math.max(1, Math.ceil(d.gesamt / 60)) }) : t('timer.dauer', { m: Math.max(1, Math.round(d.gesamt / 60)) }))

/** Ein Satz: „10 Wdh. · 12 kg“, „20 s je Seite“, „6 Hänge je 7 s · 10 kg“; schwerer als bisher: „mehr als 12,5 kg“. */
export function werteText(s = {}) {
  const teile = []
  if (s.intervall) teile.push(t(s.intervall.haenge === 1 ? 'training.hang_je' : 'training.haenge_je', { n: s.intervall.haenge, s: s.dauer_s ?? '–' }))
  else {
    if (s.wdh_saetze?.length) teile.push(t('training.wdh_n', { n: s.wdh_saetze.join(' + ') }))
    else if (s.wiederholungen != null) teile.push(t('training.wdh_n', { n: s.wiederholungen }))
    if (s.dauer_s != null) teile.push(sekunden(s.dauer_s))
  }
  if (teile.length && s.seitenweise) teile[teile.length - 1] += ' ' + t('training.seitenweise')
  if (s.last_kg != null) teile.push(kilo(s.last_kg))
  else if (s.last_ab != null) teile.push(t('training.mehr_als', { n: zahlText(s.last_ab) }))
  return teile.join(' · ')
}
/** Umfang einer Übung: „2 Sätze · 10 Wdh. · 12 kg“, auf Wunsch mit Satzpause. */
export function sollText(s = {}, { pause = false } = {}) {
  return [s.saetze ? anzahl('training.satz', s.saetze) : '', werteText(s), pause && s.pause_s != null ? t('training.pause_n', { n: s.pause_s }) : '', boardText(s)].filter(Boolean).join(' · ')
}
/** Gemachtes (gemeinsam/umfang.js): „2 × 10 · 12 kg“, „10, 10, 9 · 12,5 kg“, „2 × 20 s je Seite“; leer ohne Angaben. */
export function gemachtText(u, soll = {}) {
  if (!u) return ''
  const seite = soll?.seitenweise ? ' ' + t('training.seitenweise') : ''
  const werte = u.werte.map(w => (soll?.intervall && w.wdh !== null && w.dauer_s !== null ? w.wdh + ' × ' + sekunden(w.dauer_s) : w.wdh !== null ? String(w.wdh) : w.dauer_s !== null ? sekunden(w.dauer_s) : null))
  const lasten = u.werte.map(w => w.last)
  if (werte.every(w => w === null)) return [anzahl('training.satz', u.saetze), u.last !== null ? kilo(u.last) : ''].filter(Boolean).join(' · ')
  if (lasten.some(l => l !== lasten[0])) return werte.map((w, i) => [w ?? '–', lasten[i] !== null ? kilo(lasten[i]) : ''].filter(Boolean).join(' × ')).join(', ') + seite
  return (werte.every(w => w === werte[0]) ? werte.length + ' × ' + werte[0] : werte.map(w => w ?? '–').join(', ')) + seite + (lasten[0] !== null ? ' · ' + kilo(lasten[0]) : '')
}

/** Ein erfasster Satz aus seinen Zeilen: „10 Wdh. · 12 kg“, „20 s je Seite“, „links 20 s, rechts 15 s“. */
export function satzText(zeilen, soll = {}) {
  const texte = zeilen.map(({ daten: d }) => werteText({ ...d, intervall: soll.intervall && d.wiederholungen != null ? { haenge: d.wiederholungen } : undefined }) || '–')
  const seiten = zeilen.map(z => z.daten.seite)
  if (zeilen.length === 1 || !seiten.every(Boolean)) return seiten[0] ? t('timer.seite.' + seiten[0]) + ' ' + texte[0] : texte[0] || '–'
  if (texte.every(x => x === texte[0])) { const d = zeilen[0].daten; return werteText({ ...d, seitenweise: true, intervall: soll.intervall && d.wiederholungen != null ? { haenge: d.wiederholungen } : undefined }) || texte[0] }
  return zeilen.map((z, i) => t('timer.seite.' + z.daten.seite) + ' ' + texte[i]).join(', ')
}
/** Stufe eines Angebots: „2 × 11 Wdh.“, „9 + 8 Wdh.“, „2 × 25 s je Seite“, „2 × 8 Wdh. · mehr als 12 kg“; kurz: nur, was sich gegenüber `alt` ändert. */
export function stufeText(soll = {}, { kurz = false, alt = {} } = {}) {
  const last = soll.last_kg != null && soll.last_kg !== alt.last_kg ? kilo(soll.last_kg) : soll.last_ab != null ? t('training.mehr_als', { n: zahlText(soll.last_ab) }) : ''
  // Verschiedene Sätze stehen einzeln da („9 + 8“); „2 × 9 + 8“ läse sich wie 26.
  const verschieden = new Set(soll.wdh_saetze || []).size > 1
  const menge = (soll.saetze > 1 && !verschieden ? soll.saetze + ' × ' : '') + werteText({ ...soll, last_kg: null, last_ab: null, wdh_saetze: verschieden ? soll.wdh_saetze : null })
  if (kurz) return last || (soll.saetze !== alt.saetze && alt.saetze ? anzahl('training.satz', soll.saetze) : menge)
  return [menge, last || (soll.last_kg != null ? kilo(soll.last_kg) : '')].filter(Boolean).join(' · ')
}

/** Schritte, zwischen denen die Person wählt, kurz: was sich gegenüber heute ändert. Heißt es bei beiden nur „mehr Gewicht“, die Sätze und Wiederholungen. */
export function schritteText(heute, schritte) {
  const kurz = schritte.map(x => stufeText(x, { kurz: true, alt: heute }))
  return new Set(kurz).size === kurz.length ? kurz : schritte.map(x => stufeText({ ...x, last_kg: null, last_ab: null }))
}

/** Werte eines Grundes übersetzt einsetzen (Bereiche, Ziele, Tage, Vorbelastung). */
function werteLesbar(g) {
  const w = { ...g.werte }
  if (w.ziel) w.ziel = t('ziel.art.' + w.ziel)
  if (w.neben) w.neben = t('ziel.art.' + w.neben)
  if (w.bereich) w.bereich = t('coach.bereich.' + w.bereich)
  if (w.bereiche) w.bereiche = w.bereiche.map(b => t('coach.bereich.' + b)).join(', ')
  if (w.ab) w.ab = zeitText(w.ab)
  if (w.tag) w.tag = datumText(w.tag)
  if (w.seit) w.seit = datumText(w.seit)
  if (w.art) w.art = t('coach.vorbelastung.' + w.art)
  if ('name' in w && !w.name) w.name = t('sporttage.art.andere')
  return w
}
/** Grund des Coachs als Satz. */
export function grundText(g) {
  if (!g) return ''
  const w = werteLesbar(g)
  if (w.haeufigster !== undefined) w.haeufigster = t('coach.ausschluss.' + (w.haeufigster || 'keiner'))
  return t(g.schluessel, w)
}
/** Grund oder Hinweis der Prüfung für heute; Auflagen mit ihrem Text aus dem Katalog (bei einer ausdrücklichen Wahl die einzige
 *  Sicherheitsinformation), sonst Kennungen. */
export function eignungText(g, auflagenTexte = null) {
  if (!g) return ''
  const w = werteLesbar(g)
  if (w.fehlt) w.fehlt = w.fehlt.map(k => (auflagenTexte?.[k] || k).replace(/\.$/, '')).join('; ')
  if (w.filter) w.filter = w.filter.length
  return t(g.schluessel, w)
}
/** Kurzer Muskelname für Listen („Gesäß“ statt „Großer Gesäßmuskel“); ohne Kurzform der Name aus dem Katalog. b: Begriffe. */
export const muskelKurz = (m, b) => { const s = 'muskel.kurz.' + m, k = t(s); return k === s ? b?.muskeln[m] || m : k }
export const zielName = (z) => z?.text || (z ? t('ziel.art.' + z.art) : '')
/** Name eines Tests: „Knie zur Wand“, „Zugkraft“. */
export const testName = (test) => (test.startsWith('zusatz_') ? t('tests.karte.' + test.slice(7)) : t('tests.name.' + test))
