// Katalog der Installation (Admins): Stand, Konflikte nach einem Update mit Wahl der Fassung.
import { useEffect, useState } from 'preact/hooks'
import { api } from './api.js'
import { t } from './sprache.js'
import { Meldung } from './teile.jsx'

const zeigen = (w) => w === undefined ? '–' : Array.isArray(w) ? w.join(' · ') : typeof w === 'object' && w ? JSON.stringify(w) : String(w)

export function KatalogVerwaltung() {
  const [stand, setStand] = useState(null)
  const [konflikte, setKonflikte] = useState(null)
  const [fehler, setFehler] = useState(null)
  const laden = () => Promise.all([api('/katalog/stand').then(setStand), api('/katalog/konflikte').then(setKonflikte)]).catch(setFehler)
  useEffect(() => { laden() }, [])
  async function waehlen(k, wahl) { setFehler(null); try { await api('/katalog/konflikte/' + k.id, { methode: 'POST', daten: { wahl } }); await laden() } catch (e) { setFehler(e) } }
  return <>
    <Meldung fehler={fehler} />
    {stand && <section class="karte">
      <p>{t('katalog.stand', { version: stand.version ?? '–', anzahl: stand.im_image })}</p>
      <p class="leise">{t('katalog.zahlen', { ausgeblendet: stand.ausgeblendet, angepasst: stand.angepasst, konflikte: stand.konflikte })}</p>
      <p class="leise">{t('katalog.hinweis')} <a href="#uebungen">{t('nav.uebungen')}</a></p>
    </section>}
    <h2>{t('katalog.konflikte')}</h2>
    {konflikte && !konflikte.length && <p>{t('katalog.keine_konflikte')}</p>}
    {konflikte?.map(k => {
      const felder = [...new Set([...Object.keys(k.anpassung), ...Object.keys(k.neu).filter(f => JSON.stringify(k.neu[f]) !== JSON.stringify(k.alt[f]))])]
      return <section key={k.id} class="karte">
        <h3><a href={'#uebung/' + k.uebung_id}>{k.neu.name ?? k.uebung_id}</a> <span class="leise">· {k.uebung_id} · {t('katalog.update_auf', { v: k.katalog_version ?? '–' })}</span></h3>
        <div class="tabelle"><table>
          <thead><tr><th>{t('katalog.feld')}</th><th>{t('katalog.alt')}</th><th>{t('katalog.neu')}</th><th>{t('katalog.deine')}</th></tr></thead>
          <tbody>{felder.map(f => <tr key={f}><th>{t('katalog.feld.' + f)}</th><td>{zeigen(k.alt[f])}</td><td>{zeigen(k.neu[f])}</td><td>{zeigen(k.anpassung[f])}</td></tr>)}</tbody>
        </table></div>
        <p class="leise">{t('katalog.konflikt_hinweis')}</p>
        <div class="aktionen">
          <button class="zweit" onClick={() => waehlen(k, 'anpassung')}>{t('katalog.wahl_anpassung')}</button>
          <button class="zweit" onClick={() => waehlen(k, 'neu')}>{t('katalog.wahl_neu')}</button>
        </div>
      </section>
    })}
  </>
}
