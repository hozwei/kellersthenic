// Freiwilliges Profil und Messwerte (Gewicht, Umfänge …) als eigene Verläufe; auch ohne Netz, abgeglichen über speicher.js.
import { useEffect, useMemo, useRef, useState } from 'preact/hooks'
import { t } from './sprache.js'
import { Feld, Meldung, Punkt, muskelGruppe } from './teile.jsx'
import { aendern, alle, speichern, uuid7 } from './speicher.js'
import { abgleichen } from './abgleich.js'
import { begriffeLesen, indexLesen } from './offline.js'
import { useWert, useZeilen } from './training.jsx'
import { Kurve } from './kurven.jsx'
import { MeineVerbindungen } from './verbindungen.jsx'
import { messGruppe, messReihen, messSchluessel, zahlDe } from '../../gemeinsam/auswertung.js'

const LEER = { geburtsjahr: null, groesse_cm: null, erfahrung: null, bouldern: null, einschraenkungen: [], beschwerden: [], auflagen: [], notiz: null }
const zahl = (v) => (v === '' || Number.isNaN(Number(v)) ? null : Number(v))
/** Heutiges Datum in Ortszeit als JJJJ-MM-TT (toISOString wäre UTC und nach Mitternacht noch gestern). */
const heuteLokal = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}` }

const formular = (zeile) => ({ ...LEER, ...(zeile?.daten || {}) })
/** Felder des Formulars; Körperdaten-Gruppen und Höhepunkte ändern Messwerte und Rückblick einzeln (profilAendern). */
const FORM = Object.keys(LEER)
const formTeil = (d) => JSON.stringify(FORM.map(k => d?.[k] ?? null))

/** Eigene Profilzeile auf dem Gerät (oder undefined). */
const profilAufGeraet = async (ich) => (await alle('profil')).find(p => p.id === ich.id)

/**
 * Einzelne Felder des eigenen Profils ändern (auf dem Stand des Geräts, ohne das Formular zu berühren). felder: Objekt oder
 * Funktion (aktuelle Daten → Felder), damit zwei schnelle Änderungen nacheinander nichts verlieren. Fehlt die Zeile auf dem
 * Gerät (neues Gerät, nach abgelaufener Sitzung, Abgleich noch nicht fertig), erst abgleichen: sonst überschriebe ein neues,
 * leeres Profil mit späterer Gerätezeit das des Servers. Erst ohne Zeile auf dem Server entsteht ein neues Profil.
 */
export async function profilAendern(ich, felder) {
  let z = await profilAufGeraet(ich)
  if (!z && navigator.onLine !== false) { await abgleichen().catch(() => {}); z = await profilAufGeraet(ich) }
  const f = typeof felder === 'function' ? felder(z?.daten || {}) : felder
  return (z && !z.geloescht && (await aendern('profil', ich.id, f))) || speichern('profil', ich.id, { ...LEER, messwerte: [], hoehepunkte: {}, ...f })
}
/** Stand, auf dem das Formular aufbaut: Daten (daran erkennt es ungespeicherte Eingaben) und Version für den Abgleich. */
const stand = (zeile, daten = formular(zeile)) => ({ daten, version: zeile?.version ?? 0, fremd: zeile ? zeile.fremd || 0 : null })

function ProfilFormular({ ich, zeile }) {
  const [w, setWRoh] = useState(() => formular(zeile))
  const [basis, setBasisRoh] = useState(() => stand(zeile))
  // Aktueller Stand für den Effekt unten: Effekte laufen verzögert; eine Eingabe zwischen Zeichnen und Effekt ginge mit dem
  // Stand aus der Closure verloren (abgleichtest A1, gemessen in Paket E2).
  const wRef = useRef(w), basisRef = useRef(basis)
  const setW = (n) => { wRef.current = n; setWRoh(n) }
  const setBasis = (n) => { basisRef.current = n; setBasisRoh(n) }
  const ungespeichert = formTeil(w) !== formTeil(basis.daten)
  // Neue Fassung (Abgleich, eigenes Speichern bestätigt): übernehmen, solange nichts Ungespeichertes im Formular steht. Sonst
  // bleiben die Eingaben; das Speichern baut auf dem alten Stand auf, und der Server legt die andere Fassung als Konflikt ab.
  useEffect(() => {
    const jetzt = wRef.current, b = basisRef.current
    if (formTeil(jetzt) === formTeil(b.daten)) { setW(formular(zeile)); setBasis(stand(zeile)) }
    // Nur Körperdaten oder Höhepunkt haben sich geändert: neuer Stand als Grundlage, die Eingaben im Formular bleiben.
    else if (formTeil(formular(zeile)) === formTeil(b.daten)) { setBasis(stand(zeile)); setW({ ...formular(zeile), ...Object.fromEntries(FORM.map(k => [k, jetzt[k]])) }) }
  }, [zeile?.version, zeile?.fremd])
  const [ok, setOk] = useState(null)
  const [muskeln, setMuskeln] = useState([])
  const b = useWert(begriffeLesen)
  useEffect(() => { setMuskeln(b ? Object.entries(b.muskeln).sort((x, y) => x[1].localeCompare(y[1], 'de')) : []) }, [b])
  const jahr = new Date().getFullYear()
  async function sichern(ev) {
    ev.preventDefault()
    // Nur die Felder des Formulars; Körperdaten-Gruppen und Höhepunkte kommen aus dem aktuellen Stand des Geräts (sie ändern
    // Messwerte und Rückblick einzeln, auch zwischen Zeichnen und Speichern).
    const aktuell = (await profilAufGeraet(ich))?.daten || {}
    const daten = { messwerte: [], hoehepunkte: {}, ...aktuell, ...Object.fromEntries(FORM.map(k => [k, w[k]])), geburtsjahr: w.geburtsjahr ? Math.round(w.geburtsjahr) : null, notiz: w.notiz?.trim() || null }
    if (daten.geburtsjahr !== null && (daten.geburtsjahr < 1900 || daten.geburtsjahr > jahr)) daten.geburtsjahr = null
    if (daten.groesse_cm !== null && (daten.groesse_cm < 50 || daten.groesse_cm > 250)) daten.groesse_cm = null
    const z = await speichern('profil', ich.id, daten, { basis: { version: basis.version, fremd: basis.fremd } })
    setW(formular({ daten }))
    setBasis(stand(z, formular({ daten })))
    setOk(t('profil.gespeichert'))
  }
  const schalten = (m, an, feld = 'einschraenkungen') => setW({ ...w, [feld]: an ? [...w[feld], m].sort() : w[feld].filter(x => x !== m) })
  const beschwerden = b?.beschwerden ? Object.entries(b.beschwerden) : []
  return <form class="karte" onSubmit={sichern}>
    <p class="leise">{t('profil.freiwillig')}</p>
    <div class="raster">
      <Feld label={t('profil.geburtsjahr')} type="number" inputmode="numeric" min="1900" max={jahr} value={w.geburtsjahr ?? ''} onInput={e => setW({ ...w, geburtsjahr: zahl(e.currentTarget.value) })} />
      <Feld label={t('profil.groesse')} type="number" inputmode="decimal" step="0.5" min="50" max="250" value={w.groesse_cm ?? ''} onInput={e => setW({ ...w, groesse_cm: zahl(e.currentTarget.value) })} />
      <label class="feld"><span>{t('profil.erfahrung')}</span>
        <select value={w.erfahrung ?? ''} onChange={e => setW({ ...w, erfahrung: e.currentTarget.value || null })}>
          <option value="">{t('profil.keine_angabe')}</option>
          {['neu', 'etwas', 'regelmaessig', 'erfahren'].map(x => <option key={x} value={x}>{t('profil.erfahrung.' + x)}</option>)}
        </select></label>
      <label class="feld"><span>{t('profil.bouldern')}</span>
        <select value={w.bouldern === null ? '' : String(w.bouldern)} onChange={e => setW({ ...w, bouldern: e.currentTarget.value === '' ? null : e.currentTarget.value === 'true' })}>
          <option value="">{t('profil.keine_angabe')}</option><option value="true">{t('profil.ja')}</option><option value="false">{t('profil.nein')}</option>
        </select></label>
    </div>
    <h3>{t('profil.beruecksichtigen')}</h3>
    <details class="beschwerden">
      <summary>{t('profil.beschwerden', { n: w.beschwerden.length })}</summary>
      <p class="leise">{t('profil.beschwerden_hinweis')}</p>
      <div class="raster">{beschwerden.map(([k, x]) => <label key={k} class="schalter">
        <input type="checkbox" data-beschwerde={k} checked={w.beschwerden.includes(k)} onChange={e => schalten(k, e.currentTarget.checked, 'beschwerden')} /><span>{x.beschwerde} <span class="leise klein">({x.region})</span></span></label>)}</div>
    </details>
    <details class="auflagen">
      <summary>{t('profil.auflagen', { n: w.auflagen.length })}</summary>
      <p class="leise">{t('profil.auflagen_hinweis')}</p>
      {!w.auflagen.length && <p class="leise">{t('profil.auflagen_keine')}</p>}
      {w.auflagen.map(k => <label key={k} class="schalter"><input type="checkbox" data-auflage={k} checked onChange={e => schalten(k, e.currentTarget.checked, 'auflagen')} /><span>{b?.auflagen?.[k] || k}</span></label>)}
    </details>
    <details>
      <summary>{t('profil.einschraenkungen', { n: w.einschraenkungen.length })}</summary>
      <p class="leise">{t('profil.einschraenkungen_hinweis')}</p>
      {!muskeln.length && <p class="leise">{t('training.katalog_fehlt')}</p>}
      <div class="raster">{muskeln.map(([k, name]) => <label key={k} class="schalter">
        <input type="checkbox" checked={w.einschraenkungen.includes(k)} onChange={e => schalten(k, e.currentTarget.checked)} /><Punkt gruppe={muskelGruppe(k)} /><span>{name}</span></label>)}</div>
    </details>
    <p class="leise verweise" data-verweise><a href="#test">{t('profil.verweis_tests')}</a> · <a href="#ausgeblendet">{t('profil.verweis_ausgeblendet')}</a></p>
    <label class="feld"><span>{t('profil.notiz')}</span>
      <textarea rows={3} maxLength={2000} value={w.notiz ?? ''} onInput={e => setW({ ...w, notiz: e.currentTarget.value })} /></label>
    <Meldung ok={ok} />
    <button class="los">{t('profil.speichern')}</button>
  </form>
}

/** Gruppen der Körperdaten und ihre Messarten (07_Entwicklung §4: Gewicht und Umfang getrennt, ab Werk verborgen). */
const GRUPPEN = ['gewicht', 'umfang', 'weitere']
const STANDARD_ARTEN = { gewicht: 'kg', umfang: 'cm', koerperfett: '%', ruhepuls: 'bpm' }
const zone = () => { try { return Intl.DateTimeFormat().resolvedOptions().timeZone || 'Europe/Berlin' } catch { return 'Europe/Berlin' } }
const datumDe = (iso) => new Date(iso).toLocaleDateString('de-DE')
const tagAus = (iso) => { const d = new Date(iso); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}` }
/** Zeitpunkt zu einem Tag: heute die aktuelle Zeit, sonst 12 Uhr Ortszeit (bleibt in jeder Zone derselbe Kalendertag). */
const zeitAus = (tag) => (tag === heuteLokal() ? new Date().toISOString() : new Date(tag + 'T12:00:00').toISOString())
/** Name einer Messreihe: Art, eigene Stelle, Seite. */
export const messName = (d) => [t('messwert.art.' + d.art), d.stelle, d.seite ? t('messwert.seite.' + d.seite) : null].filter(Boolean).join(' · ')
const wertLesen = (v) => { const x = zahl(String(v).replace(',', '.')); return x === null || x < 0 || x >= 100000 ? null : Math.round(x * 100) / 100 }
const stelleLesen = (v) => String(v || '').replace(/\s+/g, ' ').trim().slice(0, 60) || null

/** Felder Stelle, Seite und Bedingung (Eintragen und Korrigieren). */
function Zusatzfelder({ w, setW, umfang, stellen, bedingungen, id }) {
  return <>
    {umfang && <Feld label={t('messwert.stelle')} value={w.stelle} maxLength={60} required list={id + '-stellen'} placeholder={t('messwert.stelle_platz')} onInput={e => setW({ ...w, stelle: e.currentTarget.value })} />}
    {umfang && <datalist id={id + '-stellen'}>{stellen.map(x => <option key={x} value={x} />)}</datalist>}
    {umfang && <label class="feld"><span>{t('messwert.seite')}</span><select value={w.seite} onChange={e => setW({ ...w, seite: e.currentTarget.value })}>
      <option value="">{t('messwert.seite.keine')}</option><option value="links">{t('messwert.seite.links')}</option><option value="rechts">{t('messwert.seite.rechts')}</option></select></label>}
    <Feld label={t('messwert.bedingung')} value={w.bedingung} maxLength={120} list={id + '-bedingungen'} placeholder={t('messwert.bedingung_platz')} onInput={e => setW({ ...w, bedingung: e.currentTarget.value })} />
    <datalist id={id + '-bedingungen'}>{bedingungen.map(x => <option key={x} value={x} />)}</datalist>
  </>
}

/** Ein Eintrag mit Korrigieren, Ausblenden bzw. Einblenden und Löschen. */
function Eintrag({ z, stellen, bedingungen }) {
  const d = z.daten
  const [bearbeiten, setBearbeiten] = useState(null)
  const [fehler, setFehler] = useState(null)
  async function sichern(ev) {
    ev.preventDefault(); setFehler(null)
    const wert = wertLesen(bearbeiten.wert)
    if (wert === null) return setFehler({ status: 400, message: t('messwert.ungueltig') })
    const umfang = d.art === 'umfang'
    const stelle = umfang ? stelleLesen(bearbeiten.stelle) : null
    if (umfang && !stelle) return setFehler({ status: 400, message: t('messwert.stelle_fehlt') })
    const tag = bearbeiten.tag === tagAus(d.gemessen_am) ? null : bearbeiten.tag
    await aendern('messwert', z.id, { wert, stelle, seite: umfang ? bearbeiten.seite || null : null, bedingung: bearbeiten.bedingung.trim() || null, ...(tag ? { gemessen_am: zeitAus(tag) } : {}) })
    setBearbeiten(null)
  }
  const wer = t('messwert.eintrag_name', { am: datumDe(d.gemessen_am), wert: zahlDe(d.wert), einheit: d.einheit })
  if (bearbeiten) return <li class="unterkarte"><form onSubmit={sichern} data-korrektur={z.id} aria-label={t('messwert.korrigieren_titel', { wer })}
    ref={f => { if (f && !f.dataset.fokus) { f.dataset.fokus = '1'; f.querySelector('input')?.focus() } }}>
    <div class="raster">
      <Feld label={t('messwert.wert', { einheit: d.einheit })} inputmode="decimal" value={bearbeiten.wert} required onInput={e => setBearbeiten({ ...bearbeiten, wert: e.currentTarget.value })} />
      <Feld label={t('messwert.tag')} type="date" value={bearbeiten.tag} max={heuteLokal()} required onInput={e => setBearbeiten({ ...bearbeiten, tag: e.currentTarget.value })} />
      <Zusatzfelder w={bearbeiten} setW={setBearbeiten} umfang={d.art === 'umfang'} stellen={stellen} bedingungen={bedingungen} id={'k' + z.id} />
    </div>
    <Meldung fehler={fehler} />
    <div class="aktionen"><button class="los klein">{t('messwert.korrektur_speichern')}</button><button type="button" class="zweit klein" onClick={() => setBearbeiten(null)}>{t('messwert.abbrechen')}</button></div>
  </form></li>
  return <li class="zeile" data-messwert={z.id}>
    <span>{datumDe(d.gemessen_am)}{d.bedingung ? <span class="leise klein"> · {d.bedingung}</span> : null}</span><strong>{zahlDe(d.wert)} {d.einheit}</strong>
    <span class="aktionen-klein">
      {!d.ausgeblendet && <button type="button" class="zweit klein" aria-label={t('messwert.korrigieren_titel', { wer })} onClick={() => setBearbeiten({ wert: zahlDe(d.wert), tag: tagAus(d.gemessen_am), stelle: d.stelle || '', seite: d.seite || '', bedingung: d.bedingung || '' })}>{t('messwert.korrigieren')}</button>}
      <button type="button" class="zweit klein" aria-label={t(d.ausgeblendet ? 'messwert.einblenden_titel' : 'messwert.ausblenden_titel', { wer })} onClick={() => aendern('messwert', z.id, { ausgeblendet: !d.ausgeblendet })}>{t(d.ausgeblendet ? 'messwert.einblenden' : 'messwert.ausblenden')}</button>
      <button type="button" class="entfernen klein" onClick={() => confirm(t('messwert.loeschen_frage')) && speichern('messwert', z.id, null, { loeschen: true })} aria-label={t('messwert.loeschen_titel', { wer })}>×</button>
    </span>
  </li>
}

/** Eine vergleichbare Reihe (gleiche Art, Stelle und Seite): Ausgangswert oder Veränderung, Kurve, Einträge, Ausgeblendete. */
function Reihe({ schluessel, eintraege, reihe, stellen, bedingungen }) {
  const [alle, setAlle] = useState(false)
  const sichtbar = eintraege.filter(z => !z.daten.ausgeblendet)
  const versteckt = eintraege.filter(z => z.daten.ausgeblendet)
  const kopf = eintraege[0].daten
  const r = reihe
  return <section class="karte" data-reihe={schluessel}>
    <h3>{messName({ ...kopf, stelle: r?.stelle ?? kopf.stelle })}</h3>
    {r?.ausgangswert && <p class="leise" data-ausgangswert>{t('messwert.ausgangswert', { wert: zahlDe(r.punkte[0].wert), einheit: r.einheit, am: datumDe(r.punkte[0].zeit) })}</p>}
    {r && !r.ausgangswert && <p class="leise">{t('messwert.seit_erstem', { diff: (r.veraenderung > 0 ? '+' : '') + zahlDe(r.veraenderung), einheit: r.einheit, am: datumDe(r.punkte[0].zeit) })}</p>}
    {r?.bedingung_abweichend && <p class="leise klein">{t('messwert.bedingung_abweichend')}</p>}
    {!r && <p class="leise">{t('messwert.alle_ausgeblendet')}</p>}
    {r && r.punkte.length > 1 && <Kurve einheit={r.einheit} reihen={[{ name: messName(r), punkte: r.punkte.map(p => ({ zeit: p.zeit, wert: p.wert })) }]} />}
    <ul class="liste">{(alle ? sichtbar : sichtbar.slice(0, 12)).map(z => <Eintrag key={z.id} z={z} stellen={stellen} bedingungen={bedingungen} />)}</ul>
    {sichtbar.length > 12 && <button type="button" class="zweit klein" onClick={() => setAlle(!alle)}>{alle ? t('messwert.weniger') : t('messwert.alle', { n: sichtbar.length })}</button>}
    {versteckt.length > 0 && <details class="ausgeblendet"><summary>{t('messwert.ausgeblendet', { n: versteckt.length })}</summary>
      <p class="leise klein">{t('messwert.ausgeblendet_hinweis')}</p>
      <ul class="liste">{versteckt.map(z => <Eintrag key={z.id} z={z} stellen={stellen} bedingungen={bedingungen} />)}</ul></details>}
  </section>
}

function Messwerte({ ich, profil }) {
  const zeilen = useZeilen('messwert')
  const [arten, setArten] = useState(STANDARD_ARTEN)
  const [neu, setNeu] = useState({ art: '', wert: '', tag: heuteLokal(), stelle: '', seite: '', bedingung: '' })
  const [fehler, setFehler] = useState(null)
  const ix = useWert(indexLesen)
  useEffect(() => { if (ix?.messarten) setArten(ix.messarten) }, [ix])
  const an = profil?.daten?.messwerte || []
  const wahl = Object.keys(arten).filter(a => an.includes(messGruppe(a)))
  const art = wahl.includes(neu.art) ? neu.art : wahl[0]
  const d = useMemo(() => {
    const alle = (zeilen || []).slice().sort((a, b) => (a.daten.gemessen_am < b.daten.gemessen_am ? 1 : -1))
    const jeReihe = new Map()
    let verborgen = 0
    for (const z of alle) {
      if (!an.includes(messGruppe(z.daten.art))) { verborgen++; continue }
      const k = messSchluessel(z.daten)
      if (!jeReihe.has(k)) jeReihe.set(k, [])
      jeReihe.get(k).push(z)
    }
    const reihen = new Map(messReihen({ messwert: alle }, { zone: zone(), gruppen: an }).map(r => [r.schluessel, r]))
    // Vorschläge: eigene Stellen und Bedingungen zuerst, dann die üblichen Messstellen
    const stellen = [...new Set([...alle.map(z => z.daten.stelle).filter(Boolean), ...t('messwert.stellen').split(',').map(x => x.trim())])]
    const bedingungen = [...new Set(alle.map(z => z.daten.bedingung).filter(Boolean))].slice(0, 20)
    return { jeReihe, reihen, verborgen, stellen, bedingungen }
  }, [zeilen, an.join()])
  async function eintragen(ev) {
    ev.preventDefault(); setFehler(null)
    const wert = wertLesen(neu.wert)
    if (wert === null) return setFehler({ status: 400, message: t('messwert.ungueltig') })
    const umfang = art === 'umfang'
    const stelle = umfang ? stelleLesen(neu.stelle) : null
    if (umfang && !stelle) return setFehler({ status: 400, message: t('messwert.stelle_fehlt') })
    await speichern('messwert', uuid7(), { art, wert, einheit: arten[art], gemessen_am: zeitAus(neu.tag), notiz: null,
      stelle, seite: umfang ? neu.seite || null : null, bedingung: neu.bedingung.trim() || null, ausgeblendet: false })
    setNeu(x => ({ ...x, wert: '' }))
  }
  return <>
    <h2 class="abschnitt">{t('messwert.titel')}</h2>
    <section class="karte">
      <p class="leise">{t('messwert.freiwillig')}</p>
      <fieldset class="gruppe"><legend>{t('messwert.gruppen')}</legend>
        <div class="raster">{GRUPPEN.map(g => <label key={g} class="schalter"><input type="checkbox" data-messgruppe={g} checked={an.includes(g)}
          onChange={e => { const ein = e.currentTarget.checked; profilAendern(ich, d => { const jetzt = d.messwerte || []; return { messwerte: ein ? GRUPPEN.filter(x => x === g || jetzt.includes(x)) : jetzt.filter(x => x !== g) } }) }} />
          <span>{t('messwert.gruppe.' + g)}</span></label>)}</div></fieldset>
      {d.verborgen > 0 && <p class="leise klein">{t('messwert.verborgen', { n: d.verborgen })}</p>}
    </section>
    {wahl.length > 0 && <form class="karte" onSubmit={eintragen}>
      <p class="leise">{t('messwert.hinweis')}</p>
      <div class="raster">
        <label class="feld"><span>{t('messwert.art')}</span>
          <select value={art} onChange={e => setNeu({ ...neu, art: e.currentTarget.value })}>
            {wahl.map(a => <option key={a} value={a}>{t('messwert.art.' + a)}</option>)}</select></label>
        <Feld label={t('messwert.wert', { einheit: arten[art] })} inputmode="decimal" value={neu.wert} onInput={e => setNeu({ ...neu, wert: e.currentTarget.value })} required />
        <Feld label={t('messwert.tag')} type="date" value={neu.tag} max={heuteLokal()} onInput={e => setNeu({ ...neu, tag: e.currentTarget.value })} required />
        <Zusatzfelder w={neu} setW={setNeu} umfang={art === 'umfang'} stellen={d.stellen} bedingungen={d.bedingungen} id="neu" />
      </div>
      <Meldung fehler={fehler} />
      <button class="los">{t('messwert.eintragen')}</button>
    </form>}
    {[...d.jeReihe].map(([k, liste]) => <Reihe key={k} schluessel={k} eintraege={liste} reihe={d.reihen.get(k)} stellen={d.stellen} bedingungen={d.bedingungen} />)}
  </>
}

export function Profil({ ich }) {
  const profile = useZeilen('profil')
  if (!profile) return <p>{t('allgemein.laedt')}</p>
  const zeile = profile.find(p => p.id === ich.id)
  return <>
    <p class="meldung hinweis-admin">{t('konto.sichtbar')}</p>
    <MeineVerbindungen />
    <ProfilFormular ich={ich} zeile={zeile} />
    <Messwerte ich={ich} profil={zeile} />
  </>
}
