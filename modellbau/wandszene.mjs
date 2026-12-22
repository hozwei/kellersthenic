// Stand: 21.12.2026
// Entwurf für 5-s-Clips nach kurzhantelszenen.mjs. Noch kein Exportlauf.
import fs from 'node:fs/promises'
import * as T from 'three'
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js'
import {GLTFExporter} from 'three/addons/exporters/GLTFExporter.js'
import {clip} from './clip.mjs'
import {pruefeGeometrie} from './bewegungstest.mjs'

globalThis.self??=globalThis
const basis='../Ansichten/'
const lesen=async p=>{const b=await fs.readFile(basis+p);return b.buffer.slice(b.byteOffset,b.byteOffset+b.byteLength)}
const laden=async p=>(await new GLTFLoader().parseAsync(await lesen(p),''))
// Dieselben Werte wie KGG in mobilitaet.mjs (umgreifen) und GRIFF in _anbau.mjs.
export const GRIFF={vor:.105,tief:.036,quer:0,dreh:-.4}
import {haltungen} from './haltung.mjs'
import {wandBauen,wandSetzen} from './wand.mjs'
import {zeitpunkte} from './bewegungstest.mjs'
import {wandprobe} from './wandtest.mjs'
import {bewegungsapparat} from './achsen.mjs'
import assert from 'node:assert/strict'


// Lage der Hantel im Bezug des Handgelenks, gemessen an der unbewegten Figur
// (wie _anbau.mjs). Die Griffachse liegt schräg in der Hand (dreh).
function griffLage(figur){
  figur.updateMatrixWorld(true)
  const P=n=>figur.getObjectByName(n).getWorldPosition(new T.Vector3())
  return ['L','R'].map(seite=>{
    const s=seite==='L'?1:-1
    const w=figur.getObjectByName('wrist_'+seite),W=P('wrist_'+seite)
    const lang=P('finger3-1_'+seite).sub(W).normalize()
    const quer=P('finger2-1_'+seite).sub(P('finger5-1_'+seite))
    quer.addScaledVector(lang,-quer.dot(lang)).normalize()
    const innen=quer.clone().cross(lang).multiplyScalar(-s).normalize()
    const mitte=W.clone().addScaledVector(lang,GRIFF.vor).addScaledVector(innen,GRIFF.tief).addScaledVector(quer,GRIFF.quer)
    quer.applyAxisAngle(innen,GRIFF.dreh*s)
    const y=innen.clone().cross(quer).normalize()
    const welt=new T.Matrix4().makeBasis(quer,y,quer.clone().cross(y)).setPosition(mitte)
    return {seite,lokal:w.matrixWorld.clone().invert().multiply(welt)}
  })
}

// Vorschlag zur gemeinsamen Integration. Für Gerätebahnen mit zwei Gewichten
// beide Seiten angeben. Bei nur einer Hantel ausschließlich die Griffseite.
export async function wandszene(id,figur,seite,hanteln=[]){
  const {glb}=await clip(id,figur,seite)
  const {scene,animations}=await new GLTFLoader().parseAsync(glb,'')
  const aus=new T.Scene()
  aus.name=scene.name
  aus.add(...scene.children)
  const roh=(await laden('Modelle/'+figur+'.glb')).scene
  roh.updateMatrixWorld(true)
  const form=haltungen(roh.getObjectByName('Koerper'),figur==='weiblich')
  const s=seite==='L'?1:-1
  const w=form.achsenStellen(id,0,s).wand
  assert(w,'Wandlage fehlt')
  aus.add(wandBauen(w))
  form.achsenStellen('stand')
  if(hanteln.length){
  const geraet=(await laden('Modelle/kurzhanteln.glb')).scene
  const vorlagen=[]
  geraet.traverse(o=>{if(/^Hantel/.test(o.name)&&!/^Hantel/.test(o.parent?.name||''))vorlagen.push(o)})
  if(vorlagen.length<2)throw Error('kurzhanteln.glb · zwei Hanteln erwartet')
  // Beide Hanteln hängen unter einem Knoten mit dem Gerätenamen (wie die
  // Station beim Latzug). Ihre Lage folgt dem Handgelenk über eigene Spuren
  // zu denselben Zeiten wie der Körper. Am Knochen befestigt würde der
  // GLTFLoader die zweite Hülle umbenennen (kurzhanteln_1) und die
  // abgenommenen Montagekontakte gingen verloren.
  const huelle=new T.Group()
  huelle.name='kurzhanteln'
  aus.add(huelle)
  const zeiten=animations[0].tracks.find(t=>t.name==='root.position').times
  const mixer=new T.AnimationMixer(aus)
  mixer.clipAction(animations[0]).play()
  const lagen=griffLage(roh).map(({seite,lokal},i)=>{
    if(!hanteln.includes(seite))return null
    const kopie=vorlagen[i].clone(true)
    kopie.name='Kurzhantel_'+seite
    huelle.add(kopie)
    return {seite,lokal,kopie,wrist:aus.getObjectByName('wrist_'+seite),ort:[],dreh:[]}
  }).filter(Boolean)
  assert.equal(lagen.length,hanteln.length)
  const m=new T.Matrix4(),p=new T.Vector3(),q=new T.Quaternion(),sk=new T.Vector3()
  for(const t of zeiten){
    mixer.setTime(t)
    aus.updateMatrixWorld(true)
    for(const l of lagen){
      m.multiplyMatrices(l.wrist.matrixWorld,l.lokal).decompose(p,q,sk)
      const n=l.dreh.length
      if(n&&q.x*l.dreh[n-4]+q.y*l.dreh[n-3]+q.z*l.dreh[n-2]+q.w*l.dreh[n-1]<0)q.set(-q.x,-q.y,-q.z,-q.w)
      l.ort.push(...p.toArray());l.dreh.push(...q.toArray())
    }
  }
  mixer.setTime(0)
  for(const l of lagen){
    animations[0].tracks.push(new T.VectorKeyframeTrack(l.kopie.name+'.position',zeiten,l.ort),
      new T.QuaternionKeyframeTrack(l.kopie.name+'.quaternion',zeiten,l.dreh))
    l.kopie.position.fromArray(l.ort,0);l.kopie.quaternion.fromArray(l.dreh,0);l.kopie.scale.set(1,1,1)
  }
  mixer.stopAllAction()
  }
  animations[0].name=id+'_'+figur
  aus.updateMatrixWorld(true)
  return new Uint8Array(await new GLTFExporter().parseAsync(aus,{binary:true,trs:true,onlyVisible:false,animations}))
}

// Wie pruefung.mjs für eine Übungsszene: Montage des Geräts abgleichen,
// dann jede Stellung des Clips (Körper, Hantel, Boden, Selbstschnitt).
export async function pruefen(datei,uebung,hoehe,figur,seite){
  const geraet=(await laden('Modelle/kurzhanteln.glb')).scene
  geraet.updateMatrixWorld(true)
  if(!globalThis.__montage_kurzhanteln){pruefeGeometrie(geraet,[],'kurzhanteln');globalThis.__montage_kurzhanteln=1}
  const {scene,animations}=await laden(datei)
  scene.updateMatrixWorld(true)
  const boden=new T.Box3().setFromObject(scene,true).min.y
  if(Math.abs(boden)>=.0001)throw Error(datei+' · Bodenbezug '+boden)
  pruefeGeometrie(scene,animations,datei,{...uebung,hoehe})
  // Zusätzlich am rekonstruierten Clip in beiden Bewegungsrichtungen prüfen.
  const roh=(await laden('Modelle/'+figur+'.glb')).scene
  roh.updateMatrixWorld(true)
  const form=haltungen(roh.getObjectByName('Koerper'),figur==='weiblich')
  const haut=scene.getObjectByName('Koerper')
  const mixer=new T.AnimationMixer(scene)
  const anim=animations[0],aktion=mixer.clipAction(anim).play()
  aktion.setLoop(T.LoopOnce,1)
  aktion.clampWhenFinished=true
  const pruefe=wandprobe(haut),lesen=bewegungsapparat(haut)
  const s=seite==='L'?1:-1
  const wand=scene.getObjectByName('Wand'),geraete=scene.getObjectByName('kurzhanteln')
  assert(wand,'Wandnetz fehlt')
  const ort0=wand.matrixWorld.clone(),p=new T.Vector3(),box=new T.Box3()
  for(const zeit of zeitpunkte(anim)){
    const u=Math.max(0,Math.min(1,zeit/2,(5-zeit)/2))
    const t=u*u*(3-2*u)
    const w=form.achsenStellen(uebung.id,t,s).wand
    mixer.setTime(zeit)
    scene.updateMatrixWorld(true)
    assert(wand.matrixWorld.equals(ort0),'Wand versetzt')
    const kontakt=w.tuch?wand.getObjectByName('Handtuch'):wand
    assert(kontakt,'Kontaktfläche fehlt')
    box.setFromObject(kontakt,true)
    const rand=(w.richtung===1?box.min:box.max)[w.achse]
    assert(Math.abs(rand-w.ort)<1e-7,'Kontaktfläche versetzt')
    // Beim Export sind die Hanteln eigene, animierte Knoten.
    geraete?.traverse(m=>{
      if(!m.isMesh)return
      for(let j=0;j<m.geometry.attributes.position.count;j++){
        m.getVertexPosition(j,p).applyMatrix4(m.matrixWorld)
        assert(w.richtung*(rand-p[w.achse])>=0,datei+' · Gerät durchdringt die Wand bei '+zeit)
      }
    })
    wandSetzen(haut,w)
    pruefe(uebung.id,t,s,lesen(),datei+' '+zeit)
  }
}

