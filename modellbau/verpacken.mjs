// Nur einen vollständig geprüften Modellbestand verpacken.
import './pruefung.mjs'
import fs from 'node:fs'
import {spurPruefen} from './spurwerk.mjs'
import {aktuellPruefen} from './uebungsexport.mjs'
import {atmungPruefen} from './atmung.mjs'
import {flaechenAktualisieren,flaechenDatei,FIGUREN} from './muskelflaechen.mjs'
import {koerpermuskelnAktualisieren} from './koerpermuskeln.mjs'
import {gzipSync} from 'node:zlib'
const basis='../Ansichten/'
const data=path=>fs.readFileSync(basis+path)
const lese=path=>data(path).toString('utf8')
// Übungsszenen mit Übungsdatei (szenen.js) gehen nur kompakt in die Vorschau,
// ohne ihre Gewebespur (die gibt es nur in der Webfassung, webfassung.mjs).
const szenen=await aktuellPruefen()
atmungPruefen()
// Muskelflächen der Grundfiguren und Muskelrollen unter „Körper“ (Nr. 3g).
await flaechenAktualisieren()
koerpermuskelnAktualisieren()
const kompakt=new Set(Object.keys(szenen))
const dateien=['knochen.bin','muskelatlas.bin','muskelkarte.svg',...fs.readdirSync(basis+'Modelle').filter(x=>x.endsWith('.glb')&&!kompakt.has(x.slice(0,-4))).map(x=>'Modelle/'+x)]
for(const e of Object.values(szenen))for(const d of [e.datei,e.bindung])if(!dateien.includes(d))dateien.push(d)
for(const f of FIGUREN)dateien.push(flaechenDatei(f))
const uebungen=JSON.parse(lese('uebungen.js').split('=').slice(1).join('=').trim().replace(/;$/,''))
for(const u of Object.values(uebungen)){
  if(!['latzug','kurzhanteln'].includes(u.familie))continue
  for(const figur of ['maennlich','weiblich']){
    const id=u.id+'_'+figur
    await spurPruefen(id,u)
    if(!kompakt.has(id))dateien.push('Bewegungen/'+id+'.spur.gz')
  }
}
const gepackt=Object.fromEntries(dateien.map(p=>[p,(p.endsWith('.gz')?data(p):gzipSync(data(p),{level:9})).toString('base64')]))
const css=lese('stil.css').replace('Manrope.ttf','data:font/ttf;base64,'+data('Manrope.ttf').toString('base64'))
const start=lese('index.html').replace('<!--DATEIMODUS-->','<script>window.DATEN='+JSON.stringify(gepackt)+'</script>')
 .replace('<link rel="stylesheet" href="stil.css">',()=>'<style>'+css+'</style>')
 .replace(/<script src="([^"]+)"><\/script>/g,(_,p)=>(p==='technik.js'?'<script id="technik">':'<script>')+lese(p).replace(/<\/script/gi,'<\\/script')+'</script>')
fs.writeFileSync(basis+'Vorschau.html',start+'\n<!--\n'+lese('Three-Lizenz.txt')+'\n'+lese('Manrope-Lizenz.txt')+'\n-->')
