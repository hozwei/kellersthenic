// Suche in den Übungen, gemeinsam für Server, Liste und Auswahl: geläufige Namen, Mehrzahl, Umlaute (auch ae, oe, ue) und zusammen
// oder getrennt Geschriebenes finden dieselben Übungen. Rang: trainierter Muskel und Name
// vor Gerät, Grundübung und Nebenname.

const norm = (s) => String(s || '').toLowerCase().replace(/ß/g, 'ss').normalize('NFD').replace(/[\u0300-\u036f]/g, '')
  .replace(/([aou])e/g, '$1').replace(/[^a-z0-9]+/g, ' ').trim()
const worte = (s) => norm(s).split(' ').filter(Boolean)
const eng = (s) => norm(s).replace(/ /g, '')
/** Mehrzahl und Beugung ohne Endung: Klimmzüge = Klimmzug, Dips = Dip; mindestens fünf Buchstaben bleiben (Rücken trifft nicht „rückwärts“). */
function stamm(w) {
  for (const e of ['en', 'er', 'n', 'e', 's']) if (w.endsWith(e) && w.length - e.length >= 5) return w.slice(0, -e.length)
  return w.length > 3 ? w.replace(/s$/, '') : w
}
/** Geläufige Wörter, die im Katalog anders heißen oder mehrere Muskeln meinen (normalisiert). */
const GLEICH = {
  po: ['gesass'], hintern: ['gesass'], wade: ['waden'], oberschenkel: ['oberschenkel', 'quadrizeps', 'beinbeuger', 'adduktoren'], rucken: ['rucken', 'latissimus', 'rautenmuskeln', 'trapez'],
  beine: ['bein', 'quadrizeps', 'waden', 'gesass'], arme: ['arm', 'bizeps', 'trizeps'], rumpf: ['rumpf', 'bauch'], core: ['rumpf', 'bauch'], unterarm: ['unterarm', 'fingerbeuger'],
  gummiband: ['band'], theraband: ['band'], fitnessband: ['band'], hantel: ['hantel', 'kurzhanteln', 'kurzhantel'], hangboard: ['drehboard'], fingerboard: ['drehboard'],
  griffbrett: ['drehboard'], trainingsboard: ['drehboard'], board: ['board', 'giboard', 'drehboard'], fingertraining: ['drehboard'], fingerkraft: ['fingerkraft', 'drehboard'], fingerhang: ['drehboard'],
  grifftraining: ['griffkraft', 'drehboard'], griffkraft: ['griffkraft', 'drehboard'], slackline: ['giboard', 'line'], stepper: ['crosstrainer'], ellipsentrainer: ['crosstrainer'], rudermaschine: ['rudermaschine', 'rudergerat']
}

/** @type {WeakMap<object, any>} */
const INDEX = new WeakMap()
function index(u) {
  let x = INDEX.get(u)
  if (!x) {
    x = {
      name: worte(u.name), nameEng: eng(u.name),
      grund: worte((u.grunduebung || '') + ' ' + (u.variante || '')), grundEng: eng(u.grunduebung),
      neben: (u.aliase || []).map(a => ({ w: worte(a), e: eng(a) })),
      muskel: worte((u.muskeln_primaer || []).join(' ').replace(/_/g, ' ')),
      rest: worte([u.geraet, ...(u.funktionen || [])].join(' ').replace(/_/g, ' '))
    }
    INDEX.set(u, x)
  }
  return x
}

let merk = { q: '', w: /** @type {string[][]} */ ([]), alle: '' }
function anfrage(q) {
  if (merk.q !== q) {
    const w = worte(q), gleich = w.map(x => (Object.hasOwn(GLEICH, x) ? GLEICH[x] : null))
    merk = { q, w: w.map((x, i) => (gleich[i] || [x]).map(stamm)), alle: gleich.some(Boolean) ? '' : eng(q) }
  }
  return merk
}
const passt = (y, w) => (w.length <= 2 ? y === w : y.startsWith(w))
/** Stärkster Treffer einer Wortliste: ganzes Wort (auch in der Mehrzahl) vor Wortanfang. */
const treffer = (l, w, ganz, anfang) => l.reduce((a, y) => Math.max(a, y === w || stamm(y) === w ? ganz : passt(y, w) ? anfang : 0), 0)

/**
 * Rang einer Übung für die Suche; 0: kein Treffer. Jedes Wort muss irgendwo vorkommen, die Reihenfolge ist egal.
 * @param {any} u Zeile mit id, name, grunduebung, variante, aliase, muskeln_primaer, geraet, funktionen @param {string} q
 */
export function suchrang(u, q) {
  const roh = String(q || '').trim()
  if (/^(ueb|gru)-?\d*$/i.test(roh) || /^\d{3,6}$/.test(roh)) return String(u.id || '').toLowerCase().includes(roh.toLowerCase()) || (u.name || '').includes(roh) ? 4 : 0
  const { w, alle } = anfrage(roh)
  if (!w.length) return 0
  const x = index(u)
  const rang = (s) => {
    const l = [treffer(x.name, s, 4, 3.5), treffer(x.grund, s, 3.2, 2.8), treffer(x.muskel, s, 4.1, 1.2), treffer(x.rest, s, 3.6, 1), ...x.neben.map(a => (a.w.length <= 2 && passt(a.w[0] || '', s) ? 2.6 : treffer(a.w, s, 2, 1.8)))].filter(Boolean)
    return l.length ? Math.max(...l) + Math.min(0.3, (l.length - 1) * 0.1) : 0
  }
  let summe = 0
  for (const s of w) {
    const r = Math.max(...s.map(rang))
    if (!r) { summe = 0; break }
    summe += r
  }
  if (summe) return summe / w.length + (w[0].some(s => passt(x.name[0] || '', s)) ? 0.5 : 0)
  // „Bank drücken“ für „Bankdrücken“ und Wortteile wie „drücken“: erst ab fünf Zeichen, sonst trifft es zu viel
  const s = stamm(alle)
  if (s.length < 5) return 0
  if (x.nameEng.includes(s)) return 3
  if (x.grundEng.includes(s)) return 2.4
  if (x.neben.some(a => a.e.includes(s))) return 1.6
  const teile = w.map(y => y[0])
  return teile.every(y => y.length >= 5) && teile.every(y => x.nameEng.includes(y) || x.grundEng.includes(y)) ? 1.4 : 0
}
