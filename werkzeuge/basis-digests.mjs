#!/usr/bin/env node
// Frischt die Digests der Images auf, die über name:tag@sha256:… festgehalten sind, aus Docker Hub:
//   Dockerfile                  Basis-Images (FROM node:26-alpine@…)
//   .github/workflows/*.yml     Images der Bauwerkzeuge (BuildKit, SBOM-Scanner; Abgleich L12)
// Aufruf: node werkzeuge/basis-digests.mjs [--pruefen]   (--pruefen: nur melden, Exit 1 bei neuerem Digest)
// Vor jedem Release laufen lassen; der nächtliche Scan (Trivy) meldet Lücken in einem älteren Basis-Image.
// Images aus anderen Registries (erster Teil mit Punkt oder Doppelpunkt, z. B. ghcr.io/…) sind nicht vorgesehen:
// Das Werkzeug bricht dann ab, statt sie still stehen zu lassen.
import { readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const WURZEL = fileURLToPath(new URL('..', import.meta.url))
const WORKFLOWS = '.github/workflows/'
/** Dateien mit festgehaltenen Digests (Pfad relativ zur Wurzel). */
export function dateien(wurzel = WURZEL) {
  return ['Dockerfile', ...readdirSync(wurzel + WORKFLOWS).filter(n => /\.ya?ml$/.test(n)).sort().map(n => WORKFLOWS + n)]
}

const MUSTER = /(?<![A-Za-z0-9._/@:-])([a-z0-9]+(?:[._-][a-z0-9]+)*(?::[0-9]+)?(?:\/[a-z0-9]+(?:[._-][a-z0-9]+)*)*):([A-Za-z0-9_][A-Za-z0-9._-]{0,127})@(sha256:[0-9a-f]{64})(?![0-9a-f])/g
/** Alle name:tag@sha256:… eines Texts (Name wie bei Docker, auch mit Registry davor; Teile mit /). */
export function fundstellen(text) {
  return [...text.matchAll(MUSTER)].map(m => ({ name: m[1], tag: m[2], digest: m[3] }))
}

/** Docker-Hub-Repository eines Namens (offizielle Images unter library/); andere Registries: Fehler. */
export function repository(name) {
  const erster = name.split('/')[0]
  if ((name.includes('/') && /[.:]/.test(erster)) || erster === 'localhost') throw new Error(`${name}: nur Images aus Docker Hub vorgesehen`)
  return name.includes('/') ? name : 'library/' + name
}

/** Ersetzt in text jeden Digest nach neu (Map "name:tag" → digest), nur an den Fundstellen selbst; gibt den neuen Text zurück. */
export function ersetzen(text, neu) {
  return text.replace(MUSTER, (ganz, name, tag, digest) => {
    const d = neu.get(`${name}:${tag}`)
    return d && d !== digest ? `${name}:${tag}@${d}` : ganz
  })
}

async function digest(name, tag) {
  const repo = repository(name)
  const a = await fetch(`https://auth.docker.io/token?service=registry.docker.io&scope=repository:${repo}:pull`)
  if (!a.ok) throw new Error(`${name}: Anmeldung HTTP ${a.status}`)
  const { token } = await a.json()
  // Index (mehrere Plattformen) bevorzugt; Images mit nur einer Plattform liefern ihr Manifest
  const r = await fetch(`https://registry-1.docker.io/v2/${repo}/manifests/${encodeURIComponent(tag)}`, { method: 'HEAD', headers: {
    authorization: 'Bearer ' + token,
    accept: ['application/vnd.oci.image.index.v1+json', 'application/vnd.docker.distribution.manifest.list.v2+json',
      'application/vnd.oci.image.manifest.v1+json', 'application/vnd.docker.distribution.manifest.v2+json'].join(', ') } })
  if (!r.ok) throw new Error(`${name}:${tag}: HTTP ${r.status}`)
  const d = r.headers.get('docker-content-digest')
  if (!/^sha256:[0-9a-f]{64}$/.test(d || '')) throw new Error(`${name}:${tag}: kein gültiger Digest`)
  return d
}

async function main() {
  const nurPruefen = process.argv.includes('--pruefen')
  const texte = new Map(dateien().map(p => [p, readFileSync(WURZEL + p, 'utf8')]))
  // Jedes name:tag nur einmal abfragen; alle Stellen derselben Fassung bekommen denselben Digest
  const stellen = new Map()
  for (const [p, text] of texte) for (const f of fundstellen(text)) {
    const k = `${f.name}:${f.tag}`
    if (!stellen.has(k)) stellen.set(k, [])
    stellen.get(k).push({ datei: p, digest: f.digest })
  }
  if (!stellen.size) throw new Error('keine festgehaltenen Digests gefunden')
  const aktuell = new Map()
  let neu = 0
  for (const [k, liste] of stellen) {
    const i = k.lastIndexOf(':')
    const d = await digest(k.slice(0, i), k.slice(i + 1))
    aktuell.set(k, d)
    const alt = liste.filter(s => s.digest !== d)
    if (!alt.length) { console.log(`${k} aktuell (${[...new Set(liste.map(s => s.datei))].join(', ')})`); continue }
    for (const s of alt) console.log(`${k} ${s.digest} → ${d} (${s.datei})`)
    neu++
  }
  if (neu && !nurPruefen) {
    for (const [p, text] of texte) {
      let aus = ersetzen(text, aktuell)
      if (p === 'Dockerfile' && aus !== text)
        aus = aus.replace(/(# Basis-Images über Digest festgehalten \(Stand )[0-9.]+/, `$1${new Date().toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit', year: 'numeric' })}`)
      if (aus !== text) { writeFileSync(WURZEL + p, aus); console.log(`geschrieben: ${p}`) }
    }
  }
  if (neu && nurPruefen) process.exitCode = 1
}

if (import.meta.main) await main()
