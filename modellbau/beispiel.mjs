// Aus derselben Quelle lesen, die beim Öffnen von Anatomie.md sichtbar ist.
// Für die Vorschau werden weder Pakete installiert noch Dateien geschrieben.
import fs from 'node:fs/promises'
import path from 'node:path'
import {fileURLToPath} from 'node:url'
import {createServer} from 'node:http'
import {spawnSync} from 'node:child_process'
import {createReadStream} from 'node:fs'
import {pipeline} from 'node:stream/promises'

const wurzel=fileURLToPath(new URL('../',import.meta.url))
const ansichten=path.join(wurzel,'Ansichten')
const datei=path.join(ansichten,'Beispiel.html')
const film=path.join(wurzel,'Filmbeispiel','film.mjs')
const quelle=(await fs.readFile(path.join(wurzel,'Anatomie.md'),'utf8')).replaceAll('\r\n','\n')
function beispiel(name,typ){
  const block='`'.repeat(3)
  const teile=quelle.split('<!-- '+name+' -->\n\n'+block+typ+'\n')
  if(teile.length!==2)throw Error('Genau ein Codebeispiel für '+name+' in Anatomie.md erwartet')
  const ende=teile[1].indexOf('\n'+block+'\n')
  if(ende<0)throw Error('Unvollständiger Codeblock für '+name)
  return teile[1].slice(0,ende)+'\n'
}
function syntax(name,code){
  const p=spawnSync(process.execPath,['--check','--input-type=module'],{input:code,encoding:'utf8'})
  if(p.error)throw p.error
  if(p.status!==0)throw Error(name+' · '+p.stderr)
}

const befehl=process.argv[2]||''
if(process.argv.length>3||!['','--pruefen','--speichern','--datei'].includes(befehl))
  throw Error('Aufruf · node beispiel.mjs [--pruefen | --speichern | --datei]')
const html=befehl==='--datei'?await fs.readFile(datei,'utf8'):beispiel('Beispiel.html','html')
const video=beispiel('film.mjs','js')
const skript=html.match(/<script type="module">([\s\S]*?)<\/script>/)
if(!skript)throw Error('Das Beispiel benötigt ein Modulskript')

const pfade=new Map()
function eintragen(name,typ){
  pfade.set('/'+name,{pfad:path.join(ansichten,name),typ})
}
eintragen('technik.js','text/javascript; charset=utf-8')
eintragen('uebungen.js','text/javascript; charset=utf-8')
for(const n of ['knochen.bin','muskelatlas.bin'])eintragen(n,'application/octet-stream')
for(const figur of ['maennlich','weiblich']){
  eintragen('Modelle/'+figur+'.glb','model/gltf-binary')
  for(const griff of ['latzug','latzug_eng','latzug_neutral']){
    const id=griff+'_'+figur
    eintragen('Modelle/'+id+'.glb','model/gltf-binary')
    eintragen('Bewegungen/'+id+'.spur.gz','application/gzip')
  }
}

if(befehl==='--pruefen'){
  syntax('Beispiel.html',skript[1])
  syntax('film.mjs',video)
  for(const {pfad} of pfade.values())await fs.access(pfad)
  console.log('Beispiel.html, film.mjs und',pfade.size,'lokale Abhängigkeiten geprüft')
}else if(befehl==='--speichern'){
  for(const p of [datei,film]){
    if(await fs.lstat(p).catch(e=>{if(e.code!=='ENOENT')throw e}))
      throw Error('EEXIST · Datei bereits vorhanden · '+p)
  }
  await fs.mkdir(path.dirname(film),{recursive:true})
  await fs.writeFile(datei,html,{flag:'wx'})
  await fs.writeFile(film,video,{flag:'wx'})
  console.log('Gespeichert',datei,film)
}else{
  const host='127.0.0.1',port=Number(process.env.PORT??8765)
  if(!Number.isInteger(port)||port<1||port>65535)throw Error('Ungültiger Port')
  const server=createServer(async(req,res)=>{
    const pfad=req.url.split('?')[0]
    res.setHeader('Cache-Control','no-store')
    if(!['GET','HEAD'].includes(req.method))return res.writeHead(405).end()
    if(pfad==='/favicon.ico')return res.writeHead(204).end()
    if(pfad==='/'||pfad==='/Beispiel.html')
      return res.writeHead(200,{'Content-Type':'text/html; charset=utf-8'}).end(html)
    // Nur die oben genannten Laufzeitdaten ausliefern.
    const daten=pfade.get(pfad)
    if(!daten)return res.writeHead(404).end()
    try{
      const {size}=await fs.stat(daten.pfad)
      res.writeHead(200,{'Content-Type':daten.typ,'Content-Length':size})
      if(req.method==='HEAD')return res.end()
      await pipeline(createReadStream(daten.pfad),res)
    }catch(e){
      if(!res.headersSent)res.writeHead(e.code==='ENOENT'?404:500).end()
      else res.destroy()
    }
  })
  server.on('error',e=>{
    console.error(e.code==='EADDRINUSE'?'Port belegt · PORT ändern oder bisherigen Testserver beenden':e.message)
    process.exitCode=1
  })
  server.listen(port,host,()=>{
    console.log('Quelle',befehl==='--datei'?datei:'Anatomie.md')
    console.log('http://'+host+':'+port+'/Beispiel.html')
    console.log('Zum Beenden Strg+C drücken.')
  })
}
