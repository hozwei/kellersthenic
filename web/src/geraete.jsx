// Meine Geräte je Ort (persönliche Auswahl) und der Gerätebestand der Installation (Admins).
import { useEffect, useState } from 'preact/hooks'
import { api, ohneServer } from './api.js'
import { t } from './sprache.js'
import { metaLesen, metaSchreiben } from './speicher.js'
import { uebersichtLesen } from './offline.js'
import { mitOffenerWahl, offeneWahl, waehlen, wahlEreignisse, wahlSenden } from './geraetewahl.js'
import { useWert } from './bestand.js'
import { Abschnitt, Blatt, Buehne, Posten, Seite, Wahl, fest, fragen, melden, useAbgleich, useEinmal } from './seite.jsx'
import { Auswahl, Feld, Meldung } from './teile.jsx'
import { OHNE_FILTER, filterLesen, filterMerken } from './uebungsfilter.jsx'
import { anzahl } from './worte.js'
import { ALLTAGSHILFEN } from '../../gemeinsam/coach/alltag.js'

// Die Meldung hängt nicht an der Seite: Wer „Fertig“ getippt hat, erfährt auch woanders, dass der Server die Auswahl noch nicht hat.
wahlEreignisse.addEventListener('neu', (e) => { const { fehler } = /** @type {CustomEvent} */ (e).detail; if (fehler) melden(ohneServer(fehler) ? t('geraete.wartet') : fehler.message) })

/**
 * Geräte aller Orte mit der eigenen Auswahl: sofort der zuletzt gesehene Stand vom Gerät, dann der vom Server, immer mit der noch offenen Auswahl.
 * Ergebnis {d, fehler, setzen(d)}; d = {orte: [{id, name, art, geraete}], funktionen, typen} wie GET /geraete.
 */
export function useGeraete() {
  const [x, setX] = useState({ d: null, fehler: null, frisch: false }), [, zeichnen] = useState(0)
  const zeigen = (d) => setX({ d, fehler: null, frisch: true }), setzen = (d) => { metaSchreiben('geraete', d).catch(() => {}); zeigen(d) }
  useEffect(() => {
    let da = true
    metaLesen('geraete').then(alt => { if (da && alt) setX(v => (v.frisch ? v : { ...v, d: alt })) }).catch(() => {})
    // Die Antwort auf eine Auswahl ist neuer als eine Abfrage, die schon unterwegs war.
    let ueberholt = false
    api('/geraete').then(d => { if (da && !ueberholt) setzen(d) }).catch(fehler => { if (da) setX(v => ({ ...v, fehler })) })
    const neu = (e) => { const { d } = e.detail; if (d) { ueberholt = true; zeigen(d) } else zeichnen(n => n + 1) }
    wahlEreignisse.addEventListener('neu', neu)
    return () => { da = false; wahlEreignisse.removeEventListener('neu', neu) }
  }, [])
  return { ...x, d: mitOffenerWahl(x.d), setzen }
}
const nutzbar = (o) => o.geraete.filter(g => !g.gesperrt && g.funktionen.length)
const an = (f) => !!f.gewaehlt
/** {n: gewählte Geräte, von: wählbare Geräte} eines Orts. */
export const geraeteZahl = (o) => ({ n: nutzbar(o).filter(g => g.funktionen.some(an)).length, von: nutzbar(o).length })
const angaben = (g) => fest([g.hersteller, g.modell].filter(Boolean).join(' '))

/** Geräte je Bereich in der Reihenfolge der Bereiche; der Bereich eines Geräts ist der seiner ersten Funktion im Verzeichnis. */
function gruppen(geraete, funktionen) {
  const folge = [...new Set(Object.values(funktionen).map(f => f.bereich))].filter(b => b !== 'koerper').concat('koerper')
  const von = (g) => funktionen[Object.keys(funktionen).find(k => g.funktionen.some(f => f.funktion === k))]?.bereich || 'weitere'
  return folge.map(b => /** @type {const} */ ([b, geraete.filter(g => von(g) === b)])).filter(([, l]) => l.length)
}
const zuUebungen = (funktion) => filterMerken({ ...filterLesen(), ...OHNE_FILTER, liste: 'alle', status: 'alle', q: '', funktion })

/** Stand der eigenen Auswahl für die Bühne: 'gesichert', 'offen' (nicht angekommen, die App versucht es wieder) oder null. */
function useWahlStand() {
  const [stand, setStand] = useState(() => (offeneWahl().size ? 'offen' : null))
  useEffect(() => {
    const f = (e) => { const { d, fehler } = e.detail; setStand(d ? 'gesichert' : fehler && offeneWahl().size ? 'offen' : null) }
    wahlEreignisse.addEventListener('neu', f)
    wahlSenden({ leise: true })
    return () => { wahlEreignisse.removeEventListener('neu', f); wahlSenden() }
  }, [])
  return stand
}

export function MeineGeraete({ ort }) {
  const { d, fehler } = useGeraete(), { ohneNetz } = useAbgleich(), stand = useWahlStand(), uebersicht = useWert(uebersichtLesen)
  const o = d?.orte.find(x => x.id === ort) ?? (d?.orte.length === 1 ? d.orte[0] : null)
  const kopf = { titel: o?.name ?? t('nav.geraete'), bereich: 'profil', zurueck: o && d.orte.length > 1 && !ort ? 'geraete' : 'mehr' }
  if (!d) return <Seite {...kopf}>{fehler ? <div class="weiteres"><Meldung fehler={fehler} /></div> : <p class="laden" role="status">{t('allgemein.laedt')}</p>}</Seite>
  if (!o) return <Seite {...kopf}>
    <Buehne><h1 class="ansage ansage-lang">{t(d.orte.length ? 'geraete.frage' : 'geraete.keine_orte')}</h1><p class="leise buehne-fuss">{t(d.orte.length ? 'geraete.hinweis' : 'geraete.kein_bestand')}</p></Buehne>
    <div class="weiteres"><ul class="posten">{d.orte.map(x => { const z = geraeteZahl(x); return <Posten key={x.id} href={'#geraete/' + x.id} titel={x.name} zusatz={t('ort.art.' + x.art)} angabe={t('geraete.zahl', z)} /> })}</ul></div></Seite>
  const alle = nutzbar(o).flatMap(g => g.funktionen), z = geraeteZahl(o), nurLesen = ohneNetz || (fehler && ohneServer(fehler))
  // Einstieg „Nur mit dem eigenen Körper und Alltagshilfen“ (02_Geraeteprofil): an allen Orten nur Wand, Stufe, stabile Kante.
  const nurKoerper = async () => {
    if (!await fragen({ titel: t('alltag.geraete.nur_koerper'), text: t('alltag.geraete.nur_koerper_frage'), ja: t('geraete.nur_koerper_ja') })) return
    const alleF = d.orte.flatMap(nutzbar).flatMap(g => g.funktionen), hilfe = (f) => ALLTAGSHILFEN.includes(f.funktion)
    waehlen(alleF.filter(hilfe).map(f => f.id), true); waehlen(alleF.filter(f => !hilfe(f)).map(f => f.id), false)
  }
  const je = new Map()
  for (const u of uebersicht?.uebungen || []) for (const f of u.funktionen || []) je.set(f, (je.get(f) || 0) + 1)
  const haken = (f, inhalt) => <label class="schalter"><input type="checkbox" data-funktion={f.funktion} checked={an(f)} disabled={nurLesen} onChange={e => waehlen([f.id], e.currentTarget.checked)} /><span>{inhalt}</span></label>
  const dahin = (f) => je.get(f.funktion) > 0 && <a class="textknopf" href="#uebungen" onClick={() => zuUebungen(f.funktion)}>{anzahl('geraete.uebungen', je.get(f.funktion))}</a>
  return <Seite {...kopf}>
    <Buehne><h1 class="frage">{t('geraete.hier')}</h1><p class="riesig riesig-klein" aria-live="polite">{z.n}<small>{t('geraete.von', { von: z.von })}</small></p>
      <p class="leise buehne-fuss">{t(stand === 'offen' ? 'geraete.offen' : nurLesen ? 'geraete.nur_ansehen' : stand === 'gesichert' ? 'geraete.gesichert' : 'geraete.hinweis')}</p></Buehne>
    <div class="weiteres">
      <div class="paar paar-gleich"><button type="button" class="nebenknopf" disabled={nurLesen} data-alle onClick={() => waehlen(alle.map(f => f.id), true)}>{t('geraete.alle')}</button>
        <button type="button" class="nebenknopf" disabled={nurLesen} data-keine onClick={() => waehlen(alle.map(f => f.id), false)}>{t('geraete.keine')}</button></div>
      {gruppen(o.geraete, d.funktionen).map(([bereich, geraete]) => <Abschnitt key={bereich} titel={t('bereich.' + bereich)}><ul class="eintraege geraete">{geraete.map(g => <li key={g.id} data-geraet={g.id}>
        {g.gesperrt ? <span>{g.name}<small>{t('geraete.gesperrt')}{g.sperrgrund ? ': ' + g.sperrgrund : ''}</small></span>
          : g.funktionen.length === 1 ? <>{haken(g.funktionen[0], <>{g.name}{angaben(g) && <small>{angaben(g)}</small>}</>)}{dahin(g.funktionen[0])}</>
            : <div class="geraet-mehrere"><p>{g.name}{angaben(g) && <small>{angaben(g)}</small>}</p>{g.funktionen.map(f => <div key={f.id}>{haken(f, f.name)}{dahin(f)}</div>)}</div>}</li>)}</ul></Abschnitt>)}
      <Abschnitt titel={t('geraete.anders')}><p class="leise klein">{t('geraete.nur_heute')}</p>
        <ul class="posten"><Posten tun={nurKoerper} titel={t('alltag.geraete.nur_koerper')} zusatz={t('alltag.geraete.nur_koerper_text')} data-nur-koerper />
          {d.orte.filter(x => x !== o).map(x => <Posten key={x.id} href={'#geraete/' + x.id} titel={x.name} angabe={t('geraete.zahl', geraeteZahl(x))} />)}</ul></Abschnitt>
    </div>
    <div class="daumen"><a class="hauptknopf" href="#mehr">{t('allgemein.fertig')}</a></div>
  </Seite>
}

// ---- Gerätebestand der Installation (Admins) ----
const LEER = { typ: 'kurzhanteln', name: '', hersteller: '', modell: '', link: '', beschreibung: '' }
function GeraetBlatt({ d, ort, g, laden, zu }) {
  const [w, setW] = useState(g ? { ...LEER, ...Object.fromEntries(Object.entries(g).map(([k, v]) => [k, v ?? ''])) } : { ...LEER, name: d.typen.kurzhanteln.name })
  const [funktionen, setFunktionen] = useState(g ? g.funktionen.map(f => f.funktion) : d.typen.kurzhanteln.funktionen)
  const [auf, setAuf] = useState(funktionen) // Gruppen dieser Funktionen sind aufgeklappt; die letzte abzuwählen klappt keine zu
  const [fehler, setFehler] = useState(null)
  const [tun, laeuft] = useEinmal()
  const an = (feld) => (e) => setW({ ...w, [feld]: e.currentTarget.value }), leer = (s) => s.trim() || null
  const typ = (v) => { setW({ ...w, typ: v, name: !w.name || w.name === d.typen[w.typ]?.name ? d.typen[v].name : w.name }); if (!g) { setFunktionen(d.typen[v].funktionen); setAuf(d.typen[v].funktionen) } }
  const senden = (fn, schliessen) => tun(async () => { setFehler(null); try { await fn(); await laden(); schliessen() } catch (e) { setFehler(e) } })
  const sichern = () => {
    const daten = { name: w.name.trim(), hersteller: leer(w.hersteller), modell: leer(w.modell), link: leer(w.link), beschreibung: leer(w.beschreibung), funktionen }
    return g ? api('/geraete/' + g.id, { methode: 'PATCH', daten }) : api('/geraete', { methode: 'POST', daten: { ...daten, ort_id: ort.id, typ: w.typ } })
  }
  const bereiche = [...new Set(Object.values(d.funktionen).map(f => f.bereich))]
  return <Blatt titel={g ? g.name : t('bestand.geraet_neu')} zu={zu} fuss={(schliessen) => <>
    <Meldung fehler={fehler} />
    <button type="button" class="hauptknopf" data-geraet-sichern aria-busy={laeuft || undefined} onClick={e => { const f = e.currentTarget.closest('dialog').querySelector('form'); if (f.reportValidity()) senden(sichern, schliessen) }}>{t('bestand.speichern')}</button>
    {g && <button type="button" class="stillknopf gefahr" data-geraet-weg onClick={async () => { if (await fragen({ titel: t('bestand.loeschen_titel', { name: g.name }), text: t('bestand.loeschen_text'), ja: t('bestand.loeschen'), gefahr: true })) senden(() => api('/geraete/' + g.id, { methode: 'DELETE' }), schliessen) }}>{t('bestand.loeschen')}</button>}</>}>
    {(schliessen) => <><form class="weiteres-eng" onSubmit={e => { e.preventDefault(); senden(sichern, schliessen) }}>
      {!g && <Auswahl label={t('bestand.typ')} wert={w.typ} setzen={typ} optionen={Object.entries(d.typen).map(([k, v]) => [k, v.name])} />}
      <Feld label={t('bestand.name')} value={w.name} maxLength={80} required onInput={an('name')} />
      <div class="felder"><Feld label={t('bestand.hersteller')} value={w.hersteller} maxLength={80} onInput={an('hersteller')} /><Feld label={t('bestand.modell')} value={w.modell} maxLength={80} onInput={an('modell')} /></div>
      <Feld label={t('bestand.link')} type="url" pattern="https://.+" value={w.link} maxLength={500} onInput={an('link')} />
      <label class="feld"><span>{t('bestand.beschreibung')}</span><textarea rows={2} maxLength={2000} value={w.beschreibung} onInput={an('beschreibung')} /></label>
      <div class="gruppe-eng"><h3>{t('bestand.funktionen')}</h3>
        {bereiche.map(b => <details key={b} open={Object.entries(d.funktionen).some(([k, f]) => f.bereich === b && auf.includes(k))}><summary>{t('bereich.' + b)}</summary>
          <div class="auf-inhalt schalter-liste">{Object.entries(d.funktionen).filter(([, f]) => f.bereich === b).map(([k, f]) => <label key={k} class="schalter">
            <input type="checkbox" checked={funktionen.includes(k)} onChange={e => setFunktionen(e.currentTarget.checked ? [...funktionen, k] : funktionen.filter(x => x !== k))} /><span>{f.name}</span></label>)}</div></details>)}</div>
    </form>
    {g && <Sperre g={g} senden={(daten) => senden(() => api('/geraete/' + g.id, { methode: 'PATCH', daten }), schliessen)} />}</>}
  </Blatt>
}
/** Gerät für alle sperren (mit Grund, den nur Admins sehen) oder wieder freigeben. */
function Sperre({ g, senden }) {
  const [grund, setGrund] = useState('')
  return <div class="gruppe-eng"><h3>{t(g.gesperrt ? 'bestand.gesperrt' : 'bestand.sperren_titel')}</h3>
    {g.gesperrt ? <>{g.sperrgrund && <p>{g.sperrgrund}</p>}<button type="button" class="nebenknopf" data-freigeben onClick={() => senden({ gesperrt: false })}>{t('bestand.freigeben')}</button></>
      : <><Feld label={t('bestand.sperrgrund')} value={grund} maxLength={200} onInput={e => setGrund(e.currentTarget.value)} /><button type="button" class="nebenknopf" data-sperren onClick={() => senden({ gesperrt: true, sperrgrund: grund.trim() || null })}>{t('bestand.sperren')}</button></>}</div>
}
/** Ort anlegen oder ändern. */
function OrtBlatt({ o, laden, zu }) {
  const [w, setW] = useState(o ? { name: o.name, art: o.art, katalog_ort: o.katalog_ort || '' } : { name: '', art: 'drinnen', katalog_ort: '', standardgeraete: true })
  const [fehler, setFehler] = useState(null)
  const [tun, laeuft] = useEinmal()
  const senden = (fn, schliessen) => tun(async () => { setFehler(null); try { await fn(); await laden(); schliessen() } catch (e) { setFehler(e) } })
  const sichern = (schliessen) => w.name.trim() ? senden(() => api('/orte' + (o ? '/' + o.id : ''), { methode: o ? 'PATCH' : 'POST', daten: { ...w, name: w.name.trim(), katalog_ort: w.katalog_ort || null } }), schliessen) : setFehler({ message: t('bestand.ort_name_fehlt') })
  return <Blatt titel={o ? o.name : t('bestand.ort_neu')} zu={zu} fuss={(schliessen) => <><Meldung fehler={fehler} />
    <button type="button" class="hauptknopf" data-ort-sichern aria-busy={laeuft || undefined} onClick={() => sichern(schliessen)}>{t(o ? 'allgemein.speichern' : 'bestand.ort_anlegen')}</button>
    {o && <button type="button" class="stillknopf gefahr" onClick={async () => { if (await fragen({ titel: t('bestand.ort_loeschen_frage', { name: o.name }), text: t('bestand.ort_loeschen_text'), ja: t('bestand.ort_loeschen'), gefahr: true })) senden(() => api('/orte/' + o.id, { methode: 'DELETE' }), schliessen) }}>{t('bestand.ort_loeschen')}</button>}</>}>
    <Feld label={t('bestand.ort_name')} value={w.name} maxLength={60} onInput={e => setW({ ...w, name: e.currentTarget.value })} />
    <Wahl name="lage" legende={t('bestand.ort_art')} werte={['drinnen', 'draussen'].map(x => [x, t('ort.art.' + x)])} wert={w.art} setzen={art => setW({ ...w, art })} />
    <Auswahl label={t('bestand.ort_katalog')} wert={w.katalog_ort} setzen={v => setW({ ...w, katalog_ort: v })} optionen={[['', t('ort.katalog.keiner')], ['keller', t('ort.katalog.keller')], ['garten', t('ort.katalog.garten')]]} />
    <p class="leise klein">{t('bestand.ort_katalog_hinweis')}</p>
    {!o && <label class="schalter"><input type="checkbox" checked={w.standardgeraete} onChange={e => setW({ ...w, standardgeraete: e.currentTarget.checked })} /><span>{t('bestand.ort_standard')}</span></label>}
  </Blatt>
}

export function Bestand() {
  const { d, fehler, setzen } = useGeraete()
  const [blatt, setBlatt] = useState(null) // {art: 'geraet' | 'ort', ort, g}
  const [nicht, setNicht] = useState(null)
  const [tun] = useEinmal()
  const laden = async () => setzen(await api('/geraete')), zu = () => setBlatt(null)
  const kopf = { titel: t('nav.bestand'), bereich: 'profil', zurueck: 'mehr' }
  if (!d) return <Seite {...kopf}>{fehler ? <div class="weiteres"><Meldung fehler={fehler} /></div> : <p class="laden" role="status">{t('allgemein.laedt')}</p>}</Seite>
  const ergaenzen = (o) => tun(async () => { setNicht(null); try { const { anzahl: n } = await api(`/orte/${o.id}/standardgeraete`, { methode: 'POST' }); await laden(); melden(n ? t('bestand.ergaenzt', { n }) : t('bestand.ergaenzt_nichts')) } catch (e) { setNicht(e) } })
  return <Seite {...kopf}>
    <Buehne><h1 class="ansage">{t('bestand.frage')}</h1><p class="leise buehne-fuss">{t('bestand.hinweis')}</p></Buehne>
    <div class="weiteres"><Meldung fehler={nicht} />
      {d.orte.map(o => <Abschnitt key={o.id} titel={o.name} unter={[t('ort.art.' + o.art), o.katalog_ort && t('ort.katalog.' + o.katalog_ort)].filter(Boolean).join(' · ')}><ul class="posten">
        {o.geraete.map(g => <Posten key={g.id} data-geraet={g.id} titel={g.name} tun={() => setBlatt({ art: 'geraet', ort: o, g })} zusatz={[angaben(g), g.funktionen.length === 1 && g.funktionen[0].name === g.name ? '' : g.funktionen.map(f => f.name).join(', ') || t('bestand.keine_funktion')].filter(Boolean).join(' · ') || null} angabe={g.gesperrt ? t('bestand.gesperrt') : null} />)}
        <Posten tun={() => setBlatt({ art: 'geraet', ort: o })} titel={t('bestand.geraet_neu')} symbol="plus" data-geraet-neu={o.id} />
        <Posten tun={() => ergaenzen(o)} titel={t('bestand.ergaenzen')} symbol={null} data-ergaenzen={o.id} />
        <Posten tun={() => setBlatt({ art: 'ort', o })} titel={t('bestand.ort_aendern')} symbol="stift" data-ort={o.id} /></ul></Abschnitt>)}
      <ul class="posten"><Posten tun={() => setBlatt({ art: 'ort' })} titel={t('bestand.ort_neu')} symbol="plus" data-ort-neu /></ul>
    </div>
    {blatt?.art === 'geraet' && <GeraetBlatt d={d} ort={blatt.ort} g={blatt.g} laden={laden} zu={zu} />}
    {blatt?.art === 'ort' && <OrtBlatt o={blatt.o} laden={laden} zu={zu} />}
  </Seite>
}
