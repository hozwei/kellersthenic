// Kleinstabstand der tatsächlich montierten Flächen in Weltkoordinaten.
// Vorauswahl über die beiden Dreiecksbäume. Eine Entfernung zur Hülle
// genügt nicht als Nachweis eines Treffers an einem kurzen Bolzen.
import {Triangle,Vector3} from 'three'
import {treffen} from './kollision.mjs'
import assert from 'node:assert/strict'

// Das Minimum zweier getrennter Dreiecke liegt an einer Ecke und
// Gegenfläche oder zwischen zwei Kanten. Bei parallelen Kanten genügt
// ein Endpunkt. Echte Durchtritte prüft zusätzlich der Schnitt-Test.
export function flaechenabstand(netzA,netzB,grenze=Infinity){
  const u=new Vector3(),v=new Vector3(),w=new Vector3(),p=new Vector3()
  const t=new Triangle()
  let d2=grenze*grenze
  function ecken(a,b){
    t.a=b.a;t.b=b.b;t.c=b.c
    for(const q of [a.a,a.b,a.c]){
      const x=t.closestPointToPoint(q,p).distanceToSquared(q)
      if(x<d2)d2=x
    }
  }
  function kanten(a,b,c,d){
    u.subVectors(b,a);v.subVectors(d,c);w.subVectors(a,c)
    const uu=u.lengthSq(),vv=v.lengthSq(),uv=u.dot(v),det=uu*vv-uv*uv
    if(det<=0)return
    const uw=u.dot(w),vw=v.dot(w)
    const i=(uv*vw-vv*uw)/det,j=(uu*vw-uv*uw)/det
    if(i<=0||i>=1||j<=0||j>=1)return
    const x=w.addScaledVector(u,i).addScaledVector(v,-j).lengthSq()
    if(x<d2)d2=x
  }
  function paar(a,b){
    const x=Math.max(0,a.x-b.X,b.x-a.X)
    const y=Math.max(0,a.y-b.Y,b.y-a.Y)
    const z=Math.max(0,a.z-b.Z,b.z-a.Z)
    if(x*x+y*y+z*z>=d2)return
    if(a.a&&b.a){
      if(treffen(a,b)){d2=0;return}
      ecken(a,b);ecken(b,a)
      const l=[a.a,a.b,a.c],r=[b.a,b.b,b.c]
      for(let i=0;i<3;i++)for(let j=0;j<3;j++)kanten(l[i],l[(i+1)%3],r[j],r[(j+1)%3])
    }else if(!a.a&&(b.a||a.X-a.x+a.Y-a.y+a.Z-a.z>b.X-b.x+b.Y-b.y+b.Z-b.z)){
      for(const k of a.kinder)paar(k,b)
    }else{
      for(const k of b.kinder)paar(a,k)
    }
  }
  paar(netzA.box,netzB.box)
  return Math.sqrt(d2)
}

export function rastbolzenprobe(netze){
  const haut=netze.find(n=>n.mesh.name==='Koerper')
  assert(haut?.mesh.isSkinnedMesh)
  // Schaft und Kopf der 13 Auflagen an jeder Säule separat identifizieren.
  // Nur die Zuordnung verwendet die lokalen Maße aus geraete.mjs.
  const halte=[]
  for(const s of [-1,1])for(let i=0;i<13;i++)for(const x of [.532,.492]){
    const ort=new Vector3(s*x,.239+i*.14,.482)
    const fund=netze.filter(n=>n.mesh.parent.name==='multipresse'&&n.mesh.position.distanceTo(ort)<1e-5)
    assert.equal(fund.length,1,'Rastbolzen prüfen · '+ort.toArray().join(', '))
    halte.push(fund[0])
  }
  const ergebnis={mm:Infinity,zeit:0}
  let abstand=Infinity
  function stellen(zeit){
    for(const n of halte){
      const d=flaechenabstand(haut,n,abstand)
      if(d<abstand){
        abstand=d
        ergebnis.mm=d*1000
        ergebnis.zeit=zeit
      }
    }
    assert(Number.isFinite(abstand)&&abstand>1e-7,'Kein Freiraum am Rastbolzen bei '+zeit+' s')
  }
  return {stellen,ergebnis}
}
