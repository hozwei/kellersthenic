// Zweiter Faktor (TOTP) für die Browserprüfungen: Hülle um die api-Funktion eines Prüfskripts. Nach Anmeldung oder
// Passwortwechsel richtet sie TOTP ein, wenn die Sitzung es verlangt, und gibt bei der Anmeldung den Code ein. Ein Code
// gilt nur einmal: vor jedem Code wartet sie, bis ein neuer Zeitschritt (30 s) begonnen hat.
// Aufruf: const { huelle, code } = require('./zweiter-faktor.cjs'); const api = huelle(async (…) => …)
const crypto = require('crypto')

const SCHLUESSEL = new Map() // Name → Buffer
const LETZTER = new Map() // Name → zuletzt benutzter Zeitschritt

function base32Lesen(s) {
  const A = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'
  let bits = 0, wert = 0
  const aus = []
  for (const z of s.toUpperCase().replace(/[\s=]/g, '')) {
    wert = (wert << 5) | A.indexOf(z); bits += 5
    if (bits >= 8) { aus.push((wert >>> (bits - 8)) & 255); bits -= 8 }
  }
  return Buffer.from(aus)
}
function hotp(k, n) {
  const z = Buffer.alloc(8); z.writeBigUInt64BE(BigInt(n))
  const h = crypto.createHmac('sha1', k).update(z).digest()
  const o = h[19] & 15
  return String((((h[o] & 0x7f) << 24) | (h[o + 1] << 16) | (h[o + 2] << 8) | h[o + 3]) % 1e6).padStart(6, '0')
}
const warten = (ms) => new Promise(r => setTimeout(r, ms))

/** Schlüssel merken (aus der Einrichtung in der Oberfläche). */
function merken(name, schluesselText) { SCHLUESSEL.set(name, base32Lesen(schluesselText)) }

/** Nächster Code für das Konto; wartet, bis ein neuer Zeitschritt begonnen hat (mit 2 s Abstand zur Grenze). */
async function code(name) {
  const k = SCHLUESSEL.get(name)
  if (!k) throw Error('kein TOTP-Schlüssel für ' + name)
  for (;;) {
    const ms = Date.now(), s = Math.floor(ms / 30000)
    if (s > (LETZTER.get(name) ?? -1) && ms % 30000 >= 2000) { LETZTER.set(name, s); return hotp(k, s) }
    await warten(30000 - (ms % 30000) + 2000)
  }
}

/** Die Prüfungen legen ihren Bestand selbst an: vor dem ersten eigenen Ort die beiden Orte des Standardbestands entfernen. */
let bestandGeleert = false
function huelle(api) {
  const auspacken = (r) => (r && typeof r === 'object' && 'json' in r && 'status' in r ? r.json : r)
  const neu = async (...args) => {
    const vor = typeof args[0] === 'string' ? [] : [args[0]]
    const [m, p, d] = args.slice(vor.length)
    if (m === 'POST' && p === '/orte' && !bestandGeleert) {
      bestandGeleert = true
      for (const o of auspacken(await api(...vor, 'GET', '/geraete')).orte) if (['Zuhause', 'Im Freien'].includes(o.name)) await api(...vor, 'DELETE', '/orte/' + o.id, {})
    }
    let r = await api(...args)
    if (m === 'POST' && p === '/anmeldung' && auspacken(r)?.zweiter_faktor && SCHLUESSEL.has(d.name)) {
      r = await api(...vor, 'POST', '/anmeldung/code', { code: await code(d.name) })
    }
    if (m === 'POST' && ['/anmeldung', '/anmeldung/code', '/ich/passwort'].includes(p)) {
      const ich = auspacken(await api(...vor, 'GET', '/ich'))
      if (ich.totp_einrichten && !ich.passwort_aendern) {
        const s = auspacken(await api(...vor, 'POST', '/ich/totp/start', {}))
        merken(ich.name, s.schluessel)
        await api(...vor, 'POST', '/ich/totp/bestaetigen', { code: await code(ich.name) })
      }
    }
    return r
  }
  return neu
}

module.exports = { huelle, code, merken, hotp, base32Lesen }
