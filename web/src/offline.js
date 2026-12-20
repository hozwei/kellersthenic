// Katalog und 3D-Ansicht ohne Netz: Index (GET /api/v1/offline) und Übersicht liegen in IndexedDB, die Blöcke zu 50 und
// die Dateien der Animationen im Cache des Browsers (der Service Worker liefert sie offline aus).
import { api } from './api.js'
import { metaLesen, metaSchreiben } from './speicher.js'

const DATEN = 'ks-daten'
let index = null
let uebersicht = null
const bloecke = new Map()
/** Meldet 'neu', sobald Index und Übersicht frisch abgelegt sind. */
export const offlineEreignisse = new EventTarget()

/** Online: Index, Übersicht und Begriffe holen und ablegen; veraltete Blöcke aus dem Cache räumen. */
export async function vorbereiten() {
  const neu = await api('/offline')
  const begriffe = await api('/katalog/begriffe').catch(() => null)
  if (begriffe) await metaSchreiben('begriffe', begriffe)
  if (!uebersicht || uebersicht.datei !== neu.katalog.uebersicht) {
    const u = await holenJson(neu.katalog.uebersicht)
    uebersicht = { datei: neu.katalog.uebersicht, ...u }
    await metaSchreiben('uebersicht', uebersicht)
  }
  index = neu
  await metaSchreiben('offline', neu)
  if ('caches' in self) {
    const c = await caches.open(DATEN)
    const gueltig = new Set([neu.katalog.uebersicht, ...neu.katalog.bloecke])
    for (const k of await c.keys()) {
      const pfad = new URL(k.url).pathname
      if (pfad.startsWith('/api/v1/offline/katalog/') && !gueltig.has(pfad)) await c.delete(k)
    }
  }
  offlineEreignisse.dispatchEvent(new Event('neu'))
  return neu
}

export async function indexLesen() { return (index ??= await metaLesen('offline')) || null }
export async function uebersichtLesen() { return (uebersicht ??= await metaLesen('uebersicht')) || null }
export async function begriffeLesen() { return (await metaLesen('begriffe')) || null }

async function holenJson(url) {
  if ('caches' in self) {
    const c = await caches.open(DATEN)
    let r = await c.match(url)
    if (!r) {
      r = await fetch(url, { credentials: 'same-origin' })
      if (!r.ok) throw Object.assign(new Error('HTTP ' + r.status), { status: r.status })
      await c.put(url, r.clone())
    }
    return r.json()
  }
  const r = await fetch(url, { credentials: 'same-origin' })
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
 * Ergebnis: {dateien, fehler}. Ohne Netz passiert nichts (es bleibt, was schon da ist).
 */
export async function vorabLaden(uebungIds) {
  const u = await uebersichtLesen()
  const ix = await indexLesen()
  if (!u || !ix || !('caches' in self)) return { dateien: 0, fehler: 0 }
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
  let dateien = 0, fehler = 0
  for (const url of urls) {
    if (await c.match(url)) continue
    try {
      const r = await fetch(url, { credentials: 'same-origin' })
      if (!r.ok) throw new Error('HTTP ' + r.status)
      await c.put(url, r)
      dateien++
    } catch { fehler++ }
  }
  return { dateien, fehler }
}

/** Abmelden: Katalogdateien der Installation aus dem Cache entfernen (persönliche Daten liegen dort ohnehin nicht). */
export async function katalogVergessen() {
  index = null; uebersicht = null; bloecke.clear()
  if (!('caches' in self)) return
  const c = await caches.open(DATEN)
  for (const k of await c.keys()) if (new URL(k.url).pathname.startsWith('/api/v1/offline/katalog/')) await c.delete(k)
}
