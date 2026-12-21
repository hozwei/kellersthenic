// Auswertung (Anforderungen A7, A10): Rückblick und Verlaufskurven aus den Daten auf dem Gerät (auch ohne Netz) und der
// Export als CSV (ZIP) oder PDF vom Server. Körperdaten erscheinen in Kurven und PDF nur auf Wunsch (07_Jahresrueckblick).
import { useEffect, useMemo, useState } from 'preact/hooks'
import { api, ApiFehler } from './api.js'
import { t } from './sprache.js'
import { Meldung } from './teile.jsx'
import { Kurve } from './kurven.jsx'
import { useZeilen } from './training.jsx'
import { fortschrittWorte, testVerbessert, hoehepunktAufloesen, messReihen, rueckblickDaten, testReihen, uebungsReihen, zahlDe } from '../../gemeinsam/auswertung.js'
import { messName, profilAendern } from './profil.jsx'
import { datumPlus, lokal } from '../../gemeinsam/coach/zeit.js'

const zone = () => { try { return Intl.DateTimeFormat().resolvedOptions().timeZone || 'Europe/Berlin' } catch { return 'Europe/Berlin' } }
const TABELLEN = ['einheit', 'einheit_uebung', 'satz', 'rueckmeldung', 'test_ergebnis', 'messwert', 'ziel', 'sporttag', 'profil', 'coach_zustand']

/** Zeilen der Auswertung aus IndexedDB, aktuell bei jeder Änderung. */
function useDaten() {
  const z = Object.fromEntries(TABELLEN.map(tab => [tab, useZeilen(tab)]))
  return useMemo(() => (TABELLEN.every(tab => z[tab]) ? Object.fromEntries(TABELLEN.map(tab => [tab, z[tab].map(r => ({ id: r.id, daten: r.daten }))])) : null), TABELLEN.map(tab => z[tab]))
}

/** Reihe einer Übung als Kurve: Wiederholungen je Termin (sonst Dauer), dazu die höchste Last, falls erfasst. */
function uebungsKurven(r) {
  const k = []
  const wdh = r.punkte.filter(p => p.wdh !== null)
  if (wdh.length) k.push({ titel: t('auswertung.wdh_je_termin'), einheit: t('auswertung.wdh'), reihen: [{ name: r.name, punkte: wdh.map(p => ({ zeit: p.zeit, wert: p.wdh })) }] })
  else {
    const dauer = r.punkte.filter(p => p.dauer_s !== null)
    if (dauer.length) k.push({ titel: t('auswertung.dauer_je_termin'), einheit: 's', reihen: [{ name: r.name, punkte: dauer.map(p => ({ zeit: p.zeit, wert: p.dauer_s })) }] })
  }
  const last = r.punkte.filter(p => p.last_max !== null)
  if (last.length > 1) k.push({ titel: t('auswertung.last_je_termin'), einheit: 'kg', reihen: [{ name: r.name, punkte: last.map(p => ({ zeit: p.zeit, wert: p.last_max })) }] })
  return k
}

/** „Mein Verlauf“ auf der Seite einer Übung (Katalog oder eigene). */
export function MeinVerlauf({ quelle, uebungId }) {
  const z = useDaten()
  const r = useMemo(() => (z ? uebungsReihen(z, { zone: zone() }).find(x => x.quelle === quelle && x.uebung_id === uebungId) : null), [z, quelle, uebungId])
  if (!z || !r) return null
  return <section class="karte">
    <h3>{t('auswertung.mein_verlauf')}</h3>
    <p class="leise">{t('auswertung.termine', { n: r.punkte.length })}</p>
    {r.punkte.length > 1 ? uebungsKurven(r).map((k, i) => <Kurve key={i} {...k} />) : <p class="leise">{t('auswertung.erst_ein_termin')}</p>}
  </section>
}

const TEST = (x) => t('auswertung.test.' + x.replace(/^zusatz_.*/, 'zusatz'), { karte: x.slice(7) })
const tagDe = (tag) => { const [j, m, d] = tag.split('-'); return `${d}.${m}.${j}` }
const vorz = (v) => (v > 0 ? '+' : '') + zahlDe(v)

/** Fortschritt in Worten (07_Jahresrueckblick): „Klimmzug (2 Sätze): eine Wiederholung mehr (12 am 04.05.2026, 13 am 06.10.2026)“. */
function fortschrittText(f) {
  const w = fortschrittWorte(f)
  const s = fortschrittWorte(f, 'seit_start')
  const einheit = f.mass === 'wdh' ? t('auswertung.wdh') : 's'
  const teile = [w && t('fortschritt.mit_werten', { text: t('fortschritt.' + w.schluessel, w.werte), a: zahlDe(f.erster.wert), am_a: tagDe(f.erster.tag), b: zahlDe(f.letzter.wert), am_b: tagDe(f.letzter.tag), einheit }),
    s && t('fortschritt.seit_start', { text: t('fortschritt.' + s.schluessel, s.werte), am: tagDe(f.start.tag), a: zahlDe(f.start.wert), einheit })].filter(Boolean)
  if (!teile.length) return null
  return t('fortschritt.zeile', { name: f.name, text: teile.join('; '),
    bedingung: f.last_kg !== null ? t('fortschritt.mit_last', { kg: zahlDe(f.last_kg), saetze: f.saetze }) : t('fortschritt.ohne_last', { saetze: f.saetze }) })
}
/** Festlegende Bedingungen einer Reihe außer der Variante (Griff, Gerät, Endregel …) als Text (Review N3). */
const MERK_AUSWAHL = ['zaehlweise', 'endregel']
const merkWert = (k, v) => (typeof v === 'number' ? zahlDe(v) : MERK_AUSWAHL.includes(k) ? t('tests.wert.' + k + '.' + v) : String(v))
const merkText = (x) => (x.merkmale || []).filter(([k]) => k !== 'variante').map(([k, v]) => t('tests.feld.' + k) + ' ' + merkWert(k, v)).join(', ')
const reiheTitel = (x) => TEST(x.test) + (x.variante ? ' · ' + t('tests.var.' + x.variante) : '') + (merkText(x) ? ' · ' + merkText(x) : '')
const testText = (x) => TEST(x.test) + (x.seite ? ' ' + t('auswertung.seite.' + x.seite) : '') + (x.variante ? ' · ' + t('tests.var.' + x.variante) : '') + (merkText(x) ? ' · ' + merkText(x) : '')
/** Einheit einer Testreihe in Worten (Wdh., Anzahl …); A2 mit 0 kg heißt „ohne Zusatzscheiben“ (03_A2_Zugkraft). */
const ohneScheiben = (x, w) => x.test === 'zusatz_A2' && x.einheit === 'kg' && Number(w) === 0
const EINHEIT = (x, w) => (!x.einheit || ohneScheiben(x, w) ? '' : t('auswertung.einheit.' + x.einheit))
const WERT = (x, w) => (ohneScheiben(x, w) ? t('tests.a2.ohne_scheiben') : zahlDe(w))
const zielText = (g) => t('auswertung.ziel_erreicht', { ziel: g.text || t('ziel.art.' + g.art), am: new Date(g.am).toLocaleDateString('de-DE') })

/** Text eines aufgelösten Höhepunkts (hoehepunktAufloesen), immer aus dem aktuellen Stand. */
function hoehepunktText(a) {
  if (!a) return null
  if (a.art === 'eigener') return a.text
  if (a.art === 'ziel') return zielText(a.ziel)
  if (a.art === 'test') { const x = a.test; return testText(x) + ': ' + t('auswertung.test_von_bis', { a: WERT(x, x.erster.wert), b: WERT(x, x.letzter.wert), einheit: EINHEIT(x, x.letzter.wert), d: vorz(x.veraenderung) }) }
  if (a.art === 'uebung') return fortschrittText(a.fortschritt)
  if (a.art === 'wiedereinstieg') return t('fortschritt.wiedereinstieg', { am: tagDe(a.wiedereinstieg.tag) })
  return null
}

/** Was als eigener Höhepunkt wählbar ist: erreichte Ziele, verbesserte Tests, Fortschritt in Worten, Wiedereinstieg. */
function kandidaten(r) {
  const k = [...r.erreichte_ziele.map(g => ({ art: 'ziel', ref: g.ref })), ...r.tests.filter(testVerbessert).map(x => ({ art: 'test', ref: x.schluessel })),
    ...r.fortschritt.filter(f => f.veraenderung > 0).map(f => ({ art: 'uebung', ref: f.schluessel })), ...(r.wiedereinstieg ? [{ art: 'wiedereinstieg', ref: r.wiedereinstieg.tag }] : [])]
  return k.map(x => ({ ...x, text: hoehepunktText(hoehepunktAufloesen(x, r)) })).filter(x => x.text)
}

/** Eigener Höhepunkt des Jahres (07_Jahresrueckblick §1): aus den Erfolgen wählen oder selbst beschreiben. */
function Hoehepunkt({ ich, profil, jahr, r }) {
  const alle = profil?.daten?.hoehepunkte || {}
  const gespeichert = alle[jahr] || null
  const jetzt = hoehepunktText(hoehepunktAufloesen(gespeichert, r))
  const liste = kandidaten(r)
  const [offen, setOffen] = useState(false)
  const [wahl, setWahl] = useState('')
  const [text, setText] = useState('')
  const setzen = async (h) => { await profilAendern(ich, d => { const n = { ...(d.hoehepunkte || {}) }; if (h) n[jahr] = h; else delete n[jahr]; return { hoehepunkte: n } }); setOffen(false) }
  return <div class="hoehepunkt">
    {jetzt ? <p data-hoehepunkt><strong>{t('fortschritt.hoehepunkt', { jahr })}</strong> {jetzt}</p>
      : <p class="leise">{t(gespeichert ? 'fortschritt.hoehepunkt_weg' : 'fortschritt.hoehepunkt_leer')}</p>}
    {!offen && <button type="button" class="zweit klein" onClick={() => { setOffen(true); setWahl(gespeichert ? (gespeichert.art === 'eigener' ? 'eigener' : gespeichert.art + '|' + gespeichert.ref) : ''); setText(gespeichert?.art === 'eigener' ? gespeichert.text : '') }}>
      {t(gespeichert ? 'fortschritt.hoehepunkt_aendern' : 'fortschritt.hoehepunkt_waehlen')}</button>}
    {offen && <form class="unterkarte" onSubmit={ev => { ev.preventDefault()
      if (wahl === 'eigener') { if (text.trim()) setzen({ art: 'eigener', text: text.trim().slice(0, 300) }) } else { const k = liste.find(x => x.art + '|' + x.ref === wahl); if (k) setzen({ art: k.art, ref: k.ref }) } }}>
      <fieldset class="gruppe"><legend>{t('fortschritt.hoehepunkt_frage')}</legend>
        {liste.map(k => <label key={k.art + k.ref} class="schalter"><input type="radio" name="hoehepunkt" checked={wahl === k.art + '|' + k.ref} onChange={() => setWahl(k.art + '|' + k.ref)} /><span>{k.text}</span></label>)}
        <label class="schalter"><input type="radio" name="hoehepunkt" checked={wahl === 'eigener'} onChange={() => setWahl('eigener')} /><span>{t('fortschritt.hoehepunkt_eigener')}</span></label>
        {wahl === 'eigener' && <label class="feld"><span>{t('fortschritt.hoehepunkt_text')}</span><textarea rows={2} maxLength={300} value={text} onInput={e => setText(e.currentTarget.value)} placeholder={t('fortschritt.hoehepunkt_platz')} /></label>}
      </fieldset>
      <div class="aktionen">
        <button class="los klein" disabled={!wahl || (wahl === 'eigener' && !text.trim())}>{t('fortschritt.hoehepunkt_speichern')}</button>
        {gespeichert && <button type="button" class="entfernen klein" onClick={() => setzen(null)}>{t('fortschritt.hoehepunkt_entfernen')}</button>}
        <button type="button" class="zweit klein" onClick={() => setOffen(false)}>{t('fortschritt.abbrechen')}</button>
      </div>
    </form>}
  </div>
}

const BEREICHE = ['profil', 'training', 'fortschritt', 'tests', 'ziele', 'eigene']

function Export({ ich }) {
  const jahr = new Date().getFullYear()
  const [von, setVon] = useState(`${jahr}-01-01`)
  const [bis, setBis] = useState('')
  const [bereiche, setBereiche] = useState(BEREICHE)
  const [koerper, setKoerper] = useState(false)
  const [benutzer, setBenutzer] = useState('')
  const [liste, setListe] = useState([])
  const [laeuft, setLaeuft] = useState(false)
  const [fehler, setFehler] = useState(null)
  useEffect(() => { if (ich.rolle === 'admin') api('/benutzer').then(setListe).catch(() => {}) }, [])
  const p = (art) => {
    const q = new URLSearchParams({ zone: zone() })
    if (von) q.set('von', von)
    if (bis) q.set('bis', bis)
    if (benutzer) q.set('benutzer', benutzer)
    q.set('bereiche', bereiche.join(','))
    if (art === 'pdf') q.set('koerperdaten', koerper ? 'ja' : 'nein')
    return `/api/v1/export/${art}?` + q
  }
  const falsch = von && bis && von > bis
  const csvAus = falsch || !bereiche.length, pdfAus = falsch || benutzer === 'alle' || !bereiche.length
  // Erst holen, dann speichern: Lehnt der Server ab (zu groß, zu viele Exporte, ungültiger Zeitraum), erscheint seine
  // Meldung, statt dass die Fehlerantwort als Datei gespeichert wird.
  async function laden(ev, art, aus) {
    ev.preventDefault()
    if (aus || laeuft) return
    setFehler(null); setLaeuft(true)
    try {
      let r
      try { r = await fetch(p(art), { credentials: 'same-origin' }) } catch { throw new ApiFehler(0, {}) }
      if (!r.ok) { const j = await r.json().catch(() => null); throw new ApiFehler(r.status, { fehler: j?.fehler, meldung: j?.meldung || t('auswertung.export_fehler') }) }
      const datei = URL.createObjectURL(await r.blob())
      const a = document.createElement('a')
      a.href = datei
      a.download = /filename="([^"]+)"/.exec(r.headers.get('content-disposition') || '')?.[1] || 'kellersthenic.' + (art === 'csv' ? 'zip' : 'pdf')
      document.body.append(a); a.click(); a.remove()
      setTimeout(() => URL.revokeObjectURL(datei), 60_000)
    } catch (e) { setFehler(e instanceof ApiFehler ? e : new ApiFehler(500, { meldung: t('auswertung.export_fehler') })) } finally { setLaeuft(false) }
  }
  return <section class="karte">
    <h2>{t('auswertung.export')}</h2>
    <p class="leise">{t('auswertung.export_hinweis')}</p>
    <div class="raster">
      <label class="feld"><span>{t('auswertung.von')}</span><input type="date" value={von} max={bis || undefined} onInput={e => setVon(e.currentTarget.value)} /></label>
      <label class="feld"><span>{t('auswertung.bis')}</span><input type="date" value={bis} min={von || undefined} onInput={e => setBis(e.currentTarget.value)} /></label>
      {ich.rolle === 'admin' && <label class="feld"><span>{t('auswertung.person')}</span><select value={benutzer} onChange={e => setBenutzer(e.currentTarget.value)}>
        <option value="">{t('auswertung.ich_selbst')}</option>{liste.filter(b => b.id !== ich.id).map(b => <option key={b.id} value={b.id}>{b.anzeigename}</option>)}
        <option value="alle">{t('auswertung.alle_personen')}</option></select></label>}
    </div>
    {falsch && <p class="meldung fehler">{t('auswertung.zeitraum_falsch')}</p>}
    <fieldset class="gruppe"><legend>{t('auswertung.bereiche')}</legend>
      <div class="raster">{BEREICHE.map(b => <label key={b} class="schalter"><input type="checkbox" checked={bereiche.includes(b)}
        onChange={e => setBereiche(e.currentTarget.checked ? BEREICHE.filter(x => x === b || bereiche.includes(x)) : bereiche.filter(x => x !== b))} /><span>{t('auswertung.bereich.' + b)}</span></label>)}</div>
    </fieldset>
    <label class="schalter"><input type="checkbox" checked={koerper} onChange={e => setKoerper(e.currentTarget.checked)} /><span>{t('auswertung.koerper_pdf')}</span></label>
    <div class="aktionen">
      <a class={'knopf los klein' + (csvAus || laeuft ? ' aus' : '')} href={csvAus ? undefined : p('csv')} download aria-disabled={csvAus || laeuft} onClick={ev => laden(ev, 'csv', csvAus)}>{t('auswertung.csv')}</a>
      <a class={'knopf zweit klein' + (pdfAus || laeuft ? ' aus' : '')} href={pdfAus ? undefined : p('pdf')} download aria-disabled={pdfAus || laeuft} onClick={ev => laden(ev, 'pdf', pdfAus)}>{t('auswertung.pdf')}</a>
    </div>
    {laeuft && <p class="leise klein" role="status">{t('auswertung.export_laeuft')}</p>}
    <Meldung fehler={fehler} />
    {benutzer === 'alle' && <p class="leise klein">{t('auswertung.pdf_nur_einzeln')}</p>}
    {ich.offline && <p class="leise klein">{t('auswertung.export_netz')}</p>}
  </section>
}

export function Auswertung({ ich }) {
  const z = useDaten()
  const jahr = new Date().getFullYear()
  const [zeitraum, setZeitraum] = useState('jahr')
  const [koerper, setKoerper] = useState(false)
  const [wahl, setWahl] = useState('')
  const grenzen = zeitraum === 'jahr' ? { von: `${jahr}-01-01`, bis: null } : zeitraum === 'vorjahr' ? { von: `${jahr - 1}-01-01`, bis: `${jahr - 1}-12-31` } : zeitraum === '90' ? { von: datumPlus(lokal(Date.now(), zone()).datum, -90), bis: null } : { von: null, bis: null }
  const d = useMemo(() => {
    if (!z) return null
    const o = { zone: zone(), ...grenzen }
    const profil = z.profil.find(p => p.id === ich.id) || null
    const gruppen = profil?.daten?.messwerte || []
    return { r: rueckblickDaten(z, o), tests: testReihen(z, o), uebungen: uebungsReihen(z, o), mess: messReihen(z, { ...o, gruppen }), profil, gruppen }
  }, [z, zeitraum])
  if (!d) return <p>{t('allgemein.laedt')}</p>
  const jeTest = new Map()
  // Eine Kurve je Aufgabe, Variante und Einheit (Seiten gemeinsam); verschiedene Varianten nie in einer Kurve
  for (const x of d.tests) { const k = [x.test, JSON.stringify(x.merkmale || []), x.einheit || ''].join('|'); if (!jeTest.has(k)) jeTest.set(k, []); jeTest.get(k).push(x) }
  const mehrfach = d.uebungen.filter(u => u.punkte.length > 1)
  const gewaehlt = mehrfach.find(u => u.schluessel === wahl) || mehrfach[0]
  const r = d.r
  return <>
    <label class="feld schmal-feld"><span>{t('auswertung.zeitraum')}</span><select value={zeitraum} onChange={e => setZeitraum(e.currentTarget.value)}>
      <option value="jahr">{t('auswertung.dieses_jahr', { jahr })}</option><option value="vorjahr">{t('fortschritt.vorjahr', { jahr: jahr - 1 })}</option><option value="90">{t('auswertung.letzte_90')}</option><option value="alles">{t('auswertung.alles')}</option></select></label>
    <section class="karte">
      <h2>{t('auswertung.rueckblick')}</h2>
      {(zeitraum === 'jahr' || zeitraum === 'vorjahr') && <Hoehepunkt key={zeitraum} ich={ich} profil={d.profil} jahr={String(zeitraum === 'jahr' ? jahr : jahr - 1)} r={r} />}
      <div class="kacheln">{[['einheiten', r.einheiten], ['trainingstage', r.trainingstage], ['uebungen', r.uebungen_bestaetigt], ['saetze', r.saetze], ['bouldertage', r.bouldertage]]
        .filter(([k]) => k !== 'bouldertage' || r.boulderbezug).map(([k, v]) =>
          <div key={k} class="kachel" data-kachel={k}><strong>{v}</strong><span>{t('auswertung.kachel.' + k)}</span></div>)}</div>
      {(r.erreichte_ziele.length > 0 || r.wiedereinstieg) && <><h3>{t('auswertung.gelungen')}</h3><ul>
        {r.erreichte_ziele.map(g => <li key={g.ref}>{zielText(g)}{g.kriterium ? <span class="leise"> · {t('fortschritt.kriterium', { k: g.kriterium })}</span> : null}</li>)}
        {r.wiedereinstieg && <li data-wiedereinstieg>{t('fortschritt.wiedereinstieg', { am: tagDe(r.wiedereinstieg.tag) })}</li>}</ul></>}
      {r.tests.length > 0 && <><h3>{t('auswertung.veraendert')}</h3><ul>{r.tests.map(x => <li key={x.schluessel}>{testText(x)}: {x.letzter
        ? t('auswertung.test_von_bis', { a: WERT(x, x.erster.wert), b: WERT(x, x.letzter.wert), einheit: EINHEIT(x, x.letzter.wert), d: vorz(x.veraenderung) })
        : t('auswertung.test_einmal', { a: WERT(x, x.erster.wert), einheit: EINHEIT(x, x.erster.wert), am: tagDe(x.erster.tag) })}
        {x.start && <span class="leise" data-seit-start> · {t('fortschritt.test_seit_start', { a: WERT(x, x.start.wert), einheit: EINHEIT(x, x.start.wert), am: tagDe(x.start.tag), d: vorz(x.seit_start) })}</span>}</li>)}</ul></>}
      {r.fortschritt.length > 0 && <><h3>{t('fortschritt.besser')}</h3><ul data-fortschritt>{r.fortschritt.slice(0, 12).map(f => { const x = fortschrittText(f); return x && <li key={f.schluessel}>{x}</li> })}</ul></>}
      {r.aktive_ziele.length > 0 && <><h3>{t('fortschritt.weiter')}</h3><ul data-ziele>{r.aktive_ziele.map(g => <li key={g.id}>{g.text || t('ziel.art.' + g.art)}
        {g.kriterium && <span class="leise"> · {t('fortschritt.kriterium', { k: g.kriterium })}</span>}{g.ausgangswert && <span class="leise"> · {t('fortschritt.ausgang', { w: g.ausgangswert })}</span>}
        <span class="leise"> · {g.stand ? t('fortschritt.stand', { am: tagDe(g.stand.am) }) : t('fortschritt.stand_offen')}</span></li>)}</ul></>}
      {!r.einheiten && !r.tests.length && <p class="leise">{t('auswertung.leer')}</p>}
    </section>
    <section class="karte">
      <h2>{t('auswertung.kurven')}</h2>
      {[...jeTest].filter(([, l]) => l.some(x => x.punkte.length > 1)).map(([k, l]) => <Kurve key={k} titel={reiheTitel(l[0])} einheit={EINHEIT(l[0], 1)}
        reihen={l.slice(0, 2).map(x => ({ name: x.seite ? t('auswertung.seite.' + x.seite) : TEST(x.test), punkte: x.punkte }))} />)}
      {mehrfach.length > 0 && <>
        <label class="feld"><span>{t('auswertung.uebung')}</span><select value={gewaehlt.schluessel} onChange={e => setWahl(e.currentTarget.value)}>
          {mehrfach.map(u => <option key={u.schluessel} value={u.schluessel}>{u.name} ({u.punkte.length})</option>)}</select></label>
        {uebungsKurven(gewaehlt).map((k, i) => <Kurve key={gewaehlt.schluessel + i} {...k} titel={gewaehlt.name + ' · ' + k.titel} />)}
      </>}
      {d.gruppen.length > 0 && <label class="schalter"><input type="checkbox" checked={koerper} onChange={e => setKoerper(e.currentTarget.checked)} /><span>{t('auswertung.koerper_zeigen')}</span></label>}
      {koerper && d.mess.filter(m => m.punkte.length > 1).map(m => <Kurve key={m.schluessel} titel={messName(m)} einheit={m.einheit} reihen={[{ name: messName(m), punkte: m.punkte }]} />)}
      {koerper && d.mess.length > 0 && <ul class="leise klein">{d.mess.map(m => <li key={m.schluessel}>{messName(m)}: {m.ausgangswert
        ? t('fortschritt.mess_ausgang', { w: zahlDe(m.punkte[0].wert), e: m.einheit, am: tagDe(m.punkte[0].tag) })
        : m.punkte.length === 1 ? t('fortschritt.mess_stand', { w: zahlDe(m.punkte[0].wert), e: m.einheit, am: tagDe(m.punkte[0].tag) })
          : t('fortschritt.mess_veraendert', { d: vorz(m.veraenderung), e: m.einheit })}
        {m.start && <> · {t('fortschritt.mess_seit_start', { d: vorz(m.seit_start), e: m.einheit, am: new Date(m.start.zeit).toLocaleDateString('de-DE') })}</>}</li>)}</ul>}
      {!mehrfach.length && ![...jeTest].some(([, l]) => l.some(x => x.punkte.length > 1)) && !(koerper && d.mess.some(m => m.punkte.length > 1)) && <p class="leise">{t('auswertung.keine_kurven')}</p>}
    </section>
    <Export ich={ich} />
  </>
}
