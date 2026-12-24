// Training: frei beginnen, eigene Einheiten, der Monat als Kalender und darunter das Tagebuch. Läuft eine Einheit, steht sie auf der Bühne.
import { useState } from 'preact/hooks'
import { t } from './sprache.js'
import { useWert, useZeilen } from './bestand.js'
import { indexLesen } from './offline.js'
import { Abschnitt, Blatt, Buehne, Posten, Seite, Stellwert, Zeichen, useEinmal, zahlAus } from './seite.jsx'
import { Feld, Hinweis, Symbol } from './teile.jsx'
import { LaufendeEinheit, laeuftNoch, seitText, useMinute } from './einheit-stand.jsx'
import { einheitStarten } from './einheit-daten.js'
import { nachtragen } from './einheit-ende.jsx'
import { Tagebuch } from './heute.jsx'
import { ortFuer } from './ort.js'
import { SporttagBlatt, TerminBlatt } from './sporttage.jsx'
import { TagBlatt } from './tag-blatt.jsx'
import { boardStand } from './hangboard.jsx'
import { useBouldern, useTage } from './tage.js'
import { useVorlagenpruefung, vorlageText } from './vorlage.jsx'
import { anzahl, heuteDatum, tagLang, uhrText } from './worte.js'

const monatVon = (tag) => tag.slice(0, 7)
const monatPlus = (m, n) => { const [j, k] = m.split('-').map(Number), i = j * 12 + k - 1 + n; return `${Math.floor(i / 12)}-${String(i % 12 + 1).padStart(2, '0')}` }
/** „Dezember“, in einem anderen Jahr „Dezember 2025“. */
const monatName = (m) => new Date(m + '-15T12:00').toLocaleDateString('de-DE', { month: 'long', ...(m.slice(0, 4) === heuteDatum().slice(0, 4) ? {} : { year: 'numeric' }) })
const WOCHE = [1, 2, 3, 4, 5, 6, 0]

/** Der Monat: Trainingstage gefüllt, Bouldertage und Termine mit ihrem Zeichen. von, bis: Monate, zwischen denen man blättert; oeffnen(tag): Tipp auf einen Tag. */
function Monat({ monat, von, bis, setzen, je, bouldert, oeffnen }) {
  const [j, m] = monat.split('-').map(Number), heute = heuteDatum(), erster = (new Date(j, m - 1, 1).getDay() + 6) % 7 + 1
  const tage = Array.from({ length: new Date(j, m, 0).getDate() }, (_, i) => { const tag = `${monat}-${String(i + 1).padStart(2, '0')}`; return { nr: i + 1, tag, ...je.get(tag) } })
  const trainiert = tage.filter(x => x.training).length, gebouldert = tage.filter(x => x.bouldern).length
  const pfeil = (n, symbol, geht) => <button class="tippfeld" type="button" aria-label={monatName(monatPlus(monat, n))} disabled={!geht} onClick={() => setzen(monatPlus(monat, n))}><Symbol name={symbol} /></button>
  return <section class="monat">
    <div class="monat-kopf"><div><h2 class="kapitel" aria-live="polite">{monatName(monat)}</h2>
      <p class="leise klein">{[trainiert || !gebouldert ? (trainiert ? anzahl('training.tage', trainiert) : t('training.tage_0')) : '', gebouldert ? anzahl('training.bouldertage', gebouldert) : ''].filter(Boolean).join(', ')}</p></div>
      <span class="monat-knoepfe">{pfeil(-1, 'zurueck', monat > von)}{pfeil(1, 'weiter', monat < bis)}</span></div>
    <ol class="monat-tage">{WOCHE.map(d => <li key={'w' + d} class="monat-wochentag" aria-hidden="true">{t('alltag.tag.' + d).slice(0, 2)}</li>)}
      {tage.map(x => {
        const ist = x.tag === heute, wort = [x.training && t('tage.trainiert'), x.bouldern && t('tage.gebouldert'), x.termin && t(x.termin === 'bouldern' ? 'tage.termin' : 'tage.geplant'), ist && t('tage.heute')].filter(Boolean)
        return <li key={x.tag} style={x.nr === 1 ? { gridColumn: erster } : undefined} aria-current={ist ? 'date' : undefined}
          class={[x.training ? (x.bouldern ? 'mt-tb' : 'mt-t') : x.bouldern ? 'mt-b' : x.termin ? 'mt-termin' : '', ist ? 'mt-heute' : ''].filter(Boolean).join(' ') || undefined}>
          <button type="button" data-tag={x.tag} aria-label={[tagLang(x.tag), ...wort].join(', ')} onClick={() => oeffnen(x.tag)}><span>{x.nr}</span>{x.bouldern ? <i class="tm tm-bouldern" /> : x.termin ? <i class={x.termin === 'bouldern' ? 'tm tm-termin' : 'tm tm-geplant'} /> : null}</button></li>
      })}</ol>
    <Zeichen namen={['trainiert', ...(bouldert ? ['gebouldert', 'termin'] : []), ...(tage.some(x => x.termin === 'andere') ? ['geplant'] : [])]} />
  </section>
}

/** Beginn als Vorgabe: abends um sechs; heute, wenn es dafür noch zu früh ist, vor einer halben Stunde. */
const beginnVorgabe = (tag) => { const d = new Date(Date.now() - 30 * 60_000), uhr = uhrText(d); return tag === heuteDatum() && uhr < '18:00' && d.getDate() === new Date().getDate() ? uhr : '18:00' }
/** Vergangenes Training eintragen: Tag, Beginn und Dauer; danach öffnet sich die leere Einheit zum Ausfüllen. */
function NachtragBlatt({ tag = heuteDatum(), zu }) {
  const [w, setW] = useState({ tag, uhr: beginnVorgabe(tag), minuten: '30' })
  const [fehler, setFehler] = useState(null)
  const [tun, laeuft] = useEinmal()
  return <Blatt titel={t('training.nachtragen')} zu={zu} fuss={(schliessen) => <button type="button" class="hauptknopf" data-nachtragen aria-busy={laeuft || undefined}
    onClick={() => tun(async () => { const f = await nachtragen(w.tag, w.uhr, zahlAus(w.minuten) || 0); setFehler(f); if (!f) schliessen() })}>{t('training.nachtragen_weiter')}</button>}>
    <div class="felder">
      <Feld label={t('einheit.tag')} type="date" value={w.tag} max={heuteDatum()} onInput={e => setW({ ...w, tag: e.currentTarget.value })} />
      <Feld label={t('einheit.beginn')} type="time" value={w.uhr} onInput={e => setW({ ...w, uhr: e.currentTarget.value })} />
    </div>
    <Stellwert name="minuten" label={t('training.nachtragen_dauer')} einheit={t('heute.min')} wert={w.minuten} setzen={v => setW({ ...w, minuten: v })} schritt={5} min={5} max={600} />
    {fehler && <Hinweis art="fehler">{fehler}</Hinweis>}
  </Blatt>
}

/** Die Blätter zu einem Tag (Kalender und Woche auf „Heute“): blatt {art: 'tag' | 'nachtrag' | 'sport' | 'termin' | 'neu', …}. */
export function TagBlaetter({ blatt, setBlatt, tage, sport, bouldert }) {
  return <>
    {blatt?.art === 'tag' && <TagBlatt tag={blatt.tag} einheiten={tage.einheiten} sport={sport} bouldert={bouldert} oeffnen={setBlatt} zu={() => setBlatt(b => (b?.art === 'tag' ? null : b))} />}
    {blatt?.art === 'nachtrag' && <NachtragBlatt tag={blatt.tag} zu={() => setBlatt(null)} />}
    {blatt?.art === 'sport' && <SporttagBlatt zeile={blatt.zeile} zu={() => setBlatt(null)} />}
    {(blatt?.art === 'termin' || blatt?.art === 'neu') && <TerminBlatt zeile={blatt.zeile} zeilen={sport} bouldert={bouldert} vorgabe={{ art: 'andere', datum: blatt.tag }} zu={() => setBlatt(null)} />}
  </>
}

export function Training() {
  useMinute()
  const tage = useTage(), einheiten = useZeilen('einheit'), vorlagen = useZeilen('vorlage'), sport = useZeilen('sporttag')
  const ix = useWert(indexLesen), pruefung = useVorlagenpruefung(vorlagen), bouldert = useBouldern()
  const [monat, setMonat] = useState(() => history.state?.monat || monatVon(heuteDatum()))
  const [blatt, setBlatt] = useState(null)
  const [tun, laeuft] = useEinmal()
  if (!tage || !einheiten || !vorlagen || !sport) return <Seite titel={t('nav.training')}><p class="laden" role="status">{t('allgemein.laedt')}</p></Seite>
  const laufend = einheiten.filter(laeuftNoch).sort((a, b) => (a.daten.begonnen_am < b.daten.begonnen_am ? 1 : -1))[0]
  const frei = () => tun(() => einheitStarten({ ort_id: ortFuer(ix?.orte || [], einheiten) }))
  // Der gewählte Monat gehört zum Eintrag im Verlauf: Von einer Einheit zurück steht man wieder in ihm.
  const waehlen = (m) => { setMonat(m); history.replaceState({ ...history.state, monat: m }, '') }
  const jetzt = monatVon(heuteDatum()), monate = [...tage.je.keys()].map(monatVon).sort()
  // Ein Jahr in beide Richtungen, damit man dort auch eintragen kann; weiter nur, wo etwas steht.
  const von = [monate[0], monatPlus(jetzt, -12)].filter(Boolean).sort()[0], bis = [monate.at(-1), monatPlus(jetzt, 12)].filter(Boolean).sort().at(-1)
  const war = sport.filter(s => s.daten.status === 'stattgefunden' && (s.daten.art === 'andere' || bouldert) && monatVon(s.daten.datum) === monat && !(s.daten.art === 'bouldern' && tage.je.get(s.daten.datum)?.training))
  const eintraege = tage.einheiten.filter(e => monatVon(e.tag) === monat)
  const jeMonat = new Map()
  for (const e of tage.einheiten) if (monatVon(e.tag) < monat) jeMonat.set(monatVon(e.tag), (jeMonat.get(monatVon(e.tag)) || 0) + 1)
  const warnung = (v) => {
    const p = pruefung.get(v.id), weg = p?.bloecke.find(b => ['nicht_gewaehlt', 'nicht_verfuegbar', 'entfallen'].includes(b.status))
    return weg ? t('vorlage.pruefung.' + weg.status, { name: v.daten.bloecke[weg.index].name }) : p?.ueberschneidung.length ? t('vorlage.pruefung.ueberschneidung') : null
  }
  return <Seite titel={t('nav.training')} rechts={laufend ? t('training.seit', { zeit: seitText(laufend) }) : ''}>
    {laufend ? <LaufendeEinheit einheit={laufend} /> : <>
      <Buehne><p class="frage">{t('training.frei_unter')}</p><h1 class="ansage">{t('training.frage')}</h1></Buehne>
      <div class="daumen"><button class="hauptknopf" type="button" data-frei aria-busy={laeuft || undefined} onClick={frei}>{t('training.frei_starten')}</button></div></>}
    <div class="eingabe"><Abschnitt titel={t('training.meine')}>
      {!vorlagen.length && <p class="leise klein">{t('training.keine_vorlagen')}</p>}
      <ul class="posten">{[...vorlagen].sort((a, b) => a.daten.name.localeCompare(b.daten.name, 'de')).map(v => { const w = warnung(v); return <Posten key={v.id} data-vorlage={v.id} href={'#vorlage/' + v.id + '/starten'} titel={v.daten.name} zusatz={vorlageText(v.daten, ix?.orte)}>{w && <small class="warnung">{w}</small>}</Posten> })}
        {laufend && <Posten tun={frei} titel={t('training.frei_name')} zusatz={t('training.frei_text')} data-frei />}
        {boardStand(ix) && <Posten href="#hangboard" titel={t('hangboard.eintrag')} zusatz={t('hangboard.eintrag_text')} data-hangboard />}
        <Posten href="#vorlage/neu" titel={t('vorlage.neu')} symbol="plus" data-vorlage-neu /></ul></Abschnitt></div>
    <div class="weiteres"><div class="spalten">
      <Monat monat={monat} von={von} bis={bis} setzen={waehlen} je={tage.je} bouldert={bouldert} oeffnen={tag => setBlatt({ art: 'tag', tag })} />
      <div class="verlauf-liste">
        <h2 class="kapitel nur-breit">{t('training.verlauf')}</h2>
        {eintraege.length + war.length > 0 && <Tagebuch einheiten={eintraege} je={tage.je} sport={war} oeffnen={z => setBlatt({ art: 'sport', zeile: z })} />}
        <ul class="posten">{[...jeMonat].sort((a, b) => (a[0] < b[0] ? 1 : -1)).slice(0, 3).map(([m, n]) => <Posten key={m} titel={monatName(m)} angabe={anzahl('training.einheiten', n)}
          tun={() => { waehlen(m); document.querySelector('.monat')?.scrollIntoView({ block: 'start' }) }} data-monat={m} />)}
          <Posten tun={() => setBlatt({ art: 'nachtrag' })} titel={t('training.nachtragen')} symbol="plus" data-nachtrag />
          <Posten href="#ziele/sporttage" titel={t(bouldert ? 'sporttage.titel' : 'sporttage.titel_ohne')} /></ul>
      </div>
    </div></div>
    <TagBlaetter blatt={blatt} setBlatt={setBlatt} tage={tage} sport={sport} bouldert={bouldert} />
  </Seite>
}
