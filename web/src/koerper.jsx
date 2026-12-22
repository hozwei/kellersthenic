// Körperdaten (Gewicht, Umfänge, Körperfett, Ruhepuls): freiwillig, je Gruppe einschaltbar, ab Werk verborgen (07_Entwicklung §4). Kein
// Ziel, keine Bewertung. Ohne Netz nutzbar, abgeglichen über speicher.js.
import { useMemo, useState } from 'preact/hooks'
import { t } from './sprache.js'
import { Hinweis, Symbol } from './teile.jsx'
import { aendern, speichern, uuid7 } from './speicher.js'
import { indexLesen } from './offline.js'
import { useWert, useZeilen } from './bestand.js'
import { Abschnitt, Blatt, Buehne, Posten, Seite, Stellwert, Wahl, fragen, melden, zahlAus } from './seite.jsx'
import { amTag, anzahl, datumJahr, heuteDatum, tagMonat, tagVon, zahlText, zone } from './worte.js'
import { profilFelder } from './coach-plan.js'
import { achse, messGruppe, messReihen, messSchluessel, mittelSieben, zahlDe } from '../../gemeinsam/auswertung.js'

const GRUPPEN = ['gewicht', 'umfang', 'weitere'], KEINE = []
const ARTEN = { gewicht: 'kg', umfang: 'cm', koerperfett: '%', ruhepuls: 'bpm' }
const WEITE = { gewicht: .1, umfang: .5, koerperfett: .1, ruhepuls: 1 }
/** Name einer Messreihe: Art, eigene Stelle, Seite. */
export const messName = (d) => (d.art === 'umfang' && d.stelle ? d.stelle : t('messwert.art.' + d.art)) + (d.seite ? ', ' + t('messwert.seite.' + d.seite) : '')
const mitEinheit = (wert, einheit) => zahlDe(wert) + ' ' + einheit
/** Zeitpunkt zu einem Tag: heute die aktuelle Zeit, sonst 12 Uhr Ortszeit (bleibt in jeder Zone derselbe Kalendertag). */
const zeitAus = (tag) => (tag === heuteDatum() ? new Date() : new Date(tag + 'T12:00:00')).toISOString()

/** Messwerte des eingeschalteten Umfangs: {arten, gruppen, wahl, reihen: [{schluessel, name, eintraege (neueste zuerst), r}], verborgen, stellen}; null, solange geladen wird. */
export function useKoerper(ich) {
  const zeilen = useZeilen('messwert'), profile = useZeilen('profil')
  const arten = useWert(indexLesen)?.messarten || ARTEN
  const gruppen = profile?.find(p => p.id === ich.id)?.daten.messwerte || KEINE
  return useMemo(() => {
    if (!zeilen || !profile) return null
    const alle = [...zeilen].sort((a, b) => (a.daten.gemessen_am < b.daten.gemessen_am ? 1 : -1))
    const an = alle.filter(z => gruppen.includes(messGruppe(z.daten.art))), je = new Map()
    for (const z of an) { const k = messSchluessel(z.daten); if (!je.has(k)) je.set(k, []); je.get(k).push(z) }
    const r = new Map(messReihen({ messwert: alle }, { zone: zone(), gruppen }).map(x => [x.schluessel, x]))
    return {
      arten, gruppen, verborgen: alle.length - an.length, wahl: Object.keys(arten).filter(a => gruppen.includes(messGruppe(a))),
      reihen: [...je].map(([schluessel, eintraege]) => ({ schluessel, eintraege, r: r.get(schluessel), name: messName({ ...eintraege[0].daten, stelle: r.get(schluessel)?.stelle ?? eintraege[0].daten.stelle }) })),
      stellen: [...new Set([...alle.map(z => z.daten.stelle).filter(Boolean), ...t('messwert.stellen').split(',').map(x => x.trim())])],
      bedingungen: [...new Set(alle.map(z => z.daten.bedingung).filter(Boolean))].slice(0, 20)
    }
  }, [zeilen, profile, arten, gruppen.join()])
}

let linieNr = 0
const B = 318, H = 104
/** Eine Reihe als Linie mit dem letzten Wert als Punkt. Beim Gewicht mit vielen Werten: Mittel der letzten sieben Tage, die einzelnen Werte als kleine Punkte. */
export function Linie({ punkte, einheit, name, glatt }) {
  const [id] = useState(() => 'verlauf-' + ++linieNr)
  const strecken = (glatt && mittelSieben(punkte)) || [punkte], roh = strecken[0] !== punkte
  const alle = [...strecken.flat(), ...(roh ? punkte : [])].map(p => p.wert)
  const { min, max, werte } = achse(Math.min(...alle), Math.max(...alle), 2)
  const t0 = new Date(punkte[0].zeit).getTime(), t1 = new Date(punkte.at(-1).zeit).getTime()
  const x = (p) => +((new Date(p.zeit) - t0) / (t1 - t0 || 1) * (B - 5)).toFixed(1), y = (v) => +(H - (v - min) / (max - min) * H).toFixed(1)
  const letzter = strecken.at(-1).at(-1), von = tagMonat(tagVon(punkte[0].zeit)), bis = tagMonat(tagVon(punkte.at(-1).zeit))
  return <>
    <figure class="linie">
      <svg viewBox={`0 0 ${B} ${H}`} role="img" aria-label={t('messwert.linie', { name, von, bis, a: zahlDe(punkte[0].wert), b: mitEinheit(punkte.at(-1).wert, einheit) })}>
        <linearGradient id={id} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="var(--akzent)" stop-opacity=".28" /><stop offset="1" stop-color="var(--akzent)" stop-opacity="0" /></linearGradient>
        <path class="linie-gitter" d={werte.map(v => `M0 ${y(v)}H${B}`).join('')} />
        {strecken.map((s, i) => { const w = s.map(p => `${x(p)} ${y(p.wert)}`); return <g key={i}><path fill={`url(#${id})`} d={`M${x(s[0])} ${H}L${w.join('L')}L${x(s.at(-1))} ${H}Z`} /><polyline points={w.join(' ')} /></g> })}
        {roh && punkte.map(p => <circle key={p.zeit} class="roh" cx={x(p)} cy={y(p.wert)} r="2" />)}
        <circle cx={x(letzter)} cy={y(letzter.wert)} r="5" />
      </svg>
      <ul class="linie-hoehe" aria-hidden="true">{werte.map(v => <li key={v} style={{ top: (y(v) / H * 100).toFixed(1) + '%' }}>{zahlDe(v)}</li>)}</ul>
      <figcaption><span>{von}</span><span>{bis}</span></figcaption>
    </figure>
    {roh && <p class="leise klein">{t('messwert.mittel')}</p>}
  </>
}
/** „Seit dem 23. Juni 3,4 kg weniger“, bei einem einzigen Wert „Erster Wert am 3. Dezember“ oder „Erster Wert heute“. */
export function seitErstem(r) {
  const erster = r.punkte[0], letzter = r.punkte.at(-1), diff = Math.round((letzter.wert - erster.wert) * 100) / 100
  if (r.punkte.length < 2) return t('messwert.erster', { wann: amTag(erster.tag) })
  if (erster.tag === letzter.tag) return t('messwert.mehrere', { wann: amTag(erster.tag) })
  return t(diff > 0 ? 'messwert.mehr' : diff < 0 ? 'messwert.weniger_seit' : 'messwert.gleich', { tag: tagMonat(erster.tag), n: mitEinheit(Math.abs(diff), r.einheit) })
}

/** Einen Wert eintragen (art, bei Umfängen mit vorgabe {stelle, seite}) oder ändern (zeile). */
export function MesswertBlatt({ k, art: vorArt, vorgabe, zeile, zu }) {
  const d = zeile?.daten
  const [art, setArt] = useState(d?.art || vorArt || k.wahl[0])
  const [w, setW] = useState(() => ({ wert: d ? zahlText(d.wert) : '', tag: d ? tagVon(d.gemessen_am) : heuteDatum(), stelle: d?.stelle || vorgabe?.stelle || '', seite: d?.seite || vorgabe?.seite || '', bedingung: d?.bedingung || '' }))
  const [fehlt, setFehlt] = useState(null)
  const setzen = (x) => { setFehlt(null); setW({ ...w, ...x }) }
  const umfang = art === 'umfang', einheit = d?.einheit || k.arten[art], stelle = umfang ? w.stelle.replace(/\s+/g, ' ').trim().slice(0, 60) || null : null
  const reihe = k.reihen.find(x => x.schluessel === messSchluessel({ art, stelle, seite: umfang ? w.seite || null : null }))
  const davor = reihe?.eintraege.find(z => z.id !== zeile?.id && !z.daten.ausgeblendet && tagVon(z.daten.gemessen_am) <= w.tag)?.daten.wert ?? null
  async function sichern(schliessen) {
    const wert = zahlAus(w.wert)
    if (wert === null || wert <= 0 || wert >= 100000) return setFehlt('messwert.ungueltig')
    if (umfang && !stelle) return setFehlt('messwert.stelle_fehlt')
    if (!w.tag || w.tag > heuteDatum()) return setFehlt('messwert.tag_falsch')
    if (davor !== null && Math.abs(wert - davor) > davor * .1 && !(await fragen({ titel: t('messwert.sprung', { neu: mitEinheit(wert, einheit), alt: mitEinheit(davor, einheit) }), ja: t('messwert.sprung_ja'), nein: t('messwert.sprung_nein') }))) return
    const felder = { wert: Math.round(wert * 100) / 100, stelle, seite: umfang ? w.seite || null : null, bedingung: w.bedingung.trim() || null }
    if (d) await aendern('messwert', zeile.id, { ...felder, ...(w.tag === tagVon(d.gemessen_am) ? {} : { gemessen_am: zeitAus(w.tag) }) })
    else await speichern('messwert', uuid7(), { art, einheit, gemessen_am: zeitAus(w.tag), notiz: null, ausgeblendet: false, ...felder })
    schliessen()
  }
  const loeschen = async (schliessen) => {
    await speichern('messwert', zeile.id, null, { loeschen: true })
    schliessen()
    melden(t('messwert.geloescht'), () => speichern('messwert', zeile.id, d))
  }
  return <Blatt titel={d ? t('messwert.aendern') : k.wahl.length > 1 && !vorArt ? t('messwert.eintragen') : umfang ? t('messwert.gruppe.umfang') : t('messwert.art.' + art)} zu={zu}
    fuss={(schliessen) => <button type="button" class="hauptknopf" data-messwert-sichern aria-disabled={zahlAus(w.wert) === null || undefined} onClick={() => sichern(schliessen)}>{zahlAus(w.wert) === null ? t('messwert.wert_fehlt') : t('allgemein.speichern')}</button>}>
    {(schliessen) => <>
      {!d && !vorArt && k.wahl.length > 1 && <Wahl name="messart" legende={t('messwert.art')} klasse={k.wahl.length > 3 ? 'chips' : 'umschalter'} wert={art} setzen={setArt} werte={k.wahl.map(a => [a, t('messwert.kurz.' + a)])} />}
      {umfang && <>
        <label class="feld"><span>{t('messwert.stelle')}</span><input value={w.stelle} maxLength={60} list="messwert-stellen" autoComplete="off" placeholder={t('messwert.stelle_platz')} onInput={e => setzen({ stelle: e.currentTarget.value })} /></label>
        <datalist id="messwert-stellen">{k.stellen.map(x => <option key={x} value={x} />)}</datalist>
        <Wahl name="messseite" legende={t('messwert.seite')} wert={w.seite} setzen={seite => setzen({ seite })} werte={[['', t('messwert.seite.ohne')], ['links', t('messwert.seite.links')], ['rechts', t('messwert.seite.rechts')]]} /></>}
      <Stellwert name="messwert" label={t('messwert.art.' + art)} einheit={einheit} wert={w.wert} setzen={wert => setzen({ wert })} schritt={WEITE[art] || 1} max={99999} dezimal={art !== 'ruhepuls'} start={davor ?? undefined} platzhalter={davor === null ? '0' : zahlDe(davor)} />
      {davor !== null && !d && <p class="leise klein mittig">{t('messwert.zuletzt', { wert: mitEinheit(davor, einheit) })}</p>}
      <div class="felder">
        <label class="feld"><span>{t('messwert.tag')}</span><input type="date" value={w.tag} max={heuteDatum()} onInput={e => setzen({ tag: e.currentTarget.value })} /></label>
        <label class="feld"><span>{t('messwert.bedingung')}</span><input value={w.bedingung} maxLength={120} list="messwert-bedingungen" autoComplete="off" placeholder={t('messwert.bedingung_platz')} onInput={e => setzen({ bedingung: e.currentTarget.value })} /></label>
        <datalist id="messwert-bedingungen">{k.bedingungen.map(x => <option key={x} value={x} />)}</datalist>
      </div>
      {fehlt && <Hinweis art="fehler">{t(fehlt)}</Hinweis>}
      {d && <div class="paar"><button type="button" class="nebenknopf" onClick={async () => { await aendern('messwert', zeile.id, { ausgeblendet: !d.ausgeblendet }); schliessen() }}>{t(d.ausgeblendet ? 'messwert.einblenden' : 'messwert.ausblenden')}</button>
        <button type="button" class="nebenknopf gefahr" data-messwert-loeschen onClick={() => loeschen(schliessen)}>{t('messwert.loeschen')}</button></div>}
      {d && <p class="leise klein">{t('messwert.ausgeblendet_hinweis')}</p>}
    </>}
  </Blatt>
}

const wannGemessen = (d) => [datumJahr(d.gemessen_am), d.bedingung].filter(Boolean).join(' · ')
/** Aktueller Wert groß, daneben „Eintragen“, darunter die Linie. */
export function ReihenKopf({ x, eintragen, ohneWert }) {
  const r = x.r
  if (!r) return <p class="leise">{t('messwert.alle_ausgeblendet')}</p>
  return <>
    {!ohneWert && <p class="gross-zeile"><b>{mitEinheit(r.punkte.at(-1).wert, r.einheit)}</b><button type="button" class="nebenknopf" data-messwert-neu={r.art} onClick={eintragen}><Symbol name="plus" />{t('messwert.eintragen')}</button></p>}
    {r.punkte.length > 1 && <Linie punkte={r.punkte} einheit={r.einheit} name={x.name} glatt={r.art === 'gewicht'} />}
  </>
}
function Reihe({ x, oben, oeffnen, eintragen }) {
  const [alle, setAlle] = useState(false)
  const da = x.eintraege.filter(z => !z.daten.ausgeblendet), weg = x.eintraege.filter(z => z.daten.ausgeblendet)
  const zeile = (z) => <Posten key={z.id} tun={() => oeffnen(z)} titel={mitEinheit(z.daten.wert, z.daten.einheit)} zusatz={wannGemessen(z.daten)} data-messwert={z.id} />
  return <Abschnitt titel={x.name} unter={x.r && !oben ? seitErstem(x.r) : undefined} data-reihe={x.schluessel}>
    <ReihenKopf x={x} eintragen={eintragen} ohneWert={oben} />
    {x.r?.bedingung_abweichend && <p class="leise klein">{t('messwert.bedingung_abweichend')}</p>}
    <ul class="posten">{(alle ? da : da.slice(0, 3)).map(zeile)}
      {!alle && da.length > 3 && <Posten tun={() => setAlle(true)} titel={t('messwert.alle', { n: da.length })} symbol="runter" />}</ul>
    {weg.length > 0 && <details><summary>{t('messwert.ausgeblendet', { n: weg.length })}</summary><div class="auf-inhalt"><p class="leise klein">{t('messwert.ausgeblendet_hinweis')}</p><ul class="posten">{weg.map(zeile)}</ul></div></details>}
  </Abschnitt>
}

/** #fortschritt/koerper: alles, was mitgeführt wird, und die Schalter dafür. */
export function Koerper({ ich }) {
  const k = useKoerper(ich)
  const [blatt, setBlatt] = useState(null)
  // Was eben geschaltet wurde, gilt in der Anzeige sofort: Auf einem neuen Konto gleicht die App vor dem ersten Speichern noch ab.
  const [geschaltet, setGeschaltet] = useState({})
  if (!k) return <Seite titel={t('messwert.titel')} zurueck="fortschritt"><p class="laden">{t('allgemein.laedt')}</p></Seite>
  // Auf der Bühne steht das Gewicht, sonst die erste Reihe mit einem sichtbaren Wert.
  const oben = k.reihen.find(x => x.r?.art === 'gewicht') || k.reihen.find(x => x.r), letzter = oben?.r.punkte.at(-1)
  const schalten = async (g, an) => {
    setGeschaltet(x => ({ ...x, [g]: an }))
    try { await profilFelder(ich, p => ({ messwerte: GRUPPEN.filter(x => (x === g ? an : (p.messwerte || []).includes(x))) })) } finally { setGeschaltet(({ [g]: _, ...rest }) => rest) }
  }
  return <Seite titel={t('messwert.titel')} zurueck="fortschritt">
    <Buehne>{oben ? <><h1 class="frage">{oben.name}</h1><p class="riesig riesig-klein">{zahlText(letzter.wert)}<small>{oben.r.einheit}</small></p><p class="leise buehne-fuss">{seitErstem(oben.r)}</p></>
      : <><h1 class="ansage">{t(k.reihen.length ? 'messwert.titel' : 'messwert.leer')}</h1><p class="leise buehne-text">{t('messwert.leer_text')}</p></>}</Buehne>
    {k.wahl.length > 0 && <div class="daumen"><button type="button" class="hauptknopf" data-messwert-neu onClick={() => setBlatt({})}>{t('messwert.neuer')}</button></div>}
    <div class="weiteres weiteres-zwei">
      {k.reihen.map(x => <Reihe key={x.schluessel} x={x} oben={x === oben} oeffnen={zeile => setBlatt({ zeile })} eintragen={() => setBlatt({ art: x.eintraege[0].daten.art, vorgabe: x.eintraege[0].daten })} />)}
      <Abschnitt titel={t('messwert.gruppen')} unter={t('messwert.freiwillig')}>
        <div>{GRUPPEN.map(g => <label key={g} class="schalter"><input type="checkbox" data-messgruppe={g} checked={geschaltet[g] ?? k.gruppen.includes(g)} onChange={e => schalten(g, e.currentTarget.checked)} /><span>{t('messwert.gruppe.' + g)}</span></label>)}</div>
        {k.verborgen > 0 && <p class="leise klein">{anzahl('messwert.verborgen', k.verborgen)}</p>}
      </Abschnitt>
    </div>
    {blatt && <MesswertBlatt k={k} {...blatt} zu={() => setBlatt(null)} />}
  </Seite>
}
