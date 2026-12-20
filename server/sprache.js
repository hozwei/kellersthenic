// Texte aus sprachen/<code>.json; fehlende Schlüssel fallen auf Deutsch zurück.
import { readFileSync, readdirSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const ORDNER = fileURLToPath(new URL('./sprachen/', import.meta.url))
export const SPRACHEN = Object.fromEntries(readdirSync(ORDNER).filter(n => n.endsWith('.json'))
  .map(n => [n.slice(0, -5), JSON.parse(readFileSync(ORDNER + n, 'utf8'))]))

export function t(schluessel, werte = {}, sprache = 'de') {
  const text = (Object.hasOwn(SPRACHEN, sprache) ? SPRACHEN[sprache][schluessel] : undefined) ?? SPRACHEN.de[schluessel] ?? schluessel
  return text.replace(/\{(\w+)\}/g, (_, k) => (k in werte ? String(werte[k]) : `{${k}}`))
}

/** Erste Sprache aus Accept-Language, für die es eine Datei gibt; sonst Deutsch. */
export function spracheAus(kopf) {
  for (const teil of String(kopf || '').split(',').slice(0, 10)) {
    const l = teil.split(';')[0].trim()
    if (Object.hasOwn(SPRACHEN, l)) return l
    const kurz = l.slice(0, 2).toLowerCase()
    if (Object.hasOwn(SPRACHEN, kurz)) return kurz
  }
  return 'de'
}
