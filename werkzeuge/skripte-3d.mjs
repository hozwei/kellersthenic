// Nur die zwei Formen der erzeugten Webfassung übernehmen. Bei einer Änderung der Vorlage den Bau abbrechen.
export function skripteAuslagern(html, ablegen) {
  let pos = 0, nummer = 0, ausgabe = ''
  const marken = html.matchAll(/<\/?script\b/gi)
  for (const anfang of marken) {
    const ende = marken.next().value
    const start = html.indexOf('>', anfang.index)
    if (anfang[0][1] === '/' || !ende || start < 0 || start >= ende.index) throw Error('Skriptanfang in index.html ungültig')
    const schluss = /^<\/script\s*>/i.exec(html.slice(ende.index))
    if (!schluss) throw Error('Skriptende in index.html ungültig')
    const attribute = html.slice(anfang.index + anfang[0].length, start).trim()
    const code = html.slice(start + 1, ende.index).trim()
    let datei
    if (attribute) {
      const quelle = /^src\s*=\s*"([\w.-]+\.js)"$/i.exec(attribute)
      if (!quelle || code) throw Error('Unbekannter Skriptverweis in index.html')
      datei = quelle[1]
    } else {
      datei = ablegen('inline-' + nummer++ + '.js', Buffer.from(code + '\n'))
    }
    ausgabe += html.slice(pos, anfang.index) + '<script src="' + datei + '"></script>'
    pos = ende.index + schluss[0].length
  }
  return ausgabe + html.slice(pos)
}
