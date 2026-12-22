// Meine Geräte (persönliche Auswahl) und Gerätebestand der Installation (Admins).
import { useEffect, useRef, useState } from 'preact/hooks'
import { api } from './api.js'
import { t } from './sprache.js'
import { Auswahl, Feld, Meldung } from './teile.jsx'
import { vorbereiten } from './offline.js'
import { ALLTAGSHILFEN } from '../../gemeinsam/coach/alltag.js'
import { heuteAendern, useAlltag } from './coach-alltag.jsx'

function GeraetKopf({ g }) {
  return <div>
    <strong>{g.name}</strong>
    {(g.hersteller || g.modell) && <span class="leise"> · {[g.hersteller, g.modell].filter(Boolean).join(' ')}</span>}
    {g.link && <> · <a href={g.link} target="_blank" rel="noopener noreferrer">{t('geraete.produkt')}</a></>}
    {g.gesperrt && <span class="marke-klein warn"> {t('geraete.gesperrt')}{g.sperrgrund ? ': ' + g.sperrgrund : ''}</span>}
  </div>
}

/** Geräte je Bereich in der Reihenfolge der Bereiche; der Bereich eines Geräts ist der seiner ersten Funktion im Verzeichnis. */
function gruppen(geraete, funktionen) {
  const folge = [...new Set(Object.values(funktionen).map(f => f.bereich))].filter(b => b !== 'koerper').concat('koerper')
  const von = (g) => funktionen[Object.keys(funktionen).find(k => g.funktionen.some(f => f.funktion === k))]?.bereich || 'weitere'
  return folge.map(b => /** @type {const} */ ([b, geraete.filter(g => von(g) === b)])).filter(([, l]) => l.length)
}

function Haken({ f, g, senden }) {
  return <input type="checkbox" checked={f.gewaehlt} disabled={g.gesperrt} onChange={e => senden([{ ausfuehrung_id: f.id, gewaehlt: e.currentTarget.checked }])} />
}

/** Nur für heute und nur für mich (02): ändert die Auswahl nicht, der Coach lässt das Gerät heute weg. */
function HeuteNicht({ geraete, weg }) {
  const n = geraete.filter(g => weg.includes(g.id)).length
  // Einmal offen, bleibt es offen: sonst klappte es beim Abwählen des letzten Geräts unter dem Finger zu
  const offen = useRef(false)
  if (n > 0) offen.current = true
  if (!geraete.length) return null
  return <details class="heute-nicht" open={offen.current || undefined}>
    <summary>{t('alltag.geraete.heute_nicht')}{n > 0 && <span class="zahl">{n}</span>}</summary>
    <p class="leise">{t('alltag.geraete.heute_nicht_text')}</p>
    <div class="chip-reihe">{geraete.map(g => <label key={g.id} class="chip">
      <input type="checkbox" class="nur-vorleser" data-heute-geraet={g.id} checked={weg.includes(g.id)} onChange={e => { const an = e.currentTarget.checked; heuteAendern(h => ({ geraete: an ? [...h.geraete, g.id] : h.geraete.filter(x => x !== g.id) })) }} />
      <span>{g.name}</span></label>)}</div>
  </details>
}

export function MeineGeraete() {
  const [d, setD] = useState(null)
  const [fehler, setFehler] = useState(null)
  const alltag = useAlltag()
  useEffect(() => { api('/geraete').then(setD).catch(setFehler) }, [])
  const senden = async (auswahl) => {
    setFehler(null)
    const zeit = new Date().toISOString()
    try {
      setD(await api('/ich/geraeteauswahl', { methode: 'PUT', daten: { auswahl: auswahl.map(a => ({ ...a, geaendert_geraet: zeit })) } }))
      // Bewertung für das Training ohne Netz auffrischen
      vorbereiten().catch(() => {})
    } catch (e) { setFehler(e) }
  }
  if (!d) return <Meldung fehler={fehler} />
  const heuteWeg = alltag?.heute.geraete || []
  // Einstieg „Nur mit dem eigenen Körper und Alltagshilfen“ (02_Geraeteprofil): an allen Orten nur Wand, Stufe, stabile Kante.
  const alleFunktionen = d.orte.flatMap(o => o.geraete.filter(g => !g.gesperrt).flatMap(g => g.funktionen))
  const nurKoerper = () => confirm(t('alltag.geraete.nur_koerper_frage')) && senden(alleFunktionen.map(f => ({ ausfuehrung_id: f.id, gewaehlt: ALLTAGSHILFEN.includes(f.funktion) })))
  return <>
    <p class="leise">{t('geraete.hinweis')}</p>
    <Meldung fehler={fehler} />
    {!d.orte.length && <p class="karte">{t('geraete.kein_bestand')}</p>}
    {d.orte.map(o => {
      const alle = o.geraete.filter(g => !g.gesperrt).flatMap(g => g.funktionen)
      return <section key={o.id} class="karte">
        <h2>{o.name} <span class="leise">· {t('ort.art.' + o.art)}</span></h2>
        {alle.length > 0 && <p class="leise gewaehlt-zahl">{t('geraete.gewaehlt', { n: o.geraete.filter(g => !g.gesperrt && g.funktionen.some(f => f.gewaehlt)).length, von: o.geraete.filter(g => !g.gesperrt && g.funktionen.length).length })}</p>}
        {alle.length > 0 && <div class="aktionen">
          <button class="zweit" onClick={() => senden(alle.map(f => ({ ausfuehrung_id: f.id, gewaehlt: true })))}>{t('geraete.alle')}</button>
          <button class="zweit" onClick={() => senden(alle.map(f => ({ ausfuehrung_id: f.id, gewaehlt: false })))}>{t('geraete.keine')}</button>
        </div>}
        {gruppen(o.geraete, d.funktionen).map(([bereich, geraete]) => <div key={bereich} class="geraete-gruppe"><h3>{t('bereich.' + bereich)}</h3>
        <ul class="liste geraete">{geraete.map(g => <li key={g.id} class="geraet">
          {/* Ein Gerät mit einer Funktion ist eine Zeile zum Ankreuzen; bei mehreren steht der Name über den Funktionen. */}
          {g.funktionen.length === 1 ? <label class="schalter"><Haken f={g.funktionen[0]} g={g} senden={senden} /><GeraetKopf g={g} /></label> : <>
            <GeraetKopf g={g} />
            {g.funktionen.map(f => <label key={f.id} class="schalter"><Haken f={f} g={g} senden={senden} /><span>{f.name}</span></label>)}</>}
        </li>)}</ul></div>)}
        {alltag && <HeuteNicht geraete={o.geraete.filter(g => !g.gesperrt && g.funktionen.some(f => f.gewaehlt))} weg={heuteWeg} />}
      </section>
    })}
    {alleFunktionen.length > 0 && <section class="karte nur-koerper">
      <p>{t('alltag.geraete.nur_koerper_text')}</p>
      <button class="zweit" onClick={nurKoerper}>{t('alltag.geraete.nur_koerper')}</button>
    </section>}
  </>
}

const LEER = { typ: 'kurzhanteln', name: '', hersteller: '', modell: '', link: '', beschreibung: '' }

function GeraetFormular({ d, ort, g, fertig, abbrechen }) {
  const [w, setW] = useState(g ? { ...LEER, ...Object.fromEntries(Object.entries(g).map(([k, v]) => [k, v ?? ''])) } : { ...LEER, name: d.typen.kurzhanteln.name })
  const [funktionen, setFunktionen] = useState(g ? g.funktionen.map(f => f.funktion) : d.typen.kurzhanteln.funktionen)
  const [fehler, setFehler] = useState(null)
  const typ = (v) => { setW({ ...w, typ: v, name: !w.name || w.name === d.typen[w.typ]?.name ? d.typen[v].name : w.name }); if (!g) setFunktionen(d.typen[v].funktionen) }
  async function speichern(ev) {
    ev.preventDefault(); setFehler(null)
    const daten = { name: w.name.trim(), hersteller: w.hersteller.trim() || null, modell: w.modell.trim() || null, link: w.link.trim() || null, beschreibung: w.beschreibung.trim() || null, funktionen }
    try {
      if (g) await api('/geraete/' + g.id, { methode: 'PATCH', daten })
      else await api('/geraete', { methode: 'POST', daten: { ...daten, ort_id: ort.id, typ: w.typ } })
      fertig()
    } catch (e) { setFehler(e) }
  }
  const bereiche = [...new Set(Object.values(d.funktionen).map(f => f.bereich))]
  return <form onSubmit={speichern} class="unterkarte">
    {!g && <Auswahl label={t('bestand.typ')} wert={w.typ} setzen={typ} optionen={Object.entries(d.typen).map(([k, v]) => [k, v.name])} />}
    <Feld label={t('bestand.name')} value={w.name} maxLength={80} required onInput={e => setW({ ...w, name: e.currentTarget.value })} />
    <div class="raster">
      <Feld label={t('bestand.hersteller')} value={w.hersteller} maxLength={80} onInput={e => setW({ ...w, hersteller: e.currentTarget.value })} />
      <Feld label={t('bestand.modell')} value={w.modell} maxLength={80} onInput={e => setW({ ...w, modell: e.currentTarget.value })} />
    </div>
    <Feld label={t('bestand.link')} type="url" pattern="https://.+" value={w.link} maxLength={500} onInput={e => setW({ ...w, link: e.currentTarget.value })} />
    <label class="feld"><span>{t('bestand.beschreibung')}</span><textarea rows={2} maxLength={2000} value={w.beschreibung} onInput={e => setW({ ...w, beschreibung: e.currentTarget.value })} /></label>
    <fieldset><legend>{t('bestand.funktionen')}</legend>
      {bereiche.map(b => <details key={b} open={Object.entries(d.funktionen).some(([k, f]) => f.bereich === b && funktionen.includes(k))}>
        <summary>{t('bereich.' + b)}</summary>
        {Object.entries(d.funktionen).filter(([, f]) => f.bereich === b).map(([k, f]) => <label key={k} class="schalter">
          <input type="checkbox" checked={funktionen.includes(k)} onChange={e => setFunktionen(e.currentTarget.checked ? [...funktionen, k] : funktionen.filter(x => x !== k))} />
          <span>{f.name}</span></label>)}
      </details>)}
    </fieldset>
    <Meldung fehler={fehler} />
    <div class="aktionen"><button class="los">{t('bestand.speichern')}</button><button type="button" class="zweit" onClick={abbrechen}>{t('allgemein.abbrechen')}</button></div>
  </form>
}

const NEUER_ORT = { name: '', art: 'drinnen', katalog_ort: '', standardgeraete: true }

export function Bestand() {
  const [d, setD] = useState(null)
  const [fehler, setFehler] = useState(null)
  const [offen, setOffen] = useState(null)
  const [ort, setOrt] = useState(NEUER_ORT)
  const [ergaenzt, setErgaenzt] = useState(null)
  const laden = () => api('/geraete').then(setD).catch(setFehler)
  useEffect(() => { laden() }, [])
  async function tun(fn) { setFehler(null); try { await fn(); await laden() } catch (e) { setFehler(e) } }
  const ortAnlegen = (ev) => { ev.preventDefault(); tun(async () => { await api('/orte', { methode: 'POST', daten: { ...ort, katalog_ort: ort.katalog_ort || null } }); setOrt(NEUER_ORT) }) }
  if (!d) return <Meldung fehler={fehler} />
  return <>
    <p class="leise">{t('bestand.hinweis')}</p>
    <Meldung fehler={fehler} />
    {d.orte.map(o => <section key={o.id} class="karte">
      <h2>{o.name} <span class="leise">· {t('ort.art.' + o.art)}{o.katalog_ort ? ' · ' + t('ort.katalog.' + o.katalog_ort) : ''}</span></h2>
      <ul class="liste">{o.geraete.map(g => <li key={g.id} class="geraet"><details class="geraet-mehr" open={offen === g.id || undefined}>
        <summary><GeraetKopf g={g} />
          {!(g.funktionen.length === 1 && g.funktionen[0].name === g.name) && <p class="leise">{g.funktionen.map(f => f.name).join(' · ') || t('bestand.keine_funktion')}</p>}</summary>
        {offen === g.id ? <GeraetFormular d={d} ort={o} g={g} fertig={() => { setOffen(null); laden() }} abbrechen={() => setOffen(null)} />
          : <div class="aktionen">
            <button class="zweit" onClick={() => setOffen(g.id)}>{t('bestand.bearbeiten')}</button>
            <button class="zweit" onClick={() => {
              const grund = g.gesperrt ? '' : prompt(t('bestand.sperrgrund'))
              if (grund !== null) tun(() => api('/geraete/' + g.id, { methode: 'PATCH', daten: g.gesperrt ? { gesperrt: false } : { gesperrt: true, sperrgrund: grund.trim().slice(0, 200) || null } }))
            }}>
              {t(g.gesperrt ? 'bestand.freigeben' : 'bestand.sperren')}</button>
            <button class="entfernen" onClick={() => confirm(t('bestand.loeschen_frage', { name: g.name })) && tun(() => api('/geraete/' + g.id, { methode: 'DELETE' }))}>{t('bestand.loeschen')}</button>
          </div>}
      </details></li>)}</ul>
      {offen === 'neu:' + o.id ? <GeraetFormular d={d} ort={o} fertig={() => { setOffen(null); laden() }} abbrechen={() => setOffen(null)} />
        : <div class="aktionen">
          <button class="zweit" onClick={() => setOffen('neu:' + o.id)}>{t('bestand.geraet_neu')}</button>
          <button class="zweit" onClick={() => tun(async () => { const { anzahl } = await api(`/orte/${o.id}/standardgeraete`, { methode: 'POST' }); setErgaenzt({ ort: o.id, n: anzahl }) })}>{t('bestand.ergaenzen')}</button>
          <button class="entfernen" onClick={() => confirm(t('bestand.ort_loeschen_frage', { name: o.name })) && tun(() => api('/orte/' + o.id, { methode: 'DELETE' }))}>{t('bestand.ort_loeschen')}</button>
        </div>}
      {ergaenzt?.ort === o.id && <Meldung ok={ergaenzt.n ? t('bestand.ergaenzt', { n: ergaenzt.n }) : t('bestand.ergaenzt_nichts')} />}
    </section>)}
    <form onSubmit={ortAnlegen} class="karte">
      <h2>{t('bestand.ort_neu')}</h2>
      <Feld label={t('bestand.ort_name')} value={ort.name} maxLength={60} required onInput={e => setOrt({ ...ort, name: e.currentTarget.value })} />
      <div class="raster">
        <Auswahl label={t('bestand.ort_art')} wert={ort.art} setzen={v => setOrt({ ...ort, art: v })} optionen={[['drinnen', t('ort.art.drinnen')], ['draussen', t('ort.art.draussen')]]} />
        <Auswahl label={t('bestand.ort_katalog')} wert={ort.katalog_ort} setzen={v => setOrt({ ...ort, katalog_ort: v })}
          optionen={[['', t('ort.katalog.keiner')], ['keller', t('ort.katalog.keller')], ['garten', t('ort.katalog.garten')]]} />
      </div>
      <p class="leise">{t('bestand.ort_katalog_hinweis')}</p>
      <label class="schalter"><input type="checkbox" checked={ort.standardgeraete} onChange={e => setOrt({ ...ort, standardgeraete: e.currentTarget.checked })} /><span>{t('bestand.ort_standard')}</span></label>
      <button class="los">{t('bestand.ort_anlegen')}</button>
    </form>
  </>
}
