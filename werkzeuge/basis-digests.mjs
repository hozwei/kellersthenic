#!/usr/bin/env node
// Frischt die Digests der Basis-Images im Dockerfile auf (FROM name:tag@sha256:…), aus Docker Hub (offizielle Images).
// Aufruf: node werkzeuge/basis-digests.mjs [--pruefen]   (--pruefen: nur melden, Exit 1 bei neuerem Digest)
// Vor jedem Release laufen lassen; der nächtliche Scan (Trivy) meldet Lücken in einem älteren Basis-Image.
import { readFileSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const DATEI = fileURLToPath(new URL('../Dockerfile', import.meta.url))
const nurPruefen = process.argv.includes('--pruefen')

async function digest(name, tag) {
  const repo = name.includes('/') ? name : 'library/' + name
  const { token } = await (await fetch(`https://auth.docker.io/token?service=registry.docker.io&scope=repository:${repo}:pull`)).json()
  const r = await fetch(`https://registry-1.docker.io/v2/${repo}/manifests/${tag}`, { method: 'HEAD', headers: {
    authorization: 'Bearer ' + token, accept: 'application/vnd.oci.image.index.v1+json, application/vnd.docker.distribution.manifest.list.v2+json' } })
  if (!r.ok) throw new Error(`${name}:${tag}: HTTP ${r.status}`)
  return r.headers.get('docker-content-digest')
}

let text = readFileSync(DATEI, 'utf8')
let neu = 0
for (const m of [...text.matchAll(/^FROM ([a-z0-9._/-]+):([A-Za-z0-9._-]+)@(sha256:[0-9a-f]{64})/gm)]) {
  const [, name, tag, alt] = m
  const aktuell = await digest(name, tag)
  if (!/^sha256:[0-9a-f]{64}$/.test(aktuell || '')) throw new Error(`${name}:${tag}: kein gültiger Digest`)
  if (aktuell === alt) { console.log(`${name}:${tag} aktuell`); continue }
  console.log(`${name}:${tag} ${alt} → ${aktuell}`)
  text = text.replaceAll(`${name}:${tag}@${alt}`, `${name}:${tag}@${aktuell}`)
  neu++
}
if (neu && !nurPruefen) {
  text = text.replace(/(# Basis-Images über Digest festgehalten \(Stand )[0-9.]+/, `$1${new Date().toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit', year: 'numeric' })}`)
  writeFileSync(DATEI, text)
}
if (neu && nurPruefen) process.exitCode = 1
