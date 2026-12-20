import {readFile} from 'node:fs/promises'
import assert from 'node:assert/strict'
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js'
import {haltungen} from './haltung.mjs'
import {posen,bewegungen} from './posen.mjs'
import {atlasLesen,skelett} from './skelett.mjs'
import {sehnen} from './sehnen.mjs'
import {sehnenverlauf} from './zeitnetz.mjs'

// Die Schrittweite ist ein Anteil des Stellwegs. Bei einer Änderung
// der Dauer bleibt der Test der Führung durch dieselben Winkel gültig.
const figuren=['maennlich','weiblich']
const args=process.argv.slice(2)
const lese=async id=>Uint8Array.from(await readFile(new URL('../Ansichten/'+id,import.meta.url))).buffer
const faelle=[]
function fall(figur,pose,seite,n,von,bis,grenze){
  assert(figuren.includes(figur)&&bewegungen.includes(pose),'Figur oder Bewegung unbekannt')
  assert(['L','R'].includes(seite),'Seite L oder R')
  assert([n,von,bis].every(Number.isSafeInteger)&&0<=von&&von<bis&&bis<=n,'Bereich 0 ≤ von < bis ≤ Schritte')
  assert(grenze===null||Number.isFinite(grenze)&&grenze>0,'Positive Grenze in mm erforderlich')
  faelle.push({figur,pose,seite,n,von,bis,grenze})
}
if(!args.length){
  // Zwei vormals sprunghafte Wechsel der Anlageseite. Gilt nur für
  // die angegebenen Wege und die hier getestete Auflösung.
  fall('maennlich','graetsche','L',480,338,368,1)
  fall('weiblich','kosake','R',480,170,192,1)
  // Wenig Spiel zwischen Haut und Schulterblatt bei der Drehung.
  for(const seite of ['L','R'])fall('weiblich','graetsche',seite,480,451,480,2)
  // Übergang an der Kniekehle. Die gesamte Figur bleibt im Test,
  // auch die stärker beweglichen Finger und die Schulter.
  for(const figur of figuren){
    fall(figur,'kniebeuge','L',480,454,480,2)
    fall(figur,'kosake','R',480,454,480,2)
  }
}else if(args[0]==='--alle'){
  assert(args.length<=2&&(!args[1]||figuren.includes(args[1])),'--alle [maennlich|weiblich]')
  for(const figur of args[1]?[args[1]]:figuren)for(const pose of bewegungen)
    for(const seite of posen[pose].einseitig?['L','R']:['L'])fall(figur,pose,seite,20,0,20,null)
}else{
  assert(args.length>=4&&args.length<=7,'Figur Bewegung L|R Schritte [von [bis [Grenze_in_mm]]]')
  const [figur,pose,seite,n,von=0,bis=n,grenze]=args
  fall(figur,pose,seite,+n,+von,+bis,grenze===undefined?null:+grenze)
}

const atlas=atlasLesen(await lese('knochen.bin'))
let bilder=0
for(const figur of new Set(faelle.map(z=>z.figur))){
  const {scene}=await new GLTFLoader().parseAsync(await lese('Modelle/'+figur+'.glb'),'')
  const haut=scene.getObjectByName('Koerper')
  const s=skelett(haut,atlas),form=haltungen(haut,figur==='weiblich')
  scene.updateMatrixWorld(true)
  const a=sehnen(haut,s.knochen)
  try {
    for(const {figur:id,pose,seite,n,von,bis,grenze} of faelle){
      if(id!==figur)continue
      const z=sehnenverlauf(a)
      const x=a.mesh.geometry.attributes.position.array
      let anfang
      for(let i=von;i<=bis;i++){
        form.stellen(pose,i/n,seite==='L'?1:-1)
        scene.updateMatrixWorld(true)
        a.stellen(s.stellen())
        if(i===0&&posen[pose].umlauf)anfang=x.slice()
        z.pruefen(i/n)
        bilder++
      }
      const name=[figur,pose,seite,von+'–'+bis+'/'+n].join(' ')
      if(anfang&&bis===n)assert(x.every((v,i)=>Math.abs(v-anfang[i])<1e-5),name+' · Schleifennaht')
      console.log(name,JSON.stringify(z.schritt))
      if(grenze!==null)assert(z.schritt.mm<=grenze,name+' · Längenänderung über '+grenze+' mm')
    }
  }finally{a.entfernen();s.entfernen()}
}
console.log('Geprüft',bilder)
