// Ein Doppeltipp trifft nie, was nach dem ersten Tipp neu an dieser Stelle steht: Der Hauptknopf liegt auf jeder Seite unten, und der zweite
// Tipp startete sonst eine Einheit, die niemand gesehen hat, bestätigte einen Satz, der nicht gemacht ist, oder stoppte den Timer. Derselbe
// Knopf noch einmal (+30 s, nach oben), der Knopf daneben und zweimal „Zurück“ im Kopf gehen immer.
const FRIST_MS = 600, SEHEN_MS = 400, NAH_PX = 40

let da = 0
/** Ein Vorschlag aus dem Netz oder eine gestartete Einheit steht jetzt da: Wer in diesem Moment ungeduldig noch einmal tippt, meint sie nicht. */
export const ansichtDa = () => { da = performance.now() }

/**
 * Ist tipp der zweite eines Doppeltipps, und steht dort inzwischen etwas anderes? {zeit, x, y, finger, folge, neu, da}: folge zählt der Browser
 * bei der Maus selbst (detail), beim Finger entscheiden Zeit und Abstand. neu: An der Stelle des ersten Tipps steht jetzt etwas anderes; da:
 * seit wann. Was der Finger trifft, bevor man es gesehen haben kann, gilt auch lange nach dem ersten Tipp nicht.
 */
export const trifftAnderes = (vorher, tipp) => !!vorher && tipp.neu && Math.hypot(tipp.x - vorher.x, tipp.y - vorher.y) < NAH_PX
  && (tipp.zeit - vorher.zeit < FRIST_MS ? tipp.finger || tipp.folge > 1 : tipp.finger && tipp.zeit - tipp.da < SEHEN_MS)

/** Was es an einem Element zu tun gibt: Überschrift der Ansicht und Aufschrift des Knopfs („Weiter“ auf der nächsten Seite ist ein anderer); leer ohne Knopf. */
function aufschrift(e) {
  const knopf = e?.closest('button, a')
  return knopf ? [(e.closest('dialog') || document).querySelector('h1, h2')?.textContent, knopf.getAttribute('aria-label'), knopf.textContent].join('|') : ''
}
/** Einmal beim Start der App. */
export function doppeltippAbfangen() {
  let vorher = null, finger = false
  addEventListener('pointerdown', (e) => { finger = e.pointerType !== 'mouse' }, true)
  addEventListener('click', (e) => {
    if (!e.detail) return // Tastatur, Beschriftung eines Felds
    const zurueck = !!e.target.closest('.kopfzeile a'), tipp = { zeit: performance.now(), x: e.clientX, y: e.clientY, finger, folge: e.detail, da, zurueck, was: aufschrift(e.target) }
    tipp.neu = !!vorher && !(vorher.zurueck && zurueck) && aufschrift(document.elementFromPoint(vorher.x, vorher.y)) !== vorher.was
    // Zu treffen gibt es Knöpfe, Verweise und den Rand neben einem Blatt, der es schließt.
    if ((tipp.was || e.target.localName === 'dialog') && trifftAnderes(vorher, tipp)) { e.preventDefault(); e.stopPropagation(); return }
    vorher = tipp
  }, true)
}
