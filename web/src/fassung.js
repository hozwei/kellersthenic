// Neue Fassung der App: Der Service Worker richtet sie im Hintergrund ein. Läuft diese Seite noch mit der alten, bietet ein Streifen
// „Neu laden“ an (einheit-stand.jsx, nie während einer Einheit).
import { useEffect, useState } from 'preact/hooks'

const ereignis = new EventTarget(), STUNDE = 3600000
let veraltet = false, zuletzt = 0

/**
 * Liegt auf dem Gerät eine andere Fassung, als diese Seite zeigt? Der neue Service Worker übernimmt die Seite (controllerchange), bevor er die alte
 * Fassung weggeräumt hat; was gilt, steht erst fest, wenn er fertig ist (activated).
 */
export async function neueFassung(worker = navigator.serviceWorker.controller) {
  if (worker?.state === 'activating') await new Promise(ok => worker.addEventListener('statechange', ok, { once: true }))
  const neu = await caches.match('/').then(r => r?.text()).catch(() => null)
  const eigene = [...document.querySelectorAll('script[src], link[rel=stylesheet]')].map(e => e.getAttribute('src') || e.getAttribute('href'))
  return !!neu && !eigene.every(d => neu.includes(d))
}
export function fassungVeraltet() {
  if (!veraltet) { veraltet = true; ereignis.dispatchEvent(new Event('neu')) }
}
export function useVeraltet() {
  const [neu, setNeu] = useState(veraltet)
  useEffect(() => { const f = () => setNeu(true); ereignis.addEventListener('neu', f); return () => ereignis.removeEventListener('neu', f) }, [])
  return neu
}
/** Beim Server nach einer neuen Fassung fragen, von allein höchstens einmal je Stunde (eine App auf dem Startbildschirm bleibt tagelang offen). */
export function fassungSuchen({ gleich = false } = {}) {
  if (!('serviceWorker' in navigator) || navigator.onLine === false || (!gleich && Date.now() - zuletzt < STUNDE)) return
  zuletzt = Date.now()
  navigator.serviceWorker.getRegistration().then(r => r?.update()).catch(() => {})
}
