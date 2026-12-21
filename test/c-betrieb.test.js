// Paket C (Abgleich L12, L14, L15): Digests auch in den Workflows, Aufräumen in GHCR ohne Verlust von Plattformen und
// Signaturen, nativer arm64-Bau. Ohne Netz und ohne Docker; den echten Lauf prüft die CI (Prüfweg in Fertigstellung.md).
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { fundstellen, ersetzen, repository, dateien } from '../werkzeuge/basis-digests.mjs'
import { planen, zugriff, SIGNATUR_TAG } from '../werkzeuge/ghcr-aufraeumen.mjs'

const wurzel = new URL('../', import.meta.url)
const lesen = (p) => readFile(new URL(p, wurzel), 'utf8')
const h = (c) => 'sha256:' + c.repeat(64).slice(0, 64)

test('basis-digests: findet Basis-Images und die Bauwerkzeuge der Workflows (L12)', async () => {
  assert.deepEqual(dateien().slice(0, 1), ['Dockerfile'])
  assert.ok(dateien().includes('.github/workflows/ci.yml') && dateien().includes('.github/workflows/plattform.yml'))
  const alle = []
  for (const p of dateien()) for (const f of fundstellen(await lesen(p))) alle.push(`${f.name}:${f.tag}`)
  for (const muss of ['node:26-alpine', 'moby/buildkit:v0.35.2', 'docker/buildkit-syft-scanner:1.13.0']) assert.ok(alle.includes(muss), muss + ' in ' + alle.join(', '))
  // Jede Stelle mit @sha256: in den Workflows ist erfasst (keine übersehene Schreibweise)
  for (const p of dateien()) {
    const text = await lesen(p)
    assert.equal((text.match(/@sha256:[0-9a-f]{64}/g) || []).length, fundstellen(text).length, p)
  }
  for (const n of alle) repository(n.slice(0, n.lastIndexOf(':')))
})

test('basis-digests: Erkennen, Ersetzen und fremde Registries', () => {
  const a = h('a'), b = h('b')
  const text = `FROM node:26-alpine@${a} AS bau\n  driver-opts: image=moby/buildkit:v0.35.2@${a}\n  sbom: generator=docker/x:1.0@${b}\n  image: ghcr.io/o/p:1@${a}\n`
  assert.deepEqual(fundstellen(text).map(f => `${f.name}:${f.tag}`), ['node:26-alpine', 'moby/buildkit:v0.35.2', 'docker/x:1.0', 'ghcr.io/o/p:1'])
  const neu = ersetzen(text, new Map([['moby/buildkit:v0.35.2', b], ['node:26-alpine', a]]))
  assert.ok(neu.includes(`moby/buildkit:v0.35.2@${b}`) && neu.includes(`node:26-alpine@${a}`) && neu.includes(`docker/x:1.0@${b}`))
  assert.equal(repository('node'), 'library/node')
  assert.equal(repository('moby/buildkit'), 'moby/buildkit')
  assert.throws(() => repository('ghcr.io/o/p'), /Docker Hub/)
  assert.throws(() => repository('localhost:5000/x'), /Docker Hub/)
})

// Aufbau wie in GHCR gemessen (21.12.2026): Index mit zwei Plattformen und zwei Herkunftsnachweisen; Signaturen unter dem
// Tag sha256-<digest> als Index, dessen Signatur-Manifest ungetaggt ist; cosign --recursive signiert auch die Kinder.
function ghcr() {
  const fassungen = [], manifeste = new Map()
  let n = 0
  const tage = (t) => new Date(Date.UTC(2026, 11, 21) - t * 86_400_000).toISOString()
  const neu = (m, tags = [], alt = 30) => { const d = h((++n).toString(16).padStart(2, '0')); manifeste.set(d, m); fassungen.push({ id: n, name: d, created_at: tage(alt), tags }); return d }
  const signieren = (d, alt) => { const s = neu({ mediaType: 'application/vnd.oci.image.manifest.v1+json', layers: [] }, [], alt); neu({ manifests: [{ digest: s }] }, ['sha256-' + d.slice(7)], alt) }
  const image = (tags, alt) => {
    const kinder = [0, 1, 2, 3].map(() => neu({ mediaType: 'application/vnd.oci.image.manifest.v1+json', layers: [] }, [], alt))
    const index = neu({ manifests: kinder.map(digest => ({ digest })) }, tags, alt)
    for (const d of [index, ...kinder]) signieren(d, alt)
    return { index, kinder }
  }
  return { fassungen, manifeste, image, neu, signieren }
}

test('GHCR: behält Plattformen, Herkunftsnachweise und Signaturen jedes Tags; entfernt alte main-Stände ganz (L14)', async () => {
  const g = ghcr()
  const rel = g.image(['0.10.0', '0.10', 'latest'], 40)
  const altMain = g.image([], 40) // früherer main-Stand: Tag ist weitergewandert
  const main = g.image(['main'], 40)
  const jung = g.image([], 2) // laufender Bau: noch ohne Tag
  // Referrer ohne Tag (Referrers-API): subject auf ein behaltenes Manifest
  const ref = g.neu({ mediaType: 'application/vnd.oci.image.manifest.v1+json', subject: { digest: rel.kinder[0] } }, [], 40)
  const kaputt = g.neu(null, [], 40) // nicht lesbar
  const manifest = async (d) => { const m = g.manifeste.get(d); if (!m) throw new Error('404'); return m }
  const p = await planen(g.fassungen, manifest, { jetzt: Date.UTC(2026, 11, 21), mindestTage: 14 })
  for (const d of [rel.index, ...rel.kinder, main.index, ...main.kinder, ref]) assert.ok(p.behalten.has(d), 'behalten ' + d)
  // jede Signatur der behaltenen (Signatur-Tag, sein Index und das ungetaggte Signatur-Manifest)
  const sigTag = (d) => g.fassungen.find(f => f.tags.includes('sha256-' + d.slice(7)))
  for (const d of [rel.index, ...rel.kinder, main.index, ...main.kinder]) {
    const s = sigTag(d)
    assert.ok(p.behalten.has(s.name), 'Signatur-Index von ' + d)
    assert.ok(p.behalten.has(g.manifeste.get(s.name).manifests[0].digest), 'Signatur-Manifest von ' + d)
  }
  const weg = new Set(p.entfernen.map(f => f.name))
  for (const d of [altMain.index, ...altMain.kinder]) {
    assert.ok(weg.has(d), 'alter main-Stand weg ' + d)
    assert.ok(weg.has(sigTag(d).name), 'samt seiner Signatur')
  }
  assert.equal(p.entfernen.length, 5 * 3, 'genau der alte main-Stand: Index, vier Kinder, je Signatur-Index und -Manifest')
  for (const d of [jung.index, ...jung.kinder]) assert.ok(!weg.has(d) && p.zuJung.some(f => f.name === d), 'jünger als 14 Tage bleibt')
  assert.ok(p.unklar.some(f => f.name === kaputt) && !weg.has(kaputt), 'nicht lesbar bleibt')
  for (const f of p.entfernen) assert.ok(!f.tags.some(t => !SIGNATUR_TAG.test(t)), 'nie eine Fassung mit echtem Tag')
  // Indizes vor ihren Kindern
  const pos = (d) => p.entfernen.findIndex(f => f.name === d)
  assert.ok(pos(altMain.index) < Math.min(...altMain.kinder.map(pos)))
})

test('GHCR: alte Signaturform .sig, Dubletten, junger Index auf alte Kinder, Signatur mit subject', async () => {
  const g = ghcr()
  const rel = g.image(['1.0.0', 'latest'], 40)
  // cosign alt: Tag sha256-<d>.sig auf ein Manifest
  const sig = g.neu({ mediaType: 'application/vnd.oci.image.manifest.v1+json', layers: [] }, ['sha256-' + rel.index.slice(7) + '.sig'], 40)
  // junger Index (laufender Bau) verweist auf ein altes ungetaggtes Manifest
  const altKind = g.neu({ mediaType: 'application/vnd.oci.image.manifest.v1+json', layers: [] }, [], 40)
  const jungIdx = g.neu({ manifests: [{ digest: altKind }] }, [], 1)
  // Signatur-Manifest ohne Tag, nur über subject an ein behaltenes gebunden
  const bundle = g.neu({ mediaType: 'application/vnd.oci.image.manifest.v1+json', subject: { digest: rel.index } }, [], 40)
  const doppelt = [...g.fassungen, ...g.fassungen.slice(0, 3)]
  const p = await planen(doppelt, async (d) => g.manifeste.get(d), { jetzt: Date.UTC(2026, 11, 21) })
  for (const d of [sig, altKind, jungIdx, bundle]) assert.ok(p.behalten.has(d), d)
  assert.equal(p.fassungen, g.fassungen.length, 'Dubletten einmal')
  assert.equal(p.entfernen.length, 0)
})

test('GHCR: Abbruch statt Löschen bei Lücken', async () => {
  const g = ghcr()
  const rel = g.image(['0.10.0', 'latest'], 40)
  const ohne = (d) => async (x) => { if (x === d) throw new Error('500'); return g.manifeste.get(x) }
  await assert.rejects(planen(g.fassungen, ohne(rel.kinder[1])), /behaltenes Manifest .* nicht lesbar/)
  const g2 = ghcr(); g2.image(['main'], 40)
  await assert.rejects(planen(g2.fassungen, async (d) => g2.manifeste.get(d)), /latest oder eine Version/)
  await assert.rejects(planen([{ id: 1, name: 'kaputt', created_at: '2026-01-01', tags: ['latest'] }], async () => ({})), /kein Digest/)
})

test('GHCR: Zugriff blättert die Fassungen, löscht über die API des Kontos', async () => {
  const aufrufe = []
  const fetch = async (url, o = {}) => {
    aufrufe.push(`${o.method || 'GET'} ${url}`)
    if (url.endsWith('/users/Hozwei')) return Response.json({ type: 'User' })
    const seite = /[?&]page=(\d+)/.exec(url)
    if (seite) return Response.json(Array.from({ length: seite[1] === '1' ? 100 : 3 }, (_, i) => ({ id: i, name: h('c'), created_at: '2026-01-01T00:00:00Z', metadata: { container: { tags: i ? [] : ['latest'] } } })))
    if (o.method === 'DELETE') return new Response(null, { status: 204 })
    throw new Error('unerwartet ' + url)
  }
  const z = zugriff({ konto: 'Hozwei', paket: 'kellersthenic', token: 't', fetch })
  assert.equal(z.repo, 'hozwei/kellersthenic')
  const f = await z.fassungen()
  assert.equal(f.length, 103)
  assert.deepEqual(f[0].tags, ['latest'])
  await z.entfernen(42)
  assert.ok(aufrufe.includes('DELETE https://api.github.com/users/Hozwei/packages/container/kellersthenic/versions/42'), aufrufe.join('\n'))
})

test('CI: arm64 nativ ohne Emulation, ein Index nur unter seinem Digest, Rauchtest auf beiden Plattformen (L15)', async () => {
  const ci = await lesen('.github/workflows/ci.yml'), pl = await lesen('.github/workflows/plattform.yml')
  assert.ok(!/setup-qemu-action|binfmt/.test(ci + pl), 'keine Emulation mehr')
  assert.match(ci, /bauen-amd64:[\s\S]*?uses: \.\/\.github\/workflows\/plattform\.yml[\s\S]*?plattform: linux\/amd64\s+runner: ubuntu-24\.04\n/)
  assert.match(ci, /bauen-arm64:[\s\S]*?uses: \.\/\.github\/workflows\/plattform\.yml[\s\S]*?plattform: linux\/arm64\s+runner: ubuntu-24\.04-arm\n/)
  assert.match(pl, /push-by-digest=true/)
  assert.match(pl, /provenance: mode=max/)
  assert.match(pl, /sbom: generator=/)
  assert.match(ci, /imagetools create --dry-run/)
  assert.match(ci, /manifests\/\$\{digest\}/, 'Index per PUT unter seinem Digest, ohne Tag')
  assert.match(ci, /needs: \[zusammenfuehren, scannen, rauchtest\]/)
  assert.match(ci, /runner: \[ubuntu-24\.04, ubuntu-24\.04-arm\]/)
  assert.ok(!/needs\.bauen\./.test(ci))
  // Tags erst nach Signatur (unverändert)
  const ver = ci.slice(ci.indexOf('  veroeffentlichen:'))
  assert.ok(ver.indexOf('cosign sign') < ver.indexOf('imagetools create'), 'erst signieren, dann taggen')
  const auf = await lesen('.github/workflows/aufraeumen.yml')
  assert.match(auf, /vars\.GHCR_AUFRAEUMEN == 'loeschen'/, 'geplant nur scharf mit Variable')
  assert.match(auf, /default: false/)
})
