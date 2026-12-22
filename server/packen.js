// Packt große Antworten der API (Brotli, sonst gzip), ohne sich auf einen Reverse Proxy zu verlassen.
// - Nur Routen mit config.packen (server/app.js): Eine gepackte Antwort verrät über ihre Länge etwas über ihren Inhalt, wenn Text
//   von anderen und ein Geheimnis zusammen darin stehen (BREACH). Antworten mit Einmalpasswort, TOTP-Schlüssel, Wiederherstellungs-
//   codes oder Token bleiben deshalb immer ungepackt; neue Routen sind es, bis jemand sie einträgt.
// - Stufe 4: weitere Stufen kosten ein Mehrfaches an Rechenzeit für wenige Prozent. Gepackt wird im Thread-Pool, nicht im Haupt-Thread.
import { brotliCompress, constants, gzip } from 'node:zlib'
import { promisify } from 'node:util'

/** Kleinere Antworten bleiben ungepackt: Sie passen ohnehin in ein oder zwei Pakete. */
export const AB_BYTE = 2048
const ARTEN = {
  br: (text) => promisify(brotliCompress)(text, { params: { [constants.BROTLI_PARAM_QUALITY]: 4, [constants.BROTLI_PARAM_MODE]: constants.BROTLI_MODE_TEXT } }),
  gzip: (text) => promisify(gzip)(text, { level: 4 })
}

/** Verfahren nach Accept-Encoding: Brotli vor gzip (Browser nennen Brotli nur über https); „q=0“ schließt aus. */
export function verfahren(kopf) {
  const erlaubt = new Set()
  for (const teil of String(kopf ?? '').toLowerCase().split(',')) {
    const [name, ...angaben] = teil.split(';').map(s => s.trim())
    if (!angaben.some(a => /^q=0(\.0*)?$/.test(a))) erlaubt.add(name)
  }
  return Object.keys(ARTEN).find(a => erlaubt.has(a)) ?? null
}

/** Hook onSend (server/app.js). */
export async function antwortPacken(req, reply, nutzlast) {
  if (!req.routeOptions.config?.packen) return nutzlast
  reply.header('Vary', 'Accept-Encoding')
  const art = verfahren(req.headers['accept-encoding'])
  if (!art || reply.statusCode !== 200 || typeof nutzlast !== 'string' || nutzlast.length < AB_BYTE || reply.hasHeader('content-encoding')) return nutzlast
  const gepackt = await ARTEN[art](nutzlast)
  reply.header('Content-Encoding', art)
  return gepackt
}
