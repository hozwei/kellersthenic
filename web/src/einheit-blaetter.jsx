// Blätter der Einheit: das Seltene hinter „⋯“, alle Übungen, Sätze ändern, Notizen, Ausblenden und „Stopp, etwas tut weh“.
import { useState } from 'preact/hooks'
import { t } from './sprache.js'
import { Eingabe, Symbol } from './teile.jsx'
import { Abschnitt, Blatt, Posten, fest, fragen, melden, useEinmal, zahlAus } from './seite.jsx'
import { aendern, speichern, standVon } from './speicher.js'
import { useEigene, useKatalog, useZeilen } from './bestand.js'
import { ausblendenSetzen, istAusgeblendet, useAusgeblendet, useNotiz } from './zustand.js'
import { antwortNotiz, antwortSetzen, auslassen, begrenzt, einheitBeenden, einheitLoeschen, einheitSchliessen, nachHinten, nochLeer, satzAendern, satzLoeschen, satzNeu, uebungWeg, wegenBeschwerdenBeenden } from './einheit-daten.js'
import { gemachtText, jetztIso, sollText, zahlText } from './worte.js'
import { satzVorgabe, saetzeListe, seitenVon, zeitInMinuten, SATZ_MAX } from '../../gemeinsam/ablauf.js'
import { neueFassungBloecke } from '../../gemeinsam/einheiten.js'
import { umfang } from '../../gemeinsam/umfang.js'

/** „3“, „3 und 4“, „3, 4 und 5“ */
const aufzaehlen = (l) => (l.length < 2 ? l.join('') : l.slice(0, -1).join(', ') + ' ' + t('allgemein.und') + ' ' + l.at(-1))

/** „⋯“: Seltenes zur Übung, die gerade dran ist. oeffnen(art) zeigt das nächste Blatt. */
export function MehrBlatt({ x, u, zeile, offen, zu, oeffnen }) {
  const heute = u.daten.heute, leer = !x.saetze.get(u.id).length && !x.antworten.has(u.id)
  const danach = x.uebungen.flatMap((y, j) => (offen.has(y.id) && y.daten.reihenfolge > u.daten.reihenfolge ? [j + 1] : []))
  // Entfernen lässt sich nur, was die Person selbst dazugenommen und noch nicht angefangen hat; Geplantes wird ausgelassen.
  const dazugenommen = x.e.daten.quelle === 'frei' || (heute && !('ausgelassen' in heute) && heute.block == null && !heute.verworfen?.length)
  const aus = istAusgeblendet(useAusgeblendet(), u.daten.uebung_id, zeile?.grund_id), katalog = u.daten.uebung_quelle === 'katalog', notiz = useNotiz(u.daten.uebung_id)
  const nichts = nochLeer(x)
  const loeschen = async (schliessen) => {
    if (!await fragen({ titel: t('einheit.loeschen_titel'), text: t('einheit.loeschen_text'), ja: t('einheit.loeschen'), gefahr: true })) return
    schliessen(); await einheitLoeschen(x.e.id); location.replace('#training')
  }
  return <Blatt titel={u.daten.name} zu={zu}>{(schliessen) => <><ul class="posten">
    <Posten titel={t('einheiten.tauschen')} zusatz={t('einheit.mehr.tauschen')} tun={() => oeffnen('tauschen')} data-tauschen />
    <Posten titel={t('einheiten.auslassen')} zusatz={t('einheit.mehr.auslassen')} data-auslassen tun={async () => { schliessen(); await auslassen(u); melden(t('einheit.ausgelassen_ok', { name: u.daten.name }), () => auslassen(u, false)) }} />
    {danach.length > 0 && <Posten titel={t('einheit.mehr.nach_hinten')} zusatz={t(danach.length === 1 ? 'einheit.mehr.erst_1' : 'einheit.mehr.erst_n', { n: aufzaehlen(danach) })} data-nach-hinten tun={async () => { schliessen(); await nachHinten(x.uebungen, u, offen) }} />}
    {katalog && !aus && <Posten titel={t('einheiten.ausblenden.knopf')} zusatz={t('einheit.mehr.ausblenden')} tun={() => oeffnen('ausblenden')} data-ausblenden />}
    {katalog && aus && <Posten titel={t('einheiten.einblenden')} zusatz={t('einheiten.uebung_ausgeblendet')} symbol={null} tun={async () => { await ausblendenSetzen(u.daten.uebung_id, false); if (zeile?.grund_id) await ausblendenSetzen(zeile.grund_id, false) }} />}
    <Posten titel={t('einheit.notiz_uebung')} zusatz={(u.daten.uebung_id ? notiz : u.daten.notiz) || undefined} symbol="stift" tun={() => oeffnen('notiz-uebung')} data-notiz-uebung />
    {leer && dazugenommen && <Posten titel={t('einheit.mehr.entfernen')} zusatz={t('einheit.mehr.entfernen_text')} symbol={null} tun={async () => { schliessen(); await uebungWeg(u.id) }} data-entfernen />}
  </ul>
  {/* Hier sucht man das Beenden zuerst; die Zeile ganz unten auf der Seite findet nur, wer weit genug scrollt. */}
  <Abschnitt titel={t('einheit.ganze')}><ul class="posten">
    <Posten titel={t(nichts ? 'einheit.abbrechen' : 'einheit.beenden')} zusatz={t(nichts ? 'einheit.abbrechen_text' : 'einheit.beenden_text')} symbol={null} tun={async () => { schliessen(); await einheitSchliessen(x.e.id) }} data-einheit-beenden />
    <Posten titel={t('einheit.stopp.knopf')} zusatz={t('einheit.stopp.kurz')} klasse="gefahr" symbol="stopp" tun={() => oeffnen('stopp')} data-stopp />
    {!nichts && <Posten titel={t('einheit.loeschen')} klasse="gefahr" symbol={null} tun={() => loeschen(schliessen)} data-einheit-loeschen />}
  </ul></Abschnitt></>}</Blatt>
}

/** Alle Übungen der Einheit: eine offene wählen, eine fertige ändern, eine ausgelassene wieder aufnehmen. */
export function AlleBlatt({ x, jetzt, zu, waehlen, aendern: bearbeiten }) {
  const { e, uebungen, saetze, werte, stand } = x
  const vorlage = useZeilen('vorlage')?.find(v => e.daten.quelle === 'vorlage' && v.id === e.daten.vorlage_id)
  // Änderungen von heute (Tausch, Auslassen, Hinzugefügtes) lassen sich in die eigene Einheit übernehmen, solange deren Fassung dieselbe ist.
  const passt = vorlage && (vorlage.daten.fassung || 1) === e.daten.vorlage_version && uebungen.some(u => Number.isInteger(u.daten.heute?.block))
  const neu = passt ? neueFassungBloecke(vorlage.daten, uebungen, werte, new Map([...saetze].map(([k, l]) => [k, l.length]))) : null
  const anders = neu && JSON.stringify(neu) !== JSON.stringify(vorlage.daten.bloecke)
  return <Blatt titel={t('einheit.alle_uebungen')} zu={zu}>{(schliessen) => <>
    <ul class="posten">{uebungen.map((u, j) => {
      const s = stand.staende.get(u.id), gemacht = gemachtText(umfang(u.daten.soll, saetze.get(u.id).map(z => z.daten), werte.get(u.id)), u.daten.soll)
      return <Posten key={u.id} data-uebung={u.id} vorn={<span class="nr">{j + 1}</span>} titel={u.daten.name} klasse={u.id === jetzt ? 'jetzt' : undefined}
        zusatz={fest(s.art === 'ausgelassen' ? t('einheit.ausgelassen_wieder') : s.art === 'fertig' ? [gemacht, t('einheit.rm.' + werte.get(u.id))].filter(Boolean).join(' · ') : gemacht ? t('einheit.angefangen', { was: gemacht }) : sollText(u.daten.soll) || t('einheit.frei_erfassen'))}
        symbol={s.art === 'fertig' ? 'stift' : s.art === 'ausgelassen' ? 'zurueck' : 'weiter'}
        tun={() => (s.art === 'ausgelassen' ? auslassen(u, false) : s.art === 'fertig' ? bearbeiten(u.id) : waehlen(u.id))} />
    })}</ul>
    {anders && <ul class="posten"><Posten titel={t('einheit.uebernehmen', { name: vorlage.daten.name })} zusatz={t('einheit.uebernehmen_text')} symbol="haken" data-neue-fassung tun={async () => {
      const alt = vorlage.daten, fassung = alt.fassung || 1
      await speichern('vorlage', vorlage.id, { ...alt, bloecke: neu, fassung: fassung + 1 }, { basis: standVon(vorlage) })
      // Zurück geht es mit einer weiteren Fassung (sie fällt nie); die Einheit gehört dann zu ihr, denn die Übungen sind dieselben wie beim Start.
      schliessen(); melden(t('einheit.uebernommen', { name: alt.name }), async () => {
        await speichern('vorlage', vorlage.id, { ...alt, fassung: fassung + 2 }); await aendern('einheit', e.id, { vorlage_version: fassung + 2 })
      })
    }} /></ul>}
  </>}</Blatt>
}

/** Ein Wert eines erfassten Satzes; eine Zeit in Minuten steht gerundet da und bleibt genau, solange sie niemand ändert. */
function SatzFeld({ z, feld, name, einheit, minuten = false }) {
  const text = (n) => zahlText(minuten && n !== null ? Math.round(n / 6) / 10 : n)
  return <label class="satz-feld"><Eingabe inputMode={feld === 'last_kg' || minuten ? 'decimal' : 'numeric'} autoComplete="off" enterKeyHint="done" maxLength={7} aria-label={name}
    wert={text(z.daten[feld] ?? null)} uebernehmen={eingabe => {
      const x = zahlAus(eingabe), alt = z.daten[feld] ?? null
      if (x === null && eingabe.trim()) return text(alt) // unlesbar: Der Wert bleibt
      const n = begrenzt(feld, x !== null && minuten ? x * 60 : x)
      if (n !== alt) satzAendern(z.id, feld, n)
      return text(n)
    }}
    onFocus={e => e.currentTarget.select()} onKeyDown={e => { if (e.key === 'Enter') e.currentTarget.blur() }} /><span>{einheit}</span></label>
}

/** Sätze und Antwort einer Übung ändern, während der Einheit und danach (die Endzeit der Einheit bleibt dabei stehen). */
export function SaetzeBlatt({ x, u, zu }) {
  const soll = u.daten.soll || {}, zeilen = x.saetze.get(u.id), liste = saetzeListe(soll, zeilen).filter(s => s.zeilen.length), rm = x.antworten.get(u.id), antwort = rm?.daten.wert
  const katalog = useKatalog(), eigene = useEigene()?.liste.find(y => y.id === u.daten.uebung_id)?.daten?.training
  const [tun] = useEinmal(), [alsZeit, setAlsZeit] = useState(null), [geloescht, setGeloescht] = useState(null)
  const hat = (k) => zeilen.some(z => z.daten[k] != null)
  // Nachgetragenes hat keinen Plan: Ob eine Übung Zeit oder Wiederholungen zählt, sagt dann der Katalog; bei freien und eigenen wählt die Person.
  const mass = katalog?.get(u.daten.uebung_id)?.coach?.dosierung?.messgroesse, plan = soll.dauer_s != null || soll.wiederholungen != null || !!soll.wdh_saetze?.length
  const zeit = hat('dauer_s') || soll.dauer_s != null || (!plan && (alsZeit ?? (mass ? mass !== 'wiederholungen' : !!eigene?.dauer_s)))
  const wdh = hat('wiederholungen') || soll.wiederholungen != null || !!soll.wdh_saetze?.length || !zeit
  const minuten = mass === 'dauer_min' || zeitInMinuten(soll, soll.dauer_s)
  const kg = hat('last_kg') || soll.last_kg != null || soll.last_ab != null || u.daten.uebung_quelle !== 'katalog' || !!katalog?.get(u.daten.uebung_id)?.coach?.lastbar
  const dazu = () => tun(async () => {
    setGeloescht(null)
    const offen = saetzeListe(soll, zeilen).find(s => !s.fertig), nr = offen?.nr ?? Math.max(0, ...zeilen.map(z => z.daten.nr)) + 1, zeitpunkt = x.e.daten.beendet_am || jetztIso()
    if (nr > SATZ_MAX) return
    for (const seite of offen?.offen || seitenVon(soll)) { const v = satzVorgabe(soll, zeilen, nr, seite), letzter = zeilen.at(-1)?.daten; await satzNeu(u.id, nr, seite, { ...v, wiederholungen: v.wiederholungen ?? letzter?.wiederholungen ?? null, dauer_s: v.dauer_s ?? (wdh ? null : letzter?.dauer_s ?? null) }, zeitpunkt) }
  })
  return <Blatt titel={u.daten.name} zu={zu} fuss={(schliessen) => <button type="button" class="hauptknopf" onClick={schliessen}>{t('allgemein.fertig')}</button>}>
    {liste.length > 0 ? <ol class="saetze" data-saetze={u.id}>{liste.flatMap(s => s.zeilen.map(z => { const wo = t('einheit.satz_nr', { nr: s.nr }) + (z.daten.seite ? ', ' + t('timer.seite.' + z.daten.seite) : ''); return <li key={z.id}>
      <span>{t('einheit.satz_nr', { nr: s.nr })}{z.daten.seite && <small>{t('timer.seite.' + z.daten.seite)}</small>}</span>
      {wdh && <SatzFeld z={z} feld="wiederholungen" name={wo + ', ' + t(soll.intervall ? 'einheit.haenge' : 'einheit.wiederholungen')} einheit={t(soll.intervall ? 'einheit.haenge' : 'einheit.wdh')} />}
      {zeit && <SatzFeld key={'dauer' + minuten} z={z} feld="dauer_s" name={wo + ', ' + t(minuten ? 'training.nachtragen_dauer' : 'einheit.sekunden')} einheit={minuten ? t('heute.min') : 's'} minuten={minuten} />}
      {kg && <SatzFeld z={z} feld="last_kg" name={wo + ', ' + t('einheit.last')} einheit="kg" />}
      <button type="button" class="tippfeld" aria-label={t('einheit.satz_loeschen', { was: wo })} data-satz-weg onClick={async () => { await satzLoeschen(z.id); setGeloescht({ was: wo, z }) }}><Symbol name="zu" /></button></li> }))}</ol> : <p class="leise">{t('einheit.keine_saetze')}</p>}
    {geloescht && <p class="pausenzeile" role="status"><span>{t('einheit.satz_geloescht', { was: geloescht.was })}</span><button type="button" class="textknopf" data-satz-zurueck onClick={async () => { const { z } = geloescht; setGeloescht(null); await speichern('satz', z.id, z.daten) }}>{t('allgemein.rueckgaengig')}</button></p>}
    <button type="button" class="nebenknopf" data-satz-dazu onClick={dazu}><Symbol name="plus" />{t('einheit.satz_dazu')}</button>
    {!plan && !mass && !hat('dauer_s') && <button type="button" class="stillknopf" data-zeit-statt onClick={() => setAlsZeit(!zeit)}>{t(zeit ? 'einheit.statt_wdh' : 'einheit.statt_zeit')}</button>}
    <Abschnitt titel={t('einheit.deine_antwort')} unter={t('einheit.antwort_hilfe')}><div class="antworten-klein" role="group" aria-label={t('einheit.deine_antwort')}>{['erledigt', 'zu_einfach', 'zu_schwer'].map(w => <button key={w} type="button" data-antwort={w} aria-pressed={antwort === w} onClick={() => antwortSetzen(u.id, antwort === w ? null : w)}>{t('einheit.rm.' + w)}</button>)}</div>
      {antwort && <details open={!!rm.daten.notiz}><summary>{t('einheit.antwort_notiz')}</summary><Eingabe mehrzeilig rows={3} maxLength={500} aria-label={t('einheit.antwort_notiz')} wert={rm.daten.notiz} placeholder={t('einheit.notiz_platz')} uebernehmen={text => antwortNotiz(u.id, text)} /></details>}</Abschnitt>
  </Blatt>
}

/** Notiz zur Einheit (e) oder zu einer ihrer Übungen (u). */
export function NotizBlatt({ e, u, zu }) {
  const z = e || u
  return <Blatt titel={t(e ? 'einheit.notiz_einheit' : 'einheit.notiz_uebung')} zu={zu} fuss={(schliessen) => <button type="button" class="hauptknopf" onClick={schliessen}>{t('allgemein.fertig')}</button>}>
    {u && <p class="leise">{u.daten.name}</p>}
    <label class="feld"><span class="nur-vorleser">{t('einheit.notiz')}</span><Eingabe mehrzeilig rows={5} maxLength={e ? 2000 : 1000} wert={z.daten.notiz} placeholder={t('einheit.notiz_platz')}
      uebernehmen={text => { if ((z.daten.notiz || '') !== text.trim()) aendern(e ? 'einheit' : 'einheit_uebung', z.id, { notiz: text.trim() || null }) }} /></label>
  </Blatt>
}

/** Ausblenden: nur diese Ausführung oder ausdrücklich die ganze Grundübung (06_Einheit §5); beides lässt sich gleich zurücknehmen. */
export function AusblendenBlatt({ zeile, zu }) {
  const tun = (id, name, schliessen) => async () => { schliessen(); await ausblendenSetzen(id, true); melden(t('einheiten.ausblenden.ok', { name }), () => ausblendenSetzen(id, false)) }
  return <Blatt titel={t('einheiten.ausblenden.knopf')} zu={zu}>{(schliessen) => <>
    <p>{t('einheiten.ausblenden.text')}</p>
    {zeile && <ul class="posten"><Posten titel={t('einheiten.ausblenden.nur_diese')} zusatz={zeile.name} symbol={null} tun={tun(zeile.id, zeile.name, schliessen)} data-nur-diese />
      {zeile.grund_id && <Posten titel={t('einheiten.ausblenden.alle')} zusatz={zeile.grunduebung || zeile.grund_id} symbol={null} tun={tun(zeile.grund_id, zeile.grunduebung || zeile.grund_id, schliessen)} data-familie />}</ul>}
  </>}</Blatt>
}

/** „Stopp, etwas tut weh“: erst sicher aufhören, dann entscheiden. */
export function StoppBlatt({ e, zu }) {
  return <Blatt titel={t('einheit.stopp.titel')} zu={zu} fuss={(schliessen) => <>
    <button type="button" class="hauptknopf" data-beschwerden onClick={async () => { schliessen(); await wegenBeschwerdenBeenden(e.id) }}>{t('einheit.stopp.beschwerden')}</button>
    <button type="button" class="nebenknopf" onClick={async () => { schliessen(); await einheitBeenden(e.id) }}>{t('einheit.beenden')}</button>
    <button type="button" class="stillknopf" onClick={schliessen}>{t('einheit.weiter')}</button></>}>
    <p><b>{t('einheit.stopp.zuerst')}</b></p>
    <p>{t('einheit.stopp.folge')}</p>
    <p class="leise klein">{t('einheit.stopp.notfall')}</p>
  </Blatt>
}
