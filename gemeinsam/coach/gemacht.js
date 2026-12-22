// Was wirklich gemacht wurde (Fachkonzept 07_Entwicklung Abschnitt 2, 05_Belastung Abschnitt 3): Eingetragene Sätze gehen dem Plan
// vor. Wer 8 geplante Wiederholungen auf 6 korrigiert, bekommt beim nächsten Mal 6 (vorgabe.js); wer mehr schafft, das. Ohne
// eingetragene Sätze gilt der Plan als bestätigt („Erledigt“ heißt: wie geplant).
import { REGELN } from './belastung.js'
import { sollAusStufe, stufeAusSoll } from './katalog.js'
import { vorgabeListe } from './entwicklung.js'

const STUFEN = ['leicht', 'regulaer', 'hoch']

/**
 * Eingetragene Werte je Satz in der Messgröße der Übung: bei „je Seite“ zählt die schwächere Seite, Sätze ohne Wert oder mit 0 zählen
 * nicht. saetze: [{nr, wiederholungen, dauer_s}]
 * @returns {{wdh: boolean, werte: number[]}}
 */
function eingetragen(soll, saetze, dos) {
  const wdh = soll?.wiederholungen != null || !!soll?.wdh_saetze?.length ? true : soll?.dauer_s != null ? false
    : dos ? dos.messgroesse === 'wiederholungen' : (saetze || []).some(s => s.wiederholungen != null)
  const je = new Map()
  for (const s of saetze || []) {
    const w = Number(wdh ? s.wiederholungen : s.dauer_s)
    if (w > 0) je.set(s.nr, Math.min(je.get(s.nr) ?? Infinity, w))
  }
  return { wdh, werte: [...je].sort((a, b) => a[0] - b[0]).map(x => x[1]) }
}

/** Soll aus einer Liste von Werten je Satz. */
const alsSoll = (basis, wdh, werte) => {
  const y = { ...basis, saetze: werte.length }
  delete y.wdh_saetze
  if (wdh) { y.wiederholungen = Math.max(...werte); if (new Set(werte).size > 1) y.wdh_saetze = werte } else y.dauer_s = Math.min(...werte)
  return y
}

/**
 * Das Soll eines Termins, wie es für die nächste Vorgabe zählt. Fehlen eingetragene Sätze, gelten sie wie geplant, aber höchstens so viel
 * wie der schwächste eingetragene. Die Stufe folgt dem Ergebnis: unter dem Bereich der normalen Stufe war es eine leichte Ausführung,
 * mit allen gemachten Sätzen; eine leicht geplante zählt als normale, wenn Sätze und Umfang deren Untergrenze erreichen. Hängen in
 * Intervallen bleibt beim Plan.
 */
export function gemachtesSoll(soll, saetze, coach) {
  const dos = coach?.dosierung?.stufen?.leicht ? coach.dosierung : null
  if (soll?.intervall || dos?.intervall) return soll
  const { wdh, werte } = eingetragen(soll, saetze, dos)
  if (dos && wdh !== (dos.messgroesse === 'wiederholungen')) return soll
  const plan = vorgabeListe(soll) || [], geplant = STUFEN.includes(soll?.stufe) ? soll.stufe : null
  // Wie geplant gemacht bleibt der Plan. Liegt er selbst nicht in seiner geprüften Stufe (korrigiert, eigene Vorlage), zählt er auch ohne
  // eingetragene Sätze wie eingetragen: höchstens bis zu ihrer Obergrenze.
  const p = dos?.messgroesse === 'dauer_min' ? null : dos?.stufen[geplant]
  const geprueft = !p || (plan.length <= p.saetze[1] && plan.every(w => w >= p.bereich[0] && w <= p.bereich[1]))
  if (!werte.length && !geprueft) werte.push(...plan)
  if (!werte.length) return soll
  if (dos?.messgroesse === 'dauer_min') return { ...soll, stufe: stufeAusSoll(dos, { dauer_s: Math.max(...werte) }), saetze: 1, dauer_s: Math.max(...werte) }
  const min = Math.min(...werte)
  const liste = [...werte, ...plan.slice(werte.length).map(x => Math.min(x, min))]
  if (!dos) return alsSoll(soll, wdh, liste.slice(0, 20))
  const R = dos.stufen.regulaer
  // Eine Stufe braucht ihre Mindestzahl an Sätzen in ihrem Bereich; ein zusätzlicher schwächerer Satz ändert daran nichts und fällt weg.
  const gute = (x) => liste.filter(w => w >= x.bereich[0]), reicht = (x) => !!x && gute(x).length >= x.saetze[0]
  const stufe = geplant === 'hoch' && reicht(dos.stufen.hoch) ? 'hoch' : reicht(R) ? 'regulaer' : 'leicht'
  if (stufe === geplant && geprueft && JSON.stringify(liste) === JSON.stringify(plan)) return soll
  const rahmen = dos.stufen[stufe === 'leicht' ? geplant ?? belastungsstufe(soll, saetze, coach) : stufe] ?? dos.stufen.leicht
  return alsSoll({ ...sollAusStufe(dos, stufe), ...(soll?.pause_s != null && stufe === geplant ? { pause_s: soll.pause_s } : {}), ...(soll?.seitenweise ? { seitenweise: true } : {}) }, wdh,
    (stufe === 'leicht' ? liste : gute(rahmen)).slice(0, rahmen.saetze[1]).map(w => Math.max(1, Math.min(w, rahmen.bereich[1]))))
}

/**
 * Stufe, mit der ein Termin für die Erholung zählt: mindestens die geplante; mehr eingetragene Sätze oder Umfang erhöhen sie. Ohne
 * geplante Stufe (freies Training, eigene Vorlage) die aus den eingetragenen Sätzen, sonst vorsichtig die normale.
 */
export function belastungsstufe(soll, saetze, coach) {
  const dos = coach?.dosierung?.stufen?.leicht ? coach.dosierung : null
  const geplant = STUFEN.includes(soll?.stufe) ? soll.stufe : null
  const { wdh, werte } = eingetragen(soll, saetze, dos)
  const ist = dos && werte.length ? stufeAusSoll(dos, { saetze: werte.length, ...(wdh ? { wdh_saetze: werte } : { dauer_s: Math.max(...werte) }) }) : null
  if (!geplant) return ist ?? REGELN.erholung.stufe_ohne_angabe
  return ist && STUFEN.indexOf(ist) > STUFEN.indexOf(geplant) ? ist : geplant
}
