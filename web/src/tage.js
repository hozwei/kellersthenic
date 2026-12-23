// Tage und Einheiten für die Anzeige: was an einem Tag war, dazu Dauer, Sätze und Körperbereiche einer Einheit.
import { useMemo } from 'preact/hooks'
import { t } from './sprache.js'
import { useKatalog, useVerlauf, useZeilen } from './bestand.js'
import { datumText, einheitMinuten, heuteDatum, tagVon, wochentag } from './worte.js'
import { datumPlus } from '../../gemeinsam/coach/zeit.js'
import { umfang } from '../../gemeinsam/umfang.js'

/** Wurde an einer Übung gearbeitet (Satz erfasst oder Antwort gegeben)? */
export const begonnen = (u) => u.saetze > 0 || !!u.antwort
/** Körperbereiche in Worten, die meistgeübten zuerst: „Beine, Zug, Schultern“. */
export const bereicheText = (bereiche) => bereiche.map(b => t('bereich.kurz.' + b)).join(', ')

/** Eine Einheit des Verlaufs in Zahlen: {id, tag, minuten, saetze, uebungen, bereiche, laeuft, einheit}. */
function einheitZahlen(e, katalog) {
  const teile = e.uebungen.filter(begonnen), je = new Map()
  let saetze = 0
  for (const u of teile) {
    const n = umfang(u.soll, u.eingetragen, u.antwort)?.saetze || 0
    saetze += n
    const c = u.uebung_id ? katalog?.get(u.uebung_id)?.coach : null
    for (const b of (c?.haupt?.length ? c.haupt : c?.bereiche) || []) je.set(b, (je.get(b) || 0) + (n || 1))
  }
  return { id: e.id, tag: tagVon(e.begonnen_am), minuten: e.beendet_am ? einheitMinuten(e) : null, saetze, uebungen: teile.length,
    bereiche: [...je].sort((a, b) => b[1] - a[1]).map(x => x[0]), laeuft: !e.beendet_am, einheit: e }
}

/** Bouldert die Person nicht (Profil), zeigt die App nichts davon. */
export function useBouldern() {
  const p = useZeilen('profil')
  return p?.[0]?.daten.bouldern !== false
}

/**
 * Alle Tage mit Training, Bouldern oder Termin. Ergebnis {einheiten: neueste zuerst, je: Map Tag → {training, bouldern, termin: 'bouldern' | 'andere', andere}};
 * null, solange geladen wird. Einheiten ohne begonnene Übung zählen nicht als Training.
 */
export function useTage() {
  const verlauf = useVerlauf(), katalog = useKatalog(), sport = useZeilen('sporttag'), bouldern = useBouldern()
  return useMemo(() => {
    if (!verlauf || !sport) return null
    const je = new Map(), an = (tag, was) => je.set(tag, { ...je.get(tag), ...was })
    const einheiten = verlauf.map(e => einheitZahlen(e, katalog)).filter(e => e.uebungen > 0).reverse()
    for (const e of einheiten) an(e.tag, { training: true })
    for (const { daten: s } of sport) {
      if (s.art === 'bouldern' && !bouldern) continue
      if (s.status === 'stattgefunden') an(s.datum, s.art === 'bouldern' ? { bouldern: true } : { andere: true })
      else if (s.status === 'geplant' && s.datum >= heuteDatum()) an(s.datum, { termin: je.get(s.datum)?.termin === 'bouldern' ? 'bouldern' : s.art })
    }
    return { einheiten, je }
  }, [verlauf, katalog, sport, bouldern])
}
/** Die n Tage ab `ab` für das Tagesband. */
export function bandAb(je, ab, n) {
  const heute = heuteDatum()
  return Array.from({ length: n }, (_, i) => {
    const tag = datumPlus(ab, i), x = je.get(tag) || {}
    return { kurz: wochentag(tag), name: tag === heute ? t('zeit.heute_gross') : datumText(tag), training: !!x.training, bouldern: !!x.bouldern, stand: tag === heute ? 'heute' : tag > heute ? 'kommt' : undefined }
  })
}
/** „27 min · Beine, Zug, Schultern“ */
export const einheitText = (z) => [z.minuten !== null ? t('zeit.min', { n: z.minuten }) : '', bereicheText(z.bereiche)].filter(Boolean).join(' · ')

/** Alle Termine einer Übung aus Katalog oder eigenen, neueste zuerst: [{einheit, zeit, tag, soll, antwort, umfang}]. ohne: Einheit, die nicht zählt. */
export function useTermineVon(uebungId, ohne = null) {
  const einheiten = useZeilen('einheit'), uebungen = useZeilen('einheit_uebung'), saetze = useZeilen('satz'), rm = useZeilen('rueckmeldung')
  return useMemo(() => {
    if (!uebungId || !einheiten || !uebungen || !saetze || !rm) return []
    const meine = new Map(uebungen.filter(u => u.daten.uebung_id === uebungId && u.daten.einheit_id !== ohne).map(u => [u.id, { u, saetze: [] }]))
    if (!meine.size) return []
    for (const s of saetze) meine.get(s.daten.einheit_uebung_id)?.saetze.push(s.daten)
    const antworten = new Map(rm.filter(r => meine.has(r.id)).map(r => [r.id, r.daten.wert])), je = new Map(einheiten.map(e => [e.id, e.daten]))
    return [...meine.values()].filter(({ u, saetze: s }) => je.has(u.daten.einheit_id) && (s.length || antworten.has(u.id))).map(({ u, saetze: s }) => {
      const e = je.get(u.daten.einheit_id), zeit = e.begonnen_am
      return { einheit: u.daten.einheit_id, katalogstand: e.katalogstand ?? null, quelle: e.quelle ?? null, saetze: s, zeit, tag: tagVon(zeit), soll: u.daten.soll || {}, antwort: antworten.get(u.id) || null, umfang: umfang(u.daten.soll, s, antworten.get(u.id)) }
    }).sort((a, b) => (a.zeit < b.zeit ? 1 : -1))
  }, [uebungId, ohne, einheiten, uebungen, saetze, rm])
}
