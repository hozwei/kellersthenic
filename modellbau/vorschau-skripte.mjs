// Die Vorschau kennt nur lokale JS-Dateien und das bereits eingebettete Startskript.
export function skripteEinbetten(html, lese) {
  return html.replace(/<script\b([^>]*)>/gi, (tag, attribute, pos) => {
    if (!attribute.trim()) return tag
    const quelle = /^\s+src\s*=\s*"([\w.-]+\.js)"\s*$/i.exec(attribute)
    if (!quelle || !/^\s*<\/script\s*>/i.test(html.slice(pos + tag.length))) {
      throw Error('Unbekannter Skriptverweis in der Vorschau')
    }
    const name = quelle[1]
    const start = name === 'technik.js' ? '<script id="technik">' : '<script>'
    return start + lese(name).replace(/<\/script/gi, s => '<\\/' + s.slice(2))
  })
}
