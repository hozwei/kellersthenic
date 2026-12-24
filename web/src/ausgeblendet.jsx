// Für mich ausgeblendete Ausführungen und Grundübungen: Liste zum Wiedereinblenden und der Stand auf der Übungsseite.
import { useMemo } from 'preact/hooks'
import { t } from './sprache.js'
import { uebersichtLesen } from './offline.js'
import { gibtEs, useKatalog, useWert } from './bestand.js'
import { Buehne, Seite, melden } from './seite.jsx'
import { anzahl } from './worte.js'
import { ausblendenSetzen, useAusgeblendet } from './zustand.js'

/** Seite #ausgeblendet. */
export function Ausgeblendet() {
  const menge = useAusgeblendet(), u = useWert(uebersichtLesen), katalog = useKatalog(), titel = t('einheiten.ausgeblendet.titel')
  const namen = useMemo(() => {
    const m = new Map()
    for (const x of u?.uebungen || []) { m.set(x.id, x.name); if (x.grund_id && x.grunduebung && !m.has(x.grund_id)) m.set(x.grund_id, x.grunduebung) }
    return m
  }, [u])
  const liste = [...menge].filter(id => gibtEs(katalog, id)).sort((a, b) => (namen.get(a) || a).localeCompare(namen.get(b) || b, 'de'))
  const einblenden = async (id) => { await ausblendenSetzen(id, false); melden(t('einheiten.ausgeblendet.wieder', { name: namen.get(id) || id }), () => ausblendenSetzen(id, true)) }
  return <Seite titel={titel} zurueck="mehr">
    <Buehne><h1 class="ansage">{liste.length ? anzahl('einheiten.ausgeblendet.zahl', liste.length) : t('einheiten.ausgeblendet.leer')}</h1><p class="leise buehne-text">{t(liste.length ? 'einheiten.ausgeblendet.text' : 'einheiten.ausgeblendet.leer_text')}</p></Buehne>
    <div class="weiteres"><ul class="eintraege">{liste.map(id => <li key={id} data-ausgeblendet={id}>
      <span>{id.startsWith('UEB-') ? <a href={'#uebung/' + id}>{namen.get(id) || id}</a> : namen.get(id) || id}<small>{t(id.startsWith('GRU-') ? 'einheiten.ausgeblendet.familie' : 'einheiten.ausgeblendet.ausfuehrung')}</small></span>
      <button type="button" class="nebenknopf" onClick={() => einblenden(id)}>{t('einheiten.ausgeblendet.einblenden')}</button></li>)}</ul></div>
  </Seite>
}
