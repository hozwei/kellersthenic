// Was wirklich gemacht wurde (Fachkonzept 07_Entwicklung Abschnitt 2, 05_Belastung Abschnitt 3): Eingetragene Sätze gehen dem Plan
// vor. Wer 8 geplante Wiederholungen auf 6 korrigiert, bekommt beim nächsten Mal 6 (vorgabe.js); wer mehr schafft, das. Ohne
// eingetragene Sätze gilt der Plan als bestätigt („Erledigt“ heißt: wie geplant). Begann ein Termin unter einer älteren Dosierung des
// Katalogs, wird er auf die heutige gebracht; eigene Vorgaben der Person bleiben, wie sie sind.
import { REGELN } from './belastung.js'
import { sollAusStufe, stufeAusSoll, stufeFremd } from './katalog.js'
import { vorgabeListe } from './entwicklung.js'

const STUFEN = ['leicht', 'regulaer', 'hoch'], BESTAETIGT = ['erledigt', 'zu_einfach']
/** Klassen der Prüfung, bei denen ein Schritt keinen Sinn hat: Dehnen und Mobilisieren brauchen Regelmäßigkeit, keine Steigerung. */
export const OHNE_SCHRITT = ['dehnen', 'mobil']
/** Klassen der Prüfung mit einer hohen Stufe; einzelne Übungen darin haben keine (mehr). */
const MIT_HOCH = ['kraft', 'kraft_klein', 'halten', 'schnellkraft']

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

/** Begann ein Termin unter einer älteren Dosierung dieser Übung? stand: Katalogstand seiner Einheit („1.34“); unbekannt heißt nein. */
export function dosierungAlt(stand, coach) {
  const zahlen = (v) => (typeof v === 'string' && /^\d+(\.\d+)*$/.test(v) ? v.split('.').map(Number) : null)
  const a = zahlen(stand), b = coach?.dosierung ? zahlen(coach.dosierung_seit) : null
  if (!a || !b) return false
  for (let i = 0; i < Math.max(a.length, b.length); i++) if ((a[i] ?? 0) !== (b[i] ?? 0)) return (a[i] ?? 0) < (b[i] ?? 0)
  return false
}
/** Steht ein Termin in der Messgröße der heutigen Dosierung? Ohne Plan entscheiden die eingetragenen Sätze. */
export function messgroessePasst(soll, coach, saetze = []) {
  const dos = coach?.dosierung
  if (!dos?.stufen?.leicht) return true
  const wdh = dos.messgroesse === 'wiederholungen', hat = (k) => (saetze || []).some(s => Number(s[k]) > 0)
  if (soll?.wiederholungen != null || soll?.wdh_saetze?.length) return wdh
  if (soll?.dauer_s != null) return !wdh
  return wdh ? hat('wiederholungen') || !hat('dauer_s') : hat('dauer_s') || !hat('wiederholungen')
}
/** Gibt eine Methode die Zahl fest vor (21 Teilbögen)? Dann sagen Wiederholungen aus einer älteren Dosierung so wenig wie eine andere Messgröße. Zwei oder drei Lösungen im Handstand sind keine Methode, nur wenig. */
export const methodenzahl = ({ stufen: { leicht, regulaer } }) => !!regulaer && leicht.bereich[0] >= 10 && leicht.bereich[0] === leicht.bereich[1] && regulaer.bereich[0] === regulaer.bereich[1]
/** Sind alle Sätze eines Termins eingetragen, bei „je Seite“ auf beiden Seiten? */
export const vollstaendig = (u) => u.saetze > 0 && u.saetze >= (vorgabeListe(u.soll) ? (u.soll.saetze || 1) * (u.soll.seitenweise ? 2 : 1) : 1)
/** Stufe eines Termins in der heutigen Dosierung: die geplante (gibt es „hoch“ nicht mehr, die normale), ohne Angabe nach der Zahl der Sätze. */
export function stufeHeute(soll, saetze, coach) {
  const x = coach.dosierung.stufen, n = Math.max(Number(soll?.saetze) || 0, new Set((saetze || []).filter(s => Number(s.wiederholungen) > 0 || Number(s.dauer_s) > 0).map(s => s.nr)).size)
  if (STUFEN.includes(soll?.stufe)) return x[soll.stufe] ? soll.stufe : soll.stufe === 'hoch' && x.regulaer ? 'regulaer' : 'leicht'
  return x.regulaer && n >= x.regulaer.saetze[0] ? 'regulaer' : 'leicht'
}
/** Lag der Plan eines Termins ganz unter der heutigen Untergrenze seiner Stufe (früher ab 8, heute ab 12 Wiederholungen)? */
const planDarunter = (soll, saetze, coach) => { const l = vorgabeListe(soll), x = coach.dosierung.stufen[stufeHeute(soll, saetze, coach)]; return !!l && l.every(w => w < x.bereich[0]) }
/**
 * Sagen die Zahlen eines Termins aus einer älteren Dosierung heute nichts mehr: andere Messgröße, feste Zahl einer Methode oder ein Plan unter der
 * heutigen Untergrenze? ist_plan: false, wenn soll schon das Geschaffte ist; dann heißt eine kleine Zahl nur, dass weniger ging.
 */
export const zaehltAnders = (soll, saetze, coach, ist_plan = true) => !coach.dosierung.intervall && (!messgroessePasst(soll, coach, saetze) || (coach.dosierung.messgroesse !== 'dauer_min' && (methodenzahl(coach.dosierung) || (ist_plan && planDarunter(soll, saetze, coach)))))
/** Beginnt die leichte Stufe heute unter dem, was damals geplant war, je Satz oder mit weniger Sätzen? In einer anderen Messgröße lässt sich das nicht sagen. */
export function jetztLeichter(soll, coach) {
  const damals = vorgabeListe(soll), L = coach.dosierung.stufen.leicht
  return !!damals && messgroessePasst(soll, coach) && (L.bereich[0] < Math.min(...damals) || (L.bereich[0] === Math.min(...damals) && L.saetze[0] < damals.length))
}
/** Plan eines Termins aus einer älteren Dosierung mit Stufe, Pause und Seiten der heutigen; die Menge kürzt danach gemachtesSoll. */
function aufHeute(soll, saetze, coach) {
  const dos = coach.dosierung, stufe = stufeHeute(soll, saetze, coach), y = { ...soll, stufe }
  delete y.seitenweise
  delete y.pause_s
  if (dos.je_seite) y.seitenweise = true
  if (dos.stufen[stufe].pause_s != null && (y.saetze || 1) > 1) y.pause_s = dos.stufen[stufe].pause_s
  return y
}

/**
 * Das Soll eines Termins, wie es für die nächste Vorgabe zählt. Fehlen eingetragene Sätze, gelten sie wie geplant, aber höchstens so viel
 * wie der schwächste eingetragene. Die Stufe folgt dem Ergebnis: unter dem Bereich der normalen Stufe war es eine leichte Ausführung,
 * mit allen gemachten Sätzen; eine leicht geplante zählt als normale, wenn Sätze und Umfang deren Untergrenze erreichen. Hängen in
 * Intervallen bleibt beim Plan. alt: Der Termin begann unter einer älteren Dosierung (dosierungAlt); dann gelten ihre heutige Obergrenze,
 * Stufe, Pause und Seite. Zählt der Termin heute etwas anderes (zaehltAnders), wird keine Zahl übernommen, sondern die Untergrenze derselben Stufe (der leichten,
 * wenn weniger geschafft als geplant war). Eine Stufe, die es nicht mehr gibt, wird auch ohne alt die normale. ist_plan: wie bei zaehltAnders.
 */
export function gemachtesSoll(soll, saetze, coach, alt = false, ist_plan = true) {
  const dos = coach?.dosierung?.stufen?.leicht ? coach.dosierung : null
  if (soll?.intervall || dos?.intervall) return soll
  // Eine Vorgabe der Person in ihrer eigenen Messgröße bleibt, auch eine offene (Griff und Seite am Board); ganz ohne Vorgabe ließe sich aus
  // solchen Sätzen gar nichts ableiten.
  if (dos && (alt || !Object.keys(soll || {}).length) && (!messgroessePasst(soll, coach, saetze) || (alt && zaehltAnders(soll, saetze, coach, ist_plan)))) {
    const damals = eingetragen(soll, saetze, null).werte, geplant = vorgabeListe(soll)
    const weniger = !!geplant && damals.length > 0 && (damals.length < geplant.length || damals.some((w, i) => w < (geplant[i] ?? 0)))
    // Nie mit mehr Sätzen als damals: Wer erst einen Kennenlernsatz hatte, bekommt die leichte Stufe danach noch vollständig.
    const n = Math.max(geplant?.length ?? 0, damals.length)
    return sollAusStufe(dos, weniger ? 'leicht' : stufeHeute(soll, saetze, coach), n ? { hoechstens_saetze: n } : {})
  }
  if (dos && (alt || (STUFEN.includes(soll?.stufe) && !dos.stufen[soll.stufe])) && vorgabeListe(soll) && dos.messgroesse !== 'dauer_min' && messgroessePasst(soll, coach)) soll = aufHeute(soll, saetze, coach)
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
  // Verlangt die normale Stufe seit einer Änderung mehr Sätze als geplant, bleibt ein normaler Termin normal, auch der nächste mit derselben
  // Satzzahl; den Satz dazu bringt erst ein Schritt. Ohne Plan zählen dafür die Sätze von damals.
  const wenige = !coach.dosierung_seit || geplant === 'leicht' ? 0 : geplant ? plan.length : alt ? liste.length : 0
  const gute = (x) => liste.filter(w => w >= x.bereich[0]), noetig = (x) => (x === R && wenige > 1 ? Math.min(x.saetze[0], wenige) : x.saetze[0]), reicht = (x) => !!x && gute(x).length >= noetig(x)
  const stufe = geplant === 'hoch' && reicht(dos.stufen.hoch) ? 'hoch' : reicht(R) ? 'regulaer' : 'leicht'
  // Dehnen und Mobilität kennen keine Schritte: Dort kommen die fehlenden Sätze der normalen Stufe gleich dazu.
  const fuellen = alt && stufe === 'regulaer' && OHNE_SCHRITT.includes(coach.arbeit) ? R.saetze[0] : 0
  if (stufe === geplant && geprueft && plan.length >= fuellen && JSON.stringify(liste) === JSON.stringify(plan)) return soll
  const rahmen = dos.stufen[stufe === 'leicht' ? geplant ?? belastungsstufe(soll, saetze, coach) : stufe] ?? dos.stufen.leicht
  const ergebnis = (stufe === 'leicht' ? liste : gute(rahmen)).slice(0, rahmen.saetze[1]).map(w => Math.max(1, Math.min(w, rahmen.bereich[1])))
  while (ergebnis.length < fuellen) ergebnis.push(ergebnis.at(-1))
  return alsSoll({ ...sollAusStufe(dos, stufe), ...(soll?.pause_s != null && stufe === geplant ? { pause_s: soll.pause_s } : {}), ...(soll?.seitenweise ? { seitenweise: true } : {}) }, wdh, ergebnis)
}

/**
 * Ein Termin des Verlaufs, wie er heute zählt: soll und angebot in der heutigen Dosierung, alt, wenn er unter einer älteren begann. Bestätigtes
 * zählt, wie es eingetragen ist; bei „Zu schwer“ und Abbruch zeigt der Plan, woran es lag. Ohne Katalogstand (früher Nachgetragenes) verrät nur
 * eine andere Messgröße die ältere Dosierung, eigene Einheiten bleiben dann, wie sie sind. Stammen sie aus einer Einheit des Coachs (normale
 * oder hohe Stufe, der Editor trägt leicht ein), gilt es auch dort und trotz heutigem Katalogstand. Ein Schritt, den es heute so nicht mehr gibt, sagt
 * nichts über die heutigen. fremd: Die Zahlen von damals zählen etwas anderes, dann gelten auch die geplante Stufe und das Gewicht nicht weiter.
 * einheit: {katalogstand, quelle}, u: {soll, eingetragen, antwort, angebot, saetze}
 * @returns {{alt: boolean, fremd: boolean, soll: any, angebot: any}}
 */
export function terminHeute(einheit, u, coach) {
  const anders = !!coach?.dosierung_seit && !messgroessePasst(u.soll, coach, u.eingetragen)
  const alt = dosierungAlt(einheit.katalogstand, coach) || (anders && (einheit.quelle === 'vorlage' ? ['regulaer', 'hoch'].includes(u.soll?.stufe) : einheit.katalogstand == null))
  const soll = BESTAETIGT.includes(u.antwort) || (!u.antwort && vollstaendig(u)) || !vorgabeListe(u.soll) ? gemachtesSoll(u.soll, u.eingetragen, coach, alt) : alt ? gemachtesSoll(u.soll, [], coach, true) : u.soll
  const fremd = alt && zaehltAnders(u.soll, u.eingetragen, coach)
  return { alt, fremd, soll, angebot: alt && !schrittHeute(u, coach, fremd) ? null : u.angebot }
}
/**
 * Gibt es den Schritt eines Termins aus einer älteren Dosierung heute noch genauso, ob angenommen oder abgelehnt? Der Wechsel in die normale oder
 * hohe Stufe beginnt an ihrer Untergrenze und kommt mit höchstens so vielen Sätzen, wie die Stufe davor hat; die übrigen bleiben im Bereich ihrer Stufe.
 */
function schrittHeute({ soll, angebot: a }, coach, fremd) {
  const zu = Array.isArray(a?.zu) ? a.zu.map(Number) : null, st = coach.dosierung.stufen, x = st[soll?.stufe ?? 'regulaer']
  if (!zu?.length || fremd) return !!a && !zu && !fremd && !!x
  if (a.art !== 'stufe') return !!x && zu.every(w => w >= x.bereich[0] && w <= x.bereich[1])
  const ziel = ['regulaer', 'hoch'].find(s => JSON.stringify(zu) === JSON.stringify(vorgabeListe(sollAusStufe(coach.dosierung, s))))
  return !!ziel && (!Array.isArray(a.von) || a.von.length <= (st[ziel === 'hoch' ? 'regulaer' : 'leicht']?.saetze[1] ?? 0))
}

/**
 * Stufe, mit der ein Termin für die Erholung zählt: mindestens die geplante; mehr eingetragene Sätze oder Umfang erhöhen sie. Ohne
 * geplante Stufe (freies Training, eigene Vorlage) die aus den eingetragenen Sätzen, sonst vorsichtig die normale. alt: Der Termin begann
 * unter einer älteren Dosierung (dosierungAlt); höchstens wie geplant gemacht bleibt es dann bei der Stufe von damals. Deutlich mehr (über das
 * Anderthalbfache, in der normalen Stufe auch mehr Sätze, als sie hat) zählt bei Kraft, Halten und Schnellkraft eine Stufe höher, auch wenn es „hoch“ heute nicht mehr gibt: Die
 * Obergrenze von damals steht nicht mehr im Katalog. Mehr Sätze, als die Stufe hat, plant nur eine Person selbst (der Editor trägt jede Übung als leicht ein): Dann entscheiden
 * die Zahlen wie sonst. Zählte die Übung damals anders, hatte die leichte Stufe bis zu zwei Sätze (Halten).
 */
export function belastungsstufe(soll, saetze, coach, alt = false) {
  const dos = coach?.dosierung?.stufen?.leicht ? coach.dosierung : null
  const geplant = STUFEN.includes(soll?.stufe) ? soll.stufe : null
  let mindestens = geplant
  if (alt && geplant) {
    const damals = eingetragen(soll, saetze, null).werte, plan = vorgabeListe(soll), anders = !!dos && !messgroessePasst(soll, coach, saetze)
    if (plan && plan.length <= Math.max(dos?.stufen[geplant]?.saetze[1] ?? Infinity, anders ? 2 : 0)) {
      const mehrSaetze = damals.length > plan.length, viel = plan.some((w, i) => damals[i] > 1.5 * w)
      if (!mehrSaetze && damals.every((w, i) => w <= plan[i])) return geplant
      if (geplant === 'leicht' && anders && !mehrSaetze && viel) mindestens = 'regulaer'
      if (geplant === 'regulaer' && MIT_HOCH.includes(coach?.arbeit) && (viel || (mehrSaetze && damals.length > (dos?.stufen.regulaer?.saetze[1] ?? Infinity)))) mindestens = 'hoch'
    }
  }
  const { wdh, werte } = eingetragen(soll, saetze, dos)
  const fremd = !!dos && !messgroessePasst(soll, coach, saetze)
  const ist = fremd ? stufeFremd(dos, Math.max(Number(soll?.saetze) || 0, new Set((saetze || []).map(s => s.nr)).size)) : dos && werte.length ? stufeAusSoll(dos, { saetze: werte.length, ...(wdh ? { wdh_saetze: werte } : { dauer_s: Math.max(...werte) }) }) : null
  // Ohne Angabe der Stufe und ohne vergleichbare Zahl nie weniger als sonst ohne Angabe.
  if (!geplant) return !ist || (fremd && ist === 'leicht') ? REGELN.erholung.stufe_ohne_angabe : ist
  return ist && STUFEN.indexOf(ist) > STUFEN.indexOf(mindestens) ? ist : mindestens
}
