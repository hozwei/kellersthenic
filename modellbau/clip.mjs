import {blickspuren} from './blicksignal.mjs'
// Freie Haltung als eigenständige glTF-Animation. Die Datei enthält
// Skelett, äußere Figur und Korrekturformen, keine farbigen Innenlagen.
// Im Bauordner mit npm run clip -- kniebeuge weiblich L aufrufen.
// Die Eingangsdaten bleiben unverändert. Ziel ist eine neue Datei.
import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import path from 'node:path'
import {fileURLToPath} from 'node:url'
import {AnimationClip,AnimationMixer,Scene,BufferAttribute,NumberKeyframeTrack,
  Quaternion,QuaternionKeyframeTrack,Vector3,VectorKeyframeTrack} from 'three'
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js'
import {GLTFExporter} from 'three/addons/exporters/GLTFExporter.js'
import './bauen.mjs'
import {haltungen} from './haltung.mjs'
import {bewegungen,posen} from './posen.mjs'

const ordner=path.dirname(fileURLToPath(import.meta.url))
const v=()=>new Vector3()
async function laden(b){
  // Der Loader liefert die Szenenwurzel als Gruppe. Als glTF-Szene
  // exportieren, damit die Haut direkt unter der Wurzel bleibt.
  const {scene}=await new GLTFLoader().parseAsync(b,'')
  const aus=new Scene()
  aus.name=scene.name
  aus.add(...scene.children)
  return aus
}
const kopf=s=>s.getObjectByName('Kopfdetails').children.find(o=>o.isMesh)
const dauer=5
function verlauf(t,umlauf){
  if(umlauf)return t/dauer
  const u=Math.max(0,Math.min(1,t/2,(dauer-t)/2))
  return u*u*(3-2*u)
}
function formnetz(mesh){
  const g=mesh.geometry,werte=['position','normal']
  const basis={}
  for(const key of werte)basis[key]=g.attributes[key].array.slice()
  function probe(){
    const form={}
    for(const key of werte){
      const a=g.attributes[key].array.slice(),b=basis[key]
      for(let j=0;j<a.length;j++)a[j]-=b[j]
      form[key]=a
    }
    return form
  }
  function einsetzen(formen){
    for(const key of werte)g.attributes[key].array.set(basis[key])
    // Einen unbewegten Kopf ohne leere Formkanäle schreiben.
    if(!formen.some(p=>p.position.some(x=>x!==0)))return false
    for(const key of werte)g.morphAttributes[key]=formen.map(f=>new BufferAttribute(f[key],3))
    g.morphTargetsRelative=true
    mesh.updateMorphTargets()
    mesh.morphTargetInfluences[0]=1
    return true
  }
  return {mesh,probe,einsetzen}
}

// Bei Kontaktwechseln benötigt die Haut mehr Formen als in gleichförmigen
// Abschnitten. Das Maximum der Punktabweichung in der Mitte eines
// Intervalls entscheidet, wo ein weiterer Formschlüssel den meisten
// Unterschied macht. Gelenke und Kontur werden getrennt abgetastet.
function formenfolge(aufnehmen,fehlergrenze=.00022){
  const abschnitte=20
  const proben=Array.from({length:abschnitte+1},(_,i)=>aufnehmen(i/abschnitte))
  const offen=[]
  function vergleichen(a,b){
    const c=aufnehmen(.5*(a.u+b.u))
    let max=0
    for(const [j,g] of c.formen.entries()){
      const x=a.formen[j].position,y=b.formen[j].position,p=g.position
      for(let i=0;i<p.length;i+=3){
        const dx=p[i]-.5*(x[i]+y[i]),dy=p[i+1]-.5*(x[i+1]+y[i+1]),dz=p[i+2]-.5*(x[i+2]+y[i+2])
        max=Math.max(max,dx*dx+dy*dy+dz*dz)
      }
    }
    if(max>fehlergrenze**2)offen.push({a,b,c,max})
  }
  for(let i=0;i<abschnitte;i++)vergleichen(proben[i],proben[i+1])
  while(offen.length&&proben.length<64){
    offen.sort((a,b)=>a.max-b.max)
    const {a,b,c}=offen.pop()
    proben.push(c)
    if(b.u-a.u>1/200){
      vergleichen(a,c)
      vergleichen(c,b)
    }
  }
  return proben.sort((a,b)=>a.u-b.u)
}

const DICHT={kniefall:[[192,195].map(y=>y/120)],p2_mac_948:[[29,30],[51,54],[63,64],[66,67],[76,84],[93,102],[156,160],[174,177],[186,189],[204,205],[210,211]].map(x=>x.map(y=>y/120))}
// Die Abtastzeiten enthalten auch die Übergänge der Formgewichte.
// Sonst kann die Zeitinterpolation drei Formen gleichzeitig mischen.
function zeitfolge(proben,umlauf,dicht=[]){
  const rate=120
  const t=Array.from({length:rate*dauer+1},(_,i)=>i/rate)
  // Schnelle Stellen zusätzlich mit 960 Bildern je Sekunde abtasten, sonst weicht das Zwischenbild über 2 mm ab
  for(const [a,b] of dicht)for(let i=1;i<(b-a)*960;i++)t.push(a+i/960,dauer-a-i/960)
  for(const {u} of proben){
    if(u===0||u===1)continue
    if(umlauf)t.push(u*dauer)
    else{
      let a=0,b=2
      for(let i=0;i<32;i++){
        const m=.5*(a+b)
        if(verlauf(m,false)<u)a=m
        else b=m
      }
      t.push(b,dauer-b)
    }
  }
  return t.sort((a,b)=>a-b).filter((x,i)=>!i||x-t[i-1]>1e-6)
}
function richtung(knochen){
  const folge=[],q=new Quaternion()
  function merken(){
    const a=knochen.quaternion
    const faktor=folge.length&&q.dot(a)<0?-1:1
    q.set(a.x*faktor,a.y*faktor,a.z*faktor,a.w*faktor)
    folge.push(...q.toArray())
  }
  function spur(zeiten){
    if(folge.every((x,j)=>Math.abs(x-folge[j%4])<1e-8))return null
    return new QuaternionKeyframeTrack(knochen.name+'.quaternion',zeiten,folge)
  }
  return {merken,spur}
}

function dateiname(pose,figur,seite){
  assert(bewegungen.includes(pose),'Mögliche Bewegungen · '+bewegungen.join(', '))
  assert(['maennlich','weiblich'].includes(figur),'Figur maennlich oder weiblich angeben')
  assert(['L','R'].includes(seite),'Seite L oder R angeben')
  return [pose,figur,seite].join('_')
}

export async function clip(pose,figur,seite){
  const id=dateiname(pose,figur,seite)
  const s=seite==='L'?1:-1,umlauf=posen[pose].umlauf
  const bytes=await fs.readFile(path.join(ordner,'../Ansichten/Modelle',figur+'.glb'))
  const szene=await laden(Uint8Array.from(bytes).buffer)
  szene.updateMatrixWorld(true)
  const haut=szene.getObjectByName('Koerper'),kopfnetz=kopf(szene)
  const form=haltungen(haut,figur==='weiblich')
  const wurzel=szene.getObjectByName('root')
  const kanaele=haut.skeleton.bones.map(richtung)
  kopfnetz.name='Kopfkontakt'
  const netze=[formnetz(haut),formnetz(kopfnetz)]
  const proben=formenfolge(u=>{
    const lage=form.stellen(pose,u,s)
    assert(lage.fehler<.0005,'Ziel außerhalb der Reichweite bei '+u)
    return {u,formen:netze.map(o=>o.probe())}
  // Bei gleichzeitiger Knie- und Wandauflage muss die interpolierte
  // Haut zwischen den Schlüsseln innerhalb der Bodenauflage bleiben.
  },['knie_wand','kh_crunch_brust'].includes(pose)?.000033:undefined)
  const ort=[],gewichte=[],zeiten=zeitfolge(proben,umlauf,DICHT[pose])
  form.stellen(pose,0,s)
  // Diese Attributwerte gelten für eine einzelne Stellung. Eine
  // Standalone-GLB soll kein eingefrorenes Druckbild mitliefern.
  haut.geometry.deleteAttribute('_unterhaut')
  const aktiv=netze.filter((o,i)=>o.einsetzen(proben.map(p=>p.formen[i])))
  const {skinIndex,skinWeight}=haut.geometry.attributes
  for(let i=0;i<skinWeight.array.length;i++)if(!skinWeight.array[i])skinIndex.array[i]=0
  // Auch beim Aufsetzen und Abrollen die Gelenke zum wirklichen
  // Zeitpunkt lösen. Eine lineare Interpolation der Schritthöhe aus
  // wenigen Posen verschiebt beide Sohlen und damit die ganze Figur.
  for(const t of zeiten){
    const u=verlauf(t,umlauf)
    const lage=form.achsenStellen(pose,u,s)
    assert((lage.fehler||0)<.0005,'Ziel außerhalb der Reichweite bei '+u)
    for(const c of kanaele)c.merken()
    ort.push(...wurzel.position.toArray())
    let a=0
    while(a<proben.length-2&&proben[a+1].u<u)a++
    const f=(u-proben[a].u)/(proben[a+1].u-proben[a].u)
    for(let i=0;i<proben.length;i++)gewichte.push(i===a?1-f:i===a+1?f:0)
  }
  const tracks=[new VectorKeyframeTrack('root.position',zeiten,ort),
    ...kanaele.map(c=>c.spur(zeiten)).filter(Boolean)]
  for(const {mesh} of aktiv)tracks.push(new NumberKeyframeTrack(mesh.name+'.morphTargetInfluences',zeiten,gewichte))
  if(pose==='einbein_ruhe')tracks.push(...blickspuren(szene.getObjectByName('Blicksignal'),zeiten,t=>verlauf(t,umlauf)))
  const animation=new AnimationClip(id,dauer,tracks)
  szene.updateMatrixWorld(true)
  const glb=await new GLTFExporter().parseAsync(szene,{binary:true,trs:true,onlyVisible:false,animations:[animation]})
  await pruefen(glb,szene,pose,s,umlauf,form)
  return {id,glb}
}

// Ausgabedaten erneut einlesen und mit den tatsächlich verformten
// Weltkoordinaten der freien Referenzfigur vergleichen.
async function pruefen(glb,vorlage,pose,s,umlauf,referenz){
  const {scene,animations}=await new GLTFLoader().parseAsync(glb,'')
  const mixer=new AnimationMixer(scene)
  assert.equal(animations.length,1)
  const aktion=mixer.clipAction(animations[0]).play()
  const koerper=scene.getObjectByName('Koerper')
  assert(koerper.morphTargetInfluences.length>1)
  const haut=vorlage.getObjectByName('Koerper')
  // Nach dem Schreiben die abgetastete Bindung beibehalten, die
  // Formziele aber beim Vergleich nicht noch einmal anwenden.
  for(const o of [haut,kopf(vorlage)])o.morphTargetInfluences?.fill(0)
  const a=v(),b=v()
  let groesster=0,naht=0
  const paare=[[haut,koerper],[kopf(vorlage),kopf(scene)]]
  const start=[]
  const proben=[0,.47,1.3,2.4,3.54,4.38,dauer]
  for(let i=0;i<16;i++)proben.push((i+.5)*(umlauf?dauer:2)/16)
  for(const [nr,t] of proben.sort((a,b)=>a-b).entries()){
    aktion.time=t
    mixer.update(0)
    scene.updateMatrixWorld(true)
    const u=verlauf(t,umlauf)
    referenz.stellen(pose,u,s)
    vorlage.updateMatrixWorld(true)
    let j=0
    for(const [x,y] of paare){
      assert.equal(x.geometry.attributes.position.count,y.geometry.attributes.position.count)
      for(let i=0;i<x.geometry.attributes.position.count;i++){
        x.getVertexPosition(i,a).applyMatrix4(x.matrixWorld)
        y.getVertexPosition(i,b).applyMatrix4(y.matrixWorld)
        groesster=Math.max(groesster,a.distanceTo(b))
        if(!nr)start.push(b.clone())
        if(t===dauer)naht=Math.max(naht,start[j].distanceTo(b))
        j++
      }
    }
  }
  assert(naht<.0001,'Sprung an der Schleife in mm · '+naht*1000)
  assert(groesster<.002,'Zwischenbild zu weit von der Vorlage in mm · '+groesster*1000)
  console.log(koerper.morphTargetInfluences.length,'Formen · Maximaler Punktabstand der Stichprobe in mm',(groesster*1000).toFixed(3))
}
if(import.meta.main){
  const [pose='kniebeuge',figur='weiblich',seite='L']=process.argv.slice(2)
  const ziel=path.join(ordner,'Export',dateiname(pose,figur,seite)+'.glb')
  // Im Wiederholungsfall den langen Rechenlauf sparen. Beim Schreiben
  // bleibt wx maßgeblich, falls ein zweiter Export gleichzeitig läuft.
  if(await fs.stat(ziel).catch(e=>{if(e.code!=='ENOENT')throw e}))
    throw Error('EEXIST · Datei bereits vorhanden · '+ziel)
  const {glb}=await clip(pose,figur,seite)
  await fs.mkdir(path.dirname(ziel),{recursive:true})
  await fs.writeFile(ziel,new Uint8Array(glb),{flag:'wx'})
  console.log('Geschrieben',ziel)
}
