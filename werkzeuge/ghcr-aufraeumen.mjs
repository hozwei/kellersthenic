#!/usr/bin/env node
// Räumt ungetaggte Fassungen des Image in GHCR auf (Abgleich L14), ohne je etwas zu entfernen, das ein Tag braucht.
//
// In GHCR ist jedes Manifest eine eigene Fassung. Ein getaggter Index (0.10.0, main, latest …) verweist auf ungetaggte
// Plattform-Manifeste und Herkunftsnachweise; die Signaturen von cosign liegen unter Tags „sha256-<digest>“ als Index, dessen
// Signatur-Manifest wieder ungetaggt ist (gemessen 21.12.2026; GHCR kennt die Referrers-API nicht). „Ungetaggte löschen“
// würde also Plattformen und Signaturen zerstören. Deshalb:
//   1. Wurzeln sind alle Tags außer den Signatur-Tags „sha256-<digest>[.sig|.att|.sbom]“.
//   2. Behalten wird alles, was von einer Wurzel aus erreichbar ist: Kinder eines Index, die Signatur-Tags jedes behaltenen
//      Digest samt ihren Kindern, und jede Fassung, deren Manifest ein behaltenes als subject nennt (falls GHCR die
//      Referrers-API einmal unterstützt). Bis nichts mehr dazukommt.
//   3. Entfernt wird nur, was danach übrig ist und älter als MINDEST_TAGE (laufende Bauten legen erst den Digest ab und
//      setzen die Tags später). Darunter fallen alte main-Indizes samt ihren Plattformen und ihren eigenen Signaturen.
//   Abbruch ohne Löschen, wenn ein behaltenes Manifest nicht lesbar ist, wenn latest oder eine Version X.Y.Z als Tag fehlt
//   oder wenn das Ergebnis nicht plausibel ist. Nicht lesbare Kandidaten bleiben. Danach wird jedes behaltene Manifest
//   zurückgelesen. Entfernte Fassungen lassen sich 30 Tage über die API wiederherstellen (IDs stehen im Bericht).
//
// Aufruf (GitHub Actions, .github/workflows/aufraeumen.yml):
//   GITHUB_TOKEN=… GITHUB_ACTOR=… node werkzeuge/ghcr-aufraeumen.mjs --konto=<owner> [--paket=kellersthenic] [--loeschen]
//   ohne --loeschen nur Bericht (Trockenlauf). --nur-registry: ohne Token und ohne Löschen nur die Tags lesen und prüfen,
//   dass alles von ihnen Erreichbare lesbar ist (lokale Prüfung des Wegs).

export const SIGNATUR_TAG = /^sha256-([0-9a-f]{64})(?:\.(?:sig|att|sbom))?$/
export const VERSION_TAG = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/
export const ANNAHME = ['application/vnd.oci.image.index.v1+json', 'application/vnd.docker.distribution.manifest.list.v2+json',
  'application/vnd.oci.image.manifest.v1+json', 'application/vnd.docker.distribution.manifest.v2+json'].join(', ')
const DIGEST = /^sha256:[0-9a-f]{64}$/

/**
 * Plan aus den Fassungen ({id, name: digest, created_at, tags: []}) und einer Funktion manifest(digest) → JSON (wirft bei
 * Fehler). Ergebnis: {behalten: Set, entfernen: [Fassung], zuJung: [Fassung], unklar: [Fassung], wurzeln: [tag]}.
 */
export async function planen(fassungen, manifest, { jetzt = Date.now(), mindestTage = 14, pruefeWurzeln = true } = {}) {
  for (const f of fassungen) if (!DIGEST.test(f.name)) throw new Error(`Fassung ${f.id}: kein Digest (${f.name})`)
  // Dieselbe Fassung zweimal (Seiten verschoben, während geblättert wurde): einmal nehmen
  fassungen = [...new Map(fassungen.map(f => [f.id, f])).values()]
  const alter = (f) => (jetzt - Date.parse(f.created_at)) / 86_400_000
  const wurzeln = [], signaturen = new Map()
  for (const f of fassungen) for (const tag of f.tags) {
    const s = SIGNATUR_TAG.exec(tag)
    if (s) { const d = 'sha256:' + s[1]; if (!signaturen.has(d)) signaturen.set(d, []); signaturen.get(d).push(f.name) }
    else wurzeln.push({ tag, digest: f.name })
  }
  if (pruefeWurzeln && (!wurzeln.some(w => w.tag === 'latest') || !wurzeln.some(w => VERSION_TAG.test(w.tag))))
    throw new Error('Abbruch: latest oder eine Version X.Y.Z fehlt unter den Tags (' + wurzeln.map(w => w.tag).join(', ') + ')')
  const behalten = new Set(), gelesen = new Map()
  const lesen = async (d) => {
    if (!gelesen.has(d)) gelesen.set(d, await manifest(d))
    return gelesen.get(d)
  }
  // Behalten: Tiefensuche ohne Rekursion (lange Ketten), Fehler beim Lesen brechen ab
  const aufnehmen = async (start) => {
    const stapel = [start]
    while (stapel.length) {
      const d = stapel.pop()
      if (behalten.has(d)) continue
      if (!DIGEST.test(d)) throw new Error('Abbruch: ungültiger Verweis ' + d)
      behalten.add(d)
      let m
      try { m = await lesen(d) } catch (err) { throw new Error(`Abbruch: behaltenes Manifest ${d} nicht lesbar (${err.message})`) }
      for (const k of m.manifests || []) stapel.push(k.digest)
      for (const s of signaturen.get(d) || []) stapel.push(s)
    }
  }
  for (const w of wurzeln) await aufnehmen(w.digest)
  // Junge Fassungen (laufender Bau, gerade gewandertes Tag, das die API noch nicht kennt) zählen wie Wurzeln: sie bleiben ohnehin,
  // und was sie brauchen, auch
  for (const f of fassungen) if (!(alter(f) >= mindestTage)) await aufnehmen(f.name)
  // Fassungen, die ein behaltenes als subject nennen (Referrers ohne Tag); nicht lesbare bleiben
  const unklar = []
  for (let neu = true; neu;) {
    neu = false
    for (const f of fassungen) {
      if (behalten.has(f.name) || unklar.includes(f)) continue
      let m
      try { m = await lesen(f.name) } catch { unklar.push(f); continue }
      if (m.subject?.digest && behalten.has(m.subject.digest)) { await aufnehmen(f.name); neu = true }
    }
  }
  const rest = fassungen.filter(f => !behalten.has(f.name) && !unklar.includes(f))
  const zuJung = fassungen.filter(f => !(alter(f) >= mindestTage))
  // Indizes zuerst, dann ihre Kinder (kein Index verweist danach auf ein schon entferntes Manifest)
  const istIndex = (f) => Array.isArray(gelesen.get(f.name)?.manifests)
  const entfernen = rest.filter(f => alter(f) >= mindestTage).sort((a, b) => istIndex(b) - istIndex(a) || Date.parse(a.created_at) - Date.parse(b.created_at))
  return { behalten, entfernen, zuJung, unklar, wurzeln: wurzeln.map(w => w.tag), fassungen: fassungen.length }
}

/** Zugriff auf GHCR (Registry) und die Paket-API von GitHub. fetch wird für die Tests übergeben. */
export function zugriff({ konto, paket, token, akteur, fetch: holen = globalThis.fetch }) {
  // Jede Anfrage höchstens 30 s
  const fetch = (url, o = {}) => holen(url, { ...o, signal: AbortSignal.timeout(30_000) })
  const repo = `${konto.toLowerCase()}/${paket}`
  let registryToken = null, pfad = null
  const api = async (methode, url) => {
    const r = await fetch('https://api.github.com' + url, { method: methode, headers: {
      accept: 'application/vnd.github+json', 'x-github-api-version': '2022-11-28', authorization: 'Bearer ' + token } })
    if (!r.ok) throw new Error(`${methode} ${url}: HTTP ${r.status} ${(await r.text()).slice(0, 200)}`)
    return r.status === 204 ? null : r.json()
  }
  const paketPfad = async () => {
    if (!pfad) {
      const k = await api('GET', `/users/${encodeURIComponent(konto)}`)
      pfad = `/${k.type === 'Organization' ? 'orgs' : 'users'}/${encodeURIComponent(konto)}/packages/container/${encodeURIComponent(paket)}`
    }
    return pfad
  }
  return {
    repo,
    async manifest(ref) {
      if (!registryToken) {
        const kopf = token ? { authorization: 'Basic ' + Buffer.from(`${akteur || 'x'}:${token}`).toString('base64') } : {}
        const r = await fetch(`https://ghcr.io/token?service=ghcr.io&scope=repository:${repo}:pull`, { headers: kopf })
        if (!r.ok) throw new Error('ghcr.io Token: HTTP ' + r.status)
        registryToken = (await r.json()).token
      }
      const r = await fetch(`https://ghcr.io/v2/${repo}/manifests/${ref}`, { headers: { authorization: 'Bearer ' + registryToken, accept: ANNAHME } })
      if (!r.ok) throw new Error('HTTP ' + r.status)
      return r.json()
    },
    async digestVon(ref) {
      await this.manifest('latest')
      const r = await fetch(`https://ghcr.io/v2/${repo}/manifests/${ref}`, { method: 'HEAD', headers: { authorization: 'Bearer ' + registryToken, accept: ANNAHME } })
      const d = r.headers.get('docker-content-digest')
      if (!r.ok || !DIGEST.test(d || '')) throw new Error(`${ref}: kein Digest (HTTP ${r.status})`)
      return d
    },
    async tags() {
      await this.manifest('latest')
      const r = await fetch(`https://ghcr.io/v2/${repo}/tags/list?n=10000`, { headers: { authorization: 'Bearer ' + registryToken } })
      if (!r.ok) throw new Error('Tags: HTTP ' + r.status)
      return (await r.json()).tags || []
    },
    async fassungen() {
      const p = await paketPfad(), alle = []
      for (let seite = 1; seite <= 100; seite++) {
        const teil = await api('GET', `${p}/versions?per_page=100&page=${seite}&state=active`)
        alle.push(...teil.map(v => ({ id: v.id, name: v.name, created_at: v.created_at, tags: v.metadata?.container?.tags || [] })))
        if (teil.length < 100) return alle
      }
      throw new Error('mehr als 10.000 Fassungen: Abbruch')
    },
    async entfernen(id) { await api('DELETE', `${await paketPfad()}/versions/${id}`) },
    /** Ziel jedes Tags laut Registry (außer Signatur-Tags): Abgleich mit der API vor dem Löschen. */
    async tagZiele() {
      const aus = new Map()
      for (const t of await this.tags()) if (!SIGNATUR_TAG.test(t)) aus.set(t, await this.digestVon(t))
      return aus
    }
  }
}

function zeile(f) { return `| ${f.id} | \`${f.name}\` | ${f.created_at} | ${f.tags.join(', ') || '–'} |` }

async function main() {
  const arg = (n, v) => (process.argv.find(a => a.startsWith(`--${n}=`)) || '').slice(n.length + 3) || v
  const konto = arg('konto', process.env.GITHUB_REPOSITORY_OWNER), paket = arg('paket', 'kellersthenic')
  const mindestTage = Number(arg('mindest-tage', process.env.MINDEST_TAGE || '14'))
  const hoechstens = Number(arg('hoechstens', '500'))
  const loeschen = process.argv.includes('--loeschen'), nurRegistry = process.argv.includes('--nur-registry')
  if (!konto) throw new Error('--konto fehlt')
  if (!(mindestTage >= 7)) throw new Error('--mindest-tage mindestens 7')
  const z = zugriff({ konto, paket, token: nurRegistry ? null : process.env.GITHUB_TOKEN, akteur: process.env.GITHUB_ACTOR })
  const bericht = []
  const aus = (s) => { console.log(s); bericht.push(s) }
  if (nurRegistry) {
    // Ohne API: Tags als Fassungen (ungetaggte sieht man so nicht); prüft den Weg und dass alles Erreichbare lesbar ist
    const tags = await z.tags(), jeDigest = new Map()
    for (const t of tags) {
      const dg = await z.digestVon(t)
      if (!jeDigest.has(dg)) jeDigest.set(dg, { id: dg.slice(7, 19), name: dg, created_at: new Date(0).toISOString(), tags: [] })
      jeDigest.get(dg).tags.push(t)
    }
    const p = await planen([...jeDigest.values()], (d) => z.manifest(d), { mindestTage })
    aus(`Nur Registry: ${tags.length} Tags, Wurzeln ${p.wurzeln.join(', ')}; erreichbar und lesbar: ${p.behalten.size} Manifeste; Signatur-Tags ohne behaltenes Ziel: ${p.entfernen.length}`)
    for (const f of p.entfernen) aus('  verwaist: ' + f.tags.join(', '))
    return
  }
  if (!process.env.GITHUB_TOKEN) throw new Error('GITHUB_TOKEN fehlt')
  const fassungen = await z.fassungen()
  const p = await planen(fassungen, (d) => z.manifest(d), { mindestTage })
  if (p.behalten.size === 0 || p.entfernen.length > 0.9 * p.fassungen) throw new Error(`Abbruch: Plan nicht plausibel (${p.entfernen.length} von ${p.fassungen} entfernen)`)
  // Abgleich mit der Registry: jedes Tag muss auf ein behaltenes Manifest zeigen (die API kann hinterherhinken)
  for (const [t, d] of await z.tagZiele()) if (!p.behalten.has(d)) throw new Error(`Abbruch: Tag ${t} zeigt laut Registry auf ${d}, der nicht behalten würde`)
  const weg = p.entfernen.slice(0, hoechstens)
  aus(`## GHCR ${z.repo}: ${loeschen ? 'aufräumen' : 'Trockenlauf'}`)
  aus(`${fassungen.length} Fassungen; behalten ${p.behalten.size} (erreichbar von ${p.wurzeln.length} Tags), jünger als ${mindestTage} Tage ${p.zuJung.length}, nicht lesbar (bleiben) ${p.unklar.length}, ${loeschen ? 'entfernt' : 'würde entfernen'} ${weg.length}${p.entfernen.length > weg.length ? ` (von ${p.entfernen.length}, Rest beim nächsten Lauf)` : ''}`)
  aus('Wiederherstellen innerhalb von 30 Tagen: POST …/packages/container/' + paket + '/versions/<ID>/restore')
  aus('\n| ID | Digest | angelegt | Tags |\n|---|---|---|---|')
  for (const f of weg) aus(zeile(f))
  if (loeschen) {
    const fehler = []
    for (const f of weg) { try { await z.entfernen(f.id) } catch (err) { fehler.push(`${f.id} ${f.name}: ${err.message}`) } }
    if (fehler.length) aus(`\nNicht entfernt (${fehler.length}, bleiben bis zum nächsten Lauf):\n` + fehler.map(x => '- ' + x).join('\n'))
    // Zurücklesen: jedes behaltene Manifest lesbar und noch als Fassung da
    const danach = new Set((await z.fassungen()).map(f => f.name))
    for (const d of p.behalten) {
      if (!danach.has(d)) throw new Error('Fehler: behaltene Fassung fehlt danach: ' + d)
      await z.manifest(d)
    }
    aus(`\nZurückgelesen: alle ${p.behalten.size} behaltenen Manifeste vorhanden und lesbar.`)
    if (process.env.GITHUB_STEP_SUMMARY) (await import('node:fs')).appendFileSync(process.env.GITHUB_STEP_SUMMARY, bericht.join('\n') + '\n')
    // Einzelne Fehler (z. B. Fassungen mit mehr als 5.000 Abrufen, Ratenbegrenzung) machen den Lauf nur rot, wenn nichts ging
    if (fehler.length && fehler.length === weg.length) throw new Error('keine Fassung entfernt')
    return
  }
  if (process.env.GITHUB_STEP_SUMMARY) (await import('node:fs')).appendFileSync(process.env.GITHUB_STEP_SUMMARY, bericht.join('\n') + '\n')
}

if (import.meta.main) await main()
