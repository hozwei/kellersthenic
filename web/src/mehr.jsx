// Mehr: wofür man trainiert, und in Gruppen alles, was nicht täglich dran ist. Dazu der Stand des Abgleichs und die Einstellungen des Geräts.
import { useEffect, useState } from 'preact/hooks'
import { api } from './api.js'
import { t } from './sprache.js'
import { gibtEs, useKatalog, useWert, useZeilen } from './bestand.js'
import { useAusgeblendet } from './zustand.js'
import { holen, metaLesen, metaSchreiben } from './speicher.js'
import { abgleichen } from './abgleich.js'
import { indexLesen, offlineEreignisse, offlineStand } from './offline.js'
import { Abschnitt, Blatt, Buehne, Posten, Seite, Zeilenwahl, leistenfarbe, useAbgleich, useEinmal } from './seite.jsx'
import { Hinweis } from './teile.jsx'
import { geraeteZahl, useGeraete } from './geraete.jsx'
import { useBouldern } from './tage.js'
import { useUnterziele } from './unterziel-daten.js'
import { unterzielName } from '../../gemeinsam/coach/unterziel.js'
import { FARBWAHL, farbenAnwenden, farbwahl, farbwahlSetzen } from './farben.js'
import { TEST_FOLGE, pausenton, pausentonSetzen, useTon, wachHalten, wachHaltenSetzen, wachMoeglich } from './signale.js'
import { anzahl, datumText, tagVon, werteText, zahlText, zeitText, zielName } from './worte.js'

const TABELLE = { eigene_uebung: 'eigene.titel', profil: 'nav.profil', messwert: 'messwert.titel', vorlage: 'training.meine', geraeteauswahl: 'nav.geraete', ziel: 'ziele.titel', unterziel: 'unterziel.titel', sporttag: 'sporttage.titel', test_ergebnis: 'ziele.tests' }
const bereichVon = (tabelle) => t(TABELLE[tabelle] || 'training.verlauf')
/** Die unterlegene Fassung in Worten: Name, Text oder Werte; ohne lesbaren Inhalt leer. */
function fassungText({ tabelle, unterlegen: d, unterlegen_geloescht: weg }) {
  if (weg) return t('abgleich.geloescht')
  if (!d) return ''
  if (tabelle === 'satz') return werteText(d)
  if (tabelle === 'messwert' || tabelle === 'test_ergebnis') return [zahlText(d.wert), d.einheit].filter(Boolean).join(' ')
  return [d.name || d.text, d.notiz].filter(Boolean).join(' · ') || (d.datum ? datumText(d.datum) : d.begonnen_am ? zeitText(d.begonnen_am) : '')
}
/**
 * Überstimmte Fassungen (vom Server), abgelehnte Einträge und solche, die unterwegs aufgehalten werden (beide auf dem Gerät).
 * Ergebnis {konflikte, abgelehnt, haengen, gesehen()}.
 */
function useHinweise() {
  const [x, setX] = useState({ konflikte: [], abgelehnt: [], haengen: [] })
  const { zuletzt, ausgelassen } = useAbgleich()
  const laden = () => {
    api('/ich/konflikte').then(konflikte => setX(v => ({ ...v, konflikte }))).catch(() => {})
    metaLesen('abgelehnt').then(a => setX(v => ({ ...v, abgelehnt: a || [] }))).catch(() => {})
    Promise.all(ausgelassen.map(k => holen(k.tabelle, k.id))).then(l => setX(v => ({ ...v, haengen: l.filter(Boolean) }))).catch(() => {})
  }
  useEffect(laden, [zuletzt])
  const gesehen = async () => {
    if (x.konflikte.length) await api('/ich/konflikte/gesehen', { methode: 'POST', daten: { ids: x.konflikte.map(k => k.id) } }).catch(() => {})
    await metaSchreiben('abgelehnt', [])
    laden()
  }
  return { ...x, gesehen }
}
/** Stand des Abgleichs in zwei, drei Worten. */
function standText(a) {
  if (a.ohneNetz) return a.offen ? t('abgleich.ohne_netz') + ' · ' + t('abgleich.offen', { n: a.offen }) : t('abgleich.ohne_netz')
  if (a.fehler && !a.laeuft) return t('abgleich.fehler')
  return a.laeuft || a.offen > a.ausgelassen.length ? t('abgleich.laeuft') : t('abgleich.aktuell')
}
function AbgleichBlatt({ a, h, zu }) {
  const [tun, laeuft] = useEinmal()
  return <Blatt titel={t('mehr.abgleich')} zu={zu} fuss={<button type="button" class="hauptknopf" data-abgleichen aria-busy={laeuft || a.laeuft || undefined} onClick={() => tun(async () => { await metaSchreiben('abgewiesen', null); await abgleichen() })}>{t('mehr.jetzt_abgleichen')}</button>}>
    <dl class="kennzeilen">
      <div><dt>{t('mehr.stand')}</dt><dd>{standText(a)}</dd></div>
      {a.zuletzt && <div><dt>{t('mehr.zuletzt')}</dt><dd>{zeitText(a.zuletzt)}</dd></div>}
      <div><dt>{t('mehr.offen')}</dt><dd>{a.offen || t('mehr.nichts')}</dd></div>
    </dl>
    <p class="leise klein">{t('mehr.abgleich_text')}</p>
    {h.haengen.length > 0 && <div class="gruppe-eng" data-haengen><h3>{t('abgleich.haengt_titel')}</h3><p class="leise klein">{t('abgleich.haengt_text')}</p>
      <ul class="eintraege">{h.haengen.map(z => { const text = fassungText({ tabelle: z.tabelle, unterlegen: z.daten, unterlegen_geloescht: z.geloescht }); return <li key={z.id}><span>{bereichVon(z.tabelle)}{text && ': ' + text}</span></li> })}</ul></div>}
    {h.konflikte.length > 0 && <div class="gruppe-eng"><h3>{t('abgleich.konflikte_titel')}</h3><p class="leise klein">{t('abgleich.konflikte_text')}</p>
      <ul class="eintraege">{h.konflikte.map(k => <li key={k.id}><span>{bereichVon(k.tabelle)}{fassungText(k) && ': ' + fassungText(k)}<small>{zeitText(k.erstellt_am)}, {t(k.gewinner === 'server' ? 'abgleich.unterlag_geraet' : 'abgleich.unterlag_server')}</small></span></li>)}</ul></div>}
    {h.abgelehnt.length > 0 && <div class="gruppe-eng"><h3>{t('abgleich.abgelehnt_titel')}</h3>
      <ul class="eintraege">{h.abgelehnt.map((x, i) => <li key={i}><span>{bereichVon(x.tabelle)}<small>{t('abgleich.' + String(x.fehler).split('.')[1])}</small></span></li>)}</ul></div>}
    {(h.konflikte.length > 0 || h.abgelehnt.length > 0) && <button type="button" class="nebenknopf" data-gesehen onClick={h.gesehen}>{t('abgleich.gesehen')}</button>}
  </Blatt>
}
/** Einstellungen dieses Geräts für das Training. */
function TrainingBlatt({ zu }) {
  const [ton, setTon] = useState(pausenton), [wach, setWach] = useState(wachHalten)
  const klang = useTon(), [stumm, setStumm] = useState(false)
  const probe = async () => { const an = await klang.bereit(); setStumm(!an); if (!an) return; for (const f of TEST_FOLGE) await new Promise(r => setTimeout(r, klang.spielen(f) * 1000 + 250)) }
  return <Blatt titel={t('mehr.training')} zu={zu}>
    <label class="schalter"><input type="checkbox" data-pausenton checked={ton} onChange={e => { const an = e.currentTarget.checked; pausentonSetzen(an); setTon(an); if (an) klang.bereit().then(da => da && klang.spielen('bereit')) }} /><span>{t('mehr.pausenton')}<small>{t('mehr.pausenton_text')}</small></span></label>
    <label class="schalter"><input type="checkbox" data-wach checked={wach && wachMoeglich()} disabled={!wachMoeglich()} onChange={e => { wachHaltenSetzen(e.currentTarget.checked); setWach(e.currentTarget.checked) }} /><span>{t('mehr.wach')}<small>{t(wachMoeglich() ? 'mehr.wach_text' : 'mehr.wach_fehlt')}</small></span></label>
    <button type="button" class="nebenknopf" data-tonprobe onClick={probe}>{t('mehr.tonprobe')}</button>
    {stumm && <Hinweis art="fehler">{t('mehr.kein_ton')}</Hinweis>}
    <p class="leise klein">{t('mehr.nur_geraet')}</p>
  </Blatt>
}
/** Hell, dunkel oder wie das Gerät: gilt sofort, auch für das offene Blatt. */
function FarbenBlatt({ zu }) {
  const [wahl, setWahl] = useState(farbwahl)
  const setzen = (w) => { farbwahlSetzen(w); farbenAnwenden(); leistenfarbe(); setWahl(w) }
  return <Blatt titel={t('mehr.farben')} zu={zu}>
    <Zeilenwahl name="farben" legende={t('mehr.farben')} setzen={setzen} werte={FARBWAHL.map(w => ({ wert: w, name: t('mehr.farben_' + w), an: w === wahl, zusatz: w === 'geraet' ? t('mehr.farben_text') : null }))} />
    <p class="leise klein">{t('mehr.nur_geraet')}</p>
  </Blatt>
}
/** Wie viele Anleitungen ohne Netz da sind: „alle“ oder „40 %“. */
function useAnleitungen() {
  const [x, setX] = useState(null)
  useEffect(() => { const f = () => offlineStand().then(setX).catch(() => {}); f(); offlineEreignisse.addEventListener('neu', f); offlineEreignisse.addEventListener('block', f); return () => { offlineEreignisse.removeEventListener('neu', f); offlineEreignisse.removeEventListener('block', f) } }, [])
  return x && x.von ? (x.n === x.von ? t('mehr.alle') : Math.floor(x.n / x.von * 100) + ' %') : null
}

/** Eine Gruppe von Zeilen; zeilen: [Posten]. */
const Gruppe = ({ titel, unter, klasse, children }) => <Abschnitt titel={titel} unter={unter} klasse={klasse}><ul class="posten">{children}</ul></Abschnitt>

export function Mehr({ ich }) {
  const ziele = useZeilen('ziel'), profil = useZeilen('profil')?.[0]?.daten, tests = useZeilen('test_ergebnis'), eigene = useZeilen('eigene_uebung'), menge = useAusgeblendet(), katalog = useKatalog(), ausgeblendet = [...menge].filter(id => gibtEs(katalog, id))
  const ix = useWert(indexLesen), { d } = useGeraete(), a = useAbgleich(), h = useHinweise(), anleitungen = useAnleitungen(), bouldert = useBouldern()
  const [blatt, setBlatt] = useState(null), [eingereicht, setEingereicht] = useState(null), uz = useUnterziele()?.aktiv
  const admin = ich.rolle === 'admin'
  useEffect(() => { if (admin) api('/eigene/pruefung?status=eingereicht').then(l => setEingereicht(l.length)).catch(() => {}) }, [admin])
  if (!ziele) return <Seite titel={t('nav.mehr')} rechts={ich.name}><p class="laden" role="status">{t('allgemein.laedt')}</p></Seite>
  const aktiv = ziele.filter(z => z.daten.aktiv).sort((x, y) => x.daten.rang - y.daten.rang), haupt = aktiv[0], neben = aktiv.slice(1)
  const getestet = (tests || []).map(x => x.daten.gemessen_am).filter(Boolean).sort().at(-1)
  const text = haupt ? zielName(haupt.daten) : t('mehr.ein_ziel')
  const offen = h.konflikte.length + h.abgelehnt.length + h.haengen.length
  return <Seite titel={t('nav.mehr')} rechts={ich.name}>
    <Buehne><h1 class="frage">{t(haupt ? 'mehr.dafuer' : 'mehr.kein_ziel')}</h1><p class={text.length > 40 ? 'ansage ansage-lang' : 'ansage'}>{text}</p>
      {neben.length > 0 && <p class="leise buehne-fuss">{t(neben.length === 1 ? 'mehr.nebenziel' : 'mehr.nebenziele', { liste: neben.map(z => zielName(z.daten)).join(', ') })}</p>}
      {uz && <p class="leise buehne-fuss">{t('unterziel.zeile', { name: unterzielName(uz) })}</p>}</Buehne>
    <div class="weiteres"><div class="spalten"><div>
      <Gruppe titel={t('mehr.coach')}>
        <Posten href="#ziele" titel={t('nav.ziele')} angabe={aktiv.length ? t('mehr.aktiv', { n: aktiv.length }) : t('mehr.keine')} />
        <Posten href="#profil" titel={t('nav.profil')} angabe={profil?.erfahrung ? t('profil.erfahrung.' + profil.erfahrung) : null} />
        <Posten href="#ziele/sporttage" titel={t(bouldert ? 'sporttage.titel' : 'sporttage.titel_ohne')} />
        <Posten href="#test" titel={t('ziele.tests')} angabe={getestet ? t('mehr.getestet', { tag: datumText(tagVon(getestet)).replace(/^\S+ /, '') }) : t('mehr.noch_keine')} /></Gruppe>
      <Gruppe titel={t('nav.uebungen')}>
        <Posten href="#eigene" titel={t('eigene.titel')} angabe={eigene?.length || t('mehr.keine')} />
        <Posten href="#ausgeblendet" titel={t('mehr.ausgeblendete')} angabe={ausgeblendet.length || t('mehr.keine')} /></Gruppe>
      <Gruppe titel={t('mehr.geraete')}>
        {(d?.orte || []).map(o => <Posten key={o.id} href={'#geraete/' + o.id} titel={o.name} angabe={t('geraete.zahl', geraeteZahl(o))} />)}
        {!d?.orte.length && <Posten href="#geraete" titel={t('nav.geraete')} />}</Gruppe>
      </div><div>
      <Gruppe titel={t('mehr.app')}>
        <Posten href="#konto" titel={t('nav.konto')} />
        <Posten tun={() => setBlatt('abgleich')} titel={t('mehr.abgleich')} angabe={offen ? anzahl('mehr.hinweis', offen) : standText(a)} data-abgleich-zeile />
        <Posten tun={() => setBlatt('training')} titel={t('mehr.training')} data-training-einstellungen />
        <Posten tun={() => setBlatt('farben')} titel={t('mehr.farben')} angabe={t('mehr.farben_' + farbwahl())} data-farben />
        {/* Der Offline-Stand kommt später. Die Zeile bleibt stehen, damit die Schaltflächen darunter beim Tippen nicht verrutschen. */}
        <li><p class="posten-ruhig">{t('mehr.anleitungen')}{anleitungen ? <span class="angabe">{anleitungen}</span> : <span class="leise">–</span>}</p></li>
        <Posten href="#fachpruefung" titel={t('nav.fachpruefung')} />
        <Posten href="#lizenzen" titel={t('nav.lizenzen')} />
        <Posten tun={ich.abmelden} titel={t('nav.abmelden')} symbol={null} data-abmelden /></Gruppe>
      {admin && <Gruppe titel={t('mehr.verwaltung')} unter={t('mehr.nur_admin')}>
        <Posten href="#pruefung" titel={t('nav.pruefung')} angabe={eingereicht === null ? null : eingereicht || t('mehr.keine')} />
        <Posten href="#bestand" titel={t('nav.bestand')} />
        <Posten href="#katalog" titel={t('nav.katalog')} angabe={ix?.katalog?.version ?? null} />
        <Posten href="#benutzer" titel={t('nav.benutzer')} />
        <Posten href="#verbindungen" titel={t('nav.verbindungen')} />
        <Posten href="#sicherungen" titel={t('nav.sicherungen')} /></Gruppe>}
    </div></div></div>
    {blatt === 'abgleich' && <AbgleichBlatt a={a} h={h} zu={() => setBlatt(null)} />}
    {blatt === 'training' && <TrainingBlatt zu={() => setBlatt(null)} />}
    {blatt === 'farben' && <FarbenBlatt zu={() => setBlatt(null)} />}
  </Seite>
}
