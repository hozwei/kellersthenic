// Nahstellen der Haut in einer Latzugszene: Punkte von Hautdreiecken, die sich
// irgendwann in der Bewegung näher als D kommen, ohne eine Ecke (oder eine
// Ecke gleicher Lage) zu teilen. Dort reicht das 0,02-mm-Raster nicht: In der
// Ellbogenfalte liegen Ober- und Unterarm im Original bis auf 6 µm, an
// einzelnen Stellen bis auf 0,25 µm beieinander (gemessen 19.12.2026). Die
// Latzugdateien speichern diese Punkte exakt (latzugdateien.mjs).
// Läuft als Worker (workerData: {glb, D, schritt}) oder direkt (nahePunkte).
// Grundlage ist der Hüllbaum aus kollision.mjs, wie in pruefeGeometrie.
//
import {parentPort,workerData} from 'node:worker_threads'
import {AnimationMixer,Vector3,Triangle} from 'three'
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js'
import {Netz} from './kollision.mjs'

globalThis.self??=globalThis
// D größer als der größte Rundungsfehler zweier Punkte (2 · 17,3 µm).
export const ABSTAND=40e-6
// Jeder zweite Frame (1/30 s). Die Falten schließen mit rund 7 µm je Frame.
export const SCHRITT=1/30

export async function nahePunkte(glb,D=ABSTAND,schritt=SCHRITT){
  const {scene,animations}=await new GLTFLoader().parseAsync(glb.buffer.slice(glb.byteOffset,glb.byteOffset+glb.byteLength),'')
  scene.updateMatrixWorld(true)
  const haut=scene.getObjectByName('Koerper'),clip=animations[0]
  const netz=new Netz(haut)
  const p=haut.geometry.attributes.position,n=p.count
  const ort=new Map(),naht=new Uint32Array(n)
  for(let i=0;i<n;i++){const k=[p.getX(i),p.getY(i),p.getZ(i)].map(x=>Math.round(x*1e6)).join('/');if(!ort.has(k))ort.set(k,ort.size);naht[i]=ort.get(k)}
  const nachbar=(a,b)=>{for(const i of a.ids)for(const j of b.ids)if(naht[i]===naht[j])return true;return false}
  const tri=new Triangle(),q=new Vector3()
  const punktDreieck=(P,t)=>{tri.a=t.a;tri.b=t.b;tri.c=t.c;return tri.closestPointToPoint(P,q).distanceTo(P)}
  const d1=new Vector3(),d2=new Vector3(),r=new Vector3(),c1=new Vector3(),c2=new Vector3()
  // Kleinster Abstand zweier Strecken (Ericson, Real-Time Collision Detection 5.1.9).
  function strecken(p1,q1,p2,q2){
    d1.subVectors(q1,p1);d2.subVectors(q2,p2);r.subVectors(p1,p2)
    const a=d1.dot(d1),e=d2.dot(d2),f=d2.dot(r)
    let s,t
    if(a<1e-30&&e<1e-30)return p1.distanceTo(p2)
    if(a<1e-30){s=0;t=Math.min(1,Math.max(0,f/e))}
    else{
      const c=d1.dot(r)
      if(e<1e-30){t=0;s=Math.min(1,Math.max(0,-c/a))}
      else{
        const b=d1.dot(d2),nenner=a*e-b*b
        s=nenner!==0?Math.min(1,Math.max(0,(b*f-c*e)/nenner)):0
        t=(b*s+f)/e
        if(t<0){t=0;s=Math.min(1,Math.max(0,-c/a))}
        else if(t>1){t=1;s=Math.min(1,Math.max(0,(b-c)/a))}
      }
    }
    return c1.copy(p1).addScaledVector(d1,s).distanceTo(c2.copy(p2).addScaledVector(d2,t))
  }
  function abstand(A,B){
    let m=Infinity
    for(const v of [A.a,A.b,A.c])m=Math.min(m,punktDreieck(v,B))
    for(const v of [B.a,B.b,B.c])m=Math.min(m,punktDreieck(v,A))
    if(m<D)return m
    for(const [x,y] of [[A.a,A.b],[A.b,A.c],[A.c,A.a]])for(const [u,w] of [[B.a,B.b],[B.b,B.c],[B.c,B.a]])m=Math.min(m,strecken(x,y,u,w))
    return m
  }
  const nah=(a,b)=>a.x<=b.X+D&&b.x<=a.X+D&&a.y<=b.Y+D&&b.y<=a.Y+D&&a.z<=b.Z+D&&b.z<=a.Z+D
  const markiert=new Set()
  function besuch(a,b){
    if(a===b){
      if(a.a)return
      for(let i=0;i<a.kinder.length;i++)for(let j=i;j<a.kinder.length;j++)besuch(a.kinder[i],a.kinder[j])
      return
    }
    if(!nah(a,b))return
    if(a.a&&b.a){
      if(!nachbar(a,b)&&abstand(a,b)<D){for(const i of a.ids)markiert.add(i);for(const i of b.ids)markiert.add(i)}
      return
    }
    if(!a.a&&(b.a||a.X-a.x+a.Y-a.y+a.Z-a.z>b.X-b.x+b.Y-b.y+b.Z-b.z))for(const k of a.kinder)besuch(k,b)
    else for(const k of b.kinder)besuch(a,k)
  }
  const mixer=new AnimationMixer(scene),aktion=mixer.clipAction(clip).play()
  aktion.paused=true
  const N=Math.ceil(clip.duration/schritt-1e-9)
  for(let i=0;i<=N;i++){
    aktion.time=Math.min(clip.duration,i*schritt)
    mixer.update(0)
    scene.updateMatrixWorld(true)
    netz.update()
    besuch(netz.box,netz.box)
  }
  return Uint32Array.from([...markiert].sort((x,y)=>x-y))
}

if(workerData?.latzugnah){
  const {glb,D,schritt}=workerData
  parentPort.postMessage(await nahePunkte(Buffer.from(glb),D,schritt))
}
