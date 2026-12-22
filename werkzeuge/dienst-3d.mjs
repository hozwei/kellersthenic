// Passt den Service Worker der 3D-Ansicht (Modellbau/sw-vorlage.js) für die App an; die Webfassung selbst bleibt unverändert.
//  - Beim Einrichten kommt die Startseite vom Server statt aus dem Zwischenspeicher des Browsers. Nach einem neuen Paket nennt
//    die alte Seite Dateien, die es nicht mehr gibt.
//  - Eine später geladene Startseite ersetzt die abgelegte nicht. Die abgelegte gehört zu den Dateien daneben; eine neuere nennt
//    Dateien, die noch nicht auf dem Gerät liegen, und ohne Netz bliebe die Ansicht leer.
/** @param {string} js @returns {string} */
export function dienstAnpassen(js) {
  const ersetzen = (/** @type {string} */ alt, /** @type {string} */ neu) => {
    if (js.split(alt).length !== 2) throw Error('sw.js der 3D-Ansicht hat sich geändert, Stelle nicht gefunden: ' + alt)
    js = js.replace(alt, () => neu)
  }
  ersetzen("new Request(u,{cache:'force-cache'})", "new Request(u,{cache:u==='./'?'reload':'force-cache'})")
  ersetzen("if(antwort.ok){cache.put('./',antwort.clone());return antwort}", 'if(antwort.ok)return antwort')
  return js
}
