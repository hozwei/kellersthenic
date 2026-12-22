// Signale der App im Training: Tonfolgen aus Web Audio ohne Tondateien, der wache Bildschirm und die Einstellungen dieses Geräts dazu.
import { useEffect, useRef, useState } from 'preact/hooks'

/** Tonfolgen je Signal: [Frequenz in Hz, Dauer in s, Pause danach in s]. Unterscheidbar in Höhe, Zahl und Richtung. */
const FOLGEN = {
  zaehlen: [[880, 0.08, 0]],
  halten: [[1320, 0.5, 0]],
  entlasten: [[440, 0.16, 0.1], [440, 0.16, 0]],
  pause: [[660, 0.15, 0.05], [550, 0.15, 0.05], [440, 0.3, 0]],
  wechsel: [[660, 0.12, 0.06], [880, 0.12, 0]],
  bereit: [[784, 0.1, 0.08], [784, 0.1, 0.08], [784, 0.1, 0]],
  ende: [[523, 0.15, 0.04], [659, 0.15, 0.04], [784, 0.4, 0]]
}
export const TEST_FOLGE = ['halten', 'entlasten', 'pause', 'ende']

/** Tonausgabe wecken. resume() kann ohne Antwort bleiben (Web Audio: solange der Ton nicht starten darf); nach einer Sekunde geht es ohne ihn weiter. */
export async function wecken(ctx, frist = 1000) {
  try { if (ctx.state !== 'running') await Promise.race([ctx.resume(), new Promise(r => setTimeout(r, frist))]) } catch {}
  return ctx.state === 'running'
}
/** Ton über Web Audio. Erst nach einem Tipp (Autoplay-Regeln der Browser) anlegen; laeuft() erkennt einen Tonausfall. */
export function useTon() {
  const ctx = useRef(null)
  const bereit = async () => {
    const A = globalThis.AudioContext || globalThis.webkitAudioContext
    if (!A) return false
    if (!ctx.current || ctx.current.state === 'closed') ctx.current = new A()
    return wecken(ctx.current)
  }
  const spielen = (name) => {
    const c = ctx.current
    if (!c || c.state !== 'running') return 0
    let zeit = c.currentTime + 0.02
    for (const [hz, d, pause] of FOLGEN[name]) {
      const o = c.createOscillator(), g = c.createGain()
      o.type = 'sine'; o.frequency.value = hz
      g.gain.setValueAtTime(0.0001, zeit); g.gain.exponentialRampToValueAtTime(0.5, zeit + 0.01)
      g.gain.setValueAtTime(0.5, zeit + d - 0.03); g.gain.exponentialRampToValueAtTime(0.0001, zeit + d)
      o.connect(g).connect(c.destination); o.start(zeit); o.stop(zeit + d + 0.02)
      zeit += d + pause
    }
    return zeit - c.currentTime
  }
  const laeuft = () => !ctx.current || ctx.current.state === 'running'
  useEffect(() => () => { ctx.current?.close?.().catch(() => {}) }, [])
  return { bereit, spielen, laeuft, ctx }
}

/** Bildschirm wach halten (Screen Wake Lock), wo der Browser es kann. Eine laufende Anforderung wird nicht verdoppelt. */
export function useWach() {
  const sperre = useRef(null)
  const laeuft = useRef(null)
  const [stand, setStand] = useState('aus') // aus | an | fehlt | abgelehnt
  const an = () => {
    if (!('wakeLock' in navigator)) { setStand('fehlt'); return Promise.resolve() }
    if (sperre.current && !sperre.current.released) return Promise.resolve()
    if (laeuft.current) return laeuft.current
    laeuft.current = navigator.wakeLock.request('screen').then(s => {
      sperre.current = s; setStand('an')
      s.addEventListener('release', () => setStand(x => (x === 'an' ? 'aus' : x)))
    }).catch(() => setStand('abgelehnt')).finally(() => { laeuft.current = null })
    return laeuft.current
  }
  const aus = () => { sperre.current?.release().catch(() => {}); sperre.current = null; setStand(x => (x === 'an' ? 'aus' : x)) }
  useEffect(() => () => { (laeuft.current || Promise.resolve()).then(() => sperre.current?.release().catch(() => {})) }, [])
  return { an, aus, stand }
}

// ---- Einstellungen dieses Geräts ----
const TON = 'ks.ton.pause', WACH = 'ks.wach'
const lesen = (k, vorgabe) => { try { return (localStorage.getItem(k) ?? vorgabe) === 'an' } catch { return vorgabe === 'an' } }
const schreiben = (k, an) => { try { localStorage.setItem(k, an ? 'an' : 'aus') } catch {} }
/** Ton am Ende einer Pause (Vorgabe: an). */
export const pausenton = () => lesen(TON, 'an')
export const pausentonSetzen = (an) => schreiben(TON, an)
/** Bildschirm während einer Einheit anlassen (Vorgabe: aus). */
export const wachHalten = () => lesen(WACH, 'aus')
export const wachHaltenSetzen = (an) => schreiben(WACH, an)
export const wachMoeglich = () => 'wakeLock' in navigator

const RUHE_MS = 10 * 60_000
/** Während der Einheit wach bleiben, wenn gewählt: nach zehn Minuten ohne Berührung darf der Bildschirm ausgehen, die nächste holt ihn zurück. */
export function useWachImTraining(aktiv) {
  const wach = useWach()
  useEffect(() => {
    if (!aktiv || !wachHalten() || !wachMoeglich()) return
    let uhr
    const beruehrt = () => { if (document.visibilityState === 'visible') wach.an(); clearTimeout(uhr); uhr = setTimeout(wach.aus, RUHE_MS) }
    beruehrt()
    addEventListener('pointerdown', beruehrt, { passive: true }); document.addEventListener('visibilitychange', beruehrt)
    return () => { clearTimeout(uhr); removeEventListener('pointerdown', beruehrt); document.removeEventListener('visibilitychange', beruehrt); wach.aus() }
  }, [aktiv])
}
