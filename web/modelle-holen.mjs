// Bau des Image: lädt das Modell-Paket der 3D-Ansicht nach modelle.lock, prüft die SHA-256 und entpackt es nach web/3d.
// Ohne URL im Lock (noch kein Release-Paket) entsteht das Image ohne 3D-Ansicht; die App blendet sie dann aus.
import { createHash } from 'node:crypto'
import { readFile, writeFile, rm, mkdir } from 'node:fs/promises'
import { execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

const wurzel = fileURLToPath(new URL('..', import.meta.url))
const lock = JSON.parse(await readFile(wurzel + 'modelle.lock', 'utf8'))
if (!lock.url) { console.log('modelle.lock ohne url: Image ohne 3D-Ansicht'); process.exit(0) }
if (!/^https:\/\//.test(lock.url) || !/^[0-9a-f]{64}$/.test(lock.sha256)) throw Error('modelle.lock: url (https) und sha256 erwartet')
const antwort = await fetch(lock.url, { redirect: 'follow' })
if (!antwort.ok) throw Error(`Modell-Paket: HTTP ${antwort.status} für ${lock.url}`)
const inhalt = Buffer.from(await antwort.arrayBuffer())
const summe = createHash('sha256').update(inhalt).digest('hex')
if (summe !== lock.sha256 || inhalt.length !== lock.groesse) throw Error(`Modell-Paket: Prüfsumme ${summe} statt ${lock.sha256}`)
await rm(wurzel + 'web/3d', { recursive: true, force: true })
await mkdir(wurzel + 'web', { recursive: true })
await writeFile('/tmp/modelle.tar', inhalt)
// nur 3d/… entpacken, keine absoluten Pfade oder ..
const liste = execFileSync('tar', ['-tf', '/tmp/modelle.tar'], { encoding: 'utf8' }).split('\n').filter(Boolean)
if (liste.some(p => !p.startsWith('3d/') || p.split('/').includes('..'))) throw Error('Modell-Paket enthält Pfade außerhalb von 3d/')
// nur normale Dateien und Ordner (erstes Zeichen der langen Liste), keine Links oder Geräte
const arten = execFileSync('tar', ['-tvf', '/tmp/modelle.tar'], { encoding: 'utf8' }).split('\n').filter(Boolean).map(z => z[0])
if (arten.some(a => a !== '-' && a !== 'd')) throw Error('Modell-Paket enthält Links oder besondere Dateien')
execFileSync('tar', ['-xf', '/tmp/modelle.tar', '-C', wurzel + 'web', '--no-same-owner'])
await rm('/tmp/modelle.tar')
console.log(`Modell-Paket ${lock.datei} geprüft und entpackt (${(inhalt.length / 1e6).toFixed(1)} MB)`)
