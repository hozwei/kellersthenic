// Hangboard: Seite und Griff am Board wählen, dazu die passenden Übungen und die eigenen Grifftrainings. „Grifftraining anlegen“ öffnet den
// Editor mit diesem Griff; Sätze und Haltezeit trägt die Person ein, die App gibt für einen neuen Griff keine Zahlen vor.
import { useState } from 'preact/hooks'
import { t } from './sprache.js'
import { Auswahl, Hinweis } from './teile.jsx'
import { Abschnitt, Buehne, Posten, Seite, Wahl, fragen } from './seite.jsx'
import { indexLesen, uebersichtLesen } from './offline.js'
import { useWert, useZeilen } from './bestand.js'
import { griffTraining, useVorlagenpruefung, vorlageText } from './vorlage.jsx'
import { entwurfLesen } from './entwurf.js'
import { BoardZeichnung, griffName } from './board.jsx'
import { GRIFFE } from '../../gemeinsam/einheiten.js'
import { UEBUNG_BOARD } from '../../gemeinsam/board.js'

const SEITEN = [1, 2, 3, 4], START = { 1: 'bm_leiste_32', 2: 't10_pocket2', 3: 'wg_rund', 4: 'lb_l_35' }
/** Steht ein Hangboard im Bestand? 'da', 'aus' (nicht angehakt) oder null (gibt es nicht oder noch nicht geladen). */
export const boardStand = (ix) => (!ix ? null : (ix.verfuegbar || []).some(id => UEBUNG_BOARD[id]) ? 'da' : (ix.nicht_gewaehlt || []).some(id => UEBUNG_BOARD[id]) ? 'aus' : null)

export function Hangboard() {
  const ix = useWert(indexLesen), u = useWert(uebersichtLesen), vorlagen = useZeilen('vorlage'), pruefung = useVorlagenpruefung(vorlagen)
  // Die Wahl gehört zum Eintrag im Verlauf: Von einer Übung zurück steht man wieder am selben Griff.
  const [w, setW] = useState(() => history.state?.board || { seite: 1, griff: START[1] })
  const waehlen = (n) => { setW(n); history.replaceState({ ...history.state, board: n }, '') }
  const { seite, griff } = w, name = t('einheiten.griff.' + griff)
  const alle = (u?.uebungen || []).filter(x => UEBUNG_BOARD[x.id]?.seite === seite && (x.liste ?? 'Auswahl') === 'Auswahl')
  const hier = alle.filter(x => UEBUNG_BOARD[x.id].griffe.includes(griff)), andere = alle.filter(x => !hier.includes(x))
  const eigene = (vorlagen || []).filter(v => v.daten.art === 'grifftraining').sort((a, b) => a.daten.name.localeCompare(b.daten.name, 'de'))
  const zeile = (x, mitGriff) => <Posten key={x.id} href={'#uebung/' + x.id} titel={x.name} zusatz={mitGriff ? griffName(UEBUNG_BOARD[x.id].griffe) : undefined} data-board-uebung={x.id} />
  const anlegen = async () => {
    const offen = entwurfLesen('vorlage', 'neu')?.w
    if (offen?.bloecke?.length && !(await fragen({ titel: t('hangboard.entwurf_titel'), text: t('hangboard.entwurf_text', { name: offen.name || t('vorlage.neu') }), ja: t('hangboard.entwurf_ja') }))) return
    griffTraining(seite, griff)
    location.hash = '#vorlage/neu'
  }
  return <Seite titel={t('hangboard.titel')} zurueck={history.state?.von || 'training'}>
    <Buehne klasse="buehne-board"><h1 class="ansage">{t('hangboard.frage')}</h1>
      <Wahl name="board-seite" legende={t('einheiten.board.seite')} werte={SEITEN.map(s => [String(s), t('hangboard.seite_' + s)])} wert={String(seite)} setzen={s => waehlen({ seite: Number(s), griff: Number(s) === seite ? griff : START[s] })} />
      <BoardZeichnung seite={seite} griffe={[griff]} waehlen={g => waehlen({ seite, griff: g })} />
      <Auswahl label={t('einheiten.board.griff')} name="board-griff" wert={griff} setzen={g => waehlen({ seite, griff: g })} optionen={GRIFFE[seite].map(g => [g, t('einheiten.griff.' + g)])} /></Buehne>
    <div class="daumen"><button type="button" class="hauptknopf" data-griff-neu onClick={anlegen}>{t('hangboard.anlegen')}</button></div>
    <div class="weiteres">
      {boardStand(ix) === 'aus' && <Hinweis>{t('hangboard.nicht_angehakt')} <a href="#geraete">{t('nav.geraete')}</a></Hinweis>}
      {eigene.length > 0 && <Abschnitt titel={t('hangboard.eigene')}><ul class="posten">{eigene.map(v => <Posten key={v.id} href={'#vorlage/' + v.id + '/starten'} titel={v.daten.name} zusatz={vorlageText(v.daten, ix?.orte)} data-vorlage={v.id}>
        {pruefung.get(v.id)?.bloecke.some(b => b.status === 'nicht_gewaehlt') && <small class="warnung">{t('hangboard.nicht_angehakt')}</small>}</Posten>)}</ul></Abschnitt>}
      <Abschnitt titel={t('hangboard.uebungen')} unter={name}>{hier.length ? <ul class="posten">{hier.map(x => zeile(x))}</ul> : u && <p class="leise">{t('hangboard.keine')}</p>}</Abschnitt>
      {andere.length > 0 && <Abschnitt titel={t('hangboard.andere')}><ul class="posten">{andere.map(x => zeile(x, true))}</ul></Abschnitt>}
    </div>
  </Seite>
}
