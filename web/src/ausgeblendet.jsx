// Ausgeblendete Ausführungen und Familien (06_Einheit §5 „Dauerhaft ausblenden“, 06_Eigene_Einheiten): im aktiven Profil aus
// künftigen Vorschlägen entfernt (coach_zustand ausblenden:UEB-… bzw. ausblenden:GRU-… für eine ganze Grundübung, nur auf
// ausdrückliche Wahl) und hier gezielt wieder einblendbar. Frühere Leistungen bleiben; eine Einschränkung wirkt davon unabhängig.
import { useMemo, useState } from 'preact/hooks'
import { t } from './sprache.js'
import { alle, speichern, uuid7 } from './speicher.js'
import { uebersichtLesen } from './offline.js'
import { useWert, useZeilen } from './training.jsx'

/** Schlüssel einer Ausführung oder Familie (Grundübung). */
export const schluesselVon = (id) => 'ausblenden:' + id

/** Ausblenden oder wieder einblenden; dieselbe Zeile je Schlüssel (der Server führt sie über den Schlüssel zusammen). */
export async function ausblendenSetzen(id, aus) {
  const s = schluesselVon(id)
  const z = (await alle('coach_zustand')).find(x => x.daten.schluessel === s)
  if (!z && !aus) return
  await speichern('coach_zustand', z?.id || uuid7(), { schluessel: s, daten: { ...(z?.daten.daten || {}), aus } })
}

/** Menge der ausgeblendeten Kennungen (UEB-… und GRU-…). */
export function useAusgeblendet() {
  const z = useZeilen('coach_zustand')
  return useMemo(() => new Set((z || []).filter(x => x.daten.schluessel?.startsWith('ausblenden:') && x.daten.daten?.aus).map(x => x.daten.schluessel.slice(11))), [z])
}

/** Ist eine Katalogübung ausgeblendet (selbst oder ihre Grundübung)? zeile: Übersicht {id, grund_id}. */
export const istAusgeblendet = (menge, id, grundId) => menge.has(id) || (!!grundId && menge.has(grundId))

/** Seite unter „Mehr“: Liste zum Wiedereinblenden. */
export function Ausgeblendet() {
  const menge = useAusgeblendet()
  const u = useWert(uebersichtLesen)
  const namen = useMemo(() => {
    const m = new Map()
    for (const x of [...(u?.uebungen || [])]) { m.set(x.id, x.name); if (x.grund_id && x.grunduebung && !m.has(x.grund_id)) m.set(x.grund_id, x.grunduebung) }
    return m
  }, [u])
  const liste = [...menge].sort((a, b) => (namen.get(a) || a).localeCompare(namen.get(b) || b, 'de'))
  return <>
    <p class="leise">{t('einheiten.ausgeblendet.text')}</p>
    {!liste.length && <p class="karte">{t('einheiten.ausgeblendet.leer')}</p>}
    <ul class="liste">{liste.map(id => <li key={id} class="karte" data-ausgeblendet={id}>
      <strong>{namen.get(id) || id}</strong> <span class="marke-klein">{t(id.startsWith('GRU-') ? 'einheiten.ausgeblendet.familie' : 'einheiten.ausgeblendet.ausfuehrung')}</span>
      {id.startsWith('UEB-') && <> <a href={'#uebung/' + id}>{t('einheiten.ausgeblendet.ansehen')}</a></>}
      <div class="aktionen"><button class="zweit" onClick={() => ausblendenSetzen(id, false)}>{t('einheiten.ausgeblendet.einblenden')}</button></div>
    </li>)}</ul>
  </>
}

/** Knopf „Für mich ausblenden“ auf der Übungsseite (nur Katalogübungen): diese Ausführung oder, ausdrücklich gewählt, die Grundübung. */
export function FuerMichAusblenden({ id, grundId, grunduebung }) {
  const menge = useAusgeblendet()
  const [wahl, setWahl] = useState(false)
  const selbst = menge.has(id), familie = !!grundId && menge.has(grundId)
  return <section class="karte" data-fuer-mich={selbst || familie ? 'aus' : 'an'}>
    {selbst || familie ? <>
      <p>{t(familie ? 'einheiten.ausgeblendet.ist_familie' : 'einheiten.ausgeblendet.ist', { name: grunduebung || grundId })}</p>
      <button class="zweit" onClick={async () => { await ausblendenSetzen(id, false); if (grundId) await ausblendenSetzen(grundId, false) }}>{t('einheiten.ausgeblendet.einblenden')}</button>
    </> : !wahl ? <button class="zweit" onClick={() => setWahl(true)}>{t('einheiten.ausgeblendet.fuer_mich')}</button> : <>
      <p>{t('einheiten.ausblenden.text')}</p>
      <div class="aktionen">
        <button class="zweit" onClick={async () => { await ausblendenSetzen(id, true); setWahl(false) }}>{t('einheiten.ausblenden.nur_diese')}</button>
        {grundId && <button class="zweit" onClick={async () => { if (confirm(t('einheiten.ausblenden.familie_frage', { name: grunduebung || grundId }))) { await ausblendenSetzen(grundId, true); setWahl(false) } }}>
          {t('einheiten.ausblenden.familie', { name: grunduebung || grundId })}</button>}
        <button class="zweit" onClick={() => setWahl(false)}>{t('allgemein.abbrechen')}</button>
      </div>
    </>}
  </section>
}
