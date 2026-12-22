// Katalog der Installation (Admins): Stand, Konflikte nach einem Update mit Wahl der Fassung.
import { useEffect, useState } from 'preact/hooks'
import { api } from './api.js'
import { t } from './sprache.js'
import { Meldung } from './teile.jsx'
import { Abschnitt, Buehne, Posten, Seite, melden, useEinmal } from './seite.jsx'
import { anzahl } from './worte.js'

const zeigen = (w) => (w === undefined || w === null ? '–' : Array.isArray(w) ? w.join(' · ') : typeof w === 'object' ? Object.values(w).filter(x => x !== null && typeof x !== 'object').join(' · ') : String(w))

export function KatalogVerwaltung() {
  const [stand, setStand] = useState(null), [konflikte, setKonflikte] = useState(null), [fehler, setFehler] = useState(null), [nurEiner, laeuft] = useEinmal()
  const laden = () => Promise.all([api('/katalog/stand').then(setStand), api('/katalog/konflikte').then(setKonflikte)]).catch(setFehler)
  useEffect(() => { laden() }, [])
  const waehlen = (k, wahl) => nurEiner(async () => { setFehler(null); try { await api('/katalog/konflikte/' + k.id, { methode: 'POST', daten: { wahl } }); await laden(); melden(t('katalog.gespeichert')) } catch (e) { setFehler(e) } })
  return <Seite titel={t('nav.katalog')} zurueck="mehr">
    <Buehne><h1 class="ansage">{!konflikte ? t('allgemein.laedt') : konflikte.length ? anzahl('katalog.offen', konflikte.length) : t('katalog.keine_konflikte')}</h1>
      <p class="leise buehne-text">{stand && t('katalog.stand', { version: stand.version ?? '–', anzahl: stand.im_image })}</p></Buehne>
    <div class="weiteres"><Meldung fehler={fehler} />
      {konflikte?.map(k => {
        const felder = [...new Set([...Object.keys(k.anpassung), ...Object.keys(k.neu).filter(f => JSON.stringify(k.neu[f]) !== JSON.stringify(k.alt[f]))])]
        return <Abschnitt key={k.id} titel={k.neu.name ?? k.uebung_id} unter={t('katalog.update_auf', { v: k.katalog_version ?? '–' })} data-konflikt={k.uebung_id}>
          {felder.map(f => <div key={f}><h3>{t('katalog.feld.' + f)}</h3><dl class="kennzeilen">{['alt', 'neu', 'anpassung'].map(w => <div key={w}><dt>{t('katalog.' + (w === 'anpassung' ? 'deine' : w))}</dt><dd>{zeigen(k[w][f])}</dd></div>)}</dl></div>)}
          <p class="leise klein">{t('katalog.konflikt_hinweis')}</p>
          <div class="paar"><button type="button" class="nebenknopf" data-wahl="anpassung" disabled={laeuft} onClick={() => waehlen(k, 'anpassung')}>{t('katalog.wahl_anpassung')}</button>
            <button type="button" class="nebenknopf" data-wahl="neu" disabled={laeuft} onClick={() => waehlen(k, 'neu')}>{t('katalog.wahl_neu')}</button></div>
          <ul class="posten"><Posten href={'#uebung/' + k.uebung_id} titel={t('uebung.ganze_seite')} /></ul></Abschnitt>
      })}
      {stand && <Abschnitt titel={t('katalog.installation')} unter={t('katalog.hinweis')}><dl class="kennzeilen">
        <div><dt>{t('katalog.angepasst')}</dt><dd>{stand.angepasst}</dd></div><div><dt>{t('katalog.ausgeblendet')}</dt><dd>{stand.ausgeblendet}</dd></div></dl>
        <ul class="posten"><Posten href="#uebungen" titel={t('nav.uebungen')} /></ul></Abschnitt>}
    </div>
  </Seite>
}
