// Katalog und 3D-Ansicht ohne Netz: Index (GET /api/v1/offline) und Übersicht liegen in IndexedDB, die Blöcke zu 50 und
// die Dateien der Animationen im Cache des Browsers (der Service Worker liefert sie offline aus).
import { api } from './api.js'
import { metaLesen, metaSchreiben, offenFuer } from './speicher.js'

const DATEN = 'ks-daten'
const GEPRUEFT = /\.[0-9a-f]{12}(\.[a-z0-9]+)+$/ // wie web/sw.js, auch ….form.bin und ….bew.bin
// Index und Übersicht im Speicher stammen aus der Datenbank eines Kontos (fuer); nach einem Kontowechsel neu aus der
// geöffneten lesen, sonst sähe das neue Konto Index, Orte und eigene Übungen des vorigen.
let fuer = null
let index = null
let uebersicht = null
let begriffe = null // ebenso: Namen von Muskeln, Geräten, Auflagen …
const bloecke = new Map()
const zurDatenbank = () => { const b = offenFuer(); if (b !== fuer) { fuer = b; index = null; uebersicht = null; begriffe = null } return b }
/** Meldet 'neu', sobald Index und Übersicht frisch abgelegt sind. */
export const offlineEreignisse = new EventTarget()

/**
 * Online: Index, Übersicht und Begriffe holen und ablegen; veraltete Blöcke aus dem Cache räumen. Wechselt unterwegs das Konto,
 * wird nichts abgelegt (Ergebnis null): Die Antworten gehören zum vorigen Konto.
 */
export async function vorbereiten() {
  const b = zurDatenbank()
  if (!b) return null
  const neu = await api('/offline')
  const namen = await api('/katalog/begriffe').catch(() => null)
  if (zurDatenbank() !== b) return null
  if (namen) { begriffe = namen; await metaSchreiben('begriffe', namen) }
  if (!uebersicht || uebersicht.datei !== neu.katalog.uebersicht) {
    const u = await holenJson(neu.katalog.uebersicht)
    if (zurDatenbank() !== b) return null
    uebersicht = { datei: neu.katalog.uebersicht, ...u }
    await metaSchreiben('uebersicht', uebersicht)
  }
  if (zurDatenbank() !== b) return null
  index = neu
  await metaSchreiben('offline', neu)
  offlineEreignisse.dispatchEvent(new Event('neu'))
  if ('caches' in self) {
    const c = await caches.open(DATEN)
    const gueltig = new Set([neu.katalog.uebersicht, ...neu.katalog.bloecke])
    for (const k of await c.keys()) {
      const pfad = new URL(k.url).pathname
      if (!pfad.startsWith('/api/v1/offline/katalog/') || gueltig.has(pfad)) continue
      // Ein Block, der schon auf dem Gerät lag, geht erst, wenn sein Nachfolger da ist: Sonst fehlte die Anleitung nach einem Update ohne Netz.
      const gruppe = /\/(block_\d{3})\./.exec(pfad)?.[1], nachfolger = gruppe && neu.katalog.bloecke.find(x => x.includes('/' + gruppe + '.'))
      if (nachfolger) try { await holenJson(nachfolger) } catch (e) { if (/** @type {any} */ (e)?.status === 0) break; continue }
      await c.delete(k)
    }
  }
  return neu
}

export async function indexLesen() {
  const b = zurDatenbank()
  if (index) return index
  const w = await metaLesen('offline')
  return zurDatenbank() === b ? (index ??= w) || null : null
}
export async function uebersichtLesen() {
  const b = zurDatenbank()
  if (uebersicht) return uebersicht
  const w = await metaLesen('uebersicht')
  return zurDatenbank() === b ? (uebersicht ??= w) || null : null
}
export async function begriffeLesen() {
  const b = zurDatenbank()
  if (begriffe) return begriffe
  const w = await metaLesen('begriffe')
  return zurDatenbank() === b ? (begriffe ??= w) || null : null
}
// Was schon im Speicher liegt, für das erste Bild einer Seite (bestand.js, useWert): Sonst stünden dort kurz Kennungen statt Namen.
indexLesen.sofort = () => (zurDatenbank() ? index : null)
uebersichtLesen.sofort = () => (zurDatenbank() ? uebersicht : null)
begriffeLesen.sofort = () => (zurDatenbank() ? begriffe : null)

/**
 * Datei holen; frist: Millisekunden bis zur ersten Antwort (der Inhalt darf länger dauern). Kommt keine, trägt der Fehler status 0: Am
 * Namen des Fehlers ist das nicht zu erkennen (WebKit meldet jeden Abbruch als AbortError).
 */
async function holen(url, optionen = {}, frist = 15000) {
  const ab = new AbortController(), uhr = setTimeout(() => ab.abort(), frist)
  try { return await fetch(url, { credentials: 'same-origin', signal: ab.signal, ...optionen }) }
  catch (e) { throw Object.assign(new Error(String(e)), { status: 0 }) }
  finally { clearTimeout(uhr) }
}

async function holenJson(url) {
  if ('caches' in self) {
    const c = await caches.open(DATEN)
    let r = await c.match(url)
    if (!r) {
      r = await holen(url)
      if (!r.ok) throw Object.assign(new Error('HTTP ' + r.status), { status: r.status })
      // Cache voll: die Antwort trotzdem nutzen (sie fehlt dann nur ohne Netz)
      await c.put(url, r.clone()).catch(() => {})
    }
    return r.json()
  }
  const r = await holen(url)
  if (!r.ok) throw Object.assign(new Error('HTTP ' + r.status), { status: r.status })
  return r.json()
}

/** Volle Daten einer Übung aus ihrem Block (Netz oder Cache). */
export async function uebungDaten(id) {
  const u = await uebersichtLesen()
  const zeile = u?.uebungen.find(x => x.id === id)
  if (!zeile) return null
  const datei = u.bloecke[zeile.block]
  const pfad = '/api/v1/offline/katalog/' + datei
  if (!bloecke.has(pfad)) bloecke.set(pfad, holenJson(pfad).catch(e => { bloecke.delete(pfad); throw e }))
  const liste = await bloecke.get(pfad)
  return { daten: liste.find(x => x.id === id) || null, zeile }
}

/**
 * Vor einem Training: Blöcke der geplanten Übungen und die Dateien ihrer Animationen ablegen.
 * Ergebnis: {dateien, fehler}. Ohne Netz bleibt, was schon da ist, und fehler zählt, was fehlt.
 */
export async function vorabLaden(uebungIds, nochmal = true) {
  if (!(await uebersichtLesen()) || !(await indexLesen())) await vorbereiten().catch(() => {})
  const u = await uebersichtLesen()
  const ix = await indexLesen()
  if (!u || !ix || !('caches' in self)) return { dateien: 0, fehler: uebungIds.length }
  const zeilen = uebungIds.map(id => u.uebungen.find(x => x.id === id)).filter(Boolean)
  // Dazu die Blöcke der Ausführungen, deren Atmung die Animation zeigt (Beispiel einer Grundübung).
  const quellen = zeilen.map(z => z.animation?.atmung && u.uebungen.find(x => x.id === z.animation.atmung)).filter(Boolean)
  const urls = new Set([...zeilen, ...quellen].map(z => '/api/v1/offline/katalog/' + u.bloecke[z.block]))
  const anim = [...new Set(zeilen.map(z => z.animation?.id).filter(Boolean))]
  if (ix.dreid && anim.length) {
    for (const p of ix.dreid.kern) urls.add(p)
    for (const a of anim) for (const p of ix.dreid.animationen[a] || []) urls.add(p)
  }
  const c = await caches.open(DATEN)
  let dateien = 0, fehler = 0, weg = false
  for (const url of urls) {
    // Dateien mit Prüfsumme ändern sich nie. Alle übrigen (Startseite, Manifest und Symbol der 3D-Ansicht) immer neu holen: Nach einem
    // neuen Paket kennt die alte Seite sonst die neuen Animationen nicht.
    const fest = GEPRUEFT.test(url)
    if (fest && await c.match(url)) continue
    // Kam schon einmal gar keine Antwort (hängendes Netz), nicht für jede weitere Datei von vorn warten
    if (weg) { fehler++; continue }
    try {
      const r = await holen(url, { cache: fest ? 'default' : 'no-cache' })
      // Name einer früheren Fassung: Der Server hat inzwischen eine neue. Index neu holen und einmal von vorn, nicht alle alten Namen durchprobieren.
      if ((r.status === 404 || r.status === 410) && nochmal) { await vorbereiten(); return vorabLaden(uebungIds, false) }
      if (!r.ok || (fest && (r.headers.get('content-type') || '').startsWith('text/html'))) throw new Error('HTTP ' + r.status)
      await c.put(url, r)
      dateien++
    } catch (e) { fehler++; weg = /** @type {any} */ (e)?.status === 0 }
  }
  // Ohne Netz liefert der Service Worker der 3D-Ansicht (Caches kern-…) seine eigene Startseite aus. Sie nennt die Dateien ihrer Fassung:
  // hier dieselbe Seite ablegen wie er beim Öffnen mit Netz. „reload“ erneuert zugleich den HTTP-Zwischenspeicher, aus dem ein neuer Worker sie nimmt.
  if (ix.dreid && anim.length && !fehler) try {
    const seite = await holen('/3d/', { cache: 'reload' })
    if (!seite.ok) throw new Error('HTTP ' + seite.status)
    for (const n of await caches.keys()) if (n.startsWith('kern-')) await (await caches.open(n)).put('/3d/', seite.clone())
    await alteAnsichtRaeumen(ix.dreid)
  } catch { fehler++ }
  return { dateien, fehler }
}

const blockUrls = (u) => u.bloecke.map(x => '/api/v1/offline/katalog/' + x)
/** Wie viele Textblöcke des Katalogs ohne Netz da sind: {n, von}; null ohne Übersicht oder Cache. */
export async function offlineStand() {
  const u = await uebersichtLesen()
  if (!u || !('caches' in self)) return null
  const c = await caches.open(DATEN), da = await Promise.all(blockUrls(u).map(x => c.match(x)))
  return { n: da.filter(Boolean).length, von: da.length }
}
let laedt = false
/**
 * Alle Anleitungen ohne 3D (rund 1 MB) nach und nach ablegen, damit jede Übung auch ohne Netz lesbar ist: einen Block je Sekunde, nur bei
 * sichtbarer Seite und mit Netz. Der Takt hält Abstand zu Schutzregeln, die viele Abrufe in kurzer Zeit für ein Absuchen halten.
 */
export async function anleitungenLaden() {
  if (laedt || !('caches' in self) || navigator.connection?.saveData) return
  laedt = true
  try {
    const u = await uebersichtLesen(), b = offenFuer()
    if (!u) return
    const c = await caches.open(DATEN)
    for (const url of blockUrls(u)) {
      if (await c.match(url)) continue
      while (document.visibilityState !== 'visible') await new Promise(r => document.addEventListener('visibilitychange', r, { once: true }))
      await new Promise(r => setTimeout(r, 1000))
      if (offenFuer() !== b || navigator.onLine === false || uebersicht !== u) return
      const r = await holen(url, { priority: 'low' })
      if (!r.ok) return
      await c.put(url, r)
      offlineEreignisse.dispatchEvent(new Event('block'))
    }
  } catch {} finally { laedt = false }
}

/** Dateien früherer Pakete entfernen (erst, wenn das neue vollständig auf dem Gerät liegt). */
async function alteAnsichtRaeumen(dreid) {
  const gueltig = new Set([...dreid.kern, ...Object.values(dreid.animationen).flat()])
  for (const name of [DATEN, 'daten-1']) {
    if (!(await caches.has(name))) continue
    const c = await caches.open(name)
    for (const k of await c.keys()) {
      const pfad = new URL(k.url).pathname
      if (pfad.startsWith('/3d/') && GEPRUEFT.test(pfad) && !gueltig.has(pfad)) await c.delete(k)
    }
  }
}

/** Abmelden: Katalogdateien der Installation aus dem Cache entfernen (persönliche Daten liegen dort ohnehin nicht). */
export async function katalogVergessen() {
  index = null; uebersicht = null; begriffe = null; bloecke.clear()
  if (!('caches' in self)) return
  const c = await caches.open(DATEN)
  for (const k of await c.keys()) if (new URL(k.url).pathname.startsWith('/api/v1/offline/katalog/')) await c.delete(k)
}
