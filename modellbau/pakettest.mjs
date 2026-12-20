// Abgleich einer bestehenden Offline-Kopie ohne Installation, Webserver
// oder Neuberechnung. Kein aus der HTML-Datei gelesener Code wird ausgeführt.
import assert from 'node:assert/strict'
import {readFileSync,readdirSync} from 'node:fs'
import {gunzipSync} from 'node:zlib'

const basis=new URL('../Ansichten/',import.meta.url)
const lesen=name=>readFileSync(new URL(name,basis))
const text=name=>lesen(name).toString('utf8')

function abgleich(){
  const quelle=text('index.html')
  const paket=lesen('Vorschau.html')
  const marke='<script>window.DATEN='
  const anfang=paket.indexOf(marke)
  const ende=paket.indexOf('</script>',anfang+marke.length)
  assert(anfang>=0&&ende>anfang,'Datenblock in Vorschau.html fehlt')
  const daten=JSON.parse(paket.toString('utf8',anfang+marke.length,ende))
  const modelle=readdirSync(new URL('Modelle/',basis)).filter(n=>n.endsWith('.glb'))
  // Szenen mit Übungsdatei sind nur kompakt und ohne Gewebespur verpackt.
  const szenen=JSON.parse(text('szenen.js').replace(/^\s*const\s+SZENEN\s*=\s*/,'').replace(/;\s*$/,''))
  const kompakt=new Set(Object.keys(szenen))
  const namen=['muskelkarte.svg','knochen.bin','muskelatlas.bin',...modelle.filter(n=>!kompakt.has(n.slice(0,-4))).map(n=>'Modelle/'+n)]
  for(const f of ['maennlich','weiblich'])namen.push('Uebungen/flaechen_'+f+'.bin.gz')
  for(const e of Object.values(szenen)){
    assert.equal(lesen(e.datei).length,e.bytes,'szenen.js veraltet · '+e.datei)
    for(const d of [e.datei,e.bindung])if(!namen.includes(d))namen.push(d)
  }
  const uebungen=JSON.parse(text('uebungen.js').replace(/^\s*const\s+UEBUNGEN\s*=\s*/,'').replace(/;\s*$/,''))
  for(const u of Object.values(uebungen)){
    assert(/^[a-z][a-z0-9_]*$/.test(u.id),'Übungs-ID prüfen')
    for(const f of ['maennlich','weiblich']){
      const id=u.id+'_'+f
      assert(modelle.includes(id+'.glb'),'Szenendatei fehlt · '+id+'.glb')
      if(['latzug','kurzhanteln'].includes(u.familie)&&!kompakt.has(id))namen.push('Bewegungen/'+id+'.spur.gz')
    }
  }
  for(const name of namen){
    const kodiert=daten[name]
    assert(typeof kodiert==='string','In Vorschau.html fehlt '+name)
    const b=Buffer.from(kodiert,'base64')
    assert(b.toString('base64')===kodiert,'Ungültige Kodierung · '+name)
    const inhalt=name.endsWith('.gz')?b:gunzipSync(b)
    assert(inhalt.equals(lesen(name)),'Andere Daten · '+name)
    delete daten[name]
  }
  assert(!Object.keys(daten).length,'Zusätzliche Daten in Vorschau.html · '+Object.keys(daten).join(', '))

  // Am Rest der Seite jede Einbettung wieder durch ihren Verweis
  // ersetzen. So fällt auch eine veraltete Menü- oder Textfassung auf.
  let html=paket.toString('utf8',0,anfang)+'<!--DATEIMODUS-->'+paket.toString('utf8',ende+'</script>'.length)
  function entnehmen(name,inhalt,verweis){
    assert(html.includes(inhalt),'Fehlt oder abweichend · '+name)
    html=html.replace(inhalt,()=>verweis)
  }
  const css=text('stil.css').replace('Manrope.ttf','data:font/ttf;base64,'+lesen('Manrope.ttf').toString('base64'))
  entnehmen('stil.css oder Manrope.ttf','<style>'+css+'</style>','<link rel="stylesheet" href="stil.css">')
  const skripte=[...quelle.matchAll(/<script src="([\w.-]+\.js)"><\/script>/g)]
  for(const [tag,name] of skripte){
    const start=name==='technik.js'?'<script id="technik">':'<script>'
    const code=text(name).replace(/<\/script/gi,'<\\/script')
    entnehmen(name,start+code+'</script>',tag)
  }
  entnehmen('Lizenzen','\n<!--\n'+text('Three-Lizenz.txt')+'\n'+text('Manrope-Lizenz.txt')+'\n-->','')
  assert(html===quelle,'Andere Seitenstruktur · index.html')
  console.log('Vorschau stimmt überein ·',namen.length,'Datendateien,',skripte.length,'Skripte, HTML, CSS, Schrift und Lizenzen')
}

try{abgleich()}catch(e){
  console.error('Paketprüfung fehlgeschlagen ·',e.message)
  process.exitCode=1
}
