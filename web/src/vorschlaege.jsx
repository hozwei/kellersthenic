// Ein paar Übungen zum Antippen: zuletzt Trainiertes, sonst je Körperbereich eine leichte mit Animation. Links auf „Übungen“ und am Anfang auf „Heute“.
import { useMemo } from 'preact/hooks'
import { t } from './sprache.js'
import { Posten } from './seite.jsx'
import { useWert } from './bestand.js'
import { listeVomGeraet, useBegriffe } from './uebungsdaten.js'
import { istAusgeblendet, useAusgeblendet } from './zustand.js'
import { muskelKurz } from './worte.js'
import { MUSKEL_BEREICH } from '../../gemeinsam/coach/katalog.js'

const BEREICH_VON = Object.fromEntries(Object.entries(MUSKEL_BEREICH).flatMap(([r, l]) => l.map(m => [m, r]))), KEINE = new Map()
/** zeilen: Übungsliste mit status, in der Reihenfolge des Katalogs. */
export function Vorschlaege({ zeilen, zuletzt = KEINE, b }) {
  const aus = useAusgeblendet()
  const liste = useMemo(() => {
    const je = new Map(zeilen.map(u => [u.id, u])), war = [...zuletzt.keys()].map(id => je.get(id)).filter(Boolean).slice(0, 4)
    if (war.length) return { war: true, l: war }
    const dabei = new Set(), l = []
    for (const u of zeilen) {
      const r = BEREICH_VON[u.muskeln_primaer?.[0]]
      if (u.status !== 'verfuegbar' || !u.animation || !(u.level <= 2) || !r || dabei.has(r) || istAusgeblendet(aus, u.id, u.grund_id)) continue
      dabei.add(r); l.push(u)
      if (l.length === 4) break
    }
    return { war: false, l }
  }, [zeilen, zuletzt, aus])
  return liste.l.length > 0 && <section class="vorschlaege" data-vorschlaege><h2 class="kapitel">{t(liste.war ? 'uebungen.zuletzt_titel' : 'uebungen.anfang_titel')}</h2>
    <ul class="posten">{liste.l.map(u => <Posten key={u.id} href={(u.eigene ? '#eigene/' : '#uebung/') + u.id} titel={u.name} zusatz={(u.muskeln_primaer || []).slice(0, 2).map(m => muskelKurz(m, b)).join(', ') || undefined} />)}</ul></section>
}
const vomGeraet = () => listeVomGeraet().then(d => d?.zeilen('') || null)
/** Dasselbe ohne eigene Liste: aus der Übersicht auf dem Gerät. */
export function Anfangen() {
  const zeilen = useWert(vomGeraet), b = useBegriffe()
  return zeilen ? <Vorschlaege zeilen={zeilen} b={b} /> : null
}
