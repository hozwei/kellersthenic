// Offline abgetastete Muskel- und Sehnenflächen. Die Referenzpose,
// Gelenke und Kontaktparameter werden direkt aus dem jeweiligen GLB gelesen.
import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import {AnimationMixer} from 'three'
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js'
import {atlasLesen,skelett} from './skelett.mjs'
import {muskulatur} from './muskulatur.mjs'
import {sehnen} from './sehnen.mjs'
import {createHash} from 'node:crypto'
import {zeitkontakt} from './zeitkontakt.mjs'
import {zwischenraum} from './zwischenraum.mjs'
import path from 'node:path'

const basis='../Ansichten/'
globalThis.self=globalThis
globalThis.createImageBitmap=async blob=>{
  const png=Buffer.from(await blob.arrayBuffer())
  return {width:png.readUInt32BE(16),height:png.readUInt32BE(20)}
}
const lese=async p=>Uint8Array.from(await fs.readFile(basis+p)).buffer
const knochen=atlasLesen(await lese('knochen.bin'))
export const gewebe=atlasLesen(await lese('muskelatlas.bin'))

async function aufnahme(id,{zugEnde,halteEnde,dauer}){
  const {scene,animations}=await new GLTFLoader().parseAsync(await lese('Modelle/'+id+'.glb'),'')
  const mixer=new AnimationMixer(scene)
  mixer.clipAction(animations[0]).play()
  assert(Math.abs(animations[0].duration-dauer)<.00001)
  scene.updateMatrixWorld(true)
  const haut=scene.getObjectByName('Koerper')
  const s=skelett(haut,knochen),m=muskulatur(haut,gewebe,s.knochen),a=sehnen(haut,s.knochen)
  const flaechen=[a.mesh,...m.seiten].map(mesh=>mesh.geometry.attributes.position.array)
  const groessen=flaechen.map(z=>z.length)
  const halbe=32,proben=[],material=[]
  const start=[0,groessen[0],groessen[0]+groessen[1]]
  const breite=start[2]+groessen[2]
  function stellen(i){
    const t=i<=halbe?zugEnde*i/halbe:halteEnde+(dauer-halteEnde)*(i/halbe-1)
    mixer.setTime(t)
    scene.updateMatrixWorld(true)
    return s.stellen()
  }
  for(let i=0;i<2*halbe;i++){
    const d=stellen(i),roh=new Float32Array(breite)
    d.materialprobe=(a,i)=>roh.set(a,start[i])
    material.push(roh)
    a.stellen(d)
    m.stellen(d)
    const pose=new Float32Array(breite)
    let j=0
    for(const z of flaechen){pose.set(z,j);j+=z.length}
    proben.push(pose)
    if((i+1)%16===0)console.log(id,'Gewebe',i+1,'von',2*halbe)
  }
  const kontakt=zeitkontakt(proben,material,groessen[0],i=>zwischenraum(haut,s.knochen,stellen(i)))
  console.log(id,'zeitlich gekoppelte Kontakte',kontakt.aktiv,'von',kontakt.gesamt,'Verschiebung RMS in mm',(kontakt.rms*1e3).toFixed(4))
  a.entfernen();m.entfernen();s.entfernen()
  return {kopf:{id,dauer,zugEnde,halteEnde,groessen,kontakt,flaechen:m.gewebe.index.length},proben}
}

const quellen=['achsen','ansatz','baender','bahnen','eigenkontakt','faserlage','kollision','gleitlager','gleitflaechen','gewebe','hartgewebe','knorpel','lamellen','muskeldruck','muskulatur',
  'ruempfe','schichten','sehnen','skelett','unterhaut','zugwege','zwischenraum','verband','zusammenhalt','aufnahmen','zeitkontakt']
export async function grundlage(id){
  const h=createHash('sha256')
  for(const name of [...quellen.map(p=>p+'.mjs'),basis+'Modelle/'+id+'.glb',basis+'knochen.bin',basis+'muskelatlas.bin']){
    h.update(await fs.readFile(name))
  }
  return h.digest('hex')
}

// Für längere Rechnungen die ungerundeten Stützstellen optional
// wiederverwenden. Es gelten genau dieselben Eingaben wie beim
// direkten Neubau. Keine Rohdaten in der ausgelieferten Vorschau.
export async function laden(id,u){
  const ordner=process.env.GEWEBE_PUFFER
  if(!ordner)return aufnahme(id,u)
  await fs.mkdir(ordner,{recursive:true})
  const quelle=await grundlage(id)
  const datei=path.join(ordner,id+'-'+quelle+'.roh')
  let alt
  try{alt=await fs.readFile(datei)}catch(e){if(e.code!=='ENOENT')throw e}
  if(alt){
    const ende=alt.indexOf(10)
    const {kopf,digest,n,laenge}=JSON.parse(alt.toString('utf8',0,ende))
    const b=alt.subarray(ende+1)
    assert.equal(digest,createHash('sha256').update(b).digest('hex'))
    assert.equal(kopf.id,id)
    assert.equal(laenge*n*4,b.length)
    if(['dauer','zugEnde','halteEnde'].every(k=>kopf[k]===u[k])){
      return {kopf,proben:Array.from({length:n},(_,i)=>
        new Float32Array(b.buffer.slice(b.byteOffset+4*i*laenge,b.byteOffset+4*(i+1)*laenge)))}
    }
  }
  const {kopf,proben}=await aufnahme(id,u)
  assert.equal(quelle,await grundlage(id),'Quellen während der Aufnahme geändert')
  const h=createHash('sha256')
  for(const p of proben)h.update(p)
  const info={kopf,n:proben.length,laenge:proben[0].length,digest:h.digest('hex')}
  const ziel=datei+'.'+process.pid+'.neu'
  const f=await fs.open(ziel,'w')
  try{
    await f.writeFile(JSON.stringify(info)+'\n')
    for(const p of proben)await f.writeFile(Buffer.from(p.buffer,p.byteOffset,p.byteLength))
  }finally{await f.close()}
  await fs.rename(ziel,datei)
  return {kopf,proben}
}
export async function* uebungen(filter=new Set(process.argv.slice(2))){
  const liste=JSON.parse((await fs.readFile(basis+'uebungen.js','utf8')).split('=').slice(1).join('=').trim().replace(/;$/,''))
  for(const u of Object.values(liste))if(u.familie==='latzug'){
    for(const typ of ['maennlich','weiblich']){
      const id=u.id+'_'+typ
      if(!filter.size||filter.has(id))yield [id,u]
    }
  }
}
if(import.meta.main){
  assert(process.env.GEWEBE_PUFFER,'Zum Zwischenlagern GEWEBE_PUFFER angeben')
  for await(const [id,u] of uebungen()){
    const start=Date.now()
    const {proben}=await laden(id,u)
    console.log(id,proben.length,'Rohpositionen',Math.round((Date.now()-start)/1000),'s')
  }
}
