// Kleiner Leser für NENNUNGEN.md (Seite „Lizenzen und Nennungen“, lizenzen.jsx): genau die dort benutzten Formen,
// ohne HTML aus dem Text zu übernehmen. Ohne JSX, damit die Tests ihn direkt laden (test/c-lizenzen.test.js).

const zellen = (zeile) => zeile.trim().replace(/^\|/, '').replace(/\|$/, '').split('|').map(z => z.trim())

/**
 * Markdown von NENNUNGEN.md in Blöcke: {art: 'h1'|'h2'|'p'|'tabelle', …}. Kommentare (<!-- … -->) fallen weg, ebenso die
 * Navigationszeile unter der Überschrift (nur Links ins Repo).
 */
export function bloecke(md) {
  // Zwischen den Textstücken einen Abstand lassen, damit keine neue Markierung entsteht.
  const zeilen = md.replace(/<!--[\s\S]*?(?:-->|$)/g, ' ').split(/\r\n?|\n/)
  const aus = []
  for (let i = 0; i < zeilen.length;) {
    const z = zeilen[i]
    if (!z.trim()) { i++; continue }
    const h = /^(#{1,3}) (.+)$/.exec(z)
    if (h) { aus.push({ art: 'h' + h[1].length, text: h[2].trim() }); i++; continue }
    if (z.trim().startsWith('|')) {
      const tab = []
      while (i < zeilen.length && zeilen[i].trim().startsWith('|')) tab.push(zellen(zeilen[i++]))
      const kopf = tab[0], koerper = tab.slice(1).filter(r => !r.every(c => /^:?-{3,}:?$/.test(c)))
      aus.push({ art: 'tabelle', kopf, zeilen: koerper })
      continue
    }
    const absatz = []
    while (i < zeilen.length && zeilen[i].trim() && !/^#{1,3} /.test(zeilen[i]) && !zeilen[i].trim().startsWith('|')) absatz.push(zeilen[i++].trim())
    aus.push({ art: 'p', text: absatz.join(' ') })
  }
  // Navigationszeile direkt unter der ersten Überschrift (Übersicht · Quellen und Dank · English)
  const nav = aus.findIndex((b, j) => j > 0 && aus[j - 1].art === 'h1' && b.art === 'p' && b.text.startsWith('['))
  if (nav > 0) aus.splice(nav, 1)
  return aus
}

