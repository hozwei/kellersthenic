// BodyParts3D, © The Database Center for Life Science licensed under CC Attribution 4.0 International
// https://dbarchive.biosciencedbc.jp/en/bodyparts3d/lic.html
// Einmalige Auswahl, Achsenwechsel und Vereinfachung im Bauverzeichnis.
import fs from 'node:fs/promises'
import {inflateRawSync} from 'node:zlib'
import {createHash} from 'node:crypto'
import {MeshoptSimplifier as M} from 'three/addons/libs/meshopt_simplifier.module.js'
import {flaeche} from './ruempfe.mjs'
import {netzform} from './atlasform.mjs'
import {bereinigen,anschnitt} from './neuaufteilung.mjs'
import {lageplan} from './ansatz.mjs'

const datei='isa_BP3D_4.0_obj_99.zip'
const url='https://dbarchive.biosciencedbc.jp/data/bodyparts3d/LATEST/'+datei
const lokal='fasern/'+datei
const summe='ac7d9ab0b3d75b4c75445f0f39e3782f309bbb321d2191f449773107ae504793'
let zip=await fs.readFile(lokal).catch(e=>{if(e.code!=='ENOENT')throw e})
const vorhanden=!!zip
if(!zip){
  const antwort=await fetch(url)
  if(!antwort.ok)throw Error('Fehler beim Einlesen von '+url)
  zip=Buffer.from(await antwort.arrayBuffer())
}
if(createHash('sha256').update(zip).digest('hex')!==summe)throw Error('Andere Ausgabe von BodyParts3D')
if(!vorhanden){
  await fs.mkdir('fasern',{recursive:true})
  await fs.writeFile(lokal,zip,{flag:'wx'})
}

// Die OBJ-Dateien direkt aus dem geprüften Archiv lesen.
const ende=zip.lastIndexOf(Buffer.from([80,75,5,6]))
const objekte=new Map()
for(let i=zip.readUInt32LE(ende+16);i<ende;){
  if(zip.readUInt32LE(i)!==0x02014b50)throw Error('Ungültiger Verzeichniseintrag')
  const n=zip.readUInt16LE(i+28)
  const name=zip.toString('utf8',i+46,i+46+n).split('/').pop()
  const a=zip.readUInt32LE(i+42)
  const b=a+30+zip.readUInt16LE(a+26)+zip.readUInt16LE(a+28)
  const daten=zip.subarray(b,b+zip.readUInt32LE(i+20))
  objekte.set(name,()=>inflateRawSync(daten).toString())
  i+=46+n+zip.readUInt16LE(i+30)+zip.readUInt16LE(i+32)
}
function quelle(id){
  return id===9003?'FJ3131':id>=9000?null:'FJ'+id+(id<=1554?'M':'')
}

// Die Nummern in Kontaktmeldungen sind Modell-IDs. Bezeichnung und
// FMA-Kennung der Originalstruktur aus demselben geprüften OBJ-Archiv
// lesen, aus dem auch das Netz erstellt wird. Der für eine Verformung
// benutzte Bereich ist nicht zwingend die markierbare Muskelgruppe.
function verzeichnis(ids){
  const eigen=new Map([[9001,'Breiter Rückenmuskel'],[9002,'Gerader Bauchmuskel'],
    [9004,'Innerer schräger Bauchmuskel'],[9005,'Querer Bauchmuskel'],[9006,'Quadratischer Lendenmuskel']])
  const liste=['| ID | Vorlagenname | Quelle | Region | Formfeld | Markierung |','|---:|---|---|---|---|---|']
  for(const id of ids){
    const lage=lageplan.get(id)
    if(!lage)throw Error('Unbekannte Teilform '+id)
    const obj=quelle(id)
    let name=eigen.get(id),beleg='Eigenform'
    if(obj){
      const kopf=objekte.get(obj+'.obj')().slice(0,900)
      name=/^# English name\s*:\s*(.+)$/m.exec(kopf)?.[1]?.trim()
      const konzept=/^# Concept ID\s*:\s*(FMA\d+)/m.exec(kopf)?.[1]
      if(!konzept||!kopf.includes('File ID : '+obj))throw Error('Vorlagenkennung fehlt bei '+id)
      beleg=obj+' · '+konzept
    }
    if(!name||name.includes('|'))throw Error('Vorlagenname fehlt bei '+id)
    const kennung=lage.auswahl===lage.gruppe?'wie Formfeld':lage.auswahl??'–'
    liste.push('| '+[id,name,beleg,lage.gebiet,lage.gruppe,kennung].join(' | ')+' |')
  }
  return liste.join('\n')
}

const [aktion,...werte]=process.argv.slice(2)
if(aktion==='--verzeichnis'||aktion==='--abgleichen'){
  const ids=[...lageplan.keys()].sort((a,b)=>a-b)
  if(aktion==='--verzeichnis')console.log(verzeichnis(werte.length?werte.map(Number):ids))
  else{
    if(werte.length)throw Error('--abgleichen prüft das vollständige Verzeichnis')
    const anleitung=await fs.readFile('../Anatomie.md','utf8')
    if(!anleitung.includes('\n'+verzeichnis(ids)+'\n'))throw Error('Teilformen in Anatomie.md mit --verzeichnis aktualisieren')
    const daten=await fs.readFile('../Ansichten/muskelatlas.bin')
    let pos=0
    for(const id of lageplan.keys()){
      if(pos+64>daten.length)throw Error('Datensatz für Teilform '+id+' fehlt')
      const name=daten.toString('utf8',pos,pos+44).split('\0')[0]
      if(name!==String(id))throw Error('Atlas erwartet Teilform '+id+' bei Byte '+pos)
      const n=daten.readUInt32LE(pos+56),k=daten.readUInt32LE(pos+60)
      const ende=pos+64+2*n+2*k
      if(!n||!k||n%3||k%3||ende>daten.length)throw Error('Unvollständige Teilform '+id)
      for(let j=pos+64+2*n;j<ende;j+=2){
        if(daten.readUInt16LE(j)>=n/3)throw Error('Unbekannter Punkt in Teilform '+id)
      }
      pos=ende
    }
    if(pos!==daten.length)throw Error('Unerwartetes Ende des Muskelatlas')
    console.log(ids.length,'Teilformen in Vorlage, Modell, Binärdatei und Anleitung abgeglichen.')
  }
}else if(aktion)throw Error('Unbekannte Option '+aktion)
else await bauen()

async function bauen(){
  await M.ready
  const teile=[]
  let dreiecke=0
  for(const [id,{gebiet}] of lageplan){
    const name=quelle(id)
    const vorlage=!name
    const {xyz,ind}=vorlage?flaeche(id):{xyz:[],ind:[]}
    const obj=vorlage?'':objekte.get(name+'.obj')()
    for(const z of obj.split('\n')){
      if(z.startsWith('v ')){
        const [,x,y,h]=z.split(/\s+/)
        xyz.push(+x,+h,-y)
      }else if(z.startsWith('f ')){
        const e=z.trim().split(/\s+/).slice(1).map(a=>parseInt(a,10)-1)
        for(let j=2;j<e.length;j++)ind.push(e[0],e[j-1],e[j])
      }
    }
    if(!xyz.length||!ind.length||!xyz.every(Number.isFinite))throw Error(name??String(id))
    const daten=Float32Array.from(xyz)
    const remap=M.generatePositionRemap(daten,3)
    const ix=bereinigen(daten,Uint32Array.from(ind,j=>remap[j]))
    const digital=[1475,1491,1492,1493,1494,1495,1497,1498].includes(id)
    const [basis,flaechen]=digital?anschnitt(daten,ix,803.493):id===9003?anschnitt(daten,ix,.053,0):[daten,ix]
    const {p,kurz}=netzform(basis,flaechen,id,gebiet)
    const header=Buffer.alloc(64)
    header.write(String(id))
    header.writeUInt32LE(p.length,56)
    header.writeUInt32LE(kurz.length,60)
    teile.push(header,Buffer.from(p.buffer),Buffer.from(Uint16Array.from(kurz).buffer))
    dreiecke+=kurz.length/3
  }
  const ausgabe=Buffer.concat(teile)
  console.log(teile.length/3,'Vorlagen,',dreiecke,'Dreiecke,',ausgabe.length,'Byte')
  await fs.writeFile('../Ansichten/muskelatlas.bin',ausgabe)
}
