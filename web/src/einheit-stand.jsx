// Eine Einheit aus den Zeilen auf dem Gerät: ihre Übungen, Sätze und Antworten mit dem Stand (gemeinsam/ablauf.js), dazu ihre
// Bühne auf „Heute“ und „Training“ und der Streifen über der Fußleiste auf allen anderen Seiten.
import { useEffect, useMemo, useState } from 'preact/hooks'
import { t } from './sprache.js'
import { useZeilen } from './bestand.js'
import { useVeraltet } from './fassung.js'
import { Buehne, Etappen, ansage, useEinmal } from './seite.jsx'
import { einheitSchliessen, nochLeer } from './einheit-daten.js'
import { minutenZwischen, zone } from './worte.js'
import { einheitStand } from '../../gemeinsam/ablauf.js'
import { laeuft } from '../../gemeinsam/coach/aktionen.js'

/** Eine offene Einheit läuft, wenn sie heute oder vor höchstens sechs Stunden begonnen hat; eine ältere ist vergessen worden. */
export const laeuftNoch = (e) => laeuft(e.daten, { jetzt: Date.now(), zone: zone() })

/**
 * {e, uebungen (in ihrer Reihenfolge), saetze: Map, antworten: Map Übung → Zeile, werte: Map Übung → Wert, stand}; e ist null, wenn es
 * die Einheit nicht gibt. null, solange geladen wird. mehr: Übung mit „Noch ein Satz“.
 */
export function useEinheit(id, mehr = null) {
  const einheiten = useZeilen('einheit'), alleUebungen = useZeilen('einheit_uebung'), alleSaetze = useZeilen('satz'), rm = useZeilen('rueckmeldung')
  return useMemo(() => {
    if (!einheiten || !alleUebungen || !alleSaetze || !rm) return null
    const uebungen = alleUebungen.filter(u => u.daten.einheit_id === id).sort((a, b) => a.daten.reihenfolge - b.daten.reihenfolge || (a.id < b.id ? -1 : 1))
    const saetze = new Map(uebungen.map(u => [u.id, []])), antworten = new Map()
    for (const s of alleSaetze) saetze.get(s.daten.einheit_uebung_id)?.push(s)
    for (const r of rm) if (saetze.has(r.id)) antworten.set(r.id, r)
    const werte = new Map([...antworten].map(([k, r]) => [k, r.daten.wert]))
    return { e: einheiten.find(x => x.id === id) || null, uebungen, saetze, antworten, werte, stand: einheitStand(uebungen, saetze, werte, mehr) }
  }, [einheiten, alleUebungen, alleSaetze, rm, id, mehr])
}
/** Zeichnet jede Minute neu (Angaben wie „seit 12 min“). */
export function useMinute() {
  const [, setN] = useState(0)
  useEffect(() => { const u = setInterval(() => setN(n => n + 1), 30_000); return () => clearInterval(u) }, [])
}
/** „12 min“ seit dem Beginn. */
export const seitText = (e) => t('zeit.min', { n: minutenZwischen(e.daten.begonnen_am) })
/** Was als Nächstes kommt: „Satz 1“ oder „Deine Antwort“. */
const naechstes = (s) => (s?.art === 'satz' ? t('einheit.satz_nr', { nr: s.nr }) : t('einheit.deine_antwort'))

/** Die laufende Einheit als Bühne mit „Weiter trainieren“ (Startseiten „Heute“ und „Training“). */
export function LaufendeEinheit({ einheit }) {
  const x = useEinheit(einheit.id), [tun, wartet] = useEinmal()
  if (!x?.e) return null
  const n = x.uebungen.length, i = x.stand.jetzt, u = x.uebungen[i]
  const name = u ? u.daten.name : n ? t('einheit.alle_fertig') : einheit.daten.name || t('training.frei_name')
  return <>
    <Buehne data-laufend={einheit.id}>
      <h1 class="frage">{t('einheit.laeuft_titel')}</h1>
      <p class={ansage(name)}>{name}</p>
      <Etappen n={n} jetzt={i + 1} fertig={x.stand.fertig} />
      <p class="leise klein">{u ? t('einheit.stand', { nr: i + 1, n, was: naechstes(x.stand.staende.get(u.id)) }) : n ? t('einheit.stand_fertig') : t('einheit.stand_leer')}</p>
    </Buehne>
    <div class="daumen"><button type="button" class="stillknopf" data-einheit-beenden aria-busy={wartet || undefined} onClick={() => tun(() => einheitSchliessen(einheit.id))}>{t(nochLeer(x) ? 'einheit.abbrechen' : 'einheit.beenden')}</button><a class="hauptknopf" href={'#einheit/' + einheit.id}>{t('einheit.weiter')}</a></div>
  </>
}

/** „Neue Fassung ist da“: nur, wenn gerade keine Einheit läuft. */
export function FassungStreifen() {
  const neu = useVeraltet(), einheiten = useZeilen('einheit')
  if (!neu || !einheiten || einheiten.some(laeuftNoch)) return null
  return <div class="streifen" role="status"><span>{t('fassung.neu')}</span><button type="button" class="textknopf" data-fassung onClick={() => location.reload()}>{t('fassung.laden')}</button></div>
}

/** Läuft eine Einheit, steht auf den übrigen Seiten ein Streifen über der Fußleiste, der zu ihr zurückführt. */
export function LaufStreifen() {
  const einheiten = useZeilen('einheit')
  const e = einheiten?.filter(laeuftNoch).sort((a, b) => (a.daten.begonnen_am < b.daten.begonnen_am ? 1 : -1))[0]
  return e ? <LaufStreifenZu id={e.id} /> : null
}
function LaufStreifenZu({ id }) {
  const x = useEinheit(id)
  if (!x?.e) return null
  const n = x.uebungen.length
  return <a class="streifen streifen-lauf" href={'#einheit/' + id}><span>{t('einheit.laeuft_kurz')}{n > 0 && <span class="leise"> · {x.stand.jetzt < 0 ? t('einheit.alle_fertig') : t('einheit.n_von', { nr: x.stand.jetzt + 1, n })}</span>}</span><b>{t('einheit.oeffnen')}</b></a>
}
