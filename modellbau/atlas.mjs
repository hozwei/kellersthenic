// Vorlagen für den anatomischen Aufbau. Originale bleiben im Bauverzeichnis.
// Herkunft, Bearbeitung und Lizenz der Modelle stehen in Anatomie.md.
import fs from 'node:fs/promises'
import path from 'node:path'
import {createHash} from 'node:crypto'
import {MeshoptSimplifier as M} from 'three/addons/libs/meshopt_simplifier.module.js'

const verzeichnis='atlas/'
const quellen=JSON.parse(await fs.readFile('atlas-quellen.json','utf8'))
const basis='https://bonehub.github.io/Educational-Atlas/Mesh/'
const hash=b=>createHash('sha256').update(b).digest('hex')
async function laden(name){
  const arm=name.startsWith('https://')
  const url=arm?name:basis+name
  const pfad=verzeichnis+(arm?path.basename(name):'Modelle/'+name)
  const erwartet=quellen[name]
  const alt=await fs.readFile(pfad).catch(e=>{if(e.code!=='ENOENT')throw e})
  if(alt){
    if(hash(alt)!==erwartet)throw Error('Abweichende lokale Datei bleibt unverändert · '+pfad)
    return alt
  }
  const antwort=await fetch(url)
  if(!antwort.ok)throw Error(url+' · '+antwort.status)
  const daten=Buffer.from(await antwort.arrayBuffer())
  if(hash(daten)!==erwartet)throw Error('Abweichende Geometrie · '+url)
  await fs.mkdir(path.dirname(pfad),{recursive:true})
  await fs.writeFile(pfad,daten)
  return daten
}

// Geschlossene Komponenten voneinander trennen. Einzelne winzige Inseln
// aus der Segmentierung würden als frei schwebende Spitzen mitwandern.
function zusammenhang(index,anzahl,minimum){
  const eltern=Int32Array.from({length:anzahl},(_,i)=>i)
  const wurzel=i=>{
    while(eltern[i]!==i)i=eltern[i]=eltern[eltern[i]]
    return i
  }
  for(let i=0;i<index.length;i+=3){
    const j=wurzel(index[i])
    eltern[wurzel(index[i+1])]=j;eltern[wurzel(index[i+2])]=j
  }
  const menge=new Map()
  let max=0
  for(const i of index){
    const j=wurzel(i),n=(menge.get(j)||0)+1
    menge.set(j,n);max=Math.max(max,n)
  }
  if(menge.size===1)return index
  return index.filter(i=>menge.get(wurzel(i))>=max*minimum)
}

async function lesen(name,ziel){
  const stl=await laden(name),n=stl.readUInt32LE(80)
  if(stl.length!==84+50*n)throw Error('Kein binäres STL · '+name)
  const xyz=new Float32Array(9*n)
  for(let i=0;i<n;i++)for(let j=0;j<9;j++)xyz[9*i+j]=stl.readFloatLE(96+i*50+j*4)
  // Die Quelle ist eine Liste unabhängiger Dreiecke. Identische
  // Koordinaten vor dem Vereinfachen an gemeinsamen Ecken verbinden.
  let ix=M.generatePositionRemap(xyz,3)
  ix=zusammenhang(ix,xyz.length/3,name.includes('PHALANGE')?.02:.078)
  const [ordnung,anzahl]=M.compactMesh(ix)
  const werte=new Float32Array(anzahl*3)
  for(let i=0;i<ordnung.length;i++){
    const j=ordnung[i]
    if(j>=anzahl)continue
    for(let k=0;k<3;k++)werte[j*3+k]=xyz[i*3+k]
  }
  const [kurz]=M.simplify(ix,werte,3,Math.min(ziel*3,ix.length),.025,['RegularizeLight'])
  const [karte,anz]=M.compactMesh(kurz)
  if(anz>65535)throw Error('Zu viele Punkte · '+name)
  const punkte=new Float32Array(3*anz)
  for(let i=0;i<karte.length;i++){
    const j=karte[i]
    if(j>=anz)continue
    for(let k=0;k<3;k++)punkte[j*3+k]=werte[i*3+k]
  }
  return {punkte,index:new Uint16Array(kurz)}
}

await M.ready
const teile=[]
for(const name of Object.keys(quellen)){
  const arm=name.startsWith('https://')
  const kurz=path.basename(name,'.stl')
  const id=arm?kurz.replace('Human_','').replace('_1','').toUpperCase():
    (name.startsWith('01')?'M_':'W_')+kurz
  const ziel=arm?4800:/MAXILLA/.test(id)?16800:/MANDIBLE/.test(id)?3000:/_HIP|SACRUM/.test(id)?4600:
    /SCAPULA|FEMUR|TIBIA/.test(id)?3200:/RIB/.test(id)?500:/VERTEBRA/.test(id)?1180:
    /HAND|FOOT/.test(id)?640:/FIBULA|CLAVICLE|STERNUM/.test(id)?1040:500
  const {punkte,index}=await lesen(name,ziel)
  // Puffereinheiten 0,05 mm um die jeweilige Mitte. Die Anpassung an
  // die beiden Figuren wird im Skelett vorgenommen und bleibt reversibel.
  const min=[Infinity,Infinity,Infinity],max=[-Infinity,-Infinity,-Infinity]
  for(let i=0;i<punkte.length;i++){
    const j=i%3
    min[j]=Math.min(min[j],punkte[i]);max[j]=Math.max(max[j],punkte[i])
  }
  const mitte=min.map((x,j)=>Math.round((x+max[j])/2))
  const xyz=Int16Array.from(punkte,(p,i)=>Math.round((p-mitte[i%3])*20))
  const header=Buffer.alloc(64)
  if(id.length>43)throw Error(id)
  header.write(id,0,44,'ascii')
  mitte.forEach((v,i)=>header.writeInt32LE(v,44+4*i))
  header.writeUInt32LE(xyz.length,56)
  header.writeUInt32LE(index.length,60)
  teile.push(header,Buffer.from(xyz.buffer),Buffer.from(index.buffer))
}
const daten=Buffer.concat(teile)
console.log(teile.length/3,'Knochenvorlagen',daten.length,'Byte')
await fs.writeFile('../Ansichten/knochen.bin',daten)
