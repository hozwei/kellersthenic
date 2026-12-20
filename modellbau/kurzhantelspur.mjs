// Gewebespuren der Familie kurzhanteln. Gleicher Ablauf wie muskelspur.mjs,
// nur mit eigener Auswahl der Übungen. aufnahmen.mjs und muskelspur.mjs
// bleiben unverändert: Beide gehen in die Prüfsumme jeder Spur ein, eine
// Änderung würde die sechs Latzug-Spuren ungültig machen.
// Aufruf: GEWEBE_PUFFER=<ordner> node kurzhantelspur.mjs [kh_curl_maennlich …]
import fs from 'node:fs/promises'
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js'
import {AnimationMixer} from 'three'
import {atlasLesen,skelett} from './skelett.mjs'
import {hartgewebe} from './hartgewebe.mjs'
import {unterhaut} from './unterhaut.mjs'
import {muskulatur} from './muskulatur.mjs'
import {gewebe,laden} from './aufnahmen.mjs'
import {gleitwege} from './gleitwege.mjs'
import {kontaktplan} from './feinkontakt.mjs'
import {schreiben,pruefsumme,spurPruefen,kontaktspeicher} from './spurwerk.mjs'

const basis='../Ansichten/'
const atlas=atlasLesen(Uint8Array.from(await fs.readFile(basis+'knochen.bin')).buffer)
const filter=new Set(process.argv.slice(2))
const liste=JSON.parse((await fs.readFile(basis+'uebungen.js','utf8')).split('=').slice(1).join('=').trim().replace(/;$/,''))
await fs.mkdir(basis+'Bewegungen',{recursive:true})
for(const u of Object.values(liste))for(const typ of ['maennlich','weiblich']){
  const id=u.id+'_'+typ
  if(u.familie!=='kurzhanteln'||filter.size&&!filter.has(id))continue
  const beginn=Date.now(),hash=await pruefsumme(id)
  const {kopf,proben}=await laden(id,u)
  const glb=Uint8Array.from(await fs.readFile(basis+'Modelle/'+id+'.glb'))
  const {scene,animations}=await new GLTFLoader().parseAsync(glb.buffer,'')
  const mixer=new AnimationMixer(scene)
  mixer.clipAction(animations[0]).play()
  scene.updateMatrixWorld(true)
  const haut=scene.getObjectByName('Koerper')
  const m=muskulatur(haut,gewebe,null,true)
  const s=skelett(haut,atlas),fest=hartgewebe(s.knochen)
  const aussen=unterhaut(haut)
  function stellen(t){
    mixer.setTime(t)
    scene.updateMatrixWorld(true)
    s.stellen()
    fest.stellen()
    aussen.stellen()
    return {fest,aussen}
  }
  const wege=gleitwege(proben,kopf,m.gewebe,stellen)
  console.log(id,'Gleitbahnen',JSON.stringify(wege))
  const speicher=kontaktspeicher(process.env.GEWEBE_PUFFER)
  const plan=kontaktplan(m.gewebe,gewebe,stellen,speicher)
  const spur=schreiben({...kopf,wege,hash,muskeln:m.gewebe.teile.length},proben,.000072,.000081,plan)
  s.entfernen()
  m.entfernen()
  if(hash!==await pruefsumme(id))throw Error('Quelldateien während der Berechnung geändert')
  const datei=basis+'Bewegungen/'+id+'.spur.gz'
  await fs.writeFile(datei+'.neu',spur)
  await fs.rename(datei+'.neu',datei)
  const {anzahl,fehler,rms}=await spurPruefen(id,u)
  console.log(id,anzahl,'Stützstellen,',Math.round(spur.length/1024),'KiB, Rundungsfehler in mm',(rms*1e3).toFixed(3),'RMS,',(fehler*1e3).toFixed(3),'maximal,',Math.round((Date.now()-beginn)/1000),'s')
}
